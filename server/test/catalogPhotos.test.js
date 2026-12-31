const test = require("node:test");
const assert = require("node:assert");
const sharp = require("sharp");

process.env.SUPABASE_URL = "https://photos.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test";
process.env.CATALOG_PHOTO_STORES = "lab, other";

const { sequelize, Inventory, SaleHistory, StockxImageCache } = require("../src/models/index.js");
const { skuKey, catalogEntry } = require("../src/utils/catalogShoe.js");
const { alignShoe, SIDE, WIDE, TALL, GROUND } = require("../src/utils/alignShoe.js");
const photos = require("../src/services/catalogPhotos.service.js");
const { lookFor } = require("../src/services/shoeFinder.service.js");

const row = (more) => ({ category: "sneakers", product_name: "Jordan 4 Retro Bred Reimagined (2024)", sku: "FV5029-006", brand: "Jordan", condition: "brand_new", image_url: "https://cdn.shopify.com/a.png", published: true, available: 1, price: "215.00", shopify_product_id: "1", ...more });

test("one SKU however it's written, and only real ones", () => {
  assert.strictEqual(skuKey("FV5029 006"), "FV5029006");
  assert.strictEqual(skuKey("fv5029-006"), "FV5029006");
  for (const no of ["", null, "SNEAKER", "TEE"]) assert.strictEqual(skuKey(no), null);
});

test("only brand new sneakers a shopper can see and buy, and never a price", () => {
  assert.strictEqual(catalogEntry([row({ available: 0 })]), null);
  assert.strictEqual(catalogEntry([row({ published: false })]), null);
  assert.strictEqual(catalogEntry([row({ published: null })]), null);
  assert.strictEqual(catalogEntry([row({ category: "clothing" })]), null);
  assert.strictEqual(catalogEntry([row({ sku: "" })]), null);
  assert.strictEqual(catalogEntry([row({ condition: "pre_owned" })]), null);
  assert.strictEqual(catalogEntry([row({ image_url: null })]), null);
  assert.deepStrictEqual(Object.keys(catalogEntry([row()])).sort(), ["brand", "from", "key", "name", "sku"]);
});

// A black shoe of this size somewhere on a white or see-through photo → where it ends up
const placed = async (shoe, { left, top, background = "#fff" }) => {
  const photo = await sharp({ create: { width: 1000, height: 1000, channels: 4, background } })
    .composite([{ input: await sharp({ create: { ...shoe, channels: 3, background: "#000" } }).png().toBuffer(), left, top }])
    .png()
    .toBuffer();
  const { data, info } = await sharp(await alignShoe(photo)).raw().toBuffer({ resolveWithObject: true });
  const dark = (x, y) => data[(y * info.width + x) * info.channels] < 128;
  const xs = [...Array(info.width).keys()].filter((x) => [...Array(info.height).keys()].some((y) => dark(x, y)));
  const ys = [...Array(info.height).keys()].filter((y) => xs.some((x) => dark(x, y)));
  return { side: [info.width, info.height], left: xs[0], right: info.width - 1 - xs.at(-1), wide: xs.length, tall: ys.length, sole: ys.at(-1) + 1 };
};
const near = (a, b) => assert.ok(Math.abs(a - b) <= 2, `${a} isn't about ${b}`);

test("every shoe ends up as wide, centered and on the same line, wherever it was in the photo", async () => {
  for (const [shoe, at] of [
    [{ width: 800, height: 400 }, { left: 0, top: 600 }],
    [{ width: 300, height: 150 }, { left: 650, top: 20 }],
    [{ width: 600, height: 300 }, { left: 200, top: 350, background: { r: 0, g: 0, b: 0, alpha: 0 } }],
  ]) {
    const got = await placed(shoe, at);
    assert.deepStrictEqual(got.side, [SIDE, SIDE]);
    near(got.wide, WIDE);
    near(got.left, got.right);
    near(got.sole, GROUND);
  }
});

test("a tall boot fits, on the same line", async () => {
  const got = await placed({ width: 400, height: 900 }, { left: 10, top: 10 });
  near(got.tall, TALL);
  near(got.left, got.right);
  near(got.sole, GROUND);
});

test("a photo with its own background, or a blank one, isn't used", async () => {
  const plain = (background) => sharp({ create: { width: 500, height: 500, channels: 3, background } }).png().toBuffer();
  await assert.rejects(alignShoe(await plain("#777")), /white background/);
  await assert.rejects(alignShoe(await plain("#fff")), /blank/);
});

// A pretend database and photo storage
const setUp = async (t, { shopify = 200, rows = [row()] } = {}) => {
  const shoe = await sharp({ create: { width: 700, height: 350, channels: 3, background: "#235" } }).png().toBuffer();
  const big = await sharp({ create: { width: 1000, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: shoe, left: 100, top: 300 }]).png().toBuffer();
  const saved = new Map();
  const files = new Map();
  t.mock.method(Inventory, "findAll", async ({ where }) => rows.filter((r) => !where.shopify_product_id || r.shopify_product_id === where.shopify_product_id));
  t.mock.method(sequelize, "query", async (sql, { replacements: r } = {}) => {
    if (/^INSERT/.test(sql)) {
      saved.set(r.key, { sku_key: r.key, name: r.name, sku: r.sku, brand: r.brand, storage_path: r.path });
      return [{ sku_key: r.key }];
    }
    return r?.key ? [saved.get(r.key)].filter(Boolean) : [...saved.values()];
  });
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    if (String(url).startsWith("https://cdn.shopify.com/")) return new Response(shopify === 200 ? big : "", { status: shopify });
    files.set(String(url), options.body);
    return new Response("{}");
  });
  await photos.removeStorePhotos({ id: "none" }); // forgets the last test's SKUs
  files.clear();
  return { saved, files };
};

test("the first time: each new shoe once, card-sized, and not again", async (t) => {
  const { saved, files } = await setUp(t, { rows: [row(), row({ shopify_product_id: "2" }), row({ shopify_product_id: "3", sku: "DD0587-002" }), row({ shopify_product_id: "4", sku: "CT8012-900", condition: "pre_owned" })] });
  const store = { id: "s1", subdomain: "lab" };
  assert.deepStrictEqual(await photos.keepStorePhotos(store), { saved: 2, failed: 0 });
  assert.deepStrictEqual([...saved.keys()].sort(), ["DD0587002", "FV5029006"]);
  const copy = sharp([...files.values()][0]);
  const { format, width, height } = await copy.metadata();
  assert.deepStrictEqual({ format, width, height }, { format: "webp", width: 600, height: 600 });
  // Again, and the same SKU on a new listing: skipped, nothing downloaded
  const calls = globalThis.fetch.mock.callCount();
  assert.deepStrictEqual(await photos.keepStorePhotos(store), { saved: 0, failed: 0 });
  assert.strictEqual(globalThis.fetch.mock.callCount(), calls);
});

test("a store that hasn't agreed to share never adds one", async (t) => {
  const { saved, files } = await setUp(t);
  assert.deepStrictEqual(await photos.keepStorePhotos({ id: "s2", subdomain: "someone" }), { saved: 0, failed: 0 });
  assert.strictEqual(saved.size + files.size, 0);
});

test("a photo that won't load is skipped, and nothing is saved for it", async (t) => {
  const { saved } = await setUp(t, { shopify: 404 });
  t.mock.method(console, "error", () => {});
  assert.deepStrictEqual(await photos.keepStorePhotos({ id: "s1", subdomain: "lab" }), { saved: 0, failed: 1 });
  assert.strictEqual(saved.size, 0);
});

test("only our own photo addresses count as ours", () => {
  assert.ok(photos.isCatalogPhoto("https://photos.example.test/storage/v1/object/public/catalog-photos/a.webp"));
  assert.ok(!photos.isCatalogPhoto("https://photos.example.test/storage/v1/object/public/sell-photos/a.webp"));
  assert.ok(!photos.isCatalogPhoto("https://evil.test/?https://photos.example.test/storage/v1/object/public/catalog-photos/a.webp"));
});

test("another store's shoppers find the shoe with its photo, and only their own store's sales are read", async (t) => {
  const { saved } = await setUp(t, { rows: [] });
  saved.set("FV5029006", { sku_key: "FV5029006", name: "Jordan 4 Retro Bred Reimagined (2024)", sku: "FV5029-006", brand: "Jordan", storage_path: "a.webp" });
  const sales = t.mock.method(SaleHistory, "findAll", async () => []);
  t.mock.method(StockxImageCache, "findAll", async () => []);
  const { items } = await lookFor({ id: "new-store", subdomain: "new" }, "jordan 4 bred");
  assert.strictEqual(items.length, 1);
  assert.match(items[0].image, /catalog-photos\/a\.webp$/);
  assert.strictEqual(items[0].product_id, null);
  assert.strictEqual(items[0].price, 0);
  assert.ok(sales.mock.calls.length > 0 && sales.mock.calls.every((c) => c.arguments[0].where.store_id === "new-store"));
});

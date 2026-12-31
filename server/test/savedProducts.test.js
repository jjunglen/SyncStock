// node --test server/test
// Exactly what's saved for a product, photos included, from each of the
// three ways one arrives: a new-product webhook, an update (or a sales
// channel listing), and the nightly sync. Everything outside is pretend.
const test = require("node:test");
const assert = require("node:assert");

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let before = [];
let saved = [];
let publicApp = false;
const PHOTOS = ["https://cdn.shopify.com/one.jpg", "https://cdn.shopify.com/two.jpg", "https://cdn.shopify.com/three.jpg"];
const Inventory = {
  findAll: async () => before,
  findOne: async () => null,
  count: async () => 0,
  update: async () => [0],
  bulkCreate: async (rows) => saved.push(...rows),
  upsert: async (row) => saved.push(row),
};
fake("../src/models/index.js", { Inventory });
fake("../src/services/alert.service.js", { checkAlertsForInventory: async () => {}, checkPriceDropAlerts: async () => {} });
fake("../src/services/attribution.service.js", {});
fake("../src/services/channel.service.js", { isChannelStore: () => publicApp, sendProductFeedback: async () => {}, publishedProductIds: async () => new Set(["7"]) });
let publishing = async () => null;
fake("../src/services/autoPublish.service.js", { applyToProduct: () => publishing() });
const NODE = {
  id: "gid://7", legacyResourceId: "7", title: "Jordan 4 Retro Bred", handle: "jordan-4-bred", vendor: "Jordan", productType: "Sneakers", tags: ["Shoes"], isGiftCard: false,
  descriptionHtml: "<p>Classic shoes.</p>", publishedAt: "2026-01-01", media: { nodes: [...PHOTOS.map((url) => ({ image: { url } })), {}] },
  variants: { pageInfo: { hasNextPage: false }, nodes: [
    { legacyResourceId: "71", title: "9M/10.5W / Brand New", sku: "FV5029", price: "210.50", inventoryQuantity: 2, selectedOptions: [{ name: "Size", value: "9M/10.5W" }, { name: "Condition", value: "Brand New" }] },
    { legacyResourceId: "72", title: "10M/11.5W / Pre-Owned", sku: "", price: "150", inventoryQuantity: 0, selectedOptions: [{ name: "Size", value: "10M/11.5W" }, { name: "Condition", value: "Pre-Owned" }] },
  ] },
};
fake("../src/utils/shopifyGraphql.js", {
  shopifyGraphql: async (store, query) => ({ products: { pageInfo: { hasNextPage: false }, nodes: /collections\(/.test(query) ? [] : [NODE] } }),
});
const { handleProductUpdate, handleProductCreate, handleListingAddOrUpdate } = require("../src/controllers/webhook.controller.js");
const { syncCatalog } = require("../src/services/catalogSync.service.js");

const store = { id: "s", name: "Home", shopify_domain: "home.myshopify.com", storefront_url: "https://home.example" };
const res = { status: () => res, json: () => res };
const PRODUCT = {
  id: 7, title: "Jordan 4 Retro Bred", handle: "jordan-4-bred", vendor: "Jordan", product_type: "Sneakers", tags: "Shoes", body_html: "<p>Classic shoes.</p>", published_at: "2026-01-01",
  options: [{ name: "Size", position: 1 }, { name: "Condition", position: 2 }], images: PHOTOS.map((src) => ({ src })),
  variants: [
    { id: 71, title: "9M/10.5W / Brand New", option1: "9M/10.5W", option2: "Brand New", sku: "FV5029", price: "210.50", compare_at_price: "250.00", inventory_quantity: 2 },
    { id: 72, title: "10M/11.5W / Pre-Owned", option1: "10M/11.5W", option2: "Pre-Owned", sku: "", price: "150", inventory_quantity: 0 },
  ],
};
const arrive = async (how, product = PRODUCT, { channel = false, was = [] } = {}) => {
  before = was;
  saved = [];
  publicApp = channel;
  if (how === "sync") await syncCatalog(store);
  else if (how === "listing") await handleListingAddOrUpdate({ store, body: JSON.stringify({ product_listing: { ...product, product_id: product.id } }) }, res);
  else await (how === "create" ? handleProductCreate : handleProductUpdate)({ store, body: JSON.stringify(product) }, res);
  return saved.map(({ last_synced_at, ...row }) => {
    assert.ok(last_synced_at instanceof Date);
    return row;
  });
};
const COMMON = {
  store_id: "s", shopify_product_id: "7", category: "sneakers", product_name: "Jordan 4 Retro Bred", brand: "Jordan",
  shopify_url: "https://home.example/products/jordan-4-bred", image_url: PHOTOS[0], image_urls: PHOTOS, description: "Classic shoes.", online_store: true,
};
const NINE = { ...COMMON, shopify_variant_id: "71", sku: "FV5029", size: "9M/10.5W", condition: "brand_new", price: 210.5, available: 2 };
const TEN = { ...COMMON, shopify_variant_id: "72", sku: null, size: "10M/11.5W", condition: "pre_owned", price: 150, available: 0 };
const has = (rows, wanted) => {
  assert.equal(rows.length, wanted.length);
  wanted.forEach((w, i) => {
    for (const [key, value] of Object.entries(w)) assert.deepEqual(rows[i][key], value, `${key} of size ${i + 1}`);
  });
};

test("a new product: every photo in order, sizes, prices and stock", async () => {
  const rows = await arrive("create");
  has(rows, [{ ...NINE, published: true }, { ...TEN, published: true }]);
  assert.ok(!("compare_at_price" in rows[0]));
});

test("an updated product: the same, and its price before a sale", async () => {
  has(await arrive("update"), [{ ...NINE, published: true, compare_at_price: 250 }, { ...TEN, published: true, compare_at_price: null }]);
});

test("the nightly sync: the same", async () => {
  const rows = await arrive("sync");
  has(rows, [{ ...NINE, published: true }, { ...TEN, published: true }]);
  assert.ok(!("compare_at_price" in rows[0]));
  has(await arrive("sync", PRODUCT, { channel: true }), [{ ...NINE, published: true }, { ...TEN, published: true }]);
});

test("a sales-channel store: only a listing says it's published", async () => {
  assert.ok(!("published" in (await arrive("create", PRODUCT, { channel: true }))[0]));
  assert.ok(!("published" in (await arrive("update", PRODUCT, { channel: true }))[0]));
  const [listed] = await arrive("listing", PRODUCT, { channel: true });
  assert.equal(listed.published, true);
  // The listing's date is the channel's, not the website's
  assert.ok(!("online_store" in listed));
});

test("a listing without stock counts leaves them alone; an update without them is sold out", async () => {
  const product = { ...PRODUCT, variants: PRODUCT.variants.map(({ inventory_quantity: _, ...v }) => v) };
  assert.ok(!("available" in (await arrive("listing", product, { channel: true }))[0]));
  assert.equal((await arrive("update", product))[0].available, 0);
});

test("no photos: saved without any, never someone else's", async () => {
  for (const how of ["create", "update"]) {
    for (const images of [[], undefined]) {
      const [row] = await arrive(how, { ...PRODUCT, images });
      assert.equal(row.image_url, null);
      assert.deepEqual(row.image_urls, []);
    }
  }
});

test("gift cards aren't saved", async () => {
  for (const how of ["create", "update"]) assert.deepEqual(await arrive(how, { ...PRODUCT, title: "Gift Card", product_type: "Gift Card", gift_card: true }), []);
});

test("an update is dated when it's saved, after automatic publishing", async () => {
  let done = 0;
  publishing = async () => {
    await new Promise((go) => setTimeout(go, 25));
    done = Date.now();
    return null;
  };
  before = [];
  saved = [];
  publicApp = true;
  await handleProductUpdate({ store, body: JSON.stringify(PRODUCT) }, res);
  publishing = async () => null;
  assert.ok(saved[0].last_synced_at.getTime() >= done);
});

const test = require("node:test");
const assert = require("node:assert");
const { noStockx, withoutStockx, appWithoutStockx } = require("../src/middleware/inApp.middleware.js");
const { dealFor } = require("../src/services/dealBadge.service.js");

const APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SyncStockApp/1.0";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const from = (ua) => ({ headers: { "user-agent": ua } });
const THEIRS = "https://images.stockx.com/images/a.jpg?w=400";

test("only the app goes without StockX, and one switch brings it back", () => {
  assert.equal(noStockx(from(APP)), true);
  assert.equal(noStockx(from(SAFARI)), false);
  assert.equal(noStockx({ headers: {} }), false);
  process.env.STOCKX_IN_APP = "on";
  assert.equal(noStockx(from(APP)), false);
  delete process.env.STOCKX_IN_APP;
});

test("the website's answers aren't touched", async () => {
  const json = () => {};
  const res = { json };
  await new Promise((next) => appWithoutStockx(from(SAFARI), res, next));
  assert.equal(res.json, json);
});

test("the app's answers: StockX's photos and details out, everything else as it was", async () => {
  let sent;
  const res = { json: (b) => (sent = b) };
  await new Promise((next) => appWithoutStockx(from(APP), res, next));
  const at = new Date("2026-12-31T12:00:00Z");
  res.json({
    success: true,
    data: [
      { product_name: "A", image_url: THEIRS, at, price: 0, in_stock: { image_urls: [THEIRS, "https://cdn.shopify.com/a.png"] } },
      { toJSON: () => ({ name: "B", stockx: { colorway: "Red" }, image: "https://cdn.shopify.com/b.png", ok: false, none: null }) },
    ],
  });
  assert.deepStrictEqual(sent, {
    success: true,
    data: [
      { product_name: "A", image_url: null, at: at.toJSON(), price: 0, in_stock: { image_urls: ["https://cdn.shopify.com/a.png"] } },
      { name: "B", stockx: null, image: "https://cdn.shopify.com/b.png", ok: false, none: null },
    ],
  });
});

test("our own photo of the same shoe goes in its place", () => {
  const ours = ({ sku }) => (sku === "FV5029-006" ? "https://ours.test/a.webp" : null);
  assert.equal(withoutStockx({ sku: "FV5029-006", image_url: THEIRS }, ours).image_url, "https://ours.test/a.webp");
  assert.equal(withoutStockx({ sku: "X", image_url: THEIRS }, ours).image_url, null);
});

test("deals: new pairs against StockX on the website, against the store's own new sales in the app", () => {
  const own = { byStyle: new Map([["A-1", { price: 200, sales: 4 }]]), byTitle: new Map() };
  const web = { stockx: new Map([["A-1", 250]]), itemStyle: new Map(), usedByStyle: new Map(), usedByTitle: new Map(), soldNew: own };
  const app = { ...web, stockx: new Map(), ownNew: own };
  const pair = { sku: "A-1", product_name: "A", condition: "brand_new", price: 180 };
  assert.deepStrictEqual(dealFor(pair, web), { source: "stockx", market: 250 });
  assert.deepStrictEqual(dealFor(pair, app), { source: "sales", market: 200, sales: 4 });
  assert.equal(dealFor({ ...pair, price: 230 }, app), null);
  assert.equal(dealFor({ ...pair, sku: "B-2" }, app), null);
});

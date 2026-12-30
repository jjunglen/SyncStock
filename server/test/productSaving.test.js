// node --test server/test
// Products arriving from Shopify, with the database, Shopify and messages
// all pretend: nothing here touches a real store.
const test = require("node:test");
const assert = require("node:assert");
const { Op } = require("sequelize");

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let before = [];
let saved = [];
let alerted = [];
let shopifyDown = false;
let soldOut = [];
const Inventory = {
  findAll: async () => before,
  findOne: async ({ where }) => saved.find((r) => r.shopify_variant_id === where.shopify_variant_id),
  count: async () => 1,
  update: async (values, { where }) => { soldOut.push({ values, where }); return [0]; },
  bulkCreate: async (rows) => saved.push(...rows),
  upsert: async (row) => saved.push(row),
};
fake("../src/models/index.js", { Inventory });
fake("../src/services/alert.service.js", {
  checkAlertsForInventory: async (store, item) => alerted.push(item.size || item.product_name),
  checkPriceDropAlerts: async () => {},
});
fake("../src/services/attribution.service.js", { attributeOrder: async () => {}, refreshOrderRefunds: async () => {} });
fake("../src/services/channel.service.js", { isChannelStore: () => false, sendProductFeedback: async () => {}, publishedProductIds: async () => new Set() });
fake("../src/services/autoPublish.service.js", { applyToProduct: async () => null });

const PRODUCT = {
  id: "gid://1", legacyResourceId: "1", title: "Zed 9", handle: "zed-9", vendor: "Zed", productType: "", tags: [], isGiftCard: false,
  descriptionHtml: "<p>Can be used in any room</p>", publishedAt: "2026-01-01", media: { nodes: [{ image: { url: "https://cdn.shopify.com/a.jpg" } }] },
  variants: { pageInfo: { hasNextPage: false }, nodes: [{ legacyResourceId: "11", title: "Default Title", price: "20", inventoryQuantity: 0, selectedOptions: [] }] },
};
fake("../src/utils/shopifyGraphql.js", {
  shopifyGraphql: async (store, query) => {
    const pageInfo = { hasNextPage: false, endCursor: null };
    if (!/collections\(/.test(query)) return { products: { pageInfo, nodes: [PRODUCT] } };
    if (shopifyDown) throw new Error("down");
    return { products: { pageInfo, nodes: [{ legacyResourceId: "1", category: { fullName: "Home & Garden > Lighting > Lamps" }, collections: { nodes: [{ title: "New in" }] } }] } };
  },
});

const { handleProductUpdate, handleProductCreate } = require("../src/controllers/webhook.controller.js");
const { syncCatalog } = require("../src/services/catalogSync.service.js");
const store = { id: "s", name: "Home", shopify_domain: "home.myshopify.com", storefront_url: "https://home.example" };
const res = { status: () => res, json: () => res };
const webhook = (handler, data) => handler({ store, body: JSON.stringify(data) }, res);
const update = (over = {}) => ({
  id: 1, title: "Zed 9", handle: "zed-9", vendor: "Zed", body_html: "Can be used in any room", published_at: "2026-01-01", options: [{ name: "Title", position: 1 }],
  images: [{ src: "https://cdn.shopify.com/a.jpg" }], variants: [{ id: 11, title: "Default Title", option1: "Default Title", price: "20", inventory_quantity: 3 }], ...over,
});
const reset = () => { before = []; saved = []; alerted = []; shopifyDown = false; soldOut = []; };

test("the sync saves sold-out products too, with their aisle and no false condition", async () => {
  reset();
  await syncCatalog(store);
  const [row] = saved;
  assert.equal(row.available, 0);
  assert.equal(row.category, "other");
  assert.equal(row.condition, "either");
  assert.equal(row.attributes.group, "Lighting");
  assert.deepEqual(row.attributes.collections, ["New in"]);
});

test("Shopify can't be reached for categories: the saved aisle is kept", async () => {
  reset();
  shopifyDown = true;
  before = [{ shopify_product_id: "1", attributes: { shopify_category: "Home & Garden > Lighting > Lamps", collections: ["New in"] } }];
  await syncCatalog(store);
  assert.equal(saved[0].attributes.group, "Lighting");
});

test("a restock alerts, and keeps the aisle when the update doesn't name it", async () => {
  reset();
  before = [{ shopify_variant_id: "11", available: 0, price: "20", image_url: "x", published: true, attributes: { shopify_category: "Home & Garden > Lighting > Lamps", collections: ["New in"] } }];
  await webhook(handleProductUpdate, update());
  assert.equal(saved[0].attributes.group, "Lighting");
  assert.equal(saved[0].category, "other");
  assert.equal(alerted.length, 1);
});

test("an edit to something already in stock doesn't alert", async () => {
  reset();
  before = [{ shopify_variant_id: "11", available: 3, price: "20", image_url: "x", published: true, attributes: null }];
  await webhook(handleProductUpdate, update());
  assert.equal(saved.length, 1);
  assert.equal(alerted.length, 0);
});

test("a brand new product is filed and alerts", async () => {
  reset();
  await webhook(handleProductCreate, update({ title: "Rustic Coffee Mug", category: { full_name: "Home & Garden > Kitchen & Dining > Tableware" } }));
  assert.equal(saved[0].attributes.group, "Kitchen");
  assert.equal(alerted.length, 1);
});

test("a size deleted from a listing is sold out, and only on that listing", async () => {
  reset();
  await webhook(handleProductUpdate, update({ updated_at: "2026-12-29T22:19:33Z" }));
  assert.equal(soldOut.length, 1);
  const [{ values, where }] = soldOut;
  assert.equal(values.available, 0);
  assert.equal(where.store_id, "s");
  assert.equal(where.shopify_product_id, "1");
  assert.deepEqual(where.shopify_variant_id[Op.notIn], ["11"]);
  // A size saved after this update was made is left alone
  assert.equal(where.last_synced_at[Op.lt].toISOString(), "2026-12-29T22:19:33.000Z");
});

test("a listing with more sizes than Shopify sends keeps the ones not sent", async () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, title: "Default Title", option1: "Default Title", price: "20", inventory_quantity: 1 }));
  const at = { updated_at: "2026-12-29T22:19:33Z", variants: many };
  reset();
  await webhook(handleProductUpdate, update(at));
  assert.equal(soldOut.length, 0);
  reset();
  const gids = [...many, { id: 101 }].map((v) => ({ admin_graphql_api_id: `gid://shopify/ProductVariant/${v.id}` }));
  await webhook(handleProductUpdate, update({ ...at, variant_gids: gids }));
  assert.equal(soldOut[0].where.shopify_variant_id[Op.notIn].length, 101);
  assert.ok(soldOut[0].where.shopify_variant_id[Op.notIn].includes("101"));
});

test("an update with no sizes or no time sells nothing out", async () => {
  reset();
  await webhook(handleProductUpdate, update({ variants: [], updated_at: "2026-12-29T22:19:33Z" }));
  await webhook(handleProductUpdate, update());
  assert.equal(soldOut.length, 0);
});

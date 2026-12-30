// node --test server/test
// The merchant's Stories page: picking items, and the batch's own posting
// page. The database is pretend.
const test = require("node:test");
const assert = require("node:assert");
const { Op } = require("sequelize");

process.env.BACKEND_URL = "https://api.example";
process.env.FRONTEND_URL = "https://site.example";
process.env.JWT_SECRET = "test";
delete process.env.STORY_LINKS_ON_STORE_DOMAIN;

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

const STORE_ID = "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9";
const BIG = "9223372036854775807"; // longer than a JavaScript number holds
const ROWS = ["8123456789012", "8123456789013", BIG].map((id, i) => ({
  store_id: STORE_ID, shopify_product_id: id, product_name: `Shoe ${i + 1}`, shopify_url: `https://shop.example/${i}`, image_url: `https://img.example/${i}`, size: "9M/10.5W", price: 100 + i, created_at: new Date(),
}));
let rows = [...ROWS, { ...ROWS[0], store_id: "other", shopify_product_id: "777" }];
let wheres = [];
let made = [];
fake("../src/models/index.js", {
  sequelize: { query: async () => ROWS.map((r) => ({ shopify_product_id: r.shopify_product_id })), fn: () => "min", col: () => "created_at" },
  Account: {}, User: {},
  Inventory: {
    findAll: async ({ where }) => {
      wheres.push(where);
      const mine = rows.filter((r) => r.store_id === where.store_id);
      if (!where.shopify_product_id) return mine;
      return mine.filter((r) => where.shopify_product_id[Op.in].includes(r.shopify_product_id));
    },
  },
  Store: { findByPk: async (id) => ({ id, name: "Shop", status: "active", currency: "USD" }) },
  StoryLink: { findAll: async () => [], findOne: async () => null, create: async (row) => { made.push(row); return row; } },
});
fake("../src/services/channel.service.js", { shopperVisible: () => ({ published: true }) });
fake("../src/services/email.service.js", {});
fake("../src/services/storyImage.service.js", { storyThumb: async (jpg) => jpg, renderStory: async (v) => Buffer.from(v[0].product_name) });

const { getInventory, getArrivals, getPicture, makeBatch } = require("../src/controllers/storyBatch.controller.js");
const { signBatchToken, signStoriesToken, verifyStoriesToken } = require("../src/utils/jwt.js");
const express = require("express");

const ask = async (handler, req) => {
  const out = { status: 200 };
  const res = { status: (n) => { out.status = n; return res; }, json: (b) => { out.body = b; return res; }, set: () => res, send: (b) => { out.sent = String(b); return res; } };
  await handler({ store: { id: STORE_ID, name: "Shop", currency: "USD" }, query: {}, params: {}, body: {}, ...req }, res);
  return out;
};

test("a batch's link carries its products, in order, however long the ids", () => {
  const ids = [BIG, "1", "8123456789012"];
  const token = signBatchToken(STORE_ID, ids);
  assert.deepEqual(verifyStoriesToken(token), { store_id: STORE_ID, product_ids: ids });
  assert.equal(verifyStoriesToken(signStoriesToken(STORE_ID, 0, 1)).product_ids, undefined);
  // 100 of them still fit in a code a phone can scan
  assert.ok(signBatchToken(STORE_ID, Array(100).fill("15453408035090")).length < 1050);
  // Every size of batch reads back, and no changed letter gets through
  for (let n = 1; n <= 12; n++) assert.equal(verifyStoriesToken(signBatchToken(STORE_ID, Array(n).fill("15453408035090"))).product_ids.length, n);
  for (let i = 0; i < token.length - 1; i++) {
    assert.equal(verifyStoriesToken(token.slice(0, i) + (token[i] === "A" ? "B" : "A") + token.slice(i + 1)), null);
  }
  for (const bad of ["", "A", "ABC", undefined, token.slice(0, -8)]) assert.equal(verifyStoriesToken(bad), null);
});

test("a batch's link stops after 7 days", (t) => {
  const token = signBatchToken(STORE_ID, ["1"]);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 6.9 * 86400000);
  assert.ok(verifyStoriesToken(token));
  t.mock.method(Date, "now", () => now + 7.1 * 86400000);
  assert.equal(verifyStoriesToken(token), null);
});

test("a batch opens its own posting page, in the order picked", async () => {
  made = [];
  const { body } = await ask(makeBatch, { body: { product_ids: [BIG, "8123456789012", BIG] } });
  assert.equal(body.data.count, 2);
  assert.equal(body.data.sold, 0);
  assert.equal(made.length, 2);
  const app = express().use("/api/stories", require("../src/routes/stories.routes.js"));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  try {
    const at = `http://127.0.0.1:${server.address().port}${new URL(body.data.url).pathname}`;
    const page = await (await fetch(at)).text();
    assert.match(page, /<h1>2 stories<\/h1>/);
    assert.match(page, /href="https:\/\/site\.example\/stories"/);
    assert.ok(page.indexOf("<b>Shoe 3</b>") < page.indexOf("<b>Shoe 1</b>"));
    new Function(page.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.equal(await (await fetch(`${at}/1.jpg`)).text(), "Shoe 3");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("only this store's items, and sold ones are left out", async () => {
  assert.equal((await ask(makeBatch, { body: { product_ids: ["777"] } })).status, 409);
  const { body } = await ask(makeBatch, { body: { product_ids: ["8123456789012", "777"] } });
  assert.deepEqual([body.data.count, body.data.sold], [1, 1]);
  assert.equal((await ask(getPicture, { params: { productId: "777" } })).status, 404);
  assert.equal((await ask(getPicture, { params: { productId: BIG } })).sent, "Shoe 3");
});

test("empty, broken and too big batches are turned away", async () => {
  for (const product_ids of [undefined, "1", [], ["1; drop"], [{}], Array.from({ length: 101 }, (_, i) => i + 1)]) {
    assert.equal((await ask(makeBatch, { body: { product_ids } })).status, 400);
  }
});

test("the inventory list stays in the store, and ignores odd filters", async () => {
  wheres = [];
  const { body } = await ask(getInventory, { query: { q: ["x"], days: "7; drop", sort: "constructor", page: "-4" } });
  assert.equal(body.data.page, 1);
  assert.equal(body.data.total, 3);
  assert.equal(body.data.items[0].size, "Size 9");
  assert.ok(wheres.every((w) => w.store_id === STORE_ID && w.published === true));
  assert.equal((await ask(getInventory, { query: { q: "shoe 2" } })).body.data.total, 1);
});

test("filters: brand, model, size, condition, age and order", () => {
  const { prepare, filterRows } = require("../src/services/storyFilters.js");
  const now = Date.now();
  const row = (id, product_name, brand, size, price, days, more) => ({ shopify_product_id: id, product_name, brand, size, price, category: "sneakers", condition: "brand_new", created_at: new Date(now - days * 86400000), ...more });
  const rows = prepare([
    row("1", "Jordan 1 Retro High Chicago", "Jordan", "9M/10.5W", "300", 5),
    row("2", "Jordan 11 Retro Space Jam", "Jordan", "9M/10.5W", "250", 40, { condition: "pre_owned" }),
    row("3", "Nike Kobe 6 Protro Grinch", "Nike", "10M/11.5W", "600", 70, { condition: "either" }),
    row("3", "Nike Kobe 6 Protro Grinch", "Nike", "11M/12.5W", "500", 2),
    row("4", "Nike Air Max 95 Neon", "Nike", "9.5M/11W", null, 95),
    row("5", "Supreme Box Logo Tee", "Supreme", "XL", "100", 10, { category: "clothing" }),
    row("6", "Supreme Jordan Tee", "Supreme", "S", "90", 11, { category: "clothing" }),
  ]);
  const ids = (f) => filterRows(rows, f, now).products.map((p) => p.id).join("");
  assert.equal(ids({}), "156234");
  assert.equal(ids({ sort: "oldest" }), "432651");
  assert.equal(ids({ sort: "price_low" }), "652134");
  assert.equal(ids({ sort: "price_high" }), "312564");
  assert.equal(ids({ brand: "Jordan" }), "12");
  assert.equal(ids({ model: "Jordan 1" }), "1"); // not the 11
  assert.equal(ids({ model: "Kobe" }), "3"); // a line covers its models
  assert.equal(ids({ q: "jordan 1" }), "1");
  assert.equal(ids({ q: "jordan size 9" }), "12");
  assert.equal(ids({ q: "9.5" }), "4");
  assert.equal(ids({ condition: "pre_owned" }), "23");
  assert.equal(ids({ condition: "pre_owned", size: "11" }), ""); // the same pair, not another size of it
  assert.equal(ids({ days: 60 }), "34");
  assert.equal(ids({ category: "clothing" }), "56");
  const { options } = filterRows(rows, { category: "sneakers", brand: "Nike", model: "Kobe 6" }, now);
  assert.deepEqual(options.brands, [{ value: "Jordan", count: 2 }, { value: "Nike", count: 2 }]);
  assert.deepEqual(options.models.map((m) => m.value), ["Air Max", "Air Max 95", "Kobe", "Kobe 6"]);
  assert.deepEqual(options.sizes.map((m) => m.value), ["10", "11"]);
  assert.deepEqual(filterRows(rows, { brand: "Jordan" }, now).options.models.map((m) => m.value), ["Jordan 1", "Jordan 11"]);
  assert.deepEqual(filterRows(rows, { category: "clothing" }, now).options.sizes.map((m) => m.value), ["S", "XL"]);
  assert.deepEqual(filterRows(rows, { category: "clothing" }, now).options.models, []);
});

test("looking at new arrivals makes no links until they're posted", async () => {
  made = [];
  const { body } = await ask(getArrivals, { query: { days: "7" } });
  assert.equal(body.data.count, 3);
  assert.equal(body.data.items[0].name, "Shoe 3"); // newest first
  assert.match(body.data.url, /^https:\/\/api\.example\/api\/stories\//);
  assert.equal(made.length, 0);
});

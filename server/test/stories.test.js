// node --test server/test
// Instagram stories: taps go on right away and are counted once, and the
// save page looks its list up once. The database is pretend.
const test = require("node:test");
const assert = require("node:assert");

process.env.BACKEND_URL = "https://api.example";
process.env.FRONTEND_URL = "https://site.example";
delete process.env.STORY_LINKS_ON_STORE_DOMAIN;

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const tick = () => new Promise((r) => setTimeout(r, 10));

let clicks = [];
let failSave = false;
let linkReads = 0;
let listReads = 0;
let drawn = [];
const layouts = [];
let mostAtOnce = 0;
let atOnce = 0;
const STORE = { id: "s", name: "Sam's </script> Shop", status: "active", currency: "USD" };
const LINKS = [
  { code: "abc234", store_id: "s", shopify_product_id: "1", url: "https://shop.example/1" },
  { code: "abc235", store_id: "off", shopify_product_id: "1", url: "https://shop.example/off" },
];
const PRODUCTS = Array.from({ length: 12 }, (_, i) => ({
  shopify_product_id: String(i + 1), product_name: `Shoe ${i + 1}`, shopify_url: `https://shop.example/${i + 1}`, image_url: `https://img.example/${i + 1}`, size: "10", price: 100 + i,
}));
let inStock = PRODUCTS;
const made = [];
const StoryLink = {
  findOne: async ({ where }) => {
    linkReads++;
    return [...LINKS, ...made].find((l) => (where.code ? l.code === where.code : l.shopify_product_id === where.shopify_product_id && l.store_id === where.store_id)) || null;
  },
  findAll: async ({ where }) => [...LINKS, ...made].filter((l) => l.store_id === where.store_id && where.shopify_product_id.includes(l.shopify_product_id)),
  create: async (row) => { made.push(row); return row; },
};
fake("../src/models/index.js", {
  sequelize: { query: async () => { listReads++; return PRODUCTS.map((p) => ({ shopify_product_id: p.shopify_product_id })); } },
  Account: {},
  AlertClick: { create: async (row) => { if (failSave) throw new Error("no database"); clicks.push(row); return row; } },
  Inventory: { findOne: async () => ({ id: "i", sku: "SKU", product_name: "Shoe 1" }), findAll: async () => inStock },
  Store: { findByPk: async (id) => ({ ...STORE, id, status: id === "off" ? "paused" : "active" }) },
  StoryLink,
  User: { findOne: async () => ({ id: "u" }) },
});
fake("../src/services/channel.service.js", { shopperVisible: () => ({}) });
fake("../src/services/email.service.js", { sendStoreEmail: async () => {} });
fake("../src/utils/jwt.js", { signStoriesToken: () => "t", verifyStoriesToken: (t) => (t === "bad" ? null : { store_id: "s", from: 0, to: 1 }) });
fake("../src/services/storyImage.service.js", {
  storyThumb: async (jpg) => Buffer.from(`small ${jpg}`),
  renderStory: async (variants, style) => {
    layouts.push(style.layout);
    atOnce++;
    mostAtOnce = Math.max(mostAtOnce, atOnce);
    await tick();
    atOnce--;
    drawn.push(variants[0].product_name);
    return Buffer.from(variants[0].product_name);
  },
});

const { openStoryLink } = require("../src/controllers/storyLink.controller.js");
const express = require("express");

const tap = async (code, extra = {}) => {
  let went = null;
  const res = { set: () => res, status: () => res, type: () => res, send: (b) => { went = b; }, redirect: (u) => { went = u; } };
  await openStoryLink({ params: { code }, query: {}, headers: { "user-agent": "Mozilla/5.0 (iPhone) Instagram" }, ...extra }, res);
  await tick();
  return went;
};

test("a tap goes to the product and is counted under the id in its address", async () => {
  clicks = [];
  const went = new URL(await tap("abc234", { account: { id: "a", email: "sam@test.dev" } }));
  assert.equal(went.origin + went.pathname, "https://shop.example/1");
  assert.equal(clicks.length, 1);
  assert.equal(went.searchParams.get("syncstock_click"), clicks[0].id);
  assert.equal(clicks[0].channel, "story");
  assert.equal(clicks[0].user_id, "u");
  assert.equal(clicks[0].sku, "SKU");
});

test("more taps on the same link don't look it up again, and each counts", async () => {
  clicks = [];
  linkReads = 0;
  await tap("abc234");
  await tap("abc234");
  assert.equal(linkReads, 0);
  assert.equal(clicks.length, 2);
  assert.notEqual(clicks[0].id, clicks[1].id);
});

test("a tap that can't be saved still opens the product", async () => {
  failSave = true;
  assert.match(await tap("abc234"), /^https:\/\/shop\.example\/1\?/);
  failSave = false;
});

test("team accounts, paused stores and unknown links aren't counted", async () => {
  clicks = [];
  assert.equal(await tap("abc234", { account: { id: "l", email: "thelabdtx@gmail.com" } }), "https://shop.example/1");
  assert.equal(await tap("abc235"), "https://shop.example/off");
  assert.equal(await tap("nope22"), "https://site.example");
  assert.deepEqual(clicks, []);
});

test("the save page looks its list up once, and draws each picture once, 3 at a time", async () => {
  const app = express().use("/api/stories", require("../src/routes/stories.routes.js"));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const at = (p) => fetch(`http://127.0.0.1:${server.address().port}/api/stories/${p}`);
  try {
    const page = await (await at("tok")).text();
    assert.match(page, /12 new arrival stories/);
    assert.match(page, /data-link="https:\/\/api\.example\/s\/abc234"/);
    assert.equal(page.match(/class="post"/g).length, 12);
    // The page's own script is valid
    new Function(page.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.equal(made.length, 11); // the ones without a link got one
    // One sells after the page opened: the pictures keep their numbers
    inStock = PRODUCTS.slice(1);
    const pics = await Promise.all(PRODUCTS.map(async (_, i) => (await at(`tok/${i + 1}.jpg`)).text()));
    assert.deepEqual(pics, PRODUCTS.map((p) => p.product_name));
    assert.equal(await (await at("tok/2.jpg?small=1")).text(), "small Shoe 2");
    const zip = await at("tok/zip");
    assert.equal(zip.status, 200);
    assert.ok((await zip.arrayBuffer()).byteLength > 500);
    assert.equal(listReads, 1);
    assert.equal(drawn.length, 12);
    assert.ok(mostAtOnce <= 3, `${mostAtOnce} at once`);
    // Opening the page again gets a fresh list
    assert.match(await (await at("tok")).text(), /11 new arrival stories/);
    assert.equal((await at("bad")).status, 404);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("a layout can be tried without changing the store's own", async () => {
  const { storyImage } = require("../src/services/stories.service.js");
  const item = { product_id: "99", size: "Size 10", price: "$1", variants: [PRODUCTS[0]] };
  layouts.length = 0;
  await storyImage(STORE, item);
  await storyImage(STORE, item, "magazine");
  await storyImage(STORE, item, "magazine"); // kept from the last one
  await storyImage({ ...STORE, story_layout: "gone" }, item); // unknown: classic, also kept
  assert.deepEqual(layouts, ["classic", "magazine"]);
});

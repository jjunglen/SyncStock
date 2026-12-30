// node --test server/test
// SyncStock's own accounts aren't counted; everyone else still is. The
// database is pretend.
const test = require("node:test");
const assert = require("node:assert");

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let counted = [];
const ITEM = { id: "11111111-1111-4111-8111-111111111111", store_id: "s", shopify_product_id: "5", shopify_variant_id: "9", available: 1, product_name: "Zed" };
const STORE = { id: "s", storefront_url: "https://shop.example", status: "active" };
const PEOPLE = { lab: { id: "lab", email: "TheLabDTX@gmail.com" }, jp: { id: "jp", email: "jpjunglen@syncstock.io" }, sam: { id: "sam", email: "sam@test.dev" } };
const AlertClick = {
  create: async (row) => { counted.push(row.channel); return { id: "c1" }; },
  bulkCreate: async (rows) => rows.map((r, i) => { counted.push(r.channel); return { id: `c${i}` }; }),
};
fake("../src/config/database.js", { sequelize: { query: async () => counted.push("open") } });
fake("../src/models/index.js", {
  AlertClick,
  Account: { findByPk: async (id) => PEOPLE[id] || null },
  Inventory: { findOne: async () => ITEM, findByPk: async () => ITEM, findAll: async () => [ITEM] },
  NotificationLog: { update: async () => {} },
  SavedCart: { destroy: async () => {} },
  Store: { findByPk: async () => STORE },
  User: { findOne: async () => ({ id: "u" }) },
});
fake("../src/utils/jwt.js", { verifyEmailLoginToken: (t) => ({ id: t, store_id: "s" }) });
fake("../src/utils/emailClicks.js", { countEmailClick: () => {} });
fake("../src/utils/storeUrl.js", { storeBaseUrl: () => "https://s.example" });
fake("../src/services/attribution.service.js", { CLICK_ATTRIBUTE: "syncstock_click_id", UUID_RE: /^[0-9a-f-]{36}$/ });
fake("../src/services/channel.service.js", { salesCreditParam: async () => "" });

const { recordProductClick } = require("../src/services/productClick.service.js");
const { trackRedirect, createCartCheckout } = require("../src/controllers/redirect.controller.js");

const call = async (handler, req) => {
  counted = [];
  let went = null;
  const res = { status: () => res, end: () => res, json: (b) => { went = b.data?.url; return res; }, redirect: (u) => { went = u; } };
  await handler({ headers: {}, query: {}, body: {}, store: STORE, ip: "1", ...req }, res);
  return { counted, went };
};
const open = (account) => call(recordProductClick, { account, body: { product_id: "5", source: "page" } });
const buy = (account, query = {}) => call(trackRedirect, { account, query: { inventory_id: ITEM.id, ...query } });
const cart = (account, body = {}) => call(createCartCheckout, { account, body: { inventory_ids: [ITEM.id], ...body } });

for (const who of ["lab", "jp"]) {
  test(`${who}: nothing is counted, and the cart still opens`, async () => {
    const me = PEOPLE[who];
    assert.deepEqual((await open(me)).counted, []);
    for (const r of [await buy(me), await buy(null, { t: who }), await cart(me), await cart(me, { buy_now: true })]) {
      assert.deepEqual(r.counted, []);
      assert.equal(r.went, "https://shop.example/cart/9:1?storefront=true");
    }
  });
}

test("shoppers, signed in or not, still count", async () => {
  assert.deepEqual((await open(PEOPLE.sam)).counted, ["open"]);
  assert.deepEqual((await open(undefined)).counted, ["open"]);
  assert.deepEqual((await buy(PEOPLE.sam)).counted, ["buy_now"]);
  assert.deepEqual((await buy(undefined)).counted, ["buy_now"]);
  assert.deepEqual((await buy(undefined, { t: "sam" })).counted, ["email"]);
  const c = await cart(PEOPLE.sam);
  assert.deepEqual(c.counted, ["cart"]);
  assert.match(c.went, /syncstock_click_id\]=c0/);
  assert.deepEqual((await cart(PEOPLE.sam, { buy_now: true })).counted, ["buy_now"]);
});

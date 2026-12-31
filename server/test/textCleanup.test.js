// node --test server/test
// Coming soon descriptions, and special characters in the activity search.
// The database is pretend.
const test = require("node:test");
const assert = require("node:assert");

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let asked = null;
const sequelize = { define: () => ({}), query: async (sql, { replacements } = {}) => { asked = replacements; return [[]]; } };
const model = { getAttributes: () => ({ category: { values: ["sneakers"] } }), findAll: async () => [] };
const ROW = { shopify_product_id: "1", product_name: "Jordan 4", category: "sneakers", image_url: null, price: "200", size: "9M/10.5W", available: 0, online_store: false, description: "<p>Classic  shoes,</p>\n<p>size runs small</p>" };
fake("../src/config/database.js", { sequelize });
fake("../src/models/index.js", new Proxy({ sequelize, Inventory: { ...model, findAll: async () => [ROW] } }, { get: (all, name) => all[name] || model }));
fake("../src/services/comingSoonStockx.service.js", { withStockxDetails: async (list) => list });

const { comingSoonList } = require("../src/controllers/inventory.controller.js");
const { getActivity } = require("../src/controllers/analytics.controller.js");

test("a Coming soon description keeps every letter", async () => {
  const [item] = await comingSoonList({ id: "s", enabled_categories: ["sneakers"] });
  assert.equal(item.description, "Classic shoes, size runs small");
});

test("searching activity for % or _ looks for that character", async () => {
  const res = { status: () => res, json: () => res };
  const search = async (q) => { await getActivity({ store: { id: "s" }, query: { q } }, res); return asked.like; };
  assert.equal(await search("100%"), "%100\\%%");
  assert.equal(await search("a_b"), "%a\\_b%");
  assert.equal(await search("jordan 4"), "%jordan 4%");
});

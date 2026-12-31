// node --test server/test
// The merchant's customer numbers and list. The database is pretend.
const test = require("node:test");
const assert = require("node:assert");
const { Op } = require("sequelize");

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const DAY = 86400000;
const person = (id, days, more) => ({ id, store_id: "s", role: "user", signup_source: null, created_at: new Date(Date.now() - days * DAY), Account: { full_name: `Person ${id}`, email: `${id}@test.dev`, password_hash: "secret" }, ...more });
const PEOPLE = [
  person("a", 0.1),
  person("b", 6.9, { signup_source: "instore" }),
  person("c", 7.1, { signup_source: "shopify_floating" }),
  person("d", 29, { signup_source: "app" }),
  person("e", 200),
  person("owner", 300, { role: "admin" }),
  person("x", 1, { store_id: "other" }),
];
const matching = (where) =>
  PEOPLE.filter((p) =>
    Object.entries(where).every(([key, v]) => (Array.isArray(v) ? v.includes(p[key]) : v?.[Op.gte] ? p[key] >= v[Op.gte] : p[key] === v)),
  );
fake("../src/config/database.js", { sequelize: { query: async () => [], define: () => ({}) } });
const model = { getAttributes: () => ({ category: { values: [] } }) };
fake("../src/models/index.js", new Proxy({
  User: {
    count: async ({ where }) => matching(where).length,
    findAll: async ({ where, limit }) => matching(where).slice(0, limit),
    findAndCountAll: async ({ where, limit, offset }) => ({ count: matching(where).length, rows: matching(where).slice(offset, offset + limit) }),
  },
}, { get: (all, name) => all[name] || model }));

const { getCustomerCount } = require("../src/controllers/analytics.controller.js");
const { getCustomers } = require("../src/controllers/customers.controller.js");
const ask = async (handler, query = {}) => {
  let out;
  const res = { status: () => res, json: (b) => { out = b; return res; } };
  await handler({ store: { id: "s" }, query }, res);
  return out;
};

test("the total is this store's customers, without its own admin", async () => {
  const { data } = await ask(getCustomerCount);
  assert.deepEqual([data.count, data.last_7_days, data.last_30_days, data.from_website, data.in_store], [5, 2, 4, 1, 1]);
  assert.deepEqual(data.latest.map((c) => c.id), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(Object.keys(data.latest[0]).sort(), ["email", "full_name", "id", "joined_at", "signup_source"]);
});

test("the list matches the totals, all time or lately", async () => {
  const all = await ask(getCustomers);
  assert.equal(all.meta.total, 5);
  assert.equal(all.data[1].signup_source, "instore");
  assert.ok(all.data[0].joined_at);
  assert.equal((await ask(getCustomers, { days: "7" })).meta.total, 2);
  assert.equal((await ask(getCustomers, { days: "30" })).meta.total, 4);
  assert.equal((await ask(getCustomers, { days: "x" })).meta.total, 5);
});

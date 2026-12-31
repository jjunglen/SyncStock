const test = require("node:test");
const assert = require("node:assert");
const { Store } = require("../src/models/index.js");
const { storeBySubdomain, forgetStores } = require("../src/services/storeLookup.service.js");
const { storeFromOrigin } = require("../src/middleware/storeFromOrigin.middleware.js");

const saved = (over = {}) => Store.build({ id: "3f1f3c1e-0000-4000-8000-000000000001", name: "Test", subdomain: "test-store", status: "active", enabled_categories: ["sneakers"], ...over }, { isNewRecord: false, raw: true });

test("a store is looked up once for reads that follow each other, and each gets its own copy", async (t) => {
  forgetStores();
  const asked = t.mock.method(Store, "findOne", async () => saved());
  await storeBySubdomain("test-store");
  const a = await storeBySubdomain("test-store");
  const b = await storeBySubdomain("test-store");
  assert.equal(asked.mock.callCount(), 1);
  a.categoryFold = ["other"];
  a.enabled_categories.push("clothing");
  assert.equal(b.categoryFold, undefined);
  assert.deepEqual(b.enabled_categories, ["sneakers"]);
  assert.equal(b.name, "Test");
  assert.equal(b.isNewRecord, false);
  assert.equal(b.changed(), false);
});

test("a write asks the database, and a changed store is asked for again", async (t) => {
  forgetStores();
  const asked = t.mock.method(Store, "findOne", async () => saved());
  await storeBySubdomain("test-store");
  await storeBySubdomain("test-store", { fresh: true });
  assert.equal(asked.mock.callCount(), 2);
  await Store.runHooks("afterUpdate", saved(), {});
  await storeBySubdomain("test-store");
  assert.equal(asked.mock.callCount(), 3);
  await Store.runHooks("afterBulkUpdate", {});
  await storeBySubdomain("test-store");
  assert.equal(asked.mock.callCount(), 4);
});

test("a lookup already under way when the store changed isn't kept", async (t) => {
  forgetStores();
  let answer;
  const asked = t.mock.method(Store, "findOne", () => new Promise((r) => (answer = r)));
  const slow = storeBySubdomain("test-store");
  forgetStores();
  answer(saved());
  await slow;
  const again = storeBySubdomain("test-store");
  answer(saved());
  await again;
  assert.equal(asked.mock.callCount(), 2);
});

test("a store that's missing or switched off is never kept", async (t) => {
  forgetStores();
  for (const store of [null, saved({ status: "suspended" })]) {
    const asked = t.mock.method(Store, "findOne", async () => store);
    await storeBySubdomain("test-store");
    await storeBySubdomain("test-store");
    assert.equal(asked.mock.callCount(), 2);
    asked.mock.restore();
  }
});

test("the store comes from the page's address, only for a store's own https page", () => {
  const from = (headers) => {
    const req = { headers };
    storeFromOrigin(req, {}, () => {});
    return req.headers["x-store-subdomain"];
  };
  assert.equal(from({ origin: "https://laboratory.syncstock.io" }), "laboratory");
  assert.equal(from({ origin: "https://laboratory.syncstock.io", "x-store-subdomain": "other" }), "other");
  for (const origin of [undefined, "capacitor://localhost", "https://www.syncstock.io", "https://app.syncstock.io", "http://laboratory.syncstock.io", "https://laboratory.syncstock.io.evil.com", "https://a.b.syncstock.io"]) assert.equal(from({ origin }), undefined);
});

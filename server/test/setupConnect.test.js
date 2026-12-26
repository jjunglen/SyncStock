const { test, beforeEach } = require("node:test");
const assert = require("node:assert");
// Nothing here reaches a database or Shopify: both are replaced below
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
process.env.FRONTEND_URL = "https://front.test";

const channel = require("../src/services/channel.service.js");
const billing = require("../src/services/billing.service.js");
const models = require("../src/models/index.js");
const calls = [];
let connect;
channel.connect = async (store) => (calls.push("connect"), connect(store));
billing.isBillingExempt = async () => false;
billing.createSubscription = async () => (calls.push("subscribe"), { confirmationUrl: "https://shopify.test/approve", subscriptionId: "sub-1" });
billing.cancelSubscription = async () => calls.push("cancel");
billing.subscriptionStatus = async () => "ACTIVE";
require("../src/services/catalogSync.service.js").syncCatalog = async () => (calls.push("sync"), { products: 0 });
models.SetupEvent.findOne = async () => null;
models.SetupEvent.create = async () => {};
const { selectPlan, billingCallback } = require("../src/controllers/store.controller.js");

const makeStore = (more = {}) => ({
  id: "11111111-1111-1111-1111-111111111111", shopify_app: "public", shopify_domain: "x.myshopify.com",
  status: "pending", onboarding_step: "plan", billing_status: null, pending_subscriptions: [],
  async update(f) { Object.assign(this, f); }, ...more,
});
const send = async (handler, req) => {
  const out = { code: 200 };
  const res = { status: (c) => ((out.code = c), res), json: (b) => ((out.body = b), res), redirect: (u) => ((out.to = u), res) };
  await handler(req, res);
  return out;
};
const refuse = (code, message) => async () => { throw Object.assign(new Error(message), { code, userFacing: true }); };
beforeEach(() => { calls.length = 0; connect = async () => ({ id: "c" }); });

test("a store Shopify won't connect stays in setup, not live, not charged", async () => {
  for (const plan of ["free", "starter"]) {
    calls.length = 0;
    connect = refuse("MARKET", "Your store doesn't sell to the United States yet.");
    const store = makeStore();
    const r = await send(selectPlan, { store, body: { plan } });
    assert.equal(r.code, 409);
    assert.equal(r.body.code, "MARKET");
    assert.equal(store.status, "pending");
    assert.equal(store.onboarding_step, "plan");
    assert.deepEqual(calls, ["connect"]);
  }
});

test("Shopify being down keeps its error away from the merchant and can be tried again", async () => {
  connect = async () => { throw new Error("Shopify returned 503 for x"); };
  const store = makeStore();
  const r = await send(selectPlan, { store, body: { plan: "free" } });
  assert.equal(r.body.code, "CONNECT");
  assert.doesNotMatch(r.body.message, /503/);
  connect = async () => ({ id: "c" });
  assert.equal((await send(selectPlan, { store, body: { plan: "free" } })).code, 200);
  assert.equal(store.status, "active");
});

test("connected: live on Free, and the paid plan goes to Shopify", async () => {
  const free = makeStore();
  await send(selectPlan, { store: free, body: { plan: "free" } });
  assert.deepEqual([free.status, free.onboarding_step], ["active", "complete"]);
  assert.ok(free.channel_connected_at);
  const paid = makeStore();
  const r = await send(selectPlan, { store: paid, body: { plan: "starter" } });
  assert.equal(r.body.data.confirmation_url, "https://shopify.test/approve");
  assert.equal(paid.plan, "free");
});

test("the custom-app store isn't a channel store and never connects", async () => {
  const store = makeStore({ shopify_app: "custom" });
  await send(selectPlan, { store, body: { plan: "free" } });
  assert.equal(store.status, "active");
  assert.ok(!calls.includes("connect"));
});

test("paid but not connected: plan kept, not live; finishing never charges twice", async () => {
  connect = refuse("MARKET", "No US market");
  const store = makeStore({ pending_subscriptions: [{ id: "sub-1", plan: "starter" }] });
  models.Store.findByPk = async () => store;
  const r = await send(billingCallback, { query: { store: store.id, setup: "1" } });
  assert.match(r.to, /onboarding\/setup\?billing=approved$/);
  assert.deepEqual([store.status, store.onboarding_step, store.plan], ["pending", "plan", "starter"]);
  connect = async () => ({ id: "c" });
  calls.length = 0;
  await send(selectPlan, { store, body: { plan: "starter" } });
  assert.deepEqual([store.status, store.plan], ["active", "starter"]);
  assert.ok(!calls.includes("subscribe"));
});

test("paid, then picks Free: the paid plan is cancelled", async () => {
  const store = makeStore({ billing_status: "active", plan: "starter", shopify_subscription_id: "sub-1" });
  await send(selectPlan, { store, body: { plan: "free" } });
  assert.ok(calls.includes("cancel"));
  assert.equal(store.plan, "free");
});

test("currency and market refusals are recognised", () => {
  assert.equal(channel.currencyProblem("COP").code, "CURRENCY");
  assert.equal(channel.currencyProblem("USD"), null);
  assert.equal(channel.marketProblem([{ message: "The store's markets don't cover these countries: US" }]).code, "MARKET");
  assert.equal(channel.marketProblem([{ message: "Connection handle has already been taken" }]), null);
});

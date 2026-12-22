const { test } = require("node:test");
const assert = require("node:assert");
const { setupProgress } = require("../src/utils/setupProgress.js");

const day = (n) => new Date(Date.UTC(2026, 11, n));
const event = (event, n, more = {}) => ({ event, ok: true, detail: null, times: 1, created_at: day(n), updated_at: day(n), ...more });

test("a store from before events were kept: installed, no login", () => {
  const s = setupProgress({ onboarding_step: "account", billing_status: null, created_at: day(1) }, null, []);
  assert.equal(s.stopped, "Installed SyncStock, but hasn't created a login.");
  assert.deepEqual(s.steps.map((x) => x.done), [true, false, false, false]);
  assert.equal(s.history.length, 1);
  assert.equal(s.problem, null);
});

test("a paid plan never approved in Shopify says so", () => {
  const s = setupProgress({ onboarding_step: "plan", billing_status: "expired", created_at: day(13) }, day(14), []);
  assert.match(s.stopped, /before it expired/);
  assert.deepEqual(s.steps.map((x) => x.done), [true, true, true, false]);
  assert.deepEqual(s.history.map((h) => h.text), ["Created a login", "Installed SyncStock"]);
});

test("the error they saw on the step they're on is shown, not one they got past", () => {
  const store = { onboarding_step: "subdomain", billing_status: null, created_at: day(1) };
  const events = [event("account", 3), event("account", 2, { ok: false, detail: "Incorrect password", times: 3 }), event("installed", 1)];
  assert.equal(setupProgress(store, day(3), events).problem, null);
  const stuck = setupProgress({ ...store, onboarding_step: "account" }, null, events.slice(1));
  assert.deepEqual([stuck.problem.message, stuck.problem.times], ["Incorrect password", 3]);
  assert.equal(stuck.history.length, 2);
});

test("opening the form is counted", () => {
  const events = [event("opened_setup", 4, { detail: "account", times: 2 }), event("opened_setup", 2, { detail: "account" })];
  const s = setupProgress({ onboarding_step: "account", created_at: day(1) }, null, events);
  assert.equal(s.stopped, "Opened the login form 3 times, but hasn't created a login.");
  assert.equal(+s.last_seen_at, +day(4));
});

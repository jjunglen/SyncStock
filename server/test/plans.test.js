const test = require("node:test");
const assert = require("node:assert/strict");
const { readChoice, hasApp, monthlyPrice, forSale } = require("../src/utils/plans.js");

const selling = (list, run) => {
  const before = process.env.PLANS_FOR_SALE;
  process.env.PLANS_FOR_SALE = list;
  try { run(); } finally { if (before === undefined) delete process.env.PLANS_FOR_SALE; else process.env.PLANS_FOR_SALE = before; }
};

test("only Free and Starter can be bought until the rest are switched on", () => {
  selling("", () => {
    assert.equal(readChoice({ plan: "starter" }).choice.plan, "starter");
    for (const body of [{ plan: "pro" }, { plan: "scale" }, { plan: "starter", app_addon: true }, { plan: "internal" }, { plan: "x" }, {}]) assert.ok(readChoice(body).error, JSON.stringify(body));
  });
  selling("app, Pro", () => {
    assert.equal(forSale("scale"), false);
    assert.deepEqual(readChoice({ plan: "pro", extra_cap: 30 }).choice, { plan: "pro", app_addon: false, extra_cap: 30 });
  });
});
test("only what a plan offers", () => selling("app,pro,scale", () => {
  assert.ok(readChoice({ plan: "starter", extra_cap: 15 }).error);
  assert.ok(readChoice({ plan: "pro", app_addon: true }).error); // it's included
  assert.ok(readChoice({ plan: "pro", extra_cap: 9999 }).error);
  assert.ok(readChoice({ plan: "free", app_addon: true }).error);
}));
test("prices, and who has the app", () => {
  assert.deepEqual([{ plan: "free" }, { plan: "starter" }, { plan: "starter", app_addon: true }, { plan: "pro" }, { plan: "scale" }, { plan: "internal" }].map((s) => [monthlyPrice(s), hasApp(s)]),
    [[0, false], [19, false], [29, true], [49, true], [99, true], [0, true]]);
});

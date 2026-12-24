const test = require("node:test");
const assert = require("node:assert");
const { mergeSources } = require("../src/utils/salesBySource.js");

test("clicks and sales join up, best earner first", () => {
  const rows = mergeSources(
    [{ channel: "story", clicks: 90 }, { channel: "email", clicks: 12 }],
    [{ channel: "email", sales: 2, assisted: 1, revenue: 400 }, { channel: "story", sales: 1, assisted: 0, revenue: 150 }],
  );
  assert.deepEqual(rows, [
    { channel: "email", clicks: 12, sales: 2, assisted: 1, revenue: 400 },
    { channel: "story", clicks: 90, sales: 1, assisted: 0, revenue: 150 },
  ]);
});

test("a sale whose click was before this period still shows; LabSync has no clicks to count", () => {
  const rows = mergeSources([], [{ channel: "cart", sales: 1, assisted: 0, revenue: 50 }, { channel: "labsync", sales: 1, assisted: 0, revenue: 20 }]);
  assert.deepEqual(rows.map((r) => [r.channel, r.clicks]), [["cart", 0], ["labsync", null]]);
  assert.deepEqual(mergeSources([], []), []);
});

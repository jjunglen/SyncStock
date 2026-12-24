const test = require("node:test");
const assert = require("node:assert");
const { upcoming, today } = require("../src/services/releases.service.js");
const { sameStyle } = require("../src/utils/styleCode.js");

const NOW = Date.parse("2026-12-24T18:00:00Z");
const shoe = (title, releaseDate, more = {}) => ({ productId: title, urlKey: "k", styleId: "IX0206-001", productType: "sneakers", title, brand: "Jordan", image_url: null, productAttributes: { releaseDate, retailPrice: 215 }, ...more });
const names = (list) => upcoming(list, NOW).map((x) => x.name);

test("upcoming: the last 30 days and the next two months, by date", () => {
  assert.deepStrictEqual(names([shoe("Too far", "2027-02-25"), shoe("Feb", "2027-02-24"), shoe("Today", "2026-12-24"), shoe("Yesterday", "2026-12-23"), shoe("Edge", "2026-11-24"), shoe("Too old", "2026-11-23"), shoe("Jan", "2027-01-16")]), ["Edge", "Yesterday", "Today", "Jan", "Feb"]);
});

test("upcoming: no date, a broken date or years away is left out", () => {
  assert.deepStrictEqual(names([shoe("A", null), shoe("B", "soon"), shoe("C", "2029-01-01"), shoe("D", "2027-13-45"), { productType: "sneakers" }]), []);
});

test("upcoming: sneakers only, no toddler sizes, each once", () => {
  assert.deepStrictEqual(names([shoe("X (TD)", "2027-01-09"), shoe("X (PS)", "2027-01-09"), shoe("X (GS)", "2027-01-09"), shoe("X (GS)", "2027-01-09"), shoe("Card box", "2027-02-06", { productType: "collectibles" })]), ["X (GS)"]);
});

test("today: still the day before in the US just after midnight UTC", () => {
  assert.strictEqual(today(Date.parse("2027-01-01T03:00:00Z")), "2026-12-31");
});

test("style codes: the same however they're written, never a loose one", () => {
  assert.ok(sameStyle("IX0206-001", "ix0206 001"));
  assert.ok(sameStyle("440888-106", "440888106"));
  assert.ok(!sameStyle("IX0206-001", "IX0206-002"));
  assert.ok(!sameStyle("TEE", "TEE"));
  assert.ok(!sameStyle("", ""));
  assert.ok(!sameStyle(null, "IX0206-001"));
});

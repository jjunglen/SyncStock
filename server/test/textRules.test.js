const test = require("node:test");
const assert = require("node:assert/strict");
const { textsCanGo, usMobile } = require("../src/utils/textRules.js");

const TZ = "America/Chicago"; // UTC-6 in December
const at = (h, m = 0, day = 22) => Date.UTC(2026, 11, day, h + 6, m);

test("something every 5 minutes, all day: 5 texts, an hour apart, from 8am", () => {
  const sent = [];
  for (let t = at(0); t < at(24); t += 5 * 6e4) if (textsCanGo(sent, t, TZ)) sent.push(t);
  assert.deepEqual(sent, [8, 9, 10, 11, 12].map((h) => at(h)));
});
test("none from 9pm to 8am, where they are", () => {
  assert.equal(textsCanGo([], at(20, 59), TZ), true);
  assert.equal(textsCanGo([], at(21), TZ), false);
  assert.equal(textsCanGo([], at(7, 59), TZ), false);
  assert.equal(textsCanGo([], at(9), "America/Los_Angeles"), false); // 7am there
});
test("yesterday's don't count today", () => {
  const five = [15, 16, 17, 18, 19].map((h) => at(h, 0, 21));
  assert.equal(textsCanGo(five, at(20, 30, 21), TZ), false);
  assert.equal(textsCanGo(five, at(8), TZ), true);
});
test("US mobile numbers, however they're typed", () => {
  for (const ok of ["(972) 555-0123", "+1 972 555 0123", "1-972-555-0123", "9725550123"]) assert.equal(usMobile(ok), "+19725550123");
  // UK, Mexico, Canada, Jamaica, toll-free, paid line, short, not a number
  for (const no of ["+44 7911 123456", "+52 55 1234 5678", "+1 416 555 0123", "876-555-0123", "800 555 0123", "900 555 0123", "555-0123", "abc", "", null, "+9725550123"]) assert.equal(usMobile(no), null, String(no));
});

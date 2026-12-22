const test = require("node:test");
const assert = require("node:assert/strict");
const { arrivalsCanGo, arrivalsBuzz, afterArrivals, paceAlerts, localTime, isZone } = require("../src/utils/notifyPace.js");

const TZ = "America/Chicago"; // UTC-6 in December
const at = (h, m = 0, day = 22) => Date.UTC(2026, 11, day, h + 6, m);
// Something lands every 5 minutes, all day and night: when does it go out?
const day = (pace, days = 1) => {
  let s = { pace, timezone: TZ };
  const sent = [];
  for (let t = at(0); t < at(0) + days * 864e5; t += 5 * 6e4) {
    if (!arrivalsCanGo(s, t)) continue;
    s = { ...s, ...afterArrivals(s, t, arrivalsBuzz(s, t)) };
    sent.push(`${localTime(t, TZ).day.slice(8)}:${localTime(t, TZ).hour}`);
  }
  return sent;
};

test("hourly: 3 a day, an hour apart, from 8am, and again the next day", () => {
  assert.deepEqual(day("hourly", 2), ["22:8", "22:9", "22:10", "23:8", "23:9", "23:10"]);
  assert.deepEqual(day(undefined), ["22:8", "22:9", "22:10"]); // the default
});
test("once a day: one, at 6pm", () => assert.deepEqual(day("daily", 2), ["22:18", "23:18"]));
test("right away: everything, but not from 10pm to 8am", () => {
  const sent = day("now");
  assert.equal(sent.length, 14 * 12);
  assert.ok(sent.every((x) => +x.slice(3) >= 8 && +x.slice(3) < 22));
});
test("quiet hours follow where they are", () => {
  const t = at(6, 30); // 6:30am in Chicago, 7:30 in New York, 12:30 in London
  assert.equal(arrivalsCanGo({ timezone: "Europe/London" }, t), true);
  assert.equal(arrivalsCanGo({ timezone: "America/New_York" }, t), false);
  assert.equal(arrivalsCanGo({ timezone: "Not/Real" }, at(9)), true); // back to the default
});
test("3 sounds a day, whatever number of stores", () => {
  const s = { timezone: TZ, new_day: "2026-12-22", buzz_count: 1 };
  assert.equal(arrivalsBuzz(s, at(12), 1), true);
  assert.equal(arrivalsBuzz(s, at(12), 2), false);
  assert.equal(arrivalsBuzz({ ...s, new_day: "2026-12-21", buzz_count: 3 }, at(12), 0), true);
});
test("alerts: the first makes a sound, the rest of the hour adds up quietly", () => {
  let s = {};
  const seen = [];
  for (const [m, n] of [[0, 1], [10, 2], [59, 1], [61, 1]]) {
    const p = paceAlerts(s, at(3, m), n);
    s = { ...s, ...p.next };
    seen.push([p.quiet, p.total]);
  }
  assert.deepEqual(seen, [[false, 1], [true, 3], [true, 4], [false, 1]]);
});
test("time zones", () => {
  assert.equal(isZone("America/Denver"), true);
  for (const bad of ["", null, "x".repeat(80), "Mars/Base", 5]) assert.equal(isZone(bad), false);
});

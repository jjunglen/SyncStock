// How often a shopper's phone buzzes. A pair they set an alert for goes out
// right away; anything else that's new in their size waits its turn.
//   Alerts   — the first one buzzes. More within the hour update that same
//              notification without a sound ("3 of your alerts just hit").
//   Arrivals — by their "How often" setting, never overnight:
//              hourly (the default): one an hour per store, 3 a day
//              daily: one summary in the evening
//              now: as they land
// Whatever waits is already in their inbox (Alerts → New for you).
const HOUR = 60 * 60 * 1000;
const PACES = ["now", "hourly", "daily"];
const PER_DAY = 3;
const QUIET_FROM = 22; // 10pm
const QUIET_TO = 8; // 8am
const DAILY_AT = 18; // 6pm
// Until their browser or phone tells us where they are
const DEFAULT_ZONE = "America/Chicago";

const isZone = (zone) => {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

// { hour: 0-23, day: "2026-12-22" } where the shopper is
const localTime = (now, zone) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: isZone(zone) ? zone : DEFAULT_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
  }).formatToParts(new Date(now));
  const get = (type) => parts.find((p) => p.type === type).value;
  return { hour: Number(get("hour")), day: `${get("year")}-${get("month")}-${get("day")}` };
};

const ms = (date) => (date ? new Date(date).getTime() : 0);
const today = (state, field, day) => (state.new_day === day ? state[field] || 0 : 0);

// Can what's waiting go out now? state: this store's NotifyPace row, or {}
const arrivalsCanGo = (state, now) => {
  const { hour, day } = localTime(now, state.timezone);
  if (hour >= QUIET_FROM || hour < QUIET_TO) return false;
  const pace = PACES.includes(state.pace) ? state.pace : "hourly";
  if (pace === "now") return true;
  const sent = today(state, "new_count", day);
  if (pace === "daily") return hour >= DAILY_AT && sent === 0;
  return sent < PER_DAY && now - ms(state.new_at) >= HOUR;
};

// Does it make a sound? 3 a day counts every store they follow; past that
// it still shows, silently. buzzed: today's buzzes at their other stores.
const arrivalsBuzz = (state, now, buzzed = 0) =>
  state.pace === "now" || today(state, "buzz_count", localTime(now, state.timezone).day) + buzzed < PER_DAY;

const afterArrivals = (state, now, buzz) => {
  const { day } = localTime(now, state.timezone);
  return { new_at: new Date(now), new_day: day, new_count: today(state, "new_count", day) + 1, buzz_count: today(state, "buzz_count", day) + (buzz ? 1 : 0) };
};

// total: how many hit since the last buzz, this batch included
const paceAlerts = (state, now, n) => {
  const quiet = !!state.alert_at && now - ms(state.alert_at) < HOUR;
  const total = (quiet ? state.alert_count || 0 : 0) + n;
  return { quiet, total, next: { alert_at: quiet ? state.alert_at : new Date(now), alert_count: total } };
};

module.exports = { HOUR, PACES, PER_DAY, isZone, localTime, arrivalsCanGo, arrivalsBuzz, afterArrivals, paceAlerts };

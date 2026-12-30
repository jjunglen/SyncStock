// node --test server/test
// The "still in your cart" and "still interested?" emails: who gets one,
// when, and what's in it. The database is pretend and emails are caught.
const test = require("node:test");
const assert = require("node:assert");
const { Op } = require("sequelize");
process.env.BUSINESS_ADDRESS = "1 Test St, Dallas, TX";
process.env.JWT_SECRET ||= "test";
process.env.BACKEND_URL = "https://api.test";
process.env.FRONTEND_URL = "https://front.test";

const fake = (path, exports) => {
  const file = require.resolve(path);
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOON = Date.parse("2027-01-13T18:00:00Z"); // Wednesday noon in Dallas
const ago = (ms) => new Date(NOON - ms);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db;
const val = (x) => (x instanceof Date ? x.getTime() : x);
const fits = (row, where = {}) =>
  (where[Op.or] ? where[Op.or].some((w) => fits(row, w)) : true) &&
  Object.entries(where).every(([k, want]) => {
    const got = val(row[k]);
    if (Array.isArray(want)) return want.includes(got);
    if (want && typeof want === "object" && !(want instanceof Date)) {
      return Object.getOwnPropertySymbols(want).every((op) => {
        const w = val(want[op]);
        if (op === Op.gt) return got > w;
        if (op === Op.gte) return got >= w;
        if (op === Op.lt) return got < w;
        if (op === Op.ne || op === Op.not) return got !== w;
        throw new Error("op");
      });
    }
    return (got ?? null) === val(want);
  });
const table = (name) => ({
  findAll: async ({ where } = {}) => db[name].filter((r) => fits(r, where)),
  findByPk: async (key) => db[name].find((r) => r.id === key) || null,
  count: async ({ where }) => db[name].filter((r) => fits(r, where)).length,
  destroy: async ({ where }) => { db[name] = db[name].filter((r) => !fits(r, where)); },
  findOrCreate: async ({ where, defaults }) => {
    const old = db[name].find((r) => fits(r, where));
    if (old) return [old, false];
    const row = { id: "f1", ...where, ...defaults, destroy: async () => { db[name] = db[name].filter((r) => r !== row); } };
    db[name].push(row);
    return [row, true];
  },
});
fake("../src/models/index.js", {
  sequelize: {
    query: async (sql, { replacements: r }) => {
      if (/DISTINCT/.test(sql)) return [...new Set(db.opens.filter((o) => r.ids.includes(o.store_id) && o.updated_at >= r.from).map((o) => o.visitor))].map((visitor) => ({ visitor }));
      const by = Map.groupBy(db.opens.filter((o) => o.store_id === r.store && o.visitor === r.visitor && o.created_at >= r.from), (o) => o.product);
      return [...by].map(([product, l]) => ({ id: product, first: new Date(Math.min(...l.map((o) => o.created_at))), last: new Date(Math.max(...l.map((o) => o.updated_at))) }));
    },
  },
  ...Object.fromEntries(["Store", "User", "Account", "Alert", "Inventory", "Purchase", "NotifyPace", "ReminderEmail", "SavedCart", "FollowupEmail", "PendingNotification", "WaitingArrival"].map((n) => [n, table(n)])),
});
let mail;
let down = false;
fake("../src/services/email.service.js", { sendFollowupEmail: async (m) => { if (down) throw new Error("down"); mail.push(m); }, sendReminderEmail: async () => {} });
fake("../src/services/notification.service.js", { buildDashboardUrl: (s, i) => `https://s.test/${i}` });
fake("../src/services/alert.service.js", { meetsPreferences: () => true });

const { sendFollowups } = require("../src/services/followup.service.js");
const run = async (now = NOON) => {
  mail = [];
  await sendFollowups({ now, pauseMs: 0 });
  return mail.map((m) => `${m.kind}: ${m.items.map((i) => i.product_name).join(", ")}${m.picks.length ? ` + ${m.picks.map((i) => i.product_name).join(", ")}` : ""}`);
};
const SAM = id(1);
const pair = (n, name, over = {}) => ({ id: id(n), shopify_product_id: String(n), store_id: "s", product_name: name, brand: "Nike", category: "sneakers", size: "10M/11.5W", price: 100, available: 1, published: true, ...over });
const opened = (n, first, last, over = {}) => ({ store_id: "s", visitor: SAM, product: String(n), created_at: ago(first), updated_at: ago(last), ...over });
const cart = (hours, ...ns) => ({ user_id: "u1", store_id: "s", inventory_ids: ns.map(id), changed_at: ago(hours * HOUR) });
const reset = (over = {}) => {
  down = false;
  db = {
    Store: [{ id: "s", status: "active", uninstalled_at: null, plan: "starter", followup_since: ago(30 * DAY), enabled_categories: ["sneakers", "clothing"] }],
    User: [{ id: "u1", account_id: SAM, store_id: "s", role: "user", notify_email: true, notify_reminders: true }],
    Account: [{ id: SAM, email: "sam@x.test", email_verified: true, sizes: ["10M/11.5W"] }],
    Inventory: [pair(11, "Nike Dunk Low Panda"), pair(12, "Nike Dunk Low Grey Fog"), pair(13, "Nike Dunk Low UNC", { size: "12M/13.5W" })],
    Purchase: [], NotifyPace: [], ReminderEmail: [], SavedCart: [], FollowupEmail: [], Alert: [], PendingNotification: [], WaitingArrival: [], opens: [], ...over,
  };
};
const LOOKED = () => [opened(11, 30 * HOUR, 26 * HOUR)];

test("a cart: after 3 hours, once, and never again for the same pair", async () => {
  reset({ SavedCart: [cart(2, 11)] });
  assert.deepEqual(await run(), []);
  reset({ SavedCart: [cart(3, 11)] });
  assert.deepEqual(await run(), ["cart: Nike Dunk Low Panda"]);
  assert.deepEqual(await run(), []);
  assert.deepEqual(await run(NOON + 8 * DAY), []);
  db.SavedCart = [{ ...cart(0, 11, 12), changed_at: new Date(NOON + 8 * DAY - 4 * HOUR) }];
  assert.deepEqual(await run(NOON + 8 * DAY), ["cart: Nike Dunk Low Panda, Nike Dunk Low Grey Fog"]);
});

test("a cart: sold pairs and ones they bought are left out; too old is left alone", async () => {
  reset({ SavedCart: [cart(4, 11, 12)] });
  db.Inventory[0].available = 0;
  assert.deepEqual(await run(), ["cart: Nike Dunk Low Grey Fog"]);
  reset({ SavedCart: [cart(4, 11)], Purchase: [{ store_id: "s", user_id: "u1", product_name: "Nike Dunk Low Panda" }] });
  assert.deepEqual(await run(), []);
  reset({ SavedCart: [cart(80, 11)] });
  assert.deepEqual(await run(), []);
});

test("interest: they came back to it, and it's the next day; with more like it in their size", async () => {
  reset({ opens: LOOKED() });
  assert.deepEqual(await run(), ["interest: Nike Dunk Low Panda + Nike Dunk Low Grey Fog"]);
  assert.deepEqual(await run(NOON + 8 * DAY), []);
  // Opened once, or a refresh a minute later
  reset({ opens: [opened(11, 26 * HOUR, 26 * HOUR), opened(12, 26 * HOUR + 60000, 26 * HOUR)] });
  assert.deepEqual(await run(), []);
  // Still the same day
  reset({ opens: [opened(11, 3 * HOUR, HOUR)] });
  assert.deepEqual(await run(), []);
  // On two different days
  reset({ opens: [opened(11, 60 * HOUR, 60 * HOUR), opened(11, 26 * HOUR, 26 * HOUR)] });
  assert.equal((await run()).length, 1);
});

test("interest: not when it's sold, not their size, bought, or from before the store turned it on", async () => {
  reset({ opens: LOOKED() });
  db.Inventory[0].available = 0;
  assert.deepEqual(await run(), []);
  reset({ opens: [opened(13, 30 * HOUR, 26 * HOUR)] });
  assert.deepEqual(await run(), []);
  db.Account[0].sizes = [];
  assert.deepEqual(await run(), ["interest: Nike Dunk Low UNC"]);
  reset({ opens: LOOKED(), Purchase: [{ store_id: "s", user_id: "u1", product_name: "Nike Dunk Low Panda" }] });
  assert.deepEqual(await run(), []);
  reset({ opens: LOOKED() });
  db.Store[0].followup_since = ago(28 * HOUR);
  assert.deepEqual(await run(), []);
});

test("the cart goes first, and one that's almost due is waited for", async () => {
  reset({ opens: LOOKED(), SavedCart: [cart(4, 12)] });
  assert.deepEqual(await run(), ["cart: Nike Dunk Low Grey Fog"]);
  reset({ opens: LOOKED(), SavedCart: [cart(1, 12)] });
  assert.deepEqual(await run(), []);
});

test("one a week at most, whatever the store, and not within a day of the weekly reminder", async () => {
  reset({ SavedCart: [cart(4, 11)], FollowupEmail: [{ id: "x", store_id: "other", account_id: SAM, day: "2027-01-08", sent_at: ago(5 * DAY) }] });
  assert.deepEqual(await run(), []);
  reset({ SavedCart: [cart(4, 11)], ReminderEmail: [{ store_id: "other", account_id: SAM, sent_at: ago(5 * HOUR) }] });
  assert.deepEqual(await run(), []);
});

test("8am to 10pm where they are", async () => {
  for (const [hour, zone, n] of [["2027-01-13T13:30:00Z", null, 0], ["2027-01-13T14:30:00Z", null, 1], ["2027-01-14T04:10:00Z", null, 0], ["2027-01-13T14:30:00Z", "America/Los_Angeles", 0]]) {
    const now = Date.parse(hour);
    reset({ SavedCart: [{ ...cart(0, 11), changed_at: new Date(now - 4 * HOUR) }], NotifyPace: zone ? [{ user_id: "u1", timezone: zone }] : [] });
    assert.equal((await run(now)).length, n, `${hour} ${zone}`);
  }
});

test("switched off, unverified, a free store, our own accounts, or no address: nothing", async () => {
  const off = async (change) => {
    reset({ SavedCart: [cart(4, 11)] });
    change();
    assert.deepEqual(await run(), []);
  };
  await off(() => { db.User[0].notify_reminders = false; });
  await off(() => { db.User[0].notify_email = false; });
  await off(() => { db.User[0].role = "admin"; });
  await off(() => { db.Account[0].email_verified = false; });
  await off(() => { db.Account[0].email = "TheLabDTX@gmail.com"; });
  await off(() => { db.Store[0].plan = "free"; });
  await off(() => { db.Store[0].followup_since = null; });
  await off(() => { process.env.BUSINESS_ADDRESS = ""; });
  process.env.BUSINESS_ADDRESS = "1 Test St, Dallas, TX";
});

test("an email that fails is tried again next time", async () => {
  reset({ SavedCart: [cart(4, 11)] });
  down = true;
  assert.deepEqual(await run(), []);
  down = false;
  assert.deepEqual(await run(), ["cart: Nike Dunk Low Panda"]);
});

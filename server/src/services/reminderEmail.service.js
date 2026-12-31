const { Op } = require("sequelize");
const { Store, User, Account, Alert, Inventory, PendingNotification, WaitingArrival, Purchase, ReminderEmail } = require("../models/index.js");
const { meetsPreferences } = require("./alert.service.js");
const { sendReminderEmail } = require("./email.service.js");
const { buildDashboardUrl } = require("./notification.service.js");
const { businessLine } = require("./emailLayout.js");
const { enabledCategories } = require("../utils/storeSettings.js");
const { isPaid } = require("../utils/plans.js");
const { matchesAnyPick, lineFor, brandOf } = require("../utils/shoeLines.js");

// The weekly reminder: one email with
//   missed — what we told them about in the last two weeks that's still in
//            stock and they haven't bought
//   picks  — new in their size and like what they track or have bought
// Thursdays at 11am Central (jobs/index.js), for stores that turned it on.
//
// It's a marketing email, so: one a week at most per shopper whatever
// number of stores they follow, its own unsubscribe (their alerts stay on),
// an item is only brought up once, and nothing goes out at all until
// BUSINESS_ADDRESS is set (US email law wants a postal address in it).
// What people look at isn't used: the privacy page says views are only
// counted.
const DAY = 24 * 60 * 60 * 1000;
const MISSED_DAYS = 14;
const NEW_DAYS = 30;
const EACH = 4; // at most this many of each
const PICKS_ALONE = 2; // one lone suggestion isn't worth an email

// Not on the Free plan, where every email counts
const canSendReminders = (store) => isPaid(store) || store?.plan === "internal";

const productKey = (item) => String(item.product_name || "").trim().toLowerCase();
// One row per shoe: the first size of it wins
const onePerProduct = (items) => [...new Map(items.toReversed().map((i) => [productKey(i), i])).values()].reverse();

// How much a new item is like what this shopper goes for. 0: not at all.
const likeness = (item, { lines, brands, picks }) => {
  if (matchesAnyPick(item.product_name, picks)) return 3;
  const line = lineFor(item.product_name);
  if (line && lines.has(line)) return 3;
  const brand = (line && brandOf(line)) || item.brand;
  return brand && brands.has(brand) ? 1 : 0;
};

// What to put in one shopper's email at one store: { missed, picks }
const remindersFor = async (store, user, account, now = Date.now()) => {
  const categories = enabledCategories(store);
  const [told, alerts, purchases, waiting, before] = await Promise.all([
    PendingNotification.findAll({ where: { store_id: store.id, user_id: user.id, sent: true }, order: [["created_at", "DESC"]], limit: 500, raw: true }),
    Alert.findAll({ where: { store_id: store.id, user_id: user.id, active: true }, raw: true }),
    Purchase.findAll({ where: { store_id: store.id, user_id: user.id }, attributes: ["product_name"], raw: true }),
    WaitingArrival.findAll({ where: { user_id: user.id }, attributes: ["inventory_id"], raw: true }),
    ReminderEmail.findAll({ where: { account_id: account.id, store_id: store.id }, attributes: ["inventory_ids"], raw: true }),
  ]);
  const bought = new Set(purchases.map(productKey));
  const used = new Set([...before.flatMap((b) => b.inventory_ids || []), ...waiting.map((w) => w.inventory_id)]);

  // Yesterday's news isn't missed yet
  const recent = told.filter((t) => {
    const age = now - new Date(t.created_at).getTime();
    return age > DAY && age < MISSED_DAYS * DAY && !used.has(t.inventory_id);
  });
  const stock = recent.length
    ? await Inventory.findAll({
        where: { id: recent.map((t) => t.inventory_id), store_id: store.id, available: { [Op.gt]: 0 }, category: categories, published: { [Op.not]: false } },
        raw: true,
      })
    : [];
  const missed = onePerProduct(
    recent
      // Their own alerts first, then newest
      .sort((a, b) => !!b.alert_id - !!a.alert_id || new Date(b.created_at) - new Date(a.created_at))
      .map((t) => {
        const item = stock.find((s) => s.id === t.inventory_id);
        if (!item || bought.has(productKey(item))) return null;
        const alert = t.alert_id ? alerts.find((a) => a.id === t.alert_id) : null;
        // They've deleted or paused that alert, or it costs too much now
        if (t.alert_id && (!alert || !meetsPreferences(alert, item))) return null;
        return { ...item, alert_id: t.alert_id };
      })
      .filter(Boolean),
  ).slice(0, EACH);

  let picks = [];
  if (account.sizes?.length) {
    const fresh = await Inventory.findAll({
      where: {
        store_id: store.id,
        available: { [Op.gt]: 0 },
        published: { [Op.not]: false },
        category: categories.filter((c) => ["sneakers", "clothing"].includes(c)),
        size: account.sizes,
        created_at: { [Op.gte]: new Date(now - NEW_DAYS * DAY) },
      },
      order: [["created_at", "DESC"]],
      limit: 400,
      raw: true,
    });
    const names = [...alerts, ...purchases].map((x) => x.product_name).filter(Boolean);
    const lines = new Set(names.map(lineFor).filter(Boolean));
    const taste = { lines, brands: new Set([...lines].map(brandOf).filter(Boolean)), picks: user.size_alert_picks || [] };
    const known = names.length > 0 || taste.picks.length > 0;
    // Already told about it, already in this email, or already theirs
    const seen = new Set([...told.map(productKey), ...missed.map(productKey), ...bought]);
    picks = onePerProduct(fresh)
      .filter((i) => !used.has(i.id) && !seen.has(productKey(i)))
      // Nothing to go on yet: the newest in their size
      .map((i) => ({ item: i, score: known ? likeness(i, taste) : 1 }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, EACH)
      .map((s) => s.item);
  }
  const link = (i) => ({ ...i, inventory_id: i.id, shopify_url: buildDashboardUrl(store, i.id, i.alert_id || null) });
  return { missed: missed.map(link), picks: missed.length || picks.length >= PICKS_ALONE ? picks.map(link) : [] };
};

// One shopper: the first of their stores with something to say. True if an
// email went.
const remindShopper = async (memberships, stores, now) => {
  const week = new Date(now).toISOString().slice(0, 10);
  const account = await Account.findByPk(memberships[0].account_id);
  // Never to an address nobody has confirmed
  if (!account?.email || !account.email_verified) return false;
  if (await ReminderEmail.count({ where: { account_id: account.id, sent_at: { [Op.gt]: new Date(now - 6 * DAY) } } })) return false;

  // The store that hasn't written to them the longest goes first
  const last = new Map(
    (await ReminderEmail.findAll({ where: { account_id: account.id }, order: [["sent_at", "ASC"]], raw: true })).map((r) => [r.store_id, new Date(r.sent_at).getTime()]),
  );
  const order = [...memberships].sort((a, b) => (last.get(a.store_id) || 0) - (last.get(b.store_id) || 0));
  for (const user of order) {
    const store = stores.get(user.store_id);
    const { missed, picks } = await remindersFor(store, user, account, now);
    if (!missed.length && !picks.length) continue;
    // Written down first: if another server has them already, it's refused
    const [row, mine] = await ReminderEmail.findOrCreate({
      where: { account_id: account.id, week },
      defaults: { store_id: store.id, inventory_ids: [...missed, ...picks].map((i) => i.inventory_id), sent_at: new Date(now) },
    });
    if (!mine) return false;
    try {
      await sendReminderEmail({ store, account, membershipId: user.id, emailId: row.id, missed, picks });
      return true;
    } catch (err) {
      await row.destroy();
      throw err;
    }
  }
  return false;
};

// Runs from the Thursday cron (jobs/index.js). pauseMs: between emails, so
// Resend's rate limit isn't hit.
const sendReminders = async ({ now = Date.now(), pauseMs = 600 } = {}) => {
  const found = (await Store.findAll({ where: { status: "active", uninstalled_at: null, reminder_emails: true } })).filter(canSendReminders);
  if (!found.length) return 0;
  if (!businessLine()) {
    console.warn("Weekly reminders not sent: set BUSINESS_ADDRESS first (US email law wants a postal address in them)");
    return 0;
  }
  const stores = new Map(found.map((s) => [s.id, s]));
  const members = await User.findAll({ where: { store_id: [...stores.keys()], notify_email: true, notify_reminders: true } });
  let sent = 0;
  for (const [accountId, memberships] of Map.groupBy(members, (m) => m.account_id)) {
    try {
      if (!(await remindShopper(memberships, stores, now))) continue;
      sent += 1;
      if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
    } catch (err) {
      console.error(`Weekly reminder failed for account ${accountId}:`, err.message);
    }
  }
  console.log(`Weekly reminders sent to ${sent} shopper${sent === 1 ? "" : "s"} at ${stores.size} store${stores.size === 1 ? "" : "s"}`);
  return sent;
};

module.exports = { sendReminders, remindersFor, canSendReminders, likeness, onePerProduct, productKey };

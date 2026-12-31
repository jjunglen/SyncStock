const { Op, QueryTypes } = require("sequelize");
const { sequelize, Store, User, Account, Inventory, Purchase, NotifyPace, ReminderEmail, SavedCart, FollowupEmail } = require("../models/index.js");
const { sendFollowupEmail } = require("./email.service.js");
const { buildDashboardUrl } = require("./notification.service.js");
const { businessLine } = require("./emailLayout.js");
const { canSendReminders, likeness, onePerProduct, productKey } = require("./reminderEmail.service.js");
const { enabledCategories } = require("../utils/storeSettings.js");
const { localTime } = require("../utils/notifyPace.js");
const { lineFor, brandOf } = require("../utils/shoeLines.js");
const { isTeam } = require("../utils/team.js");

// Two emails about something a signed-in shopper was close to buying:
//   cart     — a pair has sat in their SyncStock cart for 3 hours
//   interest — they came back to the same product, and it's now the next day
// For stores that turned them on (Store settings), checked every 15 minutes
// (jobs/index.js).
//
// They're marketing emails, so: one a week at most per shopper whatever
// number of stores they follow, never within a day of the weekly reminder,
// 8am to 10pm where they are, nothing brought up twice, only what's still in
// stock, and the reminders switch and unsubscribe turn them off. The cart
// goes first. Nothing goes out until BUSINESS_ADDRESS is set (US email law).
// Only what happened after the store turned them on is used.
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CART_WAIT = 3 * HOUR;
const STALE = 3 * DAY; // too long ago to bring up
const LOOKED_WITHIN = 7 * DAY;
// Opening it again a moment later (a refresh, another photo) isn't coming back
const CAME_BACK_AFTER = 10 * MINUTE;
const PICKS = 3;
const WAIT = "wait"; // their cart isn't due yet: hold everything else for it

const time = (date) => new Date(date).getTime();
const shown = (store) => ({ store_id: store.id, available: { [Op.gt]: 0 }, published: { [Op.not]: false }, category: enabledCategories(store) });
const withLink = (store) => (i) => ({ ...i, inventory_id: i.id, shopify_url: buildDashboardUrl(store, i.id, null) });

const history = async (store, user, account) => {
  const [sent, reminders, purchases] = await Promise.all([
    FollowupEmail.findAll({ where: { account_id: account.id, store_id: store.id }, raw: true }),
    ReminderEmail.findAll({ where: { account_id: account.id, store_id: store.id }, attributes: ["inventory_ids"], raw: true }),
    Purchase.findAll({ where: { store_id: store.id, user_id: user.id }, attributes: ["product_name"], raw: true }),
  ]);
  return {
    items: new Set(sent.flatMap((s) => s.inventory_ids || [])),
    products: new Set(sent.flatMap((s) => s.product_ids || [])),
    reminded: new Set(reminders.flatMap((r) => r.inventory_ids || [])),
    bought: new Set(purchases.map(productKey)),
  };
};

// { kind, items } when it's due, WAIT when it will be, or null
const cartFor = async (store, user, before, cart, now) => {
  if (!cart?.inventory_ids?.length || time(cart.changed_at) < time(store.followup_since)) return null;
  const age = now - time(cart.changed_at);
  if (age > STALE) return null;
  const stock = await Inventory.findAll({ where: { ...shown(store), id: cart.inventory_ids }, raw: true });
  const items = cart.inventory_ids.map((id) => stock.find((s) => s.id === id)).filter((i) => i && !before.bought.has(productKey(i)));
  // Something in it they haven't been told about
  if (!items.some((i) => !before.items.has(i.id))) return null;
  return age < CART_WAIT ? WAIT : { kind: "cart", items: items.map(withLink(store)), picks: [] };
};

// What they opened, came back to, and last looked at on an earlier day
const cameBackTo = async (store, account, now, timezone) => {
  const from = new Date(Math.max(time(store.followup_since), now - LOOKED_WITHIN));
  const rows = await sequelize.query(
    `SELECT shopify_product_id AS id, MIN(created_at) AS first, MAX(updated_at) AS last
     FROM product_clicks
     WHERE store_id = :store AND visitor = :visitor AND created_at >= :from
     GROUP BY shopify_product_id`,
    { type: QueryTypes.SELECT, replacements: { store: store.id, visitor: account.id, from } },
  );
  const today = localTime(now, timezone).day;
  return rows
    .filter((r) => time(r.last) - time(r.first) >= CAME_BACK_AFTER && now - time(r.last) < STALE && localTime(time(r.last), timezone).day < today)
    .sort((a, b) => time(b.last) - time(a.last))
    .map((r) => String(r.id));
};

const interestFor = async (store, account, before, cart, now, timezone) => {
  const looked = (await cameBackTo(store, account, now, timezone)).filter((id) => !before.products.has(id));
  if (!looked.length) return null;
  const rows = await Inventory.findAll({ where: { ...shown(store), shopify_product_id: looked }, order: [["price", "ASC"]], raw: true });
  const sizes = account.sizes || [];
  const inCart = new Set(cart?.inventory_ids || []);
  for (const id of looked) {
    const options = rows.filter((r) => String(r.shopify_product_id) === id);
    if (!options.length || options.some((o) => inCart.has(o.id) || before.reminded.has(o.id)) || before.bought.has(productKey(options[0]))) continue;
    // Their size of it. Not in their size: nothing to say, unless they
    // haven't saved any or it isn't something you wear
    const wear = ["sneakers", "clothing"].includes(options[0].category);
    const item = options.find((o) => sizes.includes(o.size)) || (sizes.length && wear ? null : options[0]);
    if (!item) continue;
    return { kind: "interest", items: [withLink(store)(item)], picks: await picksLike(store, account, before, item) };
  }
  return null;
};

// More like it, in their size, newest first
const picksLike = async (store, account, before, item) => {
  if (!account.sizes?.length) return [];
  const fresh = await Inventory.findAll({
    where: { ...shown(store), category: item.category, size: account.sizes, shopify_product_id: { [Op.ne]: item.shopify_product_id } },
    order: [["created_at", "DESC"]],
    limit: 400,
    raw: true,
  });
  const line = lineFor(item.product_name);
  const taste = { lines: new Set(line ? [line] : []), brands: new Set([(line && brandOf(line)) || item.brand].filter(Boolean)), picks: [] };
  return onePerProduct(fresh)
    .filter((i) => productKey(i) !== productKey(item) && !before.items.has(i.id) && !before.bought.has(productKey(i)))
    .map((i) => ({ item: i, score: likeness(i, taste) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, PICKS)
    .map((s) => withLink(store)(s.item));
};

// One shopper, at every store of theirs that sends these. True if an email
// went.
const followUp = async (memberships, { stores, carts, zones, now }) => {
  const account = await Account.findByPk(memberships[0].account_id);
  // Never to an address nobody has confirmed, or to ourselves
  if (!account?.email || !account.email_verified || isTeam(account)) return false;
  const timezone = memberships.map((m) => zones.get(m.id)).find(Boolean);
  const { hour } = localTime(now, timezone);
  if (hour < 8 || hour >= 22) return false;
  if (await FollowupEmail.count({ where: { account_id: account.id, sent_at: { [Op.gt]: new Date(now - 7 * DAY) } } })) return false;
  if (await ReminderEmail.count({ where: { account_id: account.id, sent_at: { [Op.gt]: new Date(now - DAY) } } })) return false;

  const all = await Promise.all(
    memberships.map(async (user) => {
      const store = stores.get(user.store_id);
      return { user, store, cart: carts.get(user.id), before: await history(store, user, account) };
    }),
  );
  let found = null;
  let waiting = false;
  for (const at of all) {
    const about = await cartFor(at.store, at.user, at.before, at.cart, now);
    if (about === WAIT) waiting = true;
    else if (about) {
      found = { ...at, ...about };
      break;
    }
  }
  if (!found && waiting) return false;
  for (const at of found ? [] : all) {
    const about = await interestFor(at.store, account, at.before, at.cart, now, timezone);
    if (about) {
      found = { ...at, ...about };
      break;
    }
  }
  if (!found) return false;

  const { store, user, kind, items, picks } = found;
  // Written down first: if another server has them already, it's refused
  const [row, mine] = await FollowupEmail.findOrCreate({
    where: { account_id: account.id, day: new Date(now).toISOString().slice(0, 10) },
    defaults: {
      store_id: store.id,
      kind,
      inventory_ids: [...items, ...picks].map((i) => i.inventory_id),
      product_ids: items.map((i) => String(i.shopify_product_id)),
      sent_at: new Date(now),
    },
  });
  if (!mine) return false;
  try {
    await sendFollowupEmail({ store, account, membershipId: user.id, emailId: row.id, kind, items, picks });
    return true;
  } catch (err) {
    await row.destroy();
    throw err;
  }
};

// Runs from the cron (jobs/index.js), one run at a time. pauseMs: between
// emails, so Resend's rate limit isn't hit.
let running = false;
const sendFollowups = async ({ now = Date.now(), pauseMs = 600 } = {}) => {
  if (running || !businessLine()) return 0;
  running = true;
  try {
    const found = (await Store.findAll({ where: { status: "active", uninstalled_at: null, followup_since: { [Op.ne]: null } } })).filter(canSendReminders);
    if (!found.length) return 0;
    const stores = new Map(found.map((s) => [s.id, s]));
    const ids = [...stores.keys()];
    await SavedCart.destroy({ where: { changed_at: { [Op.lt]: new Date(now - 30 * DAY) } } });

    // Only shoppers with a cart or who opened something lately
    const [carts, opened] = await Promise.all([
      SavedCart.findAll({ where: { store_id: ids, changed_at: { [Op.gte]: new Date(now - STALE) } }, raw: true }),
      sequelize.query(`SELECT DISTINCT visitor FROM product_clicks WHERE store_id IN (:ids) AND updated_at >= :from`, {
        type: QueryTypes.SELECT,
        replacements: { ids, from: new Date(now - STALE) },
      }),
    ]);
    // Signed-out visitors are a scrambled code, not an account id
    const accounts = opened.map((o) => o.visitor).filter((v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v));
    const members = await User.findAll({
      where: {
        store_id: ids,
        role: "user",
        notify_email: true,
        notify_reminders: true,
        [Op.or]: [{ id: carts.map((c) => c.user_id) }, { account_id: accounts }],
      },
    });
    if (!members.length) return 0;
    const paces = await NotifyPace.findAll({ where: { user_id: members.map((m) => m.id) }, attributes: ["user_id", "timezone"], raw: true });
    const context = { stores, now, carts: new Map(carts.map((c) => [c.user_id, c])), zones: new Map(paces.map((p) => [p.user_id, p.timezone])) };

    let sent = 0;
    for (const [accountId, memberships] of Map.groupBy(members, (m) => m.account_id)) {
      try {
        if (!(await followUp(memberships, context))) continue;
        sent += 1;
        if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
      } catch (err) {
        console.error(`Cart or interest email failed for account ${accountId}:`, err.message);
      }
    }
    if (sent) console.log(`Cart and interest emails sent: ${sent}`);
    return sent;
  } finally {
    running = false;
  }
};

module.exports = { sendFollowups };

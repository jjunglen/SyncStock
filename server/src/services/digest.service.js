const crypto = require("crypto");
const { Op } = require("sequelize");
const {
  PendingNotification,
  WaitingArrival,
  NotifyPace,
  NotificationLog,
  AlertEmail,
  Inventory,
  Alert,
  Store,
  User,
  Account,
} = require("../models/index.js");
const { sendDigestEmail } = require("./email.service.js");
const { sendDigestText } = require("./sms.service.js");
const { canSendAlertEmail, holdAlertEmail } = require("./planUsage.service.js");
const { smsAvailable } = require("../utils/storeSettings.js");
const { sendPushNotification } = require("./push.service.js");
const { sendAppNotification } = require("./appPush.service.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");
const { buildDashboardUrl } = require("./notification.service.js");
const { localTime, arrivalsCanGo, arrivalsBuzz, afterArrivals, paceAlerts } = require("../utils/notifyPace.js");

// "jordan23@gmail.com" → "jo•••@gmail.com", for logs
const maskEmail = (email) => {
  const [name = "", domain = ""] = String(email || "").split("@");
  return domain ? `${name.slice(0, 2)}•••@${domain}` : "(no email)";
};

// A shopper's digest waits until their batch has settled: nothing new
// queued for them, and none of the queued products edited in Shopify,
// for QUIET_MS. Listing tools (e.g. Copyt) create a product and then add
// or reorder photos over several webhooks, and list a drop over several
// minutes — waiting lets the whole drop land in one email with final
// photos. MAX_WAIT_MS caps the wait on a busy listing day.
const QUIET_MS = 90 * 1000;
const MAX_WAIT_MS = 3 * 60 * 1000;

const maybeSendText = async ({ store, account, user, items }) => {
  if (smsAvailable(store) && account.phone_verified && user.notify_sms) {
    await sendDigestText({
      phoneNumber: account.phone_number,
      store,
      items,
    }).catch((err) => console.error("Send digest text error:", err.message));
  }
};

const setSent = (items, sent) =>
  PendingNotification.update(
    { sent },
    { where: { id: { [Op.in]: items.map((p) => p.id) } } },
  );

// Claimed but never sent (sold out again, alert deleted, channels off)
const dropUnsent = (items) =>
  items.length
    ? PendingNotification.destroy({ where: { id: { [Op.in]: items.map((p) => p.id) } } }).catch((err) =>
        console.error("Dropping unsent notifications failed:", err.message),
      )
    : null;

const requeue = (items, userId, err) => {
  console.error(`Digest send failed for user ${userId}:`, err.message);
  return setSent(items, false).catch((resetErr) =>
    console.error("Digest requeue error:", resetErr.message),
  );
};

const isPriceDrop = (item) =>
  item.compare_at_price && item.price &&
  parseFloat(item.price) < parseFloat(item.compare_at_price);

const inAppMessage = (item) => {
  const name = item.size ? `${item.product_name} (Size ${item.size})` : item.product_name;
  return isPriceDrop(item) ? `${name} dropped to $${item.price}` : `${name} is back in stock`;
};

const names = (items) => {
  const two = [...new Set(items.map((i) => i.product_name))].slice(0, 2);
  const more = items.length - two.length;
  return `${two.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
};

// One push per batch, not one per shoe. alertsHit: how many of their alerts
// hit since the phone last made a sound, this batch included.
const pushPayload = (store, alerts, arrivals, alertsHit) => {
  const items = [...alerts, ...arrivals];
  const [first] = items;
  const look = { icon: first.image_url || "/icon-192.png", image: first.image_url };
  if (items.length === 1 && alertsHit < 2) {
    return {
      ...look,
      title: isPriceDrop(first) ? "Price drop" : first.alert_id ? "Your alert just hit" : "New in your size",
      body: inAppMessage(first),
      url: first.shopify_url,
    };
  }
  // Several: what's new for them, to pick from
  const url = `${storeBaseUrl(store)}/store/dashboard?tab=alerts&show=new`;
  if (!alerts.length) return { ...look, title: `${arrivals.length} new in your size at ${store.name}`, body: names(arrivals), url };
  const also = arrivals.length ? `, plus ${arrivals.length} new in your size` : "";
  return { ...look, title: alertsHit > 1 ? `${alertsHit} of your alerts just hit` : "Your alert just hit", body: `${names(alerts)}${also}`, url };
};

// The phone app if they have it, else the browsers they turned push on in:
// never the same thing twice
const pushOnce = async (store, userId, accountId, payload) => {
  const onPhone = await sendAppNotification(accountId, payload);
  if (!onPhone) await sendPushNotification(store.id, userId, payload);
};

const addToInbox = (store, userId, items) =>
  NotificationLog.bulkCreate(
    items.map((item) => ({
      store_id: store.id,
      user_id: userId,
      alert_id: item.alert_id || null,
      inventory_id: item.inventory_id,
      channel: "in_app",
      image_url: item.image_url || null,
      message: inAppMessage(item),
    })),
  );

const savePace = async (userId, changes) => {
  await NotifyPace.findOrCreate({ where: { user_id: userId } });
  await NotifyPace.update(changes, { where: { user_id: userId } });
};

// Today's sounds for new arrivals at the other stores this person follows
const buzzedElsewhere = async (user, day) => {
  const others = await User.findAll({ where: { account_id: user.account_id, id: { [Op.ne]: user.id } }, attributes: ["id"] });
  if (!others.length) return 0;
  return (await NotifyPace.sum("buzz_count", { where: { user_id: others.map((o) => o.id), new_day: day } })) || 0;
};

// What's waiting for this shopper and still worth telling them: in stock,
// and not already seen in their inbox. The rest is cleared out.
const WAIT_AT_MOST_MS = 48 * 60 * 60 * 1000;
const readyArrivals = async (store, user, now) => {
  const rows = await WaitingArrival.findAll({ where: { user_id: user.id }, order: [["created_at", "ASC"]] });
  if (!rows.length) return [];
  const inventory = await Inventory.findAll({ where: { id: rows.map((r) => r.inventory_id) }, attributes: CURRENT_FIELDS });
  const byId = new Map(inventory.map((i) => [i.id, i]));
  const inboxIds = rows.map((r) => r.inbox_id).filter(Boolean);
  const unread = new Set(
    inboxIds.length ? (await NotificationLog.findAll({ where: { id: inboxIds, read: false }, attributes: ["id"] })).map((l) => l.id) : [],
  );
  const worth = rows.filter(
    (r) => now - new Date(r.created_at).getTime() < WAIT_AT_MOST_MS && (!r.inbox_id || unread.has(r.inbox_id)) && user.notify_size_alerts,
  );
  const items = withCurrentProduct(worth, byId).map((i) => ({ ...i, alert_id: null, shopify_url: buildDashboardUrl(store, i.inventory_id, null) }));
  const keep = new Set(items.map((i) => i.id));
  const gone = rows.filter((r) => !keep.has(r.id));
  if (gone.length) {
    await WaitingArrival.destroy({ where: { id: gone.map((r) => r.id) } });
    // Never in an inbox and never sent: nobody was told
    await dropUnsent(gone.filter((r) => !r.inbox_id));
  }
  return items;
};

// Sends one shopper what they're due from one store: their alerts now, and
// with them (or on their own) the arrivals that were waiting, if it's time.
// One email and one push cover both. Throws only when the email fails.
const sendDue = async ({ store, user, account, alerts, alertsById }) => {
  const now = Date.now();
  const state = (await NotifyPace.findByPk(user.id, { raw: true })) || {};
  const arrivals = arrivalsCanGo(state, now) ? await readyArrivals(store, user, now) : [];
  if (!alerts.length && !arrivals.length) return [];
  const items = [...alerts, ...arrivals];

  // Whether a text can say "in your size": shoes and clothing that
  // matched a saved size, or an alert for one size
  items.forEach((item) => {
    item.in_size =
      ["sneakers", "clothing"].includes(item.category) &&
      !!item.size &&
      (!item.alert_id || !!alertsById.get(item.alert_id)?.size);
  });
  // The shopper's Email / In-app switches are master switches (and what
  // the unsubscribe link turns off); within them, saved alerts use their
  // own settings and size matches need size alerts on
  const settingsFor = (item) =>
    item.alert_id ? alertsById.get(item.alert_id) : user.notify_size_alerts ? user : null;
  const wants = (channel) => (user[channel] ? items.filter((item) => settingsFor(item)?.[channel]) : []);

  let emailItems = wants("notify_email");
  // A Free store that has used its emails for the month: no email, but
  // the in-app and push alerts below still go out
  if (emailItems.length > 0 && !(await canSendAlertEmail(store))) {
    await holdAlertEmail(store, account.id, emailItems.length);
    emailItems = [];
  }
  if (emailItems.length > 0) {
    const alertMatches = emailItems.filter((i) => i.alert_id);
    const sizeMatches = emailItems.filter((i) => !i.alert_id);
    // Its id goes into the email's links, so clicks count for it
    const emailId = crypto.randomUUID();
    await sendDigestEmail({
      store,
      account,
      membershipId: user.id,
      emailId,
      alerts: alertMatches,
      sizes: sizeMatches,
    });
    // Recorded only once it's sent; a failure here mustn't resend it
    AlertEmail.create({ id: emailId, store_id: store.id, account_id: account.id, items: emailItems.length }).catch(
      (err) => console.error("Alert email record error:", err.message),
    );
    // Who got it and how big it was. The address is partly hidden (logs
    // are kept by Railway); the account ID identifies the shopper.
    console.log(
      `Alert email sent to ${maskEmail(account.email)} (account ${account.id}) at ${store.subdomain}: ` +
        `${emailItems.length} product${emailItems.length === 1 ? "" : "s"} ` +
        `(${alertMatches.length} from saved alerts, ${sizeMatches.length} size matches)`,
    );
  }

  // From here on nothing is tried again, so the email never goes out twice
  const inAppItems = wants("notify_inapp");
  try {
    if (arrivals.length) await WaitingArrival.destroy({ where: { id: arrivals.map((i) => i.id) } });
    const alertHits = inAppItems.filter((i) => i.alert_id);
    const fresh = inAppItems.filter((i) => !i.alert_id);
    // Arrivals are in the inbox already, from when they landed
    if (alertHits.length) await addToInbox(store, user.id, alertHits);

    const pace = alertHits.length ? paceAlerts(state, now, alertHits.length) : null;
    const buzz = fresh.length > 0 && arrivalsBuzz(state, now, await buzzedElsewhere(user, localTime(now, state.timezone).day));
    // Saved first: a push that fails halfway mustn't make the next one loud
    await savePace(user.id, { ...pace?.next, ...(arrivals.length && afterArrivals(state, now, buzz && !pace)) });
    if (inAppItems.length) {
      await pushOnce(store, user.id, account.id, {
        ...pushPayload(store, alertHits, fresh, pace?.total || 0),
        tag: `${pace ? "alerts" : "new"}-${store.id}`,
        group: store.id,
        quiet: pace ? pace.quiet : !buzz,
      });
    }
  } catch (err) {
    console.error(`In-app/push delivery failed for user ${user.id}:`, err.message);
  }

  const notified = items.filter((item) => emailItems.includes(item) || inAppItems.includes(item));
  if (notified.length > 0) await maybeSendText({ store, account, user, items: notified });
  return notified;
};

const findShopper = async (storeId, userId) => {
  const store = await Store.findByPk(storeId);
  const user = await User.findByPk(userId);
  const account = store && user ? await Account.findByPk(user.account_id) : null;
  return account ? { store, user, account } : null;
};

// New in their size: into the inbox right away, and in line for the next
// email and push they're due (sendDue)
const holdArrivals = async (store, user, items) => {
  if (!user.notify_size_alerts || !(user.notify_email || user.notify_inapp)) return dropUnsent(items);
  const logs = user.notify_inapp ? await addToInbox(store, user.id, items) : [];
  return WaitingArrival.bulkCreate(
    items.map((item, i) => ({ id: item.id, store_id: store.id, user_id: user.id, inventory_id: item.inventory_id, inbox_id: logs[i]?.id || null })),
    { ignoreDuplicates: true },
  );
};

// Sends one user's batch (items are already marked sent, so a concurrent
// flush can't pick them up too). Channel settings are read now, not when
// queued, so turning a channel off or deleting an alert while the batch
// waits is respected. If the email fails, the alerts are requeued.
const deliverDigest = async (storeId, userId, queuedItems) => {
  let alerts = queuedItems.filter((i) => i.alert_id);
  const arrivals = queuedItems.filter((i) => !i.alert_id);
  let shopper;
  let left = queuedItems; // not safely handed on yet
  try {
    shopper = await findShopper(storeId, userId);
    if (!shopper) return;
    const { store, user } = shopper;
    if (arrivals.length) await holdArrivals(store, user, arrivals);
    left = alerts;

    // Build each item's link now, not when it was queued, so links always
    // point at the store's current subdomain
    alerts = alerts.map((item) => ({ ...item, shopify_url: buildDashboardUrl(store, item.inventory_id, item.alert_id) }));
    const found = await Alert.findAll({
      where: { id: [...new Set(alerts.map((i) => i.alert_id))] },
      attributes: ["id", "notify_email", "notify_inapp", "size"],
    });
    const notified = await sendDue({ ...shopper, alerts, alertsById: new Map(found.map((a) => [a.id, a])) });

    // Items nobody was told about (alert deleted or every channel off
    // meanwhile) are removed, so "sent" only ever means it went out — the
    // dashboard's funnel counts these
    const notifiedIds = new Set(notified.map((item) => item.id));
    await dropUnsent(alerts.filter((item) => !notifiedIds.has(item.id)));
  } catch (err) {
    if (left.length) return requeue(left, userId, err);
    console.error(`Arrivals for user ${userId} will be tried again:`, err.message);
  }
};

// Whoever has something waiting and is due to hear about it
const flushWaiting = async () => {
  const waiting = await WaitingArrival.findAll({ attributes: ["store_id", "user_id"], group: ["store_id", "user_id"], raw: true });
  if (!waiting.length) return;
  const rows = await NotifyPace.findAll({ where: { user_id: waiting.map((w) => w.user_id) }, raw: true });
  const states = new Map(rows.map((r) => [r.user_id, r]));
  for (const { store_id, user_id } of waiting) {
    if (!arrivalsCanGo(states.get(user_id) || {}, Date.now())) continue;
    try {
      const shopper = await findShopper(store_id, user_id);
      if (shopper) await sendDue({ ...shopper, alerts: [], alertsById: new Map() });
    } catch (err) {
      console.error(`Arrivals for user ${user_id} will be tried again:`, err.message);
    }
  }
};

const CURRENT_FIELDS = [
  "id", "product_name", "category", "size", "price", "compare_at_price",
  "image_url", "available", "last_synced_at",
];

// Swap each queued snapshot for the product as it is now — the final
// first photo, price, and name. Sold-out items are dropped.
const withCurrentProduct = (pending, inventoryById) =>
  pending
    .map((p) => {
      const current = inventoryById.get(p.inventory_id);
      if (!current || current.available < 1) return null;
      return {
        ...p.get({ plain: true }),
        product_name: current.product_name,
        category: current.category,
        size: current.size,
        price: current.price,
        compare_at_price: current.compare_at_price,
        image_url: current.image_url,
      };
    })
    .filter(Boolean);

const isSettled = (items, inventoryById, now) => {
  const times = items.flatMap((p) => [
    new Date(p.created_at).getTime(),
    new Date(inventoryById.get(p.inventory_id)?.last_synced_at || 0).getTime(),
  ]);
  const lastActivity = Math.max(...times);
  const firstQueued = Math.min(...items.map((p) => new Date(p.created_at).getTime()));
  return now - lastActivity >= QUIET_MS || now - firstQueued >= MAX_WAIT_MS;
};

// Checks every queued batch and sends the ones that have settled
const flushSettledBatches = async () => {
  const pending = await PendingNotification.findAll({ where: { sent: false } });
  if (pending.length === 0) return;

  const inventoryIds = [...new Set(pending.map((p) => p.inventory_id).filter(Boolean))];
  const inventory = await Inventory.findAll({
    where: { id: inventoryIds },
    attributes: CURRENT_FIELDS,
  });
  const inventoryById = new Map(inventory.map((i) => [i.id, i]));

  const groups = new Map();
  for (const p of pending) {
    const key = `${p.store_id}:${p.user_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }

  const now = Date.now();
  for (const [key, items] of groups) {
    if (!isSettled(items, inventoryById, now)) continue;

    // Claim atomically: only rows still unsent are flipped, and only the
    // rows THIS server flipped are sent — so if two servers (or two
    // Railway replicas) check at once, each batch still goes out once
    const [, claimedRows] = await PendingNotification.update(
      { sent: true },
      { where: { id: { [Op.in]: items.map((p) => p.id) }, sent: false }, returning: true },
    );
    const claimedIds = new Set(claimedRows.map((r) => r.id));
    const claimed = items.filter((p) => claimedIds.has(p.id));
    if (claimed.length === 0) continue; // another server took this batch

    const current = withCurrentProduct(claimed, inventoryById);
    const currentIds = new Set(current.map((p) => p.id));
    await dropUnsent(claimed.filter((p) => !currentIds.has(p.id))); // sold out meanwhile
    if (current.length === 0) continue;

    const [storeId, userId] = key.split(":");
    await deliverDigest(storeId, userId, current);
  }
};

// Runs every 15 seconds from server.js. Skips a run while the previous
// one is still sending, so two runs can't send the same batch twice.
let flushing = false;
const flushPendingNotifications = async () => {
  if (flushing) return;
  flushing = true;
  try {
    await flushSettledBatches();
    await flushWaiting();
  } finally {
    flushing = false;
  }
};

module.exports = { flushPendingNotifications };

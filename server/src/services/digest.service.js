const crypto = require("crypto");
const { Op } = require("sequelize");
const {
  PendingNotification,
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

// One push per batch, not one per shoe
const pushPayload = (store, items) => {
  if (items.length === 1) {
    const [item] = items;
    return {
      title: isPriceDrop(item) ? "Price drop" : item.alert_id ? "Your alert just hit" : "New in your size",
      body: inAppMessage(item),
      icon: item.image_url || "/icon-192.png",
      url: item.shopify_url,
    };
  }
  const names = items.slice(0, 2).map((i) => i.product_name).join(", ");
  const more = items.length > 2 ? ` and ${items.length - 2} more` : "";
  return {
    title: `${items.length} new matches at ${store.name}`,
    body: `${names}${more}`,
    icon: items[0].image_url || "/icon-192.png",
    url: `${storeBaseUrl(store)}/store/dashboard`,
  };
};

// In-app inbox entries plus the pushes (browser and phone app). Runs
// after the email; a failure here is logged, not requeued, so the email
// isn't sent twice.
const deliverInApp = async (store, userId, accountId, items) => {
  try {
    await NotificationLog.bulkCreate(
      items.map((item) => ({
        store_id: store.id,
        user_id: userId,
        alert_id: item.alert_id,
        inventory_id: item.inventory_id,
        channel: "in_app",
        image_url: item.image_url || null,
        message: inAppMessage(item),
      })),
    );
    const push = pushPayload(store, items);
    await sendPushNotification(store.id, userId, push);
    // Phone app — the same message; tapping it opens the item in the store
    await sendAppNotification(accountId, {
      title: push.title,
      body: push.body,
      url: push.url,
      image: items[0].image_url,
    });
  } catch (err) {
    console.error(`In-app/push delivery failed for user ${userId}:`, err.message);
  }
};

// Sends one user's batch (items are already marked sent, so a concurrent
// flush can't pick them up too). Channel settings are read now, not when
// queued, so turning a channel off or deleting an alert while the batch
// waits is respected. One email covers saved-alert and size-alert
// matches (no alert_id); if it fails, the batch is requeued.
const deliverDigest = async (storeId, userId, queuedItems) => {
  let store, user, account, wants, items;
  let emailItems = [];
  try {
    store = await Store.findByPk(storeId);
    user = await User.findByPk(userId);
    if (!store || !user) return;
    account = await Account.findByPk(user.account_id);
    if (!account) return;

    // Build each item's link now, not when it was queued, so links always
    // point at the store's current subdomain
    items = queuedItems.map((item) => ({
      ...item,
      shopify_url: buildDashboardUrl(store, item.inventory_id, item.alert_id),
    }));

    const alertIds = [...new Set(items.map((i) => i.alert_id).filter(Boolean))];
    const alerts = await Alert.findAll({
      where: { id: alertIds },
      attributes: ["id", "notify_email", "notify_inapp", "size"],
    });
    const alertsById = new Map(alerts.map((a) => [a.id, a]));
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
    wants = (channel) =>
      user[channel] ? items.filter((item) => settingsFor(item)?.[channel]) : [];

    emailItems = wants("notify_email");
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
  } catch (err) {
    return requeue(queuedItems, userId, err);
  }

  const inAppItems = wants("notify_inapp");
  if (inAppItems.length > 0) await deliverInApp(store, userId, account.id, inAppItems);

  const notified = items.filter((item) => emailItems.includes(item) || inAppItems.includes(item));
  if (notified.length > 0) await maybeSendText({ store, account, user, items: notified });

  // Items nobody was told about (alert deleted or every channel off
  // meanwhile) are removed, so "sent" only ever means it went out — the
  // dashboard's funnel counts these
  const notifiedIds = new Set(notified.map((item) => item.id));
  await dropUnsent(queuedItems.filter((item) => !notifiedIds.has(item.id)));
};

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
    attributes: [
      "id", "product_name", "category", "size", "price", "compare_at_price",
      "image_url", "available", "last_synced_at",
    ],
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
  } finally {
    flushing = false;
  }
};

module.exports = { flushPendingNotifications };

const { Op } = require("sequelize");
const { sequelize, WaitingText, TextSend, NotifyPace, NotificationLog, Inventory, Alert, Store, User, Account } = require("../models/index.js");
const { sendDigestText } = require("./sms.service.js");
const { reserveText, releaseText } = require("./textUsage.service.js");
const { smsAvailable } = require("../utils/storeSettings.js");
const { textsCanGo, WAIT_AT_MOST_MS } = require("../utils/textRules.js");

// Alert texts. When an alert hits, its email and push go out right away
// (digest.service.js) and the item is lined up here. The text goes with
// them if the shopper can have one now (utils/textRules.js); otherwise it
// waits, and everything that's still worth a text goes out as one.
const canText = ({ store, account, user }) => smsAvailable(store) && account?.phone_verified && !!account.phone_number && user?.notify_sms;

// items: what the shopper was just told about. Only their alerts are
// texted; new arrivals in their size aren't.
const queueTexts = async ({ store, account, user, items }) => {
  const alerts = items.filter((i) => i.alert_id);
  if (!alerts.length || !canText({ store, account, user })) return;
  await WaitingText.bulkCreate(
    alerts.map((i) => ({ id: i.id, store_id: store.id, user_id: user.id, account_id: account.id, alert_id: i.alert_id, inventory_id: i.inventory_id })),
    { ignoreDuplicates: true },
  );
};

// What's still worth a text: in stock, the alert still on, less than a day
// old, and not already opened in their inbox
const stillWorth = async (rows, now) => {
  const [inventory, alerts, seen] = await Promise.all([
    Inventory.findAll({ where: { id: rows.map((r) => r.inventory_id), available: { [Op.gt]: 0 } }, raw: true }),
    Alert.findAll({ where: { id: rows.map((r) => r.alert_id), active: true }, attributes: ["id", "size"], raw: true }),
    NotificationLog.findAll({
      where: { user_id: rows[0].user_id, inventory_id: rows.map((r) => r.inventory_id), read: true, sent_at: { [Op.gte]: new Date(now - WAIT_AT_MOST_MS) } },
      attributes: ["inventory_id"],
      raw: true,
    }),
  ]);
  const items = new Map();
  for (const row of rows) {
    const item = inventory.find((i) => i.id === row.inventory_id);
    const alert = alerts.find((a) => a.id === row.alert_id);
    if (!item || !alert || seen.some((s) => s.inventory_id === row.inventory_id) || now - new Date(row.created_at).getTime() >= WAIT_AT_MOST_MS) continue;
    items.set(item.id, { ...item, in_size: ["sneakers", "clothing"].includes(item.category) && !!item.size && !!alert.size });
  }
  return [...items.values()];
};

// Takes these rows off the list. Only the server that removed them sends
// them, so two can't text the same thing.
const claim = async (rows) => {
  const [gone] = await sequelize.query(`DELETE FROM waiting_texts WHERE id IN (:ids) RETURNING id`, { replacements: { ids: rows.map((r) => r.id) } });
  const ids = new Set(gone.map((g) => g.id));
  return rows.filter((r) => ids.has(r.id));
};

// One store's waiting items for one shopper, as one text. True if it went.
const sendOne = async (rows, now) => {
  const [store, user] = await Promise.all([Store.findByPk(rows[0].store_id), User.findByPk(rows[0].user_id)]);
  const account = user ? await Account.findByPk(user.account_id) : null;
  const mine = await claim(rows);
  if (!mine.length || !store || !canText({ store, account, user })) return false;
  const items = await stillWorth(mine, now);
  if (!items.length) return false;

  const reserved = await reserveText(store, account.id);
  if (!reserved) {
    console.log(`Text not sent: ${store.subdomain} has used its texts for the month`);
    return false;
  }
  try {
    await sendDigestText({ phoneNumber: account.phone_number, store, items });
    return true;
  } catch (err) {
    // Not tried again: they already have it by email and in the app
    await releaseText(reserved);
    console.error(`Alert text failed for account ${account.id}:`, err.message);
    // 21610: they replied STOP to our number. 21211, 21614: not a number
    // that can be texted.
    if (err.code === 21610) await User.update({ notify_sms: false }, { where: { account_id: account.id } });
    if ([21211, 21614].includes(err.code)) await account.update({ phone_verified: false });
    return false;
  }
};

// Runs with the digest, every 15 seconds: whoever has a text waiting and
// can have one now. The store that has waited longest goes first.
const flushTexts = async () => {
  const waiting = await WaitingText.findAll({ order: [["created_at", "ASC"]], raw: true });
  if (!waiting.length) return;
  const now = Date.now();
  for (const [accountId, rows] of Map.groupBy(waiting, (w) => w.account_id)) {
    try {
      const [sends, paces] = await Promise.all([
        TextSend.findAll({ where: { account_id: accountId, sent_at: { [Op.gte]: new Date(now - 26 * 60 * 60 * 1000) } }, attributes: ["sent_at"], raw: true }),
        NotifyPace.findAll({ where: { user_id: [...new Set(rows.map((r) => r.user_id))] }, attributes: ["timezone"], raw: true }),
      ]);
      if (!textsCanGo(sends.map((s) => s.sent_at), now, paces.find((p) => p.timezone)?.timezone)) continue;
      for (const storeId of new Set(rows.map((r) => r.store_id))) {
        if (await sendOne(rows.filter((r) => r.store_id === storeId), now)) break; // one an hour, from any store
      }
    } catch (err) {
      console.error(`Texts for account ${accountId} will be tried again:`, err.message);
    }
  }
};

module.exports = { queueTexts, flushTexts };

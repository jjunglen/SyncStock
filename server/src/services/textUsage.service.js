const { Op, literal } = require("sequelize");
const { Store, TextSend } = require("../models/index.js");
const { planOf, EXTRA_TEXT } = require("../utils/plans.js");
const billing = require("./billing.service.js");

// How many alert texts a store can send: its plan's amount each calendar
// month (UTC, like the Free plan's emails), then, on Pro and Scale, extra
// ones up to the limit the merchant approved in Shopify. Those are bought
// in blocks before they're sent (utils/plans.js). Past that, texts stop
// for the month and shoppers still get email, in-app and push.
const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

const includedUsed = (store) =>
  TextSend.count({ where: { store_id: store.id, extra: false, sent_at: { [Op.gte]: monthStart() } } });

// One extra text off what's been bought. The database decides, so two at
// once can't both take the last one.
const takeExtra = async (store) => {
  const [taken] = await Store.update(
    { extra_texts_left: literal("extra_texts_left - 1") },
    { where: { id: store.id, extra_texts_left: { [Op.gt]: 0 } } },
  );
  return taken > 0;
};

const buyBlock = async (store) => {
  const fresh = await Store.findByPk(store.id);
  if (!fresh?.extra_text_cap || !planOf(fresh).extraTexts || !fresh.shopify_subscription_id) return false;
  let line = fresh.usage_line_id;
  if (!line) {
    line = await billing.readUsageLine(fresh);
    if (!line) return false;
    await fresh.update({ usage_line_id: line });
  }
  const number = fresh.extra_blocks + 1;
  if (!(await billing.chargeTextBlock(fresh, line, `${fresh.id}-texts-${number}`))) return false;
  // Added once, even if another server bought the same block just now
  await Store.update(
    { extra_blocks: number, extra_texts_left: literal(`extra_texts_left + ${EXTRA_TEXT.block}`) },
    { where: { id: fresh.id, extra_blocks: number - 1 } },
  );
  return true;
};

// Counts a text before it's sent, so the limit holds. Returns its row, or
// null when the store has none left (or Shopify can't be asked).
const reserveText = async (store, accountId) => {
  const row = { store_id: store.id, account_id: accountId, sent_at: new Date() };
  if ((await includedUsed(store)) < planOf(store).texts) return TextSend.create(row);
  try {
    if ((await takeExtra(store)) || ((await buyBlock(store)) && (await takeExtra(store)))) return TextSend.create({ ...row, extra: true });
  } catch (err) {
    console.error(`Extra texts for ${store.subdomain} failed:`, err.message);
  }
  return null;
};

// It didn't go out after all
const releaseText = async (row) => {
  await row.destroy();
  if (row.extra) await Store.increment("extra_texts_left", { by: 1, where: { id: row.store_id } });
};

// For the merchant's plan page
const textUsage = async (store) => {
  const [included, extra] = await Promise.all([
    includedUsed(store),
    TextSend.count({ where: { store_id: store.id, extra: true, sent_at: { [Op.gte]: monthStart() } } }),
  ]);
  return { used: included, limit: planOf(store).texts, extra_used: extra, extra_left: store.extra_texts_left };
};

module.exports = { reserveText, releaseText, textUsage };

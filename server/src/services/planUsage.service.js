const { Op } = require("sequelize");
const { User, Account, AlertEmail, HeldEmail } = require("../models/index.js");
const { FREE_PLAN, PLAN } = require("./billing.service.js");
const { sendStoreEmail } = require("./email.service.js");
const { renderEmail, button, escapeHtml } = require("./emailLayout.js");

// The Free plan's monthly limit on alert emails. Shoppers past it still
// get their in-app, browser and app notifications; only the email is
// skipped (and counted, so the merchant sees what they're missing).
// Months are calendar months, in UTC. Every other plan has no limit.

const isFree = (store) => store?.plan === "free";
const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const nextMonth = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

const sentThisMonth = (store) =>
  AlertEmail.count({ where: { store_id: store.id, sent_at: { [Op.gte]: monthStart() } } });

const canSendAlertEmail = async (store) => !isFree(store) || (await sentThisMonth(store)) < FREE_PLAN.emailLimit;

// The store's admins, once a month: the limit was reached
const emailLimitReached = async (store) => {
  const resets = nextMonth().toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const intro = `${store.name} has sent all ${FREE_PLAN.emailLimit} alert emails in this month's Free plan. Shoppers still get in-app and browser alerts, but no more emails go out until ${resets}.`;
  const link = `${process.env.FRONTEND_URL}/dashboard`;
  const admins = await User.findAll({
    where: { store_id: store.id, role: "admin" },
    include: [{ model: Account, attributes: ["email"] }],
  });
  for (const admin of admins) {
    if (!admin.Account?.email) continue;
    await sendStoreEmail({
      fromName: "SyncStock",
      to: admin.Account.email,
      subject: `You've used all ${FREE_PLAN.emailLimit} alert emails this month`,
      html: renderEmail({
        preheader: `Alert emails are paused until ${resets}.`,
        heading: "Your shoppers want more alerts",
        intro: `${escapeHtml(intro)} ${escapeHtml(`Starter is $${PLAN.price} a month and has no email limit.`)}`,
        bodyHtml: button(link, "See Starter"),
        footer: `You're getting this because you run ${escapeHtml(store.name)} on SyncStock. One email a month at most.`,
      }),
      text: `${intro}\n\nStarter is $${PLAN.price} a month and has no email limit: ${link}`,
    });
  }
};

// Records an email that wasn't sent. The first one each month also tells
// the store's admins. Never throws: the digest carries on either way.
const holdAlertEmail = async (store, accountId, items) => {
  try {
    const first = !(await HeldEmail.findOne({
      where: { store_id: store.id, held_at: { [Op.gte]: monthStart() } },
      attributes: ["id"],
    }));
    await HeldEmail.create({ store_id: store.id, account_id: accountId, items });
    if (first) await emailLimitReached(store);
  } catch (err) {
    console.error(`Held email for ${store.subdomain} failed:`, err.message);
  }
};

// For the dashboard's meter. limit: null means unlimited.
const planUsage = async (store) => {
  if (!isFree(store)) return { plan: store.plan, limit: null };
  const [used, held] = await Promise.all([
    sentThisMonth(store),
    HeldEmail.count({ where: { store_id: store.id, held_at: { [Op.gte]: monthStart() } } }),
  ]);
  return {
    plan: store.plan,
    limit: FREE_PLAN.emailLimit,
    used: Math.min(used, FREE_PLAN.emailLimit),
    held,
    resets_at: nextMonth().toISOString(),
    // The free trial is only for a store's first subscription
    trial_days: store.billing_started_at ? 0 : PLAN.trialDays,
  };
};

module.exports = { isFree, canSendAlertEmail, holdAlertEmail, planUsage };

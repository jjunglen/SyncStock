const { User, Account } = require("../models/index.js");
const { shopifyGraphql } = require("../utils/shopifyGraphql.js");
const { PLANS, EXTRA_TEXT, monthlyPrice, isPaid } = require("../utils/plans.js");

// Merchant billing through Shopify: a plan's price (utils/plans.js) is
// charged on the merchant's Shopify invoice. SyncStock asks Shopify for a
// subscription, the merchant approves it in Shopify, and their plan only
// changes once Shopify confirms it's ACTIVE. Until then the choice waits
// in stores.pending_subscriptions and they keep the plan they have.
// Changes after that (cancelled, payment problems) arrive on the
// app_subscriptions/update webhook (billing.controller.js).
// The Free plan has no Shopify subscription at all.
const FREE_PLAN = {
  // Must match FREE_PLAN.emailLimit in client/src/lib/plan.js
  emailLimit: PLANS.free.emailLimit,
};

const PLAN = {
  name: "SyncStock Starter",
  price: PLANS.starter.price,
  // Only the first subscription gets a trial — reinstalling doesn't
  // restart it, and neither does changing plan
  trialDays: 7,
};
const usd = (amount) => ({ amount, currencyCode: "USD" });

// Stores owned by these accounts never pay — the flagship store (The
// Laboratory DTX), which is also the test account. Comma-separated.
const exemptEmails = () =>
  (process.env.BILLING_EXEMPT_EMAILS || "thelabdtx@gmail.com")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

// The same stores by their Shopify address, so the exemption doesn't
// depend on who the store's admins are (an admin account removed or
// changed, or the store reinstalled from the other SyncStock app).
// Comma-separated x.myshopify.com.
const exemptShops = () =>
  (process.env.BILLING_EXEMPT_SHOPS || "the-laboratory-dtx-9766.myshopify.com")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

const isBillingExempt = async (store) => {
  if (store.shopify_domain && exemptShops().includes(store.shopify_domain.toLowerCase())) return true;
  const admins = await User.findAll({
    where: { store_id: store.id, role: "admin" },
    include: [{ model: Account, attributes: ["email"] }],
  });
  const exempt = exemptEmails();
  return admins.some((a) => exempt.includes((a.Account?.email || "").toLowerCase()));
};



// Shopify development stores (for testing) can't be charged for real, so
// they get test charges — approved the same way, but never billed. Real
// stores are always charged for real. SHOPIFY_BILLING_TEST=true forces
// test charges everywhere.
const useTestCharges = async (store) => {
  if (process.env.SHOPIFY_BILLING_TEST === "true") return true;
  const data = await shopifyGraphql(store, `{ shop { plan { partnerDevelopment } } }`);
  return !!data.shop?.plan?.partnerDevelopment;
};

// Starts a subscription; returns the Shopify page where the merchant
// approves it, and what to remember until they do (rememberPending).
//   choice    — { plan, app_addon, extra_cap } (readChoice, utils/plans.js)
//   fromSetup — billingCallback then carries on with setup
//   page      — "account": come back to the plan page, not the dashboard
// Approving it replaces the subscription they have now: Shopify cancels
// the old one itself.
const createSubscription = async (store, { fromSetup = false, page = "", choice = { plan: "starter" } } = {}) => {
  const test = await useTestCharges(store);
  const plan = PLANS[choice.plan];
  const lineItems = [
    { plan: { appRecurringPricingDetails: { price: usd(monthlyPrice(choice)), interval: "EVERY_30_DAYS" } } },
  ];
  // The limit on extra texts is the merchant's, and Shopify holds us to it
  if (choice.extra_cap) {
    lineItems.push({
      plan: {
        appUsagePricingDetails: {
          cappedAmount: usd(choice.extra_cap),
          terms: `Extra texts after your plan's ${plan.texts} a month: $${EXTRA_TEXT.price.toFixed(2)} each, bought ${EXTRA_TEXT.block} at a time when you need them. Unused ones carry over.`,
        },
      },
    });
  }
  const data = await shopifyGraphql(
    store,
    `mutation ($name: String!, $returnUrl: URL!, $trialDays: Int, $test: Boolean, $lineItems: [AppSubscriptionLineItemInput!]!) {
      appSubscriptionCreate(name: $name, returnUrl: $returnUrl, trialDays: $trialDays, test: $test, lineItems: $lineItems) {
        userErrors { field message }
        confirmationUrl
        appSubscription { id status }
      }
    }`,
    {
      name: `SyncStock ${plan.name}${choice.app_addon ? " + app" : ""}`,
      returnUrl: `${process.env.BACKEND_URL}/api/store/billing/callback?store=${store.id}${fromSetup ? "&setup=1" : ""}${page ? `&page=${page}` : ""}`,
      trialDays: store.billing_started_at ? 0 : PLAN.trialDays,
      test,
      lineItems,
    },
  );
  const result = data.appSubscriptionCreate;
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map((e) => e.message).join("; "));
  }
  return { confirmationUrl: result.confirmationUrl, subscriptionId: result.appSubscription.id };
};

// Ends a store's subscription in Shopify, for a move to Free. They keep
// nothing past today, so Shopify credits them for the days left.
const cancelSubscription = async (store, subscriptionId) => {
  const data = await shopifyGraphql(
    store,
    `mutation ($id: ID!) {
      appSubscriptionCancel(id: $id, prorate: true) {
        userErrors { field message }
        appSubscription { id status }
      }
    }`,
    { id: subscriptionId },
  );
  const { userErrors } = data.appSubscriptionCancel;
  if (userErrors?.length) throw new Error(userErrors.map((e) => e.message).join("; "));
};

// Shopify's id for the subscription's "extra texts" charge line, or null
const readUsageLine = async (store) => {
  const data = await shopifyGraphql(
    store,
    `query ($id: ID!) { node(id: $id) { ... on AppSubscription { lineItems { id plan { pricingDetails { __typename } } } } } }`,
    { id: store.shopify_subscription_id },
  );
  return (data.node?.lineItems || []).find((l) => l.plan.pricingDetails.__typename === "AppUsagePricing")?.id || null;
};

// Charges for one block of extra texts. key: the same block is never
// charged twice, however often it's tried. False when it would go past the
// merchant's limit.
const chargeTextBlock = async (store, lineId, key) => {
  const data = await shopifyGraphql(
    store,
    `mutation ($line: ID!, $price: MoneyInput!, $description: String!, $key: String) {
      appUsageRecordCreate(subscriptionLineItemId: $line, price: $price, description: $description, idempotencyKey: $key) {
        userErrors { field message }
        appUsageRecord { id }
      }
    }`,
    {
      line: lineId,
      price: usd(Math.round(EXTRA_TEXT.price * EXTRA_TEXT.block * 100) / 100),
      description: `${EXTRA_TEXT.block} extra texts`,
      key,
    },
  );
  const { userErrors, appUsageRecord } = data.appUsageRecordCreate;
  if (appUsageRecord?.id && !userErrors?.length) return true;
  const why = (userErrors || []).map((e) => e.message).join("; ");
  if (/balance remaining|capped/i.test(why)) return false;
  throw new Error(why || "Shopify didn't record the charge");
};

// The subscription's status straight from Shopify (ACTIVE, PENDING,
// DECLINED, CANCELLED, EXPIRED, FROZEN) — never trusted from the browser
const subscriptionStatus = async (store, subscriptionId) => {
  const data = await shopifyGraphql(
    store,
    `query ($id: ID!) { node(id: $id) { ... on AppSubscription { id status } } }`,
    { id: subscriptionId },
  );
  return data.node?.status || null;
};

// Subscriptions waiting for the merchant's approval, newest first. A few
// are kept: someone who starts two can still approve the first one.
const pendingOf = (store) => (Array.isArray(store.pending_subscriptions) ? store.pending_subscriptions : []);
const rememberPending = (store, subscriptionId, choice) =>
  [{ id: subscriptionId, ...choice }, ...pendingOf(store).filter((p) => p.id !== subscriptionId)].slice(0, 5);

// What they chose with this subscription. Null: it isn't one of theirs.
// A store from before pending_subscriptions kept only the id, and Starter
// was the only plan.
const choiceFor = (store, subscriptionId) => {
  const pending = pendingOf(store).find((p) => p.id === subscriptionId);
  if (pending) return pending;
  if (!subscriptionId || store.shopify_subscription_id !== subscriptionId) return null;
  return isPaid(store)
    ? { id: subscriptionId, plan: store.plan, app_addon: store.app_addon, extra_cap: store.extra_text_cap }
    : { id: subscriptionId, plan: "starter" };
};

// What a store becomes once Shopify says a subscription is active (the
// billing callback and the webhook can arrive in either order)
const paidFields = (store, choice) => ({
  plan: choice.plan,
  billing_status: "active",
  billing_started_at: store.billing_started_at || new Date(),
  shopify_subscription_id: choice.id,
  app_addon: !!choice.app_addon,
  extra_text_cap: choice.extra_cap || 0,
  // Read from Shopify when the first extra text is needed
  ...(choice.id !== store.shopify_subscription_id && { usage_line_id: null }),
  pending_subscriptions: [],
  sms_enabled: true,
  // Paying stores show on Joined stores (syncstock.io/stores) once
  // they're set up; only the platform admin can hide one
  ...(!store.billing_started_at && { app_listed: true }),
});

// Back on Free. Extra texts they already paid for stay theirs.
const freeFields = {
  plan: "free",
  billing_status: "free",
  sms_enabled: false,
  shopify_subscription_id: null,
  app_addon: false,
  extra_text_cap: 0,
  usage_line_id: null,
};

module.exports = {
  PLAN,
  FREE_PLAN,
  paidFields,
  freeFields,
  pendingOf,
  rememberPending,
  choiceFor,
  isBillingExempt,
  createSubscription,
  cancelSubscription,
  readUsageLine,
  chargeTextBlock,
  subscriptionStatus,
};

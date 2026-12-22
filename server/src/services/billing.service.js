const { User, Account } = require("../models/index.js");
const { shopifyGraphql } = require("../utils/shopifyGraphql.js");

// Merchant billing through Shopify: the $19/month plan is charged on the
// merchant's Shopify invoice. SyncStock asks Shopify for a subscription,
// the merchant approves it in Shopify, and the store only goes live once
// Shopify confirms it's ACTIVE. Changes after that (cancelled, payment
// problems) arrive on the app_subscriptions/update webhook.
// The Free plan has no Shopify subscription at all; it's limited to
// FREE_PLAN.emailLimit alert emails a month (planUsage.service.js).
const FREE_PLAN = {
  // Must match FREE_PLAN.emailLimit in client/src/lib/plan.js
  emailLimit: 25,
};

const PLAN = {
  name: "SyncStock Starter",
  price: 19,
  // Only the first subscription gets a trial — reinstalling doesn't
  // restart it
  trialDays: 7,
};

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
// approves it. fromSetup: billingCallback then carries on with setup.
const createSubscription = async (store, { fromSetup = false } = {}) => {
  const test = await useTestCharges(store);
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
      name: PLAN.name,
      returnUrl: `${process.env.BACKEND_URL}/api/store/billing/callback?store=${store.id}${fromSetup ? "&setup=1" : ""}`,
      trialDays: store.billing_started_at ? 0 : PLAN.trialDays,
      test,
      lineItems: [
        {
          plan: {
            appRecurringPricingDetails: {
              price: { amount: PLAN.price, currencyCode: "USD" },
              interval: "EVERY_30_DAYS",
            },
          },
        },
      ],
    },
  );
  const result = data.appSubscriptionCreate;
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map((e) => e.message).join("; "));
  }
  return { confirmationUrl: result.confirmationUrl, subscriptionId: result.appSubscription.id };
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

// What a store becomes once Shopify says its subscription is active (the
// billing callback and the webhook can arrive in either order)
const paidFields = (store) => ({
  plan: "starter",
  billing_status: "active",
  billing_started_at: store.billing_started_at || new Date(),
  sms_enabled: true,
  // Paying stores show on Joined stores (syncstock.io/stores) once
  // they're set up; only the platform admin can hide one
  ...(!store.billing_started_at && { app_listed: true }),
});

module.exports = {
  PLAN,
  FREE_PLAN,
  paidFields,
  isBillingExempt,
  createSubscription,
  subscriptionStatus,
};

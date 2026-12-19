// The SyncStock plans — shown on the landing page, /pricing and signup.
// Planned once they can be sold: texts and the app on Starter, Pro ($49) and
// Scale ($99). A plan can have comingSoon: [...] (marketing/PlanCard.jsx).

// Starter: the paid plan
export const PLAN = {
  key: "starter",
  name: "Starter",
  // Must match PLAN.price in server/src/services/billing.service.js, and
  // the price and trial on the App Store listing
  price: 19,
  // Must match PLAN.trialDays in server/src/services/billing.service.js
  trialDays: 7,
  info: "For stores with regular restocks and drops",
  features: [
    "Unlimited alert emails",
    "Unlimited shopper signups",
    "Unlimited push and in-app alerts",
    "Automatic Shopify sync, including your existing catalog",
    "Your own shopper site and in-store QR sign",
    "StockX-powered catalog search",
    "Listed on SyncStock's Joined stores page",
  ],
};

export const FREE_PLAN = {
  key: "free",
  name: "Free",
  price: 0,
  // Must match FREE_PLAN.emailLimit in server/src/services/billing.service.js
  emailLimit: 25,
  info: "Everything you need to start",
  features: [
    "25 alert emails a month",
    "Unlimited shopper signups",
    "Unlimited push and in-app alerts",
    "Automatic Shopify sync, including your existing catalog",
    "Your own shopper site and in-store QR sign",
    "StockX-powered catalog search",
  ],
};

// A store's plan, for merchants ("pro" is what Starter was called until
// December 2026)
export const planName = (store) => {
  if (store?.plan === "internal") return "Flagship store";
  if (store?.plan === "free") return FREE_PLAN.name;
  return store?.plan ? PLAN.name : "No plan yet";
};

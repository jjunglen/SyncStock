// The one SyncStock plan — shown on the landing page and /pricing
export const PLAN = {
  name: "Pro",
  // Must match PLAN.price in server/src/services/billing.service.js, and
  // the price and trial on the App Store listing
  price: 19,
  // Must match PLAN.trialDays in server/src/services/billing.service.js
  trialDays: 30,
  info: "Everything included, for any Shopify store",
  features: [
    "Automatic Shopify sync — including your existing catalog",
    "Unlimited email, push and in-app alerts",
    "200 text alerts a month included, coming soon",
    "Customer browse & search dashboard",
    "StockX-powered catalog search",
  ],
};

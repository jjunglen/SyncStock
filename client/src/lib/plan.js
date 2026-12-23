// The SyncStock plans — shown on the landing page, /pricing and signup.
// Prices and amounts must match server/src/utils/plans.js, and the prices
// and trial on the App Store listing.
//   soon: true    — listed, but can't be bought yet. Take it off when the
//                   plan is switched on in PLANS_FOR_SALE on Railway.
//   comingSoon    — parts of a plan that aren't out yet
//   addOn         — something extra a store can add to it
// (marketing/PlanCard.jsx)
const EVERY_PLAN = [
  "Unlimited shopper signups",
  "Unlimited in-app and push alerts",
  "Automatic Shopify sync, including your existing catalog",
  "Your own shopper site, and a QR sign for the shop",
  "StockX-powered catalog search",
];

export const FREE_PLAN = {
  key: "free",
  name: "Free",
  price: 0,
  emailLimit: 25,
  info: "Everything you need to start",
  features: ["25 alert emails a month", ...EVERY_PLAN],
};

// Starter: the paid plan stores can buy today
export const PLAN = {
  key: "starter",
  name: "Starter",
  price: 19,
  // Must match PLAN.trialDays in server/src/services/billing.service.js
  trialDays: 7,
  info: "For stores with regular restocks and drops",
  features: [
    "Unlimited alert emails",
    "Weekly reminder email to your shoppers",
    "Listed on SyncStock's Joined stores page",
    ...EVERY_PLAN,
  ],
  comingSoon: ["200 texts a month"],
  // Added on the Account page (dashboard/PlanPanel.jsx). Take `soon` off
  // when "app" is in PLANS_FOR_SALE.
  addOn: { name: "Add the phone app", price: 10, info: "New shoppers can find your store in it", soon: true },
};

export const PRO_PLAN = {
  key: "pro",
  name: "Pro",
  price: 49,
  soon: true,
  info: "For stores that want the app and more texts",
  features: ["Everything in Starter", "Your store in the phone app (coming soon)", "500 texts a month", "Extra texts for 3¢ each, up to a limit you set"],
};

export const SCALE_PLAN = {
  key: "scale",
  name: "Scale",
  price: 99,
  soon: true,
  info: "For big drops and long shopper lists",
  features: ["Everything in Pro", "1,500 texts a month", "Extra texts for 3¢ each, up to a limit you set"],
};

export const PLANS = [FREE_PLAN, PLAN, PRO_PLAN, SCALE_PLAN];

// A store's plan, for merchants
export const planName = (store) => {
  if (store?.plan === "internal") return "Flagship store";
  return PLANS.find((p) => p.key === store?.plan)?.name || "No plan yet";
};

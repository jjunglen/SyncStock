// What each SyncStock plan costs and includes. The one list the server
// uses; client/src/lib/plan.js says the same things to merchants.
//   texts      — alert texts a month (only once SMS_ENABLED is on)
//   appAddon   — what adding the phone app costs a month
//   app        — the phone app is included
//   extraTexts — can buy more texts, up to a limit the merchant approves
//                in Shopify
const PLANS = {
  free: { key: "free", name: "Free", price: 0, emailLimit: 25, texts: 0 },
  starter: { key: "starter", name: "Starter", price: 19, texts: 200, appAddon: 10 },
  pro: { key: "pro", name: "Pro", price: 49, texts: 500, app: true, extraTexts: true },
  scale: { key: "scale", name: "Scale", price: 99, texts: 1500, app: true, extraTexts: true },
  // The flagship store: never pays
  internal: { key: "internal", name: "Flagship store", price: 0, texts: 500, app: true },
};
const PAID = ["starter", "pro", "scale"];

// Extra texts are 3¢ each, bought 50 at a time BEFORE they're sent, so a
// text can never go out that Shopify then refuses to charge for. Unused
// ones carry over.
const EXTRA_TEXT = { price: 0.03, block: 50 };
// The monthly limits on extra texts a merchant can pick from, in dollars
const EXTRA_CAPS = [0, 15, 30, 60, 150];

// Free and Starter are always for sale. The rest are built but can't be
// bought until they're named in PLANS_FOR_SALE on Railway:
//   PLANS_FOR_SALE=app,pro,scale   (app = Starter's $10 add-on)
const forSale = (key) =>
  ["free", "starter"].includes(key) ||
  (process.env.PLANS_FOR_SALE || "").split(",").map((k) => k.trim().toLowerCase()).includes(key);

const planOf = (store) => PLANS[store?.plan] || PLANS.free;
const isPaid = (store) => PAID.includes(store?.plan);
const hasApp = (store) => !!planOf(store).app || (store?.plan === "starter" && !!store.app_addon);
const monthlyPrice = ({ plan, app_addon }) => (PLANS[plan]?.price || 0) + (app_addon ? PLANS[plan]?.appAddon || 0 : 0);

// What a merchant asked for, checked. { choice } or { error }
const readChoice = (body = {}) => {
  const plan = PLANS[body.plan] && body.plan !== "internal" ? PLANS[body.plan] : null;
  if (!plan) return { error: "Pick a plan from the list" };
  if (!forSale(plan.key)) return { error: `${plan.name} isn't available yet` };
  const app_addon = body.app_addon === true;
  if (app_addon && (!plan.appAddon || !forSale("app"))) return { error: "The app can't be added to this plan yet" };
  const extra_cap = Number(body.extra_cap || 0);
  if (!EXTRA_CAPS.includes(extra_cap) || (extra_cap && !plan.extraTexts)) return { error: "Pick a limit for extra texts from the list" };
  return { choice: { plan: plan.key, app_addon, extra_cap } };
};

module.exports = { PLANS, PAID, EXTRA_TEXT, EXTRA_CAPS, forSale, planOf, isPaid, hasApp, monthlyPrice, readChoice };

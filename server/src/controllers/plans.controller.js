const billing = require("../services/billing.service.js");
const { planUsage } = require("../services/planUsage.service.js");
const { textUsage } = require("../services/textUsage.service.js");
const { smsEnabledGlobally } = require("../utils/storeSettings.js");
const { PLANS, EXTRA_TEXT, EXTRA_CAPS, forSale, isPaid, hasApp, monthlyPrice, readChoice } = require("../utils/plans.js");

const currentChoice = (store) => ({
  plan: PLANS[store.plan] ? store.plan : "free",
  app_addon: !!store.app_addon,
  extra_cap: store.extra_text_cap || 0,
});

// GET /api/store/plans (store admin) — what they have, what they've used
// this month, and every plan they could move to
const getPlans = async (req, res) => {
  try {
    const { store } = req;
    const [emails, texts] = await Promise.all([planUsage(store), textUsage(store)]);
    const current = currentChoice(store);
    return res.status(200).json({
      success: true,
      data: {
        current: { ...current, name: PLANS[current.plan].name, price: monthlyPrice(current), app: hasApp(store), billing_status: store.billing_status },
        // The flagship store never pays, so it has nothing to change
        can_change: store.plan !== "internal",
        plans: ["free", "starter", "pro", "scale"].map((key) => ({
          key,
          name: PLANS[key].name,
          price: PLANS[key].price,
          email_limit: PLANS[key].emailLimit || null,
          texts: PLANS[key].texts,
          app: !!PLANS[key].app,
          app_addon_price: PLANS[key].appAddon || null,
          extra_texts: !!PLANS[key].extraTexts,
          for_sale: forSale(key),
        })),
        app_for_sale: forSale("app"),
        texts_on: smsEnabledGlobally(),
        extra_text: { price: EXTRA_TEXT.price, block: EXTRA_TEXT.block, caps: EXTRA_CAPS },
        trial_days: store.billing_started_at ? 0 : billing.PLAN.trialDays,
        usage: { emails, texts },
      },
    });
  } catch (error) {
    console.error("Plans error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't load your plan" });
  }
};

// POST /api/store/plan-change { plan, app_addon?, extra_cap? } (store admin)
// A paid plan: the reply has the Shopify page where they approve it, and
// nothing changes until they do. Free: their subscription ends now.
const changePlan = async (req, res) => {
  try {
    const { store } = req;
    if (store.plan === "internal" || store.onboarding_step !== "complete" || store.uninstalled_at) {
      return res.status(400).json({ success: false, message: "This store's plan can't be changed here" });
    }
    const { choice, error } = readChoice(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    const now = currentChoice(store);
    if (Object.keys(choice).every((k) => choice[k] === now[k])) {
      return res.status(400).json({ success: false, message: "You're already on this plan" });
    }

    if (choice.plan === "free") {
      if (isPaid(store) && store.shopify_subscription_id) await billing.cancelSubscription(store, store.shopify_subscription_id);
      await store.update({ ...billing.freeFields, pending_subscriptions: [] });
      console.log(`${store.shopify_domain} moved to the Free plan`);
      return res.status(200).json({ success: true, data: { plan: "free", confirmation_url: null } });
    }

    const { confirmationUrl, subscriptionId } = await billing.createSubscription(store, { choice, page: "account" });
    await store.update({ pending_subscriptions: billing.rememberPending(store, subscriptionId, choice) });
    return res.status(200).json({ success: true, data: { plan: store.plan, confirmation_url: confirmationUrl } });
  } catch (error) {
    console.error("Change plan error:", error.message);
    return res.status(500).json({ success: false, message: "Shopify didn't answer, so your plan hasn't changed. Try again." });
  }
};

module.exports = { getPlans, changePlan };

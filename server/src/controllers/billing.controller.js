const { paidFields } = require("../services/billing.service.js");
const { logSetup } = require("../services/setupLog.service.js");

// app_subscriptions/update — Shopify tells us a store's subscription
// changed. Only the store's current subscription counts (an old,
// replaced one changing is ignored).
//   ACTIVE                                → Starter, live (if setup is
//                                           finished)
//   CANCELLED, DECLINED, EXPIRED, FROZEN  → the Free plan; the store stays
//                                           live (FROZEN means Shopify
//                                           couldn't charge them — ACTIVE
//                                           follows once it can)
// The flagship store (plan "internal") never pays, so this never
// changes it.
const STOPPED = ["CANCELLED", "DECLINED", "EXPIRED", "FROZEN"];

const handleSubscriptionUpdate = async (req, res) => {
  res.status(200).json({ received: true });
  try {
    const store = req.store;
    const subscription = JSON.parse(req.body).app_subscription || {};
    const status = String(subscription.status || "").toUpperCase();

    if (store.plan === "internal") return;
    if (subscription.admin_graphql_api_id !== store.shopify_subscription_id) {
      console.log(`Ignoring update for a replaced subscription at ${store.shopify_domain}`);
      return;
    }

    if (status === "ACTIVE") {
      await store.update({
        ...paidFields(store),
        ...(store.onboarding_step === "complete" && !store.uninstalled_at && { status: "active" }),
      });
    } else if (STOPPED.includes(status)) {
      // Still setting up: they pick a plan again on the plan step
      const finished = store.onboarding_step === "complete";
      await store.update({
        billing_status: finished && status !== "FROZEN" ? "free" : status.toLowerCase(),
        ...(finished && { plan: "free", sms_enabled: false }),
      });
      if (!finished) logSetup(store, "plan_stopped", { ok: false, detail: status.toLowerCase() });
      console.log(`Subscription ${status} — ${store.shopify_domain}${finished ? " is on the Free plan" : ""}`);
    }
  } catch (error) {
    console.error("Subscription update webhook error:", error.message);
  }
};

module.exports = { handleSubscriptionUpdate };

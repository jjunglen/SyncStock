const billing = require("../services/billing.service.js");
const { logSetup } = require("../services/setupLog.service.js");

// app_subscriptions/update — Shopify tells us a store's subscription
// changed. Only the store's current subscription and the ones waiting for
// approval count (an old, replaced one changing is ignored).
//   ACTIVE                                → the plan they chose, live (if
//                                           setup is finished)
//   CANCELLED, DECLINED, EXPIRED, FROZEN  → the Free plan; the store stays
//                                           live (FROZEN means Shopify
//                                           couldn't charge them — ACTIVE
//                                           follows once it can, and puts
//                                           them back on their plan)
// Changing plan sends two of these, the new one ACTIVE and the old one
// CANCELLED, in either order.
// The flagship store (plan "internal") never pays, so this never
// changes it.
const STOPPED = ["CANCELLED", "DECLINED", "EXPIRED", "FROZEN"];

const activate = (store, choice) =>
  store.update({
    ...billing.paidFields(store, choice),
    ...(store.onboarding_step === "complete" && !store.uninstalled_at && { status: "active" }),
  });

// The old subscription ended: is it because a new one was just approved?
const approvedInstead = async (store, endedId) => {
  for (const choice of billing.pendingOf(store)) {
    if (choice.id === endedId) continue;
    try {
      if ((await billing.subscriptionStatus(store, choice.id)) === "ACTIVE") return choice;
    } catch (err) {
      console.error(`Couldn't check a waiting subscription for ${store.shopify_domain}:`, err.message);
    }
  }
  return null;
};

const handleSubscriptionUpdate = async (req, res) => {
  res.status(200).json({ received: true });
  try {
    const store = req.store;
    const subscription = JSON.parse(req.body).app_subscription || {};
    const status = String(subscription.status || "").toUpperCase();
    const id = subscription.admin_graphql_api_id;

    if (store.plan === "internal") return;
    const choice = billing.choiceFor(store, id);
    if (!choice) {
      console.log(`Ignoring update for a replaced subscription at ${store.shopify_domain}`);
      return;
    }

    if (status === "ACTIVE") {
      await activate(store, choice);
      return;
    }
    if (!STOPPED.includes(status)) return;

    const waiting = billing.pendingOf(store).filter((p) => p.id !== id);
    const finished = store.onboarding_step === "complete";
    // One they never approved: whatever plan they have now carries on
    if (id !== store.shopify_subscription_id) {
      await store.update({ pending_subscriptions: waiting, ...(!finished && { billing_status: status.toLowerCase() }) });
      if (!finished) logSetup(store, "plan_stopped", { ok: false, detail: status.toLowerCase() });
      return;
    }

    const instead = status === "FROZEN" ? null : await approvedInstead(store, id);
    if (instead) {
      await activate(store, instead);
      return;
    }
    await store.update(
      status === "FROZEN"
        ? { ...(finished && { plan: "free", sms_enabled: false }), billing_status: "frozen", pending_subscriptions: [choice, ...waiting] }
        : { ...(finished && billing.freeFields), pending_subscriptions: waiting, billing_status: finished ? "free" : status.toLowerCase() },
    );
    if (!finished) logSetup(store, "plan_stopped", { ok: false, detail: status.toLowerCase() });
    console.log(`Subscription ${status} — ${store.shopify_domain}${finished ? " is on the Free plan" : ""}`);
  } catch (error) {
    console.error("Subscription update webhook error:", error.message);
  }
};

module.exports = { handleSubscriptionUpdate };

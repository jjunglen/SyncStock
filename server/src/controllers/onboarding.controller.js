const { Store } = require("../models/index.js");
const { connectBeforeLive, afterGoingLive } = require("../services/storeInstall.service.js");
const { logSetup } = require("../services/setupLog.service.js");
const {
  isBillingExempt,
  createSubscription,
  subscriptionStatus,
  cancelSubscription,
  paidFields,
  freeFields,
  pendingOf,
  rememberPending,
  choiceFor,
} = require("../services/billing.service.js");
const { planUsage } = require("../services/planUsage.service.js");
const { publicAppEmbedded, adminAppUrl } = require("../utils/shopifyApps.js");
const { readChoice } = require("../utils/plans.js");
const { isValidSubdomainFormat, subdomainTaken } = require("../utils/subdomain.js");

// A merchant's setup steps and their plan: the subdomain, picking a plan,
// and coming back from Shopify's billing page.

const updateSubdomain = async (req, res) => {
  try {
    const { subdomain } = req.body;
    if (!req.store) {
      return res
        .status(400)
        .json({ success: false, message: "Store not resolved" });
    }

    // By setup step, not status: a store can be "suspended" and still in
    // setup (its paid plan wasn't approved in time, before December 2026)
    if (req.store.onboarding_step === "complete") {
      return res.status(403).json({
        success: false,
        message: "Subdomain can only be changed during onboarding",
      });
    }

    const cleaned = (subdomain || "").toLowerCase().trim();

    if (!isValidSubdomainFormat(cleaned)) {
      return res.status(400).json({
        success: false,
        message:
          "Subdomain must be 3-30 characters, lowercase letters/numbers/hyphens only",
      });
    }

    if (await subdomainTaken(cleaned, req.store.id)) {
      return res
        .status(409)
        .json({ success: false, message: "That subdomain is already taken" });
    }

    await req.store.update({
      subdomain: cleaned,
      onboarding_step: req.store.onboarding_step === "subdomain" ? "plan" : req.store.onboarding_step,
    });

    return res
      .status(200)
      .json({ success: true, data: { subdomain: req.store.subdomain } });
  } catch (error) {
    console.error("Update subdomain error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update subdomain" });
  }
};

// The paid plan a store in setup has already approved, or null
const approvedPlan = (store) =>
  store.billing_status === "active" && store.shopify_subscription_id ? store.plan : null;

// GET /api/store/onboarding — where this merchant is in setup
const getOnboarding = async (req, res) => {
  const { store } = req;
  if (store.onboarding_step !== "complete") logSetup(store, "opened_setup", { detail: store.onboarding_step });
  return res.status(200).json({
    success: true,
    data: {
      step: store.onboarding_step,
      logged_in: !!req.account,
      store_name: store.name,
      subdomain: store.subdomain,
      shopify_domain: store.shopify_domain,
      // Already approved in Shopify (billingCallback couldn't connect them)
      paid_plan: approvedPlan(store),
    },
  });
};

// PUT /api/store/plan — the last onboarding step. The store is connected to
// the sales channel first; if Shopify won't, it stays on this step (409 with
// a code) and nothing is charged. The flagship store
// (billing-exempt) and the Free plan go live straight away. A paid plan goes
// live straight away too, on Free: Shopify only bills what the merchant
// approves on its own page, and waiting for that left stores stuck. The
// reply has confirmation_url, the browser goes there, and the store moves
// up to the plan they chose once Shopify confirms it's active (billingCallback, or the
// app_subscriptions/update webhook).
const selectPlan = async (req, res) => {
  try {
    const { choice, error: wrong } = readChoice(req.body);
    if (wrong) return res.status(400).json({ success: false, message: wrong });
    if (!req.store) {
      return res
        .status(400)
        .json({ success: false, message: "Store not resolved" });
    }

    const exempt = await isBillingExempt(req.store);
    const problem = await connectBeforeLive(req.store);
    if (problem) return res.status(409).json({ success: false, ...problem });

    if (exempt) {
      await req.store.update({
        plan: "internal",
        billing_status: "exempt",
        sms_enabled: true,
        onboarding_step: "complete",
        status: "active",
      });
      afterGoingLive(req.store);
      return res.status(200).json({
        success: true,
        data: { plan: req.store.plan, status: req.store.status, confirmation_url: null },
      });
    }

    // They approved a paid plan earlier and only the connection was left:
    // never a second charge, and none if they now want Free
    if (approvedPlan(req.store) && (await subscriptionStatus(req.store, req.store.shopify_subscription_id)) === "ACTIVE") {
      if (choice.plan === req.store.plan) {
        await req.store.update({ onboarding_step: "complete", status: "active" });
        afterGoingLive(req.store);
        return res.status(200).json({
          success: true,
          data: { plan: req.store.plan, status: req.store.status, confirmation_url: null },
        });
      }
      if (choice.plan === "free") await cancelSubscription(req.store, req.store.shopify_subscription_id);
    }

    // First, so a failure here leaves them on the plan step to try again
    const approval = choice.plan === "free" ? null : await createSubscription(req.store, { fromSetup: true, choice });

    // Any subscription they started and left stays on record: if they
    // approve it after all, the webhook moves them to that plan
    await req.store.update({
      ...freeFields,
      onboarding_step: "complete",
      status: "active",
      ...(approval && { pending_subscriptions: rememberPending(req.store, approval.subscriptionId, choice) }),
    });
    afterGoingLive(req.store);
    return res.status(200).json({
      success: true,
      data: { plan: "free", status: req.store.status, confirmation_url: approval?.confirmationUrl || null },
    });
  } catch (error) {
    console.error("Select plan error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Couldn't start your plan. Try again." });
  }
};

// GET /api/store/usage (store admin) — the Free plan's email meter
const getPlanUsage = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: await planUsage(req.store) });
  } catch (error) {
    console.error("Plan usage error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't load your plan" });
  }
};

// POST /api/store/upgrade (store admin) — a live Free store moves to
// Starter (the dashboard's email meter). Every other change of plan is
// plans.controller.js. Like the plan step, the reply has the Shopify page where they
// approve it; the store stays on Free until they do.
const upgradePlan = async (req, res) => {
  try {
    const { store } = req;
    if (store.plan !== "free" || store.onboarding_step !== "complete" || store.uninstalled_at) {
      return res.status(400).json({ success: false, message: "Your store isn't on the Free plan" });
    }
    const { confirmationUrl, subscriptionId } = await createSubscription(store);
    await store.update({ pending_subscriptions: rememberPending(store, subscriptionId, { plan: "starter" }) });
    return res.status(200).json({ success: true, data: { confirmation_url: confirmationUrl } });
  } catch (error) {
    console.error("Upgrade error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Couldn't start billing with Shopify. Try again." });
  }
};

// GET /api/store/billing/callback?store=<id> — Shopify sends the merchant
// here after they approve or decline. The result is read from Shopify,
// not from this link, so visiting it by hand changes nothing.
const billingCallback = async (req, res) => {
  let store = null;
  // Back to where setup happens: inside the Shopify admin for the public
  // app once it's embedded, otherwise syncstock.io
  const inAdmin = () => store?.shopify_app === "public" && publicAppEmbedded();
  const pageUrl = (path) =>
    inAdmin() ? adminAppUrl(store.shopify_domain, path) : `${process.env.FRONTEND_URL}${path}`;
  // Picked during setup (createSubscription): setup's last step is next,
  // approved or not. Otherwise a Free store upgrading goes back to its
  // dashboard, still on Free.
  const fromSetup = req.query.setup === "1";
  // The page they changed their plan on (plans.controller.js)
  const home = req.query.page === "account" ? "/account" : "/dashboard";
  const setupUrl = (reason) => {
    const page = store?.onboarding_step !== "complete" ? "/onboarding/setup" : fromSetup ? "/onboarding/button" : home;
    return pageUrl(`${page}?billing=${reason}`);
  };
  try {
    store = /^[0-9a-f-]{36}$/i.test(req.query.store || "")
      ? await Store.findByPk(req.query.store)
      : null;
    // What they were just asked to approve, newest first; then the plan
    // they're on, in case the webhook got here before them
    const ids = [...pendingOf(store || {}).map((p) => p.id), store?.shopify_subscription_id].filter(Boolean);
    if (!ids.length) return res.redirect(setupUrl("error"));

    // The newest one's answer is what they're told
    let status = null;
    let approved = null;
    for (const id of ids) {
      const s = await subscriptionStatus(store, id);
      status ??= s;
      // Their old plan still running isn't an approval
      if (s === "ACTIVE" && (id !== store.shopify_subscription_id || ids.length === 1)) {
        approved = choiceFor(store, id);
        break;
      }
    }
    if (!approved) {
      const upgrading = store.onboarding_step === "complete";
      if (!upgrading) {
        await store.update({ billing_status: (status || "declined").toLowerCase() });
        logSetup(store, "plan_stopped", { ok: false, detail: store.billing_status });
      }
      return res.redirect(setupUrl("declined"));
    }

    const firstSetup = store.onboarding_step !== "complete";
    // Their plan is kept either way; without the channel, setup isn't done
    const problem = firstSetup ? await connectBeforeLive(store) : null;
    if (problem) {
      await store.update(paidFields(store, approved));
      logSetup(store, "blocked", { ok: false, detail: problem.message });
      return res.redirect(pageUrl("/onboarding/setup?billing=approved"));
    }
    await store.update({
      ...paidFields(store, approved),
      onboarding_step: "complete",
      ...(!store.uninstalled_at && { status: "active" }),
    });
    if (firstSetup) afterGoingLive(store);
    // Setup's last step: their theme's Restock alerts button (TurnOnButton.jsx)
    return res.redirect(firstSetup || fromSetup ? pageUrl("/onboarding/button") : pageUrl(`${home}?billing=active`));
  } catch (error) {
    console.error("Billing callback error:", error.message);
    return res.redirect(setupUrl("error"));
  }
};

module.exports = { updateSubdomain, getOnboarding, selectPlan, getPlanUsage, upgradePlan, billingCallback };

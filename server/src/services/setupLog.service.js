const { Op } = require("sequelize");
const { SetupEvent } = require("../models/index.js");

// Keeps what merchants do during setup (models/SetupEvent.js), so the
// platform admin can see where each one stopped and what they saw. Always in
// the background: setup carries on whether or not this works.
const AGAIN_MS = 30 * 60 * 1000;

const logSetup = async (store, event, { ok = true, detail = null } = {}) => {
  if (!store?.id) return;
  try {
    const text = detail ? String(detail).slice(0, 200) : null;
    const same = await SetupEvent.findOne({
      where: { store_id: store.id, event, ok, detail: text, updated_at: { [Op.gt]: new Date(Date.now() - AGAIN_MS) } },
      order: [["updated_at", "DESC"]],
    });
    if (same) await same.update({ times: same.times + 1 });
    else await SetupEvent.create({ store_id: store.id, event, ok, detail: text });
  } catch (error) {
    console.error(`Setup log (${event}) failed for ${store.shopify_domain}:`, error.message);
  }
};

// Route middleware: keeps how a setup step went, from the reply the merchant
// gets. Only for a store still in setup when the step was sent; a shopper
// signing up at a live store isn't setup.
const trackSetup = (event) => (req, res, next) => {
  const unfinished = (store) => (store && store.onboarding_step !== "complete" ? store : null);
  const before = unfinished(req.store);
  let body = null;
  const json = res.json.bind(res);
  res.json = (data) => {
    body = data;
    return json(data);
  };
  res.on("finish", () => {
    // req.setupStore: found by requireOnboardingOwner, even if it said no
    const store = before || req.setupStore;
    if (!store) return;
    const ok = res.statusCode < 400;
    if (!ok) logSetup(store, event, { ok, detail: body?.message });
    else logSetup(store, event === "plan" && body?.data?.confirmation_url ? "plan_approval" : event);
  });
  next();
};

module.exports = { logSetup, trackSetup };

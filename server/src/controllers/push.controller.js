const { PushSubscription } = require("../models/index.js");
const { requireMembership } = require("../utils/membership.js");

// POST /api/push/subscribe
const subscribe = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;

    const { endpoint, keys } = req.body;
    const { p256dh, auth } = keys;

    const [sub, created] = await PushSubscription.findOrCreate({
      where: { store_id: req.store.id, user_id: membership.id, endpoint },
      defaults: { p256dh, auth },
    });

    if (!created) {
      await sub.update({ p256dh, auth });
    }

    return res
      .status(200)
      .json({ success: true, message: "Subscribed to push notifications" });
  } catch (error) {
    console.error("Subscribe error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Subscribe failed" });
  }
};

// DELETE /api/push/subscribe
const unsubscribe = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;

    const { endpoint } = req.body;

    await PushSubscription.destroy({
      where: { store_id: req.store.id, user_id: membership.id, endpoint },
    });

    return res
      .status(200)
      .json({ success: true, message: "Unsubscribed from push notifications" });
  } catch (error) {
    console.error("Unsubscribe error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Unsubscribe failed" });
  }
};

module.exports = { subscribe, unsubscribe };

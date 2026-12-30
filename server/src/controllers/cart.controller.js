const { Op } = require("sequelize");
const { Inventory, SavedCart, User } = require("../models/index.js");
const { canSendReminders } = require("../services/reminderEmail.service.js");
const { UUID_RE } = require("../services/attribution.service.js");

// A signed-in shopper's cart, kept for the "still in your cart" email
// (services/followup.service.js). Nothing is kept at stores without it.
const MAX_CART_ITEMS = 10;
const isKept = (store) => !!store.followup_since && canSendReminders(store);
const membershipOf = (req) => User.findOne({ where: { account_id: req.account.id, store_id: req.store.id }, attributes: ["id"] });

// PUT /api/cart { inventory_ids: [...] } — what's in it now, [] when empty
const saveCart = async (req, res) => {
  try {
    const membership = isKept(req.store) ? await membershipOf(req) : null;
    if (!membership) return res.status(200).json({ success: true, data: { saved: false } });
    const asked = [...new Set(Array.isArray(req.body?.inventory_ids) ? req.body.inventory_ids : [])].map(String).filter((id) => UUID_RE.test(id)).slice(0, MAX_CART_ITEMS);
    const found = asked.length ? await Inventory.findAll({ where: { id: asked, store_id: req.store.id }, attributes: ["id"], raw: true }) : [];
    const ids = asked.filter((id) => found.some((f) => f.id === id));
    if (!ids.length) {
      await SavedCart.destroy({ where: { user_id: membership.id } });
      return res.status(200).json({ success: true, data: { saved: true } });
    }
    const before = await SavedCart.findByPk(membership.id);
    // The same cart from another tab doesn't start its 3 hours again
    const same = before && before.inventory_ids.length === ids.length && ids.every((id) => before.inventory_ids.includes(id));
    if (!same) await SavedCart.upsert({ user_id: membership.id, store_id: req.store.id, inventory_ids: ids, changed_at: new Date() });
    return res.status(200).json({ success: true, data: { saved: true } });
  } catch (error) {
    console.error("Save cart error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't save the cart" });
  }
};

// GET /api/cart — what's still in stock from it, for the email's button on
// a device where the cart is empty
const getCart = async (req, res) => {
  try {
    const membership = await membershipOf(req);
    const cart = membership && (await SavedCart.findByPk(membership.id));
    const items = cart?.inventory_ids.length
      ? await Inventory.findAll({
          where: { id: cart.inventory_ids, store_id: req.store.id, available: { [Op.gt]: 0 }, published: { [Op.not]: false } },
          attributes: ["id", "product_name", "size", "price", "image_url"],
          raw: true,
        })
      : [];
    return res.status(200).json({ success: true, data: { items } });
  } catch (error) {
    console.error("Get cart error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't open the cart" });
  }
};

module.exports = { saveCart, getCart };

const { Op } = require("sequelize");
const { User, Account } = require("../models/index.js");
const { getPagination, buildMeta } = require("../utils/pagination.js");

// Lists customers (role: "user", never the admin themselves) with
// optional search by email or name
const getCustomers = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { q } = req.query;

    const accountWhere = q
      ? {
          [Op.or]: [
            { email: { [Op.iLike]: `%${q}%` } },
            { full_name: { [Op.iLike]: `%${q}%` } },
          ],
        }
      : undefined;

    // ?days=7|30: only who joined that recently
    const days = [7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : null;
    const { count, rows } = await User.findAndCountAll({
      where: {
        store_id: req.store.id,
        role: "user",
        ...(days && { created_at: { [Op.gte]: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } }),
      },
      include: [{ model: Account, where: accountWhere, required: true }],
      order: [["created_at", "DESC"]],
      limit,
      offset,
    });

    const data = rows.map((membership) => ({
      id: membership.id,
      email: membership.Account.email,
      full_name: membership.Account.full_name,
      notify_email: membership.notify_email,
      notify_inapp: membership.notify_inapp,
      joined_at: membership.created_at,
      signup_source: membership.signup_source,
    }));

    return res
      .status(200)
      .json({ success: true, data, meta: buildMeta(count, page, limit) });
  } catch (error) {
    console.error("Get customers error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch customers" });
  }
};

// Admin removing a customer's membership — never the admin's own.
const removeCustomer = async (req, res) => {
  try {
    const membership = await User.findOne({
      where: { id: req.params.id, store_id: req.store.id },
    });

    if (!membership) {
      return res
        .status(404)
        .json({ success: false, message: "Customer not found" });
    }

    if (membership.account_id === req.account.id) {
      return res.status(400).json({
        success: false,
        message:
          "You can't remove yourself this way — use account settings instead",
      });
    }

    await membership.destroy();

    return res.status(200).json({ success: true, message: "Customer removed" });
  } catch (error) {
    console.error("Remove customer error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to remove customer" });
  }
};

module.exports = { getCustomers, removeCustomer };

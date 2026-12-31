const { User } = require("../models/index.js");

// The signed-in shopper's membership at the current store (their User row:
// alerts, notifications and push subscriptions belong to it, not to the
// Account). Without one it answers the request itself and returns null:
//   const membership = await requireMembership(req, res);
//   if (!membership) return;
// Needs the store (tenant.middleware.js) and the login (auth.middleware.js).
const requireMembership = async (req, res) => {
  if (!req.account || !req.store) {
    res.status(401).json({ success: false, message: "Not logged in" });
    return null;
  }
  const membership = await User.findOne({
    where: { account_id: req.account.id, store_id: req.store.id },
  });
  if (!membership) {
    res
      .status(403)
      .json({ success: false, message: "Not a member of this store" });
    return null;
  }
  return membership;
};

module.exports = { requireMembership };

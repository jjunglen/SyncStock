const { User, Account } = require("../models/index.js");

// Who runs this store: [{ email, full_name }], for the emails SyncStock
// sends to merchants. Admins with no email are left out.
const storeAdmins = async (store) => {
  const admins = await User.findAll({
    where: { store_id: store.id, role: "admin" },
    include: [{ model: Account, attributes: ["email", "full_name"] }],
  });
  return admins.map((a) => a.Account).filter((a) => a?.email);
};

module.exports = { storeAdmins };

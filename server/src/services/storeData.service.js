const { Op } = require("sequelize");
const {
  sequelize,
  Inventory,
  Alert,
  AlertClick,
  Purchase,
  NotificationLog,
  PendingNotification,
  PushSubscription,
  PixelClaim,
  User,
  Account,
  SearchLog,
  SiteVisit,
  SellRequest,
} = require("../models/index.js");

const { removeStorePhotos } = require("./catalogPhotos.service.js");
const { revokeAppleLogin } = require("./appleLogin.service.js");

// Deleting and exporting a store's data — used by Shopify's required
// privacy webhooks (compliance.controller.js) and the teardown script.

const findAccountByEmail = (email) =>
  Account.findOne({
    where: sequelize.where(sequelize.fn("lower", sequelize.col("email")), email.toLowerCase()),
  });

// Everything tied to one membership (a shopper at one store)
const deleteMembershipData = async (membership, transaction) => {
  const where = { user_id: membership.id };
  await PushSubscription.destroy({ where, transaction });
  await PendingNotification.destroy({ where, transaction });
  await NotificationLog.destroy({ where, transaction });
  await AlertClick.destroy({ where, transaction });
  await Alert.destroy({ where, transaction });
  // Sales stay in the merchant's totals, just no longer tied to a person
  await Purchase.update(
    { user_id: null, customer_email: null },
    { where: { user_id: membership.id }, transaction },
  );
  await membership.destroy({ transaction });
};

// An account belongs to the shopper, not one store — only removed when
// this was their last store
const deleteAccountIfUnused = async (accountId, transaction) => {
  const remaining = await User.count({ where: { account_id: accountId }, transaction });
  if (remaining === 0) await Account.destroy({ where: { id: accountId }, transaction });
  return remaining === 0;
};

// Pairs they offered to sell: photos go now, and anything still open is
// closed. The store keeps the item and price, with no one's name on it.
const closeSellRequests = async (membershipIds) => {
  if (!membershipIds.length) return;
  const { deletePhotos, OPEN_STATUSES } = require("./sellRequest.service.js");
  const requests = await SellRequest.findAll({ where: { user_id: membershipIds }, attributes: ["id", "status"] });
  for (const r of requests) {
    await deletePhotos({ request_id: r.id });
    if (r.status === "draft" || OPEN_STATUSES.includes(r.status)) await r.update({ status: "cancelled" });
  }
};

// Store owners can't delete themselves here: their store would be left
// with no one. They uninstall SyncStock in Shopify first (which deletes the
// store 48 hours later) or email us.
const ownsStore = async (accountId) => (await User.count({ where: { account_id: accountId, role: "admin" } })) > 0;

// "Just leave this store" on the profile page
const leaveStore = async (membership) => {
  await closeSellRequests([membership.id]);
  await sequelize.transaction((transaction) => deleteMembershipData(membership, transaction));
};

// "Delete my account": the account and everything tied to it, at every
// store. Emails sent and held, phones and product views go with the
// account's row (ON DELETE CASCADE).
const deleteWholeAccount = async (account) => {
  // Before its row (and the token kept with it) goes. Apple being down
  // doesn't stop the deletion.
  await revokeAppleLogin(account.id);
  const memberships = await User.findAll({ where: { account_id: account.id } });
  await closeSellRequests(memberships.map((m) => m.id));
  await sequelize.transaction(async (transaction) => {
    for (const membership of memberships) await deleteMembershipData(membership, transaction);
    // Sales matched by email, at stores they never joined. Only for an
    // address they proved is theirs.
    if (account.email_verified) {
      await Purchase.update(
        { customer_email: null },
        { where: sequelize.where(sequelize.fn("lower", sequelize.col("customer_email")), account.email.toLowerCase()), transaction },
      );
    }
    // Searches and visits are counted by account id when signed in
    await SearchLog.destroy({ where: { visitor: account.id }, transaction });
    await SiteVisit.destroy({ where: { visitor: account.id }, transaction });
    await sequelize.query("DELETE FROM product_clicks WHERE visitor = :id", { replacements: { id: account.id }, transaction });
    await account.destroy({ transaction });
  });
};

// shop/redact — everything for the store, including the store row
const deleteStoreData = async (store) => {
  await removeStorePhotos(store).catch((err) => console.error("Catalog photo delete:", err.message));
  await sequelize.transaction(async (transaction) => {
    const where = { store_id: store.id };
    const memberships = await User.findAll({ where, transaction });

    await PixelClaim.destroy({ where, transaction });
    await PushSubscription.destroy({ where, transaction });
    await NotificationLog.destroy({ where, transaction });
    await PendingNotification.destroy({ where, transaction });
    await AlertClick.destroy({ where, transaction });
    await Purchase.destroy({ where, transaction });
    await Alert.destroy({ where, transaction });
    await Inventory.destroy({ where, transaction });

    for (const membership of memberships) {
      const accountId = membership.account_id;
      await membership.destroy({ transaction });
      await deleteAccountIfUnused(accountId, transaction);
    }
    await store.destroy({ transaction });
  });
};

// customers/redact — one shopper's data at this store. Purchases are
// matched by email too, since guests can buy without an account.
const redactCustomer = async (store, email) => {
  if (!email) return { found: false };
  return sequelize.transaction(async (transaction) => {
    await Purchase.update(
      { user_id: null, customer_email: null },
      {
        where: {
          store_id: store.id,
          [Op.and]: sequelize.where(
            sequelize.fn("lower", sequelize.col("customer_email")),
            email.toLowerCase(),
          ),
        },
        transaction,
      },
    );

    const account = await findAccountByEmail(email);
    if (!account) return { found: false };
    const membership = await User.findOne({
      where: { store_id: store.id, account_id: account.id },
      transaction,
    });
    if (!membership) return { found: false };

    await deleteMembershipData(membership, transaction);
    const accountDeleted = await deleteAccountIfUnused(account.id, transaction);
    return { found: true, accountDeleted };
  });
};

// customers/data_request — what SyncStock holds about a shopper at this
// store, for the merchant to pass on
const collectCustomerData = async (store, email) => {
  const purchases = await Purchase.findAll({
    where: {
      store_id: store.id,
      [Op.and]: sequelize.where(
        sequelize.fn("lower", sequelize.col("customer_email")),
        (email || "").toLowerCase(),
      ),
    },
    attributes: ["shopify_order_id", "product_name", "size", "price_paid", "purchased_at"],
    raw: true,
  });

  const account = email ? await findAccountByEmail(email) : null;
  const membership = account
    ? await User.findOne({ where: { store_id: store.id, account_id: account.id } })
    : null;
  if (!membership) return { email, account: null, purchases };

  const alerts = await Alert.findAll({
    where: { user_id: membership.id },
    attributes: ["product_name", "size", "min_price", "max_price", "condition_preference", "active", "created_at"],
    raw: true,
  });
  const notifications = await NotificationLog.count({ where: { user_id: membership.id } });

  return {
    email: account.email,
    account: {
      full_name: account.full_name,
      sizes: account.sizes,
      phone_number: account.phone_number || null,
      created_at: account.created_at,
    },
    preferences: {
      notify_email: membership.notify_email,
      notify_inapp: membership.notify_inapp,
      notify_sms: membership.notify_sms,
      notify_reminders: membership.notify_reminders,
      notify_size_alerts: membership.notify_size_alerts,
    },
    alerts,
    notifications_sent: notifications,
    purchases,
  };
};

module.exports = { deleteStoreData, redactCustomer, collectCustomerData, ownsStore, leaveStore, deleteWholeAccount };

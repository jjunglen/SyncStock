const { sequelize } = require("../config/database.js");

const Store = require("./Store.js");
const Account = require("./Account.js");
const User = require("./User.js");
const Alert = require("./Alert.js");
const Inventory = require("./Inventory.js");
const NotificationLog = require("./NotificationLog.js");
const AlertClick = require("./AlertClick.js");
const Purchase = require("./Purchase.js");
const PushSubscription = require("./PushSubscription.js");
const PendingNotification = require("./PendingNotification.js");
const ProductDrop = require("./ProductDrop.js");
const StockxImageCache = require("./StockxImageCache.js");
const PixelClaim = require("./PixelClaim.js");
const StoryLink = require("./StoryLink.js");
const StockxPriceCheck = require("./StockxPriceCheck.js");
const ProductView = require("./ProductView.js");
const DeviceToken = require("./DeviceToken.js");
const SaleHistory = require("./SaleHistory.js");
const SellRequest = require("./SellRequest.js");
const SellItem = require("./SellItem.js");
const SearchLog = require("./SearchLog.js");
const SiteVisit = require("./SiteVisit.js");
const AlertEmail = require("./AlertEmail.js");
const SellPhoto = require("./SellPhoto.js");
const HeldEmail = require("./HeldEmail.js");
const SetupEvent = require("./SetupEvent.js");
const AppleLogin = require("./AppleLogin.js");
const NotifyPace = require("./NotifyPace.js");
const WaitingArrival = require("./WaitingArrival.js");
const TextSend = require("./TextSend.js");
const WaitingText = require("./WaitingText.js");
const ReminderEmail = require("./ReminderEmail.js");
const SavedCart = require("./SavedCart.js");
const FollowupEmail = require("./FollowupEmail.js");

Store.hasMany(User, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(Inventory, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(Alert, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(NotificationLog, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(AlertClick, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(Purchase, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(PixelClaim, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(StoryLink, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(SaleHistory, { foreignKey: "store_id", onDelete: "CASCADE" });
// "Sell your items" (beta)
Store.hasMany(SellRequest, { foreignKey: "store_id", onDelete: "CASCADE" });
SellRequest.belongsTo(Store, { foreignKey: "store_id" });
User.hasMany(SellRequest, { foreignKey: "user_id", onDelete: "SET NULL" });
SellRequest.belongsTo(User, { foreignKey: "user_id" });
SellRequest.hasMany(SellItem, { foreignKey: "request_id", as: "items", onDelete: "CASCADE" });
SellItem.belongsTo(SellRequest, { foreignKey: "request_id" });
SellItem.hasMany(SellPhoto, { foreignKey: "item_id", as: "photos", onDelete: "CASCADE" });
SellPhoto.belongsTo(SellItem, { foreignKey: "item_id" });
Store.hasMany(StockxPriceCheck, { foreignKey: "store_id", onDelete: "CASCADE" });
// Views go when the store or the shopper's account is deleted
Store.hasMany(ProductView, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(SearchLog, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(SiteVisit, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(AlertEmail, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasMany(AlertEmail, { foreignKey: "account_id", onDelete: "CASCADE" });
Store.hasMany(HeldEmail, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasMany(HeldEmail, { foreignKey: "account_id", onDelete: "CASCADE" });
Account.hasMany(ProductView, { foreignKey: "account_id", onDelete: "CASCADE" });
// App notification devices go with the account
Account.hasMany(DeviceToken, { foreignKey: "account_id", onDelete: "CASCADE" });
DeviceToken.belongsTo(Account, { foreignKey: "account_id" });
Store.hasMany(PushSubscription, {
  foreignKey: "store_id",
  onDelete: "CASCADE",
});
Store.hasMany(PendingNotification, {
  foreignKey: "store_id",
  onDelete: "CASCADE",
});

User.belongsTo(Store, { foreignKey: "store_id" });
Inventory.belongsTo(Store, { foreignKey: "store_id" });
Alert.belongsTo(Store, { foreignKey: "store_id" });
NotificationLog.belongsTo(Store, { foreignKey: "store_id" });
AlertClick.belongsTo(Store, { foreignKey: "store_id" });
Purchase.belongsTo(Store, { foreignKey: "store_id" });
PixelClaim.belongsTo(Store, { foreignKey: "store_id" });
PushSubscription.belongsTo(Store, { foreignKey: "store_id" });
PendingNotification.belongsTo(Store, { foreignKey: "store_id" });

Account.hasMany(User, { foreignKey: "account_id", onDelete: "CASCADE" });
User.belongsTo(Account, { foreignKey: "account_id" });

User.hasMany(Alert, { foreignKey: "user_id", onDelete: "CASCADE" });
User.hasMany(NotificationLog, { foreignKey: "user_id", onDelete: "CASCADE" });
User.hasMany(AlertClick, { foreignKey: "user_id", onDelete: "CASCADE" });
User.hasMany(Purchase, { foreignKey: "user_id", onDelete: "SET NULL" });
User.hasMany(PushSubscription, { foreignKey: "user_id", onDelete: "CASCADE" });
User.hasMany(PendingNotification, {
  foreignKey: "user_id",
  onDelete: "CASCADE",
});

Alert.belongsTo(User, { foreignKey: "user_id" });
NotificationLog.belongsTo(User, { foreignKey: "user_id" });
AlertClick.belongsTo(User, { foreignKey: "user_id" });
Purchase.belongsTo(User, { foreignKey: "user_id" });
PushSubscription.belongsTo(User, { foreignKey: "user_id" });
PendingNotification.belongsTo(User, { foreignKey: "user_id" });

Alert.hasMany(NotificationLog, {
  foreignKey: "alert_id",
  onDelete: "SET NULL",
});
Alert.hasMany(AlertClick, { foreignKey: "alert_id", onDelete: "SET NULL" });
Alert.hasMany(Purchase, { foreignKey: "alert_id", onDelete: "SET NULL" });

Inventory.hasMany(NotificationLog, {
  foreignKey: "inventory_id",
  onDelete: "SET NULL",
});

NotificationLog.hasMany(AlertClick, {
  foreignKey: "notification_id",
  onDelete: "SET NULL",
});

Store.hasMany(ProductDrop, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(SetupEvent, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasOne(AppleLogin, { foreignKey: "account_id", onDelete: "CASCADE" });
User.hasOne(NotifyPace, { foreignKey: "user_id", onDelete: "CASCADE" });
User.hasMany(WaitingArrival, { foreignKey: "user_id", onDelete: "CASCADE" });
Store.hasMany(WaitingArrival, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(TextSend, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasMany(TextSend, { foreignKey: "account_id", onDelete: "CASCADE" });
Store.hasMany(WaitingText, { foreignKey: "store_id", onDelete: "CASCADE" });
User.hasMany(WaitingText, { foreignKey: "user_id", onDelete: "CASCADE" });
Store.hasMany(ReminderEmail, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasMany(ReminderEmail, { foreignKey: "account_id", onDelete: "CASCADE" });
User.hasOne(SavedCart, { foreignKey: "user_id", onDelete: "CASCADE" });
Store.hasMany(SavedCart, { foreignKey: "store_id", onDelete: "CASCADE" });
Store.hasMany(FollowupEmail, { foreignKey: "store_id", onDelete: "CASCADE" });
Account.hasMany(FollowupEmail, { foreignKey: "account_id", onDelete: "CASCADE" });

module.exports = {
  sequelize,
  ProductView,
  SearchLog,
  SiteVisit,
  AlertEmail,
  HeldEmail,
  SetupEvent,
  AppleLogin,
  NotifyPace,
  WaitingArrival,
  TextSend,
  WaitingText,
  ReminderEmail,
  SavedCart,
  FollowupEmail,
  Store,
  Account,
  User,
  Alert,
  Inventory,
  NotificationLog,
  AlertClick,
  Purchase,
  PushSubscription,
  PendingNotification,
  ProductDrop,
  StockxImageCache,
  PixelClaim,
  StoryLink,
  StockxPriceCheck,
  DeviceToken,
  SaleHistory,
  SellRequest,
  SellItem,
  SellPhoto,
};

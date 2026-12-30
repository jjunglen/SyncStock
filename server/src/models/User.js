const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// Per-store membership — not identity. One Account can have many
// User rows, one per store.
const User = sequelize.define(
  "User",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    account_id: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    store_id: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    notify_size_alerts: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    // With size alerts on: the shoe lines they picked ("Kobe", "Jordan 4"),
    // so only new pairs named like one of them count (utils/shoeLines.js).
    // null = everything in their sizes.
    size_alert_picks: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    notify_email: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    notify_inapp: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    // Texts also need a verified phone on the account and SMS enabled
    // for the store; this lets a shopper turn them off per store
    notify_sms: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    // The weekly reminder (services/reminderEmail.service.js) and the cart
    // and interest emails (services/followup.service.js), for stores that
    // send them. Its own switch: turning it off keeps their alerts.
    notify_reminders: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    // Where they joined from: "shopify_banner" / "shopify_floating" (the
    // merchant's own website, utils/signupSource.js), or null
    signup_source: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },
    // Store-specific: admin at one store, regular user elsewhere.
    role: {
      type: DataTypes.ENUM("user", "admin"),
      defaultValue: "user",
    },
  },
  {
    tableName: "users",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    // One membership per account per store.
    indexes: [{ unique: true, fields: ["account_id", "store_id"] }],
  },
);

module.exports = User;

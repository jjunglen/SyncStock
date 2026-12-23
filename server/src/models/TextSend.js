const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// One alert text sent: when, and for which store. What the limits count
// (utils/textRules.js per shopper, services/textUsage.service.js per
// store). No phone numbers are kept here.
const TextSend = sequelize.define(
  "TextSend",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    account_id: { type: DataTypes.UUID, allowNull: false },
    // Paid for on top of the plan's texts, so it isn't counted against them
    extra: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    sent_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  {
    tableName: "text_sends",
    underscored: true,
    timestamps: false,
    indexes: [{ fields: ["store_id", "sent_at"] }, { fields: ["account_id", "sent_at"] }],
  },
);

module.exports = TextSend;

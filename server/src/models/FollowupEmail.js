const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// One "still in your cart" or "still interested?" email
// (services/followup.service.js). account_id + day is unique, so two
// servers can't both send one. What was in it is kept so nothing is
// brought up twice.
const FollowupEmail = sequelize.define(
  "FollowupEmail",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    account_id: { type: DataTypes.UUID, allowNull: false },
    kind: { type: DataTypes.STRING(10), allowNull: false }, // "cart" or "interest"
    day: { type: DataTypes.STRING(10), allowNull: false },
    inventory_ids: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    product_ids: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] }, // Shopify's
    sent_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    first_clicked_at: { type: DataTypes.DATE, allowNull: true },
    clicks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  {
    tableName: "followup_emails",
    underscored: true,
    timestamps: false,
    indexes: [{ unique: true, fields: ["account_id", "day"] }, { fields: ["store_id", "sent_at"] }],
  },
);

module.exports = FollowupEmail;

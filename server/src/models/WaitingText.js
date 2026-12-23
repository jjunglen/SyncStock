const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// An alert that hit and is waiting for the shopper's next text
// (services/textAlerts.service.js). They've had it by email and in the app
// already. id: its PendingNotification's.
const WaitingText = sequelize.define(
  "WaitingText",
  {
    id: { type: DataTypes.UUID, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    user_id: { type: DataTypes.UUID, allowNull: false },
    account_id: { type: DataTypes.UUID, allowNull: false },
    alert_id: { type: DataTypes.UUID, allowNull: false },
    inventory_id: { type: DataTypes.UUID, allowNull: false },
  },
  {
    tableName: "waiting_texts",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ fields: ["account_id"] }],
  },
);

module.exports = WaitingText;

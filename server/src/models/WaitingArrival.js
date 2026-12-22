const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// Something new in a shopper's size that's in their inbox but not sent yet:
// it goes out with the next email and notification they're due
// (services/digest.service.js). id: its PendingNotification's.
const WaitingArrival = sequelize.define(
  "WaitingArrival",
  {
    id: { type: DataTypes.UUID, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    user_id: { type: DataTypes.UUID, allowNull: false },
    inventory_id: { type: DataTypes.UUID, allowNull: false },
    inbox_id: { type: DataTypes.UUID, allowNull: true }, // its NotificationLog: once read, nothing to send
  },
  {
    tableName: "waiting_arrivals",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ fields: ["user_id"] }],
  },
);

module.exports = WaitingArrival;

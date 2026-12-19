const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// An alert email that did NOT go out because a Free store had used its
// emails for the month (services/planUsage.service.js). Shown to the
// merchant as a count; no addresses are kept here.
const HeldEmail = sequelize.define(
  "HeldEmail",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    account_id: { type: DataTypes.UUID, allowNull: false },
    // Products it would have shown
    items: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    held_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  {
    tableName: "held_emails",
    underscored: true,
    timestamps: false,
    indexes: [{ fields: ["store_id", "held_at"] }],
  },
);

module.exports = HeldEmail;

const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// One weekly reminder sent to a shopper (services/reminderEmail.service.js).
// account_id + week is unique, so nobody gets two in a week, from any
// number of stores or servers. inventory_ids: what was in it, so an item is
// only brought up once.
const ReminderEmail = sequelize.define(
  "ReminderEmail",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    account_id: { type: DataTypes.UUID, allowNull: false },
    week: { type: DataTypes.STRING(10), allowNull: false }, // the day it went out, "2026-12-24"
    inventory_ids: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    sent_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    first_clicked_at: { type: DataTypes.DATE, allowNull: true },
    clicks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  {
    tableName: "reminder_emails",
    underscored: true,
    timestamps: false,
    indexes: [{ unique: true, fields: ["account_id", "week"] }, { fields: ["store_id", "sent_at"] }],
  },
);

module.exports = ReminderEmail;

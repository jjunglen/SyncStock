const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// What a merchant did while setting up their store, for the platform
// admin's "Still setting up" list (services/setupLog.service.js). Never what
// they typed: only the step, whether it worked and the message they saw.
// The same thing again within half an hour counts up on one row.
const SetupEvent = sequelize.define(
  "SetupEvent",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    event: { type: DataTypes.STRING(30), allowNull: false },
    ok: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    detail: { type: DataTypes.STRING(200), allowNull: true },
    times: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  },
  {
    tableName: "setup_events",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [{ fields: ["store_id", "updated_at"] }],
  },
);

module.exports = SetupEvent;

const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// How often one shopper hears from one store, and when they last did
// (rules: utils/notifyPace.js). No row yet means the defaults.
const NotifyPace = sequelize.define(
  "NotifyPace",
  {
    user_id: { type: DataTypes.UUID, primaryKey: true },
    pace: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "hourly" },
    timezone: { type: DataTypes.STRING(64), allowNull: true },
    alert_at: { type: DataTypes.DATE, allowNull: true }, // last alert that made a sound
    alert_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }, // hits since
    new_at: { type: DataTypes.DATE, allowNull: true }, // last "new in your size"
    new_day: { type: DataTypes.STRING(10), allowNull: true }, // the day the counts are for
    new_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    buzz_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { tableName: "notify_pace", underscored: true, timestamps: false },
);

module.exports = NotifyPace;

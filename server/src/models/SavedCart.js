const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// A signed-in shopper's SyncStock cart at one store, kept so we can remind
// them about it (services/followup.service.js) and open it on another
// device. Only at stores with those emails on. The browser's own copy is
// the real cart (client/src/lib/cart.js). Gone once it's empty, checked
// out, or 30 days old.
const SavedCart = sequelize.define(
  "SavedCart",
  {
    user_id: { type: DataTypes.UUID, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    inventory_ids: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    changed_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  { tableName: "saved_carts", underscored: true, timestamps: false, indexes: [{ fields: ["store_id", "changed_at"] }] },
);

module.exports = SavedCart;

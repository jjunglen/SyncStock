const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// A bulk buyer's blind offer on a bulk listing: one per buyer per listing,
// changeable while the listing is open. No buyer ever sees another's.
//   status: pending | accepted
const BulkOffer = sequelize.define(
  "BulkOffer",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    listing_id: { type: DataTypes.UUID, allowNull: false },
    store_id: { type: DataTypes.UUID, allowNull: false },
    // The buyer's membership at this store (users.id)
    user_id: { type: DataTypes.UUID, allowNull: false },
    amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "pending" },
  },
  {
    tableName: "bulk_offers",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [{ unique: true, fields: ["listing_id", "user_id"] }, { fields: ["user_id"] }],
  },
);

module.exports = BulkOffer;

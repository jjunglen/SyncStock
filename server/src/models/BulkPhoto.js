const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// One of a bulk listing's two photos (slot 1 = main, 2 = second), in the
// private photo bucket (sellPhotos.service.js) under bulk/. Served only to
// the store's admins and its bulk buyers (bulkOffer.controller.js).
const BulkPhoto = sequelize.define(
  "BulkPhoto",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    listing_id: { type: DataTypes.UUID, allowNull: false },
    store_id: { type: DataTypes.UUID, allowNull: false },
    slot: { type: DataTypes.SMALLINT, allowNull: false },
    storage_path: { type: DataTypes.TEXT, allowNull: false },
    mime: { type: DataTypes.STRING(20), allowNull: false },
    bytes: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    tableName: "bulk_photos",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ unique: true, fields: ["listing_id", "slot"] }],
  },
);

module.exports = BulkPhoto;

const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// Bulk offers: a pair (or lot) the store posts by hand for its invited bulk
// buyers to make blind offers on (bulkOffer.controller.js). Statuses:
//   draft   — being posted (photos uploading); buyers can't see it yet
//   open    — buyers can see it and offer; no closing time
//   sold    — the store accepted one offer (accepted_offer_id); only that
//             buyer still sees it, with the accepted amount
//   removed — taken down by the store; buyers no longer see it
const BulkListing = sequelize.define(
  "BulkListing",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    // The shoe as picked on StockX (bulkMarket.service.js): its name is the
    // title, plus its SKU, product and page (stockx.com/<url_key>)
    title: { type: DataTypes.STRING(200), allowNull: false },
    style_code: { type: DataTypes.STRING(40), allowNull: true },
    stockx_product_id: { type: DataTypes.STRING(64), allowNull: true },
    stockx_url_key: { type: DataTypes.STRING(200), allowNull: true },
    // Its lowest StockX ask in the post's size, and when that was checked
    market_price: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    market_checked_at: { type: DataTypes.DATE, allowNull: true },
    // "10", "10.5", "Mixed"; optional
    size: { type: DataTypes.STRING(40), allowNull: true },
    // new | used
    condition: { type: DataTypes.STRING(8), allowNull: false, defaultValue: "new" },
    // original | damaged | none
    box: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "original" },
    status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "draft" },
    accepted_offer_id: { type: DataTypes.UUID, allowNull: true },
    posted_at: { type: DataTypes.DATE, allowNull: true },
    sold_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    tableName: "bulk_listings",
    underscored: true,
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [{ fields: ["store_id", "status"] }],
  },
);

module.exports = BulkListing;

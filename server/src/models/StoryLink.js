const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// The short link on an Instagram story (api.syncstock.io/s/<code>), one
// per product per store (services/storyLink.service.js). A tap records a
// click (alert_clicks, channel "story") and opens the product's page with
// SyncStock's click tag, so a purchase can be credited to the story
// (attribution.service.js). Short on purpose: Instagram's link sticker.
const StoryLink = sequelize.define(
  "StoryLink",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    code: { type: DataTypes.STRING(12), allowNull: false, unique: true },
    store_id: { type: DataTypes.UUID, allowNull: false },
    shopify_product_id: { type: DataTypes.STRING, allowNull: false },
    product_name: { type: DataTypes.STRING, allowNull: true },
    // The product's page on the store's website
    url: { type: DataTypes.TEXT, allowNull: false },
    created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  },
  {
    tableName: "story_links",
    underscored: true,
    timestamps: false,
    indexes: [{ unique: true, fields: ["store_id", "shopify_product_id"] }],
  },
);

module.exports = StoryLink;

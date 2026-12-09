const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../models/index.js");

// One-time migration: inventory's free-text columns become TEXT (no
// length limit) instead of VARCHAR(255). Stores outside sneakers have long
// product titles, handles and variant names: one Home Neat Home product
// over 255 characters ("value too long for type character varying(255)")
// failed the whole store's nightly catalog sync and that product's
// webhooks. VARCHAR to TEXT doesn't rewrite the table or its indexes, and
// no data changes. Safe to re-run.
//
// Usage: node src/scripts/migrateInventoryLongText.js
const COLUMNS = ["product_name", "sku", "brand", "size", "condition", "box_status", "shopify_url", "image_url"];

const run = async () => {
  await sequelize.query(
    `ALTER TABLE public.inventory ${COLUMNS.map((c) => `ALTER COLUMN ${c} TYPE TEXT`).join(", ")}`,
  );
  console.log(`Done — inventory.${COLUMNS.join(", ")} are TEXT.`);
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

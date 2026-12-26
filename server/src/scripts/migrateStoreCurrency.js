const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration: adds stores.currency, the currency of the store's
// Shopify prices. Every store starts as US dollars; the next catalog sync
// reads the real one. Additive only. Run it BEFORE deploying the code that
// reads it. Safe to run more than once.
//
// Usage: node src/scripts/migrateStoreCurrency.js
const run = async () => {
  await sequelize.query(`ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'USD'`);
  console.log("stores.currency added");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// Bulk offers:
//   stores.bulk_offers_enabled — the store can post pairs for bulk buyers
//   users.bulk_buyer           — a shopper the store invited to offer
// plus bulk_listings.size / condition / box and the StockX match
// (style_code, stockx_product_id, stockx_url_key, market_price,
// market_checked_at) (only if that table exists
// already; new installs get them from sync),
// and switches bulk offers on for the Laboratory (by its Shopify address,
// or BULK_OFFERS_SHOP). The bulk_listings / bulk_photos / bulk_offers
// tables are new and are created by the server's model sync.
// Additive only; safe for older deployed code and safe to re-run.
//
// Run BEFORE deploying the code that reads these columns.
//
// Usage: node src/scripts/migrateBulkOffers.js
const LAB_SHOP = (process.env.BULK_OFFERS_SHOP || "the-laboratory-dtx-9766.myshopify.com").trim().toLowerCase();

const run = async () => {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(
      `ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS bulk_offers_enabled BOOLEAN NOT NULL DEFAULT false`,
      { transaction },
    );
    await sequelize.query(`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bulk_buyer BOOLEAN NOT NULL DEFAULT false`, {
      transaction,
    });
    // The table is made by the server's model sync, so it may not exist yet
    for (const sql of [
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS size VARCHAR(40)`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS condition VARCHAR(8) NOT NULL DEFAULT 'new'`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS box VARCHAR(10) NOT NULL DEFAULT 'original'`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS style_code VARCHAR(40)`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS stockx_product_id VARCHAR(64)`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS stockx_url_key VARCHAR(200)`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS market_price DECIMAL(10,2)`,
      `ALTER TABLE IF EXISTS public.bulk_listings ADD COLUMN IF NOT EXISTS market_checked_at TIMESTAMPTZ`,
    ]) {
      await sequelize.query(sql, { transaction });
    }
    const [, meta] = await sequelize.query(
      `UPDATE public.stores SET bulk_offers_enabled = true WHERE lower(shopify_domain) = :shop`,
      { replacements: { shop: LAB_SHOP }, transaction },
    );
    console.log(`Bulk offers switched on for ${meta?.rowCount ?? 0} store(s) (${LAB_SHOP})`);
  });
  console.log("Done — bulk offer columns are in place.");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

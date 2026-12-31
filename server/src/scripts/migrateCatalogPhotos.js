const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");
const { createBucket } = require("../services/catalogPhotos.service.js");

// One-time: where our own copies of shoe photos are kept
// (services/catalogPhotos.service.js).
//   catalog_photos — one row per SKU: the shoe's name, brand and photo. No prices, stock or sales.
//   catalog-photos — a public Supabase Storage bucket for the files
// Row level security on, like the other tables. Additive only; safe to run
// more than once. Run it BEFORE setting CATALOG_PHOTO_STORES.
//
// Usage: node src/scripts/migrateCatalogPhotos.js
const run = async () => {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.catalog_photos (
      sku_key VARCHAR(255) PRIMARY KEY,
      store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sku VARCHAR(255) NOT NULL,
      brand VARCHAR(255),
      storage_path TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await sequelize.query(`CREATE INDEX IF NOT EXISTS catalog_photos_store ON public.catalog_photos (store_id)`);
  await sequelize.query(`ALTER TABLE public.catalog_photos ENABLE ROW LEVEL SECURITY`);
  await createBucket();
  console.log("catalog_photos and its photo storage are ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

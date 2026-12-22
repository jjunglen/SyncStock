const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for the platform admin's "Still setting up" list:
//   setup_events — what each merchant did during setup. Row level security
//                  on, like the other tables (the server connects as the
//                  owner, so it's unaffected). Goes with the store.
// Additive only. Run it BEFORE deploying the code that writes it. Safe to
// run more than once.
//
// Usage: node src/scripts/migrateSetupEvents.js
const run = async () => {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.setup_events (
      id UUID PRIMARY KEY,
      store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
      event VARCHAR(30) NOT NULL,
      ok BOOLEAN NOT NULL DEFAULT true,
      detail VARCHAR(200),
      times INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    )`);
  await sequelize.query(`CREATE INDEX IF NOT EXISTS setup_events_store_id_updated_at ON public.setup_events (store_id, updated_at)`);
  await sequelize.query(`ALTER TABLE public.setup_events ENABLE ROW LEVEL SECURITY`);
  console.log("setup_events ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

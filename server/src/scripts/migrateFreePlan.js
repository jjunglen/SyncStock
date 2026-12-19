const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for the Free plan:
//   stores.plan — two more allowed values, "free" and "starter"
//   held_emails — alert emails a Free store didn't send because it had
//                 used its emails for the month (planUsage.service.js)
// Additive only: no existing row changes. Run it BEFORE deploying the
// code that uses them. Safe to run more than once.
//
// Usage: node src/scripts/migrateFreePlan.js
const run = async () => {
  const [[column]] = await sequelize.query(
    `SELECT udt_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'plan'`,
  );
  const type = column?.udt_name;
  if (!/^[a-z_]+$/.test(type || "")) throw new Error(`Unexpected type for stores.plan: ${type}`);
  // A plain text column takes any value already
  if (type.startsWith("enum_")) {
    await sequelize.query(`ALTER TYPE public."${type}" ADD VALUE IF NOT EXISTS 'free'`);
    await sequelize.query(`ALTER TYPE public."${type}" ADD VALUE IF NOT EXISTS 'starter'`);
  }

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.held_emails (
      id UUID PRIMARY KEY,
      store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
      account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
      items INTEGER NOT NULL DEFAULT 1,
      held_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await sequelize.query(`CREATE INDEX IF NOT EXISTS held_emails_store_id_held_at ON public.held_emails (store_id, held_at)`);
  // Only the API reads it: row-level security with no policies keeps
  // Supabase's public data API out
  await sequelize.query(`ALTER TABLE public.held_emails ENABLE ROW LEVEL SECURITY`);

  console.log(`stores.plan (${type}) allows free and starter; held_emails ready`);
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

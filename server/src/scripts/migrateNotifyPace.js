const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for how often shoppers are notified:
//   notify_pace      — each shopper's "How often" setting at a store, their
//                      time zone, and when they last heard
//   waiting_arrivals — new in their size, not sent yet
// Both with row level security on, like the other tables, and both go with
// the shopper. Additive only. Run it BEFORE deploying the code that uses
// it. Safe to run more than once.
//
// Usage: node src/scripts/migrateNotifyPace.js
const run = async () => {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.notify_pace (
      user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
      pace VARCHAR(10) NOT NULL DEFAULT 'hourly',
      timezone VARCHAR(64),
      alert_at TIMESTAMPTZ,
      alert_count INTEGER NOT NULL DEFAULT 0,
      new_at TIMESTAMPTZ,
      new_day VARCHAR(10),
      new_count INTEGER NOT NULL DEFAULT 0,
      buzz_count INTEGER NOT NULL DEFAULT 0
    )`);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.waiting_arrivals (
      id UUID PRIMARY KEY,
      store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      inventory_id UUID NOT NULL,
      inbox_id UUID,
      created_at TIMESTAMPTZ NOT NULL
    )`);
  await sequelize.query(`CREATE INDEX IF NOT EXISTS waiting_arrivals_user_id ON public.waiting_arrivals (user_id)`);
  for (const t of ["notify_pace", "waiting_arrivals"]) await sequelize.query(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
  console.log("notify_pace and waiting_arrivals ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

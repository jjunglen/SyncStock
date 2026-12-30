const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for the "still in your cart" and "still interested?"
// emails (services/followup.service.js):
//   stores.followup_since — when the store turned them on (null: off)
//   saved_carts, followup_emails — new tables, row level security on like
//   the others
// Run it BEFORE deploying the code that uses it. Safe to run more than once.
//
// Usage: node src/scripts/migrateFollowups.js
const run = async () => {
  await sequelize.transaction(async (transaction) => {
    const q = (sql) => sequelize.query(sql, { transaction });
    await q(`ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS followup_since TIMESTAMPTZ`);
    await q(`
      CREATE TABLE IF NOT EXISTS public.saved_carts (
        user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
        store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
        inventory_ids JSONB NOT NULL DEFAULT '[]',
        changed_at TIMESTAMPTZ NOT NULL
      )`);
    await q(`CREATE INDEX IF NOT EXISTS saved_carts_store_id_changed_at ON public.saved_carts (store_id, changed_at)`);
    await q(`
      CREATE TABLE IF NOT EXISTS public.followup_emails (
        id UUID PRIMARY KEY,
        store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
        account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
        kind VARCHAR(10) NOT NULL,
        day VARCHAR(10) NOT NULL,
        inventory_ids JSONB NOT NULL DEFAULT '[]',
        product_ids JSONB NOT NULL DEFAULT '[]',
        sent_at TIMESTAMPTZ NOT NULL,
        first_clicked_at TIMESTAMPTZ,
        clicks INTEGER NOT NULL DEFAULT 0
      )`);
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS followup_emails_account_id_day ON public.followup_emails (account_id, day)`);
    await q(`CREATE INDEX IF NOT EXISTS followup_emails_store_id_sent_at ON public.followup_emails (store_id, sent_at)`);
    for (const t of ["saved_carts", "followup_emails"]) await q(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
  });
  console.log("Cart and interest emails are ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

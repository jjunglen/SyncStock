const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for the December 2026 plans, text limits and the
// weekly reminder email:
//   stores.plan      — one more allowed value, "scale". Stores still on
//                      "pro" (what Starter was called) become "starter",
//                      since Pro is now the $49 plan
//   stores.*         — subscriptions waiting for approval, the app add-on,
//                      extra texts, and the reminder switch (off)
//   users.notify_reminders — each shopper's own switch for the reminder
//   text_sends, waiting_texts, reminder_emails — new tables, row level
//                      security on like the others
// Run it BEFORE deploying the code that uses it. Safe to run more than
// once: only the first run renames "pro".
//
// Usage: node src/scripts/migratePlansTextsReminders.js
const run = async () => {
  const [[column]] = await sequelize.query(
    `SELECT udt_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'plan'`,
  );
  const type = column?.udt_name;
  if (!/^[a-z_]+$/.test(type || "")) throw new Error(`Unexpected type for stores.plan: ${type}`);
  if (type.startsWith("enum_")) await sequelize.query(`ALTER TYPE public."${type}" ADD VALUE IF NOT EXISTS 'scale'`);

  // Has this run before?
  const [[before]] = await sequelize.query(
    `SELECT 1 AS yes FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'app_addon'`,
  );

  await sequelize.transaction(async (transaction) => {
    const q = (sql) => sequelize.query(sql, { transaction });
    for (const col of [
      "pending_subscriptions JSONB NOT NULL DEFAULT '[]'",
      "app_addon BOOLEAN NOT NULL DEFAULT false",
      "extra_text_cap INTEGER NOT NULL DEFAULT 0",
      "extra_texts_left INTEGER NOT NULL DEFAULT 0",
      "extra_blocks INTEGER NOT NULL DEFAULT 0",
      "usage_line_id VARCHAR(255)",
      "reminder_emails BOOLEAN NOT NULL DEFAULT false",
    ]) await q(`ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS ${col}`);
    await q(`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS notify_reminders BOOLEAN NOT NULL DEFAULT true`);

    // First run only: until now "pro" could only mean Starter. After it,
    // "pro" is the $49 plan and is left alone.
    const [moved] = before ? [[]] : await q(`UPDATE public.stores SET plan = 'starter' WHERE plan = 'pro' RETURNING subdomain`);
    if (moved.length) console.log(`Moved from "pro" to "starter": ${moved.map((s) => s.subdomain).join(", ")}`);

    await q(`
      CREATE TABLE IF NOT EXISTS public.text_sends (
        id UUID PRIMARY KEY,
        store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
        account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
        extra BOOLEAN NOT NULL DEFAULT false,
        sent_at TIMESTAMPTZ NOT NULL
      )`);
    await q(`CREATE INDEX IF NOT EXISTS text_sends_store_id_sent_at ON public.text_sends (store_id, sent_at)`);
    await q(`CREATE INDEX IF NOT EXISTS text_sends_account_id_sent_at ON public.text_sends (account_id, sent_at)`);
    await q(`
      CREATE TABLE IF NOT EXISTS public.waiting_texts (
        id UUID PRIMARY KEY,
        store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        account_id UUID NOT NULL,
        alert_id UUID NOT NULL,
        inventory_id UUID NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      )`);
    await q(`CREATE INDEX IF NOT EXISTS waiting_texts_account_id ON public.waiting_texts (account_id)`);
    await q(`
      CREATE TABLE IF NOT EXISTS public.reminder_emails (
        id UUID PRIMARY KEY,
        store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
        account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
        week VARCHAR(10) NOT NULL,
        inventory_ids JSONB NOT NULL DEFAULT '[]',
        sent_at TIMESTAMPTZ NOT NULL,
        first_clicked_at TIMESTAMPTZ,
        clicks INTEGER NOT NULL DEFAULT 0
      )`);
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS reminder_emails_account_id_week ON public.reminder_emails (account_id, week)`);
    await q(`CREATE INDEX IF NOT EXISTS reminder_emails_store_id_sent_at ON public.reminder_emails (store_id, sent_at)`);
    for (const t of ["text_sends", "waiting_texts", "reminder_emails"]) await q(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
  });
  console.log("Plans, text limits and the weekly reminder are ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

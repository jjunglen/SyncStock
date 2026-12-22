const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// One-time migration for Sign in with Apple in the phone app:
//   apple_logins — Apple's token per account, encrypted, used only to end
//                  the sign-in when the account is deleted. Row level
//                  security on, like the other tables. Goes with the account.
// Additive only. Run it BEFORE deploying the code that uses it. Safe to run
// more than once.
//
// Usage: node src/scripts/migrateAppleLogins.js
const run = async () => {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS public.apple_logins (
      account_id UUID PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
      refresh_token TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    )`);
  await sequelize.query(`ALTER TABLE public.apple_logins ENABLE ROW LEVEL SECURITY`);
  console.log("apple_logins ready");
  process.exit(0);
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

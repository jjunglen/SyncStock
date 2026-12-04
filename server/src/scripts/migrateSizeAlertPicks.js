const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// "New arrivals in my size" → Only what I pick:
//   users.size_alert_picks — the shoe lines a shopper picked ("Kobe",
//   "Jordan 4"), or null for everything in their sizes
// Additive only; safe for older deployed code and safe to re-run.
//
// Run BEFORE deploying the code that reads this column.
//
// Usage: node src/scripts/migrateSizeAlertPicks.js
const run = async () => {
  await sequelize.query(`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS size_alert_picks JSONB`);
  console.log("users.size_alert_picks is ready");
};

run()
  .then(() => sequelize.close())
  .catch(async (error) => {
    console.error("Migration failed:", error.message);
    await sequelize.close();
    process.exit(1);
  });

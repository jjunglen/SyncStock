const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");

// Instagram story layouts (utils/storyDetails.js STORY_LAYOUTS):
//   stores.story_layout — the layout a store picked ("classic" to start)
// Additive only; safe for older deployed code and safe to re-run.
//
// Run BEFORE deploying the code that reads this column.
//
// Usage: node src/scripts/migrateStoryLayout.js
const run = async () => {
  await sequelize.query(`ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS story_layout VARCHAR(20) NOT NULL DEFAULT 'classic'`);
  console.log("stores.story_layout is ready");
};

run()
  .then(() => sequelize.close())
  .catch(async (error) => {
    console.error("Migration failed:", error.message);
    await sequelize.close();
    process.exit(1);
  });

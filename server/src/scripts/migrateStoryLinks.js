const path = require("path");
// Load server/.env regardless of the directory this is run from
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { sequelize } = require("../config/database.js");
const { StoryLink } = require("../models/index.js");

// Instagram story links (services/storyLink.service.js): story_links, the
// short link on each story (api.syncstock.io/s/<code>). A new table only
// (created if missing, with its indexes). Story clicks themselves go in
// alert_clicks (channel "story"), which needs no change.
// Safe for older deployed code and safe to re-run.
//
// Run BEFORE deploying the code that uses it.
//
// Usage: node src/scripts/migrateStoryLinks.js
const run = async () => {
  await StoryLink.sync();
  console.log("story_links is ready");
};

run()
  .then(() => sequelize.close())
  .catch(async (error) => {
    console.error("Migration failed:", error.message);
    await sequelize.close();
    process.exit(1);
  });

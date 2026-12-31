const cron = require("node-cron");
const { Store } = require("../models/index.js");
const { flushPendingNotifications } = require("../services/digest.service.js");
const { refreshReleases } = require("../services/releases.service.js");
const { sendDropReminders } = require("../services/dropReminder.service.js");
const { runPriceCheck, isPriceCheckEnabled } = require("../services/priceCheck.service.js");
const { sendWeeklyReports } = require("../services/weeklyReport.service.js");
const { sendReminders } = require("../services/reminderEmail.service.js");
const { sendFollowups } = require("../services/followup.service.js");
const { sendDailyStories, sendBatchStories } = require("../services/stories.service.js");
const { expireStale } = require("../services/sellRequest.service.js");
const { runNightly } = require("./nightly.js");

// Everything SyncStock does on a clock, in one list. Started by server.js.
const CENTRAL = { timezone: "America/Chicago" };

// Runs a job at its times; a failure is logged and it runs again next time
const every = (when, label, job, options) =>
  cron.schedule(when, () => job().catch((err) => console.error(`${label} error:`, err.message)), options);

const checkPrices = async () => {
  for (const store of await Store.findAll({ where: { status: "active" } })) {
    if (isPriceCheckEnabled(store)) await runPriceCheck(store);
  }
};

const expireSellRequests = async () => {
  const n = await expireStale();
  if (n) console.log(`Sell requests expired: ${n}`);
};

// Production only by default: local dev shares the live database and would
// send real emails too (set RUN_DIGEST=true locally to test sending on
// purpose).
const startJobs = () => {
  if (process.env.NODE_ENV !== "production" && process.env.RUN_DIGEST !== "true") {
    console.log("Digest sender off (not production). Set RUN_DIGEST=true to enable.");
    return;
  }

  // Alerts → Upcoming: the first list, ready before anyone opens it
  setTimeout(() => refreshReleases(), 20 * 1000);

  // Every 15 seconds: sends each shopper's digest once their batch has
  // settled (see QUIET_MS in digest.service.js), so alerts go out 90–105
  // seconds after a drop's last change
  every("*/15 * * * * *", "Digest flush", flushPendingNotifications);
  // Every minute: "Dropping soon" reminders, about an hour before a Coming
  // soon item's drop time
  every("0 * * * * *", "Drop reminder", sendDropReminders);
  // Nightly 4am Central: catalogs, webhooks and sales checked against
  // Shopify, and old records cleared (nightly.js)
  every("0 4 * * *", "Nightly", runNightly, CENTRAL);
  // Every 6 hours: StockX price check for stores that have it (flagship)
  every("0 */6 * * *", "Price check cron", checkPrices);
  // Mondays 9am Central: "most wanted sizes" email to each store's admins
  every("0 9 * * 1", "Weekly report", sendWeeklyReports, CENTRAL);
  // Thursdays 11am Central: the weekly reminder to shoppers, for stores
  // that turned it on
  every("0 11 * * 4", "Weekly reminder", sendReminders, CENTRAL);
  // Every 15 minutes: "still in your cart" and "still interested?" emails,
  // for stores that turned them on
  every("*/15 * * * *", "Cart and interest email", sendFollowups);
  // New-arrival Instagram stories: 9am Central for every store that turned
  // them on, and every 5 minutes for stores that want them 15 minutes after
  // each batch of new items
  every("0 9 * * *", "Instagram stories", sendDailyStories, CENTRAL);
  // Sell your items: requests with no answer for 30 days expire and their
  // photos are deleted (4am Central)
  every("0 4 * * *", "Sell expiry", expireSellRequests, CENTRAL);
  every("*/5 * * * *", "Instagram stories (batch)", sendBatchStories);
};

module.exports = { startJobs };

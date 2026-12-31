const { Op } = require("sequelize");
const { sequelize } = require("../config/database.js");
const { Store, ProductView, SearchLog, SiteVisit } = require("../models/index.js");
const { syncAllCatalogs } = require("../services/catalogSync.service.js");
const { registerShopifyWebhooks } = require("../services/shopifyWebhooks.service.js");
const { reconcileRecentOrders } = require("../services/attribution.service.js");
const { keepStorePhotos } = require("../services/catalogPhotos.service.js");
const { checkThemeSetup } = require("../services/themeSetup.service.js");
const { removePastDrops } = require("../controllers/comingSoon.controller.js");

// The 4am job (jobs/index.js): checks every live store against Shopify,
// then clears out old records. Each part has its own catch, so one failing
// never stops the rest.
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);

// Sales safety net (attribution.service.js): make sure the store has every
// webhook (stores connected before a new topic get it here), then re-check
// the click window's orders for missed sales, return visits and refunds
const checkStore = async (store) => {
  // Is SyncStock's button still on the live theme (a theme change whose
  // webhook went missing, or switched off by hand)
  await checkThemeSetup(store).catch((err) =>
    console.error(`Nightly theme check failed for ${store.subdomain}:`, err.message),
  );
  try {
    await registerShopifyWebhooks(store);
    const r = await reconcileRecentOrders(store);
    console.log(
      `Nightly sales check ${store.subdomain}: ${r.orders} orders, ${r.sales} sales added, ${r.refundsUpdated} refunds/cancellations updated`,
    );
  } catch (err) {
    console.error(`Nightly sales check failed for ${store.subdomain}:`, err.message);
  }
};

// Shoes in stock whose photo isn't saved yet (catalogPhotos.service.js)
const keepPhotos = async (store) => {
  try {
    const { saved, failed } = await keepStorePhotos(store);
    if (saved || failed) console.log(`Catalog photos ${store.subdomain}: ${saved} saved, ${failed} failed`);
  } catch (err) {
    console.error(`Catalog photos failed for ${store.subdomain}:`, err.message);
  }
};

// Reloads each live store's Shopify catalog, as a safety net for product
// webhooks Shopify failed to deliver
const checkStores = async () => {
  try {
    const stores = await Store.findAll({ where: { status: "active", uninstalled_at: null } });
    await syncAllCatalogs(stores);
    for (const store of stores) await checkStore(store);
    for (const store of stores) await keepPhotos(store);
  } catch (err) {
    console.error("Nightly catalog sync error:", err.message);
  }
};

// "N people viewed this" only looks back 24 hours; keep a week
const clearProductViews = async () => {
  try {
    const removed = await ProductView.destroy({ where: { viewed_at: { [Op.lt]: daysAgo(7) } } });
    if (removed) console.log(`Removed ${removed} product views older than 7 days`);
  } catch (err) {
    console.error("Product view cleanup error:", err.message);
  }
};

// The search monitor and device split look back at most 90 days
const clearSearches = async () => {
  try {
    const removed = await SearchLog.destroy({ where: { created_at: { [Op.lt]: daysAgo(90) } } });
    if (removed) console.log(`Removed ${removed} searches older than 90 days`);
    const visits = await SiteVisit.destroy({ where: { day: { [Op.lt]: daysAgo(90).toISOString().slice(0, 10) } } });
    if (visits) console.log(`Removed ${visits} site visits older than 90 days`);
    const [, clicks] = await sequelize.query(`DELETE FROM product_clicks WHERE day < CURRENT_DATE - 90`);
    if (clicks?.rowCount) console.log(`Removed ${clicks.rowCount} product clicks older than 90 days`);
  } catch (err) {
    console.error("Search log cleanup error:", err.message);
  }
};

// Drop times a week past (the Coming soon page only shows upcoming)
const clearPastDrops = async () => {
  try {
    const removed = await removePastDrops();
    if (removed) console.log(`Removed ${removed} past drop times`);
  } catch (err) {
    console.error("Drop time cleanup error:", err.message);
  }
};

const runNightly = async () => {
  await checkStores();
  await clearProductViews();
  await clearSearches();
  await clearPastDrops();
};

module.exports = { runNightly };

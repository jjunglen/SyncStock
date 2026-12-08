const { appThatSigned } = require("../utils/shopifyApps.js");

// Verifies an incoming webhook actually came from Shopify: signed over the
// raw body with the secret of one of SyncStock's Shopify apps
// (utils/shopifyApps.js). Sets req.shopifyApp to the app that signed it.
// Shopify's App Store review checks that a bad signature gets a 401.
const verifyShopifyHmac = (req, res, next) => {
  try {
    const signature = req.headers["x-shopify-hmac-sha256"];
    if (!signature || !Buffer.isBuffer(req.body)) {
      return res.status(401).json({ success: false, message: "Missing Shopify signature" });
    }
    const app = appThatSigned(req.body, signature);
    if (!app) {
      return res.status(401).json({ success: false, message: "Invalid Shopify signature" });
    }
    req.shopifyApp = app;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: "Webhook verification failed" });
  }
};

// Store webhooks (products, orders, uninstall, billing), after the
// signature check: reply to Shopify FIRST, then find the store.
// Shopify gives up after 5 seconds and counts it as a failed delivery.
// The signature check needs no database, but finding the store does, and
// a merchant's bulk edit sends dozens of product webhooks at once whose
// saves keep the database busy — webhooks waiting in line just to find
// their store timed out. Every handler already replies 200 first, so
// nothing is lost by replying here; a failure after replying is logged
// and the nightly catalog sync repairs the inventory.
const acknowledgeShopifyWebhook = (req, res, next) => {
  res.status(200).json({ received: true });
  // The handlers still reply out of habit; the reply has already gone
  res.status = () => res;
  res.json = () => res;
  res.send = () => res;
  res.sendStatus = () => res;
  next();
};

// Then the store it belongs to, which must use the app that sent it. A
// webhook from the app a store moved away from is ignored — e.g. the old
// app's "uninstalled" must never take a store that switched apps
// offline. No store: its data was deleted (shop/redact, 48 hours after an
// uninstall) or it never finished installing.
const resolveWebhookStore = async (req, res, next) => {
  const shopDomain = req.headers["x-shopify-shop-domain"];
  const topic = req.headers["x-shopify-topic"] || req.path.slice(1);
  if (!shopDomain) return;
  let store;
  try {
    const { Store } = require("../models/index.js");
    store = await Store.findOne({ where: { shopify_domain: shopDomain } });
  } catch (error) {
    console.error(`Webhook ${topic} for ${shopDomain}: store lookup failed:`, error.message);
    return;
  }
  if (!store) return;
  const storeApp = store.shopify_app || "custom";
  if (req.shopifyApp !== storeApp) {
    console.log(`Ignoring ${topic} from the ${req.shopifyApp} app for ${shopDomain} (store uses the ${storeApp} app)`);
    return;
  }
  req.store = store;
  next();
};

module.exports = { verifyShopifyHmac, acknowledgeShopifyWebhook, resolveWebhookStore };

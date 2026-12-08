const express = require("express");
const router = express.Router();
const {
  verifyShopifyHmac,
  acknowledgeShopifyWebhook,
  resolveWebhookStore,
} = require("../middleware/shopify.middleware.js");
const {
  handleProductCreate,
  handleProductUpdate,
  handleProductDelete,
  handleOrderCreate,
  handleOrderCancelled,
  handleRefundCreate,
  handleListingAddOrUpdate,
  handleListingRemove,
} = require("../controllers/webhook.controller.js");
const {
  handleComplianceWebhook,
  handleAppUninstalled,
} = require("../controllers/compliance.controller.js");
const { handleSubscriptionUpdate } = require("../controllers/billing.controller.js");
const { checkThemeSetup } = require("../services/themeSetup.service.js");

// Shopify's privacy webhooks can arrive after the store is gone, so they
// only need a valid signature, not a store. Registered before the
// router.use below so it never runs for them.
router.post("/compliance", verifyShopifyHmac, handleComplianceWebhook);

// Order matters: check the signature (no database; a forged webhook
// still gets its 401), reply to Shopify, THEN find the store
// (shopify.middleware.js)
router.use(verifyShopifyHmac, acknowledgeShopifyWebhook, resolveWebhookStore);

router.post("/products/create", handleProductCreate);
router.post("/products/update", handleProductUpdate);
router.post("/products/delete", handleProductDelete);
// Sales-channel stores: published to / changed on / removed from SyncStock
router.post("/product_listings/add", handleListingAddOrUpdate);
router.post("/product_listings/update", handleListingAddOrUpdate);
router.post("/product_listings/remove", handleListingRemove);
router.post("/orders/create", handleOrderCreate);
router.post("/orders/cancelled", handleOrderCancelled);
router.post("/refunds/create", handleRefundCreate);
router.post("/app/uninstalled", handleAppUninstalled);
router.post("/app_subscriptions/update", handleSubscriptionUpdate);
// Another theme went live: is SyncStock's button on it
// (themeSetup.service.js)
router.post("/themes/publish", (req) => {
  checkThemeSetup(req.store).catch((err) =>
    console.error(`Theme check after publish failed for ${req.store.shopify_domain}:`, err.message),
  );
});

module.exports = router;

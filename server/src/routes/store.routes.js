const express = require("express");
const router = express.Router();
const { trackSetup } = require("../services/setupLog.service.js");
const { authenticateAccount } = require("../middleware/auth.middleware.js");
const {
  resolveStoreFromSubdomain,
  resolveOnboardingStore,
  requireOnboardingOwner,
  resolveStoreFromAdminMembership,
} = require("../middleware/tenant.middleware.js");
const {
  initiateShopifyConnect,
  handleShopifyCallback,
  checkDomain,
  shopifyAppEntry,
  shopifyAppsStatus,
  reauthorizeShopify,
  allowThemeAccess,
  shopifyTokenExchange,
} = require("../controllers/shopifyInstall.controller.js");
const {
  updateSubdomain,
  selectPlan,
  getPlanUsage,
  upgradePlan,
  getOnboarding,
  billingCallback,
} = require("../controllers/onboarding.controller.js");
const { goToStore, scanInStore } = require("../controllers/storeLinks.controller.js");
const { getStore, getMyStore } = require("../controllers/store.controller.js");
const { getCustomers, removeCustomer } = require("../controllers/customers.controller.js");
const {
  requireShopifyStore,
  getChannel,
  connectChannel,
  disconnectChannel,
  setAutoPublish,
} = require("../controllers/channel.controller.js");
const {
  getSettings,
  getThemeSetup,
  updateSettings,
  uploadLogo,
  deleteLogo,
  serveLogo,
  previewStory,
  sendTestStories,
} = require("../controllers/storeSettings.controller.js");

const admin = [authenticateAccount, resolveStoreFromAdminMembership];

// No store resolution on these — nothing exists yet to resolve.
router.post("/check-domain", checkDomain);
router.get("/shopify/connect", initiateShopifyConnect);
router.get("/shopify/callback", handleShopifyCallback);
// The app's address in Shopify: installs and "open app" land here
// (and any page under it — Shopify forwards admin paths like /onboarding/setup)
router.get(/^\/shopify\/app(\/[a-zA-Z0-9/_-]*)?$/, shopifyAppEntry);
// Opened in the whole window to re-ask Shopify for permissions the app
// now needs (the channel page sends merchants here)
router.get("/shopify/reauthorize", reauthorizeShopify);
router.post("/shopify/token-exchange", shopifyTokenExchange);
// The sales channel page inside the Shopify admin (Shopify session only)
router.get("/channel", requireShopifyStore, getChannel);
router.post("/channel/connect", requireShopifyStore, connectChannel);
router.post("/channel/disconnect", requireShopifyStore, disconnectChannel);
router.put("/channel/auto-publish", requireShopifyStore, setAutoPublish);
// Which app keys the server has (no secrets) — for checking Railway
router.get("/shopify/status", shopifyAppsStatus);

// Merchant onboarding: Shopify → account → subdomain → plan. Progress is
// saved on the store (onboarding_step). Where they are can be read with
// the setup link or their login; the steps after the account need the
// logged-in owner, so they can leave and pick up where they left off.
router.get("/onboarding", resolveOnboardingStore, getOnboarding);
router.put("/subdomain", trackSetup("subdomain"), requireOnboardingOwner, updateSubdomain);
router.put("/plan", trackSetup("plan"), requireOnboardingOwner, selectPlan);
// Shopify sends merchants back here after approving billing
router.get("/billing/callback", billingCallback);
// The "Restock alerts" blocks on merchants' own Shopify sites link here
router.get("/go", goToStore);
// The in-store QR sign links here
router.get("/qr/:subdomain", scanInStore);

router.get("/", resolveStoreFromSubdomain, getStore);

// Store settings (merchant): categories shown, branding, weekly email.
// The logo is sent as the raw image file (the app-wide JSON parser
// ignores image bodies), capped a little above the 300 KB limit so the
// controller can explain the limit itself.
router.get("/mine", ...admin, getMyStore);
// The Free plan: emails used this month, and moving to Starter
router.get("/usage", ...admin, getPlanUsage);
router.post("/upgrade", ...admin, upgradePlan);
// Every plan, what this store has and has used, and changing it
router.get("/plans", ...admin, require("../controllers/plans.controller.js").getPlans);
router.post("/plan-change", ...admin, require("../controllers/plans.controller.js").changePlan);
router.get("/settings", ...admin, getSettings);
// Is SyncStock's button on the live theme; and the one-time approval of
// read-only theme access (opened in the whole window)
router.get("/theme-setup", ...admin, getThemeSetup);
router.get("/shopify/allow-themes", ...admin, allowThemeAccess);
// Size settings (merchant): the "other" category's name and size chart
router.get("/size-settings", ...admin, require("../controllers/sizeSettings.controller.js").getSizeSettings);
router.put("/size-settings", ...admin, require("../controllers/sizeSettings.controller.js").updateSizeSettings);
router.put("/settings", ...admin, updateSettings);
// A question from the merchant dashboard's Help page, emailed to the team
router.post(
  "/support",
  require("../middleware/rateLimit.middleware.js").supportLimiter,
  ...admin,
  require("../controllers/support.controller.js").submitSupportRequest
);
// Coming soon drop times (merchant)
router.get("/coming-soon", ...admin, require("../controllers/comingSoon.controller.js").getComingSoonDrops);
router.put("/coming-soon", ...admin, require("../controllers/comingSoon.controller.js").setDropTimes);
router.put("/coming-soon/:productId", ...admin, require("../controllers/comingSoon.controller.js").setDropTime);
router.put("/logo", ...admin, express.raw({ type: "image/*", limit: "400kb" }), uploadLogo);
router.delete("/logo", ...admin, deleteLogo);
router.get("/logo/:id", serveLogo);
// The shopper site as a Home Screen app, in the store's name and logo
const { storeManifest, storeAppIcon } = require("../controllers/appManifest.controller.js");
router.get("/manifest", storeManifest);
router.get("/app-icon/:id/:size.png", storeAppIcon);
// New-arrival Instagram stories (stories.service.js)
router.get("/stories/preview", ...admin, previewStory);
router.post("/stories/test", ...admin, sendTestStories);
// The merchant's Stories page: pick items, make a batch
const storyBatch = require("../controllers/storyBatch.controller.js");
router.get("/stories/inventory", ...admin, storyBatch.getInventory);
router.get("/stories/arrivals", ...admin, storyBatch.getArrivals);
router.get("/stories/picture/:productId", ...admin, storyBatch.getPicture);
router.post("/stories/batch", ...admin, storyBatch.makeBatch);

router.get("/customers", authenticateAccount, resolveStoreFromAdminMembership, getCustomers);
router.delete("/customers/:id", authenticateAccount, resolveStoreFromAdminMembership, removeCustomer);

module.exports = router;
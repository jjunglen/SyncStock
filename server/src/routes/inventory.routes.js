const express = require("express");
const router = express.Router();
const {
  resolveStoreFromSubdomain,
  attachAccountIfPresent,
} = require("../middleware/tenant.middleware.js");
const { authenticateAccount } = require("../middleware/auth.middleware.js");
const { publicLimiter, suggestLimiter } = require("../middleware/rateLimit.middleware.js");
const {
  getInventory,
  getInventoryItem,
  searchInventory,
  getInventoryInMySizes,
  getCategories,
  getBrands,
  getProductSizes,
  recordProductView,
  getTrackableProducts,
  getPublicProduct,
  suggestSearch,
  getComingSoon,
} = require("../controllers/inventory.controller.js");
const { attachCategoryFold } = require("../services/categoryFold.service.js");
const { recordProductClick } = require("../services/productClick.service.js");

router.get("/", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, getInventory);
// Browsing is public (the store's /browse and /p/ pages, open to search
// engines too); alerts, sizes and anything personal need an account
router.get("/search", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, searchInventory);
// Everything in stock in one slim list (the new look of the shopper site)
router.get(
  "/catalog",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  require("../controllers/catalog.controller.js").getCatalog,
);
// What it doesn't have right now: popular, sold out
router.get(
  "/wanted",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  require("../controllers/catalog.controller.js").getWanted,
);
// "Search any shoe" on Alerts: everything the store has had, typos and all
router.get(
  "/look",
  suggestLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  require("../controllers/catalog.controller.js").lookForShoe,
);
// Release dates ahead, from StockX
router.get(
  "/releases",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  require("../controllers/catalog.controller.js").getReleases,
);
// Suggestions under the search box while typing
router.get("/suggest", suggestLimiter, resolveStoreFromSubdomain, attachCategoryFold, suggestSearch);
// The store's Coming soon page (when the merchant turned it on)
router.get("/coming-soon", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, getComingSoon);
// A product's public page (/p/<id>-<name>)
router.get("/product/:productId", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, getPublicProduct);
// "Track a new item": the store's own products, sold-out ones included
router.get(
  "/trackable",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  authenticateAccount,
  getTrackableProducts,
);
router.get(
  "/my-sizes",
  resolveStoreFromSubdomain, attachCategoryFold,
  authenticateAccount,
  getInventoryInMySizes,
);
router.get(
  "/categories",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  getCategories,
);
// The same, signed in: adds each category's count in the shopper's sizes
router.get(
  "/categories/mine",
  resolveStoreFromSubdomain, attachCategoryFold,
  authenticateAccount,
  getCategories,
);
// Public; scope=my-sizes (the In stock tab) needs an account
router.get(
  "/brands",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  attachAccountIfPresent,
  getBrands,
);
router.get("/:id/sizes", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, getProductSizes);
// A shopper opened a product, for the platform admin's "Most clicked"
router.post("/clicks", publicLimiter, resolveStoreFromSubdomain, attachCategoryFold, attachAccountIfPresent, recordProductClick);
// "3 people viewed this" (product pop-out)
router.post(
  "/:id/view",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  authenticateAccount,
  recordProductView,
);
router.get(
  "/:id",
  publicLimiter,
  resolveStoreFromSubdomain, attachCategoryFold,
  authenticateAccount,
  getInventoryItem,
);

module.exports = router;

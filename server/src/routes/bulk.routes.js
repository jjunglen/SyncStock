const express = require("express");
const router = express.Router();
const { authenticateAccount } = require("../middleware/auth.middleware.js");
const { resolveStoreFromSubdomain, resolveStoreFromAdminMembership } = require("../middleware/tenant.middleware.js");
const bulk = require("../controllers/bulkOffer.controller.js");

// Bulk offers (the Laboratory's bulk buyers).
//   Buyer side — the store from the site's subdomain + a signed-in shopper
//                who is one of its bulk buyers (checked in the controller)
//   Store side (/store/*) — the store's admins, stores with it switched on
//   Photos — the store's admins, or its bulk buyers (checked per photo)
const atStore = [resolveStoreFromSubdomain, authenticateAccount];
const admin = [authenticateAccount, resolveStoreFromAdminMembership, bulk.requireBulkStore];
// Photos arrive already shrunk in the browser (about 1600px JPEG)
const photoBody = express.raw({ type: ["image/jpeg", "image/png", "image/webp", "application/octet-stream"], limit: "3mb" });

router.get("/store/listings", ...admin, bulk.listForStore);
router.post("/store/listings", ...admin, bulk.createListing);
router.put("/store/listings/:id", ...admin, bulk.updateListing);
router.post("/store/listings/:id/photos/:slot", ...admin, photoBody, bulk.uploadPhoto);
router.delete("/store/listings/:id/photos/:slot", ...admin, bulk.deletePhoto);
router.post("/store/listings/:id/post", ...admin, bulk.postListing);
router.post("/store/listings/:id/accept", ...admin, bulk.acceptOffer);
router.post("/store/listings/:id/remove", ...admin, bulk.removeListing);
router.get("/store/buyers", ...admin, bulk.listBuyers);
router.post("/store/buyers", ...admin, bulk.addBuyer);
router.delete("/store/buyers/:id", ...admin, bulk.removeBuyer);

router.get("/photos/:id", authenticateAccount, bulk.viewPhoto);

router.get("/me", ...atStore, bulk.me);
router.get("/listings", ...atStore, bulk.listForBuyer);
router.put("/listings/:id/offer", ...atStore, bulk.placeOffer);
router.delete("/listings/:id/offer", ...atStore, bulk.withdrawOffer);

module.exports = router;

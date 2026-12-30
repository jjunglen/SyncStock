const express = require("express");
const router = express.Router();
const { resolveStoreFromSubdomain } = require("../middleware/tenant.middleware.js");
const { authenticateAccount } = require("../middleware/auth.middleware.js");
const { saveCart, getCart } = require("../controllers/cart.controller.js");

router.use(resolveStoreFromSubdomain, authenticateAccount);
router.get("/", getCart);
router.put("/", saveCart);

module.exports = router;

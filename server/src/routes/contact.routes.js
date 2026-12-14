const express = require("express");
const router = express.Router();
const { supportLimiter } = require("../middleware/rateLimit.middleware.js");
const { submitContact } = require("../controllers/support.controller.js");

// syncstock.io/support: questions and walkthrough requests (no login)
router.post("/", supportLimiter, submitContact);

module.exports = router;

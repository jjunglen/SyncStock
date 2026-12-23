const express = require("express");
const router = express.Router();
const { authenticateAccount, requireFullLogin } = require("../middleware/auth.middleware.js");
const { attachStoreIfPresent } = require("../middleware/tenant.middleware.js");
const { authLimiter } = require("../middleware/rateLimit.middleware.js");
const { sendPhoneVerification, verifyPhone, inboundText } = require("../controllers/twilio.controller.js");
const { smsEnabledGlobally } = require("../utils/storeSettings.js");

// Replies to our number, from Twilio (checked by its signature, no login)
router.post("/inbound", express.urlencoded({ extended: false }), inboundText);

router.use(authenticateAccount);

// Text alerts are switched off until the Twilio number is approved
// (SMS_ENABLED, utils/storeSettings.js) — no codes are sent meanwhile
router.use((req, res, next) =>
  smsEnabledGlobally()
    ? next()
    : res.status(503).json({ success: false, message: "Text alerts are coming soon." }),
);

// Rate-limited: each send-code is a paid text (and a target for SMS
// pumping fraud), and verify guards a 6-digit code against guessing
// Adding a phone number needs a full login, not an alert-email link
router.post("/send-code", authLimiter, requireFullLogin, sendPhoneVerification);
// The welcome text names the store they signed up on
router.post("/verify", authLimiter, requireFullLogin, attachStoreIfPresent, verifyPhone);

module.exports = router;
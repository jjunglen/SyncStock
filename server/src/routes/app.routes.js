const express = require("express");
const router = express.Router();
const { authenticateApp } = require("../middleware/auth.middleware.js");
const { guessLimiter } = require("../middleware/rateLimit.middleware.js");
const {
  login,
  appleSignIn,
  googleSignIn,
  me,
  updateSizes,
  listStores,
  followStore,
  unfollowStore,
  openStore,
  enterStore,
  registerDevice,
  unregisterDevice,
} = require("../controllers/app.controller.js");

// The SyncStock phone app (controllers/app.controller.js). Everything
// but sign-in and /enter needs the app's Bearer login.
router.post("/auth/login", guessLimiter(), login);
router.post("/auth/apple", guessLimiter(), appleSignIn);
router.post("/auth/google", guessLimiter(), googleSignIn);
router.get("/enter", enterStore);

router.use(authenticateApp);

router.get("/me", me);
router.put("/me/sizes", updateSizes);
router.get("/stores", listStores);
router.post("/stores/:subdomain/follow", followStore);
router.delete("/stores/:subdomain/follow", unfollowStore);
router.post("/stores/:subdomain/open", openStore);
router.post("/devices", registerDevice);
router.delete("/devices", unregisterDevice);

module.exports = router;

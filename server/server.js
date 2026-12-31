// Must stay first: error alerts need to load before everything else
const Sentry = require("./instrument.js");
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const passport = require("./src/config/passport.js");
const { sequelize, connectDB } = require("./src/config/database.js");
require("./src/models/index.js");
const { startJobs } = require("./src/jobs/index.js");
const authRoutes = require("./src/routes/auth.routes.js");
const googleAuthRoutes = require("./src/routes/google.auth.routes.js");
const storeRoutes = require("./src/routes/store.routes.js");
const inventoryRoutes = require("./src/routes/inventory.routes.js");
const alertRoutes = require("./src/routes/alert.routes.js");
const notificationRoutes = require("./src/routes/notification.routes.js");
const pushRoutes = require("./src/routes/push.routes.js");
const userRoutes = require("./src/routes/user.routes.js");
const webhookRoutes = require("./src/routes/webhook.routes.js");
const redirectRoutes = require("./src/routes/redirect.routes.js");
const twilioRoutes = require("./src/routes/twilio.routes.js");
const { apiLimiter } = require("./src/middleware/rateLimit.middleware.js");

const app = express();
const PORT = process.env.PORT || 5000;

app.set("trust proxy", 1);
app.disable("x-powered-by");

// Standard browser protections. The app's entry is the one page that opens
// inside the Shopify admin, so it alone may be framed.
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  });
  if (!req.path.startsWith("/api/store/shopify/")) res.set("X-Frame-Options", "DENY");
  next();
});

// Matches any *.syncstock.io subdomain, plus localhost in dev — can't
// use a fixed origin list like a single-tenant app since merchant
// subdomains are created dynamically at signup
const allowedOriginPattern = /^https:\/\/([a-z0-9-]+\.)?syncstock\.io$/;
// The phone app's own pages. iPhone: Capacitor's capacitor://localhost
// (no website can have it). Android uses https://app.syncstock.io, which
// the pattern above already allows ("app" is a reserved subdomain).
const APP_ORIGINS = ["capacitor://localhost"];

// The Shopify web pixel reports checkouts from merchants' own store
// domains, so it has its own open CORS rule (see pixel.routes.js)
app.use("/api/pixel", require("./src/routes/pixel.routes.js"));

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // server-to-server, curl, etc.
      if (
        process.env.NODE_ENV !== "production" &&
        // localhost, and *.localhost to preview a store locally
        // (http://home-neat-home.app.localhost:5173 loads that store)
        /^http:\/\/([a-z0-9-]+\.)*localhost(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      if (allowedOriginPattern.test(origin) || APP_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      // 403, not a server error — the site asking just isn't allowed
      return callback(Object.assign(new Error("Not allowed by CORS"), { status: 403 }));
    },
    credentials: true,
    exposedHeaders: ["X-Store-Currency"],
    // How long a browser may remember that it's allowed to ask (each keeps
    // it as long as it likes, up to this), instead of asking every time
    maxAge: 24 * 60 * 60,
  }),
);
app.use(require("./src/middleware/storeFromOrigin.middleware.js").storeFromOrigin);

// Every answer about a store says what currency its prices are in, so the
// page knows before it draws the first one (client lib/currency.js)
app.use((req, res, next) => {
  const { writeHead } = res;
  res.writeHead = function (...args) {
    if (req.store?.currency && !res.headersSent) res.setHeader("X-Store-Currency", req.store.currency);
    return writeHead.apply(this, args);
  };
  next();
});

// After CORS on purpose: rate-limited (429) responses still get CORS
// headers, so the browser can read "Too many requests" instead of a
// generic network error — and preflight OPTIONS requests, which CORS
// answers itself, no longer count against the limit
app.use("/api", apiLimiter);

app.use(cookieParser());
app.use(passport.initialize());

// Everything that runs on a clock: alerts, emails, stories, the nightly check
startJobs();

// Webhook routes need the RAW body for HMAC signature verification —
// everything else gets normal JSON parsing
app.use((req, res, next) => {
  if (req.originalUrl.startsWith("/api/webhooks")) {
    next();
  } else {
    express.json()(req, res, next);
  }
});
// Shopify sends the whole product in product webhooks: a product with dozens
// of variants and a long description passes Express's default 100 KB, and
// those were refused with a 413 before the signature check (Home Neat Home)
app.use("/api/webhooks", express.raw({ type: "application/json", limit: "10mb" }));

// The iPhone app gets no StockX (middleware/inApp.middleware.js)
app.use("/api", require("./src/middleware/inApp.middleware.js").appWithoutStockx);

app.use("/api/auth", authRoutes);
app.use("/api/auth", googleAuthRoutes);
app.use("/api/store", storeRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/alerts", alertRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/users", userRoutes);
app.use("/api/webhooks/shopify", webhookRoutes);
app.use("/api/redirect", redirectRoutes);
// A signed-in shopper's saved cart (cart.controller.js)
app.use("/api/cart", require("./src/routes/cart.routes.js"));
// Instagram story links: api.syncstock.io/s/<code>, short for Instagram's
// link sticker (storyLink.controller.js)
app.get(
  "/s/:code",
  require("./src/middleware/tenant.middleware.js").attachAccountIfPresent,
  require("./src/controllers/storyLink.controller.js").openStoryLink,
);
app.use("/api/phone", twilioRoutes);
app.use("/api/unsubscribe", require("./src/routes/unsubscribe.routes.js"));
app.use("/api/analytics", require("./src/routes/analytics.routes.js"));
app.use("/api/platform", require("./src/routes/platform.routes.js"));
// StockX catalog search for "Track a shoe" — every store (STOCKX_* vars)
app.use("/api/stockx", require("./src/routes/stockx.routes.js"));
// "Sell your items" (beta): shoppers sell pairs to the store
app.use("/api/sell", require("./src/routes/sell.routes.js"));
// The SyncStock phone app
app.use("/api/app", require("./src/routes/app.routes.js"));
// The Joined stores page on syncstock.io (public)
app.use("/api/directory", require("./src/routes/directory.routes.js"));
// Questions and walkthrough requests from the website (no login)
app.use("/api/contact", require("./src/routes/contact.routes.js"));
// Store sites' robots.txt and product sitemaps (via Vercel, client/vercel.json)
app.use("/api/seo", require("./src/routes/seo.routes.js"));
// Links in the daily Instagram stories email
app.use("/api/stories", require("./src/routes/stories.routes.js"));

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", message: "SyncStock API is running" });
});

app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Unhandled route errors go to Sentry (does nothing without SENTRY_DSN)
Sentry.setupExpressErrorHandler(app);

app.use((err, req, res, next) => {
  const status = err.status || 500;
  // Only real failures are logged; refused requests (e.g. CORS) are expected
  if (status >= 500) console.error("Server error:", err.message);
  // A refused webhook is a lost update, so it's always logged
  else if (req.originalUrl.startsWith("/api/webhooks")) {
    console.error(
      `Webhook refused (${status}) ${req.headers["x-shopify-topic"] || req.originalUrl} for ${req.headers["x-shopify-shop-domain"] || "unknown shop"}:`,
      err.message,
    );
  }
  res
    .status(status)
    .json({ error: err.message || "Internal server error" });
});

const startServer = async () => {
  try {
    await connectDB();
    await sequelize.sync({ force: false });
    console.log("Models synced");
    app.listen(PORT, () => {
      console.log(`SyncStock server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
};

startServer();

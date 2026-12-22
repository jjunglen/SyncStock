const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");

// ---- Signing in and up
// A store's customers sign up together on its wifi (the QR sign), which is
// one address to us. So guesses are counted per person: the address and the
// email typed, and only the ones that fail. The address as a whole gets a
// much bigger allowance.
const TOO_MANY = { success: false, message: "Too many attempts, please try again later" };
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const byPersonHere = (req) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
  return `${ipKeyGenerator(req.ip || "")}|${email}`;
};
const limiter = (options) => rateLimit({ windowMs: FIFTEEN_MINUTES, message: TOO_MANY, standardHeaders: true, legacyHeaders: false, ...options });

// Password guesses: 10 wrong tries at one email, 60 wrong tries in all from
// one address (each route has its own count)
const guessLimiter = () => [
  limiter({ max: 60, skipSuccessfulRequests: true }),
  limiter({ max: 10, skipSuccessfulRequests: true, keyGenerator: byPersonHere }),
];
// New accounts: also a cap on the ones that work, against scripts
const signupLimiter = [limiter({ max: 100 }), ...guessLimiter()];
// Requests that send an email: always answered the same way, so every one
// counts. 5 for one person, 40 for one address.
const emailLimiter = () => [limiter({ max: 40 }), limiter({ max: 5, keyGenerator: byPersonHere })];

// Phone codes (each text costs money) and one-time links: every try counts
const authLimiter = limiter({ max: 10 });

// Public inventory browsing — prevents scraping. Roomy enough for a
// shopper flipping through filters, sizes and pages (each change loads
// the list, brands and categories), and for several people behind one
// address (a store's wifi, a phone carrier).
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: { success: false, message: "Too many requests, please slow down" },
  standardHeaders: true,
  legacyHeaders: false,
});

// Search suggestions — a request per pause in typing, so they get their
// own allowance rather than using up browsing's (publicLimiter)
const suggestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: { success: false, message: "Too many requests, please slow down" },
  standardHeaders: true,
  legacyHeaders: false,
});

// Baseline for everything else, per address. A merchant's dashboard,
// the Shopify admin pages and the store's own site all count here, and
// they refresh on their own, so the allowance is generous.
// Shopify's webhooks are never limited: they're signed (checked in
// shopify.middleware.js), and publishing hundreds of products at once
// sends hundreds of them — turning those away loses stock and listing
// updates, and Shopify drops webhooks that keep failing.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  skip: (req) => req.originalUrl.startsWith("/api/webhooks/"),
  message: { success: false, message: "Too many requests, please slow down" },
  standardHeaders: true,
  legacyHeaders: false,
});

// Support requests from the merchant dashboard — each one emails the team
const supportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { success: false, message: "That's a lot of requests in a short time. Please email support@syncstock.io instead." },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { authLimiter, guessLimiter, signupLimiter, emailLimiter, publicLimiter, suggestLimiter, apiLimiter, supportLimiter };

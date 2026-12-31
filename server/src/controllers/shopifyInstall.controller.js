const crypto = require("crypto");
const { Store } = require("../models/index.js");
const { finishInstall } = require("../services/storeInstall.service.js");
const { CHANNEL_SCOPES } = require("../services/channel.service.js");
const { PUBLISHING_SCOPES, hasPublishingScopes } = require("../services/autoPublish.service.js");
const { THEME_SCOPES } = require("../services/themeSetup.service.js");
const { PROXY_SCOPES } = require("../services/storyLink.service.js");
const { shopifyGraphql } = require("../utils/shopifyGraphql.js");
const {
  appForConnect,
  appCredentials,
  isConfigured,
  queryHmacValid,
  appThatSignedQuery,
  APPS,
  publicAppEmbedded,
  adminAppUrl,
} = require("../utils/shopifyApps.js");
const { signOnboardingToken } = require("../utils/jwt.js");
const { verifySessionToken } = require("../utils/shopifySession.js");

// Installing SyncStock from Shopify, reconnecting, and opening the app
// from the Shopify admin: Shopify's approval screen and what comes back.

// Private beta: only stores already on SyncStock (The Laboratory) can
// connect, plus any listed in BETA_SHOP_DOMAINS (comma-separated
// x.myshopify.com). MERCHANT_SIGNUPS_OPEN=true opens it to everyone.
const BETA_CLOSED_MESSAGE =
  "SyncStock is in private beta. Email hello@syncstock.io to get your store on the list.";

// A bare x.myshopify.com domain — nothing else may reach our token requests
const isShopDomain = (shop) => typeof shop === "string" && /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop);

// Was this request made inside a frame (the Shopify admin)? Browsers say
// so in Sec-Fetch-Dest. Only without that header does Shopify's
// embedded=1 decide — the link keeps it when reopened in the whole window.
const inFrame = (req) => {
  const dest = req.headers["sec-fetch-dest"];
  return dest ? dest === "iframe" : req.query.embedded === "1";
};

// A page inside the admin's frame can't send the browser to Shopify's
// approval screen itself (browsers block it, and cookies set in the frame
// are dropped). This tiny page loads App Bridge, which asks the admin to
// open `url` in the whole window — where the install can start normally.
const breakOutOfFrame = (res, url) => {
  const { clientId } = appCredentials("public");
  const safe = JSON.stringify(url.replace(/[<>"]/g, "")); // a real link never contains these
  res.set("Content-Security-Policy", "frame-ancestors https://*.myshopify.com https://admin.shopify.com");
  return res.status(200).type("html").send(`<!doctype html>
<html><head><meta charset="utf-8" />
<meta name="shopify-api-key" content="${clientId}" />
<script src="https://cdn.shopify.com/shopifycloud/app-bridge.js"></script>
</head><body><script>open(${safe}, "_top");</script></body></html>`);
};

const canConnect = async (shop) => {
  if (process.env.MERCHANT_SIGNUPS_OPEN === "true") return true;
  const invited = (process.env.BETA_SHOP_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (invited.includes(shop.toLowerCase())) return true;
  return !!(await Store.findOne({ where: { shopify_domain: shop }, attributes: ["id"] }));
};

const initiateShopifyConnect = async (req, res) => {
  const { shop } = req.query;
  if (!isShopDomain(shop)) {
    return res
      .status(400)
      .json({ success: false, message: "Valid shop domain required" });
  }
  if (!(await canConnect(shop))) {
    return res.redirect(`${process.env.FRONTEND_URL}/onboarding?error=beta`);
  }

  // Which SyncStock app to install (utils/shopifyApps.js). ?app=public
  // moves an existing store over; otherwise it keeps the app it has.
  const existing = await Store.findOne({ where: { shopify_domain: shop }, attributes: ["shopify_app"] });
  return startOAuth(res, shop, appForConnect(req.query.app, existing));
};

// Opt-in permissions the store already granted (automatic publishing),
// asked for again on a re-approval so approving one thing never drops them
const grantedExtras = async (store) => {
  if (!store?.shopify_access_token) return [];
  try {
    const data = await shopifyGraphql(store, `{ currentAppInstallation { accessScopes { handle } } }`);
    const scopes = data.currentAppInstallation.accessScopes.map((s) => s.handle);
    return hasPublishingScopes(scopes) ? PUBLISHING_SCOPES : [];
  } catch (error) {
    console.error(`Couldn't read granted permissions for ${store.shopify_domain}:`, error.message);
    return [];
  }
};

// GET /api/store/shopify/reauthorize?id_token=… — opened in the whole
// window from the channel page when the store hasn't granted a permission
// the app now needs (e.g. read_product_listings for the channel). Shopify's
// session token says which shop; Shopify's approval screen does the rest.
// ?with=publications also asks for automatic publishing's permissions (the
// merchant turned it on)
const reauthorizeShopify = async (req, res) => {
  const session = verifySessionToken(String(req.query.id_token || ""));
  if (!session) return res.redirect(process.env.FRONTEND_URL);
  const extras =
    req.query.with === "publications"
      ? PUBLISHING_SCOPES
      : await grantedExtras(await Store.findOne({ where: { shopify_domain: session.shop } }));
  return startOAuth(res, session.shop, "public", extras);
};

// GET /api/store/shopify/allow-themes (store admin, opened in the whole
// window from the dashboard): Shopify's approval screen for read_themes,
// so SyncStock can see whether its button is on the live theme. Stores
// connected before SyncStock asked for it approve it once here. Inside
// the Shopify admin the dashboard uses /shopify/reauthorize instead.
const allowThemeAccess = async (req, res) => {
  const store = req.store;
  if (!store?.shopify_domain || !store.shopify_app) return res.redirect(`${process.env.FRONTEND_URL}/settings`);
  return startOAuth(res, store.shopify_domain, store.shopify_app, await grantedExtras(store));
};

// The permissions each app asks for. The public app is a sales channel
// and also needs the channel's permissions (CHANNEL_SCOPES — only channels
// can have them, so the Lab's custom app must never ask for them). Must
// match the scopes in shopify-app/shopify.app.public.toml / shopify.app.toml.
// extra: permissions a merchant opts into later (automatic publishing's
// PUBLISHING_SCOPES) — never part of a normal install
const appScopes = (appKey, extra = []) => {
  const base = (process.env.SHOPIFY_APP_SCOPES || "").split(",").map((s) => s.trim()).filter(Boolean);
  // THEME_SCOPES: read-only theme access, to check SyncStock's button is
  // on the live theme (themeSetup.service.js)
  // PROXY_SCOPES: the app proxy for Instagram story links on the store's
  // own domain (storyLink.service.js)
  return [...new Set(appKey === "public" ? [...base, ...CHANNEL_SCOPES, ...THEME_SCOPES, ...PROXY_SCOPES, ...extra] : base)].join(",");
};

// Sends the merchant to Shopify to approve SyncStock (OAuth), for one of
// the two apps. Remembers the app and a CSRF state for the callback.
const startOAuth = (res, shop, appKey, extraScopes = []) => {
  const { clientId } = appCredentials(appKey);

  const state = crypto.randomBytes(16).toString("hex");
  const oauthCookie = {
    httpOnly: true,
    maxAge: 10 * 60 * 1000,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  };
  res.cookie("shopify_oauth_state", state, oauthCookie);
  res.cookie("shopify_oauth_app", appKey, oauthCookie);

  const redirectUri = `${process.env.BACKEND_URL}/api/store/shopify/callback`;
  const installUrl = `https://${shop}/admin/oauth/authorize?client_id=${clientId}&scope=${appScopes(appKey, extraScopes)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;

  return res.redirect(installUrl);
};

// An install callback that can't be completed as is (see
// handleShopifyCallback). Nothing here grants access: an already connected
// store just opens (where Shopify's own sign-in applies), anything else
// starts Shopify's approval again. One retry per browser — a second
// failure in a row goes to the connect page with a message instead of
// looping.
const RETRY_COOKIE = "shopify_oauth_retry";

const recoverInstall = async (req, res, shop, knownApp = null) => {
  const fail = () => res.redirect(`${process.env.FRONTEND_URL}/onboarding?error=connect_failed`);
  if (!isShopDomain(shop)) return fail();
  const rawQuery = req.originalUrl.split("?")[1] || "";
  const appKey = knownApp || (isConfigured(req.cookies.shopify_oauth_app) ? req.cookies.shopify_oauth_app : null) || appThatSignedQuery(req.query, rawQuery);
  if (!appKey) return fail(); // not from Shopify and not from this browser

  const store = await Store.findOne({ where: { shopify_domain: shop } });
  const connected = store && store.shopify_app === appKey && !store.uninstalled_at && store.shopify_access_token;
  if (connected) {
    res.clearCookie(RETRY_COOKIE);
    if (appKey === "public" && publicAppEmbedded()) {
      return res.redirect(adminAppUrl(shop, store.onboarding_step === "complete" ? "" : "/onboarding/setup"));
    }
    return res.redirect(`${process.env.FRONTEND_URL}/dashboard`);
  }
  if (req.cookies[RETRY_COOKIE]) {
    res.clearCookie(RETRY_COOKIE);
    return fail();
  }
  res.cookie(RETRY_COOKIE, "1", { httpOnly: true, maxAge: 10 * 60 * 1000, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  return startOAuth(res, shop, appKey);
};

const handleShopifyCallback = async (req, res) => {
  try {
    const { shop, code, state } = req.query;

    // The browser that started the install no longer matches (cookie gone:
    // over 10 minutes on Shopify's screen, another browser, or a reload).
    // Never trusted — but rather than an error page, open the app if it's
    // already connected, or start the install again.
    if (!state || req.cookies.shopify_oauth_state !== state) {
      return recoverInstall(req, res, shop);
    }
    // The app this install started with (set in initiateShopifyConnect)
    const appKey = isConfigured(req.cookies.shopify_oauth_app) ? req.cookies.shopify_oauth_app : null;
    if (!appKey) return recoverInstall(req, res, shop);
    const app = appCredentials(appKey);

    // Only ever send the code (and our secret) to a real Shopify store
    if (!isShopDomain(shop) || typeof code !== "string" || !code) {
      return res.status(400).send("Invalid shop");
    }

    // Shopify only trades the one-time code for a token when it issued
    // that code to this app for this shop, and the state cookie ties the
    // callback to the browser that started it — so a successful exchange
    // proves the callback is genuine even if the signature check misses
    // (e.g. Shopify still signing with a pre-rotation secret).
    const rawQuery = req.originalUrl.split("?")[1] || "";
    const signed = queryHmacValid(req.query, app.secret, rawQuery);

    const tokenResp = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: app.clientId,
        client_secret: app.secret,
        code,
        // Shopify no longer accepts tokens that never expire: this one
        // lasts about an hour and comes with a refresh token
        // (utils/shopifyToken.js renews it)
        expiring: 1,
      }),
    });
    const tokenBody = await tokenResp.json().catch(() => ({}));
    const { access_token } = tokenBody;
    if (!access_token) {
      console.error(
        `Shopify callback for ${shop} (${appKey} app): code exchange rejected (${tokenResp.status}), signature ${signed ? "valid" : "invalid"}`,
      );
      // Usually a reload after a finished install (the code is single-use)
      return recoverInstall(req, res, shop, appKey);
    }
    if (!signed) {
      console.warn(
        `Shopify callback for ${shop}: signature didn't match the ${appKey} app's secret, but Shopify accepted the code — finish any pending secret rotation in the Shopify dashboard`,
      );
    }

    const store = await finishInstall(shop, appKey, tokenBody);
    if (!store) return res.redirect(`${process.env.FRONTEND_URL}/onboarding?error=connect_failed`);
    const onboardingToken = signOnboardingToken(store.id);

    res.clearCookie("shopify_oauth_state");
    res.clearCookie("shopify_oauth_app");
    res.clearCookie(RETRY_COOKIE);
    // The public app, once it lives in the admin: back into the admin,
    // where setup (or the dashboard) continues signed in through Shopify
    if (appKey === "public" && publicAppEmbedded()) {
      return res.redirect(adminAppUrl(shop, store.onboarding_step === "complete" ? "" : "/onboarding/setup"));
    }
    // Reconnecting a live store just goes to the dashboard (login if needed)
    if (store.onboarding_step === "complete") {
      return res.redirect(`${process.env.FRONTEND_URL}/dashboard`);
    }
    // Unfinished: back into setup, which resumes at the saved step
    return res.redirect(
      `${process.env.FRONTEND_URL}/onboarding/setup?onboarding_token=${onboardingToken}`,
    );
  } catch (error) {
    console.error("Shopify callback error:", error.message);
    return res.redirect(
      `${process.env.FRONTEND_URL}/onboarding?error=connect_failed`,
    );
  }
};

// POST /api/store/shopify/token-exchange — the app is open in the Shopify
// admin but SyncStock has no working token for the shop (Shopify installed
// it without calling our install link — e.g. a reinstall). The page sends
// Shopify's session token; Shopify trades it for the store's token right
// here, with no redirects (sending the admin to Shopify's approval page
// for an app it already counts as installed shows its 404). A valid
// session token proves the app is installed on that shop, so the private
// beta doesn't apply — same as an install through Shopify.
// https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/token-exchange
const shopifyTokenExchange = async (req, res) => {
  try {
    const idToken = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "")?.[1]?.trim();
    const session = verifySessionToken(idToken);
    if (!session) return res.status(401).json({ success: false, message: "Open SyncStock from your Shopify admin" });
    const { shop } = session;
    const { clientId, secret } = appCredentials("public");

    const tokenResp = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: secret,
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: idToken,
        subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
        requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
        expiring: "1",
      }),
    });
    const tokenBody = await tokenResp.json().catch(() => ({}));
    if (!tokenBody.access_token) {
      console.error(`Token exchange for ${shop} refused (${tokenResp.status} ${tokenBody.error || ""})`);
      // The page falls back to Shopify's approval screen
      return res.status(409).json({ success: false, code: "TOKEN_EXCHANGE_FAILED", message: "Shopify didn't hand over access" });
    }

    const store = await finishInstall(shop, "public", tokenBody, { backgroundCatalog: true });
    if (!store) return res.status(502).json({ success: false, message: "Couldn't read your store from Shopify. Try again." });
    console.log(`Token exchange: ${shop} connected (step ${store.onboarding_step})`);
    return res.status(200).json({ success: true, data: { step: store.onboarding_step } });
  } catch (error) {
    console.error("Token exchange error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't connect your store. Try again." });
  }
};

const checkDomain = async (req, res) => {
  try {
    const { shop } = req.body;
    if (!shop || !shop.endsWith(".myshopify.com")) {
      return res
        .status(400)
        .json({ success: false, message: "Valid shop domain required" });
    }

    const store = await Store.findOne({ where: { shopify_domain: shop } });
    if (!store && !(await canConnect(shop))) {
      return res.status(403).json({ success: false, message: BETA_CLOSED_MESSAGE });
    }

    return res.status(200).json({
      success: true,
      data: { exists: !!store, subdomain: store?.subdomain || null },
    });
  } catch (error) {
    console.error("Check domain error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to check domain" });
  }
};

// GET /api/store/shopify/app — the app's address in Shopify. Shopify
// sends merchants here (signed) when they install SyncStock from the App
// Store or open it from their admin. Installing starts the connection
// straight away (no typing a store address); opening an already
// connected store goes to the merchant dashboard. Installs that come
// signed through Shopify skip the private-beta gate: until Shopify
// approves the public app only development stores can install it, which
// is how Shopify's reviewers test it.
const shopifyAppEntry = async (req, res) => {
  try {
    const shop = String(req.query.shop || "").toLowerCase();
    if (!isShopDomain(shop)) return res.redirect(process.env.FRONTEND_URL);
    const store = await Store.findOne({ where: { shopify_domain: shop } });

    // A link Shopify signed skips the private beta (it's an install from
    // Shopify). One that doesn't verify is treated like the Connect page:
    // beta rules apply, and the install itself is still confirmed by
    // Shopify in the callback. Nothing here grants access on its own.
    let appKey = appThatSignedQuery(req.query, req.originalUrl.split("?")[1] || "");
    if (!appKey) {
      console.warn(`Shopify app link for ${shop} didn't match either app's secret — handling it as a normal connect`);
      if (!(await canConnect(shop))) {
        return res.redirect(`${process.env.FRONTEND_URL}/onboarding?error=beta`);
      }
      appKey = appForConnect(undefined, store);
    }

    const connected = store && store.shopify_app === appKey && !store.uninstalled_at;
    const framed = appKey === "public" && inFrame(req);

    // Inside the admin, the install must continue in the whole window:
    // this same signed link, reopened there, comes back here unframed
    if (!connected) {
      return framed ? breakOutOfFrame(res, `${process.env.BACKEND_URL}${req.originalUrl}`) : startOAuth(res, shop, appKey);
    }

    // Opened inside the admin: the dashboard's admin version
    // (client/shopify.html), at the page Shopify asked for. It signs in
    // with Shopify's session token, so no SyncStock login.
    if (framed) {
      const page = (req.params[0] || "").replace(/[^a-zA-Z0-9/_-]/g, "");
      const query = req.originalUrl.split("?")[1] || "";
      return res.redirect(`${process.env.FRONTEND_URL}/shopify${page}${query ? `?${query}` : ""}`);
    }

    // The whole window, already installed, and the public app lives in
    // the admin: back into the admin (the admin page sends the whole
    // window here when it's opened outside Shopify)
    if (appKey === "public" && publicAppEmbedded()) {
      return res.redirect(adminAppUrl(shop, (req.params[0] || "").replace(/[^a-zA-Z0-9/_-]/g, "")));
    }

    return res.redirect(
      store.onboarding_step === "complete"
        ? `${process.env.FRONTEND_URL}/dashboard`
        : `${process.env.FRONTEND_URL}/login?redirect=${encodeURIComponent("/onboarding/setup")}`,
    );
  } catch (error) {
    console.error("Shopify app entry error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

// GET /api/store/shopify/status — which Shopify apps this server has keys
// for, to check the Railway variables. Never shows a secret: just whether
// each is set, the last 4 characters of the client ID, and a 6-character
// fingerprint of the secret to compare against the Partner dashboard.
const shopifyAppsStatus = (req, res) => {
  const fingerprint = (secret) =>
    secret ? crypto.createHash("sha256").update(secret).digest("hex").slice(0, 6) : null;
  const describe = (key) => {
    const app = APPS[key];
    const id = app.clientId();
    const secret = app.secret();
    return {
      configured: isConfigured(key),
      client_id_ends_with: id ? id.slice(-4) : null,
      secret_set: !!secret,
      secret_length: secret ? secret.length : 0,
      secret_fingerprint: fingerprint(secret),
    };
  };
  res.status(200).json({ custom: describe("custom"), public: describe("public") });
};

module.exports = {
  initiateShopifyConnect,
  reauthorizeShopify,
  allowThemeAccess,
  handleShopifyCallback,
  shopifyTokenExchange,
  checkDomain,
  shopifyAppEntry,
  shopifyAppsStatus,
};

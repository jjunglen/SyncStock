const crypto = require("crypto");
const { sendStoreEventEmail } = require("../services/email.service.js");
const { logSetup } = require("../services/setupLog.service.js");
const { Op } = require("sequelize");
const { Store, Inventory, User, Account } = require("../models/index.js");
const { enabledCategories, otherCategoryName, logoUrl, smsAvailable } = require("../utils/storeSettings.js");
const { REF_COOKIE, WEBSITE_SOURCES, IN_STORE_SOURCE, refCookieOptions } = require("../utils/signupSource.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");
const { syncCatalog } = require("../services/catalogSync.service.js");
const { tokenFields } = require("../utils/shopifyToken.js");
const { PROXY_SCOPES } = require("../services/storyLink.service.js");
const { API_VERSION, shopifyGraphql } = require("../utils/shopifyGraphql.js");const {
  appForConnect,
  appCredentials,
  isConfigured,
  queryHmacValid,
  appThatSignedQuery,
  APPS,
  publicAppEmbedded,
  adminAppUrl,
} = require("../utils/shopifyApps.js");
const {
  isBillingExempt,
  createSubscription,
  subscriptionStatus,
  cancelSubscription,
  paidFields,
  freeFields,
  pendingOf,
  rememberPending,
  choiceFor,
} = require("../services/billing.service.js");
const { signOnboardingToken } = require("../utils/jwt.js");
const { verifySessionToken } = require("../utils/shopifySession.js");
const { connect: connectChannel, CHANNEL_SCOPES, isChannelStore } = require("../services/channel.service.js");
const { PUBLISHING_SCOPES, hasPublishingScopes } = require("../services/autoPublish.service.js");
const { THEME_SCOPES, hasThemeScope, checkThemeSetup } = require("../services/themeSetup.service.js");
const { planUsage } = require("../services/planUsage.service.js");
const { readChoice } = require("../utils/plans.js");
const { canSendReminders } = require("../services/reminderEmail.service.js");
const { getPagination, buildMeta } = require("../utils/pagination.js");
const { recordVisit } = require("../services/visit.service.js");

const { RESERVED_SUBDOMAINS, isValidSubdomainFormat, subdomainTaken } = require("../utils/subdomain.js");

const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const generateSubdomain = async (name) => {
  let base = slugify(name) || "store";
  if (RESERVED_SUBDOMAINS.includes(base)) base = `${base}-shop`;

  let candidate = base;
  let suffix = 1;
  while (await subdomainTaken(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix++;
  }
  return candidate;
};

// Webhooks SyncStock needs on each store. Each arrives at
// /api/webhooks/shopify/<topic> (webhook.routes.js).
const WEBHOOK_TOPICS = [
  "products/create",
  "products/update",
  "products/delete",
  "orders/create",
  // Keep attributed revenue net of returns (attribution.service.js)
  "orders/cancelled",
  "refunds/create",
  // Takes the store offline when the merchant uninstalls (can't go in
  // shopify.app.toml with the app's own install flow)
  "app/uninstalled",
  // Subscription cancelled / payment problems (billing.controller.js)
  "app_subscriptions/update",
];
// Sales-channel stores (public app) also hear when a product is published
// to SyncStock, changed while published, or unpublished — that decides
// what their shoppers see (webhook.controller.js)
const CHANNEL_WEBHOOK_TOPICS = ["product_listings/add", "product_listings/update", "product_listings/remove"];
// Stores that granted read_themes also say when they publish another
// theme, so SyncStock can check its button made the move
// (themeSetup.service.js). Shopify refuses the topic without it.
const THEME_WEBHOOK_TOPICS = ["themes/publish"];
const topicsFor = (store, scopes = []) => [
  ...WEBHOOK_TOPICS,
  ...(isChannelStore(store) ? CHANNEL_WEBHOOK_TOPICS : []),
  ...(hasThemeScope(scopes) ? THEME_WEBHOOK_TOPICS : []),
];
// "products/create" → GraphQL's PRODUCTS_CREATE
const topicEnum = (topic) => topic.replace("/", "_").toUpperCase();
const webhookUri = (topic) => `${process.env.BACKEND_URL}/api/webhooks/shopify/${topic}`;

const registerShopifyWebhooks = async (store) => {
  const shop = store.shopify_domain;
  const existing = new Set();
  let scopes = [];
  try {
    const data = await shopifyGraphql(
      store,
      `{ webhookSubscriptions(first: 100) { nodes { topic uri } } currentAppInstallation { accessScopes { handle } } }`,
    );
    for (const sub of data.webhookSubscriptions.nodes) existing.add(`${sub.topic} ${sub.uri}`);
    scopes = data.currentAppInstallation.accessScopes.map((s) => s.handle);
  } catch (error) {
    console.error(`Couldn't list webhooks for ${shop}:`, error.message);
  }

  for (const topic of topicsFor(store, scopes)) {
    if (existing.has(`${topicEnum(topic)} ${webhookUri(topic)}`)) {
      console.log(`Webhook already registered, skipping: ${topic}`);
      continue;
    }
    try {
      const data = await shopifyGraphql(
        store,
        `mutation ($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
          webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
            userErrors { field message }
          }
        }`,
        { topic: topicEnum(topic), sub: { uri: webhookUri(topic), format: "JSON" } },
      );
      const errors = data.webhookSubscriptionCreate?.userErrors || [];
      if (errors.length) {
        console.error(`Shopify refused the ${topic} webhook for ${shop}: ${JSON.stringify(errors)}`);
      }
    } catch (error) {
      console.error(`Failed to register ${topic} webhook for ${shop}:`, error.message);
    }
  }
};

// The whole catalog, when a store connects (catalogSync.service.js)
const backfillInventory = async (store) => {
  try {
    const { products } = await syncCatalog(store);
    console.log(`Backfilled ${products} products for store ${store.id}`);
  } catch (error) {
    console.error("Backfill inventory error:", error.message);
  }
};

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

// The last thing before a store goes live: a public-app store is connected
// to the SyncStock sales channel (merchants can disconnect it later on the
// channel page). Without it nothing can be published to SyncStock, so the
// shopper site would be empty: the store stays in setup instead. Returns
// null once connected, or { code, message } for the merchant.
const connectBeforeLive = async (store) => {
  if (!isChannelStore(store)) return null;
  try {
    await connectChannel(store);
    await store.update({ channel_connected_at: new Date() });
    return null;
  } catch (error) {
    console.error(`Channel connect before going live failed for ${store.shopify_domain}:`, error.message);
    return {
      code: (error.userFacing && error.code) || "CONNECT",
      message: error.userFacing
        ? error.code ? error.message : `Shopify couldn't connect your store: ${error.message}`
        : "We couldn't connect your store to SyncStock in Shopify. Try again in a minute.",
    };
  }
};
// Now live. Background: marks what's published to SyncStock
const afterGoingLive = (store) => {
  if (isChannelStore(store)) backfillInventory(store);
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

// Turns on the SyncStock web pixel for this store — the extension in
// shopify-app/extensions/syncstock-pixel. It needs the write_pixels and
// read_customer_events scopes and a deployed app version that includes
// the extension. Without it, sales still count through the cart tag, so
// a failure here is logged and never blocks connecting the store.
const activateWebPixel = async (store, accessToken, shop) => {
  const settings = JSON.stringify({ apiUrl: process.env.BACKEND_URL });
  const gql = async (query, variables) => {
    const resp = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });
    return resp.json();
  };

  try {
    const created = await gql(
      `mutation ($settings: JSON!) {
        webPixelCreate(webPixel: { settings: $settings }) {
          userErrors { code message }
          webPixel { id }
        }
      }`,
      { settings },
    );
    let pixelId = created.data?.webPixelCreate?.webPixel?.id;

    // Already made on an earlier connect — refresh its settings instead
    if (!pixelId) {
      const existing = await gql(`{ webPixel { id } }`);
      const existingId = existing.data?.webPixel?.id;
      if (existingId) {
        const updated = await gql(
          `mutation ($id: ID!, $settings: JSON!) {
            webPixelUpdate(id: $id, webPixel: { settings: $settings }) {
              userErrors { code message }
              webPixel { id }
            }
          }`,
          { id: existingId, settings },
        );
        pixelId = updated.data?.webPixelUpdate?.webPixel?.id;
      }
    }

    if (pixelId) {
      await store.update({ web_pixel_id: pixelId });
      console.log(`Web pixel active for ${shop}`);
    } else {
      console.warn(
        `Web pixel not activated for ${shop}:`,
        JSON.stringify(created.errors || created.data?.webPixelCreate?.userErrors),
      );
    }
  } catch (error) {
    console.error(`Web pixel activation failed for ${shop}:`, error.message);
  }
};

// After Shopify hands over a store token (the OAuth callback, or a token
// exchange inside the admin): read the store's details, create or update
// its record, and set up webhooks, the pixel and the catalog. Returns the
// store, or null if Shopify's store details couldn't be read.
//   backgroundCatalog — load the catalog after returning (the admin page
//   is waiting on this; the callback isn't)
const finishInstall = async (shop, appKey, tokenBody, { backgroundCatalog = false } = {}) => {
  const access_token = tokenBody.access_token;
  // The store's name and public domain (GraphQL — new public apps are
  // expected to use it rather than REST)
  const shopResp = await fetch(`https://${shop}/admin/api/2026-07/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": access_token },
    body: JSON.stringify({ query: "{ shop { name currencyCode primaryDomain { host } } }" }),
  });
  const shopBody = await shopResp.json().catch(() => ({}));
  const shopInfo = shopBody.data?.shop;
  if (!shopInfo?.name) {
    console.error(
      `Shopify install for ${shop}: couldn't read the store details (${shopResp.status}):`,
      JSON.stringify(shopBody.errors || shopBody).slice(0, 500),
    );
    return null;
  }
  const shopData = { name: shopInfo.name, domain: shopInfo.primaryDomain?.host || shop };
  const currency = shopInfo.currencyCode || "USD";

  let store = await Store.findOne({ where: { shopify_domain: shop } });
  // For the team's heads-up email (sendStoreEventEmail): a new store, or
  // one coming back after an uninstall
  const event = !store ? "installed" : store.uninstalled_at ? "reinstalled" : null;

  if (!store) {
    const subdomain = await generateSubdomain(shopData.name);
    store = await Store.create({
      name: shopData.name,
      currency,
      shopify_domain: shop,
      storefront_url: `https://${shopData.domain}`,
      ...tokenFields(tokenBody),
      shopify_app: appKey,
      subdomain,
      status: "pending",
      onboarding_step: "account",
    });
  } else {
    // Reconnected — possibly moving to the other app
    await store.update({ ...tokenFields(tokenBody), shopify_app: appKey, currency });
    // Reinstalled after an uninstall. Shopify cancelled their
    // subscription on uninstall, so paying stores pick their plan again
    // (no second trial); the flagship store goes straight back online.
    if (store.uninstalled_at) {
      const exempt = await isBillingExempt(store);
      const finished = store.onboarding_step === "complete";
      await store.update({
        uninstalled_at: null,
        ...(finished && exempt
          ? { status: "active" }
          : { status: "pending", onboarding_step: finished ? "plan" : store.onboarding_step }),
      });
    }
  }

  if (event) {
    sendStoreEventEmail(event, store);
    logSetup(store, event);
  }

  await registerShopifyWebhooks(store);
  await activateWebPixel(store, access_token, shop);
  // Background: is SyncStock's button on the live theme (it may have just
  // been granted read_themes)
  checkThemeSetup(store).catch((err) => console.error(`Theme check after connect failed for ${shop}:`, err.message));
  if (backgroundCatalog) backfillInventory(store);
  else await backfillInventory(store);
  return store;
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

const updateSubdomain = async (req, res) => {
  try {
    const { subdomain } = req.body;
    if (!req.store) {
      return res
        .status(400)
        .json({ success: false, message: "Store not resolved" });
    }

    // By setup step, not status: a store can be "suspended" and still in
    // setup (its paid plan wasn't approved in time, before December 2026)
    if (req.store.onboarding_step === "complete") {
      return res.status(403).json({
        success: false,
        message: "Subdomain can only be changed during onboarding",
      });
    }

    const cleaned = (subdomain || "").toLowerCase().trim();

    if (!isValidSubdomainFormat(cleaned)) {
      return res.status(400).json({
        success: false,
        message:
          "Subdomain must be 3-30 characters, lowercase letters/numbers/hyphens only",
      });
    }

    if (await subdomainTaken(cleaned, req.store.id)) {
      return res
        .status(409)
        .json({ success: false, message: "That subdomain is already taken" });
    }

    await req.store.update({
      subdomain: cleaned,
      onboarding_step: req.store.onboarding_step === "subdomain" ? "plan" : req.store.onboarding_step,
    });

    return res
      .status(200)
      .json({ success: true, data: { subdomain: req.store.subdomain } });
  } catch (error) {
    console.error("Update subdomain error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update subdomain" });
  }
};

// GET /api/store/onboarding — where this merchant is in setup
const getOnboarding = async (req, res) => {
  const { store } = req;
  if (store.onboarding_step !== "complete") logSetup(store, "opened_setup", { detail: store.onboarding_step });
  return res.status(200).json({
    success: true,
    data: {
      step: store.onboarding_step,
      logged_in: !!req.account,
      store_name: store.name,
      subdomain: store.subdomain,
      shopify_domain: store.shopify_domain,
      // Already approved in Shopify (billingCallback couldn't connect them)
      paid_plan: approvedPlan(store),
    },
  });
};

// The paid plan a store in setup has already approved, or null
const approvedPlan = (store) =>
  store.billing_status === "active" && store.shopify_subscription_id ? store.plan : null;

// PUT /api/store/plan — the last onboarding step. The store is connected to
// the sales channel first; if Shopify won't, it stays on this step (409 with
// a code) and nothing is charged. The flagship store
// (billing-exempt) and the Free plan go live straight away. A paid plan goes
// live straight away too, on Free: Shopify only bills what the merchant
// approves on its own page, and waiting for that left stores stuck. The
// reply has confirmation_url, the browser goes there, and the store moves
// up to the plan they chose once Shopify confirms it's active (billingCallback, or the
// app_subscriptions/update webhook).
const selectPlan = async (req, res) => {
  try {
    const { choice, error: wrong } = readChoice(req.body);
    if (wrong) return res.status(400).json({ success: false, message: wrong });
    if (!req.store) {
      return res
        .status(400)
        .json({ success: false, message: "Store not resolved" });
    }

    const exempt = await isBillingExempt(req.store);
    const problem = await connectBeforeLive(req.store);
    if (problem) return res.status(409).json({ success: false, ...problem });

    if (exempt) {
      await req.store.update({
        plan: "internal",
        billing_status: "exempt",
        sms_enabled: true,
        onboarding_step: "complete",
        status: "active",
      });
      afterGoingLive(req.store);
      return res.status(200).json({
        success: true,
        data: { plan: req.store.plan, status: req.store.status, confirmation_url: null },
      });
    }

    // They approved a paid plan earlier and only the connection was left:
    // never a second charge, and none if they now want Free
    if (approvedPlan(req.store) && (await subscriptionStatus(req.store, req.store.shopify_subscription_id)) === "ACTIVE") {
      if (choice.plan === req.store.plan) {
        await req.store.update({ onboarding_step: "complete", status: "active" });
        afterGoingLive(req.store);
        return res.status(200).json({
          success: true,
          data: { plan: req.store.plan, status: req.store.status, confirmation_url: null },
        });
      }
      if (choice.plan === "free") await cancelSubscription(req.store, req.store.shopify_subscription_id);
    }

    // First, so a failure here leaves them on the plan step to try again
    const approval = choice.plan === "free" ? null : await createSubscription(req.store, { fromSetup: true, choice });

    // Any subscription they started and left stays on record: if they
    // approve it after all, the webhook moves them to that plan
    await req.store.update({
      ...freeFields,
      onboarding_step: "complete",
      status: "active",
      ...(approval && { pending_subscriptions: rememberPending(req.store, approval.subscriptionId, choice) }),
    });
    afterGoingLive(req.store);
    return res.status(200).json({
      success: true,
      data: { plan: "free", status: req.store.status, confirmation_url: approval?.confirmationUrl || null },
    });
  } catch (error) {
    console.error("Select plan error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Couldn't start your plan. Try again." });
  }
};

// GET /api/store/usage (store admin) — the Free plan's email meter
const getPlanUsage = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: await planUsage(req.store) });
  } catch (error) {
    console.error("Plan usage error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't load your plan" });
  }
};

// POST /api/store/upgrade (store admin) — a live Free store moves to
// Starter (the dashboard's email meter). Every other change of plan is
// plans.controller.js. Like the plan step, the reply has the Shopify page where they
// approve it; the store stays on Free until they do.
const upgradePlan = async (req, res) => {
  try {
    const { store } = req;
    if (store.plan !== "free" || store.onboarding_step !== "complete" || store.uninstalled_at) {
      return res.status(400).json({ success: false, message: "Your store isn't on the Free plan" });
    }
    const { confirmationUrl, subscriptionId } = await createSubscription(store);
    await store.update({ pending_subscriptions: rememberPending(store, subscriptionId, { plan: "starter" }) });
    return res.status(200).json({ success: true, data: { confirmation_url: confirmationUrl } });
  } catch (error) {
    console.error("Upgrade error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Couldn't start billing with Shopify. Try again." });
  }
};

// GET /api/store/billing/callback?store=<id> — Shopify sends the merchant
// here after they approve or decline. The result is read from Shopify,
// not from this link, so visiting it by hand changes nothing.
const billingCallback = async (req, res) => {
  let store = null;
  // Back to where setup happens: inside the Shopify admin for the public
  // app once it's embedded, otherwise syncstock.io
  const inAdmin = () => store?.shopify_app === "public" && publicAppEmbedded();
  const pageUrl = (path) =>
    inAdmin() ? adminAppUrl(store.shopify_domain, path) : `${process.env.FRONTEND_URL}${path}`;
  // Picked during setup (createSubscription): setup's last step is next,
  // approved or not. Otherwise a Free store upgrading goes back to its
  // dashboard, still on Free.
  const fromSetup = req.query.setup === "1";
  // The page they changed their plan on (plans.controller.js)
  const home = req.query.page === "account" ? "/account" : "/dashboard";
  const setupUrl = (reason) => {
    const page = store?.onboarding_step !== "complete" ? "/onboarding/setup" : fromSetup ? "/onboarding/button" : home;
    return pageUrl(`${page}?billing=${reason}`);
  };
  try {
    store = /^[0-9a-f-]{36}$/i.test(req.query.store || "")
      ? await Store.findByPk(req.query.store)
      : null;
    // What they were just asked to approve, newest first; then the plan
    // they're on, in case the webhook got here before them
    const ids = [...pendingOf(store || {}).map((p) => p.id), store?.shopify_subscription_id].filter(Boolean);
    if (!ids.length) return res.redirect(setupUrl("error"));

    // The newest one's answer is what they're told
    let status = null;
    let approved = null;
    for (const id of ids) {
      const s = await subscriptionStatus(store, id);
      status ??= s;
      // Their old plan still running isn't an approval
      if (s === "ACTIVE" && (id !== store.shopify_subscription_id || ids.length === 1)) {
        approved = choiceFor(store, id);
        break;
      }
    }
    if (!approved) {
      const upgrading = store.onboarding_step === "complete";
      if (!upgrading) {
        await store.update({ billing_status: (status || "declined").toLowerCase() });
        logSetup(store, "plan_stopped", { ok: false, detail: store.billing_status });
      }
      return res.redirect(setupUrl("declined"));
    }

    const firstSetup = store.onboarding_step !== "complete";
    // Their plan is kept either way; without the channel, setup isn't done
    const problem = firstSetup ? await connectBeforeLive(store) : null;
    if (problem) {
      await store.update(paidFields(store, approved));
      logSetup(store, "blocked", { ok: false, detail: problem.message });
      return res.redirect(pageUrl("/onboarding/setup?billing=approved"));
    }
    await store.update({
      ...paidFields(store, approved),
      onboarding_step: "complete",
      ...(!store.uninstalled_at && { status: "active" }),
    });
    if (firstSetup) afterGoingLive(store);
    // Setup's last step: their theme's Restock alerts button (TurnOnButton.jsx)
    return res.redirect(firstSetup || fromSetup ? pageUrl("/onboarding/button") : pageUrl(`${home}?billing=active`));
  } catch (error) {
    console.error("Billing callback error:", error.message);
    return res.redirect(setupUrl("error"));
  }
};

const getStore = async (req, res) => {
  if (!req.store) {
    return res
      .status(400)
      .json({ success: false, message: "Store not resolved" });
  }
  // Every store page loads this once: count the visit (mobile vs desktop)
  recordVisit(req);
  return res.status(200).json({
    success: true,
    data: {
      id: req.store.id,
      name: req.store.name,
      subdomain: req.store.subdomain,
      plan: req.store.plan,
      status: req.store.status,
      currency: req.store.currency,
      // Branding + categories for the shopper site
      logo_url: logoUrl(req.store),
      enabled_categories: enabledCategories(req.store),
      // The merchant's name for the "other" category (null = "Other")
      other_category_name: otherCategoryName(req.store),
      // The store sends the weekly reminder: shoppers get a switch for it
      reminder_emails: !!req.store.reminder_emails && canSendReminders(req.store),
      // It emails about carts and things they came back to: the site keeps
      // a signed-in shopper's cart (cart.controller.js)
      followup_emails: !!req.store.followup_since && canSendReminders(req.store),
      // Whether shoppers can add a phone for text alerts right now
      sms_available: smsAvailable(req.store),
      // "Sell your items" (beta) — the navbar button and the payout choices
      sell_enabled: !!req.store.sell_enabled,
      credit_bonus: req.store.credit_bonus ?? 0,
      // false: the merchant keeps the site out of search engines
      search_indexing: req.store.search_indexing !== false,
      // The Coming soon page is on (shopper site tab and dashboard tab)
      coming_soon: !!req.store.coming_soon,
    },
  });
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

// GET /api/store/go?shop=x.myshopify.com&src=banner|floating — the
// "Restock alerts" blocks on a merchant's own Shopify site link here.
// Finds the store from its Shopify domain (so the blocks need no setup),
// counts the click, remembers where the shopper came from for 30 days
// (so a signup is credited to the website), and opens the store's
// SyncStock site. Unknown or offline stores go to syncstock.io.
const goToStore = async (req, res) => {
  try {
    const shop = String(req.query.shop || "").toLowerCase();
    const store = shop.endsWith(".myshopify.com")
      ? await Store.findOne({ where: { shopify_domain: shop } })
      : null;
    if (!store || store.status !== "active") return res.redirect(process.env.FRONTEND_URL);

    const source = `shopify_${req.query.src}`;
    if (WEBSITE_SOURCES.includes(source)) {
      res.cookie(REF_COOKIE, source, refCookieOptions());
      await store.increment("widget_clicks");
    }
    return res.redirect(`${storeBaseUrl(store)}/`);
  } catch (error) {
    console.error("Store go-link error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

// GET /api/store/qr/:subdomain — the in-store QR sign (Store settings →
// In-store sign) links here. Remembers the shopper came from the store for
// 30 days (so their signup counts as "In store" on the dashboard) and
// opens the store's sign-up page; once in, they land on Browse
// inventory. Unknown or offline stores go to syncstock.io.
const scanInStore = async (req, res) => {
  try {
    const subdomain = String(req.params.subdomain || "").toLowerCase();
    const valid = /^[a-z0-9-]{1,63}$/.test(subdomain);
    // Signs printed before the store's subdomain changed still work
    const store = valid
      ? (await Store.findOne({ where: { subdomain } })) ||
        (await Store.findOne({ where: { former_subdomains: { [Op.contains]: [subdomain] } } }))
      : null;
    if (!store || store.status !== "active") return res.redirect(process.env.FRONTEND_URL);

    res.cookie(REF_COOKIE, IN_STORE_SOURCE, refCookieOptions());
    const params = new URLSearchParams({ from: "instore", redirect: "/store/dashboard?tab=browse" });
    return res.redirect(`${storeBaseUrl(store)}/store/signup?${params.toString()}`);
  } catch (error) {
    console.error("In-store QR link error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

// GET /api/store/mine — the logged-in merchant's own store, found from
// their login rather than the web address (the merchant dashboard runs on
// syncstock.io, which has no store subdomain for GET /store to read)
const getMyStore = (req, res) =>
  res.status(200).json({
    success: true,
    data: {
      id: req.store.id,
      name: req.store.name,
      subdomain: req.store.subdomain,
      plan: req.store.plan,
      status: req.store.status,
      billing_status: req.store.billing_status,
      // For the dashboard's welcome card (first 30 days)
      created_at: req.store.createdAt,
    },
  });

// Lists customers (role: "user", never the admin themselves) with
// optional search by email or name
const getCustomers = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { q } = req.query;

    const accountWhere = q
      ? {
          [Op.or]: [
            { email: { [Op.iLike]: `%${q}%` } },
            { full_name: { [Op.iLike]: `%${q}%` } },
          ],
        }
      : undefined;

    // ?days=7|30: only who joined that recently
    const days = [7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : null;
    const { count, rows } = await User.findAndCountAll({
      where: {
        store_id: req.store.id,
        role: "user",
        ...(days && { created_at: { [Op.gte]: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } }),
      },
      include: [{ model: Account, where: accountWhere, required: true }],
      order: [["created_at", "DESC"]],
      limit,
      offset,
    });

    const data = rows.map((membership) => ({
      id: membership.id,
      email: membership.Account.email,
      full_name: membership.Account.full_name,
      notify_email: membership.notify_email,
      notify_inapp: membership.notify_inapp,
      joined_at: membership.created_at,
      signup_source: membership.signup_source,
    }));

    return res
      .status(200)
      .json({ success: true, data, meta: buildMeta(count, page, limit) });
  } catch (error) {
    console.error("Get customers error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch customers" });
  }
};

// Admin removing a customer's membership — never the admin's own.
const removeCustomer = async (req, res) => {
  try {
    const membership = await User.findOne({
      where: { id: req.params.id, store_id: req.store.id },
    });

    if (!membership) {
      return res
        .status(404)
        .json({ success: false, message: "Customer not found" });
    }

    if (membership.account_id === req.account.id) {
      return res.status(400).json({
        success: false,
        message:
          "You can't remove yourself this way — use account settings instead",
      });
    }

    await membership.destroy();

    return res.status(200).json({ success: true, message: "Customer removed" });
  } catch (error) {
    console.error("Remove customer error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to remove customer" });
  }
};

module.exports = {
  reauthorizeShopify,
  allowThemeAccess,
  // Also run nightly (server.js), so existing stores get new topics
  registerShopifyWebhooks,
  shopifyAppsStatus,
  shopifyAppEntry,
  shopifyTokenExchange,
  goToStore,
  scanInStore,
  billingCallback,
  getMyStore,
  initiateShopifyConnect,
  handleShopifyCallback,
  checkDomain,
  updateSubdomain,
  selectPlan,
  getPlanUsage,
  upgradePlan,
  getOnboarding,
  getStore,
  getCustomers,
  removeCustomer,
};

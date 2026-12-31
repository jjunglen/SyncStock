const { Store } = require("../models/index.js");
const { registerShopifyWebhooks } = require("./shopifyWebhooks.service.js");
const { sendStoreEventEmail } = require("./email.service.js");
const { logSetup } = require("./setupLog.service.js");
const { isBillingExempt } = require("./billing.service.js");
const { syncCatalog } = require("./catalogSync.service.js");
const { connect: connectChannel, isChannelStore } = require("./channel.service.js");
const { checkThemeSetup } = require("./themeSetup.service.js");
const { API_VERSION } = require("../utils/shopifyGraphql.js");
const { tokenFields } = require("../utils/shopifyToken.js");
const { RESERVED_SUBDOMAINS, subdomainTaken } = require("../utils/subdomain.js");

// Setting a store up once Shopify says yes (finishInstall), and taking it
// live (connectBeforeLive, afterGoingLive). The pages that lead here:
// shopifyInstall.controller.js and onboarding.controller.js.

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

// The whole catalog, when a store connects (catalogSync.service.js)
const backfillInventory = async (store) => {
  try {
    const { products } = await syncCatalog(store);
    console.log(`Backfilled ${products} products for store ${store.id}`);
  } catch (error) {
    console.error("Backfill inventory error:", error.message);
  }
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
  const shopResp = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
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

module.exports = { finishInstall, connectBeforeLive, afterGoingLive };

const { isChannelStore } = require("./channel.service.js");
const { hasThemeScope } = require("./themeSetup.service.js");
const { shopifyGraphql } = require("../utils/shopifyGraphql.js");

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

module.exports = { registerShopifyWebhooks };

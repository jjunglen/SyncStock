const crypto = require("crypto");
const { StoryLink } = require("../models/index.js");

// Short links for Instagram stories: thelabdtx.com/a/s/Ab3dE9 on the
// store's own domain (see shortUrl), else api.syncstock.io/s/Ab3dE9
// (about 30 characters, well inside Instagram's link sticker), one per product per
// store, so a product keeps its link across stories. The tap is handled
// by controllers/storyLink.controller.js.

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/l/I
const CODE_LENGTH = 6;

const newCode = () => {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
};

// On the store's own domain (thelabdtx.com/a/s/Ab3dE9) once the Shopify
// app proxy is live: Shopify passes /a/s/* on every store's domain to
// api.syncstock.io/s/* (shopify-app/shopify.app.public.toml [app_proxy]),
// so the tap is still counted here and then lands on the product. Turned
// on with STORY_LINKS_ON_STORE_DOMAIN=true after the app version with the
// proxy is released; until then (or for a store with no storefront URL)
// links stay api.syncstock.io/s/Ab3dE9. Links already handed out keep
// working either way: both addresses reach the same code.
const PROXY_PATH = "/a/s";
const PROXY_SCOPES = ["write_app_proxy"];
const onStoreDomain = () => process.env.STORY_LINKS_ON_STORE_DOMAIN === "true";

// Has this store approved the app proxy? (Stores installed before it must
// approve write_app_proxy once; until then their proxy path isn't live,
// so their links stay on api.syncstock.io.) Asked of Shopify, remembered
// per store for an hour; any failure counts as no.
const PROXY_TTL_MS = 60 * 60 * 1000;
const proxyCache = new Map(); // store id → { at, ok }
const proxyApproved = async (store) => {
  const hit = proxyCache.get(store.id);
  if (hit && Date.now() - hit.at < PROXY_TTL_MS) return hit.ok;
  let ok = false;
  try {
    const { shopifyGraphql } = require("../utils/shopifyGraphql.js");
    const data = await shopifyGraphql(store, "{ currentAppInstallation { accessScopes { handle } } }");
    const granted = data.currentAppInstallation.accessScopes.map((s) => s.handle);
    ok = PROXY_SCOPES.every((s) => granted.includes(s));
  } catch {
    ok = false;
  }
  proxyCache.set(store.id, { at: Date.now(), ok });
  return ok;
};
const storeOrigin = (store) => {
  try {
    return store?.storefront_url ? new URL(store.storefront_url).origin : null;
  } catch {
    return null;
  }
};
// domainOk: the store approved the app proxy (proxyApproved)
const shortUrl = (store, code, domainOk = true) => {
  const origin = onStoreDomain() && domainOk && storeOrigin(store);
  if (origin) return `${origin}${PROXY_PATH}/${code}`;
  return `${String(process.env.BACKEND_URL || "").replace(/\/$/, "")}/s/${code}`;
};

// The story link for a product (made the first time). Falls back to the
// product's own page if it can't be made, so a story never lacks a link.
//   item: { product_id, name, url }
const storyLinkFor = async (store, item) => {
  if (!item?.product_id || !item.url || !process.env.BACKEND_URL) return item?.url || null;
  try {
    const domainOk = onStoreDomain() && storeOrigin(store) ? await proxyApproved(store) : false;
    const existing = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
    if (existing) {
      // The product's page moved (handle changed): follow it
      if (existing.url !== item.url) await existing.update({ url: item.url });
      return shortUrl(store, existing.code, domainOk);
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const link = await StoryLink.create({
          code: newCode(),
          store_id: store.id,
          shopify_product_id: String(item.product_id),
          product_name: item.name || null,
          url: item.url,
        });
        return shortUrl(store, link.code, domainOk);
      } catch (error) {
        if (error.name !== "SequelizeUniqueConstraintError") throw error;
        // Made at the same moment by another request: use that one
        const made = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
        if (made) return shortUrl(store, made.code, domainOk);
        // Otherwise the code was taken: try another
      }
    }
  } catch (error) {
    console.error("Story link error:", error.message);
  }
  return item.url;
};

// The same for a list of story items, each with its url swapped
const withStoryLinks = async (store, items) => {
  const out = [];
  for (const item of items) out.push({ ...item, url: await storyLinkFor(store, item) });
  return out;
};

module.exports = { storyLinkFor, withStoryLinks, shortUrl, PROXY_SCOPES };

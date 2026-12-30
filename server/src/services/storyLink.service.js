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

// On the store's own domain (thelabdtx.com/a/s-1/Ab3dE9: its proxy path, see
// proxyPathFor) once the Shopify
// app proxy is live: Shopify passes /a/s/* on every store's domain to
// api.syncstock.io/s/* (shopify-app/shopify.app.public.toml [app_proxy]),
// so the tap is still counted here and then lands on the product. Turned
// on with STORY_LINKS_ON_STORE_DOMAIN=true after the app version with the
// proxy is released; until then (or for a store with no storefront URL)
// links stay api.syncstock.io/s/Ab3dE9. Links already handed out keep
// working either way: both addresses reach the same code.
const PROXY_SCOPES = ["write_app_proxy"];
const onStoreDomain = () => process.env.STORY_LINKS_ON_STORE_DOMAIN === "true";

// Each store's proxy path. Shopify gives a new install /a/s, but when
// that's taken on the store (another app) it picks /a/s-1, /a/s-2… (the
// Lab got /a/s-1), and merchants can change it in their admin. So it's
// found by asking: the probe code through each likely path on the store's
// own domain; the one that answers with PROBE_REPLY is the store's (which
// also proves the proxy is live and approved). Remembered per store for a
// day (an hour when none answers). null: no working proxy, so links stay
// on api.syncstock.io.
const PROBE_CODE = "syncstock-probe";
const PROBE_REPLY = "syncstock-proxy-ok";
const PROBE_PATHS = ["/a/s", "/a/s-1", "/a/s-2", "/a/s-3", "/a/s-4"];
const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 60 * 60 * 1000;
const pathCache = new Map(); // store id → { at, path }
const pathChecks = new Map(); // store id → a check under way, shared by everyone waiting
const proxyPathFor = (store, origin) => {
  const hit = pathCache.get(store.id);
  if (hit && Date.now() - hit.at < (hit.path ? FOUND_TTL_MS : MISSING_TTL_MS)) return hit.path;
  if (!pathChecks.has(store.id)) {
    pathChecks.set(store.id, findProxyPath(store, origin).finally(() => pathChecks.delete(store.id)));
  }
  return pathChecks.get(store.id);
};
// All the likely paths are asked at once; the first in the list that
// answers wins
const findProxyPath = async (store, origin) => {
  const answers = await Promise.all(PROBE_PATHS.map(async (path) => {
    try {
      const resp = await fetch(`${origin}${path}/${PROBE_CODE}`, {
        redirect: "manual",
        headers: { "User-Agent": "SyncStock proxy check (bot)" },
        signal: AbortSignal.timeout(8000),
      });
      return resp.status === 200 && (await resp.text()).includes(PROBE_REPLY);
    } catch {
      return false; // unreachable or slow
    }
  }));
  const found = PROBE_PATHS[answers.indexOf(true)] || null;
  if (!found) console.log(`Story links: no SyncStock app proxy answered on ${origin}; links stay on api.syncstock.io`);
  pathCache.set(store.id, { at: Date.now(), path: found });
  return found;
};

const storeOrigin = (store) => {
  try {
    return store?.storefront_url ? new URL(store.storefront_url).origin : null;
  } catch {
    return null;
  }
};
// proxyPath: the store's working proxy path (proxyPathFor), or null
const shortUrl = (store, code, proxyPath = null) => {
  const origin = onStoreDomain() && proxyPath && storeOrigin(store);
  if (origin) return `${origin}${proxyPath}/${code}`;
  return `${String(process.env.BACKEND_URL || "").replace(/\/$/, "")}/s/${code}`;
};

// The story link for a product (made the first time). Falls back to the
// product's own page if it can't be made, so a story never lacks a link.
//   item: { product_id, name, url }
const storyLinkFor = async (store, item) => {
  if (!item?.product_id || !item.url || !process.env.BACKEND_URL) return item?.url || null;
  try {
    const origin = onStoreDomain() ? storeOrigin(store) : null;
    const proxyPath = origin ? await proxyPathFor(store, origin) : null;
    const existing = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
    if (existing) {
      // The product's page moved (handle changed): follow it
      if (existing.url !== item.url) await existing.update({ url: item.url });
      return shortUrl(store, existing.code, proxyPath);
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
        return shortUrl(store, link.code, proxyPath);
      } catch (error) {
        if (error.name !== "SequelizeUniqueConstraintError") throw error;
        // Made at the same moment by another request: use that one
        const made = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
        if (made) return shortUrl(store, made.code, proxyPath);
        // Otherwise the code was taken: try another
      }
    }
  } catch (error) {
    console.error("Story link error:", error.message);
  }
  return item.url;
};

// The same for a list of story items, each with its url swapped. Links
// already made are read together; only new or moved ones go one by one.
const withStoryLinks = async (store, items) => {
  const known = new Map();
  let proxyPath = null;
  if (process.env.BACKEND_URL && items.length) {
    try {
      const origin = onStoreDomain() ? storeOrigin(store) : null;
      const [path, links] = await Promise.all([
        origin ? proxyPathFor(store, origin) : null,
        StoryLink.findAll({
          where: { store_id: store.id, shopify_product_id: items.map((item) => String(item.product_id)) },
        }),
      ]);
      proxyPath = path;
      for (const link of links) known.set(link.shopify_product_id, link);
    } catch (error) {
      console.error("Story links error:", error.message);
    }
  }
  const out = [];
  for (const item of items) {
    const link = known.get(String(item.product_id));
    const url = link && link.url === item.url ? shortUrl(store, link.code, proxyPath) : await storyLinkFor(store, item);
    out.push({ ...item, url });
  }
  return out;
};

module.exports = { storyLinkFor, withStoryLinks, shortUrl, PROXY_SCOPES, PROBE_CODE, PROBE_REPLY };

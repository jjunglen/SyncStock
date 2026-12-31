const zlib = require("zlib");
const { promisify } = require("util");
const { Inventory } = require("../models/index.js");
const { inStock } = require("../services/inStock.service.js");
const { withDeals } = require("../services/dealBadge.service.js");
const { noStockx } = require("../middleware/inApp.middleware.js");
const { categoryWhere, asShown } = require("../services/categoryFold.service.js");
const { departmentOf } = require("../utils/departments.js");

const gzip = promisify(zlib.gzip);

// The aisle an item that isn't sneakers or clothing sits in ("Lighting"):
// the one saved with it, or for items saved before aisles, from its name
const aisleOf = (i) => {
  if (i.category === "trading_cards") return "Trading cards";
  if (i.category !== "other") return "";
  return i.attributes?.group || departmentOf({ title: i.product_name, product_type: i.attributes?.product_type }).group || "";
};

// GET /api/inventory/catalog — everything in stock, in one slim list, for
// the new look of a store's shopper site (client/src/look). The page keeps
// it and filters, counts and searches it right there, so those never wait.
// The same items Browse lists (public), just all at once.
//
// Built at most every 30 seconds per store and kept compressed (the
// Laboratory: ~870 items, ~140 KB).
const TTL_MS = 30 * 1000;
const MAX_ITEMS = 3000;

// The app's has no StockX prices in it, so it's kept apart
const cache = new Map(); // store id (+ " app") → { at, body, etag } or { at, building }

// The start most photo addresses share, sent once instead of on every photo
const sharedStart = (urls) => {
  const starts = new Map();
  for (const u of urls) {
    const start = u.slice(0, u.lastIndexOf("/") + 1);
    starts.set(start, (starts.get(start) || 0) + 1);
  }
  return [...starts].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
};

const toSlim = (items) => {
  const photosOf = (i) => [...new Set([i.image_url, ...(i.image_urls || [])].filter(Boolean))];
  const start = sharedStart(items.flatMap(photosOf));
  const short = (u) => (start && u.startsWith(start) ? `~${u.slice(start.length)}` : u);
  return {
    start,
    // In this order: client/src/look/catalog.js reads them back
    items: items.map((i) => [
      i.id,
      i.shopify_product_id,
      i.product_name,
      i.brand || "",
      i.category,
      i.size || "",
      Number(i.price) || 0,
      i.condition || "",
      Math.floor(new Date(i.created_at).getTime() / 60000),
      photosOf(i).map(short),
      i.sku || "",
      i.description || "",
      i.deal ? [i.deal.source, i.deal.market] : 0,
      aisleOf(i),
      i.category === "trading_cards" ? [i.is_graded ? 1 : 0, i.grading_company || "", i.grade || ""] : 0,
    ]),
  };
};

const build = async (store, options) => {
  const rows = await Inventory.findAll({
    where: inStock(store, categoryWhere(store)),
    attributes: ["id", "shopify_product_id", "product_name", "brand", "category", "size", "price", "condition", "created_at", "image_url", "image_urls", "sku", "description", "attributes", "is_graded", "grading_company", "grade"],
    order: [["created_at", "DESC"]],
    limit: MAX_ITEMS,
  });
  const body = await gzip(JSON.stringify({ success: true, data: toSlim(asShown(store, await withDeals(store, rows, options))) }));
  return { at: Date.now(), body, etag: `"${require("crypto").createHash("sha1").update(body).digest("base64url")}"` };
};

const getCatalog = async (req, res) => {
  try {
    const app = noStockx(req);
    const key = app ? `${req.store.id} app` : req.store.id;
    let hit = cache.get(key);
    if (!hit || Date.now() - hit.at > TTL_MS) {
      // Shoppers asking at the same moment share one build
      if (!hit?.building) {
        const building = build(req.store, { noStockx: app });
        cache.set(key, { ...hit, at: 0, building });
        building.then(
          (fresh) => cache.set(key, fresh),
          () => cache.delete(key),
        );
      }
      hit = await cache.get(key).building;
    }
    res.set({ ETag: hit.etag, "Cache-Control": "no-cache", Vary: "Accept-Encoding, Origin, X-Store-Subdomain" });
    if (req.headers["if-none-match"] === hit.etag) return res.status(304).end();
    res.type("application/json");
    if (/\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
      return res.set("Content-Encoding", "gzip").status(200).end(hit.body);
    }
    return res.status(200).end(zlib.gunzipSync(hit.body));
  } catch (error) {
    console.error("Catalog error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load the store" });
  }
};

// GET /api/inventory/wanted — what the store doesn't have right now and a
// shopper can get an alert for: popular, sold out
const getWanted = async (req, res) => {
  try {
    const data = await require("../services/wanted.service.js").wantedFor(req.store, { noStockx: noStockx(req) });
    res.set("Cache-Control", "public, max-age=300");
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Wanted list error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load" });
  }
};

// GET /api/inventory/releases — shoes with a release date ahead, from
// StockX (Alerts → Upcoming)
const getReleases = async (req, res) => {
  try {
    const data = noStockx(req) ? { off: true, items: [] } : await require("../services/releases.service.js").releasesFor(req.store);
    res.set("Cache-Control", data.building ? "no-store" : "public, max-age=300");
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Releases error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load" });
  }
};

// GET /api/inventory/look?q=jordn+4+travis — anything the store has ever
// had, however it's typed (Alerts → "Search any shoe"). text is the search
// as understood, which the page then searches StockX with.
const lookForShoe = async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const data = q.length > 1 ? await require("../services/shoeFinder.service.js").lookFor(req.store, q, { noStockx: noStockx(req) }) : { text: q, changed: false, close: false, items: [] };
    // everyone: no "log in to search every shoe". In the app, signing in
    // finds nothing more
    return res.status(200).json({ success: true, data: { ...data, everyone: noStockx(req) || require("../services/stockx.service.js").publicStockxSearch() } });
  } catch (error) {
    console.error("Shoe search error:", error.message);
    return res.status(500).json({ success: false, message: "Search failed" });
  }
};

module.exports = { getCatalog, getWanted, getReleases, lookForShoe };

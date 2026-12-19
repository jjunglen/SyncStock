const zlib = require("zlib");
const { promisify } = require("util");
const { Op } = require("sequelize");
const { Inventory } = require("../models/index.js");
const { shopperVisible } = require("../services/channel.service.js");
const { withDeals } = require("../services/dealBadge.service.js");
const { categoryWhere, asShown } = require("../services/categoryFold.service.js");

const gzip = promisify(zlib.gzip);

// GET /api/inventory/catalog — everything in stock, in one slim list, for
// the new look of a store's shopper site (client/src/look). The page keeps
// it and filters, counts and searches it right there, so those never wait.
// The same items Browse lists (public), just all at once.
//
// Only stores on the new look have it. Built at most every 30 seconds per
// store and kept compressed (the Laboratory: ~870 items, ~140 KB).
const NEW_LOOK_STORES = ["laboratory"];
const TTL_MS = 30 * 1000;
const MAX_ITEMS = 3000;

const cache = new Map(); // store id → { at, body, etag } or { at, building }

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
    ]),
  };
};

const build = async (store) => {
  const rows = await Inventory.findAll({
    where: {
      store_id: store.id,
      ...shopperVisible(store),
      available: { [Op.gt]: 0 },
      image_url: { [Op.ne]: null },
      category: categoryWhere(store),
    },
    attributes: ["id", "shopify_product_id", "product_name", "brand", "category", "size", "price", "condition", "created_at", "image_url", "image_urls", "sku", "description"],
    order: [["created_at", "DESC"]],
    limit: MAX_ITEMS,
  });
  const body = await gzip(JSON.stringify({ success: true, data: toSlim(asShown(store, await withDeals(store, rows))) }));
  return { at: Date.now(), body, etag: `"${require("crypto").createHash("sha1").update(body).digest("base64url")}"` };
};

const getCatalog = async (req, res) => {
  if (!NEW_LOOK_STORES.includes(req.store.subdomain)) {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  try {
    let hit = cache.get(req.store.id);
    if (!hit || Date.now() - hit.at > TTL_MS) {
      // Shoppers asking at the same moment share one build
      if (!hit?.building) {
        const building = build(req.store);
        cache.set(req.store.id, { ...hit, at: 0, building });
        building.then(
          (fresh) => cache.set(req.store.id, fresh),
          () => cache.delete(req.store.id),
        );
      }
      hit = await cache.get(req.store.id).building;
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

module.exports = { getCatalog };

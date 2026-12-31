const { Op } = require("sequelize");
const { Inventory, SaleHistory, StockxImageCache } = require("../models/index.js");
const { shopperVisible } = require("./channel.service.js");
const { categoryWhere, shownCategory } = require("./categoryFold.service.js");
const { titleKey } = require("../utils/skuMatch.js");
const { photoFinder, isCatalogPhoto } = require("./catalogPhotos.service.js");

// What a store doesn't have right now and shoppers can get an alert for
// (Alerts → Find a pair, and the bottom of Search):
//   popular  what the store itself sells most and has none of, from its own
//            uploaded sales (sales_history). Stores without one have none.
//   out      sold out, newest first
// Only products with a photo that loads. Shopify removes a product's photos
// when the store deletes it, as happens to each pair that sells at the
// Laboratory, so every photo is checked. Our own copy stands in
// (catalogPhotos.service.js), else a photo kept from StockX. STOCKX_STAND_INS=off leaves those out.
//
// Built at most once an hour per store, in the background after the first.
const TTL_MS = 60 * 60 * 1000;
const MAX_EACH = 60;
const MAX_TRIES = 240; // photos checked per list
const AT_ONCE = 24;
const PHOTO_TIMEOUT_MS = 3000;
const MIN_SALES = 3;
const SALES_DAYS = 365;

const codeOf = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const nameKey = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
// A StockX page name, the way its photo is remembered (stockx_image_cache)
const urlKeyOf = (name) => String(name || "").toLowerCase().replace(/['’()]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Photo address → whether it loads. Answers are kept while the server runs
const checked = new Map();
const MAX_CHECKED = 20000;
const loads = async (url) => {
  if (!url) return false;
  if (isCatalogPhoto(url)) return true; // our own copy
  if (checked.has(url)) return checked.get(url);
  let ok;
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "https:" || !["cdn.shopify.com", "images.stockx.com"].includes(hostname)) return false;
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    ok = res.ok && (res.headers.get("content-type") || "").startsWith("image/");
  } catch {
    return false; // a slow moment isn't an answer worth keeping
  }
  if (checked.size >= MAX_CHECKED) checked.delete(checked.keys().next().value);
  checked.set(url, ok);
  return ok;
};

// The first MAX_EACH items with a photo, in the same order
const withPhotos = async (items, standIn) => {
  const out = [];
  for (let i = 0; i < Math.min(items.length, MAX_TRIES) && out.length < MAX_EACH; i += AT_ONCE) {
    const some = await Promise.all(
      items.slice(i, i + AT_ONCE).map(async (item) => {
        if (await loads(item.image)) return item;
        const other = standIn(item);
        return (await loads(other)) ? { ...item, image: other } : null;
      }),
    );
    out.push(...some.filter(Boolean));
  }
  return out.slice(0, MAX_EACH);
};

// Sales + everything listed → what sells best and isn't here. Kept apart
// from the database so it can be tested.
const bestSellers = (sales, rows, { minSales = MIN_SALES } = {}) => {
  const liveCodes = new Set();
  const liveNames = new Set();
  const listed = new Map(); // style code → the newest listing's row
  for (const r of rows) {
    const code = codeOf(r.sku);
    if (Number(r.available) > 0) {
      if (code) liveCodes.add(code);
      liveNames.add(titleKey(r.product_name));
    }
    if (code && !listed.has(code)) listed.set(code, r);
  }
  const by = new Map();
  for (const s of sales) {
    const code = codeOf(s.style_code);
    if (code.length < 5) continue;
    const g = by.get(code) || { code, n: 0, names: new Map() };
    g.n += 1;
    g.names.set(s.name, (g.names.get(s.name) || 0) + 1);
    by.set(code, g);
  }
  const seen = new Set();
  return [...by.values()]
    .filter((g) => g.n >= minSales)
    .sort((a, b) => b.n - a.n)
    .map((g) => {
      const row = listed.get(g.code);
      // Alerts match by name, so the store's own name for it wins
      const name = row?.product_name || [...g.names].sort((a, b) => b[1] - a[1])[0][0];
      return { code: g.code, name, row };
    })
    .filter((g) => {
      const key = titleKey(g.name);
      if (liveCodes.has(g.code) || liveNames.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

// Its best sellers that are in stock with a photo, by name, most sold first.
// The app shows these where the website has StockX's photos of pairs that
// are gone; someone in another size wants an alert for them too.
const bestHere = (sales, rows, { minSales = MIN_SALES } = {}) => {
  const n = new Map();
  for (const s of sales) {
    const code = codeOf(s.style_code);
    if (code.length >= 5) n.set(code, (n.get(code) || 0) + 1);
  }
  const names = new Map();
  for (const r of rows) {
    const sold = n.get(codeOf(r.sku)) || 0;
    if (sold >= minSales && Number(r.available) > 0 && r.image_url) names.set(r.product_name, Math.max(sold, names.get(r.product_name) || 0));
  }
  return [...names].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, MAX_EACH);
};

// Listed rows → sold-out products, one per name, with their sizes
const soldOut = (rows) => {
  const by = new Map();
  for (const r of rows) {
    const key = nameKey(r.product_name);
    const p = by.get(key) || { rows: [], live: false };
    p.rows.push(r);
    if (Number(r.available) > 0) p.live = true;
    by.set(key, p);
  }
  return [...by.values()].filter((p) => !p.live).map((p) => p.rows);
};

const build = async (store, { noStockx = false } = {}) => {
  const rows = await Inventory.findAll({
    where: { store_id: store.id, ...shopperVisible(store), category: categoryWhere(store) },
    attributes: ["shopify_product_id", "product_name", "brand", "category", "size", "sku", "available", "image_url", "price", "condition", "created_at"],
    order: [["created_at", "DESC"]],
    raw: true,
  });

  const stand = new Map();
  if (!noStockx && process.env.STOCKX_STAND_INS !== "off" && rows.some((r) => r.category === "sneakers")) {
    const saved = await StockxImageCache.findAll({ where: { image_url: { [Op.ne]: null } }, attributes: ["url_key", "image_url"], raw: true });
    for (const s of saved) stand.set(s.url_key, s.image_url);
  }
  const ours = await photoFinder();
  const standIn = (item) => {
    const key = urlKeyOf(item.name);
    return ours(item) || stand.get(key) || stand.get(`air-${key}`) || stand.get(key.replace(/^air-/, "")) || null;
  };

  const shape = (list) => {
    const r = list.find((x) => x.image_url) || list[0];
    return {
      product_id: r.shopify_product_id,
      name: r.product_name,
      brand: r.brand || "",
      category: shownCategory(store, r.category),
      sku: r.sku || "",
      image: r.image_url,
      price: Math.round(Number(r.price) || 0),
      sizes: [...new Set(list.map((x) => x.size).filter(Boolean))].slice(0, 40),
      // Sealed or a single card: an alert asks different things of each
      ...(r.category === "trading_cards" && { card_kinds: [...new Set(list.map((x) => x.condition).filter(Boolean))] }),
    };
  };

  // ---- Best sellers it has none of
  const last = await SaleHistory.max("sold_on", { where: { store_id: store.id } });
  let popular = [];
  let here = null;
  if (last) {
    const since = new Date(new Date(last).getTime() - SALES_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const sales = await SaleHistory.findAll({
      where: { store_id: store.id, sold_on: { [Op.gte]: since }, style_code: { [Op.ne]: null } },
      attributes: ["name", "style_code"],
      raw: true,
    });
    const best = bestSellers(sales, rows).map((g) => (g.row ? { ...shape([g.row]), sizes: [] } : { product_id: null, name: g.name, brand: "", category: "sneakers", sku: g.code, image: null, price: 0, sizes: [] }));
    popular = await withPhotos(best, standIn);
    if (noStockx) here = bestHere(sales, rows);
  }

  const taken = new Set(popular.map((p) => nameKey(p.name)));
  const gone = soldOut(rows).map(shape).filter((p) => !taken.has(nameKey(p.name)));
  const out = await withPhotos(gone, standIn);
  return { popular, out, ...(here && { here }) };
};

const cache = new Map(); // store id (+ " app") → { at, data, building }
const wantedFor = async (store, options = {}) => {
  const id = options.noStockx ? `${store.id} app` : store.id;
  const hit = cache.get(id);
  if (hit?.data && Date.now() - hit.at < TTL_MS) return hit.data;
  if (!hit?.building) {
    const building = build(store, options).then(
      (data) => {
        cache.set(id, { at: Date.now(), data });
        return data;
      },
      (error) => {
        cache.set(id, { ...hit, building: null });
        throw error;
      },
    );
    cache.set(id, { ...hit, building });
  }
  // An older list now beats a wait for the new one
  const { data, building } = cache.get(id);
  if (data) {
    building.catch((error) => console.error("Wanted list:", error.message));
    return data;
  }
  return building;
};

module.exports = { wantedFor, bestSellers, bestHere, soldOut, urlKeyOf, loads };

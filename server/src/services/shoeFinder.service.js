const { Op } = require("sequelize");
const { Inventory, SaleHistory, StockxImageCache } = require("../models/index.js");
const { shopperVisible } = require("./channel.service.js");
const { categoryWhere, shownCategory } = require("./categoryFold.service.js");
const { linesOf } = require("./shoeLines.service.js");
const { loads, urlKeyOf } = require("./wanted.service.js");
const { soldShoe } = require("../utils/soldShoe.js");
const { catalogShoes, photoFinder } = require("./catalogPhotos.service.js");
const { skuKey } = require("../utils/catalogShoe.js");
const { CATALOG } = require("../utils/shoeLines.js");
const { makeIndex, findShoes } = require("../utils/shoeFinder.js");

// Alerts → "Search any shoe", over everything the store has ever listed or
// sold (its uploaded sales), not just the Popular and Sold out rows. Shoes
// in stock are in it too: this list can be an hour old, so the page, which
// knows what's here right now, sorts those out.
//
// The names are read once an hour per store, and only for stores someone
// is searching.
const TTL_MS = 60 * 60 * 1000;
const STORES_MAX = 20;
const SHOWN = 12;
const PHOTO_WAIT_MS = 1500;
const nameKey = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

const build = async (store) => {
  const [rows, sales] = await Promise.all([
    Inventory.findAll({
      where: { store_id: store.id, ...shopperVisible(store), category: categoryWhere(store) },
      attributes: ["shopify_product_id", "product_name", "brand", "category", "size", "sku", "image_url", "price", "condition"],
      order: [["created_at", "DESC"]],
      raw: true,
    }),
    SaleHistory.findAll({ where: { store_id: store.id }, attributes: ["name", "style_code", "size"], raw: true }),
  ]);
  const by = new Map();
  for (const r of rows) {
    const key = nameKey(r.product_name);
    const e = by.get(key);
    if (!e) {
      by.set(key, {
        product_id: r.shopify_product_id, name: r.product_name, brand: r.brand || "", category: shownCategory(store, r.category), sku: r.sku || "",
        image: r.image_url, price: Math.round(Number(r.price) || 0), sizes: new Set([r.size].filter(Boolean)), of: "out", sold: 0,
        ...(r.category === "trading_cards" && { card_kinds: new Set([r.condition].filter(Boolean)) }),
      });
      continue;
    }
    if (r.size) e.sizes.add(r.size);
    if (r.condition) e.card_kinds?.add(r.condition);
    e.image = e.image || r.image_url;
    e.sku = e.sku || r.sku || "";
  }
  const shoes = !rows.length || rows.some((r) => r.category === "sneakers");
  for (const s of sales) {
    const key = nameKey(s.name);
    if (!key) continue;
    if (by.has(key)) by.get(key).sold++;
    else if (shoes && soldShoe(s, linesOf(s.name).size > 0)) by.set(key, { product_id: null, name: s.name, brand: "", category: "sneakers", sku: s.style_code || "", image: null, price: 0, sizes: new Set(), sold: 1, sale: true });
  }
  // Shoes other stores have photographed, so a new store's shoppers can find
  // ones it has never had. Only the shoe itself: nothing about who sold it.
  if (shoes) {
    const here = new Set([...by.values()].map((e) => skuKey(e.sku)));
    for (const s of await catalogShoes()) {
      const key = nameKey(s.name);
      if (by.has(key) || here.has(s.key)) continue;
      by.set(key, { product_id: null, name: s.name, brand: s.brand, category: "sneakers", sku: s.sku, image: s.image, price: 0, sizes: new Set(), sold: 0 });
    }
  }
  // The well-known lines are in it too, so a typo is fixed ("yezy") at a
  // store that has never had one
  const known = shoes ? CATALOG.map((l) => ({ name: l.name, line: true })) : [];
  return makeIndex([...by.values(), ...known]);
};

const cache = new Map(); // store id → { at, index: Promise }
const indexFor = (store) => {
  const hit = cache.get(store.id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.index;
  const index = build(store);
  cache.delete(store.id);
  if (cache.size >= STORES_MAX) cache.delete(cache.keys().next().value);
  cache.set(store.id, { at: Date.now(), index });
  // A failed read isn't kept
  index.catch(() => cache.delete(store.id));
  return index;
};

// The first photo that loads: the store's own, our copy of one, else one
// kept from StockX
const withPhotos = async (items, noStockx) => {
  const keys = items.flatMap((i) => [urlKeyOf(i.name), `air-${urlKeyOf(i.name)}`]);
  const kept = new Map();
  if (!noStockx && process.env.STOCKX_STAND_INS !== "off" && keys.length) {
    const rows = await StockxImageCache.findAll({ where: { url_key: keys, image_url: { [Op.ne]: null } }, attributes: ["url_key", "image_url"], raw: true });
    for (const r of rows) kept.set(r.url_key.replace(/^air-/, ""), r.image_url);
  }
  const ours = await photoFinder();
  return Promise.all(
    items.map(async (item) => {
      const tries = [item.image, ours(item), kept.get(urlKeyOf(item.name).replace(/^air-/, ""))].filter(Boolean);
      const slow = new Promise((r) => setTimeout(r, PHOTO_WAIT_MS, null));
      const image = await Promise.race([slow, (async () => {
        for (const url of tries) if (await loads(url)) return url;
        return null;
      })()]);
      return { ...item, image };
    }),
  );
};

const lookFor = async (store, q, { noStockx = false } = {}) => {
  const { items, ...how } = findShoes(await indexFor(store), q, 60);
  const shown = items.filter((i) => !i.line).slice(0, SHOWN);
  // They all match: ones with a photo first
  const ready = (await withPhotos(shown, noStockx)).sort((a, b) => !!b.image - !!a.image);
  return {
    ...how,
    items: ready.map(({ sizes, card_kinds, product_id, name, brand, category, sku, image, price, of }) => ({
      product_id, name, brand, category, sku, image, price, of, sizes: [...sizes].slice(0, 40), ...(card_kinds && { card_kinds: [...card_kinds] }),
    })),
  };
};

module.exports = { lookFor };

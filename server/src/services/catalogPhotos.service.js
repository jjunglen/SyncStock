const { randomUUID } = require("crypto");
const { sequelize, Inventory } = require("../models/index.js");
const { headers, base, isConfigured } = require("./sellPhotos.service.js");
const { catalogEntry, skuKey } = require("../utils/catalogShoe.js");
const { alignShoe } = require("../utils/alignShoe.js");
const { titleKey } = require("../utils/skuMatch.js");

// Our own copy of each brand new shoe's first photo, lined up to match the
// others (utils/alignShoe.js). Shopify deletes a product's
// photos when the store deletes it, as the Laboratory does with each pair
// it sells, so a sold-out shoe was left with no picture.
//
// Only stores that agreed to share their photos add to it; every store's
// shoppers can see them. It holds a shoe's name, style code, brand and
// photo. Prices, stock and sales are never in it: those stay with the store
// they came from.
//
// Railway / server .env (with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY,
// sellPhotos.service.js):
//   CATALOG_PHOTO_STORES — subdomains that share their photos, separated by
//                          commas. Off when empty.
const BUCKET = "catalog-photos";
const MAX_BYTES = 15 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const TTL_MS = 60 * 60 * 1000;

const sharing = () => (process.env.CATALOG_PHOTO_STORES || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const isOn = () => sharing().length > 0 && isConfigured();
const shares = (store) => isOn() && sharing().includes(String(store.subdomain).toLowerCase());

const publicUrl = (path) => `${base()}/storage/v1/object/public/${BUCKET}/${path}`;
// Is this address one of our own saved photos?
const isCatalogPhoto = (url) => isConfigured() && String(url || "").startsWith(publicUrl(""));

const createBucket = async () => {
  const res = await fetch(`${base()}/storage/v1/bucket`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 1024 * 1024, allowed_mime_types: ["image/webp"] }),
  });
  const said = res.ok ? "" : await res.text();
  if (!res.ok && !/already exists|duplicate/i.test(said)) throw new Error(`Couldn't make the photo storage (${res.status}): ${said.slice(0, 200)}`);
};

const upload = async (path, body) => {
  const res = await fetch(`${base()}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: headers({ "Content-Type": "image/webp", "cache-control": "max-age=31536000" }),
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`upload failed (${res.status})`);
};

const removeFiles = async (paths) => {
  for (let i = 0; i < paths.length; i += 100) {
    const res = await fetch(`${base()}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }),
    });
    if (!res.ok && res.status !== 404) throw new Error(`photo delete failed (${res.status})`);
  }
};

// The store's photo, from Shopify's image servers only, lined up with the rest
const smallCopy = async (from) => {
  const url = new URL(from);
  if (url.protocol !== "https:" || url.hostname !== "cdn.shopify.com") throw new Error("not a Shopify photo");
  url.searchParams.set("width", "1000");
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`photo didn't load (${res.status})`);
  if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error("photo too big");
  return alignShoe(Buffer.from(await res.arrayBuffer()));
};

// The SKUs that have a photo, kept in memory so one that's saved is skipped
// straight away. Read from the table once, then added to as photos are saved.
let known = null;
const savedSkus = async () => {
  known ??= new Set((await sequelize.query(`SELECT sku_key FROM catalog_photos`, { type: "SELECT" })).map((r) => r.sku_key));
  return known;
};

// One photo per SKU: the first one is kept, and a SKU that has one is
// skipped before anything is downloaded
const save = async (store, entry) => {
  const skus = await savedSkus();
  if (skus.has(entry.key)) return false;
  const path = `${randomUUID()}.webp`;
  await upload(path, await smallCopy(entry.from));
  const kept = await sequelize.query(
    `INSERT INTO catalog_photos (sku_key, store_id, name, sku, brand, storage_path)
     VALUES (:key, :store, :name, :sku, :brand, :path)
     ON CONFLICT (sku_key) DO NOTHING
     RETURNING sku_key`,
    { replacements: { key: entry.key, store: store.id, name: entry.name, sku: entry.sku, brand: entry.brand, path }, type: "SELECT" },
  );
  skus.add(entry.key);
  // Another copy got there first: this one isn't used by anything
  if (!kept.length) await removeFiles([path]);
  return kept.length > 0;
};

// Saved one after another: a bulk edit in Shopify sends hundreds of
// products at once
let line = Promise.resolve();
const inLine = (job) => {
  const done = line.then(job);
  line = done.catch(() => {});
  return done;
};

// After a product is saved (webhook.controller.js). Never holds up or
// breaks an alert: a photo that couldn't be saved is tried again tonight.
const keepPhoto = (store, productId) => {
  if (!shares(store)) return;
  inLine(async () => {
    const entry = catalogEntry(await Inventory.findAll({ where: { store_id: store.id, shopify_product_id: String(productId) }, raw: true }));
    if (entry) await save(store, entry);
  }).catch((error) => console.error(`Catalog photo for product ${productId}:`, error.message));
};

// Nightly, and the first time: every new shoe in stock without a photo yet
const keepStorePhotos = async (store) => {
  const result = { saved: 0, failed: 0 };
  if (!shares(store)) return result;
  const rows = await Inventory.findAll({ where: { store_id: store.id, category: "sneakers" }, raw: true });
  const products = new Map();
  for (const r of rows) products.set(r.shopify_product_id, [...(products.get(r.shopify_product_id) || []), r]);
  const have = await savedSkus();
  const todo = new Map();
  for (const list of products.values()) {
    const entry = catalogEntry(list);
    if (entry && !have.has(entry.key) && !todo.has(entry.key)) todo.set(entry.key, entry);
  }
  for (const entry of todo.values()) {
    try {
      if (await inLine(() => save(store, entry))) result.saved++;
    } catch (error) {
      result.failed++;
      console.error(`Catalog photo for ${entry.name}:`, error.message);
    }
  }
  return result;
};

// Every saved shoe, read at most once an hour. An empty list when it's off
// or can't be read: pages then work as they did without it.
let cache = null;
const catalogShoes = async () => {
  if (!isOn()) return [];
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  try {
    const rows = await sequelize.query(`SELECT sku_key, name, sku, brand, storage_path FROM catalog_photos`, { type: "SELECT" });
    cache = { at: Date.now(), list: rows.map((r) => ({ key: r.sku_key, name: r.name, sku: r.sku || "", brand: r.brand || "", image: publicUrl(r.storage_path) })) };
    return cache.list;
  } catch (error) {
    console.error("Catalog photos:", error.message);
    return cache?.list || [];
  }
};

// ({ sku, name }) → our photo of that shoe, or null
const photoFinder = async () => {
  const byKey = new Map();
  const byName = new Map();
  for (const s of await catalogShoes()) {
    byKey.set(s.key, s.image);
    byName.set(titleKey(s.name), s.image);
  }
  return ({ sku, name }) => byKey.get(skuKey(sku)) || byName.get(titleKey(name)) || null;
};

// The store is leaving SyncStock and its data is being deleted
// (storeData.service.js); its rows go with the store's own
const removeStorePhotos = async (store) => {
  if (!isOn()) return;
  const rows = await sequelize.query(`DELETE FROM catalog_photos WHERE store_id = :id RETURNING storage_path`, { replacements: { id: store.id }, type: "SELECT" });
  cache = null;
  known = null;
  await removeFiles(rows.map((r) => r.storage_path));
};

module.exports = { keepPhoto, keepStorePhotos, catalogShoes, photoFinder, isCatalogPhoto, createBucket, removeStorePhotos, smallCopy };

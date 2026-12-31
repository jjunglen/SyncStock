// What the shared photo catalog calls a shoe, and which listings can add
// one. Kept apart from the database so it can be tested
// (services/catalogPhotos.service.js).

// A SKU written the same way every time ("FV5029 006" and "fv5029-006" are
// one shoe), or null when it isn't a real one: it needs a number in it
// ("SNEAKER" isn't a SKU).
const skuKey = (sku) => {
  const code = String(sku || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length >= 6 && /\d{3}/.test(code) ? code.slice(0, 255) : null;
};

// A saved product's rows (one per size) → its catalog entry, or null.
// Brand new sneakers a shopper can see and buy right now: a worn pair's
// photo shows that one pair, and a draft could be something the store hasn't
// announced.
const catalogEntry = (rows) => {
  const row = rows.find((r) => r.category === "sneakers" && r.condition === "brand_new" && r.image_url && r.published === true && Number(r.available) > 0);
  if (!row) return null;
  const key = skuKey(row.sku);
  if (!key) return null;
  return { key, name: row.product_name, sku: row.sku, brand: row.brand || null, from: row.image_url };
};

module.exports = { skuKey, catalogEntry };

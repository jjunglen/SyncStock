const { Store } = require("../models/index.js");

// The store behind a subdomain, kept for a few seconds: nearly every
// request starts by looking it up, and that's a trip to the database before
// anything else can happen. For reading only (GET); anything that changes
// something asks the database. Any change to a store made here empties it,
// so a merchant sees a new setting at once.
const TTL_MS = 10 * 1000;
const MAX_KEPT = 500;
const kept = new Map(); // subdomain → { at, values }
let version = 0; // a lookup that was already under way when a store changed isn't kept

const forgetStores = () => {
  version += 1;
  kept.clear();
};
for (const hook of ["afterSave", "afterUpdate", "afterDestroy", "afterBulkUpdate", "afterBulkDestroy"]) Store.addHook(hook, "forgetStores", forgetStores);

// Each request gets its own copy, so nothing one sets on it reaches another
const copyOf = (values) => Store.build(structuredClone(values), { isNewRecord: false, raw: true });

const storeBySubdomain = async (subdomain, { fresh = false } = {}) => {
  const key = String(subdomain);
  const hit = fresh ? null : kept.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return copyOf(hit.values);
  const started = version;
  const store = await Store.findOne({ where: { subdomain } });
  if (store?.status === "active" && started === version) {
    if (kept.size >= MAX_KEPT) kept.clear();
    kept.set(key, { at: Date.now(), values: structuredClone(store.dataValues) });
  }
  return store;
};

module.exports = { storeBySubdomain, forgetStores };

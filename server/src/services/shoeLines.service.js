const { Op } = require("sequelize");
const { Inventory, SaleHistory } = require("../models/index.js");
const { CATALOG, brandOf, words } = require("../utils/shoeLines.js");

// The shoe lines a store carries, for "Only what I pick":
//   - in stock now: catalog lines (utils/shoeLines.js) its in-stock
//     sneakers match, with each pair's size
//   - sold before: the same lines in its sales history (the CSVs it
//     uploaded, sales_history), with how many sold and when last
//   - mined: lines the catalog doesn't know, found in the names of its
//     in-stock sneakers (sales history also has clothing, so it isn't
//     mined): a phrase in MIN_MINED or more different products, mostly
//     ones no catalog line covers, that isn't a color or filler word
// Built once an hour per store and kept in memory.

const TTL_MS = 60 * 60 * 1000;
const MIN_MINED = 3;
const MAX_MINED = 8;

const FILLER = new Set(
  (
    "nike air jordan adidas originals retro og protro boost sb low mid high sp se qs prm premium womens women wmns mens men " +
    "gs ps td kids youth big little x and the of with edition pack special collection limited v2 v3 shoe shoes sneaker sneakers " +
    "boot boots slide slides sample promo pe exclusive collab collaboration lx lux next nature boys girls toddler infant " +
    "baby preschool grade school"
  ).split(" "),
);
const COLORS = new Set(
  (
    "black white red blue green grey gray pink purple yellow orange brown tan cream beige navy olive sail bone silver gold " +
    "cement fire royal university volt metallic triple panda bred chicago shadow fog smoke multi multicolor light dark pale " +
    "sand mocha khaki burgundy maroon teal mint lilac lavender coral peach ivory off-white wolf cool neutral bright " +
    "cloud chrome camo core stone sundial habanero snow frozen"
  ).split(" "),
);
// Words already in a catalog line or spelling ("balance", "scott")
const CATALOG_WORDS = new Set(CATALOG.flatMap((l) => [l.name, ...l.aliases]).flatMap(words));

const clean = (name) => String(name || "").toLowerCase().replace(/[’'`]/g, "").replace(/é/g, "e");
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phrase = (p) => new RegExp(`(^|[^a-z0-9])${words(p).map(escape).join("[^a-z0-9]+")}($|[^a-z0-9])`);
// Each line's own name and spellings (models and brands are added after:
// a Kobe 6 also counts for Kobe and Nike)
const OWN = CATALOG.map((l) => ({ line: l, regexes: [l.name, ...l.aliases].map(phrase) }));
const PARENT = new Map(CATALOG.map((l) => [l.name, l.parent]));

// Every catalog line this product name counts for
const linesOf = (name) => {
  const text = clean(name);
  const found = new Set();
  for (const { line, regexes } of OWN) {
    if (!regexes.some((r) => r.test(text))) continue;
    found.add(line.name);
    const parent = PARENT.get(line.name);
    if (parent) found.add(parent);
    const brand = brandOf(line.name);
    if (brand) found.add(brand);
  }
  return found;
};

const cache = new Map(); // store id → { at, data }

// names: [{ name, inStock: [item indexes], sold, last, lines }]
const mine = (names) => {
  const grams = new Map(); // phrase → { names, idx, sold, last }
  for (const n of names) {
    const tokens = words(n.name.replace(/\([^)]*\)/g, " "));
    const seen = new Set();
    for (let a = 0; a < tokens.length; a++) {
      for (let k = 1; k <= 2 && a + k <= tokens.length; k++) {
        const part = tokens.slice(a, a + k);
        if (part.some((w) => FILLER.has(w) || COLORS.has(w) || w.length < 3 || /^\d/.test(w))) continue;
        // One word on its own needs 4 letters ("Cut" says little alone)
        if (k === 1 && part[0].length < 4) continue;
        if (part.every((w) => CATALOG_WORDS.has(w))) continue;
        const p = part.join(" ");
        if (seen.has(p)) continue;
        seen.add(p);
        if (!grams.has(p)) grams.set(p, { names: [], idx: [], sold: 0, last: null });
        const g = grams.get(p);
        g.names.push(n);
        g.idx.push(...n.inStock);
        g.sold += n.sold;
        if (n.last && (!g.last || n.last > g.last)) g.last = n.last;
      }
    }
  }
  let found = [...grams]
    .filter(([, g]) => g.names.length >= MIN_MINED)
    // Mostly products no catalog line covers (else it's a colorway
    // nickname of a known line, like "Grinch")
    .filter(([, g]) => g.names.filter((n) => !n.lines.size).length * 2 > g.names.length)
    .map(([p, g]) => ({ phrase: p, ...g }));
  // A two-word phrase on the same products as one of its words wins
  found = found.filter(
    (g) =>
      !found.some((o) => o !== g && o.phrase.includes(" ") && o.phrase.split(" ").includes(g.phrase) && o.names.length === g.names.length),
  );
  const title = (p) => p.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return found
    .sort((a, b) => b.idx.length - a.idx.length || b.sold - a.sold)
    .slice(0, MAX_MINED)
    .map((g) => ({ name: title(g.phrase), idx: g.idx, sold: g.sold, last_sold: g.last }));
};

const build = async (storeId) => {
  const [items, sales] = await Promise.all([
    Inventory.findAll({
      where: { store_id: storeId, category: "sneakers", available: { [Op.gt]: 0 } },
      attributes: ["product_name", "size"],
      raw: true,
    }),
    SaleHistory.findAll({ where: { store_id: storeId }, attributes: ["name", "sold_on"], raw: true }),
  ]);

  // One entry per product name, in stock and sold together
  const names = new Map();
  const entry = (name) => {
    const key = clean(name).trim();
    if (!names.has(key)) names.set(key, { name: String(name), inStock: [], sold: 0, last: null });
    return names.get(key);
  };
  items.forEach((item, i) => entry(item.product_name).inStock.push(i));
  for (const s of sales) {
    if (!s.name) continue;
    const e = entry(s.name);
    e.sold++;
    if (s.sold_on && (!e.last || s.sold_on > e.last)) e.last = s.sold_on;
  }

  const lines = new Map(); // line name → { idx, sold, last }
  for (const n of names.values()) {
    n.lines = linesOf(n.name);
    for (const name of n.lines) {
      if (!lines.has(name)) lines.set(name, { idx: [], sold: 0, last: null });
      const l = lines.get(name);
      l.idx.push(...n.inStock);
      l.sold += n.sold;
      if (n.last && (!l.last || n.last > l.last)) l.last = n.last;
    }
  }
  const catalog = CATALOG.filter((l) => lines.has(l.name)).map((l) => {
    const c = lines.get(l.name);
    return { name: l.name, parent: l.parent, brand: !!l.members, idx: c.idx, sold: c.sold, last_sold: c.last };
  });

  // Past sales by name, for searches that find nothing in stock
  const soldNames = [...names.values()].filter((n) => n.sold).map(({ name, sold, last }) => ({ name, sold, last }));
  const inStock = [...names.values()].filter((n) => n.inStock.length);
  // Every word in its shoe names (in stock and sold), as the store writes
  // it, for "Did you mean" (utils/shoeLines.js correctQuery)
  const vocab = new Map();
  for (const n of names.values()) {
    const seen = new Set();
    for (const raw of n.name.replace(/[’'`]/g, "").split(/[^A-Za-z0-9À-ÿ]+/)) {
      const key = raw.toLowerCase();
      if (key.length < 3 || seen.has(key)) continue;
      seen.add(key);
      const v = vocab.get(key);
      if (v) v.count++;
      // The store's spelling, capitals and all ("JJJJound")
      else vocab.set(key, { display: raw, count: 1 });
    }
  }
  // The catalog's own line names count extra, so a typo lands on a line
  // ("orden" → Jordan) before a rare word
  for (const l of CATALOG) {
    for (const raw of l.name.split(/[^A-Za-z0-9À-ÿ]+/)) {
      const key = raw.toLowerCase();
      if (key.length < 3 || /^\d/.test(key)) continue;
      const v = vocab.get(key);
      if (v) v.count += 1000;
      else vocab.set(key, { display: raw, count: 1000 });
    }
  }
  return { items, catalog, mined: mine(inStock), soldNames, vocab };
};

const storeLines = async (storeId) => {
  const hit = cache.get(storeId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const data = await build(storeId);
  cache.set(storeId, { at: Date.now(), data });
  return data;
};

module.exports = { storeLines, linesOf };

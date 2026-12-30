const { shortSize } = require("../utils/storyDetails.js");
const { catalogLine } = require("../utils/shoeLines.js");
const { linesOf } = require("./shoeLines.service.js");

// Searching and filtering for the merchant's Stories page
// (stories.service.js searchInventory). It works on the store's in-stock
// sizes in memory: shoe models come from names (utils/shoeLines.js), which
// the database can't filter by, and even a big store is a few thousand rows.
//
// filters: { q, category, condition, brand, model, size, days, sort }

const DAY_MS = 24 * 60 * 60 * 1000;
const clean = (s) => String(s || "").toLowerCase().replace(/[’'`]/g, "").normalize("NFD").replace(/\p{M}/gu, "");

// The models a shoe can be picked by: "Jordan 4", "Air Max" and "Air Max
// 95"… but not whole brands, which have their own filter
const modelsOf = (row) =>
  row.category === "sneakers" ? [...linesOf(row.product_name)].filter((name) => !catalogLine(name)?.members) : [];

// Rows from the database, with what the filters look at worked out once
const prepare = (rows) => {
  const since = new Map();
  for (const r of rows) {
    const at = new Date(r.created_at).getTime();
    if (!(since.get(r.shopify_product_id) <= at)) since.set(r.shopify_product_id, at);
  }
  const models = new Map(); // many sizes share a name
  return rows.map((r) => {
    const key = `${r.category}|${r.product_name}`;
    if (!models.has(key)) models.set(key, modelsOf(r));
    return {
      id: r.shopify_product_id,
      text: `${clean(r.product_name)} ${clean(r.sku)}`,
      category: r.category,
      condition: r.condition,
      brand: r.brand,
      models: models.get(key),
      size: shortSize(r.size),
      price: Number(r.price) || 0,
      since: since.get(r.shopify_product_id),
    };
  });
};

// Every word must be in the name or SKU, or be the size ("kobe 9"). A
// number has to be the whole number: "jordan 1" isn't a Jordan 11.
const wordTest = (word) => {
  const number = /^\d+(\.\d+)?$/.test(word) && new RegExp(`(^|[^\\d.])${word.replace(".", "\\.")}($|[^\\d.])`);
  return (r) => r.size.toLowerCase() === word || (number ? number.test(r.text) : r.text.includes(word));
};

const TESTS = {
  category: (v) => (r) => r.category === v,
  // "either" counts as both, as on the shopper site
  condition: (v) => (r) => r.condition === v || r.condition === "either",
  brand: (v) => (r) => r.brand === v,
  model: (v) => (r) => r.models.includes(v),
  size: (v) => (r) => r.size === v,
  days: (v, now) => (r) => r.since <= now - v * DAY_MS,
};

const SORTS = {
  newest: (a, b) => b.since - a.since,
  oldest: (a, b) => a.since - b.since,
  price_low: (a, b) => (a.price || Infinity) - (b.price || Infinity),
  price_high: (a, b) => b.price - a.price,
};

const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const inOrder = (a, b) => {
  const [x, y] = [LETTERS.indexOf(a), LETTERS.indexOf(b)];
  return x >= 0 && y >= 0 ? x - y : a.localeCompare(b, "en", { numeric: true });
};

// What a filter can be set to, with how many products each would show
const options = (rows, valuesOf, order) => {
  const found = new Map();
  for (const r of rows) {
    for (const value of valuesOf(r)) {
      if (!value) continue;
      if (!found.has(value)) found.set(value, new Set());
      found.get(value).add(r.id);
    }
  }
  return [...found].map(([value, ids]) => ({ value, count: ids.size })).sort(order || ((a, b) => inOrder(a.value, b.value)));
};

const filterRows = (rows, filters, now = Date.now()) => {
  const words = clean(filters.q).split(/\s+/).filter((w) => w && w !== "size").slice(0, 8);
  const tests = Object.entries(TESTS)
    .filter(([name]) => filters[name])
    .map(([name, test]) => ({ name, test: test(filters[name], now) }));
  const found = rows.filter((r) => words.every((w) => wordTest(w)(r)));
  const keep = (...except) => found.filter((r) => tests.every((t) => except.includes(t.name) || t.test(r)));

  const products = new Map();
  for (const r of keep()) {
    const p = products.get(r.id);
    if (!p) products.set(r.id, { id: r.id, since: r.since, price: r.price });
    else if (r.price && (!p.price || r.price < p.price)) p.price = r.price;
  }
  const sort = Object.hasOwn(SORTS, filters.sort) ? SORTS[filters.sort] : SORTS.newest;
  return {
    products: [...products.values()].sort((a, b) => sort(a, b) || SORTS.newest(a, b) || (a.id < b.id ? 1 : -1)),
    // Each list ignores its own filter, so another one can be picked; a
    // new brand clears the model, so brands ignore that too
    options: {
      brands: options(keep("brand", "model"), (r) => [r.brand], (a, b) => b.count - a.count || inOrder(a.value, b.value)),
      // Not the brand over again ("Jordan" under Jordan)
      models: options(keep("model"), (r) => r.models).filter((o) => clean(o.value) !== clean(filters.brand)),
      sizes: options(keep("size"), (r) => [r.size]),
    },
  };
};

module.exports = { prepare, filterRows };

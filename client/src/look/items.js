import { HOT, plain } from "./engine.js";

// Turns the server's slim list (server catalog.controller.js) into the
// items the new look works with.

const CLOTHING_ORDER = ["XXS", "XS", "S", "S/M", "M", "L", "L/XL", "XL", "XXL", "XXXL", "OS"];

// "9.5M/11W" → 9.5 (men's). Kids' ("7C", "3Y", "13K") and odd ones: null
export const mensOf = (size) => {
  const m = /^(\d{1,2}(?:\.5)?)M\b/.exec(size || "");
  return m ? +m[1] : null;
};
// Everything that isn't shoes or clothing goes by its aisle: "a:Lighting"
export const kindOf = (category, size, aisle) => (category === "clothing" ? "cloth" : category === "sneakers" ? (/^\d{1,2}(?:\.5)?[CYK]$/.test(size || "") ? "kid" : "shoe") : `a:${aisle || MORE}`);
export const MORE = "More";
export const isAisle = (kind) => String(kind || "").startsWith("a:");

// What the store sells, as the shopper picks it: shoes, kids, clothing,
// then its aisles, biggest first
const NAMED = [["shoe", "Shoes"], ["kid", "Kids"], ["cloth", "Clothing"]];
export const kindsOf = (items) => {
  const n = new Map();
  for (const i of items) n.set(i.kind, (n.get(i.kind) || 0) + 1);
  const aisles = [...n.keys()].filter(isAisle).sort((a, b) => (a === `a:${MORE}`) - (b === `a:${MORE}`) || n.get(b) - n.get(a) || a.localeCompare(b));
  return [...NAMED.filter(([k]) => n.has(k)), ...aisles.map((k) => [k, k.slice(2)])];
};
export const kindName = (kind) => (isAisle(kind) ? kind.slice(2) : NAMED.find(([k]) => k === kind)?.[1] || "");

// The size as a shopper says it: "9.5", or "11" in women's
export const sizeLabel = (size, women = false) => {
  const m = mensOf(size);
  return m === null ? size || "One size" : String(women ? m + 1.5 : m);
};
// On a card: "9M / 10.5W", theirs first. Kids' and clothing: "Size 5Y"
export const cardSize = (size, women = false) => {
  const m = mensOf(size);
  // "Small" is a size; "30 x 40 in" or "Walnut" speaks for itself
  if (m === null) return /^[\dA-Z/.]{1,5}$/.test(size) ? `Size ${size}` : size;
  return women ? `${m + 1.5}W / ${m}M` : `${m}M / ${m + 1.5}W`;
};
// Small to big: toddlers (C), kids (K), youth (Y), then men's numbers
export const sizeOrder = (size) => {
  const m = mensOf(size);
  if (m !== null) return m;
  const kid = /^(\d{1,2}(?:\.5)?)([CYK])$/.exec(size || "");
  if (kid) return +kid[1] + (kid[2] === "Y" ? 13 : 0);
  const i = CLOTHING_ORDER.indexOf(size);
  return i >= 0 ? i : 50 + (parseFloat(size) || 0);
};

// Every way a store types a men's size, as the one on the size chart, so a
// slip ("8.5M/10M") lands with the other 8.5s
const onChart = (size) => {
  const m = mensOf(size);
  return m === null ? size : `${m}M/${m + 1.5}W`;
};

export const readCatalog = ({ start, items }) =>
  together(items.map(([id, productId, name, brand, category, typed, price, cond, at, photos, sku, says, deal, aisle, graded]) => {
    const size = onChart(typed);
    // A price above the market isn't a deal, however close
    const market = deal && Math.round(price) <= deal[1] ? deal[1] : 0;
    return {
      id,
      name,
      brand,
      category,
      kind: kindOf(category, size, aisle),
      size,
      mens: mensOf(size),
      label: sizeLabel(size),
      order: sizeOrder(size),
      price: Math.round(price),
      cond,
      at: at * 60000,
      photos: photos.map((p) => (p[0] === "~" ? start + p.slice(1) : p)),
      sku,
      // A "Size: 9.5M/11W |" line repeats the size shown above it
      says: says.replace(/^\s*size\s*:[^\n|]*\|?\s*/i, "").trim(),
      market,
      marketFrom: deal ? deal[0] : null,
      off: market && price <= market * HOT ? Math.round(market - price) : 0,
      // A trading card: raw, sealed, or graded by whom and how high
      ...(graded && { card: true, is_graded: !!graded[0], grading_company: graded[1] || null, grade: graded[2] || null }),
      // What a search looks through. The SKU without its dash too: "FV5029141"
      text: plain(`${name} ${brand} ${sku} ${aisle || ""}${/[^a-z0-9]/i.test(sku) ? ` ${sku.replace(/[^a-z0-9]/gi, "")}` : ""}`),
      // The same names the rest of the site uses (cart, share, alerts)
      product_name: name,
      shopify_product_id: productId,
      image_url: photos[0] ? (photos[0][0] === "~" ? start + photos[0].slice(1) : photos[0]) : null,
      condition: cond,
    };
  }));

// A lamp in three colors is one product with three options, not three
// cards. Shoes and clothing stay one card per size: each is its own pair.
// An aisle with only a product or two goes under More.
const MIN_IN_AISLE = 3;
function together(list) {
  const out = [];
  const by = new Map();
  for (const i of list) {
    // Each copy of a card is its own: a PSA 10 isn't the raw one
    if (i.card) {
      out.push(i);
      continue;
    }
    const first = isAisle(i.kind) && by.get(i.shopify_product_id);
    if (first) {
      first.options.push(i);
      if (i.at > first.at) first.at = i.at;
      continue;
    }
    if (isAisle(i.kind)) {
      i.options = [{ ...i }];
      by.set(i.shopify_product_id, i);
    }
    out.push(i);
  }
  const n = new Map();
  for (const i of by.values()) n.set(i.kind, (n.get(i.kind) || 0) + 1);
  for (const i of by.values()) {
    if (n.get(i.kind) < MIN_IN_AISLE) i.kind = `a:${MORE}`;
    const { options } = i;
    if (options.length < 2) {
      i.options = null;
      continue;
    }
    options.sort((a, b) => a.size.localeCompare(b.size, "en", { numeric: true }));
    const low = options.reduce((a, o) => (o.price < a.price ? o : a));
    i.from = options.some((o) => o.price !== low.price);
    Object.assign(i, { id: low.id, price: low.price, size: "", label: "", mens: null, market: 0, marketFrom: null, off: 0, text: plain(`${i.text} ${options.map((o) => `${o.sku} ${o.size}`).join(" ")}`) });
  }
  return out;
}

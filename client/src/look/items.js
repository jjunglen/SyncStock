import { HOT, plain } from "./engine.js";

// Turns the server's slim list (server catalog.controller.js) into the
// items the new look works with.

const CLOTHING_ORDER = ["XXS", "XS", "S", "S/M", "M", "L", "L/XL", "XL", "XXL", "XXXL", "OS"];

// "9.5M/11W" → 9.5 (men's). Kids' ("7C", "3Y", "13K") and odd ones: null
export const mensOf = (size) => {
  const m = /^(\d{1,2}(?:\.5)?)M\b/.exec(size || "");
  return m ? +m[1] : null;
};
export const kindOf = (category, size) => (category === "clothing" ? "cloth" : category === "sneakers" ? (/^\d{1,2}(?:\.5)?[CYK]$/.test(size || "") ? "kid" : "shoe") : "other");

// The size as a shopper says it: "9.5", or "11" in women's
export const sizeLabel = (size, women = false) => {
  const m = mensOf(size);
  return m === null ? size || "One size" : String(women ? m + 1.5 : m);
};
// On a card: "9M / 10.5W", theirs first. Kids' and clothing: "Size 5Y"
export const cardSize = (size, women = false) => {
  const m = mensOf(size);
  if (m === null) return `Size ${size}`;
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
  items.map(([id, productId, name, brand, category, typed, price, cond, at, photos, sku, says, deal]) => {
    const size = onChart(typed);
    const market = deal ? deal[1] : 0;
    return {
      id,
      name,
      brand,
      category,
      kind: kindOf(category, size),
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
      // What a search looks through
      text: plain(`${name} ${brand} ${sku}`),
      // The same names the rest of the site uses (cart, share, alerts)
      product_name: name,
      shopify_product_id: productId,
      image_url: photos[0] ? (photos[0][0] === "~" ? start + photos[0].slice(1) : photos[0]) : null,
      condition: cond,
    };
  });

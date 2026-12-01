const fetch = require("node-fetch");
const { getAccessToken, STOCKX_BASE_URL } = require("./stockx.service.js");

// Bulk offers: what a posted pair goes for on StockX (its lowest ask in the
// post's size), shown to the bulk buyers with a link to the shoe. Looked up
// when the store posts or edits a pair, and again when it's older than
// STALE_MS and a buyer opens their Offers tab. Never throws: a failed
// lookup leaves the price as it was.

const STALE_MS = 12 * 60 * 60 * 1000;
const GAP_MS = 1000;
let lastCall = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A paced GET to the StockX API (one shared key for every store)
const stockx = async (path) => {
  const since = Date.now() - lastCall;
  if (since < GAP_MS) await wait(GAP_MS - since);
  lastCall = Date.now();
  const token = await getAccessToken();
  const resp = await fetch(`${STOCKX_BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "x-api-key": process.env.STOCKX_API_KEY },
  });
  if (!resp.ok) throw new Error(`StockX ${resp.status} on ${path.split("?")[0]}`);
  return resp.json();
};

// The post's size as StockX writes it: "10" → men's 10, "8W" → women's 8,
// "5Y" / "5GS" → kids' 5. Nothing for "Mixed" (no single price).
const wantedSize = (size) => {
  const text = String(size || "").toUpperCase();
  const n = parseFloat(text.match(/\d+(\.\d+)?/)?.[0]);
  if (!Number.isFinite(n)) return null;
  const type = /W\b|WMNS|WOMEN/.test(text) ? "us w" : /\d\s*(Y|GS|PS|TD|C)\b/.test(text) ? "us y" : "us m";
  return { type, n };
};

const variantSize = (variant) => {
  const conv = variant.sizeChart?.defaultConversion;
  const n = parseFloat(String(conv?.size ?? variant.variantValue).replace(/[^\d.]/g, ""));
  return { type: conv?.type || "us m", n };
};

// The lowest ask in the post's size, or null (no such size, or no asks)
const lowestAsk = async (productId, size) => {
  const want = wantedSize(size);
  if (!want) return null;
  const variants = await stockx(`/catalog/products/${productId}/variants`);
  const variant = (variants || []).find((v) => {
    const { type, n } = variantSize(v);
    return n === want.n && type === want.type;
  });
  if (!variant) return null;
  const market = await stockx(`/catalog/products/${productId}/market-data?currencyCode=USD`);
  const m = (market || []).find((x) => x.variantId === variant.variantId);
  const ask = m?.standardMarketData?.lowestAsk ?? m?.lowestAskAmount;
  return ask != null && Number(ask) > 0 ? Number(ask) : null;
};

// Looks the price up and saves it on the post
const refreshMarket = async (listing) => {
  if (!listing?.stockx_product_id || !process.env.STOCKX_API_KEY) return listing;
  try {
    const price = await lowestAsk(listing.stockx_product_id, listing.size);
    await listing.update({ market_price: price, market_checked_at: new Date() });
  } catch (error) {
    console.error("Bulk StockX price error:", error.message);
  }
  return listing;
};

const isStale = (listing) =>
  !!listing.stockx_product_id && (!listing.market_checked_at || Date.now() - new Date(listing.market_checked_at) > STALE_MS);

// Old prices, refreshed one after another in the background (the buyer's
// page doesn't wait; they see the new price next time)
let refreshing = false;
const refreshStale = (listings) => {
  const stale = listings.filter(isStale);
  if (!stale.length || refreshing) return;
  refreshing = true;
  (async () => {
    for (const listing of stale) await refreshMarket(listing);
  })().finally(() => {
    refreshing = false;
  });
};

const stockxUrl = (urlKey) => (urlKey ? `https://stockx.com/${encodeURIComponent(urlKey)}` : null);

module.exports = { refreshMarket, refreshStale, stockxUrl };

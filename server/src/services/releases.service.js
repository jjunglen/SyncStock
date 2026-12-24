const { searchStockX } = require("./stockx.service.js");
const { withStorePhotos } = require("./stockxImages.service.js");
const { enabledCategories } = require("../utils/storeSettings.js");

// Alerts → Upcoming: shoes coming out in the next two months, and the
// ones from the last 30 days ("Just released"), from StockX.
// Its search can't sort by date, but it names a new pair with its year
// ("Jordan 14 Retro Chartreuse (2027)"), so searching the year finds them.
// One list for every store, looked up twice a day.
// The tab stays hidden until STOCKX_RELEASES=on.
const TTL_MS = 12 * 60 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;
const PAGE = 50;
const MAX = 80;
const GAP_MS = 1100; // StockX allows about one search a second
const BRANDS = ["Jordan", "Nike", "", "adidas", "New Balance"];
const ALSO = ["Jordan Retro", "Nike Kobe"]; // recent pairs named without a year
const BACK_MS = 30 * 24 * 60 * 60 * 1000;
const AHEAD_MS = 62 * 24 * 60 * 60 * 1000;

const on = () => process.env.STOCKX_RELEASES === "on" && !!process.env.STOCKX_API_KEY;

// Today where the day ends last (the US west coast), as 2027-01-16
const today = (now = Date.now()) => new Date(now - 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !Number.isNaN(Date.parse(d));

// StockX products → what the tab shows, by date. Kept apart from the
// lookups so it can be tested.
const upcoming = (products, now = Date.now()) => {
  const from = today(now - BACK_MS);
  const until = today(now + AHEAD_MS);
  const seen = new Set();
  return products
    .filter((p) => {
      const date = p.productAttributes?.releaseDate;
      if (p.productType !== "sneakers" || !p.title || !isDate(date) || date < from || date > until) return false;
      // Preschool and toddler sizes aren't in the size chart
      if (/\((PS|TD|I)\)/.test(p.title) || seen.has(p.productId)) return false;
      seen.add(p.productId);
      return true;
    })
    .sort((a, b) => a.productAttributes.releaseDate.localeCompare(b.productAttributes.releaseDate) || a.title.localeCompare(b.title))
    .slice(0, MAX)
    .map((p) => ({
      name: p.title,
      brand: p.brand || "",
      sku: p.styleId || "",
      image: p.image_url || null,
      date: p.productAttributes.releaseDate,
      retail: Math.round(Number(p.productAttributes.retailPrice)) || null,
      stockx_product_id: p.productId,
      stockx_url_key: p.urlKey || null,
    }));
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lookUp = async () => {
  const year = Number(today().slice(0, 4));
  const found = [];
  let failed = 0;
  const asks = [...[year, year + 1].flatMap((y) => BRANDS.map((b) => `${b} ${y}`.trim())), ...ALSO];
  for (const [i, q] of asks.entries()) {
    if (i) await wait(GAP_MS);
    try {
      // Only the ones it will show get their photo looked for
      found.push(...(await searchStockX(q, PAGE, (p) => upcoming([p]).length > 0)));
    } catch (error) {
      failed += 1;
      console.error(`Upcoming releases, "${q}":`, error.message);
    }
  }
  if (failed === asks.length) throw new Error("StockX didn't answer");
  return upcoming(found);
};

let kept = { at: 0, list: null };
let looking = null;
const refresh = () => {
  looking ||= lookUp()
    .then((list) => {
      kept = { at: Date.now(), list };
    })
    .catch((error) => {
      console.error("Upcoming releases:", error.message);
      // What it had, asked again in a while
      kept = { at: Date.now() - TTL_MS + RETRY_MS, list: kept.list };
    })
    .finally(() => {
      looking = null;
    });
  return looking;
};

// For one store: { off } when there's no such tab, { building } while the
// first list is made, or { items }
const releasesFor = async (store) => {
  const fold = store.categoryFold || [];
  if (!on() || !enabledCategories(store).includes("sneakers") || fold.includes("sneakers")) return { off: true, items: [] };
  if (Date.now() - kept.at > TTL_MS) refresh();
  if (!kept.list) return looking ? { building: true, items: [] } : { items: [] };
  const from = today(Date.now() - BACK_MS);
  const items = kept.list.filter((x) => x.date >= from);
  // The store's own photo of a pair, where StockX has none
  const photos = await withStorePhotos(items.map((x) => ({ styleId: x.sku, image_url: x.image })), store).catch(() => null);
  return { items: photos ? items.map((x, i) => ({ ...x, image: photos[i].image_url })) : items };
};

module.exports = { releasesFor, refreshReleases: () => (on() ? refresh() : null), upcoming, today };

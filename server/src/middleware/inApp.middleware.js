const { photoFinder } = require("../services/catalogPhotos.service.js");

// The iPhone app runs on the stores' own data: no StockX search, prices,
// release dates or photos. The website isn't touched.
// STOCKX_IN_APP=on (Railway) adds it to the app, no new build.
//
// The app shows the store's own site, and says who it is on every request:
// mobile/capacitor.config.json adds "SyncStockApp/1.0" to the browser's name.
const inApp = (req) => /\bSyncStockApp\//.test(req.headers["user-agent"] || "");
const noStockx = (req) => inApp(req) && process.env.STOCKX_IN_APP !== "on";

const THEIRS = /^https?:\/\/([a-z0-9-]+\.)*stockx\.com\//i;

// An answer with StockX's photos and details taken out. An alert or a
// notification saved from the website can hold their photo: our own photo
// of that shoe goes in its place, or none, and the app draws its shoe icon.
const withoutStockx = (value, ours) => {
  if (Array.isArray(value)) return value.filter((v) => !(typeof v === "string" && THEIRS.test(v))).map((v) => withoutStockx(v, ours));
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "string" && THEIRS.test(v)) out[key] = ours({ sku: value.sku || value.style_code || value.styleId, name: value.product_name || value.name || value.title });
    else if (key === "stockx") out[key] = null;
    else out[key] = withoutStockx(v, ours);
  }
  return out;
};

// Every answer the app gets, whatever sent it
const appWithoutStockx = async (req, res, next) => {
  if (!noStockx(req)) return next();
  const ours = await photoFinder();
  const { json } = res;
  // Through JSON first: a database row or a date isn't a plain object
  res.json = function (body) {
    return json.call(this, withoutStockx(JSON.parse(JSON.stringify(body ?? null)), ours));
  };
  return next();
};

module.exports = { noStockx, withoutStockx, appWithoutStockx };

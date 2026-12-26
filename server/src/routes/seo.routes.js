const express = require("express");
const { fn, col } = require("sequelize");
const { Store, Inventory } = require("../models/index.js");
const { listable } = require("../controllers/inventory.controller.js");
const { productPath } = require("../utils/productPath.js");
const { shopperVisible } = require("../services/channel.service.js");
const { price: money } = require("../utils/money.js");

const router = express.Router();

// Each store's robots.txt and product sitemap. The store sites
// (<store>.syncstock.io) are served by Vercel, which forwards
// /robots.txt and /sitemap-products.xml here with ?store=<subdomain>
// (client/vercel.json). www.syncstock.io keeps its own static files.

const MAX_URLS = 45000; // a sitemap holds at most 50,000

const findStore = async (subdomain) => {
  const sub = String(subdomain || "").toLowerCase();
  if (!/^[a-z0-9-]{1,63}$/.test(sub)) return null;
  const store = await Store.findOne({ where: { subdomain: sub } });
  if (!store || store.status !== "active" || store.uninstalled_at || store.onboarding_step !== "complete") return null;
  return store;
};

const xmlEscape = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);

// GET /api/seo/robots.txt?store=laboratory
router.get("/robots.txt", async (req, res) => {
  try {
    const store = await findStore(req.query.store);
    res.type("text/plain");
    res.set("Cache-Control", "public, max-age=3600");
    // Not a live store: keep search engines out
    if (!store) return res.send("User-agent: *\nDisallow: /\n");
    // The merchant turned search off: crawlers may still visit, so they
    // see each page's noindex and drop pages already listed, but there's
    // no sitemap to find more
    if (store.search_indexing === false) return res.send("User-agent: *\nAllow: /\n");
    const site = `https://${store.subdomain}.syncstock.io`;
    return res.send(
      [
        "User-agent: *",
        "Allow: /",
        // Sign-in and signed-in pages: nothing to index there
        "Disallow: /store/",
        "Disallow: /onboarding",
        "",
        `Sitemap: ${site}/sitemap-products.xml`,
        "",
      ].join("\n"),
    );
  } catch (error) {
    console.error("Store robots.txt error:", error.message);
    return res.status(500).type("text/plain").send("");
  }
});

// GET /api/seo/sitemap.xml?store=laboratory — the store's home page,
// Browse, and a page for every in-stock product
router.get("/sitemap.xml", async (req, res) => {
  try {
    const store = await findStore(req.query.store);
    if (!store || store.search_indexing === false) return res.status(404).type("text/plain").send("Store not found");
    const site = `https://${store.subdomain}.syncstock.io`;

    const products = await Inventory.findAll({
      where: listable(store),
      attributes: [
        "shopify_product_id",
        [fn("MAX", col("product_name")), "name"],
        [fn("MAX", col("created_at")), "lastmod"],
      ],
      group: ["shopify_product_id"],
      order: [[fn("MAX", col("created_at")), "DESC"]],
      limit: MAX_URLS,
      raw: true,
    });

    // Each category's Browse page, in Browse's order. The first one is
    // plain /browse (that's what /browse shows), so it isn't listed twice.
    const categoryRows = await Inventory.findAll({
      where: listable(store),
      attributes: ["category", [fn("MAX", col("created_at")), "lastmod"]],
      group: ["category"],
      raw: true,
    });
    const order = Inventory.getAttributes().category.values;
    const categories = categoryRows.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));

    const url = (loc, lastmod) =>
      `  <url><loc>${xmlEscape(loc)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : ""}</url>`;
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      url(`${site}/`),
      url(`${site}/browse`, products[0]?.lastmod),
      ...categories.slice(1).map((c) => url(`${site}/browse?category=${encodeURIComponent(c.category)}`, c.lastmod)),
      ...products.map((p) => url(site + productPath(p.shopify_product_id, p.name), p.lastmod)),
      "</urlset>",
      "",
    ].join("\n");

    res.type("application/xml");
    res.set("Cache-Control", "public, max-age=3600");
    return res.send(xml);
  } catch (error) {
    console.error("Store sitemap error:", error.message);
    return res.status(500).type("text/plain").send("Sitemap unavailable");
  }
});

const htmlEscape = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&#39;", '"': "&quot;" })[c]);

// The picture for a link to the store itself: its logo on a square tile, or
// without a logo its newest product. Never SyncStock's own.
const storeImage = async (store) => {
  if (store.logo_updated_at) return `${process.env.BACKEND_URL}/api/store/app-icon/${store.id}/512.png?v=${new Date(store.logo_updated_at).getTime()}`;
  const newest = await Inventory.findOne({ where: listable(store), attributes: ["image_url"], order: [["created_at", "DESC"]] }).catch(() => null);
  return newest?.image_url || null;
};

// GET /api/seo/preview?store=laboratory&slug=8123456789-jordan-13
// The link preview for a shared product (photo, name, price), or with no
// slug for the store itself (its name and logo), in Messages, WhatsApp,
// Instagram, X and so on. The store sites are one page app, so
// their product tags only exist once the page runs; preview bots don't run
// it. Vercel sends just those bots here (client/vercel.json); people
// always get the real page.
router.get("/preview", async (req, res) => {
  const store = await findStore(req.query.store).catch(() => null);
  const id = String(req.query.slug || "").match(/^(\d{1,20})(?:-|$)/)?.[1];
  let item = null;
  if (store && id) {
    item = await Inventory.findOne({
      where: { store_id: store.id, shopify_product_id: id, ...shopperVisible(store) },
      order: [["available", "DESC"]],
    }).catch(() => null);
  }
  const site = store ? `https://${store.subdomain}.syncstock.io` : "https://www.syncstock.io";
  const url = item ? site + productPath(item.shopify_product_id, item.product_name) : site + "/";
  const price = item?.price ? ` · ${money(store, parseFloat(item.price).toFixed(0))}` : "";
  const title = item ? `${item.product_name}${price}` : store?.name || "SyncStock";
  const description = item
    ? `${item.available > 0 ? "In stock" : "Sold out"} at ${store.name}. Get an alert when ${["sneakers", "clothing"].includes(item.category) ? "your size is" : "it's"} back.`
    : store
      ? "See what's in stock and get an alert the moment what you want is back."
      : "Restock alerts for sneaker, streetwear and trading card stores.";
  const image = item ? item.image_url : store ? await storeImage(store) : null;
  const tags = [
    ["og:type", item ? "product" : "website"],
    ["og:site_name", store?.name || "SyncStock"],
    ["og:title", title],
    ["og:description", description],
    ["og:url", url],
    ...(image ? [["og:image", image]] : []),
  ];
  res.set("Cache-Control", "public, max-age=600");
  return res.type("html").send(
    [
      "<!doctype html>",
      '<html lang="en"><head><meta charset="utf-8">',
      `<title>${htmlEscape(title)}</title>`,
      `<meta name="description" content="${htmlEscape(description)}">`,
      ...tags.map(([k, v]) => `<meta property="${k}" content="${htmlEscape(v)}">`),
      `<meta name="twitter:card" content="${item && image ? "summary_large_image" : "summary"}">`,
      `<meta name="twitter:title" content="${htmlEscape(title)}">`,
      `<meta name="twitter:description" content="${htmlEscape(description)}">`,
      ...(image ? [`<meta name="twitter:image" content="${htmlEscape(image)}">`] : []),
      `<link rel="canonical" href="${htmlEscape(url)}">`,
      "</head><body>",
      `<p><a href="${htmlEscape(url)}">${htmlEscape(title)}</a></p>`,
      "</body></html>",
    ].join("\n"),
  );
});

module.exports = router;

const { Op } = require("sequelize");
const { Store } = require("../models/index.js");
const { REF_COOKIE, WEBSITE_SOURCES, IN_STORE_SOURCE, refCookieOptions } = require("../utils/signupSource.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");

// Links that open a store's shopper site and remember where the shopper
// came from.

// GET /api/store/go?shop=x.myshopify.com&src=banner|floating — the
// "Restock alerts" blocks on a merchant's own Shopify site link here.
// Finds the store from its Shopify domain (so the blocks need no setup),
// counts the click, remembers where the shopper came from for 30 days
// (so a signup is credited to the website), and opens the store's
// SyncStock site. Unknown or offline stores go to syncstock.io.
const goToStore = async (req, res) => {
  try {
    const shop = String(req.query.shop || "").toLowerCase();
    const store = shop.endsWith(".myshopify.com")
      ? await Store.findOne({ where: { shopify_domain: shop } })
      : null;
    if (!store || store.status !== "active") return res.redirect(process.env.FRONTEND_URL);

    const source = `shopify_${req.query.src}`;
    if (WEBSITE_SOURCES.includes(source)) {
      res.cookie(REF_COOKIE, source, refCookieOptions());
      await store.increment("widget_clicks");
    }
    return res.redirect(`${storeBaseUrl(store)}/`);
  } catch (error) {
    console.error("Store go-link error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

// GET /api/store/qr/:subdomain — the in-store QR sign (Store settings →
// In-store sign) links here. Remembers the shopper came from the store for
// 30 days (so their signup counts as "In store" on the dashboard) and
// opens the store's sign-up page; once in, they land on Browse
// inventory. Unknown or offline stores go to syncstock.io.
const scanInStore = async (req, res) => {
  try {
    const subdomain = String(req.params.subdomain || "").toLowerCase();
    const valid = /^[a-z0-9-]{1,63}$/.test(subdomain);
    // Signs printed before the store's subdomain changed still work
    const store = valid
      ? (await Store.findOne({ where: { subdomain } })) ||
        (await Store.findOne({ where: { former_subdomains: { [Op.contains]: [subdomain] } } }))
      : null;
    if (!store || store.status !== "active") return res.redirect(process.env.FRONTEND_URL);

    res.cookie(REF_COOKIE, IN_STORE_SOURCE, refCookieOptions());
    const params = new URLSearchParams({ from: "instore", redirect: "/store/dashboard?tab=browse" });
    return res.redirect(`${storeBaseUrl(store)}/store/signup?${params.toString()}`);
  } catch (error) {
    console.error("In-store QR link error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

module.exports = { goToStore, scanInStore };

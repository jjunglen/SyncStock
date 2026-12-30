const { AlertClick, Inventory, Store, StoryLink, User } = require("../models/index.js");
const { isBot } = require("../utils/visitor.js");
const { isTeam } = require("../utils/team.js");
const { PROBE_CODE, PROBE_REPLY } = require("../services/storyLink.service.js");

// GET /s/:code — a tap on an Instagram story's link
// (services/storyLink.service.js). Records the click (alert_clicks,
// channel "story") and opens the product's page with SyncStock's click
// tag: the store's web pixel remembers it and reports the checkout, and
// Shopify keeps the utm codes in the order's visit history, so a purchase
// of that product (any size) is credited to the story
// (attribution.service.js). Link previews (Instagram's crawler) aren't
// counted.
const CODE_RE = /^[A-Za-z0-9]{4,12}$/;

const withParams = (url, params) => `${url}${url.includes("?") ? "&" : "?"}${params}`;

// Through Shopify's app proxy (thelabdtx.com/a/s/<code>), Shopify adds
// path_prefix and a signature to the request, and FOLLOWS a redirect
// itself (fetching the page on its server) instead of passing it on. So
// there the answer is a tiny page that sends the browser on: the shopper
// lands on the product with the click tag in the address, where the web
// pixel picks it up.
const viaProxy = (req) => !!(req.query.path_prefix || req.query.signature);
const escapeAttr = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sendOn = (req, res, url) => {
  if (!viaProxy(req)) return res.redirect(url);
  const href = escapeAttr(url);
  res.set("Cache-Control", "no-store");
  return res
    .status(200)
    .type("html")
    .send(
      `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex">` +
        `<meta http-equiv="refresh" content="0;url=${href}"><title>Opening…</title></head>` +
        `<body><script>location.replace(${JSON.stringify(url).replace(/</g, "\\u003c")});</script>` +
        `<p><a href="${href}">Continue</a></p></body></html>`,
    );
};

// One line per visit in the server log, to see what Instagram sends:
// the code, what happened, and the browser's name (user agent) and the
// prefetch/purpose headers. Nothing personal (no IP, no cookies).
const logVisit = (req, code, outcome) => {
  const ua = String(req.headers["user-agent"] || "(none)").slice(0, 300);
  const purpose = req.headers["sec-purpose"] || req.headers["purpose"] || req.headers["x-purpose"] || req.headers["x-moz"];
  console.log(`Story link /s/${code}: ${outcome}${purpose ? ` [purpose: ${purpose}]` : ""} — UA: ${ua}`);
};

const openStoryLink = async (req, res) => {
  const code = String(req.params.code || "").slice(0, 20);
  // SyncStock checking which path a store's app proxy is on
  // (storyLink.service.js proxyPathFor): just say it's us
  if (code === PROBE_CODE) {
    res.set("Cache-Control", "no-store");
    return res.status(200).type("text/plain").send(PROBE_REPLY);
  }
  try {
    const link = CODE_RE.test(code) ? await StoryLink.findOne({ where: { code } }) : null;
    if (!link) {
      logVisit(req, code, "unknown code, not counted");
      return sendOn(req, res, process.env.FRONTEND_URL || "/");
    }

    const store = await Store.findByPk(link.store_id, { attributes: ["id", "status"] });
    if (!store || store.status !== "active") {
      logVisit(req, code, "store offline, not counted");
      return sendOn(req, res, link.url);
    }
    if (isBot(req)) {
      logVisit(req, code, "bot/preview, not counted");
      return sendOn(req, res, link.url);
    }
    if (isTeam(req.account)) {
      logVisit(req, code, "SyncStock's own account, not counted");
      return sendOn(req, res, link.url);
    }

    // One size of the product stands for it: its SKU lets a purchase of
    // any size count, and its id ties the click to the product
    const item = await Inventory.findOne({
      where: { store_id: link.store_id, shopify_product_id: link.shopify_product_id },
      order: [["available", "DESC"], ["created_at", "ASC"]],
      attributes: ["id", "sku", "product_name", "available"],
    });

    let userId = null;
    if (req.account) {
      const membership = await User.findOne({ where: { account_id: req.account.id, store_id: link.store_id }, attributes: ["id"] });
      userId = membership?.id || null;
    }

    const click = await AlertClick.create({
      store_id: link.store_id,
      user_id: userId,
      alert_id: null,
      inventory_id: item?.id || null,
      shopify_variant_id: null,
      channel: "story",
      product_name: item?.product_name || link.product_name,
      sku: item?.sku || null,
      size: null,
      clicked_at: new Date(),
    });

    logVisit(req, code, `counted (click ${click.id})`);
    return sendOn(
      req,
      res,
      withParams(
        link.url,
        `syncstock_click=${click.id}&utm_source=syncstock&utm_medium=instagram&utm_campaign=story&utm_content=${click.id}`,
      ),
    );
  } catch (error) {
    console.error(`Story link /s/${code} error:`, error.message);
    return sendOn(req, res, process.env.FRONTEND_URL || "/");
  }
};

module.exports = { openStoryLink };

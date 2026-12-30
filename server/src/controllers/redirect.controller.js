const {
  AlertClick,
  Inventory,
  NotificationLog,
  SavedCart,
  Store,
  User,
} = require("../models/index.js");
const { verifyEmailLoginToken } = require("../utils/jwt.js");
const { countEmailClick } = require("../utils/emailClicks.js");
const { isBot } = require("../utils/visitor.js");
const { isTeam, isTeamId } = require("../utils/team.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");
const { CLICK_ATTRIBUTE, UUID_RE } = require("../services/attribution.service.js");
const { salesCreditParam } = require("../services/channel.service.js");

// Tracking codes Shopify keeps in the order's visit history, so a
// shopper who leaves and comes back later still connects to their click
// (attribution.service.js, nightly check). utm_content is the click ID.
const utmFor = (clickId) =>
  `utm_source=syncstock&utm_medium=alert&utm_campaign=restock&utm_content=${clickId}`;

// Most items one SyncStock cart can hand to Shopify at once
const MAX_CART_ITEMS = 10;

const trackRedirect = async (req, res) => {
  try {
    const { alert_id, inventory_id, notification_id } = req.query;
    // "Buy now" in an alert email (utils/emailLink.js buyLinker): its token
    // says which shopper and email, without a login
    const emailLink = req.query.t ? verifyEmailLoginToken(req.query.t) : null;

    if (!inventory_id) {
      return res
        .status(400)
        .json({ success: false, message: "Missing inventory_id" });
    }

    const item = await Inventory.findByPk(inventory_id);

    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: "Inventory item not found" });
    }

    const store = await Store.findByPk(item.store_id);
    if (!store) {
      return res
        .status(404)
        .json({ success: false, message: "Store not found" });
    }

    const fromEmail = emailLink && emailLink.store_id === store.id ? emailLink : null;
    const accountId = req.account?.id || fromEmail?.id || null;
    let membership = null;
    if (accountId) {
      membership = await User.findOne({
        where: { account_id: accountId, store_id: store.id },
      });
    }

    // The tap counts as a click on its email (like any link in it).
    // Security scanners that open links are skipped where they say so.
    const botTap = isBot(req);
    if (fromEmail?.eid && !botTap) {
      countEmailClick(fromEmail.eid);
    }

    // Sold again since: open the pair in SyncStock instead (from an email,
    // through its sign-in link, which records the click), which says their
    // alert is still on
    if (item.available < 1) {
      const path = `/store/dashboard?item=${encodeURIComponent(item.id)}`;
      return res.redirect(
        fromEmail
          ? `${process.env.BACKEND_URL}/api/auth/email-link?t=${encodeURIComponent(req.query.t)}&to=${encodeURIComponent(path)}&counted=1`
          : `${storeBaseUrl(store)}${path}`,
      );
    }
    // A link scanner opening the email's links isn't a shopper's click
    if (fromEmail && botTap) {
      return res.redirect(`${store.storefront_url}/cart/${item.shopify_variant_id}:1?storefront=true`);
    }

    // SyncStock's own accounts: the same cart, with no click counted
    if (isTeam(req.account) || (await isTeamId(fromEmail?.id))) {
      return res.redirect(`${store.storefront_url}/cart/${item.shopify_variant_id}:1?storefront=true`);
    }

    const click = await AlertClick.create({
      store_id: store.id,
      user_id: membership?.id || null,
      alert_id: alert_id && alert_id !== "null" ? alert_id : null,
      notification_id: notification_id || null,
      inventory_id: item.id,
      shopify_variant_id: item.shopify_variant_id,
      // "email": Buy now in an alert email; "buy_now": in SyncStock
      channel: fromEmail ? "email" : "buy_now",
      product_name: item.product_name,
      sku: item.sku || null,
      size: item.size || null,
      clicked_at: new Date(),
    });

    if (notification_id) {
      await NotificationLog.update(
        { read: true },
        { where: { id: notification_id, store_id: store.id } },
      );
    }

    // Shopify cart link: puts the item in the store's cart with our click
    // tag attached, then opens the cart page (storefront=true) rather than
    // checkout. The tag stays on that cart while the shopper keeps
    // browsing the store, so the sale still counts if they check out
    // later (attribution.service.js); the web pixel also picks it up here.
    // Sales-channel stores: plus SyncStock's storefront token, so Shopify
    // credits the order to the SyncStock channel (salesCreditParam)
    const cartUrl = `${store.storefront_url}/cart/${item.shopify_variant_id}:1?storefront=true&attributes[${CLICK_ATTRIBUTE}]=${click.id}&${utmFor(click.id)}${await salesCreditParam(store)}`;

    return res.redirect(cartUrl);
  } catch (error) {
    console.error("Track redirect error:", error.message);
    return res.status(500).json({ success: false, message: "Redirect failed" });
  }
};

// POST /api/redirect/cart  { inventory_ids: [...], buy_now?, alert_id? }
// buy_now: "Buy now" on one item in the phone app, counted like trackRedirect.
// Multi-item checkout. Rechecks stock first: if anything sold out, it
// says which (no link) so the shopper can see what changed. Otherwise
// it logs one click per item and returns a single Shopify cart link with
// every item, each click as its own tag (syncstock_click_id,
// syncstock_click_id_2, …) — so each item counts as a sale on its own.
const createCartCheckout = async (req, res) => {
  try {
    const ids = [...new Set(Array.isArray(req.body?.inventory_ids) ? req.body.inventory_ids : [])]
      .map(String)
      .filter((id) => UUID_RE.test(id));
    if (ids.length === 0 || ids.length > MAX_CART_ITEMS) {
      return res.status(400).json({
        success: false,
        message: `Add between 1 and ${MAX_CART_ITEMS} items to check out`,
      });
    }

    const store = req.store;
    const items = await Inventory.findAll({ where: { id: ids, store_id: store.id } });
    const found = new Set(items.map((item) => item.id));
    const unavailable = [
      ...ids.filter((id) => !found.has(id)),
      ...items.filter((item) => item.available < 1).map((item) => item.id),
    ];
    if (unavailable.length > 0) {
      return res.status(200).json({ success: true, data: { url: null, unavailable } });
    }

    // Keep the shopper's cart order
    const ordered = ids.map((id) => items.find((item) => item.id === id));
    const lines = ordered.map((item) => `${item.shopify_variant_id}:1`).join(",");
    // SyncStock's own accounts: the same cart, with no clicks counted
    if (isTeam(req.account)) {
      return res.status(200).json({ success: true, data: { url: `${store.storefront_url}/cart/${lines}?storefront=true`, unavailable: [] } });
    }

    const membership = await User.findOne({
      where: { account_id: req.account.id, store_id: store.id },
    });
    const buyNow = req.body.buy_now === true && ordered.length === 1;
    // It's in Shopify's cart now: nothing left here to remind them about
    if (membership && !buyNow) {
      await SavedCart.destroy({ where: { user_id: membership.id } }).catch((err) => console.error("Saved cart cleanup error:", err.message));
    }
    const alertId = buyNow && UUID_RE.test(String(req.body.alert_id || "")) ? req.body.alert_id : null;
    const clicks = await AlertClick.bulkCreate(
      ordered.map((item) => ({
        store_id: store.id,
        user_id: membership?.id || null,
        inventory_id: item.id,
        shopify_variant_id: item.shopify_variant_id,
        channel: buyNow ? "buy_now" : "cart",
        ...(alertId && { alert_id: alertId }),
        product_name: item.product_name,
        sku: item.sku || null,
        size: item.size || null,
        clicked_at: new Date(),
      })),
    );

    const tags = clicks
      .map((click, i) => `attributes[${CLICK_ATTRIBUTE}${i === 0 ? "" : `_${i + 1}`}]=${click.id}`)
      .join("&");
    // Visit history holds one utm_content, so it carries the first click;
    // every item still has its own cart tag
    const url = `${store.storefront_url}/cart/${lines}?storefront=true&${tags}&${utmFor(clicks[0].id)}${await salesCreditParam(store)}`;

    return res.status(200).json({ success: true, data: { url, unavailable: [] } });
  } catch (error) {
    console.error("Cart checkout error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't start checkout" });
  }
};

module.exports = { trackRedirect, createCartCheckout };

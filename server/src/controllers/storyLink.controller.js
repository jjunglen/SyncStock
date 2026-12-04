const { AlertClick, Inventory, Store, StoryLink, User } = require("../models/index.js");
const { isBot } = require("../utils/visitor.js");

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

const openStoryLink = async (req, res) => {
  try {
    const code = String(req.params.code || "");
    const link = CODE_RE.test(code) ? await StoryLink.findOne({ where: { code } }) : null;
    if (!link) return res.redirect(process.env.FRONTEND_URL || "/");

    const store = await Store.findByPk(link.store_id, { attributes: ["id", "status"] });
    if (!store || store.status !== "active" || isBot(req)) return res.redirect(link.url);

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

    return res.redirect(
      withParams(
        link.url,
        `syncstock_click=${click.id}&utm_source=syncstock&utm_medium=instagram&utm_campaign=story&utm_content=${click.id}`,
      ),
    );
  } catch (error) {
    console.error("Story link error:", error.message);
    return res.redirect(process.env.FRONTEND_URL || "/");
  }
};

module.exports = { openStoryLink };

const { Op } = require("sequelize");
const { sequelize, Alert, Inventory, StockxImageCache } = require("../models/index.js");
const { requireMembership } = require("../utils/membership.js");
const {
  isValidSize,
  isValidPrice,
  requireFields,
} = require("../utils/validate.js");
const { getUserAlertStats, meetsPreferences } = require("../services/alert.service.js");
const { inStock } = require("../services/inStock.service.js");
const { photoFinder, isCatalogPhoto } = require("../services/catalogPhotos.service.js");
const { skuKey } = require("../utils/catalogShoe.js");
const { noStockx } = require("../middleware/inApp.middleware.js");
const { sameSize } = require("../utils/otherSizes.js");
const { otherSizeChart } = require("../services/otherSizeChart.service.js");
const { cleanCardPrefs, alertCardPrefs } = require("../utils/cardDetails.js");

// A trading card alert's preferences from the request:
//   card_prefs — { kinds, min_condition, grades, sealed } (utils/
//                cardDetails.js); grades holds each company's lowest grade
//   card_type — "sealed" when the alert is for sealed product
// Saved in the alert's attributes, with graded_preference kept in step
// (raw / graded / either). Returns { columns, attributes } or { error }.
const cardPrefsFrom = (body, current = {}) => {
  const { prefs, error } = cleanCardPrefs(body.card_prefs || alertCardPrefs(current));
  if (error) return { error };
  const raw = prefs.kinds.includes("raw");
  const graded = prefs.kinds.includes("graded");
  const cardType = "card_type" in body ? body.card_type : current.attributes?.card_type;
  const attributes = { ...(current.attributes || {}) };
  for (const key of ["kinds", "min_condition", "grades", "sealed"]) {
    const value = prefs[key];
    if (value && (!(typeof value === "object") || Object.keys(value).length)) attributes[key] = value;
    else delete attributes[key];
  }
  attributes.kinds = prefs.kinds;
  if (cardType === "sealed") attributes.card_type = "sealed";
  else delete attributes.card_type;
  return {
    columns: {
      graded_preference: raw && graded ? "either" : graded ? "graded" : raw ? "raw" : "either",
      // Per-company grades live in attributes.grades now
      preferred_grading_company: null,
      min_grade: null,
    },
    attributes,
  };
};

const ALERT_CATEGORIES = Alert.getAttributes().category.values;

const getAlerts = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;
    const alerts = await (noStockx(req) ? appImages : fillMissingImages)(
      req.store,
      await Alert.findAll({
        where: { store_id: req.store.id, user_id: membership.id },
        order: [["created_at", "DESC"]],
      }),
    );
    const stats = await getUserAlertStats(membership.id);
    return res.status(200).json({ success: true, data: { alerts: await withInStock(req.store, alerts), stats } });
  } catch (error) {
    console.error("Get alerts error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch alerts" });
  }
};

const getAlert = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;
    const alert = await Alert.findOne({
      where: { id: req.params.id, store_id: req.store.id },
    });
    if (!alert) {
      return res
        .status(404)
        .json({ success: false, message: "Alert not found" });
    }
    if (alert.user_id !== membership.id) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    return res.status(200).json({ success: true, data: alert });
  } catch (error) {
    console.error("Get alert error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch alert" });
  }
};

// Alert photos may only come from StockX, Shopify's image CDN or our own
// saved copies (catalogPhotos.service.js) — never
// an arbitrary address typed into the request
const IMAGE_HOSTS = ["images.stockx.com", "cdn.shopify.com"];
const safeImageUrl = (value) => {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && (IMAGE_HOSTS.includes(url.hostname) || isCatalogPhoto(url)) ? url.toString() : null;
  } catch {
    return null;
  }
};

// Older alerts saved without a photo borrow one: the store's own listing
// of the same shoe, else our own copy, else the StockX photo remembered
const fillMissingImages = async (store, alerts) => {
  const missing = alerts.filter((a) => !a.image_url);
  if (missing.length === 0) return alerts;

  const names = [...new Set(missing.map((a) => a.product_name.toLowerCase()))];
  const listings = await Inventory.findAll({
    where: {
      store_id: store.id,
      image_url: { [Op.ne]: null },
      [Op.and]: sequelize.where(sequelize.fn("lower", sequelize.col("product_name")), { [Op.in]: names }),
    },
    attributes: ["product_name", "image_url"],
  });
  const byName = new Map(listings.map((l) => [l.product_name.toLowerCase(), l.image_url]));

  const keys = missing.map((a) => a.stockx_url_key).filter(Boolean);
  const cached = keys.length
    ? await StockxImageCache.findAll({ where: { url_key: keys, image_url: { [Op.ne]: null } } })
    : [];
  const byKey = new Map(cached.map((c) => [c.url_key, c.image_url]));
  const ours = await photoFinder();

  return alerts.map((a) => {
    if (a.image_url) return a.toJSON();
    return {
      ...a.toJSON(),
      image_url: byName.get(a.product_name.toLowerCase()) || ours({ sku: a.sku, name: a.product_name }) || byKey.get(a.stockx_url_key) || null,
    };
  });
};

// In the app, which has no StockX photos (middleware/inApp.middleware.js):
// the store's photo of the shoe while it's in stock, by name or SKU, else
// our own copy. A sold pair's own photo is gone from Shopify.
const appImages = async (store, alerts) => {
  const plain = alerts.map((a) => (typeof a?.toJSON === "function" ? a.toJSON() : a));
  const missing = plain.filter((a) => !a.image_url || /stockx\.com/.test(a.image_url));
  if (!missing.length) return plain;
  const rows = await Inventory.findAll({
    where: { ...inStock(store), image_url: { [Op.ne]: null } },
    attributes: ["product_name", "sku", "image_url"],
    raw: true,
  });
  const byName = new Map(rows.map((r) => [r.product_name.toLowerCase(), r.image_url]));
  const bySku = new Map(rows.filter((r) => skuKey(r.sku)).map((r) => [skuKey(r.sku), r.image_url]));
  const ours = await photoFinder();
  return plain.map((a) =>
    missing.includes(a) ? { ...a, image_url: byName.get(a.product_name.toLowerCase()) || bySku.get(skuKey(a.sku)) || ours({ sku: a.sku, name: a.product_name }) } : a,
  );
};

// Each alert's item when it's in stock right now (in_stock: the cheapest
// listing that fits it — same name, its size or any size when it has
// none, its price range and new-or-pre-owned — the same rules the restock
// check uses), so Your alerts can offer Add to cart. Name ("keywords")
// alerts are left out: they cover many products.
const withInStock = async (store, list) => {
  const alerts = list.map((a) => (typeof a?.toJSON === "function" ? a.toJSON() : a));
  const exact = alerts.filter((a) => a.attributes?.match !== "keywords");
  if (exact.length === 0) return alerts;
  const names = [...new Set(exact.map((a) => a.product_name.toLowerCase()))];
  const rows = await Inventory.findAll({
    where: {
      ...inStock(store),
      [Op.and]: sequelize.where(sequelize.fn("lower", sequelize.col("product_name")), { [Op.in]: names }),
    },
    order: [["price", "ASC"]],
  });
  return alerts.map((a) => {
    if (a.attributes?.match === "keywords") return a;
    const name = a.product_name.toLowerCase();
    const hit = rows.find(
      (r) =>
        r.product_name.toLowerCase() === name &&
        (a.size == null || sameSize(a.size, r.size)) &&
        meetsPreferences(a, r),
    );
    if (!hit) return a;
    return {
      ...a,
      in_stock: {
        id: hit.id,
        product_name: hit.product_name,
        size: hit.size,
        price: hit.price,
        condition: hit.condition,
        image_url: hit.image_url,
        image_urls: hit.image_urls,
      },
    };
  });
};

// "New or pre-owned" choices on an alert (Alert.condition_preference)
const CONDITIONS = ["either", "brand_new", "pre_owned"];
const MAX_SIZES_PER_REQUEST = 12;

// Men's/women's shoe sizes as stores list them ("10M/11.5W", "15M")
const SNEAKER_SIZE_RE = /^\d{1,2}(\.5)?M(\/\d{1,2}(\.5)?W)?$/;

const createAlert = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;

    let {
      product_name,
      category = "sneakers",
      sku,
      size,
      min_price,
      max_price,
      notify_email,
      notify_inapp,
      stockx_product_id,
      stockx_url_key,
      image_url,
      condition_preference = "either",
      store_product_id,
    } = req.body;

    if (!CONDITIONS.includes(condition_preference)) {
      return res.status(400).json({ success: false, message: "Invalid condition" });
    }

    if (!ALERT_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: "Invalid category" });
    }

    // Several sizes at once (`sizes`) make one alert per size; `size`
    // alone still works. Trading cards have no size.
    let sizes =
      category === "trading_cards"
        ? [null]
        : [...new Set((Array.isArray(req.body.sizes) ? req.body.sizes : [size]).map((s) => String(s ?? "").trim()).filter(Boolean))];

    // "Track by name" (Track page): any "other" item whose name has these
    // words, in sizes from the store's size chart — or any size
    const byName = req.body.match === "keywords";
    if (byName) {
      if (category !== "other") {
        return res.status(400).json({ success: false, message: "Tracking by name is only for this store's other items" });
      }
      product_name = String(product_name || "").replace(/\s+/g, " ").trim();
      if (product_name.length < 2 || product_name.length > 60) {
        return res.status(400).json({ success: false, message: "Type 2 to 60 characters to track" });
      }
      const chart = (await otherSizeChart(req.store)).sizes;
      const asked = sizes.filter((s) => s !== null);
      sizes = asked.map((s) => chart.find((c) => sameSize(c, s))).filter(Boolean);
      if (asked.length && !sizes.length) {
        return res.status(400).json({ success: false, message: "Pick sizes from the store's list" });
      }
      if (!sizes.length) sizes = [null]; // any size
      store_product_id = null;
      sku = null;
      stockx_product_id = null;
      stockx_url_key = null;
    }

    // One of the store's own products (picked from the store's results in
    // "Track a new item"): alerts match restocks by name and size, so the
    // name, category and sizes come from the product itself. A product
    // with no sizes (one variant) gets one alert with no size.
    if (store_product_id) {
      const picked = await Inventory.findOne({
        where: { store_id: req.store.id, shopify_product_id: String(store_product_id) },
        attributes: ["product_name"],
      });
      if (!picked) {
        return res.status(404).json({ success: false, message: "That item isn't in this store anymore" });
      }
      // Every listing with the same name (some stores list each pair as
      // its own product) — the same rows the restock check matches
      const variants = await Inventory.findAll({
        where: { store_id: req.store.id, product_name: { [Op.iLike]: picked.product_name } },
        attributes: ["product_name", "category", "sku", "size", "image_url"],
      });
      const productSizes = new Set(variants.map((v) => v.size).filter(Boolean));
      product_name = variants[0].product_name;
      category = variants[0].category;
      sku = sku || variants.find((v) => v.sku)?.sku || null;
      image_url = image_url || variants.find((v) => v.image_url)?.image_url || null;
      if (!productSizes.size || category === "trading_cards") {
        sizes = [null];
      } else {
        // Its listed sizes, or any real size: a shopper can ask for a size
        // the store hasn't had yet (the Track bell's size picker), and the
        // restock check matches it by name and size when it's listed
        sizes = sizes.filter((s) => productSizes.has(s) || isValidSize(s) || SNEAKER_SIZE_RE.test(s));
        if (!sizes.length) {
          return res.status(400).json({ success: false, message: "Pick one of this item's sizes" });
        }
      }
    }

    if (requireFields({ product_name }, ["product_name"]).length > 0 || (sizes[0] !== null && sizes.length === 0)) {
      return res
        .status(400)
        .json({ success: false, message: "Product name and size are required" });
    }
    // Trading cards: raw or graded, and how good
    let cardPrefs = null;
    if (category === "trading_cards") {
      // No choices sent (a quick alert from a product): the shopper's saved
      // card preferences, if they set any
      const saved = req.account.card_prefs?.kinds ? req.account.card_prefs : undefined;
      cardPrefs = cardPrefsFrom(req.body.card_prefs ? req.body : { ...req.body, card_prefs: saved });
      if (cardPrefs.error) return res.status(400).json({ success: false, message: cardPrefs.error });
    }

    if (sizes.length > MAX_SIZES_PER_REQUEST) {
      return res
        .status(400)
        .json({ success: false, message: `Pick up to ${MAX_SIZES_PER_REQUEST} sizes at a time` });
    }

    if ((max_price && !isValidPrice(max_price)) || (min_price && !isValidPrice(min_price))) {
      return res.status(400).json({ success: false, message: "Invalid price" });
    }
    if (min_price && max_price && Number(min_price) > Number(max_price)) {
      return res.status(400).json({ success: false, message: "Minimum price is above the maximum" });
    }

    // Sizes already tracked are skipped, not an error
    const existing = await Alert.findAll({
      where: {
        store_id: req.store.id,
        user_id: membership.id,
        product_name,
        size: sizes[0] === null ? null : sizes,
        active: true,
      },
      attributes: ["size"],
    });
    const tracked = new Set(existing.map((a) => a.size));
    const toCreate = sizes.filter((s) => !tracked.has(s));

    if (toCreate.length === 0) {
      return res.status(400).json({
        success: false,
        message: "You already have an active alert for this item",
      });
    }

    const created = await Alert.bulkCreate(
      toCreate.map((s) => ({
        store_id: req.store.id,
        user_id: membership.id,
        category,
        product_name,
        size: s,
        sku: sku || null,
        min_price: min_price || null,
        max_price: max_price || null,
        condition_preference,
        notify_email: notify_email ?? true,
        notify_inapp: notify_inapp ?? true,
        // "own-…" is a shoe of ours (stockx.controller.js), not StockX's
        stockx_product_id: /^own-/.test(stockx_product_id) ? null : stockx_product_id || null,
        stockx_url_key: stockx_url_key || null,
        image_url: safeImageUrl(image_url),
        attributes: byName ? { match: "keywords" } : cardPrefs?.attributes || {},
        ...cardPrefs?.columns,
      })),
      { returning: true },
    );

    return res.status(201).json({
      success: true,
      // One alert keeps the old shape; several come back as a list
      data: created.length === 1 && !Array.isArray(req.body.sizes) ? created[0] : created,
      created: created.map((a) => a.size),
      skipped: [...tracked],
      message: created.length === 1 ? "Alert created successfully" : `${created.length} alerts created`,
    });
  } catch (error) {
    console.error("Create alert error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to create alert" });
  }
};

const updateAlert = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;

    const alert = await Alert.findOne({
      where: { id: req.params.id, store_id: req.store.id },
    });

    if (!alert) {
      return res
        .status(404)
        .json({ success: false, message: "Alert not found" });
    }

    if (alert.user_id !== membership.id) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const { size, min_price, max_price, notify_email, notify_inapp, active, condition_preference } = req.body;

    if (condition_preference && !CONDITIONS.includes(condition_preference)) {
      return res.status(400).json({ success: false, message: "Invalid condition" });
    }

    // "Other" items use the store's own size chart, not the shoe/clothing list
    const sizeOk =
      alert.category === "other"
        ? (await otherSizeChart(req.store)).sizes.some((c) => sameSize(c, size))
        : isValidSize(size);
    if (size && !sizeOk) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid size" });
    }

    if ((max_price && !isValidPrice(max_price)) || (min_price && !isValidPrice(min_price))) {
      return res.status(400).json({ success: false, message: "Invalid price" });
    }
    const nextMin = "min_price" in req.body ? min_price || null : alert.min_price;
    const nextMax = "max_price" in req.body ? max_price || null : alert.max_price;
    if (nextMin && nextMax && Number(nextMin) > Number(nextMax)) {
      return res.status(400).json({ success: false, message: "Minimum price is above the maximum" });
    }

    let cardFields = {};
    if (alert.category === "trading_cards" && ("card_prefs" in req.body || "card_type" in req.body)) {
      const prefs = cardPrefsFrom(req.body, alert);
      if (prefs.error) return res.status(400).json({ success: false, message: prefs.error });
      cardFields = { ...prefs.columns, attributes: prefs.attributes };
    }

    await alert.update({
      ...cardFields,
      size: size ?? alert.size,
      // Sending a price empty/null removes that limit
      min_price: nextMin,
      max_price: nextMax,
      condition_preference: condition_preference ?? alert.condition_preference,
      notify_email: notify_email ?? alert.notify_email,
      notify_inapp: notify_inapp ?? alert.notify_inapp,
      active: active ?? alert.active,
    });

    return res
      .status(200)
      .json({
        success: true,
        data: alert,
        message: "Alert updated successfully",
      });
  } catch (error) {
    console.error("Update alert error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update alert" });
  }
};

const deleteAlert = async (req, res) => {
  try {
    const membership = await requireMembership(req, res);
    if (!membership) return;

    const alert = await Alert.findOne({
      where: { id: req.params.id, store_id: req.store.id },
    });

    if (!alert) {
      return res
        .status(404)
        .json({ success: false, message: "Alert not found" });
    }

    if (alert.user_id !== membership.id) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    await alert.destroy();

    return res
      .status(200)
      .json({ success: true, message: "Alert deleted successfully" });
  } catch (error) {
    console.error("Delete alert error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete alert" });
  }
};

module.exports = { getAlerts, getAlert, createAlert, updateAlert, deleteAlert };

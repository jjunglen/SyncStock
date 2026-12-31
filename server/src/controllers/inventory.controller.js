const { shopperVisible } = require("../services/channel.service.js");
const { inStock } = require("../services/inStock.service.js");
const { isTeam } = require("../utils/team.js");
const { Op, fn, col, literal } = require("sequelize");
const { Inventory, ProductView, ProductDrop, sequelize } = require("../models/index.js");
const { getPagination, buildMeta, DEFAULT_LIMIT } = require("../utils/pagination.js");
const { enabledCategories, otherCategoryName } = require("../utils/storeSettings.js");
const { sameSize, sizeMatchKey, sizeKeySql } = require("../utils/otherSizes.js");
const { otherSizeChart } = require("../services/otherSizeChart.service.js");
const { cardPrefsWhere, RAW_CONDITIONS } = require("../utils/cardDetails.js");
const { searchInventoryItems, suggestInventory, cleanQuery } = require("../utils/inventorySearch.js");
const { recordSearch } = require("../services/searchLog.service.js");
const { withStockxDetails } = require("../services/comingSoonStockx.service.js");
const { withDeals } = require("../services/dealBadge.service.js");
const { noStockx } = require("../middleware/inApp.middleware.js");
const { shownCategories, categoryWhere, shownCategory, asShown } = require("../services/categoryFold.service.js");

// Must match the Inventory.category ENUM — anything else makes Postgres throw
const CATEGORIES = Inventory.getAttributes().category.values;
// Listed items must be in stock, have a photo (Shopify products with no
// images — merch, books — would show as empty cards), and be in a
// category the merchant shows (store settings). Asking for a hidden
// category finds nothing.
// (A mostly-"other" store's stray sneakers and clothing are listed under
// "other": services/categoryFold.service.js)
const listable = (store, category) => inStock(store, categoryWhere(store, category));

// Brand, condition and price filters, shared by Browse and In stock.
// Condition: brand new or pre-owned; items listed as "either" count as
// both. (Trading cards have their own conditions, set in card prefs.)
const FILTER_CONDITIONS = ["brand_new", "pre_owned"];
const isPrice = (value) => /^\d+(\.\d{1,2})?$/.test(String(value));
// Trading cards: ?card= picks a kind (utils/cardDetails.js)
//   sealed                  — sealed product (damaged boxes too)
//   raw, raw_NM/raw_LP/raw_MP — singles, at that condition or better
//   graded, graded_PSA/BGS/CGC/OTHER — slabs, any or by company
const RAW_UP_TO = { raw_NM: ["NM"], raw_LP: ["NM", "LP"], raw_MP: ["NM", "LP", "MP"] };
const MAIN_COMPANIES = ["PSA", "BGS", "CGC"];
const cardFilter = (card) => {
  if (card === "sealed") return { condition: { [Op.in]: ["sealed", "sealed_damaged"] } };
  if (card === "raw") return { is_graded: { [Op.not]: true }, condition: { [Op.in]: RAW_CONDITIONS } };
  if (RAW_UP_TO[card]) return { is_graded: { [Op.not]: true }, condition: { [Op.in]: RAW_UP_TO[card] } };
  if (card === "graded") return { is_graded: true };
  const company = String(card || "").startsWith("graded_") ? card.slice(7) : null;
  if (MAIN_COMPANIES.includes(company)) return { is_graded: true, grading_company: company };
  if (company === "OTHER") return { is_graded: true, grading_company: { [Op.notIn]: MAIN_COMPANIES } };
  return null;
};

const applyFilters = (where, { brand, condition, card, category, min_price, max_price }) => {
  if (brand) where.brand = String(brand);
  if (FILTER_CONDITIONS.includes(condition)) where.condition = { [Op.in]: [condition, "either"] };
  if (category === "trading_cards") Object.assign(where, cardFilter(card) || {});
  if (min_price && isPrice(min_price)) where.price = { ...where.price, [Op.gte]: min_price };
  if (max_price && isPrice(max_price)) where.price = { ...where.price, [Op.lte]: max_price };
  return where;
};

// ?sort= for Browse and In stock; anything else falls back to newest
const SORTS = {
  newest: [["created_at", "DESC"]],
  price_asc: [["price", "ASC NULLS LAST"], ["created_at", "DESC"]],
  price_desc: [["price", "DESC NULLS LAST"], ["created_at", "DESC"]],
};
const sortOrder = (sort) => SORTS[sort] || SORTS.newest;
// A search with no sort chosen lists the best matches first
// (utils/inventorySearch.js); ?sort=newest asks for newest instead
const bestMatch = (sort) => !SORTS[sort];

const invalidCategory = (res) =>
  res.status(400).json({ success: false, message: "Invalid category" });

const PREVIEW_LIMIT = 16;

// GET /api/inventory?limit=16 — public preview for the store page. Capped
// to the first 16 items with no paging, so the full catalog is only
// browsable with an account (see /search)
const getInventory = async (req, res) => {
  try {
    const page = 1;
    const offset = 0;
    const limit = Math.min(getPagination(req.query).limit, PREVIEW_LIMIT);

    const { count, rows } = await Inventory.findAndCountAll({
      where: listable(req.store),
      order: [["created_at", "DESC"]],
      limit,
      offset,
    });

    return res.status(200).json({
      success: true,
      data: rows,
      meta: buildMeta(count, page, limit),
    });
  } catch (error) {
    console.error("Inventory retrieval error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch inventory" });
  }
};

// GET /api/inventory/:id — single item, scoped to the current store
const getInventoryItem = async (req, res) => {
  try {
    const item = await Inventory.findOne({
      where: { id: req.params.id, store_id: req.store.id, ...shopperVisible(req.store) },
    });

    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: "Inventory item not found" });
    }

    return res.status(200).json({ success: true, data: asShown(req.store, await withDeals(req.store, [item], { noStockx: noStockx(req) }))[0] });
  } catch (error) {
    console.error("Get inventory item error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch item" });
  }
};

// POST /api/inventory/:id/view — a shopper opened this product. Recorded
// once per shopper per product (refreshed on every look) for the
// merchant's "Most viewed this week" (analytics.controller.js). Answers
// how many other shoppers looked at it in the last 7 days (as long as
// views are kept), for the product pop-out's "N people viewed this this week" (only a count, never who).
const recordProductView = async (req, res) => {
  try {
    const item = await Inventory.findOne({
      where: { id: req.params.id, store_id: req.store.id },
      attributes: ["shopify_product_id"],
    });
    if (!item) {
      return res.status(404).json({ success: false, message: "Inventory item not found" });
    }
    // SyncStock's own accounts see the count without adding to it
    if (!isTeam(req.account)) await ProductView.upsert(
      {
        store_id: req.store.id,
        shopify_product_id: item.shopify_product_id,
        account_id: req.account.id,
        viewed_at: new Date(),
      },
      { conflictFields: ["store_id", "shopify_product_id", "account_id"] },
    );
    const viewers = await ProductView.count({
      where: {
        store_id: req.store.id,
        shopify_product_id: item.shopify_product_id,
        account_id: { [Op.ne]: req.account.id },
        viewed_at: { [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    });
    return res.status(200).json({ success: true, data: { viewers } });
  } catch (error) {
    console.error("Record product view error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to record view" });
  }
};

// GET /api/inventory/search?q=jordan&size=10M/11.5W,10.5M/12W&category=sneakers&brand=Nike&min_price=100&max_price=300&page=1&limit=20
const searchInventory = async (req, res) => {
  try {
    const { q, size, category } = req.query;
    const { page, limit, offset } = getPagination(req.query);

    if (category && !CATEGORIES.includes(category)) return invalidCategory(res);
    const where = listable(req.store, category);

    // One size, or several comma-separated (sizes never contain commas)
    const sizes = [...new Set(String(size || "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 40);
    if (sizes.length === 1) where.size = sizes[0];
    else if (sizes.length > 1) where.size = { [Op.in]: sizes };

    applyFilters(where, req.query);

    // Word-by-word search, then close matches (utils/inventorySearch.js)
    const { count, rows, match } = await searchInventoryItems(Inventory, {
      where,
      q,
      order: sortOrder(req.query.sort),
      bestMatch: bestMatch(req.query.sort),
      limit,
      offset,
    });

    res.status(200).json({
      success: true,
      data: asShown(req.store, await withDeals(req.store, rows, { noStockx: noStockx(req) })),
      meta: { ...buildMeta(count, page, limit), match },
    });
    // For the search monitor: first page only (later pages are the same search)
    if (q && page === 1) recordSearch(req, { q, results: count, match, source: "browse" });
    return;
  } catch (error) {
    console.error("Search inventory error:", error.message);
    return res.status(500).json({ success: false, message: "Search failed" });
  }
};

// Categories with no saved sizes to match: "in your sizes" is every
// listed item (cards have no size; "other" sizes are the store's own —
// ring 7, 158cm — not a size shoppers save)
const SIZELESS_BROWSE = ["trading_cards", "other"];

// The shopper's saved sizes that are on this store's "other" size chart
// (otherSizeChart.service.js), as match keys ("158cm" → "158")
const otherSizeKeys = (chart, sizes) =>
  [...new Set((sizes || []).filter((s) => chart.some((c) => sameSize(c, s))).map(sizeMatchKey))];

// The listed items in the shopper's saved sizes. Cards: all. Other: the
// saved sizes from the store's size chart, or everything if none saved.
//   otherChart — the store's "other" sizes (needed for category "other")
// cardPrefs: the shopper's trading card preferences (Account.card_prefs)
const mySizesWhere = (store, sizes, category, otherChart = [], cardPrefs = null) => {
  const where = listable(store, category);
  if (category === "trading_cards") {
    const cards = cardPrefsWhere(cardPrefs, Op);
    if (cards) where[Op.and] = [cards];
    return where;
  }
  if (category === "other") {
    const keys = otherSizeKeys(otherChart, sizes);
    if (keys.length) {
      where[Op.and] = [
        literal(`${sizeKeySql('"Inventory"."size"')} IN (${keys.map((k) => Inventory.sequelize.escape(k)).join(", ")})`),
      ];
    }
  } else if (!SIZELESS_BROWSE.includes(category)) {
    where.size = { [Op.in]: sizes || [] };
  }
  return where;
};

// GET /api/inventory/my-sizes?q=jordan&category=sneakers&brand=Nike&min_price=100&max_price=300&page=1&limit=20
const getInventoryInMySizes = async (req, res) => {
  try {
    if (!req.account) {
      return res.status(401).json({ success: false, message: "Not logged in" });
    }

    const sizes = req.account.sizes;
    const { category } = req.query;
    if (category && !CATEGORIES.includes(category)) return invalidCategory(res);

    // Cards and "other" have no saved sizes — "in your sizes" is everything
    const sizeless = SIZELESS_BROWSE.includes(category);

    if (!sizeless && (!sizes || sizes.length === 0)) {
      return res.status(200).json({
        success: true,
        data: [],
        meta: buildMeta(0, 1, DEFAULT_LIMIT),
        message:
          "No saved sizes yet — add sizes to your account to see matches",
      });
    }

    const { page, limit, offset } = getPagination(req.query);

    const chart = category === "other" ? (await otherSizeChart(req.store)).sizes : [];
    const where = applyFilters(mySizesWhere(req.store, sizes, category, chart, req.account.card_prefs), req.query);

    const { count, rows, match } = await searchInventoryItems(Inventory, {
      where,
      q: req.query.q,
      order: sortOrder(req.query.sort),
      bestMatch: bestMatch(req.query.sort),
      limit,
      offset,
    });

    return res.status(200).json({
      success: true,
      data: asShown(req.store, await withDeals(req.store, rows, { noStockx: noStockx(req) })),
      meta: { ...buildMeta(count, page, limit), match },
    });
  } catch (error) {
    console.error("Get inventory in my sizes error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch inventory" });
  }
};

// GET /api/inventory/categories (and /categories/mine, signed in) — the categories this store has listed
// items in, most items first (the order the dashboard shows them, and it
// opens on the first); the dashboard only shows tabs for these.
// count: every in-stock item; in_your_sizes (signed-in shoppers): the
// ones in their saved sizes, as the In stock tab lists them
const getCategories = async (req, res) => {
  try {
    const rows = await Inventory.findAll({
      where: listable(req.store),
      attributes: ["category", [fn("COUNT", col("id")), "count"]],
      group: ["category"],
      raw: true,
    });
    const shownHere = shownCategories(req.store);
    // A folded category's items count toward "other" (categoryFold.service)
    const tab = (c) => (shownHere.includes(c) ? c : "other");
    const counts = {};
    for (const r of rows) counts[tab(r.category)] = (counts[tab(r.category)] || 0) + Number(r.count);
    // How many are brand new and pre-owned in each (the Condition filter
    // only shows where there are both)
    const conditionRows = await Inventory.findAll({
      where: { ...listable(req.store), condition: { [Op.in]: [...FILTER_CONDITIONS, "either"] } },
      attributes: ["category", "condition", [fn("COUNT", col("id")), "count"]],
      group: ["category", "condition"],
      raw: true,
    });
    // Trading cards: how many are sealed, raw and graded (by company), so
    // the card filter only offers kinds the store has
    const cardRows = counts.trading_cards > 0
      ? await Inventory.findAll({
          where: listable(req.store, "trading_cards"),
          attributes: ["condition", "is_graded", "grading_company", [fn("COUNT", col("id")), "count"]],
          group: ["condition", "is_graded", "grading_company"],
          raw: true,
        })
      : [];
    const cardKinds = { sealed: 0, raw: 0, graded: 0, companies: {} };
    for (const r of cardRows) {
      const n = Number(r.count);
      if (r.is_graded) {
        cardKinds.graded += n;
        const company = MAIN_COMPANIES.includes(r.grading_company) ? r.grading_company : "OTHER";
        cardKinds.companies[company] = (cardKinds.companies[company] || 0) + n;
      } else if (["sealed", "sealed_damaged"].includes(r.condition)) cardKinds.sealed += n;
      else if (RAW_CONDITIONS.includes(r.condition)) cardKinds.raw += n;
    }
    const conditionsIn = (category) => {
      const of = (c) =>
        conditionRows.filter((r) => tab(r.category) === category && r.condition === c).reduce((sum, r) => sum + Number(r.count), 0);
      return { brand_new: of("brand_new") + of("either"), pre_owned: of("pre_owned") + of("either") };
    };
    const chart = counts.other > 0 ? await otherSizeChart(req.store) : null;
    // Biggest first: the dashboard opens on the first one, so a home store
    // with a few stray "sneakers" (shoe racks) opens on its home goods
    const shown = CATEGORIES.filter((c) => shownHere.includes(c) && counts[c] > 0).sort((a, b) => counts[b] - counts[a]);
    const inYourSizes = req.account
      ? Object.fromEntries(
          await Promise.all(
            shown.map(async (c) => [
              c,
              await Inventory.count({ where: mySizesWhere(req.store, req.account.sizes, c, chart?.sizes || [], req.account.card_prefs) }),
            ]),
          ),
        )
      : null;
    const data = shown.map((c) => ({
      key: c,
      count: counts[c],
      ...(inYourSizes && { in_your_sizes: inYourSizes[c] }),
      ...(c !== "trading_cards" ? { conditions: conditionsIn(c) } : { card_kinds: cardKinds }),
      // The merchant's name for "other" ("Snowboards"); null = default
      name: c === "other" ? otherCategoryName(req.store) : null,
      // "other": the store's size chart, for shoppers' saved sizes
      ...(c === "other" && { size_label: chart.label, sizes: chart.sizes }),
    }));
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get categories error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch categories" });
  }
};

// GET /api/inventory/brands?category=sneakers&scope=my-sizes — brands
// with listed items, most items first, for the Brand filter. scope
// my-sizes counts only the shopper's sizes (the In stock tab).
const getBrands = async (req, res) => {
  try {
    const { category, scope } = req.query;
    // "In your sizes" needs the shopper's saved sizes
    if (scope === "my-sizes" && !req.account) {
      return res.status(401).json({ success: false, message: "Not logged in" });
    }
    if (category && !CATEGORIES.includes(category)) return invalidCategory(res);

    const chart = scope === "my-sizes" && category === "other" ? (await otherSizeChart(req.store)).sizes : [];
    const where =
      scope === "my-sizes"
        ? mySizesWhere(req.store, req.account.sizes, category, chart, req.account.card_prefs)
        : listable(req.store, category);
    where.brand = { [Op.ne]: null };

    const rows = await Inventory.findAll({
      where,
      attributes: ["brand", [fn("COUNT", col("id")), "count"]],
      group: ["brand"],
      order: [[fn("COUNT", col("id")), "DESC"], ["brand", "ASC"]],
      raw: true,
    });
    return res.status(200).json({
      success: true,
      data: rows.map((r) => ({ brand: r.brand, count: Number(r.count) })),
    });
  } catch (error) {
    console.error("Get brands error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch brands" });
  }
};

// GET /api/inventory/:id/sizes — every listed size of the same product,
// so the popup can offer "in stock in 10" or an alert for a missing size
const getProductSizes = async (req, res) => {
  try {
    const item = await Inventory.findOne({
      where: { id: req.params.id, store_id: req.store.id },
      attributes: ["shopify_product_id"],
    });
    if (!item) {
      return res.status(404).json({ success: false, message: "Inventory item not found" });
    }
    const rows = await Inventory.findAll({
      where: { ...listable(req.store), shopify_product_id: item.shopify_product_id },
      attributes: ["id", "size", "price", "condition"],
    });
    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    console.error("Get product sizes error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch sizes" });
  }
};

// Sizes in a sensible order: numbers low to high, then letters as listed
const sizeOrder = (a, b) => {
  const x = parseFloat(a);
  const y = parseFloat(b);
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x - y;
  return Number.isNaN(x) - Number.isNaN(y);
};

// GET /api/inventory/product/:productId — a product's public page
// (/p/<id>-<name>): every listed size of one Shopify product, sold-out
// ones too (that's what an alert is for), plus other in-stock listings
// with the same name (the Lab lists each pair as its own product). Same
// rules as the shop: published, has a photo, a category the store shows.
const getPublicProduct = async (req, res) => {
  try {
    const productId = String(req.params.productId || "");
    if (!/^\d{1,20}$/.test(productId)) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    const rows = await Inventory.findAll({
      where: {
        store_id: req.store.id,
        ...shopperVisible(req.store),
        shopify_product_id: productId,
        image_url: { [Op.ne]: null },
        category: { [Op.in]: enabledCategories(req.store) },
      },
      order: [["created_at", "ASC"]],
    });
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    const item = rows.find((r) => Number(r.available) > 0) || rows[0];
    const sizes = rows
      .map((r) => ({ id: r.id, size: r.size, price: r.price, condition: r.condition, in_stock: Number(r.available) > 0 }))
      .sort((a, b) => sizeOrder(a.size, b.size));

    const others = await Inventory.findAll({
      where: {
        ...listable(req.store, shownCategory(req.store, item.category)),
        product_name: item.product_name,
        shopify_product_id: { [Op.ne]: productId },
      },
      attributes: ["id", "shopify_product_id", "product_name", "size", "price", "condition", "image_url"],
      limit: 40,
    });
    others.sort((a, b) => sizeOrder(a.size, b.size));

    return res.status(200).json({ success: true, data: { item: asShown(req.store, [item.toJSON()])[0], sizes, others } });
  } catch (error) {
    console.error("Public product error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch product" });
  }
};

// GET /api/inventory/coming-soon?category=sneakers — the store's Coming
// soon page: products published to SyncStock with no stock anywhere that
// aren't on the website yet or have no photo. One entry per product, with
// its sizes, newest first. Off (404) unless the merchant turned it on.
const COMING_SOON_LIMIT = 96;
// The store's Coming soon products, grouped (one per Shopify product),
// with their drop time (ProductDrop, upcoming only). Ones with a drop
// time come first, soonest first. Also used by the merchant's list.
const comingSoonList = async (store, category = null) => {
  const where = {
    store_id: store.id,
    ...shopperVisible(store),
    // Only products read since Coming soon existed: deleted ones never are
    online_store: { [Op.ne]: null },
    category: categoryWhere(store, category),
  };
  const rows = await Inventory.findAll({
    where,
    attributes: ["shopify_product_id", "product_name", "brand", "category", "image_url", "price", "size", "available", "online_store", "condition", "box_status", "sku", "description", "created_at"],
    order: [["created_at", "DESC"]],
    limit: 3000,
    raw: true,
  });
  const products = new Map();
  for (const r of rows) {
    const p = products.get(r.shopify_product_id) || {
      product_id: r.shopify_product_id,
      name: r.product_name,
      brand: r.brand,
      category: r.category,
      image_url: r.image_url,
      price: r.price,
      condition: r.condition,
      box_status: r.box_status,
      sku: r.sku,
      // Plain text, short — the store's own words about it
      description: r.description ? String(r.description).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600) : null,
      on_website: r.online_store,
      sizes: [],
      in_stock: false,
    };
    if (r.available > 0) p.in_stock = true;
    if (r.size && !p.sizes.includes(r.size)) p.sizes.push(r.size);
    if (r.price != null && (p.price == null || Number(r.price) < Number(p.price))) p.price = r.price;
    products.set(r.shopify_product_id, p);
  }
  const list = [...products.values()]
    .filter((p) => !p.in_stock && (!p.on_website || !p.image_url))
    .map(({ in_stock: _inStock, on_website: _onWebsite, ...p }) => ({ ...p, sizes: p.sizes.sort((a, b) => sizeOrder(a, b)) }));
  const drops = list.length
    ? await ProductDrop.findAll({
        where: { store_id: store.id, shopify_product_id: list.map((p) => p.product_id), drops_at: { [Op.gt]: new Date() } },
        attributes: ["shopify_product_id", "drops_at"],
        raw: true,
      })
    : [];
  const dropAt = new Map(drops.map((d) => [d.shopify_product_id, new Date(d.drops_at).getTime()]));
  const ordered = list
    .map((p) => ({ ...p, drops_at: dropAt.has(p.product_id) ? new Date(dropAt.get(p.product_id)).toISOString() : null }))
    // Stable: dated ones soonest first, the rest stay newest first
    .sort((a, b) => (dropAt.get(a.product_id) ?? Infinity) - (dropAt.get(b.product_id) ?? Infinity))
    .slice(0, COMING_SOON_LIMIT);
  // How many people are waiting on each: shoppers with an active alert
  // for it by name, any size (each person once). Only the count leaves.
  const names = [...new Set(ordered.map((p) => String(p.name || "").toLowerCase()))];
  const waiting = new Map();
  if (names.length) {
    const [counts] = await sequelize.query(
      `SELECT lower(product_name) AS name, count(DISTINCT user_id)::int AS people
         FROM alerts WHERE store_id = :store AND active = true AND lower(product_name) IN (:names)
         GROUP BY 1`,
      { replacements: { store: store.id, names } },
    );
    for (const c of counts) waiting.set(c.name, c.people);
  }
  for (const p of ordered) p.waiting = waiting.get(String(p.name || "").toLowerCase()) || 0;
  // Colorway from StockX, and its photo for items the
  // store hasn't photographed yet
  return withStockxDetails(ordered);
};

const getComingSoon = async (req, res) => {
  try {
    const store = req.store;
    if (!store.coming_soon) return res.status(404).json({ success: false, message: "Coming soon is off" });
    const { category } = req.query;
    if (category && !CATEGORIES.includes(category)) return invalidCategory(res);
    const data = await comingSoonList(store, category || null);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Coming soon error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't load coming soon" });
  }
};

const TRACKABLE_PRODUCTS = 10;
const TRACKABLE_ROWS = 300;

// GET /api/inventory/trackable?q=jordan — the store's own products for
// "Track a new item", one entry per product with every size it comes in.
// product_id is one of its Shopify products (createAlert reads the rest).
// Sold-out sizes are included: those are what alerts are for. Same rules
// as the shop otherwise (published, has a photo, a category the merchant
// shows), so an alert set here is one that can fire.
const getTrackableProducts = async (req, res) => {
  try {
    const q = cleanQuery(req.query.q);
    if (!q) return res.status(200).json({ success: true, data: [] });

    const { rows } = await searchInventoryItems(Inventory, {
      where: {
        store_id: req.store.id,
        ...shopperVisible(req.store),
        // With Coming soon on, published items without a photo yet can be
        // tracked too (the Coming soon page's "Alert me")
        ...(req.store.coming_soon ? {} : { image_url: { [Op.ne]: null } }),
        category: { [Op.in]: enabledCategories(req.store) },
      },
      q,
      order: [["created_at", "DESC"]],
      bestMatch: true,
      limit: TRACKABLE_ROWS,
      offset: 0,
    });

    const products = new Map();
    for (const row of rows) {
      // By name: some stores (the Lab, via Copyt) list each pair as its
      // own Shopify product, and alerts match restocks by name anyway
      const key = row.product_name.trim().toLowerCase();
      if (!products.has(key)) {
        if (products.size >= TRACKABLE_PRODUCTS) continue;
        products.set(key, {
          product_id: row.shopify_product_id,
          title: row.product_name,
          sku: row.sku,
          image_url: row.image_url,
          category: shownCategory(req.store, row.category),
          price: row.price,
          in_stock: false,
          sizes: new Map(),
          // Trading cards: the kinds it's listed as (sealed, graded, NM…),
          // so Track only asks what applies
          card_kinds: new Set(),
        });
      }
      const product = products.get(key);
      if (row.category === "trading_cards" && row.condition) product.card_kinds.add(row.condition);
      product.sku = product.sku || row.sku;
      const inStock = Number(row.available) > 0;
      product.in_stock = product.in_stock || inStock;
      if (row.size) product.sizes.set(row.size, (product.sizes.get(row.size) || false) || inStock);
    }

    const data = [...products.values()].map((p) => ({
      ...p,
      card_kinds: [...p.card_kinds],
      sizes: [...p.sizes.entries()]
        .sort(([a], [b]) => sizeOrder(a, b))
        .map(([size, inStock]) => ({ size, in_stock: inStock })),
    }));
    res.status(200).json({ success: true, data });
    // For the search monitor: how many of the store's products matched
    recordSearch(req, { q, results: data.length, match: data.length ? "exact" : null, source: "track" });
    return;
  } catch (error) {
    console.error("Trackable products error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to search the store" });
  }
};

// GET /api/inventory/suggest?q=jord&category=sneakers — suggestions under
// the search box while typing: matching product names and brands among
// the listed items. Not recorded in the search monitor (searches are).
const suggestSearch = async (req, res) => {
  try {
    const { category } = req.query;
    if (category && !CATEGORIES.includes(category)) return invalidCategory(res);
    const data = await suggestInventory(Inventory, { where: listable(req.store, category), q: req.query.q });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Search suggestions error:", error.message);
    return res.status(500).json({ success: false, message: "Suggestions failed" });
  }
};

module.exports = {
  listable,
  getComingSoon,
  comingSoonList,
  suggestSearch,
  getPublicProduct,
  getTrackableProducts,
  getBrands,
  getProductSizes,
  getCategories,
  getInventory,
  getInventoryItem,
  recordProductView,
  searchInventory,
  getInventoryInMySizes,
};

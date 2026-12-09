const { Op, fn, col } = require("sequelize");
const { Inventory } = require("../models/index.js");
const { enabledCategories } = require("../utils/storeSettings.js");
const { shopperVisible } = require("./channel.service.js");

// Smart categories. The keyword rules (utils/categorize.js) are tuned for
// sneaker and streetwear stores, so a home store gets a few strays: a shoe
// rack filed as "sneakers", clothes hangers and towel hooks as "clothing".
// When at least 80% of a store's listed items are "other", the store is
// treated as an Other store: shoppers see just that one category, with
// the strays listed in it, instead of tiny Sneakers and Clothing tabs (and
// the dashboard no longer opens on a tab of shoe racks).
//
// categoryFold(store): the categories folded into "other" for this store
// ([] when none). Cached per store for 10 minutes; the inventory routes
// set it on req.store (attachCategoryFold), where listable() reads it.

const FOLD_SHARE = 0.8;
const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // store id → { at, fold }

const categoryFold = async (store) => {
  const hit = cache.get(store.id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.fold;

  const shown = enabledCategories(store);
  let fold = [];
  if (shown.includes("other")) {
    const rows = await Inventory.findAll({
      where: {
        store_id: store.id,
        ...shopperVisible(store),
        available: { [Op.gt]: 0 },
        image_url: { [Op.ne]: null },
        category: { [Op.in]: shown },
      },
      attributes: ["category", [fn("COUNT", col("id")), "count"]],
      group: ["category"],
      raw: true,
    });
    const total = rows.reduce((sum, r) => sum + Number(r.count), 0);
    const other = Number(rows.find((r) => r.category === "other")?.count || 0);
    if (total > 0 && other / total >= FOLD_SHARE) {
      fold = rows.map((r) => r.category).filter((c) => c !== "other");
    }
  }
  cache.set(store.id, { at: Date.now(), fold });
  return fold;
};

// Express middleware for the inventory routes (after the store is resolved)
const attachCategoryFold = async (req, res, next) => {
  try {
    if (req.store) req.store.categoryFold = await categoryFold(req.store);
  } catch (error) {
    console.error("Category fold failed:", error.message);
  }
  next();
};

// The categories shoppers see as their own tabs, and what each one lists
//   shownCategories(store)       — enabled, minus the folded ones
//   categoryWhere(store, key)    — the category condition for a tab
//                                  ("other" takes in the folded ones)
const foldOf = (store) => store?.categoryFold || [];
const shownCategories = (store) => enabledCategories(store).filter((c) => !foldOf(store).includes(c));
const categoryWhere = (store, category) => {
  const shown = shownCategories(store);
  if (!category) return { [Op.in]: enabledCategories(store) };
  if (!shown.includes(category)) return { [Op.in]: [] };
  return category === "other" && foldOf(store).length ? { [Op.in]: ["other", ...foldOf(store)] } : category;
};

// The category a shopper sees an item in: a folded item (a home store's
// shoe rack filed as "sneakers") is "other", so the Track sizes, alerts
// and "pair"/"item" wording follow the tab it's listed in, not the stray
// keyword match. shownCategory(store, key); asShown(store, plainItems).
const shownCategory = (store, category) => (foldOf(store).includes(category) ? "other" : category);
const asShown = (store, items) =>
  foldOf(store).length ? items.map((i) => (i && foldOf(store).includes(i.category) ? { ...i, category: "other" } : i)) : items;

module.exports = { categoryFold, attachCategoryFold, shownCategories, categoryWhere, shownCategory, asShown };

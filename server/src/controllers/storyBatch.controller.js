const {
  BATCH_MAX,
  DAY_MS,
  findBatch,
  findNewArrivals,
  forPicking,
  itemsFor,
  renderAll,
  searchInventory,
  storiesPageUrl,
  storyImage,
  storyThumb,
} = require("../services/stories.service.js");
const { signStoriesToken, signBatchToken } = require("../utils/jwt.js");

// The merchant's Stories page (client pages/dashboard/StoriesPage.jsx).
// Everything here is the signed-in merchant's own store (req.store).

const fail = (res, what, error, message) => {
  console.error(`${what} error:`, error.message);
  return res.status(500).json({ success: false, message });
};

// Shopify product ids are plain numbers
const isProductId = (id) => /^\d{1,19}$/.test(String(id));

// GET /api/store/stories/inventory?q=&category=&condition=&brand=&model=&size=&days=&sort=&page=
const getInventory = async (req, res) => {
  try {
    const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 1000);
    const text = (v) => (typeof v === "string" ? v.slice(0, 100) : "");
    const filters = Object.fromEntries(
      ["q", "category", "condition", "brand", "model", "size", "sort"].map((name) => [name, text(req.query[name])]),
    );
    const days = [30, 60, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 0;
    const data = await searchInventory(req.store, { ...filters, days, page });
    return res.json({ success: true, data: { ...data, max: BATCH_MAX } });
  } catch (error) {
    return fail(res, "Story inventory", error, "Couldn't load your inventory");
  }
};

// GET /api/store/stories/arrivals?days=1|3|7 — the new arrivals, and the
// page to post them from
const getArrivals = async (req, res) => {
  try {
    const days = [1, 3, 7].includes(Number(req.query.days)) ? Number(req.query.days) : 1;
    const to = new Date();
    const from = new Date(to.getTime() - days * DAY_MS);
    const items = await findNewArrivals(req.store, from, to, { links: false });
    return res.json({
      success: true,
      data: {
        count: items.length,
        // The newest few, to look at
        items: items.slice(-8).reverse().map(forPicking),
        url: items.length ? storiesPageUrl(signStoriesToken(req.store.id, from, to)) : null,
      },
    });
  } catch (error) {
    return fail(res, "Story arrivals", error, "Couldn't load your new arrivals");
  }
};

// GET /api/store/stories/picture/:productId — a small copy of its story
const getPicture = async (req, res) => {
  try {
    const [item] = isProductId(req.params.productId) ? await itemsFor(req.store, [req.params.productId]) : [];
    if (!item) return res.status(404).json({ success: false, message: "Not in stock" });
    const jpg = await storyThumb(await storyImage(req.store, item));
    res.set("Content-Type", "image/jpeg");
    res.set("Cache-Control", "private, no-store"); // the look can change any time
    return res.send(jpg);
  } catch (error) {
    return fail(res, "Story picture", error, "Couldn't make this story");
  }
};

// POST /api/store/stories/batch { product_ids } — a page to post these from
const makeBatch = async (req, res) => {
  try {
    const asked = req.body?.product_ids;
    const ids = Array.isArray(asked) ? [...new Set(asked.map(String))] : [];
    if (!ids.length || !ids.every(isProductId)) {
      return res.status(400).json({ success: false, message: "Pick at least one item" });
    }
    if (ids.length > BATCH_MAX) {
      return res.status(400).json({ success: false, message: `A batch holds up to ${BATCH_MAX} stories` });
    }
    const items = await findBatch(req.store, ids);
    if (!items.length) {
      return res.status(409).json({ success: false, message: "Those items just sold. Pick some others." });
    }
    // Starts on the pictures now, so they're ready when the page opens
    renderAll(req.store, items).catch(() => {});
    return res.json({
      success: true,
      data: {
        count: items.length,
        sold: ids.length - items.length,
        url: storiesPageUrl(signBatchToken(req.store.id, items.map((item) => item.product_id))),
      },
    });
  } catch (error) {
    return fail(res, "Story batch", error, "Couldn't make your stories. Try again.");
  }
};

module.exports = { getInventory, getArrivals, getPicture, makeBatch };

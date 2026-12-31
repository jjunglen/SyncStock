const { sequelize } = require("../config/database.js");
const { QueryTypes, Op } = require("sequelize");
const { AlertClick, Purchase, User, Account } = require("../models/index.js");
const { getPagination, buildMeta } = require("../utils/pagination.js");
const { mergeSources } = require("../utils/salesBySource.js");
const { WEBSITE_SOURCES, IN_STORE_SOURCE } = require("../utils/signupSource.js");

const getSourcingDemand = async (req, res) => {
  try {
    const results = await sequelize.query(
      `
      SELECT
        COALESCE(a.stockx_product_id, LOWER(a.product_name)) AS product_key,
        a.product_name,
        a.size,
        COUNT(DISTINCT a.user_id)::int AS demand_count,
        -- In stock = the same item in the same size has stock. One-size
        -- items have no size on either side (IS NOT DISTINCT FROM treats
        -- two empty sizes as the same; = never does). Same item: the
        -- same name (as alerts match), or the same SKU.
        BOOL_OR(EXISTS (
          SELECT 1 FROM inventory i
          WHERE i.store_id = :storeId
            AND i.available > 0
            AND i.size IS NOT DISTINCT FROM a.size
            AND (
              LOWER(i.product_name) = LOWER(a.product_name)
              OR (a.sku IS NOT NULL AND a.sku <> '' AND UPPER(i.sku) = UPPER(a.sku))
            )
        )) AS currently_in_stock
      FROM alerts a
      WHERE a.store_id = :storeId AND a.active = true
      GROUP BY product_key, a.product_name, a.size
      -- Every tracked item: the Sourcing page lists them all, the
      -- dashboard shows the top 8 and counts the rest
      ORDER BY demand_count DESC, a.product_name, a.size
      `,
      { replacements: { storeId: req.store.id }, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data: results });
  } catch (error) {
    console.error("Get sourcing demand error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch sourcing demand" });
  }
};

// Revenue SyncStock drove: exact sales (the size clicked was bought), net
// of refunds and cancellations. "Assisted" sales (another size of a
// clicked product, or another item in the same SyncStock checkout) and refunds are reported alongside, never mixed in.
const getRevenue = async (req, res) => {
  try {
    const [r] = await sequelize.query(
      `
      SELECT
        COALESCE(SUM(price_paid - refunded_amount) FILTER (WHERE match_type = 'exact'), 0)::float AS total_revenue,
        COUNT(*) FILTER (WHERE match_type = 'exact' AND refunded_amount < price_paid)::int AS purchase_count,
        COALESCE(SUM(price_paid - refunded_amount) FILTER (WHERE match_type IN ('product', 'basket')), 0)::float AS assisted_revenue,
        COUNT(*) FILTER (WHERE match_type IN ('product', 'basket') AND refunded_amount < price_paid)::int AS assisted_count,
        COALESCE(SUM(refunded_amount), 0)::float AS refunded_total
      FROM purchases
      WHERE store_id = :storeId
      `,
      { replacements: { storeId: req.store.id }, type: QueryTypes.SELECT },
    );

    return res.status(200).json({ success: true, data: r });
  } catch (error) {
    console.error("Get revenue error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch revenue" });
  }
};

// The notification funnel counts SHOPPERS, and each step only counts
// shoppers from the step before, so it always narrows:
//   tracking  — set an alert
//   notified  — …and got a restock notification (sent, not just queued)
//   clicked   — …and tapped Buy now after it
//   purchased — …and bought the exact item (not fully refunded)
// notifications_sent: every notification that went out (the stat card)
const FUNNEL_SQL = `
  WITH tracking AS (
    SELECT DISTINCT user_id FROM alerts WHERE store_id = :storeId AND user_id IS NOT NULL
  ),
  notified AS (
    SELECT t.user_id, MIN(p.created_at) AS first_at
    FROM tracking t
    JOIN pending_notifications p ON p.user_id = t.user_id AND p.store_id = :storeId AND p.sent = true
    GROUP BY t.user_id
  ),
  clicked AS (
    SELECT DISTINCT n.user_id
    FROM notified n
    JOIN alert_clicks c ON c.user_id = n.user_id AND c.store_id = :storeId AND c.clicked_at >= n.first_at
  ),
  bought AS (
    SELECT DISTINCT k.user_id
    FROM clicked k
    JOIN purchases p ON p.user_id = k.user_id AND p.store_id = :storeId
      AND p.match_type = 'exact' AND p.refunded_amount < p.price_paid
  )
  SELECT
    (SELECT COUNT(*) FROM tracking)::int AS tracking,
    (SELECT COUNT(*) FROM notified)::int AS notified,
    (SELECT COUNT(*) FROM clicked)::int AS clicked,
    (SELECT COUNT(*) FROM bought)::int AS purchased,
    (SELECT COUNT(*) FROM pending_notifications WHERE store_id = :storeId AND sent = true)::int AS notifications_sent
`;

const getFunnel = async (req, res) => {
  try {
    const [data] = await sequelize.query(FUNNEL_SQL, {
      replacements: { storeId: req.store.id },
      type: QueryTypes.SELECT,
    });

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get funnel error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch funnel" });
  }
};

// GET /api/analytics/customer-count — the dashboard's Customers card: how
// many have joined (the store's own admins aren't customers), how many in
// the last 7 and 30 days, where from, and the latest few
const DAY_MS = 24 * 60 * 60 * 1000;
const getCustomerCount = async (req, res) => {
  try {
    const customers = { store_id: req.store.id, role: "user" };
    const since = (days) => ({ [Op.gte]: new Date(Date.now() - days * DAY_MS) });
    const [count, week, month, fromWebsite, inStore, latest] = await Promise.all([
      User.count({ where: customers }),
      User.count({ where: { ...customers, created_at: since(7) } }),
      User.count({ where: { ...customers, created_at: since(30) } }),
      User.count({ where: { ...customers, signup_source: WEBSITE_SOURCES } }),
      User.count({ where: { ...customers, signup_source: IN_STORE_SOURCE } }),
      User.findAll({
        where: customers,
        attributes: ["id", "signup_source", "created_at"],
        include: [{ model: Account, attributes: ["full_name", "email"], required: true }],
        order: [["created_at", "DESC"]],
        limit: 5,
      }),
    ]);
    return res.status(200).json({
      success: true,
      data: {
        count,
        last_7_days: week,
        last_30_days: month,
        from_website: fromWebsite,
        website_clicks: req.store.widget_clicks || 0,
        in_store: inStore,
        latest: latest.map((c) => ({
          id: c.id,
          full_name: c.Account.full_name,
          email: c.Account.email,
          signup_source: c.signup_source,
          joined_at: c.created_at,
        })),
      },
    });
  } catch (error) {
    console.error("Get customer count error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch customer count" });
  }
};

// Purchases are grouped by month in the store's time zone (the same one
// the daily jobs use), so a late-night order lands in the right month
const STORE_TIME_ZONE = "America/Chicago";

const getPurchases = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query);

    const { count, rows } = await Purchase.findAndCountAll({
      where: { store_id: req.store.id },
      // The buyer's SyncStock account — Shopify's order email isn't
      // requested (protected customer data), so this is who bought
      include: [{ model: User, attributes: ["id"], include: [{ model: Account, attributes: ["email"] }] }],
      order: [["purchased_at", "DESC"]],
      limit,
      offset,
    });

    // Totals for every month (not just this page), in the store's time
    // zone: sales, and revenue the way the dashboard counts it — exact
    // size matches, after refunds, cancelled orders left out
    const months = await sequelize.query(
      `
      SELECT
        to_char(date_trunc('month', purchased_at AT TIME ZONE :tz), 'YYYY-MM') AS month,
        COUNT(*)::int AS sales,
        COUNT(*) FILTER (WHERE match_type IN ('product', 'basket'))::int AS assisted,
        COALESCE(SUM(GREATEST(price_paid - refunded_amount, 0)) FILTER (WHERE match_type = 'exact' AND cancelled_at IS NULL), 0)::float AS revenue
      FROM purchases
      WHERE store_id = :storeId
      GROUP BY 1
      ORDER BY 1 DESC
      `,
      { replacements: { storeId: req.store.id, tz: STORE_TIME_ZONE }, type: QueryTypes.SELECT },
    );
    // Where each buyer came from: the channel of the click behind the sale
    // (null: no click saved, e.g. a LabSync link)
    const clicks = await AlertClick.findAll({
      where: { store_id: req.store.id, id: [...new Set(rows.map((r) => r.click_id).filter(Boolean))] },
      attributes: ["id", "channel"],
    });
    const channelOf = new Map(clicks.map((c) => [c.id, c.channel || "buy_now"]));
    const monthOf = new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit" });

    return res.status(200).json({
      success: true,
      data: rows.map((row) => {
        const { User: buyer, ...purchase } = row.toJSON();
        return {
          ...purchase,
          click_channel: channelOf.get(purchase.click_id) || null,
          customer_email: purchase.customer_email || buyer?.Account?.email || null,
          month: monthOf.format(new Date(purchase.purchased_at)).slice(0, 7),
        };
      }),
      months,
      meta: buildMeta(count, page, limit),
    });
  } catch (error) {
    console.error("Get purchases error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch purchases" });
  }
};

// GET /api/analytics/most-viewed — the products shoppers opened most in
// the last 7 days (each shopper counted once per product, any size), with
// whether any size is in stock. For the merchant only.
const getMostViewed = async (req, res) => {
  try {
    const rows = await sequelize.query(
      `
      SELECT
        pv.shopify_product_id,
        COUNT(DISTINCT pv.account_id)::int AS viewers,
        MAX(i.product_name) AS product_name,
        MAX(i.image_url) AS image_url,
        BOOL_OR(i.available > 0) AS in_stock
      FROM product_views pv
      JOIN inventory i
        ON i.store_id = pv.store_id AND i.shopify_product_id = pv.shopify_product_id
      WHERE pv.store_id = :storeId
        AND pv.viewed_at >= NOW() - INTERVAL '7 days'
      GROUP BY pv.shopify_product_id
      ORDER BY viewers DESC, MAX(pv.viewed_at) DESC
      LIMIT 8
      `,
      { replacements: { storeId: req.store.id }, type: QueryTypes.SELECT },
    );
    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    console.error("Get most viewed error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch most viewed" });
  }
};

// GET /api/analytics/stories — Instagram story links (storyLink.controller.js):
// taps on each story's link (clicks, channel "story") and the purchases
// they led to, proven the same way as every sale (attribution.service.js).
// Last 30 days. Story views stay in Instagram, so this counts taps, not
// views; conversion = purchases ÷ taps.
const getStoryStats = async (req, res) => {
  try {
    const replacements = { storeId: req.store.id };
    const [totals] = await sequelize.query(
      `
      WITH taps AS (
        SELECT id, product_name FROM alert_clicks
        WHERE store_id = :storeId AND channel = 'story' AND clicked_at > NOW() - INTERVAL '30 days'
      )
      SELECT
        (SELECT COUNT(*)::int FROM taps) AS clicks,
        COUNT(p.id) FILTER (WHERE p.cancelled_at IS NULL AND p.refunded_amount < p.price_paid)::int AS purchases,
        COALESCE(SUM(GREATEST(p.price_paid - p.refunded_amount, 0)) FILTER (WHERE p.cancelled_at IS NULL), 0)::float AS revenue
      FROM taps t JOIN purchases p ON p.click_id = t.id AND p.store_id = :storeId
      `,
      { replacements, type: QueryTypes.SELECT },
    );
    // Most-tapped products, with their purchases
    const top = await sequelize.query(
      `
      SELECT c.product_name AS name, COUNT(DISTINCT c.id)::int AS clicks,
        COUNT(p.id) FILTER (WHERE p.cancelled_at IS NULL AND p.refunded_amount < p.price_paid)::int AS purchases
      FROM alert_clicks c
      LEFT JOIN purchases p ON p.click_id = c.id AND p.store_id = :storeId
      WHERE c.store_id = :storeId AND c.channel = 'story' AND c.clicked_at > NOW() - INTERVAL '30 days'
      GROUP BY c.product_name
      ORDER BY clicks DESC, purchases DESC
      LIMIT 5
      `,
      { replacements, type: QueryTypes.SELECT },
    );
    const clicks = totals?.clicks || 0;
    const purchases = totals?.purchases || 0;
    return res.status(200).json({
      success: true,
      data: {
        clicks,
        purchases,
        revenue: totals?.revenue || 0,
        conversion_rate: clicks ? purchases / clicks : 0,
        top,
        stories_on: !!req.store.instagram_stories,
      },
    });
  } catch (error) {
    console.error("Get story stats error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch story stats" });
  }
};

// GET /api/analytics/overview?range=7|30|90&product=<shopify_product_id>
// The dashboard's overview (components/dashboard/MerchantOverview.jsx),
// for the range and the one before it (the "vs previous" numbers and the
// chart's dashed line). Days run on Central time. With product, every
// number is about that product only (store visitors become the people
// who viewed it). Store visits and product views are kept 90 days.
//   days     — [{ day, visitors, views, alerts, clicks, revenue }], oldest
//              first, 2 × range long
//   funnel   — { tracking, alerted, clicked, bought } shoppers this range
//   sources  — [{ channel, clicks }] this range
//   heatmap  — [{ day, visitors }] last 91 days (store-wide)
//   products — top products this range: views, clicks, waiting, sold
//   activity — the latest sales, clicks and new shoppers
const OVERVIEW_RANGES = [7, 30, 90];
const TZ = "America/Chicago";
const getOverview = async (req, res) => {
  try {
    const range = OVERVIEW_RANGES.includes(Number(req.query.range)) ? Number(req.query.range) : 30;
    const product = /^\d{1,20}$/.test(String(req.query.product || "")) ? String(req.query.product) : null;
    const replacements = { storeId: req.store.id, span: range * 2 - 1, range: range - 1, product, tz: TZ };
    const q = (sql) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

    // This product's sizes (for alerts, clicks and sales), or every item
    const items = product
      ? `(SELECT id, shopify_variant_id, product_name FROM inventory WHERE store_id = :storeId AND shopify_product_id = :product)`
      : null;
    const productNames = product ? `(SELECT DISTINCT lower(product_name) FROM inventory WHERE store_id = :storeId AND shopify_product_id = :product)` : null;

    const days = await q(`
      WITH d AS (
        SELECT generate_series((NOW() AT TIME ZONE :tz)::date - :span, (NOW() AT TIME ZONE :tz)::date, INTERVAL '1 day')::date AS day
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
        COALESCE(v.n, 0)::int AS visitors, COALESCE(pv.n, 0)::int AS views,
        COALESCE(al.n, 0)::int AS alerts, COALESCE(ck.n, 0)::int AS clicks, COALESCE(rv.n, 0)::float AS revenue
      FROM d
      LEFT JOIN (
        ${
          product
            ? `SELECT day, COUNT(DISTINCT visitor) n FROM product_clicks WHERE store_id = :storeId AND shopify_product_id = :product GROUP BY day`
            : `SELECT day, COUNT(DISTINCT visitor) n FROM site_visits WHERE store_id = :storeId GROUP BY day`
        }
      ) v ON v.day = d.day
      LEFT JOIN (
        SELECT day, SUM(clicks) n FROM product_clicks
        WHERE store_id = :storeId ${product ? "AND shopify_product_id = :product" : ""} GROUP BY day
      ) pv ON pv.day = d.day
      LEFT JOIN (
        SELECT (sent_at AT TIME ZONE :tz)::date AS day, COUNT(*) n FROM notification_logs
        WHERE store_id = :storeId AND sent_at > NOW() - (:span + 2) * INTERVAL '1 day'
          ${product ? `AND inventory_id IN (SELECT id FROM ${items} i)` : ""}
        GROUP BY 1
      ) al ON al.day = d.day
      LEFT JOIN (
        SELECT (clicked_at AT TIME ZONE :tz)::date AS day, COUNT(*) n FROM alert_clicks
        WHERE store_id = :storeId AND clicked_at > NOW() - (:span + 2) * INTERVAL '1 day'
          ${product ? `AND inventory_id IN (SELECT id FROM ${items} i)` : ""}
        GROUP BY 1
      ) ck ON ck.day = d.day
      LEFT JOIN (
        SELECT (purchased_at AT TIME ZONE :tz)::date AS day, SUM(GREATEST(price_paid - refunded_amount, 0)) n FROM purchases
        WHERE store_id = :storeId AND match_type = 'exact' AND cancelled_at IS NULL
          AND purchased_at > NOW() - (:span + 2) * INTERVAL '1 day'
          ${product ? `AND (shopify_variant_id IN (SELECT shopify_variant_id FROM ${items} i) OR lower(product_name) IN ${productNames})` : ""}
        GROUP BY 1
      ) rv ON rv.day = d.day
      ORDER BY d.day
    `);

    const since = `(NOW() AT TIME ZONE :tz)::date - :range`;
    const inRange = (col) => `(${col} AT TIME ZONE :tz)::date >= ${since}`;
    const [funnel] = await q(`
      SELECT
        (SELECT COUNT(DISTINCT user_id) FROM alerts WHERE store_id = :storeId AND active = true
          ${product ? `AND lower(product_name) IN ${productNames}` : ""})::int AS tracking,
        (SELECT COUNT(DISTINCT user_id) FROM notification_logs WHERE store_id = :storeId AND ${inRange("sent_at")}
          ${product ? `AND inventory_id IN (SELECT id FROM ${items} i)` : ""})::int AS alerted,
        (SELECT COUNT(DISTINCT user_id) FROM alert_clicks WHERE store_id = :storeId AND user_id IS NOT NULL AND ${inRange("clicked_at")}
          ${product ? `AND inventory_id IN (SELECT id FROM ${items} i)` : ""})::int AS clicked,
        (SELECT COUNT(DISTINCT COALESCE(user_id::text, shopify_order_id)) FROM purchases
          WHERE store_id = :storeId AND match_type = 'exact' AND cancelled_at IS NULL AND ${inRange("purchased_at")}
          ${product ? `AND (shopify_variant_id IN (SELECT shopify_variant_id FROM ${items} i) OR lower(product_name) IN ${productNames})` : ""})::int AS bought
    `);

    const sources = await q(`
      SELECT COALESCE(channel, 'buy_now') AS channel, COUNT(*)::int AS clicks FROM alert_clicks
      WHERE store_id = :storeId AND ${inRange("clicked_at")}
        ${product ? `AND inventory_id IN (SELECT id FROM ${items} i)` : ""}
      GROUP BY 1 ORDER BY 2 DESC
    `);

    // Sales and revenue by where the buyer came from: the channel of the
    // click behind each sale. Counted like the Revenue number (exact size,
    // after refunds, cancelled left out), so the rows add up to it.
    // labsync / other: no click saved, as on the Purchases page.
    const soldBy = await q(`
      SELECT
        CASE WHEN c.id IS NOT NULL THEN COALESCE(c.channel, 'buy_now')
          WHEN p.attribution_source = 'labsync' THEN 'labsync' ELSE 'other' END AS channel,
        COUNT(*) FILTER (WHERE p.match_type = 'exact')::int AS sales,
        COUNT(*) FILTER (WHERE p.match_type <> 'exact')::int AS assisted,
        COALESCE(SUM(GREATEST(p.price_paid - p.refunded_amount, 0)) FILTER (WHERE p.match_type = 'exact'), 0)::float AS revenue
      FROM purchases p LEFT JOIN alert_clicks c ON c.id = p.click_id AND c.store_id = p.store_id
      WHERE p.store_id = :storeId AND p.cancelled_at IS NULL AND ${inRange("p.purchased_at")}
        AND NOT (p.refunded_amount > 0 AND p.refunded_amount >= COALESCE(p.price_paid, 0))
        ${product ? `AND (p.shopify_variant_id IN (SELECT shopify_variant_id FROM ${items} i) OR lower(p.product_name) IN ${productNames})` : ""}
      GROUP BY 1
    `);
    const salesBySource = mergeSources(sources, soldBy);

    const heatmap = await q(`
      WITH d AS (
        SELECT generate_series((NOW() AT TIME ZONE :tz)::date - 90, (NOW() AT TIME ZONE :tz)::date, INTERVAL '1 day')::date AS day
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(v.n, 0)::int AS visitors
      FROM d LEFT JOIN (
        SELECT day, COUNT(DISTINCT visitor) n FROM site_visits WHERE store_id = :storeId GROUP BY day
      ) v ON v.day = d.day
      ORDER BY d.day
    `);

    // Top products by views this range (one name each), with clicks,
    // shoppers waiting (active alerts) and pairs sold
    const products = await q(`
      WITH pv AS (
        SELECT shopify_product_id, SUM(clicks)::int AS views FROM product_clicks
        WHERE store_id = :storeId AND day >= ${since} GROUP BY 1
      ),
      named AS (
        SELECT DISTINCT ON (shopify_product_id) shopify_product_id, product_name, image_url
        FROM inventory WHERE store_id = :storeId AND shopify_product_id IN (SELECT shopify_product_id FROM pv)
        ORDER BY shopify_product_id, available DESC, created_at DESC
      )
      SELECT n.shopify_product_id, n.product_name AS name, n.image_url, pv.views,
        (SELECT COUNT(*) FROM alert_clicks c JOIN inventory i ON i.id = c.inventory_id
          WHERE c.store_id = :storeId AND i.shopify_product_id = n.shopify_product_id AND ${inRange("c.clicked_at")})::int AS clicks,
        (SELECT COUNT(*) FROM alerts a WHERE a.store_id = :storeId AND a.active = true AND lower(a.product_name) = lower(n.product_name))::int AS waiting,
        (SELECT COUNT(*) FROM purchases p WHERE p.store_id = :storeId AND p.match_type = 'exact' AND p.cancelled_at IS NULL
          AND lower(p.product_name) = lower(n.product_name) AND ${inRange("p.purchased_at")})::int AS sold
      FROM pv JOIN named n ON n.shopify_product_id = pv.shopify_product_id
      ORDER BY pv.views DESC, n.product_name
      LIMIT 8
    `);

    const activity = await q(`
      (SELECT 'sale' AS kind, product_name AS label, price_paid::float AS amount, NULL AS channel, purchased_at AS at
        FROM purchases WHERE store_id = :storeId AND match_type = 'exact' AND cancelled_at IS NULL ORDER BY purchased_at DESC LIMIT 8)
      UNION ALL
      (SELECT 'click', product_name, NULL, channel, clicked_at
        FROM alert_clicks WHERE store_id = :storeId ORDER BY clicked_at DESC LIMIT 8)
      UNION ALL
      (SELECT 'shopper', NULL, NULL, signup_source, created_at
        FROM users WHERE store_id = :storeId AND role = 'user' ORDER BY created_at DESC LIMIT 8)
      ORDER BY at DESC LIMIT 8
    `);

    return res.status(200).json({ success: true, data: { range, product, days, funnel, sources, sales_by_source: salesBySource, heatmap, products, activity } });
  } catch (error) {
    console.error("Get overview error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load the dashboard" });
  }
};

// GET /api/analytics/activity?kind=&channel=&q=&before=&limit=
// Every sale, click and new shopper, newest first, for the dashboard's
// "All activity" pop-up (MerchantOverview.jsx). Pages by time: `before`
// is the last row's time; `next` is null at the end.
//   kind    — sale | click | shopper (default: all)
//   channel — clicks only: email | story | syncstock (Buy now and cart)
//   q       — product name contains (sales and clicks; hides new shoppers)
const ACTIVITY_KINDS = ["sale", "click", "shopper"];
const CLICK_CHANNELS = { email: ["email"], story: ["story"], syncstock: ["buy_now", "cart"] };
const getActivity = async (req, res) => {
  try {
    const kind = ACTIVITY_KINDS.includes(req.query.kind) ? req.query.kind : null;
    const channels = CLICK_CHANNELS[req.query.channel] || null;
    const q = String(req.query.q || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 40));
    const before = req.query.before && !Number.isNaN(Date.parse(req.query.before)) ? new Date(req.query.before) : null;
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const replacements = { storeId: req.store.id, like, before, limit: limit + 1, channels: channels || ["_"] };

    const parts = [];
    if ((!kind || kind === "sale") && !channels) {
      parts.push(`SELECT 'sale' AS kind, product_name AS label, price_paid::float AS amount, attribution_source AS channel, purchased_at AS at
        FROM purchases WHERE store_id = :storeId AND match_type = 'exact' AND cancelled_at IS NULL
        ${q ? "AND product_name ILIKE :like" : ""} ${before ? "AND purchased_at < :before" : ""}`);
    }
    if (!kind || kind === "click") {
      parts.push(`SELECT 'click' AS kind, product_name AS label, NULL::float AS amount, COALESCE(channel, 'buy_now') AS channel, clicked_at AS at
        FROM alert_clicks WHERE store_id = :storeId
        ${channels ? "AND COALESCE(channel, 'buy_now') IN (:channels)" : ""}
        ${q ? "AND product_name ILIKE :like" : ""} ${before ? "AND clicked_at < :before" : ""}`);
    }
    if ((!kind || kind === "shopper") && !q && !channels) {
      parts.push(`SELECT 'shopper' AS kind, NULL AS label, NULL::float AS amount, signup_source AS channel, created_at AS at
        FROM users WHERE store_id = :storeId AND role = 'user' ${before ? "AND created_at < :before" : ""}`);
    }
    if (!parts.length) return res.status(200).json({ success: true, data: { rows: [], next: null } });

    const rows = await sequelize.query(`SELECT * FROM (${parts.join(" UNION ALL ")}) ev ORDER BY at DESC LIMIT :limit`, {
      replacements,
      type: QueryTypes.SELECT,
    });
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    return res.status(200).json({
      success: true,
      data: { rows: page, next: more ? new Date(page[page.length - 1].at).toISOString() : null },
    });
  } catch (error) {
    console.error("Get activity error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load activity" });
  }
};

module.exports = { getSourcingDemand, getRevenue, getFunnel, getCustomerCount, getPurchases, getMostViewed, getStoryStats, getOverview, getActivity };
// --- Price check (merchant): brand-new pairs vs StockX -----------------
const { Op: PriceOp } = require("sequelize");
const {
  runPriceCheck,
  priceCheckProgress,
  isPriceCheckEnabled,
  ELIGIBLE,
} = require("../services/priceCheck.service.js");
const { Inventory, StockxPriceCheck } = require("../models/index.js");

const notEnabled = (res) =>
  res.status(403).json({ success: false, message: "Price check isn't available for this store yet" });

// Status for one pair. "below_bid" counts from $1: a StockX buyer is
// offering more than this price right now.
const priceStatus = (price, ask, bid) => {
  if (bid != null && price < bid) return "below_bid";
  if (ask != null && price > ask) return "above_ask";
  return "priced_right";
};

// GET /api/analytics/price-check
const getPriceCheck = async (req, res) => {
  try {
    if (!isPriceCheckEnabled(req.store)) return notEnabled(res);
    const pairs = await Inventory.findAll({
      where: { store_id: req.store.id, category: "sneakers", available: { [PriceOp.gt]: 0 }, ...ELIGIBLE },
      attributes: ["id", "product_name", "sku", "size", "price", "image_url", "shopify_product_id"],
      order: [["product_name", "ASC"]],
    });
    const checks = new Map(
      (await StockxPriceCheck.findAll({ where: { store_id: req.store.id } })).map((c) => [c.inventory_id, c]),
    );
    const shopHandle = req.store.shopify_domain.replace(/\.myshopify\.com$/, "");

    const rows = pairs.map((p) => {
      const c = checks.get(p.id);
      const price = Number(p.price);
      const ask = c?.lowest_ask != null ? Number(c.lowest_ask) : null;
      const bid = c?.highest_bid != null ? Number(c.highest_bid) : null;
      const own = c?.own_ask != null ? Number(c.own_ask) : null;
      const matched = c?.status === "matched" && (ask != null || bid != null);
      return {
        id: p.id,
        product_name: p.product_name,
        style_id: p.sku,
        size: p.size,
        image_url: p.image_url,
        price,
        lowest_ask: ask,
        highest_bid: bid,
        vs_ask: matched && ask != null ? Math.round(price - ask) : null,
        below_bid_by: matched && bid != null && price < bid ? Math.round(bid - price) : 0,
        own_lowest_ask: matched && own != null && ask != null && own <= ask,
        status: !c ? "not_checked" : matched ? priceStatus(price, ask, bid) : c.status,
        shopify_admin_url: `https://admin.shopify.com/store/${shopHandle}/products/${p.shopify_product_id}`,
      };
    });

    const matchedRows = rows.filter((r) => ["below_bid", "above_ask", "priced_right"].includes(r.status));
    const checkedAt = [...checks.values()].map((c) => c.checked_at).filter(Boolean).sort().pop() || null;
    return res.status(200).json({
      success: true,
      data: {
        rows,
        summary: {
          pairs: rows.length,
          compared: matchedRows.length,
          below_bid: matchedRows.filter((r) => r.status === "below_bid").length,
          above_ask: matchedRows.filter((r) => r.status === "above_ask").length,
          own_lowest_ask: matchedRows.filter((r) => r.own_lowest_ask).length,
          money_left: matchedRows.reduce((sum, r) => sum + r.below_bid_by, 0),
        },
        checked_at: checkedAt,
        progress: priceCheckProgress(req.store),
      },
    });
  } catch (error) {
    console.error("Get price check error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to load price check" });
  }
};

// POST /api/analytics/price-check/refresh — starts a check in the
// background (a few minutes); the page polls getPriceCheck for progress
const refreshPriceCheck = async (req, res) => {
  if (!isPriceCheckEnabled(req.store)) return notEnabled(res);
  if (!priceCheckProgress(req.store)?.running) {
    runPriceCheck(req.store).catch((err) => console.error("Price check error:", err.message));
  }
  return res.status(202).json({ success: true, data: { progress: priceCheckProgress(req.store) } });
};

module.exports.getPriceCheck = getPriceCheck;
module.exports.refreshPriceCheck = refreshPriceCheck;

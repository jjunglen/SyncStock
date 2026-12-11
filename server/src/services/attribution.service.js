const { AlertClick, Purchase, PixelClaim, Inventory, Alert } = require("../models/index.js");
const { sizeKey } = require("../utils/skuMatch.js");
const { parseVariantTitle } = require("../utils/parseVariantTitle.js");

// "12M/13.5W - Pre-Owned / The Laboratory DTX" → "12M/13.5W"
const sizeFromTitle = (title) => (title ? parseVariantTitle(String(title)).size || null : null);
const { shopifyGraphql, gid } = require("../utils/shopifyGraphql.js");

// Sales only count with proof that a Syncstock click led to them:
//   cart_tag — the order carries syncstock_click_id, which our "Buy now"
//              cart link puts on the Shopify cart (redirect.controller.js).
//              It rides along while the shopper browses, as long as they
//              check out that cart.
//   pixel    — the store's web pixel (shopify-app/extensions) saw the
//              checkout complete in the browser that clicked, which also
//              covers "Buy it now" / Shop Pay buttons that skip the cart.
//   labsync  — the order carries labsync_click_id: a "Buy now" link from an
//              alert sent by LabSync, SyncStock's earlier version, before
//              the move on 2026-09-30. Those links still work, but their
//              clicks were recorded by LabSync, so they're matched to the
//              store's alerts instead (attributeLabSyncLinks).
// Either way, the click must be for the exact variant bought, and made
// within CLICK_WINDOW_DAYS of the order. Matching the order's email to a
// shopper is NOT proof — someone with alerts can buy for other reasons.
const CLICK_WINDOW_DAYS = 7;
const CLICK_ATTRIBUTE = "syncstock_click_id";
// A multi-item cart tags each item's click: syncstock_click_id,
// syncstock_click_id_2, syncstock_click_id_3, …
const CLICK_ATTRIBUTE_RE = /^syncstock_click_id(_\d+)?$/;
// The pixel reports as checkout completes, so a real claim is minutes
// from the order — this stops old orders being claimed after the fact
const CLAIM_MAX_GAP_MS = 60 * 60 * 1000;
// Small allowance for clock differences between Shopify and us
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-store sales come through Shopify POS (source "pos"). Copyt's
// "store-owned" tag is NOT in-store: it marks stock the store owns, and
// Copyt adds it to web and POS orders alike, after the order is placed.
const isPosOrder = (order) => {
  const tags = (order.tags || "").toLowerCase().split(",").map((t) => t.trim());
  const sourceName = (order.source_name || "").toLowerCase();
  return sourceName === "pos" || tags.includes("pos");
};

// Copyt deletes a listing once it sells, so an order read later has lines
// with no variant. Those lines are matched by SKU and size label instead.
const lineKey = (line) => (line.variant_id ? String(line.variant_id) : `gone:${line.sku || ""}:${line.title || ""}:${line.variant_title || ""}`);

// What was actually paid for the line: price × quantity, less discounts
const lineTotal = (line) => {
  const gross = (parseFloat(line.price) || 0) * (line.quantity || 1);
  const discounts = (line.discount_allocations || []).reduce(
    (sum, d) => sum + (parseFloat(d.amount) || 0),
    0,
  );
  return Math.max(gross - discounts, 0).toFixed(2);
};

// The order line for the clicked item: the exact variant. Clicks from
// before variants were recorded, and lines whose variant Copyt has since
// deleted, fall back to SKU — plus the size label when the variant is gone.
const lineForClick = (click, lineItems) => {
  if (click.shopify_variant_id) {
    const exact = lineItems.find((line) => line.variant_id && String(line.variant_id) === click.shopify_variant_id);
    if (exact) return exact;
  }
  if (!click.sku) return undefined;
  const sameSku = (line) => line.sku && line.sku.toLowerCase() === click.sku.toLowerCase();
  if (!click.shopify_variant_id) return lineItems.find((line) => line.variant_id && sameSku(line));
  return lineItems.find(
    (line) => !line.variant_id && sameSku(line) && (!line.variant_title || !click.size || sizeKey(sizeFromTitle(line.variant_title)) === sizeKey(click.size)),
  );
};

const categoryForVariant = async (store, variantId) => {
  if (!variantId) return "sneakers";
  const item = await Inventory.findOne({
    where: { store_id: store.id, shopify_variant_id: variantId },
    attributes: ["category"],
  });
  return item?.category || "sneakers";
};

// Saves one sold line, or upgrades an "Assisted" row to a full sale when
// exact proof turns up later. One row per order + variant.
const savePurchase = async (store, order, line, click, source, matchType) => {
  const orderId = String(order.id);
  const variantId = line.variant_id ? String(line.variant_id) : null;
  const where = { store_id: store.id, shopify_order_id: orderId, shopify_variant_id: variantId };
  // A line whose variant is gone: one row per order + item name (it may
  // already be recorded with its variant, from when the order came in)
  const lookup = variantId ? where : { store_id: store.id, shopify_order_id: orderId, product_name: line.title || click.product_name };
  try {
    const existing = await Purchase.findOne({ where: lookup });
    if (existing) {
      // Exact proof beats "Assisted" (another size, or same order)
      if (existing.match_type !== "exact" && matchType === "exact") {
        await existing.update({
          match_type: "exact",
          click_id: click.id,
          attribution_source: source,
          alert_id: click.alert_id,
          user_id: click.user_id,
          size: click.size,
        });
        console.log(`Sale upgraded to exact (${source}) — ${line.title} on order ${orderId} (store ${store.id})`);
        return 1;
      }
      return 0;
    }
    await Purchase.create({
      ...where,
      user_id: click.user_id,
      alert_id: click.alert_id,
      click_id: click.id,
      attribution_source: source,
      match_type: matchType,
      category: await categoryForVariant(store, variantId),
      product_name: line.title || click.product_name,
      sku: line.sku || click.sku,
      // An assisted sale may be another size than the one clicked
      size: matchType === "exact" ? click.size || sizeFromTitle(line.variant_title) : null,
      price_paid: lineTotal(line),
      customer_email: order.email || null,
      purchased_at: new Date(order.created_at || Date.now()),
    });
    console.log(
      `${matchType === "exact" ? "Sale" : `Assisted sale (${matchType})`} attributed (${source}) — ${line.title} on order ${orderId} (store ${store.id})`,
    );
    return 1;
  } catch (error) {
    // The webhook, the pixel and the nightly check raced to record the
    // same line — fine
    if (error.name !== "SequelizeUniqueConstraintError") throw error;
    return 0;
  }
};

// Records a Purchase for every order line a valid click proves. Proof is
// the cart tag, the pixel's claim, or Shopify's visit history (utm). The
// click must be within CLICK_WINDOW_DAYS before the order:
//   exact   — the clicked size was bought: a sale
//   product — only another size/condition of the clicked product was
//             bought: "Assisted", reported separately
//   basket  — another item in the same SyncStock checkout: "Assisted"
// Safe to run any number of times for the same order.
const attributeSyncStockClicks = async (store, order) => {
  if (!order?.id || isPosOrder(order)) return 0;

  const orderId = String(order.id);
  const orderedAt = new Date(order.created_at || Date.now());
  const lineItems = (order.line_items || []).filter((line) => line.variant_id || line.sku || line.title);

  const tagIds = (order.note_attributes || [])
    .filter((attr) => CLICK_ATTRIBUTE_RE.test(attr.name || ""))
    .map((attr) => String(attr.value));
  const claims = await PixelClaim.findAll({
    where: { store_id: store.id, shopify_order_id: orderId },
  });
  // Strongest proof first, so a line proven several ways keeps that label
  const candidates = [
    ...tagIds.map((id) => ({ id, source: "cart_tag" })),
    ...claims
      .filter((claim) => Math.abs(new Date(claim.created_at) - orderedAt) <= CLAIM_MAX_GAP_MS)
      .map((claim) => ({ id: claim.click_id, source: "pixel" })),
    ...(order.utm_click_ids || []).map((id) => ({ id, source: "utm" })),
  ].filter((candidate) => UUID_RE.test(candidate.id));
  if (candidates.length === 0 || lineItems.length === 0) return 0;

  const clicks = await AlertClick.findAll({
    where: { id: [...new Set(candidates.map((c) => c.id))], store_id: store.id },
  });
  const clicksById = new Map(clicks.map((click) => [click.id, click]));
  // Which product each click was for, for assisted (other-size) matches
  const clickedItems = await Inventory.findAll({
    where: { id: clicks.map((c) => c.inventory_id).filter(Boolean), store_id: store.id },
    attributes: ["id", "shopify_product_id"],
  });
  const productOfItem = new Map(clickedItems.map((i) => [i.id, i.shopify_product_id]));

  const valid = candidates
    .map((c) => ({ ...c, click: clicksById.get(c.id) }))
    .filter(({ click }) => {
      if (!click) return false;
      const age = orderedAt - new Date(click.clicked_at);
      return age >= -CLOCK_SKEW_MS && age <= CLICK_WINDOW_DAYS * DAY_MS;
    });

  let recorded = 0;
  const credited = new Set();
  const usedClicks = new Set();

  // 1. Exact: the clicked variant was bought
  for (const { click, source } of valid) {
    const line = lineForClick(click, lineItems);
    if (!line || credited.has(lineKey(line))) continue;
    credited.add(lineKey(line));
    usedClicks.add(click.id);
    recorded += await savePurchase(store, order, line, click, source, "exact");
  }

  // 2. Assisted: another size/condition of a clicked product was bought
  for (const { click, source } of valid) {
    if (usedClicks.has(click.id)) continue;
    const productId = productOfItem.get(click.inventory_id);
    if (!productId) continue;
    const line = lineItems.find(
      (l) => l.product_id && String(l.product_id) === String(productId) && !credited.has(lineKey(l)),
    );
    if (!line) continue;
    credited.add(lineKey(line));
    usedClicks.add(click.id);
    recorded += await savePurchase(store, order, line, click, source, "product");
  }

  // 3. Same order ("basket"): the buyer's own SyncStock checkout (cart tag
  //    or pixel) proved at least one line, and they added more items to
  //    that checkout themselves. Counted as Assisted, never as revenue.
  const checkout = valid.find(({ click, source }) => usedClicks.has(click.id) && (source === "cart_tag" || source === "pixel"));
  if (checkout) {
    // The buyer and proof of the checkout, but no alert: they didn't
    // click these items
    const basketClick = { ...checkout.click.get({ plain: true }), alert_id: null, size: null };
    for (const line of lineItems) {
      if (credited.has(lineKey(line))) continue;
      credited.add(lineKey(line));
      recorded += await savePurchase(store, order, line, basketClick, checkout.source, "basket");
    }
  }
  return recorded;
};

// LabSync links (see the top of this file). A LabSync "Buy now" link put
// the alerted item in the cart, so with the order tagged:
//   - a one-item order is the item the link put in the cart: a sale
//   - in a bigger order, a line matching one of the store's alerts (same
//     product) counts — exact when the alert's size was bought, assisted
//     for another size; other lines aren't credited
// The buyer and alert are linked when an alert matches. Lines already
// credited another way are left alone (one row per order + variant).
// dryRun: returns what would be credited, saving nothing.
const LABSYNC_ATTRIBUTE_RE = /^labsync_click_id(_\d+)?$/;
const hasLabSyncTag = (order) => (order.note_attributes || []).some((a) => LABSYNC_ATTRIBUTE_RE.test(a.name || ""));
const sameProduct = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

const attributeLabSyncLinks = async (store, order, { dryRun = false } = {}) => {
  const plan = [];
  if (!order?.id || isPosOrder(order) || !hasLabSyncTag(order)) return dryRun ? plan : 0;
  const lineItems = (order.line_items || []).filter((line) => line.variant_id || line.title);
  if (!lineItems.length) return dryRun ? plan : 0;

  const variants = await Inventory.findAll({
    where: { store_id: store.id, shopify_variant_id: lineItems.filter((l) => l.variant_id).map((l) => String(l.variant_id)) },
    attributes: ["shopify_variant_id", "product_name", "size", "sku"],
  });
  const itemOf = new Map(variants.map((v) => [String(v.shopify_variant_id), v]));
  const alerts = await Alert.findAll({
    where: { store_id: store.id },
    attributes: ["id", "user_id", "product_name", "size", "sku"],
  });

  let recorded = 0;
  for (const line of lineItems) {
    const item = line.variant_id ? itemOf.get(String(line.variant_id)) : null;
    const name = item?.product_name || line.title;
    // Size from inventory, or Shopify's label when Copyt deleted the variant
    const size = item?.size || sizeFromTitle(line.variant_title);
    const forProduct = alerts.filter((a) => sameProduct(a.product_name, name) || (a.sku && line.sku && sameProduct(a.sku, line.sku)));
    const exactAlert = forProduct.find((a) => a.size && size && sizeKey(a.size) === sizeKey(size));
    const alert = exactAlert || forProduct[0] || null;
    let matchType = null;
    if (lineItems.length === 1 || exactAlert) matchType = "exact";
    else if (alert) matchType = "product";
    if (!matchType) continue;
    const already = await Purchase.findOne({
      where: line.variant_id
        ? { store_id: store.id, shopify_order_id: String(order.id), shopify_variant_id: String(line.variant_id) }
        : { store_id: store.id, shopify_order_id: String(order.id), product_name: line.title || name },
    });
    plan.push({ order: String(order.id), product: name, size, match: matchType, alert: alert ? alert.id : null, already_counted: !!already });
    if (dryRun) continue;
    const click = { id: null, user_id: alert?.user_id || null, alert_id: alert?.id || null, size, product_name: name, sku: line.sku };
    recorded += await savePurchase(store, order, line, click, "labsync", matchType);
  }
  return dryRun ? plan : recorded;
};

// Every way a sale is proven, for one order. Safe to run repeatedly.
const attributeOrder = async (store, order) =>
  (await attributeSyncStockClicks(store, order)) + (await attributeLabSyncLinks(store, order));

// The order fields SyncStock reads — for one order and the nightly list
const ORDER_FIELDS = `
  legacyResourceId createdAt cancelledAt sourceName tags
  customAttributes { key value }
  lineItems(first: 20) {
    nodes {
      title sku quantity variantTitle
      variant { legacyResourceId product { legacyResourceId } }
      originalUnitPriceSet { shopMoney { amount } }
      discountAllocations { allocatedAmountSet { shopMoney { amount } } }
    }
  }
  refunds(first: 5) {
    refundLineItems(first: 10) {
      nodes {
        lineItem { title variant { legacyResourceId } }
        subtotalSet { shopMoney { amount } }
      }
    }
  }
  customerJourneySummary {
    ready
    firstVisit { utmParameters { source content } }
    lastVisit { utmParameters { source content } }
  }
`;
const ORDER_QUERY = `query ($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`;
const RECENT_ORDERS_QUERY = `
  query ($cursor: String, $query: String) {
    orders(first: 10, after: $cursor, query: $query, sortKey: CREATED_AT) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ORDER_FIELDS} }
    }
  }
`;

// Our alert links carry utm_source=syncstock and the click ID as
// utm_content (redirect.controller.js). Shopify's visit history keeps
// them for the shopper's first and last visit before the order — even
// when they left and came back later. Empty until Shopify has processed
// the order (up to 48 hours), or when the shopper declined tracking.
const utmClickIds = (journey) =>
  [journey?.firstVisit, journey?.lastVisit]
    .map((visit) => visit?.utmParameters)
    .filter((utm) => utm && String(utm.source || "").toLowerCase() === "syncstock")
    .map((utm) => String(utm.content || ""))
    .filter((id) => UUID_RE.test(id));

// GraphQL order → the same shape as the orders/create webhook, which
// attributeOrder works with — plus visit-history click IDs and refunds.
// No customer email: SyncStock only requests Shopify's basic
// protected-data level, and the click proves who bought.
const toOrderPayload = (order) => ({
  id: order.legacyResourceId,
  email: null,
  created_at: order.createdAt,
  cancelled_at: order.cancelledAt || null,
  source_name: order.sourceName,
  tags: (order.tags || []).join(", "),
  note_attributes: (order.customAttributes || []).map((a) => ({ name: a.key, value: a.value })),
  utm_click_ids: [...new Set(utmClickIds(order.customerJourneySummary))],
  line_items: order.lineItems.nodes.map((line) => ({
    title: line.title,
    sku: line.sku,
    quantity: line.quantity,
    // The size label stays on the order even after the variant is deleted
    variant_title: line.variantTitle || null,
    variant_id: line.variant?.legacyResourceId || null,
    product_id: line.variant?.product?.legacyResourceId || null,
    price: line.originalUnitPriceSet?.shopMoney?.amount,
    discount_allocations: (line.discountAllocations || []).map((d) => ({
      amount: d.allocatedAmountSet?.shopMoney?.amount,
    })),
  })),
  // Refunded amount per variant, summed over all of the order's refunds
  refunded_by_variant: (order.refunds || []).reduce((totals, refund) => {
    for (const item of refund.refundLineItems?.nodes || []) {
      const variantId = item.lineItem?.variant?.legacyResourceId;
      if (!variantId) continue;
      totals[variantId] = (totals[variantId] || 0) + (parseFloat(item.subtotalSet?.shopMoney?.amount) || 0);
    }
    return totals;
  }, {}),
  // The same, by item name — for lines whose variant Copyt deleted
  refunded_by_title: (order.refunds || []).reduce((totals, refund) => {
    for (const item of refund.refundLineItems?.nodes || []) {
      if (item.lineItem?.variant?.legacyResourceId || !item.lineItem?.title) continue;
      const title = item.lineItem.title.toLowerCase();
      totals[title] = (totals[title] || 0) + (parseFloat(item.subtotalSet?.shopMoney?.amount) || 0);
    }
    return totals;
  }, {}),
});

// The order from Shopify, or null if it can't be read yet
const fetchOrder = async (store, orderId) => {
  if (!/^\d+$/.test(String(orderId))) return null;
  try {
    const data = await shopifyGraphql(store, ORDER_QUERY, { id: gid("Order", orderId) }, { allowPartial: true });
    return data?.order ? toOrderPayload(data.order) : null;
  } catch (error) {
    console.error(`Couldn't read order ${orderId}:`, error.message);
    return null;
  }
};

// Cancellations and refunds, from the order as Shopify has it now. Sets
// absolute amounts (not increments), so a repeated webhook or the nightly
// check can never subtract twice. A cancelled order's sales count as
// fully refunded.
const applyRefunds = async (store, order) => {
  const purchases = await Purchase.findAll({
    where: { store_id: store.id, shopify_order_id: String(order.id) },
  });
  let changed = 0;
  for (const purchase of purchases) {
    const paid = parseFloat(purchase.price_paid) || 0;
    const refunded = order.cancelled_at
      ? paid
      : Math.min(
          paid,
          order.refunded_by_variant?.[purchase.shopify_variant_id] ||
            order.refunded_by_title?.[String(purchase.product_name || "").toLowerCase()] ||
            0,
        );
    const cancelledAt = order.cancelled_at ? new Date(order.cancelled_at) : null;
    const sameRefund = Math.abs(refunded - (parseFloat(purchase.refunded_amount) || 0)) < 0.005;
    const sameCancel = (cancelledAt?.getTime() || null) === (purchase.cancelled_at ? new Date(purchase.cancelled_at).getTime() : null);
    if (sameRefund && sameCancel) continue;
    await purchase.update({ refunded_amount: refunded.toFixed(2), cancelled_at: cancelledAt });
    changed += 1;
    console.log(
      `Sale ${order.cancelled_at ? "cancelled" : "refund updated"} — ${purchase.product_name} on order ${order.id}: ` +
        `$${refunded.toFixed(2)} of $${paid.toFixed(2)} refunded (store ${store.id})`,
    );
  }
  return changed;
};

// orders/cancelled and refunds/create webhooks: re-read the order
const refreshOrderRefunds = async (store, orderId) => {
  const order = await fetchOrder(store, orderId);
  if (order) await applyRefunds(store, order);
};

// The pixel's report: save it for the webhook, then attribute right away
// if Shopify already has the order (the order details always come from
// Shopify, never from the browser).
const recordPixelCheckout = async (store, orderId, clickIds) => {
  await PixelClaim.bulkCreate(
    clickIds.map((clickId) => ({
      store_id: store.id,
      shopify_order_id: orderId,
      click_id: clickId,
    })),
    { ignoreDuplicates: true },
  );

  const order = await fetchOrder(store, orderId);
  // Not readable yet — the orders/create webhook will pick the claim up
  if (!order) return 0;
  return attributeOrder(store, order);
};

// Nightly safety net over every order in the click window. Catches sales
// whose webhook never arrived, shoppers who came back later (visit
// history, ready up to 48 hours after the order), and refunds or
// cancellations whose webhook was missed. Idempotent.
const MAX_RECONCILE_PAGES = 100;
const reconcileRecentOrders = async (store) => {
  const since = new Date(Date.now() - (CLICK_WINDOW_DAYS + 1) * DAY_MS).toISOString().slice(0, 10);
  let cursor = null;
  let pages = 0;
  const result = { orders: 0, sales: 0, refundsUpdated: 0 };
  do {
    const data = await shopifyGraphql(
      store,
      RECENT_ORDERS_QUERY,
      { cursor, query: `created_at:>=${since}` },
      { allowPartial: true },
    );
    const page = data?.orders;
    if (!page) break;
    for (const node of page.nodes) {
      const order = toOrderPayload(node);
      result.orders += 1;
      result.sales += await attributeOrder(store, order);
      result.refundsUpdated += await applyRefunds(store, order);
    }
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    pages += 1;
  } while (cursor && pages < MAX_RECONCILE_PAGES);
  return result;
};

module.exports = {
  attributeLabSyncLinks,
  hasLabSyncTag,
  toOrderPayload,
  RECENT_ORDERS_QUERY,
  CLICK_WINDOW_DAYS,
  CLICK_ATTRIBUTE,
  UUID_RE,
  attributeOrder,
  recordPixelCheckout,
  applyRefunds,
  refreshOrderRefunds,
  reconcileRecentOrders,
};

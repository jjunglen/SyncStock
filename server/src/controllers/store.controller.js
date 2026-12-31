const { canSendReminders } = require("../services/reminderEmail.service.js");
const { recordVisit } = require("../services/visit.service.js");
const { enabledCategories, otherCategoryName, logoUrl, smsAvailable } = require("../utils/storeSettings.js");

const getStore = async (req, res) => {
  if (!req.store) {
    return res
      .status(400)
      .json({ success: false, message: "Store not resolved" });
  }
  // Every store page loads this once: count the visit (mobile vs desktop)
  recordVisit(req);
  return res.status(200).json({
    success: true,
    data: {
      id: req.store.id,
      name: req.store.name,
      subdomain: req.store.subdomain,
      plan: req.store.plan,
      status: req.store.status,
      currency: req.store.currency,
      // Branding + categories for the shopper site
      logo_url: logoUrl(req.store),
      enabled_categories: enabledCategories(req.store),
      // The merchant's name for the "other" category (null = "Other")
      other_category_name: otherCategoryName(req.store),
      // The store sends the weekly reminder: shoppers get a switch for it
      reminder_emails: !!req.store.reminder_emails && canSendReminders(req.store),
      // It emails about carts and things they came back to: the site keeps
      // a signed-in shopper's cart (cart.controller.js)
      followup_emails: !!req.store.followup_since && canSendReminders(req.store),
      // Whether shoppers can add a phone for text alerts right now
      sms_available: smsAvailable(req.store),
      // "Sell your items" (beta) — the navbar button and the payout choices
      sell_enabled: !!req.store.sell_enabled,
      credit_bonus: req.store.credit_bonus ?? 0,
      // false: the merchant keeps the site out of search engines
      search_indexing: req.store.search_indexing !== false,
      // The Coming soon page is on (shopper site tab and dashboard tab)
      coming_soon: !!req.store.coming_soon,
    },
  });
};

// GET /api/store/mine — the logged-in merchant's own store, found from
// their login rather than the web address (the merchant dashboard runs on
// syncstock.io, which has no store subdomain for GET /store to read)
const getMyStore = (req, res) =>
  res.status(200).json({
    success: true,
    data: {
      id: req.store.id,
      name: req.store.name,
      subdomain: req.store.subdomain,
      plan: req.store.plan,
      status: req.store.status,
      billing_status: req.store.billing_status,
      // For the dashboard's welcome card (first 30 days)
      created_at: req.store.createdAt,
    },
  });

module.exports = { getStore, getMyStore };

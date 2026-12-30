const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");
const { encrypt, decrypt } = require("../utils/encryption.js");


const Store = sequelize.define(
"Store",
{
    id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
    },
    name: {
    type: DataTypes.STRING,
    allowNull: false,
    },
    shopify_domain: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    },
    storefront_url: {
    type: DataTypes.STRING,
    allowNull: false,
    },
    shopify_access_token: {
    type: DataTypes.TEXT,
    allowNull: false,
    get() {
        const raw = this.getDataValue("shopify_access_token");
        return raw ? decrypt(raw) : raw;
    },
    set(value) {
        this.setDataValue(
        "shopify_access_token",
        value ? encrypt(value) : value,
        );
    },
    },
    // Shopify's expiring offline tokens (utils/shopifyToken.js): the
    // access token lasts about an hour and is renewed with the refresh
    // token, which is replaced on every renewal and lasts 90 days. No
    // expiry means an older token that never expires.
    shopify_refresh_token: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
        const raw = this.getDataValue("shopify_refresh_token");
        return raw ? decrypt(raw) : raw;
    },
    set(value) {
        this.setDataValue(
        "shopify_refresh_token",
        value ? encrypt(value) : value,
        );
    },
    },
    shopify_token_expires_at: {
    type: DataTypes.DATE,
    allowNull: true,
    },
    shopify_refresh_expires_at: {
    type: DataTypes.DATE,
    allowNull: true,
    },
    shopify_webhook_secret: {
        type: DataTypes.STRING,
        allowNull: true,
        get() {
            const raw = this.getDataValue("shopify_webhook_secret");
            return raw ? decrypt(raw) : raw;
        },
        set(value) {
            this.setDataValue(
            "shopify_webhook_secret",
            value ? encrypt(value) : value,
            );
    },
    },
    notification_from_email: {
    type: DataTypes.STRING,
    allowNull: true,
    },
    // The currency of the store's prices, from Shopify ("USD", "COP").
    // Prices are shown in it, never converted (utils/money.js;
    // migrateStoreCurrency.js)
    currency: {
    type: DataTypes.STRING(3),
    allowNull: false,
    defaultValue: "USD",
    },
    // free | starter ($19) | internal (the flagship store). "pro" is what
    // Starter was called until Dec 2026; treated the same
    plan: {
    type: DataTypes.ENUM("free", "starter", "pro", "scale", "internal"),
    allowNull: true,
    },
    // Where the merchant is in onboarding, so they can leave and come
    // back: account → subdomain → plan → complete. The store only goes
    // live (status "active") at complete.
    onboarding_step: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "account",
      validate: { isIn: [["account", "subdomain", "plan", "complete"]] },
    },
    // Text alerts on/off for the whole store — set by the plan step
    sms_enabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // The store's activated SyncStock web pixel (set on Shopify connect).
    // Null means the pixel isn't running, so only cart-tagged sales count.
    web_pixel_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    // What SyncStock last saw in the store's live Shopify theme
    // (services/themeSetup.service.js): { access, theme_id, theme_name,
    // button_on, sections, banner_on_home, checked_at }. Null until the
    // first check.
    theme_status: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    // The theme the merchant was last emailed about (one email per theme)
    theme_prompt_sent_for: {
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    // Set by the app/uninstalled webhook (store goes offline); cleared
    // when they reinstall. shop/redact deletes the store 48 hours after.
    uninstalled_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // Which categories shoppers see (utils/storeSettings.js). Hidden
    // categories drop out of the shopper site and never send alerts.
    enabled_categories: {
      type: DataTypes.ARRAY(DataTypes.STRING),
      allowNull: false,
      defaultValue: ["sneakers", "clothing", "other"],
    },
    // What the "other" category is called on this store ("Snowboards",
    // "Jewelry"…); empty = "Other" (migrateAddOtherCategory.js)
    other_category_name: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },
    // Size charts per category, set on the Size settings page — for now
    // { other: { label, sizes, option_names } } (utils/otherSizes.js;
    // migrateSizeSettings.js)
    size_settings: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    // When the merchant last connected the SyncStock sales channel. For a
    // while after, products coming back onto the channel aren't "new" —
    // no restock alerts for items that were already in stock
    // (webhook.controller.js; migrateChannelConnectedAt.js)
    channel_connected_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // Branding: a small logo image (served by GET /api/store/logo/:id)
    // and an accent color for buttons on the shopper site and emails.
    // logo_data is left out of normal queries — see defaultScope.
    logo_data: {
      type: DataTypes.BLOB,
      allowNull: true,
    },
    logo_mime: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    logo_updated_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    brand_color: {
      type: DataTypes.STRING(7),
      allowNull: true,
      validate: { is: /^#[0-9a-f]{6}$/i },
    },
    // Shopify billing (billing.service.js): exempt (flagship store), free,
    // pending, active, cancelled, declined, expired or frozen
    billing_status: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    shopify_subscription_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    // Subscriptions they started and haven't approved in Shopify yet, newest
    // first: [{ id, plan, app_addon, extra_cap }]. Their plan only changes
    // once one is approved (billing.service.js).
    pending_subscriptions: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    // The $10 app add-on on Starter (utils/plans.js)
    app_addon: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // Extra texts (services/textUsage.service.js): the most they'll spend a
    // month, what's bought and not sent yet, how many blocks were ever
    // bought, and Shopify's id for the charge line
    extra_text_cap: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    extra_texts_left: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    extra_blocks: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    usage_line_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    // First paid activation — a store only gets the free trial once
    billing_started_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // Which SyncStock Shopify app the store installed: "custom" (the
    // original, The Laboratory) or "public" (utils/shopifyApps.js)
    shopify_app: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "custom",
    },
    // Clicks on the "Restock alerts" blocks on the merchant's Shopify site
    widget_clicks: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    // Subdomains the store used before (changed by the platform admin);
    // old links and printed QR signs forward to the current one
    former_subdomains: {
      type: DataTypes.ARRAY(DataTypes.STRING(63)),
      allowNull: false,
      defaultValue: [],
    },
    // Search engines may show the shopper site (Browse, product pages).
    // Off: no sitemap and every page says noindex (seo.routes.js,
    // client lib/pageMeta.js; migrateSearchIndexing.js)
    search_indexing: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    // The shopper site's Coming soon page (merchant's choice): active
    // products with no stock that aren't on the website yet, or have no
    // photo. Needs automatic publishing on (autoPublish.service.js), which
    // then publishes them to SyncStock. migrateComingSoon.js
    coming_soon: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // Monday "most wanted sizes" email to the store's admins
    weekly_report: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    // The weekly reminder to shoppers: things they missed and shoes they
    // might like (services/reminderEmail.service.js). Off until the
    // merchant turns it on.
    reminder_emails: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // "Still in your cart" and "still interested?" emails to shoppers
    // (services/followup.service.js): when the merchant turned them on, or
    // null for off. Nothing from before then is used.
    followup_since: { type: DataTypes.DATE, allowNull: true },
    // "Sell your items" (beta): shoppers send pairs for the store to buy
    // (sell.controller.js). Off until the merchant turns it on.
    sell_enabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // Suggested offers keep this share of the typical payout, by condition
    // (priceGuide.service.js): offer = payout × (1 − margin)
    buy_margin_new: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 30,
    },
    buy_margin_used: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 40,
    },
    // Extra % for taking store credit instead of cash; 0 = cash only
    credit_bonus: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 10,
    },
    // Daily email of Instagram stories for new arrivals (stories.service.js)
    instagram_stories: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // New arrivals first seen up to this moment have been emailed
    stories_checked_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // "daily": 9am Central. "batch": 15 minutes after new items stop
    // arriving, once there are 2 or more
    story_frequency: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "daily",
      validate: { isIn: [["daily", "batch"]] },
    },
    // Story colors: background, the label boxes, and the label text
    story_background: {
      type: DataTypes.STRING(7),
      allowNull: false,
      defaultValue: "#ffffff",
      validate: { is: /^#[0-9a-f]{6}$/i },
    },
    story_box_color: {
      type: DataTypes.STRING(7),
      allowNull: false,
      defaultValue: "#0b0b0b",
      validate: { is: /^#[0-9a-f]{6}$/i },
    },
    story_text_color: {
      type: DataTypes.STRING(7),
      allowNull: false,
      defaultValue: "#ffffff",
      validate: { is: /^#[0-9a-f]{6}$/i },
    },
    // Label font, a key of STORY_FONTS (utils/storyDetails.js)
    story_font: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "strong",
    },
    // How stories are arranged, a key of STORY_LAYOUTS (utils/storyDetails.js)
    story_layout: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "classic",
    },
    // Show the item's name above the size and price
    story_show_name: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // "Good deal" 🔥 badges on shopper product cards: the price against
    // StockX (new) or the store's used sales (dealBadge.service.js).
    // Off until the merchant turns it on. migrateDealBadges.js
    deal_badges: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // Listed in the SyncStock phone app's store list (merchant opt-in)
    app_listed: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    status: {
    type: DataTypes.ENUM("pending", "active", "suspended"),
    defaultValue: "pending",
    },
    subdomain: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    },
},
{
    tableName: "stores",
    timestamps: true,
    underscored: true,
    // Stores are looked up on almost every request; don't drag the logo
    // image along. Read it with Store.unscoped() where it's needed.
    defaultScope: { attributes: { exclude: ["logo_data"] } },
},
);

module.exports = Store;

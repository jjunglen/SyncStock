const { SavedCart, Store } = require("../models/index.js");
const {
  SELECTABLE_CATEGORIES,
  COMING_SOON_CATEGORIES,
  enabledCategories,
  otherCategoryName,
  OTHER_NAME_MAX,
  logoUrl,
} = require("../utils/storeSettings.js");
const { themeLinks, checkThemeSetup } = require("../services/themeSetup.service.js");
const { canSendReminders } = require("../services/reminderEmail.service.js");
const { STORY_FONTS, STORY_LAYOUTS } = require("../utils/storyDetails.js");
const channel = require("../services/channel.service.js");
const autoPublish = require("../services/autoPublish.service.js");
const { syncCatalog } = require("../services/catalogSync.service.js");

// Coming soon on or off: read the catalog (each product's website status)
// and publish or unpublish the coming-soon items, in the background
const refreshComingSoon = (store) => {
  (async () => {
    if (store.coming_soon) await syncCatalog(store);
    const r = await autoPublish.reconcileStore(store);
    console.log(`Coming soon ${store.coming_soon ? "on" : "off"} for ${store.shopify_domain}: ${r.published} published, ${r.unpublished} unpublished`);
  })().catch((err) => console.error(`Coming soon refresh failed for ${store.shopify_domain}:`, err.message));
};
const {
  latestItem,
  storyImage,
  sendStoriesEmail,
  DAY_MS,
} = require("../services/stories.service.js");

const MAX_LOGO_BYTES = 300 * 1024;

// GET /api/store/theme-setup (store admin): whether SyncStock's floating
// button and section are on the store's live theme, with the one-click
// links (themeSetup.service.js). Reads Shopify again when the last look
// is older than a few seconds — the merchant comes back from the theme
// editor and should see it on — else answers from the last look. If
// Shopify can't be reached, the last look is sent as is.
const THEME_RECHECK_MS = 10 * 1000;
const getThemeSetup = async (req, res) => {
  const store = req.store;
  let status = store.theme_status || null;
  const age = status?.checked_at ? Date.now() - new Date(status.checked_at).getTime() : Infinity;
  if (store.shopify_access_token && !store.uninstalled_at && age > THEME_RECHECK_MS) {
    try {
      status = await checkThemeSetup(store);
    } catch (error) {
      console.error(`Theme check failed for ${store.shopify_domain}:`, error.message);
    }
  }
  return res.status(200).json({ success: true, data: { status, links: themeLinks(store) } });
};

// What the settings page shows
const settingsFor = (store) => ({
  enabled_categories: enabledCategories(store),
  selectable_categories: SELECTABLE_CATEGORIES,
  coming_soon_categories: COMING_SOON_CATEGORIES,
  // The merchant's name for "other" (null = "Other")
  other_category_name: otherCategoryName(store),
  other_name_max: OTHER_NAME_MAX,
  logo_url: logoUrl(store),
  weekly_report: store.weekly_report,
  // The weekly reminder to shoppers; not on the Free plan
  reminder_emails: store.reminder_emails,
  followup_emails: !!store.followup_since,
  reminders_available: canSendReminders(store),
  search_indexing: store.search_indexing,
  // The shopper site's Coming soon page (sales-channel stores)
  coming_soon: store.coming_soon,
  coming_soon_available: channel.isChannelStore(store),
  // Phone app store list — read-only until the app launches (the
  // settings switch shows "Coming soon")
  deal_badges: store.deal_badges,
  instagram_stories: store.instagram_stories,
  story_frequency: store.story_frequency,
  story_background: store.story_background,
  story_box_color: store.story_box_color,
  story_text_color: store.story_text_color,
  story_font: store.story_font,
  story_show_name: store.story_show_name,
  story_layout: store.story_layout,
  story_layouts: Object.entries(STORY_LAYOUTS).map(([key, l]) => ({ key, label: l.label })),
  story_fonts: Object.entries(STORY_FONTS).map(([key, f]) => ({
    key,
    label: f.label,
    family: f.family,
    weight: f.weight,
    upper: !!f.upper,
  })),
  theme_links: themeLinks(store),
  // "Sell your items" (beta)
  sell_enabled: store.sell_enabled,
  buy_margin_new: store.buy_margin_new,
  buy_margin_used: store.buy_margin_used,
  credit_bonus: store.credit_bonus,
});

// GET /api/store/settings (store admin)
const getSettings = (req, res) =>
  res.status(200).json({ success: true, data: settingsFor(req.store) });

// PUT /api/store/settings (store admin)
// { enabled_categories?, other_category_name? (text, "" = "Other"),
//   weekly_report?, reminder_emails?, followup_emails?, search_indexing?,
//   instagram_stories?, story_frequency? ("daily" | "batch"),
//   story_background?, story_box_color?, story_text_color? (hex),
//   story_font? (a STORY_FONTS key), story_show_name?,
//   story_layout? (a STORY_LAYOUTS key) }
const updateSettings = async (req, res) => {
  try {
    const { enabled_categories, weekly_report, instagram_stories, story_frequency } = req.body;
    const changes = {};

    if (enabled_categories !== undefined) {
      const chosen = Array.isArray(enabled_categories)
        ? [...new Set(enabled_categories)].filter((c) => SELECTABLE_CATEGORIES.includes(c))
        : [];
      if (chosen.length === 0) {
        return res
          .status(400)
          .json({ success: false, message: "Keep at least one category on" });
      }
      changes.enabled_categories = chosen;
    }

    if (req.body.other_category_name !== undefined) {
      const name = String(req.body.other_category_name ?? "").replace(/\s+/g, " ").trim();
      if (name.length > OTHER_NAME_MAX) {
        return res
          .status(400)
          .json({ success: false, message: `Keep the name to ${OTHER_NAME_MAX} characters` });
      }
      changes.other_category_name = name || null;
    }

    if (weekly_report !== undefined) changes.weekly_report = !!weekly_report;
    if (req.body.reminder_emails !== undefined) {
      if (req.body.reminder_emails && !canSendReminders(req.store)) {
        return res.status(400).json({ success: false, message: "Weekly reminders come with a paid plan" });
      }
      changes.reminder_emails = !!req.body.reminder_emails;
    }
    // Cart and interest emails: from now on, never about anything earlier
    if (req.body.followup_emails !== undefined) {
      if (req.body.followup_emails && !canSendReminders(req.store)) {
        return res.status(400).json({ success: false, message: "Cart and interest emails come with a paid plan" });
      }
      changes.followup_since = req.body.followup_emails ? req.store.followup_since || new Date() : null;
      if (!req.body.followup_emails) await SavedCart.destroy({ where: { store_id: req.store.id } });
    }

    // Shopper site in Google and other search engines
    if (req.body.search_indexing !== undefined) changes.search_indexing = !!req.body.search_indexing;

    // Listed on syncstock.io/stores (and later the phone app)

    // "Good deal" badges on product cards (dealBadge.service.js)
    if (req.body.deal_badges !== undefined) changes.deal_badges = !!req.body.deal_badges;

    // Turning stories on: the first email covers the last day's arrivals
    if (instagram_stories !== undefined) {
      changes.instagram_stories = !!instagram_stories;
      if (instagram_stories && !req.store.instagram_stories) {
        changes.stories_checked_at = new Date(Date.now() - DAY_MS);
      }
    }

    if (story_frequency !== undefined) {
      if (!["daily", "batch"].includes(story_frequency)) {
        return res.status(400).json({ success: false, message: "Pick when to send stories" });
      }
      changes.story_frequency = story_frequency;
    }

    if (req.body.story_show_name !== undefined) changes.story_show_name = !!req.body.story_show_name;

    if (req.body.story_layout !== undefined) {
      if (!Object.hasOwn(STORY_LAYOUTS, req.body.story_layout)) {
        return res.status(400).json({ success: false, message: "Pick a layout from the list" });
      }
      changes.story_layout = req.body.story_layout;
    }

    if (req.body.story_font !== undefined) {
      if (!STORY_FONTS[req.body.story_font]) {
        return res.status(400).json({ success: false, message: "Pick a font from the list" });
      }
      changes.story_font = req.body.story_font;
    }

    if (req.body.sell_enabled !== undefined) changes.sell_enabled = !!req.body.sell_enabled;
    // Margins 0–90%, credit bonus 0–50% (0 = cash only)
    for (const [field, max, message] of [
      ["buy_margin_new", 90, "Brand new margin must be 0–90%"],
      ["buy_margin_used", 90, "Pre-owned margin must be 0–90%"],
      ["credit_bonus", 50, "Store credit bonus must be 0–50%"],
    ]) {
      if (req.body[field] === undefined) continue;
      const n = Number(req.body[field]);
      if (!Number.isInteger(n) || n < 0 || n > max) {
        return res.status(400).json({ success: false, message });
      }
      changes[field] = n;
    }

    for (const field of ["story_background", "story_box_color", "story_text_color"]) {
      if (req.body[field] === undefined) continue;
      if (!/^#[0-9a-f]{6}$/i.test(req.body[field])) {
        return res.status(400).json({ success: false, message: "Pick a valid color" });
      }
      changes[field] = req.body[field].toLowerCase();
    }

    // Coming soon: SyncStock shows only what's published to it, so the
    // page needs automatic publishing on to publish the items for it
    let comingSoonChanged = false;
    if (req.body.coming_soon !== undefined && !!req.body.coming_soon !== !!req.store.coming_soon) {
      if (req.body.coming_soon) {
        if (!channel.isChannelStore(req.store)) {
          return res.status(400).json({ success: false, message: "Coming soon needs the SyncStock sales channel" });
        }
        const [mode, { scopes }] = await Promise.all([autoPublish.getMode(req.store), channel.appInstallation(req.store)]);
        if (mode === "off" || !autoPublish.hasPublishingScopes(scopes)) {
          return res.status(400).json({
            success: false,
            message: "Turn on Automatic publishing first: in Shopify, open Sales channels → SyncStock",
          });
        }
      }
      changes.coming_soon = !!req.body.coming_soon;
      comingSoonChanged = true;
    }

    await req.store.update(changes);
    if (comingSoonChanged) refreshComingSoon(req.store);
    return res.status(200).json({ success: true, data: settingsFor(req.store) });
  } catch (error) {
    console.error("Update store settings error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to save settings" });
  }
};

// Recognizes PNG, JPEG and WebP by their first bytes — the browser's
// Content-Type isn't trusted, and SVG (which can carry scripts) is refused
const imageType = (buf) => {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
};

// PUT /api/store/logo (store admin) — the raw image file as the body
const uploadLogo = async (req, res) => {
  try {
    const data = req.body;
    if (!Buffer.isBuffer(data) || data.length === 0) {
      return res.status(400).json({ success: false, message: "Choose an image to upload" });
    }
    if (data.length > MAX_LOGO_BYTES) {
      return res.status(400).json({ success: false, message: "Logo must be under 300 KB" });
    }
    const mime = imageType(data);
    if (!mime) {
      return res.status(400).json({ success: false, message: "Logo must be a PNG, JPG or WebP" });
    }

    await req.store.update({ logo_data: data, logo_mime: mime, logo_updated_at: new Date() });
    return res.status(200).json({ success: true, data: settingsFor(req.store) });
  } catch (error) {
    console.error("Upload logo error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to upload logo" });
  }
};

// DELETE /api/store/logo (store admin)
const deleteLogo = async (req, res) => {
  try {
    await req.store.update({ logo_data: null, logo_mime: null, logo_updated_at: null });
    return res.status(200).json({ success: true, data: settingsFor(req.store) });
  } catch (error) {
    console.error("Delete logo error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to remove logo" });
  }
};

// GET /api/store/logo/:id — public, for the shopper site and emails
// Logos are sent with their empty border trimmed, so a logo uploaded with
// lots of transparent or white space around it still fills the space
// it's shown in (shopper site header, emails). Trimmed once per version.
const trimmedLogos = new Map();
const MAX_TRIMMED = 50;
const trimmedLogo = async (store) => {
  const key = `${store.id}:${new Date(store.logo_updated_at || 0).getTime()}`;
  if (trimmedLogos.has(key)) return trimmedLogos.get(key);
  let logo = { data: store.logo_data, mime: store.logo_mime };
  try {
    const sharp = require("sharp"); // loaded on first use, not at startup
    const trimmed = await sharp(store.logo_data).trim().png().toBuffer();
    logo = { data: trimmed, mime: "image/png" };
  } catch {
    // Nothing to trim, or the image tools aren't available — send it as is
  }
  if (trimmedLogos.size >= MAX_TRIMMED) trimmedLogos.delete(trimmedLogos.keys().next().value);
  trimmedLogos.set(key, logo);
  return logo;
};

const serveLogo = async (req, res) => {
  try {
    const store = await Store.unscoped().findByPk(req.params.id, {
      attributes: ["id", "logo_data", "logo_mime", "logo_updated_at"],
    });
    if (!store?.logo_data) return res.status(404).end();
    const logo = await trimmedLogo(store);
    res.set({
      "Content-Type": logo.mime,
      // The URL changes (?v=) when the logo does, so it can be cached long
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      // Emails and storefronts load it from other sites
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    return res.send(logo.data);
  } catch (error) {
    // A malformed id is just "not found"
    return res.status(404).end();
  }
};

// GET /api/store/stories/preview (store admin) — the newest in-stock
// product as an Instagram story, for the settings page. ?layout= shows
// it in a layout the store hasn't picked
const previewStory = async (req, res) => {
  try {
    const item = await latestItem(req.store);
    if (!item) return res.status(404).json({ success: false, message: "No in-stock products with photos yet" });
    const layout = Object.hasOwn(STORY_LAYOUTS, req.query.layout) ? req.query.layout : undefined;
    const jpg = await storyImage(req.store, item, layout);
    res.set("Content-Type", "image/jpeg");
    res.set("Cache-Control", "private, no-store");
    return res.send(jpg);
  } catch (error) {
    console.error("Story preview error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't make a preview" });
  }
};

// POST /api/store/stories/test (store admin) — the last day's new
// arrivals (up to 10), emailed only to the person who asked. Doesn't
// change what the next daily email includes.
const sendTestStories = async (req, res) => {
  try {
    const to = new Date();
    const count = await sendStoriesEmail(req.store, {
      from: new Date(to.getTime() - DAY_MS),
      to,
      recipients: [{ email: req.account.email, full_name: req.account.full_name }],
      limit: 10,
    });
    if (!count) {
      return res.status(200).json({ success: true, data: { sent: 0 }, message: "No new arrivals in the last 24 hours" });
    }
    return res.status(200).json({ success: true, data: { sent: count }, message: `Sent ${count} to ${req.account.email}` });
  } catch (error) {
    console.error("Test stories error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't send the test email" });
  }
};

module.exports = { getSettings, getThemeSetup, updateSettings, uploadLogo, deleteLogo, serveLogo, previewStory, sendTestStories };

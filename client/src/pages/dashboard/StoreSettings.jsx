import { useEffect, useRef, useState } from "react";
import { LuSettings, LuEye, LuPalette, LuMail, LuUpload, LuHandCoins, LuCircleCheck, LuLayoutTemplate, LuExternalLink, LuInstagram, LuQrCode, LuPrinter, LuSearch, LuClock, LuFlame, LuShoppingBag } from "react-icons/lu";
import { Link } from "react-router-dom";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import Switch from "../../components/ui/Switch.jsx";
import api from "../../lib/api.js";
import BetaBadge from "../../components/ui/BetaBadge.jsx";
import { getMyStore } from "../../lib/myStore.js";
import { categoryLabel, BETA_CATEGORIES } from "../../lib/categories.js";
import InStoreSign from "../../components/store/InStoreSign.jsx";
import BuyingSettings from "../../components/dashboard/BuyingSettings.jsx";
import ComingSoonDrops from "../../components/dashboard/ComingSoonDrops.jsx";
import { useThemeSetup, allowThemeAccess, openThemeEditor } from "../../lib/themeSetup.js";

// "On" / "Off" next to each theme step, once SyncStock can read the theme
function ThemeState({ on, children }) {
  return (
    <span
      className={`ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium align-middle ${
        on ? "bg-live/10 text-live" : "bg-text/5 text-text-muted"
      }`}
    >
      {on && <LuCircleCheck size={11} aria-hidden="true" />}
      {children}
    </span>
  );
}

const MAX_LOGO_BYTES = 300 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

function Section({ icon: Icon, title, description, children }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-6 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <Icon size={16} className="text-text-muted" />
        <h3 className="font-semibold">{title}</h3>
      </div>
      <p className="text-xs text-text-muted mb-5">{description}</p>
      {children}
    </section>
  );
}

// /settings — what shoppers see, branding, and the weekly email.
// Switches save straight away.
export default function StoreSettings() {
  // What's on the live Shopify theme now (lib/themeSetup.js)
  const theme = useThemeSetup();
  const themeStatus = theme?.status;
  const [store, setStore] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const fileInput = useRef(null);

  useEffect(() => {
    Promise.all([api.get("/store/settings"), getMyStore().catch(() => null)])
      .then(([settingsRes, storeRes]) => {
        const data = settingsRes.data.data;
        setSettings(data);
        setStore(storeRes || null);
      })
      .catch(() => setError("Failed to load store settings"))
      .finally(() => setLoading(false));
  }, []);

  const flashSaved = (what) => {
    setSaved(what);
    setTimeout(() => setSaved(""), 2000);
  };

  const run = async (key, request, message) => {
    setBusy(key);
    setError("");
    try {
      const res = await request();
      setSettings(res.data.data);
      flashSaved(message);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't save. Try again.");
    } finally {
      setBusy("");
    }
  };

  const toggleCategory = (key, on) => {
    const next = on
      ? [...settings.enabled_categories, key]
      : settings.enabled_categories.filter((c) => c !== key);
    run(`cat-${key}`, () => api.put("/store/settings", { enabled_categories: next }), "Categories saved");
  };

  const handleLogo = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      setError("Logo must be a PNG, JPG or WebP");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError("Logo must be under 300 KB");
      return;
    }
    run(
      "logo",
      () => api.put("/store/logo", file, { headers: { "Content-Type": file.type } }),
      "Logo updated",
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
        <MerchantSidebar />
        <div className="flex-1 p-4 sm:p-6"><Spinner size={20} /></div>
      </div>
    );
  }

  const categories = settings
    ? [...settings.selectable_categories, ...settings.coming_soon_categories]
    : [];

  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
      <MerchantSidebar />

      <div className="flex-1 p-4 sm:p-6 overflow-auto max-w-xl">
        <div className="flex items-center gap-3 mb-8">
          <div className="p-2 bg-primary/10 rounded-lg">
            <LuSettings size={18} className="text-text" />
          </div>
          <h1 className="font-display text-2xl font-semibold">Store settings</h1>
          {saved && (
            <span className="ml-auto text-xs text-live flex items-center gap-1">
              <LuCircleCheck size={13} /> {saved}
            </span>
          )}
        </div>

        {error && <p className="text-danger text-sm mb-4">{error}</p>}

        {settings && (
          <>
            {/* Shopify's App Store rules: show merchants how to add the
                theme app extension, with deep links into the theme editor
                (links built in storeSettings.controller.js) */}
            <Section
              icon={LuLayoutTemplate}
              title="Add SyncStock to your Shopify store"
              description="Send shoppers from your Shopify site to their restock alerts. Nothing to code — both are added in Shopify's theme editor."
            >
              {themeStatus && !themeStatus.access && (
                <div className="mb-5 rounded-lg border border-border p-4">
                  <p className="text-xs text-text-muted">
                    Let SyncStock read your theme (read-only) to show what's on your store here, and to tell you if
                    the button goes missing, like after you switch themes.
                  </p>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={allowThemeAccess}>
                    Allow in Shopify
                  </Button>
                </div>
              )}
              {themeStatus?.access && themeStatus.theme_name && (
                <p className="mb-5 text-xs text-text-muted">
                  Your live theme: <span className="font-medium text-text">{themeStatus.theme_name}</span>
                </p>
              )}
              <ol className="space-y-5">
                {[
                  {
                    key: "section",
                    title: "1. Add the \"Restock alerts\" section",
                    text: "A banner inviting shoppers to save their sizes. The button below opens your theme editor with the section ready to add — place it where you like, then click Save.",
                    manual: "Or: Online Store → Themes → Customize → Add section → Apps → Restock alerts.",
                    action: "Add section",
                    // Themes that write each page in code have no sections
                    // for Shopify's editor to add to
                    unsupported: themeStatus?.access && themeStatus.sections === false,
                    state: themeStatus?.access && themeStatus.sections && (
                      <ThemeState on={themeStatus.banner_on_home}>
                        {themeStatus.banner_on_home ? "On your home page" : "Not on your home page"}
                      </ThemeState>
                    ),
                  },
                  {
                    key: "button",
                    title: "2. Turn on the floating button",
                    text: "A small \"Restock alerts\" button in the corner of every page. Works on every theme. The button below opens App embeds with it switched on — click Save to publish it.",
                    manual: "Or: Online Store → Themes → Customize → App embeds → Restock alerts button.",
                    action: "Turn on button",
                    state: themeStatus?.access && themeStatus.theme_id && (
                      <ThemeState on={themeStatus.button_on}>{themeStatus.button_on ? "On" : "Off"}</ThemeState>
                    ),
                  },
                ].map((step) => (
                  <li key={step.key}>
                    <p className="text-sm font-medium">
                      {step.title}
                      {step.state}
                    </p>
                    {step.unsupported ? (
                      <p className="text-xs text-text-muted mt-1">
                        Your theme writes its pages in code, so Shopify's editor can't add app sections to it. Use the
                        floating button below, or ask your theme developer to add an Apps section to the home page.
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-text-muted mt-1">{step.text}</p>
                        <p className="text-xs text-text-muted mt-1">{step.manual}</p>
                      </>
                    )}
                    {!step.unsupported && (theme?.links || settings.theme_links)?.[step.key] && (
                      <Button
                        variant={step.key === "section" ? "primary" : "secondary"}
                        size="sm"
                        className="mt-3"
                        onClick={() => openThemeEditor((theme?.links || settings.theme_links)[step.key])}
                      >
                        <span className="flex items-center gap-1.5">
                          {step.action} <LuExternalLink size={13} />
                        </span>
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
            </Section>

            <Section
              icon={LuQrCode}
              title="In-store sign"
              description="A 4 × 6 counter card with your logo and a QR code. Shoppers scan it, make a free account, and browse everything in their size. Sign-ups from it show as in-store on your dashboard."
            >
              <div className="flex flex-col sm:flex-row gap-6 sm:items-end">
                {store?.subdomain ? (
                  <div
                    className="shrink-0 overflow-hidden rounded-lg border border-border"
                    style={{ width: 230, height: 346 }}
                  >
                    <div style={{ transform: "scale(0.6)", transformOrigin: "top left" }}>
                      <InStoreSign
                        name={store.name}
                        subdomain={store.subdomain}
                        logoUrl={settings.logo_url}
                      />
                    </div>
                  </div>
                ) : null}
                <div className="space-y-3">
                  <p className="text-xs text-text-muted">
                    Uses your logo from Branding below. Put it by the register, on
                    the shoe wall, or in the window.
                  </p>
                  <Button to="/settings/sign" target="_blank" rel="noopener" variant="primary" size="sm">
                      <span className="flex items-center gap-1.5">
                        <LuPrinter size={14} /> Print or save as PDF
                      </span>
                    </Button>
                </div>
              </div>
            </Section>

            <Section
              icon={LuEye}
              title="What shoppers see"
              description="Hidden categories disappear from your store site and don't send alerts. Keep at least one on."
            >
              <div className="divide-y divide-border">
                {categories.map((key) => {
                  const comingSoon = settings.coming_soon_categories.includes(key);
                  const on = settings.enabled_categories.includes(key);
                  const lastOne = on && settings.enabled_categories.length === 1;
                  const label = categoryLabel(key, settings.other_category_name);
                  return (
                    <div key={key} className="py-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm ${comingSoon ? "text-text-muted" : ""}`}>
                          {label}
                        </span>
                        {key === "other" && (
                          <span className="text-xs text-text-muted">everything else</span>
                        )}
                        {BETA_CATEGORIES.includes(key) && <BetaBadge size="xs" />}
                        {comingSoon && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-text/5 text-text-muted">
                            Coming soon
                          </span>
                        )}
                      </div>
                      <Switch
                        label={label}
                        checked={on && !comingSoon}
                        disabled={comingSoon || lastOne || busy === `cat-${key}`}
                        onChange={(value) => toggleCategory(key, value)}
                      />
                    </div>
                    {key === "other" && (
                      <Link to="/size-settings" className="mt-1 inline-block text-xs text-text-muted underline hover:text-text">
                        Rename it and set its sizes in Size settings
                      </Link>
                    )}
                    </div>
                  );
                })}
              </div>
            </Section>

            <Section
              icon={LuPalette}
              title="Branding"
              description="Your logo on your store site, in alert emails and on your printed sign."
            >
              <p className="text-xs text-text-muted mb-2">Logo</p>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex h-14 min-w-28 items-center justify-center rounded-lg border border-border bg-white px-3">
                  {settings.logo_url ? (
                    <img src={settings.logo_url} alt="Store logo" className="h-9 w-auto max-w-40 object-contain" />
                  ) : (
                    <span className="text-xs text-neutral-400">No logo</span>
                  )}
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  onChange={handleLogo}
                  className="hidden"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy === "logo"}
                  onClick={() => fileInput.current?.click()}
                >
                  {busy === "logo" ? <Spinner size={14} /> : (
                    <span className="flex items-center gap-1.5"><LuUpload size={14} /> {settings.logo_url ? "Replace" : "Upload"}</span>
                  )}
                </Button>
                {settings.logo_url && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy === "logo-remove"}
                    onClick={() => run("logo-remove", () => api.delete("/store/logo"), "Logo removed")}
                  >
                    Remove
                  </Button>
                )}
                <p className="w-full text-xs text-text-muted">PNG, JPG or WebP, under 300 KB. A wide logo on a transparent background works best.</p>
              </div>

            </Section>

            <Section
              icon={LuHandCoins}
              title="Buying from shoppers (Beta)"
              description="Let shoppers send you pairs to buy. Each request comes with a suggested offer from your own sales history, using these margins."
            >
              <BuyingSettings settings={settings} busy={busy} run={run} />
            </Section>

            <Section
              icon={LuMail}
              title="Weekly most-wanted email"
              description="Every Monday morning: the sizes the most shoppers are waiting on that you don't have in stock."
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm">Send it to me</span>
                <Switch
                  label="Weekly most-wanted email"
                  checked={settings.weekly_report}
                  disabled={busy === "weekly"}
                  onChange={(value) =>
                    run("weekly", () => api.put("/store/settings", { weekly_report: value }), value ? "Weekly email on" : "Weekly email off")
                  }
                />
              </div>
            </Section>

            <Section
              icon={LuMail}
              title="Weekly reminder to shoppers"
              description="Every Thursday, shoppers get one email with things they missed that are still in stock, and new arrivals like what they track. Never more than one a week, and they can turn it off without losing their alerts."
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm">
                  Send it to my shoppers
                  {settings.reminders_available === false && (
                    <span className="block text-xs text-text-muted">
                      Comes with a paid plan. <Link to="/account" className="underline hover:text-text">See plans</Link>
                    </span>
                  )}
                </span>
                <Switch
                  label="Weekly reminder to shoppers"
                  checked={!!settings.reminder_emails && settings.reminders_available !== false}
                  disabled={busy === "reminders" || settings.reminders_available === false}
                  onChange={(value) =>
                    run("reminders", () => api.put("/store/settings", { reminder_emails: value }), value ? "Weekly reminder on" : "Weekly reminder off")
                  }
                />
              </div>
            </Section>

            <Section
              icon={LuShoppingBag}
              title="Cart and interest emails"
              description="Signed-in shoppers get an email when something sits in their cart for 3 hours, or the day after they come back to the same item. Only while it's in stock, and one a week at most. They can turn it off without losing their alerts."
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm">
                  Send them to my shoppers
                  {settings.reminders_available === false && (
                    <span className="block text-xs text-text-muted">
                      Comes with a paid plan. <Link to="/account" className="underline hover:text-text">See plans</Link>
                    </span>
                  )}
                </span>
                <Switch
                  label="Cart and interest emails"
                  checked={!!settings.followup_emails && settings.reminders_available !== false}
                  disabled={busy === "followups" || settings.reminders_available === false}
                  onChange={(value) =>
                    run("followups", () => api.put("/store/settings", { followup_emails: value }), value ? "Cart and interest emails on" : "Cart and interest emails off")
                  }
                />
              </div>
            </Section>

            <Section
              icon={LuInstagram}
              title="Instagram stories"
              description="Post items from your inventory, and choose how your stories look and when new ones are emailed."
            >
              <Button to="/stories" variant="secondary" size="sm">Open Stories</Button>
            </Section>

            {/* stores.deal_badges: the 🔥 "Good deal" chip on shopper
                product cards (server services/dealBadge.service.js) */}
            <Section
              icon={LuFlame}
              title="Good deal badges"
              description="Add a 🔥 Good deal badge to products priced within 10% of the market, or under it. Brand new items are compared with StockX, pre-owned items with your own used sales (3 or more). Shoppers can tap the badge to see both prices."
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm">Show Good deal badges</span>
                <Switch
                  label="Show Good deal badges"
                  checked={!!settings.deal_badges}
                  disabled={busy === "deals"}
                  onChange={(value) =>
                    run("deals", () => api.put("/store/settings", { deal_badges: value }), value ? "Good deal badges are on" : "Good deal badges are off")
                  }
                />
              </div>
            </Section>

            {/* stores.search_indexing: the sitemap, robots.txt and each
                page's robots tag follow it (server seo.routes.js) */}
            <Section
              icon={LuSearch}
              title="Search engines"
              description="Let Google and other search engines show your shopper site: your Browse page and a page for every item in stock, so shoppers searching for a pair can find you. Checkout still needs a SyncStock account."
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm">Show my site in search results</span>
                <Switch
                  label="Show my site in search results"
                  checked={settings.search_indexing !== false}
                  disabled={busy === "search"}
                  onChange={(value) =>
                    run(
                      "search",
                      () => api.put("/store/settings", { search_indexing: value }),
                      value ? "Search engines can show your site" : "Hidden from search engines",
                    )
                  }
                />
              </div>
              {settings.search_indexing === false && (
                <p className="text-xs text-text-muted mt-3">
                  Pages already in search results drop out over the next few weeks as search engines revisit them.
                </p>
              )}
            </Section>

            {/* stores.coming_soon: the shopper site's /coming-soon page and
                the dashboard tab. Automatic publishing puts the items on
                the SyncStock channel (server autoPublish.service.js). */}
            {settings.coming_soon_available && (
              <Section
                icon={LuClock}
                title="Coming soon page"
                description="Show shoppers what's on its way: items with no stock that aren't on your website yet, or don't have a photo. Shoppers set an alert, and it goes out once the item is in stock and live on your website. The items are published to SyncStock only, never to your website."
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm">Show a Coming soon page</span>
                  <Switch
                    label="Show a Coming soon page"
                    checked={!!settings.coming_soon}
                    disabled={busy === "coming"}
                    onChange={(value) =>
                      run(
                        "coming",
                        () => api.put("/store/settings", { coming_soon: value }),
                        value ? "Coming soon is on. Items appear within a few minutes" : "Coming soon is off",
                      )
                    }
                  />
                </div>
                <p className="text-xs text-text-muted mt-3">
                  Needs Automatic publishing on: in Shopify, open Sales channels → SyncStock.
                </p>
                {settings.coming_soon && <ComingSoonDrops />}
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

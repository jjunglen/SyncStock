// The setup demo's stand-in for the server's merchant side: one sample
// store, made-up shoppers and numbers.
import { boot, db, image } from "../prototype/demo.js";
import { PLAN, FREE_PLAN, PLANS } from "../../client/src/lib/plan.js";

// Alert emails used this month; only the Free plan has a limit
const emailUse = () => (shop.plan === "free" ? { plan: "free", limit: FREE_PLAN.emailLimit, used: shop.month ? 19 : 0, held: 0, resets_at: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toISOString(), trial_days: PLAN.trialDays } : { plan: shop.plan, limit: null });

export const shop = db.shop;
const sample = boot.stores["corner-kicks"];
const DAY = 864e5;
const ok = (data, more) => ({ status: 200, body: { success: true, data, ...more } });
const no = (status, message) => ({ status, body: { success: false, message } });
const when = (minutes) => new Date(boot.started - minutes * 6e4).toISOString();
const isoDay = (back) => new Date(boot.started - back * DAY).toISOString().slice(0, 10);

// One row per product: its first pair, with every size it has
const products = [...new Map(sample.items.map((i) => [i[1], i])).values()].map((i) => ({ id: i[1], name: i[2], size: i[5].split("/")[0], price: i[6], image: image(i[9][0]) }));

// The same made-up numbers every time: busier weekends, a slow climb
const wave = (i, salt) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const day = (back, share = 1) => {
  if (!shop.month) return { day: isoDay(back), visitors: 0, views: 0, alerts: 0, clicks: 0, revenue: 0 };
  const weekend = [0, 5, 6].includes(new Date(boot.started - back * DAY).getDay()) ? 1.35 : 1;
  const grow = back > 29 ? 0 : 0.6 + ((29 - back) / 29) * 0.4;
  const visitors = Math.round((34 + wave(back, 1) * 22) * weekend * grow * share);
  const alerts = Math.round((9 + wave(back, 3) * 14) * grow * share);
  const clicks = Math.round(alerts * (0.3 + wave(back, 4) * 0.2) + visitors * 0.06);
  const sales = grow && wave(back, 5) < 0.42 * share + 0.02 ? 1 : 0;
  return { day: isoDay(back), visitors, views: Math.round(visitors * (2.4 + wave(back, 2))), alerts, clicks, revenue: sales * (150 + Math.round(wave(back, 7) * 120)) };
};
const overview = (range, product) => {
  const share = product ? 0.18 : 1;
  const days = Array.from({ length: range * 2 }, (_, i) => day(range * 2 - 1 - i, share));
  const sum = (key) => days.slice(range).reduce((n, d) => n + d[key], 0);
  const clicks = sum("clicks");
  const bought = days.slice(range).filter((d) => d.revenue).length;
  const sources = shop.month ? [["email", 0.58], ["buy_now", 0.27], ["cart", 0.15]].map(([channel, part]) => ({ channel, clicks: Math.round(clicks * part) })) : [];
  // Each sale goes to one source, so the panel adds up to Revenue
  const sold = days.slice(range).filter((d) => d.revenue);
  const salesBySource = sources.map((s, n) => {
    const mine = sold.filter((_, i) => [0, 1, 0, 2][i % 4] === n);
    return { ...s, sales: mine.length, assisted: 0, revenue: mine.reduce((t, d) => t + d.revenue, 0) };
  }).sort((a, b) => b.revenue - a.revenue);
  return {
    range,
    product,
    days,
    funnel: shop.month ? { tracking: Math.round(94 * share), alerted: Math.round((range < 30 ? 38 : 71) * share), clicked: Math.max(bought, Math.round((range < 30 ? 17 : 39) * share)), bought } : { tracking: 0, alerted: 0, clicked: 0, bought: 0 },
    sources,
    sales_by_source: salesBySource,
    heatmap: Array.from({ length: 91 }, (_, i) => ({ day: isoDay(90 - i), visitors: day(90 - i).visitors })),
    products: shop.month ? products.slice(4, 10).map((p, i) => ({ shopify_product_id: p.id, name: p.name, image_url: p.image, views: Math.round((412 - i * 57) * (range < 30 ? 0.3 : 1)), clicks: 38 - i * 5, waiting: 14 - i * 2, sold: Math.max(0, 4 - i) })) : [],
    activity: activity().slice(0, 7),
  };
};
const activity = () => {
  if (!shop.month) return [];
  const p = (n) => products[n % products.length];
  return [
    { kind: "sale", label: p(4).name, amount: p(4).price, channel: "cart_tag", at: when(14) },
    { kind: "click", label: p(6).name, channel: "email", at: when(31) },
    { kind: "shopper", channel: "shopify_floating", at: when(48) },
    { kind: "click", label: p(14).name, channel: "buy_now", at: when(95) },
    { kind: "sale", label: p(9).name, amount: p(9).price, channel: "pixel", at: when(170) },
    { kind: "shopper", channel: "instore", at: when(240) },
    { kind: "click", label: p(12).name, channel: "cart", at: when(410) },
    { kind: "shopper", channel: null, at: when(600) },
  ];
};
const NAMES = ["Alex Sample", "Jordan Example", "Casey Demo", "Riley Sample", "Morgan Example", "Taylor Demo", "Jamie Sample", "Quinn Example"];
const people = () => (shop.month ? NAMES.map((full_name, i) => ({ id: `c${i}`, full_name, email: `${full_name.toLowerCase().replace(" ", ".")}@example.com`, joined_at: when(60 + i * 5000), signup_source: ["shopify_floating", null, "instore"][i % 3] })) : []);
const purchases = () => {
  if (!shop.month) return ok([], { months: [], meta: { page: 1, totalPages: 1, total: 0 } });
  const rows = [4, 9, 1, 12, 7].map((n, i) => {
    const at = when(14 + i * 3300);
    return { id: `s${i}`, product_name: products[n].name, size: products[n].size, customer_email: people()[i].email, price_paid: products[n].price, refunded_amount: 0, match_type: "exact", click_channel: ["email", "story", "buy_now", "email", "cart"][i], purchased_at: at, month: at.slice(0, 7) };
  });
  const months = [...new Set(rows.map((r) => r.month))].map((month) => {
    const of = rows.filter((r) => r.month === month);
    return { month, sales: of.length, revenue: of.reduce((n, r) => n + r.price_paid, 0), assisted: 0 };
  });
  return ok(rows, { months, meta: { page: 1, totalPages: 1, total: rows.length } });
};

const EDITOR = "https://sample.example/admin/themes/current/editor";
const links = { section: `${EDITOR}?open=section`, button: `${EDITOR}?open=button` };
const FONTS = [["strong", "Strong", "Oswald", 500], ["modern", "Modern", "Montserrat", 700], ["classic", "Classic", "Inter", 700]].map(([key, label, family, weight]) => ({ key, label, family, weight, upper: key === "modern" }));
const approval = "https://sample.example/admin/charges/approve";
const others = () => ({ other_category_name: shop.settings.other_category_name, label: "", sizes: [], option_names: [], options: [{ name: "Size", detected: "size", values: ["9M", "10M", "L"], products: products.length }], products: 0, limits: { name: 30, label: 30, sizes: 100, size: 20 }, ...shop.sizes });

export const answer = (method, full, body) => {
  const [path, query] = full.split("?");
  const q = new URLSearchParams(query);
  const at = `${method} ${path}`;
  const done = shop.step === "complete";
  switch (at) {
    case "GET /auth/me": return shop.owner ? ok({ ...shop.owner, is_merchant: true, merchant_onboarding_step: shop.step }) : no(401, "Not logged in");
    case "GET /users/profile": return ok(shop.owner);
    case "PUT /users/profile": return ok(Object.assign(shop.owner, body));
    // ---- Setup
    case "GET /store/onboarding": return ok({ step: shop.step, logged_in: !!shop.owner, store_name: shop.name, subdomain: shop.subdomain });
    // Google's window isn't part of the demo: straight to the next step
    case "POST /auth/google/setup": return ok({ url: "https://sample.example/google" });
    case "POST /auth/signup":
      if (!/^\S+@\S+\.\S+$/.test(body.email)) return no(400, "Enter a valid email address");
      if (body.password.length < 8) return no(400, "Password must be at least 8 characters");
      Object.assign(shop, { owner: { full_name: body.full_name, email: body.email }, step: "subdomain" });
      return ok({ needs_verification: true, email: body.email });
    case "PUT /store/subdomain": Object.assign(shop, { subdomain: body.subdomain, step: "plan" }); return ok({ subdomain: body.subdomain });
    // Live on Free either way; Starter starts once it's approved
    case "PUT /store/plan": Object.assign(shop, { step: "complete", plan: "free", connected: true }); return ok({ plan: "free", status: "active", confirmation_url: body.plan === "starter" ? `${approval}?setup=1` : null });
    case "POST /store/upgrade": return ok({ confirmation_url: approval });
    case "GET /store/theme-setup": return ok({ status: { access: true, theme_id: "1", theme_name: "Sample theme", sections: true, button_on: shop.button, banner_on_home: shop.section }, links });
    // ---- The channel page
    case "GET /store/channel": return ok({
      store_name: shop.name,
      shopper_url: `https://${shop.subdomain}.syncstock.io`,
      account_email: shop.owner?.email || null,
      setup_complete: done,
      setup_step: shop.step,
      status: done ? "active" : "pending",
      needs_permission: false,
      connection: done && shop.connected ? { id: "1", account_name: shop.name } : null,
      publishing: done && shop.connected ? { published_count: shop.publish === "off" || !shop.allowed ? 0 : products.length, total_count: products.length, no_photo: [], products_filter: "", sample_ids: [] } : null,
      auto_publish: done ? { mode: shop.publish, has_permission: shop.allowed } : null,
    });
    case "POST /store/channel/connect": shop.connected = true; return ok({});
    case "POST /store/channel/disconnect": shop.connected = false; return ok({});
    case "PUT /store/channel/auto-publish": shop.publish = body.mode; return ok({ mode: body.mode, needs_permission: body.mode !== "off" && !shop.allowed });
    // ---- The dashboard
    case "GET /store/mine": return ok({ id: "store", name: shop.name, subdomain: shop.subdomain, plan: shop.plan, status: "active", billing_status: shop.plan === "free" ? "free" : "active", created_at: new Date(boot.started - (shop.month ? 31 * DAY : 0)).toISOString() });
    case "GET /store/usage": return ok(emailUse());
    case "GET /store/plans": {
      const now = PLANS.find((p) => p.key === shop.plan) || FREE_PLAN;
      return ok({
        current: { plan: now.key, app_addon: false, extra_cap: 0, name: now.name, price: now.price, billing_status: "active" },
        can_change: true,
        plans: PLANS.map((p) => ({ key: p.key, name: p.name, price: p.price, email_limit: p.emailLimit || null, texts: { starter: 200, pro: 500, scale: 1500 }[p.key] || 0, app: !!p.soon, app_addon_price: p.addOn?.price || null, extra_texts: !!p.soon, for_sale: !p.soon })),
        app_for_sale: false,
        texts_on: false,
        extra_text: { price: 0.03, block: 50, caps: [0] },
        trial_days: PLAN.trialDays,
        usage: { emails: emailUse(), texts: { used: 0, limit: 0, extra_used: 0, extra_left: 0 } },
      });
    }
    case "POST /store/plan-change":
      if (body.plan === "free") { shop.plan = "free"; return ok({ plan: "free", confirmation_url: null }); }
      return ok({ confirmation_url: approval });
    case "GET /analytics/overview": return ok(overview(Number(q.get("range")) || 30, q.get("product")));
    case "GET /analytics/activity": {
      const kind = q.get("kind"), channel = q.get("channel"), find = (q.get("q") || "").toLowerCase();
      const rows = activity().filter((a) => (!kind || a.kind === kind) && (!channel || (a.kind === "click" && (channel === "syncstock" ? a.channel !== "email" : a.channel === channel))) && (!find || a.label?.toLowerCase().includes(find)));
      return ok({ rows, next: null });
    }
    case "GET /analytics/stories": return ok({ stories_on: false, clicks: 0 });
    case "GET /analytics/sourcing-demand": return ok(shop.month ? [...sample.popular, ...sample.out].slice(0, 9).map((p, i) => ({ product_key: p.name, product_name: p.name, size: ["10M", "9.5M", "11M", "10.5M", "8.5M"][i % 5], demand_count: 11 - i, currently_in_stock: false })) : []);
    case "GET /analytics/purchases": return purchases();
    case "GET /analytics/customer-count": {
      const rows = people(), lately = (days) => rows.filter((c) => Date.now() - new Date(c.joined_at) < days * 86400000).length;
      return ok({ count: rows.length, last_7_days: lately(7), last_30_days: lately(30), latest: rows.slice(0, 5) });
    }
    case "GET /store/customers": {
      const find = (q.get("q") || "").toLowerCase();
      const rows = people().filter((c) => `${c.full_name} ${c.email}`.toLowerCase().includes(find));
      return ok(rows, { meta: { page: 1, totalPages: 1, total: rows.length } });
    }
    // ---- Settings
    case "GET /store/settings": return ok({ ...shop.settings, story_fonts: FONTS, theme_links: links });
    case "PUT /store/settings": Object.assign(shop.settings, body); return ok({ ...shop.settings, story_fonts: FONTS, theme_links: links });
    case "PUT /store/logo": shop.settings.logo_url = URL.createObjectURL(body); return ok({ ...shop.settings, story_fonts: FONTS, theme_links: links });
    case "DELETE /store/logo": shop.settings.logo_url = null; return ok({ ...shop.settings, story_fonts: FONTS, theme_links: links });
    case "GET /store/size-settings": return ok(others());
    case "PUT /store/size-settings": shop.sizes = { ...shop.sizes, ...body }; if ("other_category_name" in body) shop.settings.other_category_name = body.other_category_name || null; return ok(others());
    default: return no(501, "That isn't part of this demo, so nothing was sent.");
  }
};

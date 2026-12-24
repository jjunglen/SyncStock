// The prototype's stand-in for the SyncStock server: sample products, one
// made-up shopper, nothing saved and nothing sent anywhere.
export const boot = window.__boot;
export const db = boot.db;

const urls = new Map();
export const image = (n) => {
  if (typeof n !== "number") return n;
  if (!urls.has(n)) {
    const [type, text] = boot.images[n];
    urls.set(n, URL.createObjectURL(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], { type })));
  }
  return urls.get(n);
};

const LOGO = boot.images.length - 1;
export const STORES = {
  laboratory: { subdomain: "laboratory", name: "The Laboratory DTX", logo: LOGO, categories: ["sneakers", "clothing"] },
  "corner-kicks": { subdomain: "corner-kicks", name: "Corner Kicks (sample)", categories: ["sneakers", "clothing"] },
  "sample-home": { subdomain: "sample-home", name: "Sample Home Goods", categories: ["other"], other_name: "Home" },
};
const facts = (s) => ({ id: s.subdomain, name: s.name, subdomain: s.subdomain, status: "active", logo_url: s.logo ? image(s.logo) : null, enabled_categories: s.categories, categories: s.categories, other_category_name: s.other_name || "Other", other_name: s.other_name, sms_available: false, sell_enabled: false, search_indexing: true, coming_soon: false });

// Shoes a store doesn't list, made up from the sold-out samples
const elsewhere = (words) => {
  const say = String(words || "").toLowerCase().split(/\s+/).filter(Boolean);
  return boot.stores.laboratory.out.filter((x) => x.category === "sneakers" && say.every((w) => x.name.toLowerCase().includes(w))).slice(0, 10)
    .map((x, n) => ({ productId: `e${n}`, title: `${x.name} (sample)`, productType: "sneakers", styleId: `SAMPLE-${200 + n}`, image_url: image(x.image), urlKey: null }));
};

// Release dates, made up: sold-out samples just out or still to come
const DAYS = [-3, 1, -9, 16, -19, 30, 0, 44];
const releases = () =>
  boot.stores.laboratory.out.filter((x) => x.category === "sneakers").slice(0, DAYS.length).map((x, n) => {
    const day = new Date(boot.started + DAYS[n] * 86400000);
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((v) => String(v).padStart(2, "0")).join("-");
    return { name: `${x.name} (sample ${n + 1})`, brand: x.brand, sku: `SAMPLE-${100 + n}`, image: n % 3 === 2 ? null : image(x.image), date, retail: 150 + n * 5, stockx_product_id: `s${n}`, stockx_url_key: null };
  }).sort((a, b) => a.date.localeCompare(b.date));

// Arrivals spread over the last week, so Home has something in every part
const minute = Math.floor(boot.started / 60000);
const age = (n) => (n < 8 ? 4 + n * 9 : n < 30 ? 90 + (n - 8) * 40 : n < 80 ? 1500 + (n - 30) * 150 : 11000 + n * 20);
const catalogs = {};
const catalog = (sub) => {
  catalogs[sub] ||= boot.stores[sub].items.map((i, n) => {
    const row = [...i];
    row[8] = minute - age(n);
    row[9] = row[9].map(image);
    return row;
  });
  return [...(db.extra[sub] || []).map((i) => [...i.slice(0, 9), i[9].map(image), ...i.slice(10)]), ...catalogs[sub]];
};
const uuid = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16 >> (+c / 4))).toString(16));

const profile = () => ({ ...db.account, is_merchant: false, full_login: true });
const alertsAt = (sub) => (db.alerts[sub] ||= []);
const inboxAt = (sub) => (db.inbox[sub] ||= []);
const ok = (data, status = 200) => ({ status, body: { success: true, data } });
const no = (status, message, code) => ({ status, body: { success: false, message, code } });

// What they set an alert on "comes in" a few seconds later, so the
// notification can be tried
const restock = (sub, alert) => {
  const all = catalog(sub);
  const name = alert.product_name.toLowerCase();
  const like = boot.stores[sub].items.find((i) => i[2].toLowerCase() === name);
  const wanted = [...boot.stores[sub].popular, ...boot.stores[sub].out].find((x) => x.name.toLowerCase() === name);
  if (!like && !wanted) return null;
  const size = alert.size || db.account.sizes.find((z) => (alert.category === "clothing" ? !/M/.test(z.slice(1)) : /\dM/.test(z))) || (like ? like[5] : "");
  const id = uuid();
  const row = like
    ? [id, like[1], like[2], like[3], like[4], size, like[6], like[7], minute, like[9], ...like.slice(10)]
    : [id, String(wanted.product_id || Date.now()), wanted.name, wanted.brand, wanted.category, size, Math.round(wanted.price) || 150, "brand_new", minute, [wanted.image], wanted.sku || "", "", 0, ""];
  if (all.some((i) => i[1] === row[1] && i[5] === size)) return null;
  (db.extra[sub] ||= []).unshift(row);
  const label = /^\d/.test(size) ? `size ${size.split("M")[0]}` : size;
  inboxAt(sub).unshift({ id: uuid(), message: `${row[2]}${label ? ` is back in ${label}` : " is back"}, $${row[6]}`, inventory_id: id, alert_id: alert.id, image_url: row[9][0], read: false, sent_at: new Date().toISOString() });
  return { title: `Back at ${STORES[sub].name}`, body: `${row[2]}${label ? `, ${label}` : ""}, $${row[6]}`, image: row[9][0], url: `https://${sub}.syncstock.io/store/dashboard?item=${id}&alert=${alert.id}` };
};
const tellSoon = (sub) => {
  if (!db.prefs.push_token) return;
  const alert = alertsAt(sub)[0];
  const push = alert && !alert.told && restock(sub, alert);
  if (!push) return;
  alert.told = true;
  window.parent.postMessage({ from: "syncstock", type: "push", push, db }, "*");
};

export const answer = (method, full, body = {}, { store, app } = {}) => {
  const [path, query] = full.split("?");
  const q = new URLSearchParams(query);
  const is = (m, p) => m === method && p === path;
  const signedIn = app ? db.token : db.token && db.cookie[store];

  // ---- The app's own requests
  if (is("GET", "/directory")) return ok(Object.values(STORES).map(facts));
  if (is("GET", "/store")) return STORES[store] ? ok(facts(STORES[store])) : no(404, "Store not found");
  const signIn = (email, name) => {
    db.token = "demo";
    db.account = { ...db.fresh, ...(db.account || {}), email, full_name: name };
    return ok({ token: "demo", account: { ...db.account, needs_sizes: !db.account.sizes.length } });
  };
  if (is("POST", "/app/auth/apple")) return signIn("you@privaterelay.example", "Sam Sample");
  if (is("POST", "/app/auth/google")) return signIn("sam@example.com", "Sam Sample");
  if (is("POST", "/app/auth/login")) return body.password ? signIn(body.email, "Sam Sample") : no(400, "Email and password are required");
  if (is("POST", "/auth/signup")) return ok({ needs_verification: true, email: body.email });
  if (is("POST", "/auth/forgot-password")) return ok({});
  if (path.startsWith("/app/")) {
    if (!db.token) return no(401, "Not logged in");
    if (is("GET", "/app/stores")) return ok({ yours: Object.keys(db.joined).map((s) => ({ ...facts(STORES[s]), in_your_sizes: new Set(catalog(s).filter((i) => db.account.sizes.includes(i[5])).map((i) => i[1])).size })), discover: [] });
    if (is("PUT", "/app/me/sizes")) return (db.account.sizes = body.sizes), ok({ ...db.account, needs_sizes: false });
    const open = /^\/app\/stores\/([^/]+)\/open$/.exec(path);
    if (open) {
      if (!STORES[open[1]]) return no(404, "Store not found");
      db.joined[open[1]] = true;
      db.cookie[open[1]] = true;
      return ok({ url: `https://${open[1]}.syncstock.io${body.to || "/"}` });
    }
    return ok({});
  }

  // ---- A store's site
  if (is("GET", "/inventory/catalog")) return ok({ start: "", items: catalog(store) });
  if (is("GET", "/inventory/wanted")) {
    const s = boot.stores[store];
    return ok({ popular: s.popular.map((x) => ({ ...x, image: image(x.image) })), out: s.out.map((x) => ({ ...x, image: image(x.image) })) });
  }
  if (is("GET", "/inventory/releases")) return ok(boot.stores[store].items.some((i) => i[4] === "sneakers") ? { items: releases() } : { off: true, items: [] });
  const product = /^\/inventory\/product\/(\d+)$/.exec(path);
  if (product) return ok({ sizes: catalog(store).filter((i) => i[1] === product[1]).map((i) => ({ id: i[0], size: i[5], price: i[6], in_stock: true })) });
  if (method === "POST" && /^\/inventory\//.test(path)) return ok({});
  if (is("GET", "/inventory/search")) return ok([]);
  if (path === "/auth/logout") return (db.cookie = {}), ok({});
  if (!signedIn) return no(401, "Not logged in");
  if (is("GET", "/auth/me")) return ok(profile());
  if (path === "/users/profile" && method !== "DELETE") {
    if (method === "PUT") Object.assign(db.account, body);
    return ok(profile());
  }
  if (method === "DELETE" && path === "/users/profile") {
    for (const box of ["alerts", "inbox", "joined", "cookie"]) delete db[box][store];
    return ok({});
  }
  if (method === "DELETE" && path === "/users/account") {
    Object.assign(db, { alerts: {}, inbox: {}, joined: {}, cookie: {}, token: null, account: null });
    return ok({});
  }
  if (path === "/auth/logout-everywhere") return ok({});
  if (is("GET", "/alerts")) return ok({ alerts: alertsAt(store) });
  if (is("POST", "/alerts")) {
    const find = [...boot.stores[store].popular, ...boot.stores[store].out].find((x) => x.name.toLowerCase() === body.product_name?.toLowerCase());
    const item = catalog(store).find((i) => i[2].toLowerCase() === body.product_name?.toLowerCase() || i[1] === String(body.store_product_id));
    for (const size of body.sizes?.length ? body.sizes : [body.size || null]) alertsAt(store).unshift({ id: uuid(), active: true, in_stock: null, min_price: null, max_price: null, condition_preference: "either", category: find?.category || item?.[4] || "sneakers", image_url: find ? image(find.image) : item?.[9][0], attributes: {}, ...body, product_name: body.product_name || item?.[2], size });
    setTimeout(() => tellSoon(store), 6000);
    return ok(alertsAt(store), 201);
  }
  const one = /^\/alerts\/(.+)$/.exec(path);
  if (one) {
    const list = alertsAt(store);
    const a = list.find((x) => x.id === one[1]);
    if (!a) return no(404, "Alert not found");
    if (method === "DELETE") list.splice(list.indexOf(a), 1);
    else Object.assign(a, body);
    return ok(a);
  }
  if (path === "/notifications") return method === "DELETE" ? ((db.inbox[store] = []), ok({})) : ok(inboxAt(store));
  if (path.startsWith("/notifications/")) {
    inboxAt(store).forEach((n) => (path.endsWith("read-all") || path.includes(n.id)) && (n.read = true));
    return ok({});
  }
  if (path === "/push/device") {
    if (method === "POST") setTimeout(() => tellSoon(store), 5000);
    return ok({});
  }
  if (is("POST", "/redirect/cart")) return ok({ url: `https://${store}.example/checkout?items=${body.inventory_ids.length}`, unavailable: [] });
  if (path === "/users/size-picks/line") return ok({ line: null });
  if (path === "/users/size-picks/suggest") return ok(q.get("q") ? { families: [], lines: [{ name: "Jordan 4" }].filter((l) => l.name.toLowerCase().includes(q.get("q").toLowerCase())), shoes: [], typed: { name: q.get("q"), count: 0 } } : { lines: ["Jordan 1", "Jordan 4", "Dunk", "Yeezy Boost 350", "Kobe"].map((name) => ({ name, models: [] })), more: [] });
  if (path.startsWith("/inventory/trackable")) return ok([]);
  if (path === "/stockx/search") return ok(elsewhere(q.get("q")));
  console.warn("prototype: no answer for", method, path);
  return method === "GET" ? ok([]) : no(501, "Not in the prototype");
};

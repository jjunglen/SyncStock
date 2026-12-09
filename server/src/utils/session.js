const { verifyToken, signToken, SESSION_DAYS } = require("./jwt.js");
const { shopifySession } = require("./shopifySession.js");

// The public-app store installed on this Shopify shop, and its owner's
// account (the first admin), for a Shopify session token
const shopifyStore = async (shop) => {
  const { Store } = require("../models/index.js"); // loaded late: models load this file's users
  return Store.findOne({ where: { shopify_domain: shop, shopify_app: "public", uninstalled_at: null } });
};
const shopifyStoreOwner = async (shop) => {
  const { User, Account } = require("../models/index.js");
  const store = await shopifyStore(shop);
  if (!store) return null;
  const owner = await User.findOne({
    where: { store_id: store.id, role: "admin" },
    include: [{ model: Account }],
    order: [["created_at", "ASC"]],
  });
  return owner?.Account || null;
};

const SESSION_COOKIE = "session_token";
const isProduction = process.env.NODE_ENV === "production";

// Shared across store subdomains in production (.syncstock.io)
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  domain: isProduction ? ".syncstock.io" : undefined,
  maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
};

// Clearing needs the cookie's identity (domain, path, flags) but not its
// lifetime — Express deprecates passing maxAge to clearCookie
const { maxAge: _maxAge, ...CLEAR_COOKIE_OPTIONS } = COOKIE_OPTIONS;

// Before NODE_ENV=production was set, the cookie belonged to the API host
// only (no Domain). Browsers that still hold one send it FIRST, ahead of
// the current .syncstock.io cookie — so it's cleared on login and logout.
const LEGACY_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
};

// Every session cookie the browser sent (normally one; two while a
// legacy cookie is still around). cookie-parser only keeps the first.
const sessionTokens = (req) =>
  (req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`))
    .map((part) => {
      try {
        return decodeURIComponent(part.slice(SESSION_COOKIE.length + 1));
      } catch {
        return "";
      }
    })
    .filter(Boolean);

// A token from before the account's "log out everywhere" moment (password
// reset or the profile button) no longer counts. Compared in whole
// seconds, the precision tokens carry.
const issuedBeforeCutoff = (decoded, account) =>
  !!account.sessions_valid_after &&
  decoded.iat < Math.floor(new Date(account.sessions_valid_after).getTime() / 1000);

// ---- Logins are per store ----
// The cookie is shared across *.syncstock.io (every store's site calls
// the same API), so the token itself says where it's good: `stores`, the
// ids of the stores it was signed in at. A store's site only accepts a
// login made there — signed in at laboratory.syncstock.io doesn't mean
// signed in at home-neat-home.syncstock.io. Store owners' logins also
// cover the stores they own (admin), so their own dashboard always works.
// Requests with no store (the main site, setup, the platform admin)
// accept any login.

const NOT_STORES = ["www", "api"];
const hostSubdomain = (hostname = "") => {
  if (!hostname || hostname === "localhost" || hostname.startsWith("127.")) return null;
  const parts = hostname.split(".");
  if (parts.length < 3 || NOT_STORES.includes(parts[0])) return null;
  return parts[0];
};

// The store a request is for: the resolved store, else the one its
// X-Store-Subdomain (or host) names. Store ids by subdomain are cached.
const STORE_ID_TTL_MS = 10 * 60 * 1000;
const storeIds = new Map(); // subdomain → { at, id }
const requestStoreId = async (req) => {
  if (req.store?.id) return req.store.id;
  let subdomain = req.headers?.["x-store-subdomain"] || hostSubdomain(req.hostname);
  if (!subdomain && process.env.NODE_ENV !== "production") {
    subdomain = req.headers?.["x-dev-store"] || req.query?.store || null;
  }
  if (!subdomain) return null;
  subdomain = String(subdomain).toLowerCase();
  const hit = storeIds.get(subdomain);
  if (hit && Date.now() - hit.at < STORE_ID_TTL_MS) return hit.id;
  const { Store } = require("../models/index.js");
  const store = await Store.findOne({ where: { subdomain }, attributes: ["id"] });
  storeIds.set(subdomain, { at: Date.now(), id: store?.id || null });
  return store?.id || null;
};

const ownedStoreIds = async (accountId) => {
  const { User } = require("../models/index.js");
  const rows = await User.findAll({ where: { account_id: accountId, role: "admin" }, attributes: ["store_id"], raw: true });
  return rows.map((r) => r.store_id);
};

// Is this token good at this store? Tokens from before logins were per
// store (no `stores`) count only where the account is already a member,
// and get rewritten to this store on first use (renewSession).
const goodAtStore = async (decoded, account, storeId) => {
  if (Array.isArray(decoded.stores)) return decoded.stores.includes(storeId);
  const { User } = require("../models/index.js");
  return !!(await User.findOne({ where: { account_id: account.id, store_id: storeId }, attributes: ["id"] }));
};

// The account for the first session cookie that is valid AND whose
// account still exists. `reason` explains a miss for error messages.
// Only session tokens count — not other signed links (email
// verification, email sign-in), which carry a `purpose`.
//   storeId — check against this store instead of the request's own
//   (alert-email links: the API's own address, but for one store)
const findSessionAccount = async (req, Account, { storeId: forStore } = {}) => {
  // Inside the Shopify admin: Shopify's session token stands in for the
  // login — it's the store's owner (its first admin). Before setup has
  // created that account, there's no one to be yet (setup itself finds
  // the store from the token — tenant.middleware.js).
  const shopify = shopifySession(req);
  if (shopify) {
    const account = await shopifyStoreOwner(shopify.shop);
    if (account) return { account, session: { via: "shopify", iat: shopify.claims.iat }, reason: null };
    return { account: null, reason: "missing" };
  }

  const tokens = sessionTokens(req);
  if (tokens.length === 0) return { account: null, reason: "missing" };

  const storeId = forStore || (await requestStoreId(req));
  let reason = "invalid";
  for (const token of tokens) {
    const decoded = verifyToken(token);
    if (!decoded?.id || decoded.purpose) continue;
    const account = await Account.findByPk(decoded.id);
    if (!account) {
      reason = "deleted";
      continue;
    }
    if (issuedBeforeCutoff(decoded, account)) continue; // logged out everywhere
    // Signed in at another store, not this one: not logged in here
    if (storeId && !(await goodAtStore(decoded, account, storeId))) {
      reason = "missing";
      continue;
    }
    const session = { ...decoded, storeId };
    // An old (unscoped) token used at a store becomes this store's login
    // (plus the stores the account owns) — renewSession rewrites it now
    if (storeId && !Array.isArray(decoded.stores)) {
      session.rescope = [...new Set([storeId, ...(await ownedStoreIds(account.id))])];
    }
    return { account, session, reason: null };
  }
  return { account: null, reason };
};

// Keeps regular shoppers logged in: once a day of use, the 60-day clock
// restarts. A "Remember me"-unticked login renews every hour of use
// instead (its token lasts 12 hours). Keeps how the session started
// (normal or email link, remembered or not).
const RENEW_AFTER_SECONDS = 24 * 60 * 60;
const RENEW_SHORT_AFTER_SECONDS = 60 * 60;
// Keeps the stores it's good at; an old unscoped token is rewritten to
// its store right away (session.rescope, from findSessionAccount).
const renewSession = (res, account, session) => {
  if (!session) return;
  const remember = session.remember !== false;
  const after = remember ? RENEW_AFTER_SECONDS : RENEW_SHORT_AFTER_SECONDS;
  const stores = Array.isArray(session.stores) ? session.stores : session.rescope;
  if (!session.rescope && (!session.iat || Date.now() / 1000 - session.iat < after)) return;
  setSessionCookie(res, signToken(account, { via: session.via, remember, stores }), { remember });
};

// remember: false ("Remember me" unticked) — a cookie with no expiry
// date, which the browser drops when it closes
const setSessionCookie = (res, token, { remember = true } = {}) => {
  if (COOKIE_OPTIONS.domain) res.clearCookie(SESSION_COOKIE, LEGACY_COOKIE_OPTIONS);
  res.cookie(SESSION_COOKIE, token, remember ? COOKIE_OPTIONS : CLEAR_COOKIE_OPTIONS);
};

// The stores a new login is good at: the store signed in at (storeId, or
// the request's own), the stores this browser was already signed in at
// as this account, and the stores the account owns
const sessionStores = async (req, account, storeId) => {
  const stores = new Set();
  for (const token of req ? sessionTokens(req) : []) {
    const decoded = verifyToken(token);
    if (decoded?.id === account.id && !decoded.purpose && Array.isArray(decoded.stores)) {
      decoded.stores.forEach((id) => stores.add(id));
    }
  }
  const here = storeId || (req ? await requestStoreId(req) : null);
  if (here) stores.add(here);
  (await ownedStoreIds(account.id)).forEach((id) => stores.add(id));
  return [...stores];
};

// Signs in: the token and its cookie together, good at the store signed
// in at (see sessionStores)
//   req     — the request (its store and the browser's other logins)
//   storeId — the store signed in at, when the request isn't the store's
//             own (Google's callback, alert-email links, the app hand-off)
const startSession = async (res, account, { via, remember = true, req = null, storeId = null } = {}) => {
  const stores = await sessionStores(req, account, storeId);
  setSessionCookie(res, signToken(account, { via, remember, stores }), { remember });
};

// Logs out of the store the request is for: its other stores stay signed
// in. On the main site, or the last store, the cookie goes.
const endSession = async (req, res) => {
  const storeId = await requestStoreId(req);
  if (storeId) {
    for (const token of sessionTokens(req)) {
      const decoded = verifyToken(token);
      if (!decoded?.id || decoded.purpose || !Array.isArray(decoded.stores)) continue;
      const stores = decoded.stores.filter((id) => id !== storeId);
      if (stores.length === 0) break;
      const remember = decoded.remember !== false;
      setSessionCookie(res, signToken({ id: decoded.id, email: decoded.email }, { via: decoded.via, remember, stores }), { remember });
      return;
    }
  }
  clearSessionCookies(res);
};

const clearSessionCookies = (res) => {
  res.clearCookie(SESSION_COOKIE, CLEAR_COOKIE_OPTIONS);
  if (COOKIE_OPTIONS.domain) res.clearCookie(SESSION_COOKIE, LEGACY_COOKIE_OPTIONS);
};

module.exports = {
  shopifyStore,
  endSession,
  requestStoreId,
  issuedBeforeCutoff,
  renewSession,
  COOKIE_OPTIONS,
  findSessionAccount,
  setSessionCookie,
  startSession,
  clearSessionCookies,
};

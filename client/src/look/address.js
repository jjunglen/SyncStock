import { productPath } from "../lib/productPath.js";
import { isAisle } from "./items.js";

// What a list shows lives in its address, so Back, refresh, a shared link
// and "where they left off" all open the same list. /browse on its own is
// the Shop front; with ?q= it's Search; with anything else, a list. A list's
// own search box is ?find=, so it stays on that list.

export const NO_FILTERS = { kind: null, brand: null, brands: [], line: null, conds: [], card: null, sizes: [], lo: null, hi: null, hot: false, sort: "", find: "" };

const KIND_PARAM = { shoe: "sneakers", cloth: "clothing", kid: "kids" };
const PARAM_KIND = { sneakers: "shoe", clothing: "cloth", kids: "kid" };
// An aisle goes by its name (?category=Lighting). Old links say "other"
const kindParam = (k) => (isAisle(k) ? k.slice(2) : KIND_PARAM[k]);
const paramKind = (v) => PARAM_KIND[v] || (v && !["all", "other", "trading_cards"].includes(v) ? `a:${v}` : null);
const list = (p, k) => (p.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);
const amount = (p, k) => (/^\d{1,6}$/.test(p.get(k) || "") ? +p.get(k) : null);

export const readFilters = (search) => {
  const p = new URLSearchParams(search);
  return {
    kind: paramKind(p.get("category")),
    brand: p.get("brand") || null,
    brands: list(p, "brands"),
    line: p.get("model") || null,
    conds: list(p, "condition").filter((c) => c === "brand_new" || c === "pre_owned"),
    card: /^(sealed|raw(_(NM|LP|MP))?|graded(_(PSA|BGS|CGC|OTHER))?)$/.test(p.get("card") || "") ? p.get("card") : null,
    sizes: list(p, "size"),
    lo: amount(p, "min_price"),
    hi: amount(p, "max_price"),
    hot: p.get("deals") === "1",
    sort: ["price_asc", "price_desc", "savings"].includes(p.get("sort")) ? p.get("sort") : "",
    find: (p.get("find") || "").slice(0, 80),
  };
};

export const listPath = (f, q) => {
  const p = new URLSearchParams();
  if (q !== undefined) p.set("q", q);
  if (f.kind) p.set("category", kindParam(f.kind));
  if (f.brand) p.set("brand", f.brand);
  if (f.brands?.length) p.set("brands", f.brands.join(","));
  if (f.line) p.set("model", f.line);
  if (f.conds?.length) p.set("condition", f.conds.join(","));
  if (f.card) p.set("card", f.card);
  if (f.sizes?.length) p.set("size", f.sizes.join(","));
  if (f.lo != null) p.set("min_price", f.lo);
  if (f.hi != null) p.set("max_price", f.hi);
  if (f.hot) p.set("deals", "1");
  if (f.sort) p.set("sort", f.sort);
  if (f.find) p.set("find", f.find);
  const s = p.toString();
  // Nothing picked is still a list: everything in stock
  return s ? `/browse?${s}` : "/browse?category=all";
};

export const HOME = "/store/dashboard";
export const ALERTS = "/store/dashboard?tab=alerts";
// Its tabs: finding a pair (how it opens), what's new, release dates
// ahead ("soon"), what they watch. "popular" is Find's whole popular list
export const alertsPath = (show, q) => `${ALERTS}${show ? `&show=${show}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

// Which screen an address is
export const screenFor = ({ pathname, search }) => {
  const p = new URLSearchParams(search);
  if (pathname.startsWith("/p/")) return "shoe";
  if (pathname === "/" || pathname === "/store") return "front";
  if (pathname === "/browse") return p.has("q") ? "search" : [...p.keys()].some((k) => k !== "look" && k !== "app" && k !== "page") ? "list" : "shop";
  if (pathname === "/preview") return "preview";
  if (pathname === "/store/sell") return "sell";
  if (pathname === "/store/track") return "track";
  if (pathname === "/store/profile") return "you";
  return p.get("tab") === "alerts" ? "alerts" : p.get("tab") === "browse" ? "shop" : "home";
};

// A pair's own page. i: which size, for a product listed in several
export const shoePath = (item) => `${productPath(item)}?i=${item.id}`;

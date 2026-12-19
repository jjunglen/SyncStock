import { getSubdomain } from "../lib/getSubdomain.js";

// The new look of the shopper site (this folder) is only for these stores.
// EVERYONE: on for every shopper of the store (the Laboratory since
// 2026-12-19). A store only in STORES shows it just in a browser that
// opened its private link. In any one browser:
//   https://laboratory.syncstock.io/?look=old   the earlier site
//   https://laboratory.syncstock.io/?look=new   the new look again
// The server lists the same stores (catalog.controller.js NEW_LOOK_STORES).
const STORES = ["laboratory"];
const EVERYONE = ["laboratory"];
const KEY = "syncstock_look";

const detect = () => {
  if (typeof window === "undefined") return false;
  const store = getSubdomain() || (import.meta.env.DEV && import.meta.env.VITE_DEV_STORE);
  if (!STORES.includes(store)) return false;
  let saved = null;
  try {
    const asked = new URLSearchParams(window.location.search).get("look");
    if (asked === "new" || asked === "old") localStorage.setItem(KEY, asked);
    saved = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: whatever the store's shoppers get
  }
  // "/browse/" is "/browse"
  const { pathname, search, hash } = window.location;
  if (/.\/+$/.test(pathname)) window.history.replaceState(window.history.state, "", pathname.replace(/\/+$/, "") + search + hash);
  return saved === "new" || (saved !== "old" && EVERYONE.includes(store));
};

const ON = detect();
export const newLook = () => ON;

// The pages the new look draws. Everything else (logging in, email links,
// the merchant's pages) stays as it is.
export const isLookPage = (path) =>
  ["/", "/store", "/browse", "/store/dashboard", "/store/profile", "/store/sell", "/store/track"].includes(path) || path.startsWith("/p/");

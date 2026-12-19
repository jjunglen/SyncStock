import { getSubdomain } from "../lib/getSubdomain.js";

// The new look of the shopper site (this folder) is only for these stores,
// and for now only in a browser that opened the private link:
//   https://laboratory.syncstock.io/?look=new   turns it on here
//   https://laboratory.syncstock.io/?look=old   back to the current site
// Everyone else keeps the current site. To turn it on for every shopper
// of a store, add it to EVERYONE. The server lists the same stores
// (catalog.controller.js NEW_LOOK_STORES).
const STORES = ["laboratory"];
const EVERYONE = [];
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
    // Storage blocked: the current site
  }
  return saved === "new" || (saved !== "old" && EVERYONE.includes(store));
};

const ON = detect();
export const newLook = () => ON;

// The pages the new look draws. Everything else (logging in, email links,
// the merchant's pages) stays as it is.
export const isLookPage = (path) =>
  ["/", "/store", "/browse", "/store/dashboard", "/store/profile", "/store/sell", "/store/track"].includes(path) || path.startsWith("/p/");

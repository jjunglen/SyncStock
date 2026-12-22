// Whether the site is open inside the SyncStock phone app. The app opens
// each store through /api/app/enter, which adds ?app=1 (and the native
// shell sets window.Capacitor). Remembered for the rest of the visit, so
// it holds as the shopper moves between pages; ?app=0 turns it off (handy
// for testing in Safari).
import { native } from "./native.js";

const KEY = "syncstock_in_app";

const detect = () => {
  if (typeof window === "undefined") return false;
  try {
    const flag = new URLSearchParams(window.location.search).get("app");
    if (flag === "1") sessionStorage.setItem(KEY, "1");
    if (flag === "0") sessionStorage.removeItem(KEY);
    return native() || sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

const IN_APP = detect();

export const inApp = () => IN_APP;

// A link to another store's dashboard that stays in app mode
export const appAwareUrl = (base, path = "/store/dashboard") => `${base}${path}${IN_APP ? "?app=1" : ""}`;

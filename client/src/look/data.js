import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import api from "../lib/api.js";
import { setTrackedAlerts, onTracked } from "../lib/quickTrack.js";
import { addToCart, clearCart, removeFromCart, checkoutPath } from "../lib/cart.js";
import { native, openOver } from "../lib/native.js";
import { setCurrency } from "../lib/currency.js";
import { showToast } from "../lib/toast.js";
import { makeVocabulary } from "./engine.js";
import { readCatalog } from "./items.js";

// ---- Everything in stock, shared by the whole page. Checked again every
// minute while it's on screen, and right away on coming back to it.
let stock = { status: "loading", items: [], byId: new Map(), vocabulary: null };
let raw = "";
let request = null;
const listeners = new Set();
const set = (next) => {
  stock = next;
  listeners.forEach((fn) => fn());
};

// The page may have asked before this file arrived (page/store-head-start.js):
// used once, and asked again the usual way if that went wrong
const askEarly = async () => {
  const early = window.__earlyStock;
  window.__earlyStock = null;
  const res = await early;
  if (!res.ok) throw new Error("early stock");
  setCurrency(res.headers.get("x-store-currency"));
  return { data: await res.text() };
};
// Compared as text first: usually nothing changed, and nothing redraws
const askStock = () => api.get("/inventory/catalog", { transformResponse: (text) => text });

export const loadStock = () => {
  if (!request) {
    request = (window.__earlyStock ? askEarly().catch(askStock) : askStock())
      .then(({ data }) => {
        if (data === raw) return 0;
        const items = readCatalog(JSON.parse(data).data);
        const added = raw ? items.filter((i) => !stock.byId.has(i.id)).length : 0;
        raw = data;
        set({ status: "ok", items, byId: new Map(items.flatMap((i) => [[i.id, i], ...(i.options || []).map((o) => [o.id, i])])), vocabulary: makeVocabulary(items) });
        return added;
      })
      .catch((err) => {
        if (stock.status !== "ok") set({ ...stock, status: "error" });
        throw err;
      })
      .finally(() => {
        request = null;
      });
  }
  return request;
};

export function useStock() {
  const now = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => stock,
    () => stock,
  );
  useEffect(() => {
    const check = () => document.visibilityState === "visible" && loadStock().catch(() => {});
    check();
    const timer = setInterval(check, 60 * 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return now;
}

// ---- What the store doesn't have right now (popular, sold out). Asked for once, when a screen first needs it.
let wanted = null;
let wantedRequest = null;
const askWanted = () =>
  (wantedRequest ||= api
    .get("/inventory/wanted")
    .then((res) => (wanted = res.data.data))
    .catch(() => {
      wantedRequest = null; // asked again next time
      return { popular: [], out: [] };
    }));
// Once the page has settled, so Alerts and a search open with it there
export function useWantedSoon(ready) {
  useEffect(() => {
    if (!ready || wanted) return undefined;
    const timer = setTimeout(askWanted, 1500);
    return () => clearTimeout(timer);
  }, [ready]);
}
export function useWanted() {
  const [list, setList] = useState(wanted);
  useEffect(() => {
    if (wanted) return undefined;
    let active = true;
    askWanted().then((l) => active && setList(l));
    return () => {
      active = false;
    };
  }, []);
  return list;
}

// ---- Shoes with a release date ahead (Alerts → Upcoming). The server may
// still be making its first list: asked again until it's there.
let releases = null;
export function useReleases(want) {
  const [now, setNow] = useState(releases);
  useEffect(() => {
    if (!want || releases) return undefined;
    let active = true;
    let timer = 0;
    let tries = 0;
    const ask = () =>
      api
        .get("/inventory/releases")
        .then((res) => {
          const data = res.data.data;
          if (data.building && (tries += 1) < 12) {
            if (active) timer = setTimeout(ask, 4000);
            return;
          }
          if (!data.building) releases = data;
          if (active) setNow(data);
        })
        .catch(() => active && setNow({ items: [], failed: true }));
    ask();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [want]);
  return now;
}

// ---- The shopper: profile, alerts and inbox
export function useShopper(signedIn) {
  const [profile, setProfile] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [inbox, setInbox] = useState(null);

  const loadAlerts = useCallback(
    () =>
      api
        .get("/alerts")
        .then((res) => {
          const list = res.data.data.alerts || [];
          setAlerts(list);
          setTrackedAlerts(list);
        })
        .catch(() => setAlerts((a) => a || [])),
    [],
  );

  useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    api
      .get("/users/profile")
      .then((res) => {
        if (active) setProfile(res.data.data);
        // Where they are, so nothing arrives in the middle of their night
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (timezone && res.data.data?.timezone !== timezone) api.put("/users/profile", { timezone }).catch(() => {});
      })
      .catch(() => {});
    const loadInbox = () =>
      api
        .get("/notifications?limit=30")
        .then((res) => active && setInbox(res.data.data || []))
        .catch(() => active && setInbox((n) => n || []));
    loadAlerts();
    loadInbox();
    const back = () => {
      if (document.visibilityState !== "visible") return;
      loadAlerts();
      loadInbox();
    };
    document.addEventListener("visibilitychange", back);
    const off = onTracked(loadAlerts);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", back);
      off();
    };
  }, [signedIn, loadAlerts]);

  // Saves part of the profile; the change shows right away and goes back
  // if it didn't save. Resolves true or false.
  const saveProfile = async (changes) => {
    const before = profile;
    setProfile((p) => ({ ...p, ...changes }));
    try {
      const res = await api.put("/users/profile", changes);
      setProfile((p) => ({ ...p, ...res.data.data }));
      return true;
    } catch (err) {
      setProfile(before);
      showToast({ tone: "error", message: err.response?.data?.message || "Couldn't save that. Try again." });
      return false;
    }
  };

  const readInbox = (id) => {
    setInbox((list) => list.map((n) => (!id || n.id === id ? { ...n, read: true } : n)));
    api.put(id ? `/notifications/${id}/read` : "/notifications/read-all").catch(() => {});
  };

  const clearInbox = async () => {
    try {
      await api.delete("/notifications");
      setInbox([]);
      return true;
    } catch {
      showToast({ tone: "error", message: "Couldn't clear those. Try again." });
      return false;
    }
  };

  return signedIn
    ? { profile, saveProfile, alerts, setAlerts, loadAlerts, inbox, readInbox, clearInbox }
    : { profile: null, saveProfile, alerts: [], setAlerts, loadAlerts, inbox: [], readInbox, clearInbox };
}

// ---- Cart: the same cart and checkout as the rest of the site
export const putInCart = (item) => {
  if (addToCart(item)) return true;
  showToast({ tone: "error", message: "Your cart is full (10 items). Check out or remove something first." });
  return false;
};

// Straight to the store's own Shopify checkout with everything in the
// cart. Resolves to a message when something sold out meanwhile.
export const checkOut = async (items, signedIn, navigate) => {
  if (!signedIn) {
    navigate(checkoutPath(false));
    return "";
  }
  try {
    const res = await api.post("/redirect/cart", { inventory_ids: items.map((i) => i.id) });
    const { url, unavailable = [] } = res.data.data;
    if (url) {
      clearCart();
      if (native()) openOver(url);
      else window.location.assign(url);
      return "";
    }
    const gone = items.filter((i) => unavailable.includes(i.id));
    removeFromCart(unavailable);
    return gone.length === 1
      ? `${gone[0].product_name} just sold out, so we took it out. Check your cart and try again.`
      : `${gone.length} items just sold out, so we took them out. Check your cart and try again.`;
  } catch (err) {
    return err.response?.data?.message || "Couldn't start checkout. Try again in a moment.";
  }
};

// The tapped card's photo, for a pair's page to grow from (shoe.jsx)
let tapped = null;
export const setTapped = (rect) => {
  tapped = rect;
};
export const takeTapped = () => {
  const rect = tapped;
  tapped = null;
  return rect;
};

// Counts that feed the merchant's and platform's reports. Not while
// developing: the local site uses the live data.
export const COUNTING = !import.meta.env.DEV;

// ---- What this browser remembers: size, view, and where they left off
const KEY = "syncstock_look_place";
let place = null;
export const readPlace = () => {
  if (!place) {
    try {
      place = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      place = {};
    }
  }
  return place;
};
export const savePlace = (changes) => {
  place = { ...readPlace(), ...changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Storage blocked: lasts until the page closes
  }
};
export function usePlace(key, start) {
  const [value, setValue] = useState(() => readPlace()[key] ?? start);
  const change = (next) => {
    setValue(next);
    savePlace({ [key]: next });
  };
  return [value, change];
}

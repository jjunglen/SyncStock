import { useEffect, useMemo, useState } from "react";
import api from "../lib/api.js";
import { inApp } from "../lib/inApp.js";
import { native } from "../lib/native.js";
import { setTrackedAlerts } from "../lib/quickTrack.js";
import { showToast } from "../lib/toast.js";
import { alertsPath } from "./address.js";
import { readPlace, savePlace, useWanted } from "./data.js";
import { hasWords, plain } from "./engine.js";
import { isAisle } from "./items.js";
import { useLook } from "./shared.js";

// What the alert screens (alerts.jsx) share with the rest

// The whole list in its order: what sells best here, then sold out.
// Anything that's come back since the list was made is left out.
export function useNotHere() {
  const wanted = useWanted();
  const { items, status } = useLook();
  return useMemo(() => {
    if (!wanted) return null;
    const have = new Set(status === "ok" ? items.map((i) => i.name.toLowerCase()) : []);
    return ["popular", "out"].flatMap((of) =>
      (wanted[of] || []).filter((x) => !have.has(x.name.toLowerCase())).map((x) => ({ ...x, of, text: plain(`${x.name} ${x.brand} ${x.sku}`) })),
    );
  }, [wanted, items, status]);
}
// In the app, the list's best sellers that are in stock (`here`, names)
export function usePopularHere() {
  const wanted = useWanted();
  const { items } = useLook();
  return useMemo(() => {
    if (!wanted?.here?.length) return [];
    const order = new Map(wanted.here.map((name, i) => [name.toLowerCase(), i]));
    return cardsOf(items.filter((i) => order.has(i.name.toLowerCase()))).sort((a, b) => order.get(a.name.toLowerCase()) - order.get(b.name.toLowerCase()));
  }, [wanted, items]);
}
// Signed out, an alert starts with an account, then lands back on it
export const useAsk = () => {
  const { signedIn, openSheet, go } = useLook();
  return (target, preset) => {
    if (signedIn) openSheet({ type: "alert", target, preset });
    else go(`/store/signup?redirect=${encodeURIComponent(alertsPath("find", target.name))}`);
  };
};
export const useWatched = () => {
  const { alerts } = useLook();
  return useMemo(() => new Set((alerts || []).filter((a) => a.active).map((a) => a.product_name?.toLowerCase())), [alerts]);
};

export const wordsOf = (q) => plain(q).replace(/[^a-z0-9.'&/-]+/g, " ").split(" ").filter(Boolean);
export const matchWanted = (list, q) => {
  const words = Array.isArray(q) ? q : wordsOf(q);
  return words.length ? list.filter((x) => hasWords(x.text, words)) : list;
};

// The server's look through everything the store has had, typos and all:
// { q, text (the search as understood), changed, close, items, everyone }.
// null until it answers for this search; if it can't, the search as typed.
export function useLookup(q) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (q.length < 2) return undefined;
    const stop = new AbortController();
    const t = setTimeout(() => {
      api
        .get("/inventory/look", { params: { q }, signal: stop.signal })
        .then((res) => setFound({ q, ...res.data.data }))
        .catch(() => !stop.signal.aborted && setFound({ q, text: q, changed: false, close: false, items: [] }));
    }, 250);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [q]);
  return found?.q === q ? found : null;
}
// In the app, which has fewer photos (no StockX), the shoes that have one
// come first. Otherwise in the order they were.
export const photosFirst = (list) => (inApp() ? [...list].sort((a, b) => !!b.image - !!a.image) : list);
// What's already on the page, then what the server found, less what's in
// stock right now
export const withFound = (match, found, items) => {
  const have = new Set([...items, ...match].map((x) => x.name.toLowerCase()));
  return [...match, ...(found?.items || []).filter((x) => !have.has(x.name.toLowerCase()))];
};

// Shoes in stock that fit the search, one per name with the sizes that are
// here: someone in another size wants an alert for those too
export const inStockCards = (items, q) => {
  const words = wordsOf(q);
  return words.length ? cardsOf(items.filter((i) => hasWords(i.text, words))) : [];
};
function cardsOf(items) {
  const by = new Map();
  for (const i of items) {
    const key = i.name.toLowerCase();
    const card = by.get(key) || { of: "in", id: i.id, name: i.name, sku: i.sku, image: i.photos[0] || null, category: i.category, here: [] };
    if (i.size && !card.here.includes(i.size)) card.here.push(i.size);
    by.set(key, card);
  }
  return [...by.values()];
}

export function useAlertSave() {
  const { alerts, setAlerts } = useLook();
  const put = (list) => {
    setAlerts(list);
    setTrackedAlerts(list);
  };
  return {
    save: async (id, changes) => {
      const before = alerts;
      put(alerts.map((a) => (a.id === id ? { ...a, ...changes } : a)));
      try {
        const res = await api.put(`/alerts/${id}`, changes);
        put(before.map((a) => (a.id === id ? { ...a, ...changes, ...res.data.data, in_stock: a.in_stock } : a)));
        return "";
      } catch (err) {
        put(before);
        return err.response?.data?.message || "Couldn't save. Try again.";
      }
    },
    remove: async (id) => {
      const before = alerts;
      put(alerts.filter((a) => a.id !== id));
      try {
        await api.delete(`/alerts/${id}`);
        return "";
      } catch {
        put(before);
        return "Couldn't delete that. Try again.";
      }
    },
  };
}

// The first one on this device offers the app; after that, a short note.
// True when it opened the pop-up (in place of the one that was open).
const standalone = () => inApp() || window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
export function useAlertSet() {
  const { openSheet, loadAlerts } = useLook();
  return (what) => {
    loadAlerts();
    // In the app, the first one is when to ask about notifications
    if (native() && !readPlace().askedPush) {
      savePlace({ askedPush: true });
      openSheet({ type: "apppush", what });
      return true;
    }
    if (!readPlace().toldApp && !standalone()) {
      savePlace({ toldApp: true });
      openSheet({ type: "alerted", what });
      return true;
    }
    showToast({ message: `Alert set for ${what}.`, link: { to: alertsPath("watch"), label: "Your alerts" } });
    return false;
  };
}

// A product's options ("Walnut", "30 x 40 in"). The catalog only has what's
// in stock; sold-out ones come with the product and can get an alert.
export function useOptions(item) {
  const [all, setAll] = useState(null);
  const want = isAisle(item.kind);
  useEffect(() => {
    if (!want) return undefined;
    let active = true;
    api
      .get(`/inventory/product/${item.shopify_product_id}`)
      .then((res) => active && setAll(res.data.data.sizes || []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [want, item.shopify_product_id]);
  return useMemo(() => {
    if (!want) return [];
    const live = (item.options || [item]).map((o) => ({ id: o.id, size: o.size, price: o.price, live: true }));
    const ids = new Set(live.map((o) => o.id));
    const gone = (all || []).filter((s) => !s.in_stock && s.size && !ids.has(s.id)).map((s) => ({ id: s.id, size: s.size, price: Math.round(Number(s.price) || 0), live: false }));
    const list = [...live, ...gone];
    return list.length > 1 ? list.sort((a, b) => a.size.localeCompare(b.size, "en", { numeric: true })) : [];
  }, [want, item, all]);
}

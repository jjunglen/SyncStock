// A store's address, however it arrives: a scanned code, a pasted link, or
// just typed ("thelab"). Null for anything that isn't a store on SyncStock.
const NOT_STORES = ["www", "api", "app", "jape"];
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export const readStoreLink = (text) => {
  const typed = String(text || "").trim();
  if (!typed) return null;
  if (NAME.test(typed.toLowerCase())) return NOT_STORES.includes(typed.toLowerCase()) ? null : { store: typed.toLowerCase(), to: "/" };
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // The in-store sign's code goes through the server (GET /api/store/qr/:store)
  const sign = url.hostname === "api.syncstock.io" && /^\/api\/store\/qr\/([a-z0-9-]+)\/?$/i.exec(url.pathname);
  if (sign) return { store: sign[1].toLowerCase(), to: "/" };
  const at = /^([a-z0-9-]+)\.syncstock\.io$/.exec(url.hostname);
  if (!at || !NAME.test(at[1]) || NOT_STORES.includes(at[1])) return null;
  return { store: at[1], to: safePath(url.pathname + url.search) };
};

// Only a page on the store's own site. Its sign-in pages are the app's job.
export const safePath = (path) => (typeof path === "string" && /^\/(?![/\\])/.test(path) && path.length <= 500 && !/^\/store\/(login|signup)\b/.test(path) ? path : "/");

export const storeUrl = (store, to = "/") => {
  const url = new URL(safePath(to), `https://${store}.syncstock.io`);
  url.searchParams.set("app", "1"); // client/src/lib/inApp.js
  return url.href;
};

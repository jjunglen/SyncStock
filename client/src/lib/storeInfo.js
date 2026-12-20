import { useEffect, useState } from "react";
import api, { API_URL } from "./api.js";

// The current store's public info (GET /store): name, logo, categories
// shown. Fetched once per page load and shared, since the header and
// navbar both need it. The last answer is kept in the browser, so a return
// visit draws the store's name and logo right away instead of flashing
// "Store" while the request runs.
let request = null;

const CACHE_KEY = "syncstock_store_info";
const cacheKey = () => `${CACHE_KEY}:${typeof window !== "undefined" ? window.location.hostname : ""}`;

export const readCachedStoreInfo = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey()) || "null");
    return saved && typeof saved === "object" && saved.name ? saved : null;
  } catch {
    return null;
  }
};

const saveStoreInfo = (info) => {
  try {
    if (info?.name) localStorage.setItem(cacheKey(), JSON.stringify(info));
  } catch {
    // Storage full or blocked: the page still works, just without the head start
  }
};

export const getStoreInfo = () => {
  if (!request) {
    request = api
      .get("/store")
      .then((res) => {
        const info = res.data.data;
        // Running locally, the logo comes from the same local API
        if (import.meta.env.DEV && info?.logo_url) info.logo_url = info.logo_url.replace(/^https?:\/\/[^/]+\/api(?=\/)/, API_URL);
        saveStoreInfo(info);
        return info;
      })
      .catch((err) => {
        // This store moved to a new subdomain: same page, new address
        const movedTo = err.response?.data?.moved_to;
        if (movedTo && /^[a-z0-9-]{1,63}$/.test(movedTo) && /\.syncstock\.io$/.test(window.location.hostname)) {
          const { pathname, search, hash } = window.location;
          window.location.replace(`https://${movedTo}.syncstock.io${pathname}${search}${hash}`);
        }
        request = null; // let the next caller try again
        throw err;
      });
  }
  return request;
};

export function useStoreInfo() {
  const [info, setInfo] = useState(readCachedStoreInfo);
  useEffect(() => {
    let active = true;
    getStoreInfo()
      .then((data) => active && setInfo(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return info;
}

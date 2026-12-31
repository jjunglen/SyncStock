import axios from "axios";
import { getSubdomain } from "./getSubdomain";
import { IN_SHOPIFY_ADMIN, shopifyIdToken } from "./shopifyAdmin.js";
import { setCurrency } from "./currency.js";

// The API's address. Locally (no VITE_API_URL) it's port 5000 on the
// page's own host: plain localhost as always, and on a store preview
// (http://home-neat-home.app.localhost:5173) the same host name, so the
// login cookie counts as the same site and signing in works there too.
export const API_URL = import.meta.env.VITE_API_URL || `http://${typeof window !== "undefined" ? window.location.hostname : "localhost"}:5000/api`;

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  // Only for a tunnel to a local server. On the live site a header like this
  // makes the browser ask permission first, one more trip for each request
  headers: /ngrok/.test(API_URL) ? { "ngrok-skip-browser-warning": "true" } : {},
});

// On a store's live site the server knows the store from the page's address
// (server storeFromOrigin.middleware.js), so reading needs no header either
const LIVE_STORE = typeof window !== "undefined" && /^https:$/.test(window.location.protocol) && /^[a-z0-9-]+\.syncstock\.io$/.test(window.location.hostname);

api.interceptors.request.use(async (config) => {
  // Inside the Shopify admin, Shopify's session token is the login
  if (IN_SHOPIFY_ADMIN) {
    const token = await shopifyIdToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }

  // Guarded: inside the Shopify admin's frame a browser may block storage
  // (App Store 1.1.1) — that must never stop every request
  let onboardingToken = null;
  try {
    onboardingToken = sessionStorage.getItem("onboarding_token");
  } catch {
    // storage blocked: no setup link to send
  }
  if (onboardingToken) {
    config.headers["X-Onboarding-Token"] = onboardingToken;
  }

  const subdomain = getSubdomain();
  if (subdomain && !(LIVE_STORE && (config.method || "get").toLowerCase() === "get")) {
    config.headers["X-Store-Subdomain"] = subdomain;
  }

  if (import.meta.env.DEV) {
    const devStore = import.meta.env.VITE_DEV_STORE;
    if (devStore) {
      config.headers["X-Dev-Store"] = devStore;
    }
  }

  return config;
});

// The store's currency, before anything draws its prices
const noteCurrency = (res) => setCurrency(res?.headers?.["x-store-currency"]);
api.interceptors.response.use(
  (res) => {
    noteCurrency(res);
    return res;
  },
  (err) => {
    noteCurrency(err.response);
    return Promise.reject(err);
  },
);

export default api;

// Stands in for client/src/lib/shopifyAdmin.js: setup happens inside the
// Shopify admin, and Shopify's own pages are the demo's examples (shopify.jsx)
import { boot } from "../prototype/demo.js";

export const IN_SHOPIFY_ADMIN = !boot.store;
export const SHOPIFY_ADMIN_BASE = "/shopify";
export const IN_FRAME = false;
export const shopifyIdToken = async () => "demo";
export const openInWholeWindow = (url) => window.open(url, "_top");
export const startShopifyInstall = () => false;
export const leaveIfOutsideAdmin = () => false;

// John Paul's portfolio (pages/portfolio): not a store, so not a store
// subdomain (reserved on the server too: utils/subdomain.js)
export const PORTFOLIO_SUBDOMAIN = "jape";
export const isPortfolioHost = () => window.location.hostname.split(".")[0] === PORTFOLIO_SUBDOMAIN && window.location.hostname.split(".").length >= 3;

// Frontend mirror of the backend's extractSubdomain
export function getSubdomain() {
  const hostname = window.location.hostname;
  if (hostname === "localhost" || hostname.startsWith("127.0.0.1")) {
    return null;
  }
  const parts = hostname.split(".");
  if (parts.length < 3) return null;
  const sub = parts[0];
  if (sub === "www" || sub === PORTFOLIO_SUBDOMAIN) return null;
  return sub;
}

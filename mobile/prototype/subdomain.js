// Stands in for client/src/lib/getSubdomain.js
import { boot } from "./demo.js";
export const PORTFOLIO_SUBDOMAIN = "jape";
export const isPortfolioHost = () => false;
export const getSubdomain = () => boot.store || null;

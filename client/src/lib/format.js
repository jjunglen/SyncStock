import { sign } from "./currency.js";

// Numbers as the merchant's pages write them. Money is in the store's own
// currency (lib/currency.js).

// 1284 → "1,284"
export const count = (n) => Number(n || 0).toLocaleString();
// 12480 → "$12,480.00"
export const moneyExact = (n) =>
  `${sign()}${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// 215.5 → "$215.5", 12480.4 → "$12,480": cents only where they matter
export const moneyBrief = (n) => `${sign()}${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 0 : 2 })}`;
// 215.4 → "$215", nothing → "—"
export const moneyRounded = (n) => (n == null ? "—" : `${sign()}${Math.round(n).toLocaleString()}`);

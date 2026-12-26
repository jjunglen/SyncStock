import { useSyncExternalStore } from "react";

// The currency of the prices on this page: the store's own, from Shopify,
// never converted. US dollars read "$215"; every other currency leads with
// its code, "COP 100,000", because "$" also means pesos and other dollars.
// The server says which with every answer (X-Store-Currency, lib/api.js),
// so it's known before the first price is drawn. Kept in the browser for
// next time. The server's emails and alerts have the same rules (server
// utils/money.js).
const KEY = "syncstock_currency";
const read = () => {
  try {
    return localStorage.getItem(KEY) || "USD";
  } catch {
    return "USD"; // storage blocked, or no browser (prerender)
  }
};
let currency = read();
const listeners = new Set();
// Longer prices need more room (look/look.css)
const mark = () => {
  if (typeof document === "undefined") return;
  if (currency === "USD") delete document.documentElement.dataset.money;
  else document.documentElement.dataset.money = "long";
};
mark();

export const getCurrency = () => currency;
export const setCurrency = (code) => {
  if (!/^[A-Z]{3}$/.test(code || "") || code === currency) return;
  currency = code;
  mark();
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Storage blocked: asked again on the next visit
  }
  listeners.forEach((fn) => fn());
};
// main.jsx draws the site again when it changes: only ever on someone's
// first visit to a store that isn't in US dollars
export const useCurrency = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getCurrency,
    () => "USD",
  );

// In front of an amount: "$", or "COP " (never split across two lines)
export const sign = () => (currency === "USD" ? "$" : `${currency}\u00a0`);
// An amount as given for US dollars; with thousands commas for the rest
export const price = (n) => (currency === "USD" ? `$${n}` : sign() + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }));

// Price sliders and suggestions are made for US dollars. Where the same
// things cost thousands (100,000 pesos), their steps are this many times
// bigger: a round number near a US dollar's worth, not an exchange rate.
const STEPS = {
  JPY: 100, KRW: 1000, INR: 100, PHP: 50, THB: 50, TWD: 20, IDR: 10000, VND: 20000, HUF: 500, CZK: 20, ISK: 100,
  COP: 5000, CLP: 1000, ARS: 1000, CRC: 500, PYG: 5000, UYU: 50, DOP: 50, MXN: 20, GTQ: 10, HNL: 20, NIO: 50, JMD: 200,
  NGN: 1000, KES: 100, PKR: 200, EGP: 50, RUB: 100, TRY: 50, UAH: 50, ZAR: 20, SEK: 10, NOK: 10, DKK: 10, HKD: 10, CNY: 5, BRL: 5, PLN: 5, ILS: 5, PEN: 5,
};
export const steps = () => STEPS[currency] || 1;

import { createContext, useContext } from "react";
import { itemConditionLabel } from "../lib/alertOptions.js";
import api, { API_URL } from "../lib/api.js";
import { native, openOver } from "../lib/native.js";
import { showToast } from "../lib/toast.js";
import { price, sign } from "../lib/currency.js";

// Everything the screens share (Look.jsx fills it in)
export const LookContext = createContext(null);
export const useLook = () => useContext(LookContext);

export const condWord = (c) => (c === "pre_owned" ? "Pre-owned" : c === "brand_new" ? "New" : c === "either" ? "New or pre-owned" : "");
// On an item: "New", "PSA 10", "Near Mint". Nothing when the store doesn't say
export const condOf = (i) => (i.card ? itemConditionLabel({ condition: i.cond, grading_company: i.grading_company, grade: i.grade }) || "" : i.cond === "either" && String(i.kind).startsWith("a:") ? "" : condWord(i.cond));

// How the price sits against the market. off: 10% or more under (a hot
// deal); otherwise it's at it, or a little under (a good deal)
export const dealWords = (i) => {
  const under = Math.round(i.market - i.price);
  const against = i.marketFrom === "sales" ? "past sales" : "StockX";
  return under > 0 ? `${price(under)} under ${against}` : `Same as ${against}`;
};
export const money = (n) => `${sign()}${Number(n).toLocaleString("en-US")}`;

// Buy now: the store's own checkout for this pair, through the tracked link.
// alertId: the alert that brought them here, so the sale is credited to it
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const buyNow = async (item, alertId) => {
  const alert = ID.test(alertId || "") ? { alert_id: alertId } : null;
  const link = `${API_URL}/redirect?${new URLSearchParams({ inventory_id: item.id, ...alert })}`;
  if (!native()) return window.open(link, "_blank");
  // In the app, checkout opens in the phone's browser, which doesn't know
  // who they are: the link is asked for here first, where they're signed in
  try {
    const { url } = (await api.post("/redirect/cart", { inventory_ids: [item.id], buy_now: true, ...alert })).data.data;
    if (url) openOver(url);
    else showToast({ tone: "error", message: "That one just sold. Your alert stays on." });
  } catch {
    openOver(link); // looking around without an account
  }
};

// Fades a photo in. One shot wider than its frame fits whole, so a shoe
// never loses its toe or heel; the rest fill the frame.
export const showPhoto = (img) => {
  if (img.naturalWidth / img.naturalHeight > (img.clientWidth / img.clientHeight) * 0.94) img.classList.add("k-fit");
  img.classList.add("k-in");
};

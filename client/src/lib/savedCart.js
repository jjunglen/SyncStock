import { useEffect } from "react";
import api from "./api.js";
import { fillCart } from "./cart.js";
import { getSubdomain } from "./getSubdomain.js";

// At stores that email shoppers about their cart, a signed-in shopper's cart
// is also kept on the server (server cart.controller.js). Only a change made
// here is sent: a second device with an empty cart doesn't wipe it.
const KEY = `syncstock_cart_saved:${getSubdomain() || "local"}`;
const SETTLE_MS = 1500; // several added in a row are one change
const remember = (key) => {
  try {
    localStorage.setItem(KEY, key);
  } catch {
    // Storage blocked: sent again next time, which changes nothing
  }
};
const remembered = () => {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};

export function useSavedCart(on, cart) {
  const key = cart.map((i) => i.id).join(",");
  useEffect(() => {
    if (!on || key === remembered()) return undefined;
    const timer = setTimeout(() => {
      api.put("/cart", { inventory_ids: key ? key.split(",") : [] }).then(() => remember(key)).catch(() => {});
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [on, key]);
}

// From the email, on a device where the cart is empty
export const openSavedCart = async () => {
  try {
    const { items } = (await api.get("/cart")).data.data;
    if (!items.length) return;
    remember(items.map((i) => i.id).join(","));
    fillCart(items);
  } catch {
    // The cart just opens empty
  }
};

// What the reminders switch covers at this store, or null when it sends none
export const reminderNote = (store) => {
  const weekly = store?.reminder_emails;
  const followups = store?.followup_emails;
  if (weekly && followups) return "At most two emails a week: things you missed or might like, and things left in your cart or that you came back to";
  if (weekly) return "One email a week at most: things you missed that are still in stock, and new ones you might like";
  if (followups) return "One email a week at most, about something left in your cart or that you came back to";
  return null;
};

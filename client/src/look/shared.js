import { createContext, useContext } from "react";
import { API_URL } from "../lib/api.js";

// Everything the screens share (Look.jsx fills it in)
export const LookContext = createContext(null);
export const useLook = () => useContext(LookContext);

export const condWord = (c) => (c === "pre_owned" ? "Pre-owned" : c === "brand_new" ? "New" : c === "either" ? "New or pre-owned" : "");
export const money = (n) => `$${Number(n).toLocaleString("en-US")}`;

// Buy now: the store's own checkout for this pair, through the tracked link
export const buyNow = (item) => window.open(`${API_URL}/redirect?${new URLSearchParams({ inventory_id: item.id })}`, "_blank");

// Fades a photo in. One shot wider than its frame fits whole, so a shoe
// never loses its toe or heel; the rest fill the frame.
export const showPhoto = (img) => {
  if (img.naturalWidth / img.naturalHeight > (img.clientWidth / img.clientHeight) * 0.94) img.classList.add("k-fit");
  img.classList.add("k-in");
};

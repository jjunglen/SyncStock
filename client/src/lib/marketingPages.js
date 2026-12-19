import { USE_CASES } from "./useCases.js";
import { DEFAULT_DESCRIPTION } from "./pageMeta.js";

// Title and description of each public www page — set as the page opens
// (components/Seo.jsx) and written into the pre-built HTML
// (scripts/prerender.mjs)
export const MARKETING = {
  "/": {
    title: "SyncStock — Restock alerts for sneaker, streetwear and card stores",
    description: DEFAULT_DESCRIPTION,
  },
  "/pricing": {
    title: "Pricing — SyncStock",
    description: "Restock alerts for any Shopify store. Start free with 25 alert emails a month and unlimited shoppers, or get unlimited emails for $19 a month.",
  },
  "/privacy": { title: "Privacy Policy — SyncStock", description: "How SyncStock collects, uses and protects store and shopper data." },
  "/terms": { title: "Terms of Service — SyncStock", description: "The terms for using SyncStock as a store or a shopper." },
  "/cookies": { title: "Cookie Policy — SyncStock", description: "The cookies SyncStock uses and why." },
  "/about": {
    title: "About SyncStock — Built by a Sneaker Shop, for Sneaker Shops",
    description: "How SyncStock started on the floor of a Dallas sneaker shop, what we stand for, and the team behind it.",
  },
  "/support": {
    title: "Support — SyncStock",
    description: "Questions about SyncStock, a 30-minute walkthrough, or help with your store. A real person replies, usually within a day.",
  },
  "/stores": {
    title: "Joined Stores — Shop Restock Alerts on SyncStock",
    description: "Sneaker, streetwear and trading card stores on SyncStock. Pick a store, save your sizes, and get an alert the moment what you want is back.",
  },
  ...Object.fromEntries(USE_CASES.map((p) => [p.path, { title: p.title, description: p.description }])),
};

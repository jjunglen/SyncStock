// Why a store can't be connected to SyncStock, in words for the merchant.
// The server sends { code, message } (server channel.service.js); used by
// setup (ConnectProblem.jsx) and the channel page in Shopify (ChannelHome.jsx).
export const SUPPORT_EMAIL = "support@syncstock.io";

const PROBLEMS = {
  CURRENCY: {
    title: "SyncStock is US dollars only for now",
    after: "Shoppers would see the wrong prices, so your products can't show on SyncStock. Nothing new has been charged.",
  },
  MARKET: {
    title: "Add the United States in Shopify",
    text: "SyncStock is for stores that sell to shoppers in the United States, and yours doesn't yet, so your products can't show here. Nothing new has been charged.",
    steps: [
      "In your Shopify admin, open Markets.",
      "Add the United States to a market, and make sure that market is active.",
      "Come back here and try again.",
    ],
  },
};

export const connectProblem = ({ code, message }) => {
  const known = PROBLEMS[code];
  if (!known) return { title: "That didn't go through", text: `${message} Your site isn't live yet, and nothing new has been charged.` };
  return { title: known.title, text: known.text || `${message} ${known.after}`, steps: known.steps };
};

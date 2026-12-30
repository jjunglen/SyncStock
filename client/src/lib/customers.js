// How the merchant's pages describe a customer (the dashboard's Customers
// card and the Customers page)

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "Joined today", "Joined yesterday", "Joined Dec 4, 2026"
export const joinedLabel = (at) => {
  const date = new Date(at);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days <= 0) return "Joined today";
  if (days === 1) return "Joined yesterday";
  return `Joined ${date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
};

// Where they joined from (server utils/signupSource.js), when it's known
const SOURCES = { shopify_banner: "from your website", shopify_floating: "from your website", instore: "in store", app: "in the app" };
export const joinedFrom = (source) => SOURCES[source] || "";

export const joined = (c) => [joinedLabel(c.joined_at), joinedFrom(c.signup_source)].filter(Boolean).join(" ");

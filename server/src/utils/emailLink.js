const { signEmailLoginToken } = require("./jwt.js");
const { storeBaseUrl } = require("./storeUrl.js");

// Turns a link to a page on the store's site into a sign-in link for one
// shopper (GET /api/auth/email-link), so tapping it in an alert email
// opens the page already logged in. One token per email covers all of
// its links. Links anywhere else are left as they are.
// emailId: the AlertEmail row, so clicks count for that email
const signedLinker = (store, accountId, emailId = null) => {
  const base = storeBaseUrl(store);
  const token = signEmailLoginToken(accountId, store.id, emailId);
  return (url) => {
    if (typeof url !== "string" || !url.startsWith(base)) return url;
    const path = url.slice(base.length) || "/";
    return `${process.env.BACKEND_URL}/api/auth/email-link?t=${token}&to=${encodeURIComponent(path)}`;
  };
};

// "Buy now" in an alert email: the tracked link (redirect.controller.js)
// straight to the store's cart with that pair in it. The token says which
// shopper tapped it (and which email), without logging them in.
//   item: { inventory_id, alert_id }
const buyLinker = (store, accountId, emailId = null) => {
  const token = signEmailLoginToken(accountId, store.id, emailId);
  return (item) => {
    if (!item?.inventory_id) return null;
    const params = new URLSearchParams({ inventory_id: item.inventory_id, t: token });
    if (item.alert_id) params.set("alert_id", item.alert_id);
    return `${process.env.BACKEND_URL}/api/redirect?${params.toString()}`;
  };
};

module.exports = { signedLinker, buyLinker };

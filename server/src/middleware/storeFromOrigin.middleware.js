const { RESERVED_SUBDOMAINS } = require("../utils/subdomain.js");

// Which store a page is asking about, from the page's own address (the
// Origin a browser sends): laboratory.syncstock.io asks for "laboratory".
// A page used to say so in a header of its own, X-Store-Subdomain, and a
// header like that makes the browser ask permission first (a preflight),
// one more trip for every request. The header still counts when it's sent.
const STORE_PAGE = /^https:\/\/([a-z0-9-]+)\.syncstock\.io$/;

const storeFromOrigin = (req, res, next) => {
  if (!req.headers["x-store-subdomain"]) {
    const subdomain = STORE_PAGE.exec(req.headers.origin || "")?.[1];
    if (subdomain && !RESERVED_SUBDOMAINS.includes(subdomain)) req.headers["x-store-subdomain"] = subdomain;
  }
  next();
};

module.exports = { storeFromOrigin };

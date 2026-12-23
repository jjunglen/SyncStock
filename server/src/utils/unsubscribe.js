const jwt = require("jsonwebtoken");

// Signed, login-free link that turns off email alerts for one shopper at
// one store (their User membership). No expiry — the link in an old
// email must still work. Used for the List-Unsubscribe header (Gmail /
// Yahoo one-click) and the footer link.
const PURPOSE = "email-unsubscribe";

// list: "alerts" (every email from the store) or "reminders" (only the
// weekly reminder). Links from before lists existed have none: alerts.
const unsubscribeToken = (membershipId, list) =>
  jwt.sign({ uid: membershipId, purpose: PURPOSE, ...(list !== "alerts" && { list }) }, process.env.JWT_SECRET);

// { membershipId, list }, or null
const readUnsubscribeToken = (token) => {
  try {
    const decoded = jwt.verify(String(token || ""), process.env.JWT_SECRET);
    return decoded.purpose === PURPOSE ? { membershipId: decoded.uid, list: decoded.list || "alerts" } : null;
  } catch {
    return null;
  }
};

const unsubscribeUrl = (membershipId, list = "alerts") =>
  `${process.env.BACKEND_URL}/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken(membershipId, list))}`;

module.exports = { unsubscribeUrl, readUnsubscribeToken };

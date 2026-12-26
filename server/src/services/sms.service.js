require("dotenv").config();
const twilio = require("twilio");
const { storeBaseUrl } = require("../utils/storeUrl.js");
const { price } = require("../utils/money.js");

let client = null;

// Only initialize if credentials actually exist — same defensive
// pattern as passport.js, so a missing Twilio account can't crash
// the whole server on startup.
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  client = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN,
  );
} else {
  console.warn("Twilio not configured — SMS sending will be disabled");
}

// Throws when the text can't go, so nobody is told it did
const sendText = async (phoneNumber, body) => {
  if (!client) throw new Error("Twilio isn't set up on this server");
  await client.messages.create({
    to: phoneNumber,
    from: process.env.TWILIO_PHONE_NUMBER,
    body,
  });
};

// Plain characters only: one curly quote, long dash or emoji makes the
// whole text bill per 70 characters instead of 160
const plain = (text) => {
  const raw = String(text || "").trim();
  const cleaned = raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || raw;
};

const isPriceDrop = (item) =>
  item.compare_at_price && item.price &&
  parseFloat(item.price) < parseFloat(item.compare_at_price);

const dollars = (store, n) => price(store, parseFloat(n).toFixed(2).replace(/\.00$/, ""));

// What hit, in one line. in_size (digest.service.js) is set only when the
// item matched a size the shopper chose. Texts open with SyncStock, the
// business the number is registered to (Twilio checks), then name the store.
const headline = (items, store) => {
  const name = plain(items[0].product_name) || "An item you want";
  const inSize = items.every((i) => i.in_size) ? " in your size" : "";
  const at = ` at ${plain(store.name)}`;
  if (items.length === 1) {
    return isPriceDrop(items[0])
      ? `${name} dropped to ${dollars(store, items[0].price)}${inSize}${at}.`
      : `${name} is in stock${inSize}${at}.`;
  }
  if (items.some(isPriceDrop)) {
    return `${items.length} matches${inSize}${at}, like ${name}.`;
  }
  const noun = items.every((i) => i.category === "sneakers") ? "pairs" : "items";
  return `${items.length} new ${noun}${inSize}${at}, like ${name}.`;
};

const digestText = ({ store, items }) => {
  const link = `${storeBaseUrl(store)}/store/dashboard`.replace(/^https?:\/\//, "");
  return `SyncStock: ${headline(items, store)}\n\n${link}\n\nReply STOP to opt out`;
};

const welcomeText = (store) =>
  `SyncStock: You're set for text alerts${store ? ` from ${plain(store.name)}` : ""}. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`;

// The reply to HELP. Must stay what the toll-free registration says
// (Twilio's form, December 2026).
const HELP_TEXT =
  "SyncStock: You're receiving restock and price drop alerts you signed up for. For help, email hello@syncstock.io or visit syncstock.io/support. Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out.";

const sendVerificationCode = (phoneNumber, code) =>
  sendText(phoneNumber, `Your SyncStock verification code is ${code}. It expires in 10 minutes.`);

const sendDigestText = ({ phoneNumber, store, items }) =>
  sendText(phoneNumber, digestText({ store, items }));

// Sent once, right after a shopper verifies their number
const sendWelcomeText = ({ phoneNumber, store }) => sendText(phoneNumber, welcomeText(store));

module.exports = { sendVerificationCode, sendDigestText, sendWelcomeText, digestText, welcomeText, HELP_TEXT };

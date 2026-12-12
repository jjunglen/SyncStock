const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Google sign-in (phone app). The app signs in with Google's native SDK
// and sends the ID token here; it's a JWT signed with one of Google's
// public keys, published at GOOGLE_KEYS_URL (they rotate). Same idea as
// utils/appleSignIn.js.
const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const KEYS_TTL_MS = 6 * 60 * 60 * 1000;

let cachedKeys = null;
let cachedAt = 0;

const googleKeys = async ({ refresh = false } = {}) => {
  if (!refresh && cachedKeys && Date.now() - cachedAt < KEYS_TTL_MS) return cachedKeys;
  const resp = await fetch(GOOGLE_KEYS_URL);
  if (!resp.ok) throw new Error(`Google keys request failed (${resp.status})`);
  const { keys } = await resp.json();
  cachedKeys = keys || [];
  cachedAt = Date.now();
  return cachedKeys;
};

// The OAuth client ids the token may be issued to: the app's iOS (and
// later Android) clients in GOOGLE_APP_CLIENT_IDS, comma-separated, plus
// the website's GOOGLE_CLIENT_ID (the SDK's "server client id").
const allowedAudiences = () =>
  [process.env.GOOGLE_APP_CLIENT_IDS, process.env.GOOGLE_CLIENT_ID]
    .join(",")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

// The verified claims ({ sub, email, email_verified, name, picture, ... })
// or null
const verifyGoogleIdToken = async (token) => {
  const audience = allowedAudiences();
  if (!token || typeof token !== "string" || audience.length === 0) return null;

  const header = jwt.decode(token, { complete: true })?.header;
  if (!header?.kid) return null;

  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys({ refresh: true })).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
    const claims = jwt.verify(token, publicKey, {
      algorithms: ["RS256"],
      issuer: GOOGLE_ISSUERS,
      audience,
    });
    return claims?.sub ? claims : null;
  } catch {
    return null;
  }
};

module.exports = { verifyGoogleIdToken };

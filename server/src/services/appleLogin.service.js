const jwt = require("jsonwebtoken");
const { AppleLogin } = require("../models/index.js");
const { encrypt, decrypt } = require("../utils/encryption.js");

// Apple requires an app with Sign in with Apple to end that sign-in at Apple
// when the shopper deletes their account. That takes a refresh token, traded
// for the one-time code the app gets at sign-in.
//
// Needs, from Apple's developer site (Keys → a key with Sign in with Apple):
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 file's text)
// and APPLE_BUNDLE_ID. Without them this does nothing and sign-in still works.
const settings = () => {
  const env = (name) => (process.env[name] || "").trim();
  const s = {
    team: env("APPLE_TEAM_ID"),
    keyId: env("APPLE_KEY_ID"),
    key: env("APPLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    client: env("APPLE_BUNDLE_ID").split(",")[0].trim(),
  };
  return Object.values(s).every(Boolean) ? s : null;
};

const ask = async (s, path, fields) => {
  const secret = jwt.sign({}, s.key, {
    algorithm: "ES256",
    keyid: s.keyId,
    issuer: s.team,
    audience: "https://appleid.apple.com",
    subject: s.client,
    expiresIn: "5m",
  });
  const resp = await fetch(`https://appleid.apple.com/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: s.client, client_secret: secret, ...fields }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`Apple ${path} failed (${resp.status})`);
  return resp;
};

const rememberAppleLogin = async (accountId, code) => {
  const s = settings();
  if (!s || !code || typeof code !== "string" || code.length > 2000) return false;
  const body = await (await ask(s, "token", { grant_type: "authorization_code", code })).json();
  if (!body.refresh_token) return false;
  await AppleLogin.upsert({ account_id: accountId, refresh_token: encrypt(body.refresh_token) });
  return true;
};

// Never throws: the account is deleted here whatever Apple answers
const revokeAppleLogin = async (accountId) => {
  try {
    const s = settings();
    const row = s && (await AppleLogin.findByPk(accountId));
    if (!row) return false;
    await ask(s, "revoke", { token: decrypt(row.refresh_token), token_type_hint: "refresh_token" });
    return true;
  } catch (error) {
    console.error("Apple sign-in revoke error:", error.message);
    return false;
  }
};

module.exports = { rememberAppleLogin, revokeAppleLogin };

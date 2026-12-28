// Every TestFlight build runs on a fresh Mac, which has Apple make it a new
// development certificate. The key to it is gone with the Mac, and Apple
// allows only a couple, so the third build would fail. This revokes the
// leftovers first. Only development ones an API key made: never a person's
// own, and never the distribution one the App Store build is signed with.
//   KEY_FILE=key.p8 KEY_ID=… ISSUER=… node scripts/clear-certificates.mjs
import crypto from "node:crypto";
import fs from "node:fs";

const { KEY_FILE, KEY_ID, ISSUER, APPLE_API = "https://api.appstoreconnect.apple.com" } = process.env;
const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const body = `${part({ alg: "ES256", kid: KEY_ID, typ: "JWT" })}.${part({ iss: ISSUER, iat: now, exp: now + 600, aud: "appstoreconnect-v1" })}`;
const token = `${body}.${crypto.sign("sha256", Buffer.from(body), { key: fs.readFileSync(KEY_FILE, "utf8"), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;

const ask = async (method, path) => {
  const res = await fetch(APPLE_API + path, { method, headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Apple said ${res.status} to ${method} ${path.split("?")[0]}: ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
};

const isLeftover = ({ certificateType, displayName }) => ["DEVELOPMENT", "IOS_DEVELOPMENT"].includes(certificateType) && displayName === "Created via API";
const { data } = await ask("GET", "/v1/certificates?limit=200");
const leftovers = data.filter((c) => isLeftover(c.attributes));
for (const c of leftovers) await ask("DELETE", `/v1/certificates/${encodeURIComponent(c.id)}`);
console.log(`${data.length} certificates, ${leftovers.length} left over from earlier builds revoked`);

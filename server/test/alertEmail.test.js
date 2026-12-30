// node --test server/test
// The alert email: their alerts at the top, a line, then other new releases
const test = require("node:test");
const assert = require("node:assert");

Object.assign(process.env, { RESEND_API_KEY: "test", RESEND_FROM_EMAIL: "a@test.dev", JWT_SECRET: "test", BACKEND_URL: "https://api.example", FRONTEND_URL: "https://site.example" });
let sent = null;
const file = require.resolve("resend");
require.cache[file] = { id: file, filename: file, loaded: true, exports: { Resend: class { emails = { send: async (mail) => { sent = mail; return {}; } }; } } };
const { sendDigestEmail } = require("../src/services/email.service.js");

const item = (product_name, i) => ({ product_name, size: "10M/11.5W", price: "200", inventory_id: `i${i}`, shopify_url: `https://shop.example/${i}` });
const mail = async (alerts, sizes) => {
  await sendDigestEmail({ store: { id: "s", name: "Shop", subdomain: "shop" }, account: { id: "a", email: "sam@test.dev", full_name: "Sam" }, membershipId: "m", alerts, sizes });
  return sent;
};
const order = (text, words) => words.map((w) => text.indexOf(w));

test("both: alerts first, then a line, then the rest", async () => {
  const { html, text, subject } = await mail([item("Alert Shoe", 1)], [item("Other One", 2), item("Other Two", 3)]);
  assert.match(subject, /^Your size is back: Alert Shoe \+2 more$/);
  const body = html.slice(html.indexOf("</h1>"));
  const at = order(body, [">Your alerts<", ">Alert Shoe<", "border-top: 3px", ">Other new releases<", ">Other One<", ">Other Two<"]);
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? -1)), String(at));
  const plain = order(text, ["YOUR ALERTS", "Alert Shoe (", "--------", "OTHER NEW RELEASES", "Other One ("]);
  assert.ok(plain.every((n, i) => n > (plain[i - 1] ?? -1)), String(plain));
});

test("only one kind: no sections to tell apart", async () => {
  for (const [a, s] of [[[item("Alert Shoe", 1)], []], [[], [item("Other One", 2)]]]) {
    const { html, text } = await mail(a, s);
    assert.doesNotMatch(html, /Other new releases|>Your alerts<|border-top: 3px/);
    assert.doesNotMatch(text, /--------|OTHER NEW/);
  }
});

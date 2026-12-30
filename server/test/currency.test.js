const { test } = require("node:test");
const assert = require("node:assert");
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
process.env.RESEND_API_KEY = "re_test";
process.env.RESEND_FROM_EMAIL = "x@front.test";
process.env.FRONTEND_URL = "https://front.test";
process.env.JWT_SECRET ||= "test";
// Emails are caught here; none leave the computer
const sent = [];
const { Resend } = require("resend");
const real = new Resend("re_test");
Object.getPrototypeOf(real.emails).send = async (mail) => (sent.push(mail), { data: { id: "1" } });

const { price, sign } = require("../src/utils/money.js");
const { priceLine } = require("../src/utils/storyDetails.js");
const { digestText } = require("../src/services/sms.service.js");
const email = require("../src/services/email.service.js");
const sell = require("../src/services/sellEmails.service.js");

const us = { id: "1", name: "Shop", subdomain: "shop", currency: "USD" };
const co = { ...us, currency: "COP" };
const item = { product_name: "Dunk Low", size: "10M", price: "100000.00", compare_at_price: "150000.00", shopify_url: "https://x.test", buy_url: "https://x.test/buy" };
const account = { email: "a@x.test", full_name: "Sam", id: "9" };

test("US dollars are written as before; others lead with their code", () => {
  assert.equal(price(us, "245.00"), "$245.00");
  assert.equal(price({}, 90), "$90"); // from before the column
  assert.equal(price(co, "100000.00"), "COP 100,000");
  assert.equal(price({ currency: "CAD" }, "89.5"), "CAD 89.5");
  assert.equal(sign(co), "COP ");
});

test("stories", () => {
  assert.equal(priceLine([{ price: 90 }, { price: "110.00" }], us), "$90 - $110");
  assert.equal(priceLine([{ price: "165.50" }], us), "$165.50");
  assert.equal(priceLine([{ price: 90000 }, { price: 110000 }], co), "COP 90,000 - COP 110,000");
});

test("texts", () => {
  assert.match(digestText({ store: us, items: [{ ...item, price: "90.00" }] }), /dropped to \$90 at/);
  const pesos = digestText({ store: co, items: [item] });
  assert.match(pesos, /dropped to COP 100,000 at/);
  assert.doesNotMatch(pesos, /[^\x0a\x20-\x7e]/); // one odd character would bill as two texts
});

test("every shopper email", async () => {
  for (const [store, right, wrong] of [[us, "$100000.00", "COP"], [co, "COP 100,000", "$"]]) {
    sent.length = 0;
    await email.sendAlertEmail({ store, account, inventory: item });
    await email.sendPriceDropEmail({ store, account, inventory: item });
    await email.sendDigestEmail({ store, account, membershipId: "7", alerts: [{ ...item, alert_id: "1" }], sizes: [item] });
    await email.sendReminderEmail({ store, account, membershipId: "7", emailId: "8", missed: [item], picks: [item] });
    for (const kind of ["cart", "interest"]) await email.sendFollowupEmail({ store, account, membershipId: "7", emailId: "8", kind, items: [item], picks: [item] });
    await sell.offerSent(store, account, { items: [{ ...item, condition: "new", offer_price: "100000", offer_skipped: false }], payout_method: "cash" });
    assert.equal(sent.length, 7);
    for (const mail of sent) {
      const all = `${mail.subject} ${mail.html} ${mail.text || ""}`;
      assert.ok(all.includes(right.replace(/^\$100000\.00$/, mail.subject.includes("offer") ? "$100,000" : right)), `${mail.subject}: ${right}`);
      assert.ok(!all.includes(wrong), `${mail.subject}: has ${wrong}`);
    }
  }
});

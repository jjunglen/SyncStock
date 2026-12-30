require("dotenv").config();
const { Resend } = require("resend");
const { businessLine, renderEmail, productCard, itemRow, button, escapeHtml } = require("./emailLayout.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");
const { unsubscribeUrl } = require("../utils/unsubscribe.js");
const { logoUrl } = require("../utils/storeSettings.js");
const { price } = require("../utils/money.js");
const { signedLinker, buyLinker } = require("../utils/emailLink.js");

// A store's branding for its emails: its logo. Buttons are SyncStock
// brand orange for every store (services/emailLayout.js).
const brandFor = (store) => ({
  logoUrl: logoUrl(store),
});

let resend = null;

if (process.env.RESEND_API_KEY) {
  resend = new Resend(process.env.RESEND_API_KEY);
} else {
  console.warn(
    "Resend not configured — RESEND_API_KEY missing, email sending will be disabled",
  );
}

const greeting = (account) =>
  `Hi${account.full_name ? ` ${escapeHtml(account.full_name)}` : ""}`;

// "Size 10M/11.5W — $215"; trading cards have no size
const itemDetails = (store, item) =>
  [item.size && `Size ${item.size}`, item.price && price(store, item.price)]
    .filter(Boolean)
    .join(" — ");

const unsubscribeNote = (storeName) =>
  `You're getting this because you set alerts at ${escapeHtml(storeName)}. Change or turn off email alerts anytime in your profile.`;

const sendAlertEmail = async ({ store, account, inventory }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }

  const fromEmail =
    store.notification_from_email || process.env.RESEND_FROM_EMAIL;
  const fromName = store.name;
  await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    subject: `${inventory.product_name} is back in stock`,
    html: renderEmail({
      preheader: `${inventory.product_name} is back at ${fromName}`,
      heading: "It's back in stock.",
      intro: `${greeting(account)}, something you're tracking just came back at ${escapeHtml(fromName)}.`,
      bodyHtml: productCard({
        name: inventory.product_name,
        details: itemDetails(store, inventory),
        imageUrl: inventory.image_url,
        href: inventory.shopify_url,
      }),
      footer: unsubscribeNote(fromName),
    }),
  });
};

const sendPriceDropEmail = async ({ store, account, inventory }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }

  const fromEmail =
    store.notification_from_email || process.env.RESEND_FROM_EMAIL;
  const fromName = store.name;
  await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    subject: `${inventory.product_name} price drop`,
    html: renderEmail({
      preheader: `${inventory.product_name} dropped to ${price(store, inventory.price)}`,
      heading: "Price drop.",
      intro: `${greeting(account)}, something you're tracking just got cheaper at ${escapeHtml(fromName)}.`,
      bodyHtml: productCard({
        name: inventory.product_name,
        details: itemDetails(store, inventory),
        imageUrl: inventory.image_url,
        href: inventory.shopify_url,
      }),
      footer: unsubscribeNote(fromName),
    }),
  });
};

// Two kinds of match, each with its own wording:
//   alerts — items the shopper set an alert for (has an alert_id)
//   sizes  — anything new in their saved sizes, from the size-alerts
//            toggle (no alert behind it)
// A shopper gets ONE email per batch. With only one kind it uses that
// kind's wording; with both, one email in two sections: their alerts at
// the top, a line, then the other new releases.
//
// Written to read as a personal notification, not a sale flyer, so Gmail
// is less likely to file it under Promotions: a subject about THEIR
// item, compact rows instead of a photo grid, one main button, and a
// plain-text version.
const DIGEST_KINDS = {
  alerts: {
    section: "Your alerts",
    subjectLead: "Your size is back",
    heading: "Your size is back.",
    intro: (n) =>
      n === 1 ? "something you're tracking is available" : `${n} things you're tracking are available`,
    footer: (store) => `You set alerts at ${store}.`,
  },
  sizes: {
    section: "Other new releases",
    sectionNote: "New in your size",
    subjectLead: "In your size now",
    heading: "New in your size.",
    intro: (n) =>
      n === 1 ? "a new arrival just landed in your saved sizes" : `${n} new arrivals just landed in your saved sizes`,
    footer: (store) => `Size alerts are on at ${store}.`,
  },
};

// "Your size is back: Jordan 12 Retro Deep Royal Blue +11 more"
const digestSubject = (lead, items) => {
  const more = items.length > 1 ? ` +${items.length - 1} more` : "";
  return `${lead}: ${items[0].product_name}${more}`;
};

const rowsFor = (store, items) =>
  items
    .map((item) =>
      itemRow({
        name: item.product_name,
        details: itemDetails(store, item),
        imageUrl: item.image_url,
        href: item.shopify_url,
        buyHref: item.buy_url,
      }),
    )
    .join("");

const sectionTitle = (text) =>
  `<p class="ss-muted" style="margin: 24px 0 4px; font-size: 12px; font-weight: bold; letter-spacing: 0.08em; text-transform: uppercase; color: #a1a1a1;">${escapeHtml(text)}</p>`;

// A section of an alert email that has both kinds. Every one after the
// first starts with a line across, so their alerts stand apart.
const digestSection = ({ section, sectionNote }, isFirst) =>
  `<div class="ss-rule" style="${isFirst ? "margin: 0 0 4px;" : "margin: 32px 0 4px; padding-top: 24px; border-top: 3px solid #3f3f46;"}">` +
  `<h2 class="ss-text" style="margin: 0; font-size: 19px; line-height: 1.3; color: #fafafa;">${escapeHtml(section)}</h2>` +
  (sectionNote ? `<p class="ss-muted" style="margin: 2px 0 0; font-size: 13px; color: #a1a1a1;">${escapeHtml(sectionNote)}</p>` : "") +
  `</div>`;

const plainText = ({ store, greetingText, intro, parts, both, ctaHref, footer, unsubscribeHref }) =>
  [
    `${greetingText}, ${intro}`,
    "",
    ...parts.flatMap(([kind, items], i) => [
      ...(both ? [...(i ? ["--------", ""] : []), DIGEST_KINDS[kind].section.toUpperCase()] : []),
      ...items.map((i) => `- ${i.product_name} (${itemDetails(store, i)})\n  ${i.buy_url ? `Buy now: ${i.buy_url}\n  ` : ""}${i.shopify_url}`),
      "",
    ]),
    `See your matches: ${ctaHref}`,
    "",
    footer,
    `Unsubscribe from alert emails: ${unsubscribeHref}`,
    ...(businessLine() ? ["", businessLine()] : []),
  ].join("\n");

// emailId: the AlertEmail row the digest records once this is sent
const sendDigestEmail = async ({ store, account, membershipId, emailId = null, alerts: alertItems = [], sizes: sizeItems = [] }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }

  // Every link signs the shopper in when tapped (utils/emailLink.js)
  const signed = signedLinker(store, account.id, emailId);
  // "Buy now": straight to the store's cart, the click tracked
  const buy = buyLinker(store, account.id, emailId);
  const alerts = alertItems.map((i) => ({ ...i, shopify_url: signed(i.shopify_url), buy_url: buy(i) }));
  const sizes = sizeItems.map((i) => ({ ...i, shopify_url: signed(i.shopify_url), buy_url: buy(i) }));

  const fromEmail =
    store.notification_from_email || process.env.RESEND_FROM_EMAIL;
  const fromName = store.name;
  const storeHtml = escapeHtml(fromName);
  const parts = [
    ["alerts", alerts],
    ["sizes", sizes],
  ].filter(([, items]) => items.length > 0);
  if (parts.length === 0) return;

  const both = parts.length === 2;
  const brand = brandFor(store);
  const [firstKind] = parts[0];
  const first = DIGEST_KINDS[firstKind];
  const allItems = parts.flatMap(([, items]) => items);

  const introText = both
    ? `${DIGEST_KINDS.alerts.intro(alerts.length)} at ${fromName}, and ${DIGEST_KINDS.sizes.intro(sizes.length)}.`
    : `${first.intro(allItems.length)} at ${fromName}.`;
  const intro = both
    ? `${greeting(account)}, ${DIGEST_KINDS.alerts.intro(alerts.length)} at ${storeHtml}, and ${DIGEST_KINDS.sizes.intro(sizes.length)}.`
    : `${greeting(account)}, ${first.intro(allItems.length)} at ${storeHtml}.`;

  // One main button. One item: "Buy now" (its row has none), with a small
  // "View in SyncStock" beside it. Several: each row has Buy now, and the
  // button opens the dashboard.
  const single = allItems.length === 1 && allItems[0].buy_url ? allItems[0] : null;
  const ctaHref = allItems.length === 1 ? allItems[0].shopify_url : signed(`${storeBaseUrl(store)}/store/dashboard`);
  const rowsHtml = parts
    .map(([kind, items], i) => `${both ? digestSection(DIGEST_KINDS[kind], i === 0) : ""}${rowsFor(store, single ? items.map((i) => ({ ...i, buy_url: null })) : items)}`)
    .join("");
  const bodyHtml = single
    ? rowsHtml +
      `<div style="margin-top: 24px;">${button(single.buy_url, "Buy now", brand)}` +
      `<a href="${escapeHtml(single.shopify_url)}" class="ss-muted" style="margin-left: 16px; font-size: 14px; color: #a1a1a1; text-decoration: underline;">View in SyncStock</a></div>`
    : rowsHtml + `<div style="margin-top: 24px;">${button(ctaHref, allItems.length === 1 ? "View it" : "See your matches", brand)}</div>`;

  const footerText = `${parts.map(([kind]) => DIGEST_KINDS[kind].footer(fromName)).join(" ")} Manage alerts in your profile.`;
  const footer = `${parts.map(([kind]) => DIGEST_KINDS[kind].footer(storeHtml)).join(" ")} Manage alerts in your profile.`;
  const unsubscribeHref = unsubscribeUrl(membershipId);

  // Resend returns API failures instead of throwing — throw so the
  // digest service can requeue the items
  const { error } = await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    // Lead with the first kind's wording; "+N more" counts every item
    subject: digestSubject(first.subjectLead, allItems),
    html: renderEmail({
      preheader: introText,
      heading: first.heading,
      intro,
      bodyHtml,
      footer,
      unsubscribeHref,
      logoUrl: brand.logoUrl,
    }),
    text: plainText({
      store,
      greetingText: `Hi${account.full_name ? ` ${account.full_name}` : ""}`,
      intro: introText,
      parts,
      both,
      ctaHref,
      footer: footerText,
      unsubscribeHref,
    }),
    // One-click unsubscribe (RFC 8058) — expected by Gmail and Yahoo
    headers: {
      "List-Unsubscribe": `<${unsubscribeHref}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  if (error) throw new Error(error.message || "Digest email failed");
};

// "Dropping soon": a Coming soon item the shopper has an alert for drops
// in about an hour (dropReminder.service.js). when: "in about an hour".
// Throws on failure so the caller can log it.
const sendDropReminderEmail = async ({ store, account, membershipId, item, when, href }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }
  const signed = signedLinker(store, account.id, null);
  const link = signed(href);
  const fromEmail = store.notification_from_email || process.env.RESEND_FROM_EMAIL;
  const fromName = store.name;
  const brand = brandFor(store);
  const unsubscribeHref = unsubscribeUrl(membershipId);
  const details = item.sizes?.length ? `Sizes: ${item.sizes.join(", ")}` : "";
  const introText = `${item.name} drops ${when} at ${fromName}. You'll get your restock alert the moment it's in stock.`;
  const { error } = await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    subject: `Dropping soon: ${item.name}`,
    html: renderEmail({
      preheader: introText,
      heading: "Dropping soon.",
      intro: `${greeting(account)}, ${escapeHtml(item.name)} drops ${escapeHtml(when)} at ${escapeHtml(fromName)}. You'll get your restock alert the moment it's in stock.`,
      bodyHtml: productCard({ name: item.name, details, imageUrl: item.image_url, href: link, cta: "See it →", label: "Coming soon" }),
      footer: `${unsubscribeNote(fromName)}`,
      unsubscribeHref,
      logoUrl: brand.logoUrl,
    }),
    text: [`Hi${account.full_name ? ` ${account.full_name}` : ""},`, "", introText, details, "", link, "", `Unsubscribe: ${unsubscribeHref}`, ...(businessLine() ? ["", businessLine()] : [])]
      .join("\n"),
    headers: {
      "List-Unsubscribe": `<${unsubscribeHref}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  if (error) throw new Error(error.message || "Drop reminder email failed");
};

// The weekly reminder (reminderEmail.service.js): what they missed that's
// still in stock, and new things like what they track. Throws on failure.
const REMINDER = {
  missed: { section: "Still in stock", intro: (n) => (n === 1 ? "something we told you about is still in stock" : `${n} things we told you about are still in stock`) },
  picks: { section: "You might like", intro: (n) => (n === 1 ? "we found something new in your size" : `we found ${n} new things in your size`) },
};
const sendReminderEmail = async ({ store, account, membershipId, emailId, missed = [], picks = [] }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }
  const signed = signedLinker(store, account.id, emailId);
  const buy = buyLinker(store, account.id, emailId);
  const parts = [["missed", missed], ["picks", picks]]
    .filter(([, items]) => items.length)
    .map(([kind, items]) => [kind, items.map((i) => ({ ...i, shopify_url: signed(i.shopify_url), buy_url: buy(i) }))]);
  if (!parts.length) return;
  const all = parts.flatMap(([, items]) => items);
  const [firstKind] = parts[0];
  const brand = brandFor(store);
  const say = `${parts.map(([kind, items]) => REMINDER[kind].intro(items.length)).join(", and ")} at ${store.name}.`;
  const ctaHref = signed(`${storeBaseUrl(store)}/store/dashboard`);
  const unsubscribeHref = unsubscribeUrl(membershipId, "reminders");
  const note = `One reminder a week at most from ${store.name}. Unsubscribing stops these and keeps your alerts on.`;
  const { error } = await resend.emails.send({
    from: `${store.name} <${store.notification_from_email || process.env.RESEND_FROM_EMAIL}>`,
    to: account.email,
    subject: digestSubject(firstKind === "missed" ? "Still in stock" : "New in your size", all),
    html: renderEmail({
      preheader: say,
      heading: firstKind === "missed" ? "Still here for you." : "New in your size.",
      intro: `${greeting(account)}, ${escapeHtml(say)}`,
      bodyHtml:
        parts.map(([kind, items]) => `${sectionTitle(REMINDER[kind].section)}${rowsFor(store, items)}`).join("") +
        `<div style="margin-top: 24px;">${button(ctaHref, "See what's in stock", brand)}</div>`,
      footer: escapeHtml(note),
      unsubscribeHref,
      logoUrl: brand.logoUrl,
    }),
    text: [
      `Hi${account.full_name ? ` ${account.full_name}` : ""}, ${say}`,
      "",
      ...parts.flatMap(([kind, items]) => [
        REMINDER[kind].section.toUpperCase(),
        ...items.map((i) => `- ${i.product_name} (${itemDetails(store, i)})\n  Buy now: ${i.buy_url}\n  ${i.shopify_url}`),
        "",
      ]),
      `See what's in stock: ${ctaHref}`,
      "",
      note,
      `Unsubscribe from reminders: ${unsubscribeHref}`,
      ...(businessLine() ? ["", businessLine()] : []),
    ].join("\n"),
    headers: {
      "List-Unsubscribe": `<${unsubscribeHref}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  if (error) throw new Error(error.message || "Reminder email failed");
};

// "Still in your cart" and "still interested?" (followup.service.js).
// Throws on failure.
const FOLLOWUP = {
  cart: {
    subject: (items) => digestSubject("Still in your cart", items),
    heading: "Still in your cart.",
    say: (store, items) => `${items.length === 1 ? "the item you left in your cart is" : `the ${items.length} items you left in your cart are`} still in stock at ${store.name}. We can't hold ${items.length === 1 ? "it" : "them"}, so ${items.length === 1 ? "it" : "they"} could still sell.`,
    cta: "Back to your cart",
  },
  interest: {
    subject: (items) => `Still interested? ${items[0].product_name}`,
    heading: "Still interested?",
    say: (store, items) => `the ${items[0].product_name} you looked at is still in stock at ${store.name}.`,
    cta: "Take another look",
  },
};
const sendFollowupEmail = async ({ store, account, membershipId, emailId, kind, items: found, picks: more = [] }) => {
  if (!resend) throw new Error("Resend not configured");
  const signed = signedLinker(store, account.id, emailId);
  const buy = buyLinker(store, account.id, emailId);
  const linked = (i) => ({ ...i, shopify_url: signed(i.shopify_url), buy_url: buy(i) });
  const items = found.map(linked);
  const picks = more.map(linked);
  const words = FOLLOWUP[kind];
  const brand = brandFor(store);
  const say = words.say(store, items);
  const ctaHref = kind === "cart" ? signed(`${storeBaseUrl(store)}/store/dashboard?cart=open`) : items[0].shopify_url;
  const unsubscribeHref = unsubscribeUrl(membershipId, "reminders");
  const note = `You're getting this because ${kind === "cart" ? "you left something in your cart" : "you looked at this"} while signed in at ${store.name}. One like it a week at most. Unsubscribing stops reminders and keeps your alerts on.`;
  const cta = `<div style="margin-top: 24px;">${button(ctaHref, words.cta, brand)}</div>`;
  const { error } = await resend.emails.send({
    from: `${store.name} <${store.notification_from_email || process.env.RESEND_FROM_EMAIL}>`,
    to: account.email,
    subject: words.subject(items),
    html: renderEmail({
      preheader: say.charAt(0).toUpperCase() + say.slice(1),
      heading: words.heading,
      intro: `${greeting(account)}, ${escapeHtml(say)}`,
      bodyHtml: rowsFor(store, items) + cta + (picks.length ? `<div style="height: 8px;"></div>${sectionTitle("More in your size")}${rowsFor(store, picks)}` : ""),
      footer: escapeHtml(note),
      unsubscribeHref,
      logoUrl: brand.logoUrl,
    }),
    text: [
      `Hi${account.full_name ? ` ${account.full_name}` : ""}, ${say}`,
      "",
      ...items.map((i) => `- ${i.product_name} (${itemDetails(store, i)})\n  Buy now: ${i.buy_url}\n  ${i.shopify_url}`),
      "",
      `${words.cta}: ${ctaHref}`,
      "",
      ...(picks.length ? ["MORE IN YOUR SIZE", ...picks.map((i) => `- ${i.product_name} (${itemDetails(store, i)})\n  ${i.shopify_url}`), ""] : []),
      note,
      `Unsubscribe from reminders: ${unsubscribeHref}`,
      ...(businessLine() ? ["", businessLine()] : []),
    ].join("\n"),
    headers: {
      "List-Unsubscribe": `<${unsubscribeHref}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  if (error) throw new Error(error.message || "Cart or interest email failed");
};

const sendPasswordResetEmail = async ({
  store,
  account,
  resetUrl,
  googleOnly,
}) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }

  const fromName = store?.name || "SyncStock";
  const fromEmail =
    store?.notification_from_email || process.env.RESEND_FROM_EMAIL;
  const ignoreNote = "If you didn't request this, you can safely ignore this email.";

  if (googleOnly) {
    await resend.emails.send({
      from: `${fromName} <${fromEmail}>`,
      to: account.email,
      subject: `Password reset requested`,
      html: renderEmail({
        preheader: "Your account signs in with Google",
        heading: "Password reset requested",
        intro: `${greeting(account)}, someone asked to reset the password for this email, but your account uses Google sign-in and has no password. Just continue signing in with Google.`,
        footer: ignoreNote,
      }),
    });
    return;
  }

  await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    subject: `Reset your password`,
    html: renderEmail({
      preheader: "This link expires in 1 hour",
      heading: "Reset your password",
      intro: `${greeting(account)}, use the button below to choose a new password. This link expires in 1 hour.`,
      bodyHtml: button(resetUrl, "Reset password", brandFor(store)),
      logoUrl: brandFor(store).logoUrl,
      footer: ignoreNote,
    }),
  });
};

// Sent right after an email/password signup. Merchants get SyncStock
// branding; shoppers get the store they signed up with.
const sendVerificationEmail = async ({ store, account, verifyUrl, merchant = false }) => {
  if (!resend) {
    console.warn("Skipping email - Resend not configured");
    return;
  }
  const fromName = merchant ? "SyncStock" : store?.name || "SyncStock";
  const fromEmail = (!merchant && store?.notification_from_email) || process.env.RESEND_FROM_EMAIL;
  const where = merchant ? "SyncStock" : escapeHtml(fromName);

  const { error } = await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: account.email,
    subject: "Verify your email",
    html: renderEmail({
      preheader: "Confirm your email to finish signing up",
      heading: "Verify your email",
      intro: `${greeting(account)}, confirm this is your email to finish setting up your ${where} account. This link expires in 24 hours.`,
      bodyHtml: button(verifyUrl, "Verify email", merchant ? null : brandFor(store)),
      logoUrl: merchant ? null : brandFor(store).logoUrl,
      footer: "If you didn't sign up, you can ignore this email.",
    }),
    text: `Confirm this is your email to finish setting up your ${merchant ? "SyncStock" : fromName} account:
${verifyUrl}

This link expires in 24 hours. If you didn't sign up, you can ignore this email.`,
  });
  if (error) throw new Error(error.message || "Verification email failed");
};

// A plain send for one-off emails built elsewhere (weekly report)
// attachments: optional [{ filename, content: Buffer }]
const sendStoreEmail = async ({ fromName, to, subject, html, text, attachments }) => {
  if (!resend) {
    console.warn(`Skipping email (Resend not configured): ${subject}`);
    return;
  }
  const { error } = await resend.emails.send({
    from: `${fromName} <${process.env.RESEND_FROM_EMAIL}>`,
    to,
    subject,
    html,
    text,
    ...(attachments?.length && { attachments }),
  });
  if (error) throw new Error(error.message || "Email failed");
};

// Internal notices for the SyncStock team (e.g. Shopify data requests).
// Plain text, to OPS_EMAIL (default support@syncstock.io).
//   replyTo — answering the email goes there (e.g. the merchant who asked)
const sendOpsEmail = async ({ subject, text, html, replyTo }) => {
  if (!resend) {
    console.warn(`Skipping ops email (Resend not configured): ${subject}`);
    return;
  }
  const { error } = await resend.emails.send({
    from: `SyncStock <${process.env.RESEND_FROM_EMAIL}>`,
    to: process.env.OPS_EMAIL || "support@syncstock.io",
    subject,
    text,
    ...(html && { html }),
    ...(replyTo && { replyTo }),
  });
  if (error) throw new Error(error.message || "Ops email failed");
};

// A store installed, reinstalled or uninstalled SyncStock: a heads-up to
// the team (OPS_EMAIL), so a new merchant is never missed. Shopify itself
// doesn't email per install. Never fails the install or webhook.
//   event — "installed" | "reinstalled" | "uninstalled"
//   test  — a sample from the platform admin page: "[TEST]" in the
//           subject, and a failure is thrown so the page can show it
const sendStoreEventEmail = async (event, store, { test = false } = {}) => {
  const titles = { installed: "New store installed SyncStock", reinstalled: "Store reinstalled SyncStock", uninstalled: "Store uninstalled SyncStock" };
  const site = process.env.FRONTEND_URL || "https://syncstock.io";
  const title = `${test ? "[TEST] " : ""}${titles[event] || event}: ${store.name}`;
  const status = `${store.status}${store.onboarding_step && store.onboarding_step !== "complete" ? ` (setup step: ${store.onboarding_step})` : ""}`;
  const note = event === "uninstalled"
    ? "Their data stays for 48 hours (until Shopify's shop/redact), so a reinstall picks up where they were."
    : "A good moment to reach out and offer a walkthrough.";
  // [label, value, link?]: the link makes the value clickable in the HTML part
  const rows = [
    ["Shopify store", store.shopify_domain, `https://${store.shopify_domain}`],
    store.storefront_url && ["Storefront", store.storefront_url, store.storefront_url],
    ["SyncStock page", `https://${store.subdomain}.syncstock.io`, `https://${store.subdomain}.syncstock.io`],
    ["Status", status],
    ["App", store.shopify_app || "custom"],
    ["When", new Date().toUTCString()],
  ].filter(Boolean);
  const platform = `${site}/platform`;
  const text = [
    title,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    note,
    `Platform admin: ${platform}`,
  ].join("\n");
  const link = (href, label) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
  const html = [
    `<div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #111;">`,
    `<p style="font-size: 16px; font-weight: bold;">${escapeHtml(title)}</p>`,
    `<p>${rows.map(([label, value, href]) => `${escapeHtml(label)}: ${href ? link(href, value) : escapeHtml(value)}`).join("<br>")}</p>`,
    `<p>${escapeHtml(note)}</p>`,
    `<p>Platform admin: ${link(platform, platform)}</p>`,
    `</div>`,
  ].join("");
  try {
    await sendOpsEmail({ subject: title, text, html });
  } catch (error) {
    console.error(`Store ${event} email failed for ${store.shopify_domain}:`, error.message);
    if (test) throw error;
  }
};

module.exports = {
  sendStoreEmail,
  sendOpsEmail,
  sendStoreEventEmail,
  sendVerificationEmail,
  sendAlertEmail,
  sendPriceDropEmail,
  sendDigestEmail,
  sendDropReminderEmail,
  sendReminderEmail,
  sendFollowupEmail,
  sendPasswordResetEmail,
};

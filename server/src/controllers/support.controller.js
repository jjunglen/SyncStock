const { sendOpsEmail } = require("../services/email.service.js");

// What a merchant can ask about (pages/dashboard/HelpPage.jsx shows the same list)
const TOPICS = {
  walkthrough: "Book a walkthrough",
  setup: "Getting set up",
  alerts: "Alerts and notifications",
  inventory: "Shopify sync and inventory",
  billing: "Billing and plans",
  bug: "Something isn't working",
  idea: "Feature idea",
  other: "Something else",
};

// A line for a subject or a label: no line breaks, kept short
const oneLine = (s, max = 120) => String(s || "").replace(/[\r\n]+/g, " ").trim().slice(0, max);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The message, or a reason it can't be sent. A walkthrough request can be
// just the times that suit them.
const checkMessage = (message, walkthrough) => {
  const body = String(message || "").trim();
  if (body.length > 5000) return { error: "Keep it under 5,000 characters" };
  if (!walkthrough && body.length < 10) return { error: "Tell us a little more (at least 10 characters)" };
  return { body };
};

const walkthroughLines = (times) => [
  "Wants a walkthrough (about 15 minutes, by video call).",
  `Times that suit them: ${oneLine(times, 300) || "(not given)"}`,
  "Reply with a time and a call link to book it.",
  "",
];

// POST /api/store/support — a question from the merchant dashboard,
// emailed to the team (OPS_EMAIL). Replying to it answers the merchant.
const submitSupportRequest = async (req, res) => {
  try {
    const { topic, subject, message, page, times } = req.body || {};
    const topicLabel = TOPICS[topic];
    if (!topicLabel) return res.status(400).json({ success: false, message: "Pick a topic" });
    const walkthrough = topic === "walkthrough";
    if (walkthrough && !oneLine(times)) {
      return res.status(400).json({ success: false, message: "Add a few days and times that suit you" });
    }
    const { body, error } = checkMessage(message, walkthrough);
    if (error) return res.status(400).json({ success: false, message: error });

    const store = req.store;
    const account = req.account;
    const site = process.env.FRONTEND_URL || "https://syncstock.io";
    const title = oneLine(subject) || topicLabel;

    const text = [
      `${topicLabel}: ${title}`,
      "",
      ...(walkthrough ? walkthroughLines(times) : []),
      body,
      "",
      "—",
      `From: ${account.full_name || "(no name)"} <${account.email}>`,
      `Store: ${store.name} (id ${store.id})`,
      store.subdomain && `Store site: ${store.subdomain}.syncstock.io`,
      store.shopify_domain && `Shopify: ${store.shopify_domain}`,
      `Plan: ${store.plan || "none"}${store.billing_status ? ` (${store.billing_status})` : ""}`,
      page && `Sent from: ${site}${oneLine(page, 200)}`,
      "",
      "Reply to this email to answer them.",
    ].filter((l) => typeof l === "string").join("\n");

    await sendOpsEmail({
      subject: `[Support] ${topicLabel} — ${oneLine(store.name, 60)}: ${oneLine(title, 80)}`,
      text,
      replyTo: account.email,
    });

    console.log(`Support request from store ${store.id} (${topic})`);
    return res.status(200).json({ success: true, data: { email: account.email } });
  } catch (error) {
    console.error("Support request error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Couldn't send your request. Please email support@syncstock.io instead.",
    });
  }
};

// Why someone wrote in from syncstock.io/support (pages/SupportPage.jsx)
const CONTACT_TOPICS = {
  question: "Question before signing up",
  walkthrough: "Walkthrough request",
  store: "Help with their store",
  billing: "Billing",
  other: "Something else",
};

// POST /api/contact — from syncstock.io/support, from someone who may not
// have an account yet. Emailed to the team; replying answers them.
//   topic: a CONTACT_TOPICS key
//   website: a hidden field people never see — bots fill it in
const submitContact = async (req, res) => {
  try {
    const { topic, name, email, store, message, times, website } = req.body || {};
    // A bot: say it worked, send nothing
    if (website) return res.status(200).json({ success: true });

    const label = CONTACT_TOPICS[topic];
    if (!label) return res.status(400).json({ success: false, message: "Pick what you need help with" });
    const walkthrough = topic === "walkthrough";
    const cleanEmail = oneLine(email, 200).toLowerCase();
    if (!oneLine(name)) return res.status(400).json({ success: false, message: "Add your name" });
    if (!EMAIL_RE.test(cleanEmail)) return res.status(400).json({ success: false, message: "Enter a valid email" });
    if (walkthrough && !oneLine(times)) {
      return res.status(400).json({ success: false, message: "Add a few days and times that suit you" });
    }
    const { body, error } = checkMessage(message, walkthrough);
    if (error) return res.status(400).json({ success: false, message: error });

    const text = [
      `${label} from the website`,
      "",
      ...(walkthrough ? walkthroughLines(times) : []),
      body || "(no message)",
      "",
      "—",
      `From: ${oneLine(name)} <${cleanEmail}>`,
      oneLine(store) && `Store: ${oneLine(store, 200)}`,
      "",
      "Reply to this email to answer them.",
    ].filter((l) => typeof l === "string").join("\n");

    await sendOpsEmail({
      subject: `[Website] ${label} — ${oneLine(name, 60)}${oneLine(store) ? ` (${oneLine(store, 60)})` : ""}`,
      text,
      replyTo: cleanEmail,
    });

    console.log(`Website contact (${topic})`);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Website contact error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Couldn't send. Please email support@syncstock.io instead.",
    });
  }
};

module.exports = { submitSupportRequest, submitContact, TOPICS };

const { sendStoreEmail } = require("./email.service.js");
const { renderEmail, button, escapeHtml } = require("./emailLayout.js");
const { storeBaseUrl } = require("../utils/storeUrl.js");

// Emails for bulk offers (bulkOffer.controller.js). Never throw: a failed
// email is logged and the request carries on.

const money = (n) => `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const offersLink = (store) => `${storeBaseUrl(store)}/store/dashboard?tab=offers`;

// To the buyer: the store accepted their offer
const offerAccepted = async (store, account, listing, amount) => {
  try {
    if (!account?.email) return;
    const link = offersLink(store);
    await sendStoreEmail({
      fromName: store.name,
      to: account.email,
      subject: `${store.name} accepted your offer: ${money(amount)}`,
      html: renderEmail({
        preheader: `${money(amount)} for ${listing.title}`,
        heading: `Your offer of ${money(amount)} was accepted.`,
        intro: `${escapeHtml(store.name)} accepted your offer on ${escapeHtml(listing.title)}. They'll be in touch about payment and pickup.`,
        bodyHtml: `<p style="margin: 20px 0 0;">${button(link, "See your accepted offers")}</p>`,
        footer: `You're getting this because you're a bulk buyer at ${escapeHtml(store.name)}.`,
      }),
      text: `${store.name} accepted your offer of ${money(amount)} on ${listing.title}. See it: ${link}`,
    });
  } catch (error) {
    console.error("Bulk email (accepted) failed:", error.message);
  }
};

module.exports = { offerAccepted };

// A store's prices are in its own Shopify currency (Store.currency), never
// converted. US dollars read "$215"; every other currency leads with its
// code, "COP 100,000", because "$" also means pesos and other dollars.
// The shopper site has the same rules (client lib/currency.js).
const currencyOf = (store) => store?.currency || "USD";

// In front of an amount: "$" or "COP "
const sign = (store) => (currencyOf(store) === "USD" ? "$" : `${currencyOf(store)} `);

// An amount as given for US dollars ("$245.00" stays that way); grouped,
// without empty cents, for the rest
const price = (store, amount) =>
  currencyOf(store) === "USD" ? `$${amount}` : sign(store) + Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 });

module.exports = { currencyOf, sign, price };

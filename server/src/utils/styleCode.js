// A shoe's style code ("IX0206-001"), however a store writes it
const styleKey = (sku) => {
  const key = String(sku || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return key.length >= 6 && /\d{3}/.test(key) ? key : null;
};
const sameStyle = (a, b) => styleKey(a) !== null && styleKey(a) === styleKey(b);

module.exports = { styleKey, sameStyle };

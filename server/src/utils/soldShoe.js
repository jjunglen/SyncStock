const { isGeneric } = require("./skuMatch.js");

// Is this uploaded sale a shoe shoppers can search for? The sheet has
// clothing and quick notes in it too ("SUP TEE", "Fire Red 4"), with nothing
// saying which. Kept apart from the database so it can be tested.
const SHOE_SIZE = /^\s*\d{1,2}(\.5)?\s*[MWYCK]?\s*(\/\s*\d{1,2}(\.5)?\s*[MWYCK]?\s*)?$/i;
const NOT_SHOES = /\b(socks?|hats?|caps?|beanies?|decks?|tees?|shirts?|hoodies?|shorts?|pants?|jeans?|denim short|jackets?|jerseys?|cards?|stickers?|bags?|kits?)\b/i;

// known: its name is from a shoe line we know ("Jordan 4", "Dunk")
const soldShoe = ({ name, style_code, size }, known) => {
  if (known && style_code) return true;
  // One of the two is missing: only with a shoe's size and a full name
  return (known || !!style_code) && SHOE_SIZE.test(size || "") && !isGeneric(name) && !NOT_SHOES.test(name);
};

module.exports = { soldShoe };

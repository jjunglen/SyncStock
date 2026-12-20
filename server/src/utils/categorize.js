const { shopifyCategoryOf, mainFromShopify, groupFromWords } = require("./departments.js");

// Decides which dashboard category a Shopify product belongs to.
// Fields are checked most-reliable first — product type, then tags, then
// title — and the first keyword hit wins. Anything else goes to "other"
// (the merchant names it: "Snowboards", "Jewelry"…) unless it looks like
// a sneaker: Copyt's "10 - Brand New" variants, men's/women's shoe sizes,
// or a sneaker brand or model in the name.

const CATEGORIES = ["sneakers", "clothing", "trading_cards", "other"];

const KEYWORDS = {
  trading_cards: [
    "trading card", "trading cards", "card", "cards", "tcg", "pokemon",
    "pokémon", "yu-gi-oh", "yugioh", "magic the gathering", "mtg", "psa",
    "bgs", "cgc", "sgc", "slab", "booster", "sports card",
  ],
  clothing: [
    "apparel", "clothing", "shirt", "t-shirt", "tee", "tees", "hoodie",
    "sweatshirt", "crewneck", "sweater", "jacket", "coat", "vest", "pants",
    "jeans", "shorts", "joggers", "sweatpants", "hat", "cap", "beanie",
    "socks", "jersey", "polo", "outerwear", "headwear", "cardigan",
    "fleece", "tank", "windbreaker", "accessories",
    "accessory",
  ],
  sneakers: ["sneaker", "sneakers", "shoe", "shoes", "footwear", "trainer", "slide", "boot"],
};

// Letter sizes, plus the long forms Shopify stores often use
const CLOTHING_SIZE_ALIASES = {
  xxs: "XXS", xs: "XS", s: "S", m: "M", l: "L", xl: "XL", xxl: "XXL", xxxl: "XXXL",
  "x-small": "XS", small: "S", medium: "M", large: "L", "x-large": "XL",
  "xx-large": "XXL", "xxx-large": "XXXL", "2xl": "XXL", "3xl": "XXXL",
  "one size": "OS", os: "OS",
};

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matchers = Object.fromEntries(
  Object.entries(KEYWORDS).map(([category, words]) => [
    category,
    new RegExp(`\\b(${words.map(escape).join("|")})\\b`, "i"),
  ]),
);

const categoryFromText = (text) => {
  if (!text) return null;
  for (const category of ["trading_cards", "clothing", "sneakers"]) {
    if (matchers[category].test(text)) return category;
  }
  return null;
};

// Aisles whose words settle it (utils/departments.js)
const NOT_WORN = new Set(["Holiday", "Lighting", "Bath", "Storage", "Furniture", "Bedroom", "Kitchen", "Decor", "Watches", "Jewelry", "Makeup", "Skin care", "Hair care", "Fragrance"]);
// A "Tiki Mugs Tee" is a tee. Only things that hold clothes still win over
// these: a coat hook, a sweater storage bag
const GARMENT = /\b(tees?|t-?shirts?|shirts?|hoodies?|sweatshirts?|crewnecks?|sweaters?|jackets?|coats?|vests?|pants|jeans|shorts|joggers|sweatpants|jerseys?|polos?|cardigans?|socks?|beanies?|caps?|hats?)\b/i;
const HOLDS_CLOTHES = new Set(["Storage", "Bath", "Furniture"]);
const isNotWorn = (text) => {
  const group = groupFromWords(text);
  return NOT_WORN.has(group) && (!GARMENT.test(text) || HOLDS_CLOTHES.has(group));
};

const GIFT_CARD = /\bgift ?cards?\b/i;

// Sneakers with no "shoe" keyword anywhere (most sneaker stores just use
// the model name: "Jordan 4 Retro Bred")
const SNEAKER_NAMES =
  /\b(nike|jordan|air max|air force|dunk|yeezy|adidas|new balance|asics|puma|reebok|vans|converse|salomon|hoka|ugg|crocs|timberland|birkenstock|balenciaga|kobe|lebron|foamposite|sacai|travis scott|fear of god|clarks|mschf|onitsuka|mizuno|saucony|bape sta|retro (?:high|low|mid|og)|samba|gazelle|spezial|superstar|ultraboost|nmd|9060|990v\d|2002r|1906r?|gel-\w+)\b/i;
const COPYT_VARIANT = /^\S+\s+-\s+(brand new|pre-owned)/i;
const MEN_WOMEN_SIZE = /\d\s*M\s*\/\s*\d/i;

// Variants named the way sneaker stores name them, whatever the product
// ("One Size - Brand New" on a rug): filed exactly as before
const RESALE_VARIANT = / - (brand new|pre-owned)/i;
const fromResaleStore = (product) =>
  (product.variants || []).some((v) => RESALE_VARIANT.test(v.title || "") || MEN_WOMEN_SIZE.test(v.title || ""));

// "Off-White" is a sneaker brand, but in a title it's mostly a color (a
// vase): it only counts as the vendor
const looksLikeSneaker = (product) => {
  const variantTitles = (product.variants || []).map((v) => v.title || "");
  if (variantTitles.some((t) => COPYT_VARIANT.test(t) || MEN_WOMEN_SIZE.test(t))) return true;
  if (/^\s*off-white\b/i.test(product.vendor || "")) return true;
  return SNEAKER_NAMES.test(`${product.title || ""} ${product.vendor || ""}`);
};

// product: a Shopify product (REST/webhook shape). Returns null for
// products that shouldn't be listed at all (gift cards).
const categorizeProduct = (product) => {
  if (product.gift_card || GIFT_CARD.test(product.product_type || "") || GIFT_CARD.test(product.title || "")) {
    return null;
  }

  const tags = Array.isArray(product.tags) ? product.tags.join(", ") : product.tags;
  // A product type the merchant set ("Snowboard", "Jewelry") outranks
  // loose tags — Shopify's sample snowboards are tagged "Accessory", which
  // would otherwise file them under clothing. Blank types still use tags.
  const typeSet = !!String(product.product_type || "").trim();

  // Unless its sizes say it's a sneaker store's pair or piece:
  if (!fromResaleStore(product)) {
    // Shopify's own category for it, when it has one
    const fromShopify = mainFromShopify(shopifyCategoryOf(product));
    if (fromShopify) return fromShopify;
    // Things named for what they hold aren't that: a shoe rack, a hat
    // hook, a coat hanger. A type the merchant set decides first.
    const about = typeSet && categoryFromText(product.product_type) ? product.product_type : product.title;
    if (isNotWorn(about)) return "other";
  }

  const fromText =
    categoryFromText(product.product_type) ||
    (typeSet ? null : categoryFromText(tags)) ||
    categoryFromText(product.title);
  if (fromText) return fromText;

  // No keywords: variants titled S/M/L... are clothing
  const firstSize = (product.variants?.[0]?.title || "").split(" - ")[0].trim().toLowerCase();
  if (CLOTHING_SIZE_ALIASES[firstSize]) return "clothing";

  return looksLikeSneaker(product) ? "sneakers" : "other";
};

// Sizes are category-specific: clothing sizes are normalized to letters,
// and trading cards have no size (Shopify's lone variant is "Default Title")
const normalizeSize = (size, category) => {
  if (!size || size === "Default Title") return null;
  if (category === "trading_cards") return null;
  // "Other": the size exactly as the store wrote it (ring 7, 158cm, 32x30)
  if (category === "other") return size.trim() || null;
  if (category === "clothing") {
    return CLOTHING_SIZE_ALIASES[size.trim().toLowerCase()] || size;
  }
  return size;
};

module.exports = { CATEGORIES, categorizeProduct, normalizeSize };

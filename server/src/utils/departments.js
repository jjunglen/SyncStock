// Smart categories: the aisle a product sits in ("Kitchen", "Lighting",
// "Watches"), for stores that aren't all sneakers and clothing. Worked out
// from the first of these that gives an answer:
//   1. shopify  the product's category in Shopify's own standard list
//   2. type     the product type the merchant typed in Shopify
//   3. collection  a collection of the store's with a name we know
//   4. name     words in the product's name
// Nothing fits: null, and the product is listed under "More".
//
// Saved with each product in Inventory.attributes ({ group, group_from,
// shopify_category, product_type, collections }), so it needs no column of its own.

// Shopify's standard list, by the start of the full name. The longest
// match wins, so "Home & Garden > Decor" beats "Home & Garden".
const SHOPIFY_GROUPS = {
  "Animals & Pet Supplies": "Pets",
  "Apparel & Accessories > Jewelry": "Jewelry",
  "Apparel & Accessories > Jewelry > Watches": "Watches",
  "Apparel & Accessories > Jewelry > Watch Accessories": "Watches",
  "Apparel & Accessories > Handbags, Wallets & Cases": "Bags",
  "Arts & Entertainment > Hobbies & Creative Arts": "Arts & crafts",
  "Arts & Entertainment > Hobbies & Creative Arts > Musical Instruments": "Music",
  "Arts & Entertainment > Hobbies & Creative Arts > Collectibles": "Collectibles",
  "Arts & Entertainment > Party & Celebration": "Party",
  "Baby & Toddler": "Baby",
  "Business & Industrial": "Business",
  "Cameras & Optics": "Cameras",
  Electronics: "Electronics",
  "Electronics > Video Game Consoles": "Games",
  "Food, Beverages & Tobacco": "Food & drink",
  Furniture: "Furniture",
  Hardware: "Hardware",
  "Health & Beauty": "Health & beauty",
  "Health & Beauty > Personal Care > Cosmetics": "Beauty",
  "Health & Beauty > Personal Care > Cosmetics > Makeup": "Makeup",
  "Health & Beauty > Personal Care > Cosmetics > Skin Care": "Skin care",
  "Health & Beauty > Personal Care > Cosmetics > Perfumes & Colognes": "Fragrance",
  "Health & Beauty > Personal Care > Hair Care": "Hair care",
  "Home & Garden": "Home",
  "Home & Garden > Bathroom Accessories": "Bath",
  "Home & Garden > Decor": "Decor",
  "Home & Garden > Decor > Seasonal & Holiday Decorations": "Holiday",
  "Home & Garden > Household Supplies": "Household",
  "Home & Garden > Household Supplies > Storage & Organization": "Storage",
  "Home & Garden > Kitchen & Dining": "Kitchen",
  "Home & Garden > Lawn & Garden": "Garden",
  "Home & Garden > Lighting": "Lighting",
  "Home & Garden > Linens & Bedding": "Linens",
  "Home & Garden > Linens & Bedding > Bedding": "Bedroom",
  "Home & Garden > Linens & Bedding > Table Linens": "Kitchen",
  "Home & Garden > Linens & Bedding > Towels": "Bath",
  "Home & Garden > Plants": "Plants",
  "Luggage & Bags": "Bags",
  Media: "Books & media",
  "Office Supplies": "Office",
  "Sporting Goods": "Sports",
  "Toys & Games": "Toys & games",
  "Vehicles & Parts": "Auto",
};
const SHOPIFY_PATHS = Object.keys(SHOPIFY_GROUPS).sort((a, b) => b.length - a.length);

// Says nothing about the product
const NOT_A_CATEGORY = /^(uncategorized|product add-ons|bundles|gift cards|services|software)\b/i;

// Shopify's category, however it arrives: the sync's { fullName } or a
// webhook's { full_name }
const shopifyCategoryOf = (product) => {
  const c = product?.category;
  const full = typeof c === "string" ? c : c?.full_name || c?.fullName;
  const text = String(full || "").trim();
  return text && !NOT_A_CATEGORY.test(text) ? text : null;
};

const under = (full, path) => full === path || full.startsWith(`${path} > `);

const groupFromShopify = (full) => {
  if (!full) return null;
  const path = SHOPIFY_PATHS.find((p) => under(full, p));
  return path ? SHOPIFY_GROUPS[path] : null;
};

// SyncStock's own four categories, from Shopify's
const mainFromShopify = (full) => {
  if (!full) return null;
  if (under(full, "Apparel & Accessories > Shoes")) return "sneakers";
  if (under(full, "Apparel & Accessories > Clothing") || under(full, "Apparel & Accessories > Clothing Accessories")) return "clothing";
  if (full === "Apparel & Accessories") return null; // too broad to say
  if (/> Collectible Trading Cards(\s|$)/.test(full)) return "trading_cards";
  return "other";
};

// Words in a name or product type, most telling first
const WORDS = [
  ["Holiday", /\b(christmas|xmas|ornaments?|halloween|easter|advent|stockings?|garlands?|wreaths?)\b/i],
  ["Bath", /\b(bath(room)?|towels?|shower|toilet|soap (dish|dispenser)|robe hooks?|toothbrush(es)?)\b/i],
  // A holder for something is storage, whatever it holds
  ["Storage", /\b(organi[sz]ers?|hampers?|hangers?|racks?|storage (bags?|box(es)?|bins?|containers?|baskets?|cabinets?))\b/i],
  ["Watches", /\b(watch(es)?|chronograph|timepieces?)\b/i],
  ["Lighting", /\b(lamps?|lampshades?|chandeliers?|sconces?|lanterns?|lighting|(pendant|ceiling|string|floor|table|wall|ring|night) ?lights?|light fixtures?)\b/i],
  ["Kitchen", /\b(napkin rings?|table ?(cloths?|runners?|linens?)|placemats?|napkins?)\b/i],
  ["Jewelry", /\b(jewell?ery|earrings?|necklaces?|bracelets?|bangles?|brooch(es)?|anklets?|engagement rings?|wedding bands?|(gold|silver|diamond|gemstone|signet|stacking) rings?)\b/i],
  ["Makeup", /\b(makeup|lip ?sticks?|lip ?gloss|lip (liner|and|balm|oil)|mascara|eye ?liners?|eye ?shadows?|eye pencils?|concealer|blush|bronzer)\b/i],
  ["Skin care", /\b(skin ?care|serums?|moisturi[sz]ers?|cleansers?|sunscreen|body (lotion|butter|scrub|oil))\b/i],
  ["Hair care", /\b(shampoos?|conditioners?|hair ?(oil|mask|brush|care|dryer))\b/i],
  ["Fragrance", /\b(perfumes?|colognes?|eau de)\b/i],
  ["Storage", /\b(storage|organi[sz]ers?|baskets?|hampers?|bins?|racks?|hooks?|hangers?|dividers?|shel(f|ves|ving)|shoe cabinets?|caddy|crates?)\b/i],
  ["Bags", /\b(tote|duffel|duffle|back ?packs?|hand ?bags?|purses?|wallets?|cross ?body|chest bag|luggage|suitcases?|(canvas|sports|gym|travel|beach|shoulder) bags?)\b/i],
  ["Furniture", /\b(furniture|sofas?|couch(es)?|(arm)?chairs?|tables?|desks?|dressers?|nightstands?|book ?cases?|sideboards?|buffets?|stools?|bench(es)?|ottomans?|poufs?|consoles?|tv stands?|cabinets?|headboards?|wardrobes?|(loft|bunk|panel|platform|canopy|storage) beds?|bed ?frames?|(drawer|of drawers|blanket) chests?|chests? of drawers|drawer chest|bedroom sets?)\b/i],
  ["Bedroom", /\b(bedding|sheets?|duvets?|pillow ?(cases?|shams?)?s?|quilts?|comforters?|mattress(es)?|futons?|blankets?|throws?|coverlets?|bedspreads?)\b/i],
  ["Kitchen", /\b(kitchen|jars?|mugs?|cups?|teapots?|kettles?|plates?|platters?|bowls?|dish(es)?|canisters?|crocks?|ladles?|bread boards?|ice buckets?|champagne|shot glass(es)?|bar glass(es)?|drinking glass(es)?|flutes?|dinnerware|flatware|cutlery|utensils?|spoons?|forks?|knife|knives|tongs|cutting boards?|serving|servers?|pantry|spices?|tureens?|gravy|coupes?|glassware|wine|decanters?|pitchers?|carafes?|cookware|pans?|pots?|bakeware|aprons?|trays?|coffee|tea)\b/i],
  ["Decor", /\b(decor|decorations?|vases?|mirrors?|rugs?|candles?|candle ?(holders?|sticks?)|wall art|paintings?|(art|framed|canvas|wall) prints?|posters?|clocks?|curtains?|drapes?|cushions?|figurines?|sculptures?|statues?|planters?|picture frames?|artificial (plants?|flowers?|trees?))\b/i],
  ["Garden", /\b(garden|patio|outdoor|lawn|bbq|grill)\b/i],
  ["Pets", /\b(dogs?|cats?|pets?|puppy|kitten|aquarium)\b/i],
  ["Baby", /\b(baby|babies|infant|stroller|crib|nursery|diapers?)\b/i],
  ["Toys & games", /\b(toys?|puzzles?|board games?|plush|dolls?|figures?|lego)\b/i],
  ["Sports", /\b(snowboards?|skis?|ski wax|surfboards?|skateboards?|bicycles?|bikes?|fishing|golf|yoga|dumbbells?|camping|tents?)\b/i],
  ["Electronics", /\b(headphones?|earbuds?|speakers?|chargers?|phone cases?|laptops?|tablets?|keyboards?|usb|bluetooth|cameras?)\b/i],
  ["Books & media", /\b(books?|novels?|vinyl|records?|magazines?)\b/i],
  ["Office", /\b(stationery|notebooks?|planners?|pens?|journals?|file cabinets?)\b/i],
  ["Food & drink", /\b(chocolates?|candy|snacks?|honey|sauces?|spreads?|syrups?|juices?)\b/i],
];

const groupFromWords = (text) => {
  const t = String(text || "").trim();
  if (!t) return null;
  // What it is comes before what it's for or comes with: "Loft Bed With
  // Stairs And Storage" is a bed
  const head = t.split(/\s+(?:with|for|featuring|includes?)\s+|\s[–—|-]\s|\s*[|,(]\s*/i)[0];
  for (const part of head && head !== t ? [head, t] : [t]) {
    const hit = WORDS.find(([, re]) => re.test(part));
    if (hit) return hit[0];
  }
  return null;
};

// Collections are named for sales and seasons as often as for products, so
// one counts only when its name is a category we know
const groupFromCollections = (titles) => {
  for (const title of titles || []) {
    const hit = groupFromWords(title);
    if (hit) return hit;
  }
  return null;
};

// "SNOWBOARDS" / "ring lights" → "Snowboards" / "Ring lights"
const tidy = (text) => {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : null;
};
const MAX_GROUP_LENGTH = 30;

// product: a Shopify product (REST, webhook or sync shape)
// → { group, from }, or { group: null, from: null }
const departmentOf = (product) => {
  const shopify = groupFromShopify(shopifyCategoryOf(product));
  if (shopify) return { group: shopify, from: "shopify" };

  const type = String(product?.product_type || "").trim();
  if (type) {
    const known = groupFromWords(type);
    if (known) return { group: known, from: "type" };
  }
  const collection = groupFromCollections(product?.collection_titles);
  if (collection) return { group: collection, from: "collection" };

  const name = groupFromWords(product?.title);
  if (name) return { group: name, from: "name" };

  // The merchant's own word for it, when it isn't one we know
  if (type && type.length <= MAX_GROUP_LENGTH) return { group: tidy(type), from: "type" };
  return { group: null, from: null };
};

// What's saved with each of the product's rows. Sneakers, clothing and
// cards already have their own tabs, so they get no aisle.
const departmentFields = (product, category) => {
  const { group, from } = category === "other" ? departmentOf(product) : { group: null, from: null };
  return {
    group,
    group_from: from,
    shopify_category: shopifyCategoryOf(product),
    product_type: String(product?.product_type || "").trim() || null,
    collections: (product?.collection_titles || []).slice(0, 5),
  };
};

// Shopify's product webhooks may come without the category and never name
// the collections: those are filled in from what's saved with the product,
// so an edit can't move it to another aisle.
const withSaved = (product, saved) => ({
  ...product,
  ...(product.category === undefined && saved?.shopify_category && { category: { full_name: saved.shopify_category } }),
  ...(product.collection_titles === undefined && { collection_titles: saved?.collections || [] }),
});

// The aisles a store shows, biggest first. One with only a product or two
// isn't worth a button: those are listed under "More", as is anything
// nothing fits. groups: one entry per product
const MIN_IN_GROUP = 3;
const MORE = "More";
const aislesOf = (groups) => {
  const count = new Map();
  for (const g of groups) if (g) count.set(g, (count.get(g) || 0) + 1);
  const shown = [...count].filter(([, n]) => n >= MIN_IN_GROUP).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rest = groups.length - shown.reduce((sum, [, n]) => sum + n, 0);
  return [...shown, ...(rest > 0 ? [[MORE, rest]] : [])].map(([name, n]) => ({ name, count: n }));
};

module.exports = {
  shopifyCategoryOf,
  mainFromShopify,
  groupFromWords,
  departmentOf,
  departmentFields,
  withSaved,
  aislesOf,
  MORE,
};

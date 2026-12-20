// node --test server/test
const test = require("node:test");
const assert = require("node:assert");
const { categorizeProduct } = require("../src/utils/categorize.js");
const { departmentOf, departmentFields, withSaved, aislesOf } = require("../src/utils/departments.js");
const { readVariant, conditionFromText } = require("../src/utils/variantDetails.js");

const p = (title, more = {}) => ({ title, variants: [{ title: "Default Title" }], ...more });
const shopify = (full_name) => ({ category: { full_name } });

test("everyday words don't make a thing pre-owned or new", () => {
  for (const t of [
    "Can be used in any room",
    "Make full use of the space. It can also be used as a bench.",
    "Keeps towels feeling like new",
    "Airtight sealed lid for coffee",
    "Not for use with worn cables",
    "Rated 9/10 by customers",
    "Fountain pen with a fine nib",
    "Made from deadstock linen",
  ]) assert.equal(conditionFromText(t, "other"), null, t);
});

test("said as a condition, it still counts", () => {
  for (const t of ["Condition: Used", "Gently used, no box", "Pre-owned", "Lamp (used)", "Used. Small scratch.", "Preloved bag", "Used condition", "second-hand", "Great vase. Worn once for a shoot"]) assert.equal(conditionFromText(t, "other"), "pre_owned", t);
  for (const t of ["Brand new in box", "Factory sealed", "Condition: New", "New with tags"]) assert.equal(conditionFromText(t, "other"), "brand_new", t);
});

test("sneaker stores' shorthand still works for sneakers", () => {
  assert.equal(conditionFromText("VNDS 9.5/10, og all", "sneakers"), "pre_owned");
  assert.equal(conditionFromText("Deadstock with box", "sneakers"), "brand_new");
  assert.equal(conditionFromText("Never worn", "sneakers"), "brand_new");
  const v = (title, option_values = []) => readVariant({ title: "Jordan 4", handle: "jordan-4", variants: [] }, { title, option_values }, "sneakers");
  assert.deepEqual([v("9.5M/11W - Brand New").size, v("9.5M/11W - Brand New").condition], ["9.5M/11W", "brand_new"]);
  assert.equal(v("9M/10.5W - Pre-Owned").condition, "pre_owned");
  assert.equal(v("10", [{ name: "Size", value: "10" }, { name: "Condition", value: "Used" }]).condition, "pre_owned");
});

test("a sneaker store's products are filed as before", () => {
  const pair = (t) => p(t, { variants: [{ title: "9M/10.5W - Brand New" }], ...shopify("Sporting Goods") });
  for (const t of ["Jordan 4 Retro Bred", "Nike SB Dunk Low", "Off-White Odsy 1000"]) assert.equal(categorizeProduct(pair(t)), "sneakers", t);
  assert.equal(categorizeProduct(p("Supreme Box Logo Hoodie", { variants: [{ title: "L - Brand New" }] })), "clothing");
  assert.equal(categorizeProduct(p("Nike Dunk Low Panda")), "sneakers");
  assert.equal(categorizeProduct(p("Air Jordan 1 Retro High OG")), "sneakers");
  assert.equal(categorizeProduct(p("Essentials Tee", { variants: [{ title: "M" }] })), "clothing");
  assert.equal(categorizeProduct(p("Charizard PSA 10 Pokemon card")), "trading_cards");
  assert.equal(categorizeProduct(p("$50 Gift Card")), null);
  for (const t of ["Kith Hawaii Tiki Mugs Vintage Tee", "Supreme Candle Button Up Shirt", "Denim Tears The Cotton Wreath Shorts"]) assert.equal(categorizeProduct(p(t)), "clothing", t);
  // A rug the Lab lists its own way stays where it is
  const rug = { product_type: "Apparel", variants: [{ title: "One Size - Brand New" }] };
  assert.equal(categorizeProduct(p("Fragment Designs Rug", rug)), "clothing");
});

test("things for the home aren't shoes or clothes", () => {
  for (const t of ["Off-White Sculptural Ceramic Vase with Petal Opening", "Black Robe Hook Wall Hook Towel Hook", "Shoe Cabinet with Rattan Doors", "Velvet Coat Hangers 50 Pack", "Retro Table Lamp"]) assert.equal(categorizeProduct(p(t)), "other", t);
  assert.equal(categorizeProduct(p("iDesign Stackable Pantry Bin", { tags: "accessories" })), "other");
});

test("Shopify's own category comes first", () => {
  assert.equal(categorizeProduct(p("The Classic", shopify("Apparel & Accessories > Shoes > Sneakers"))), "sneakers");
  assert.equal(categorizeProduct(p("The Classic", shopify("Apparel & Accessories > Clothing > Pants"))), "clothing");
  const group = (full) => departmentOf(p("The Classic", shopify(full))).group;
  assert.equal(group("Home & Garden > Kitchen & Dining > Tableware > Mugs"), "Kitchen");
  assert.equal(group("Home & Garden > Linens & Bedding > Towels > Bath Towels & Washcloths"), "Bath");
  assert.equal(group("Home & Garden > Something New"), "Home");
  assert.equal(group("Apparel & Accessories > Jewelry > Watches"), "Watches");
  assert.equal(group("Uncategorized"), null);
});

test("then the type, the collection, the name, the merchant's own word", () => {
  assert.deepEqual(departmentOf(p("Wabi", { product_type: "Table Lamp" })), { group: "Lighting", from: "type" });
  assert.deepEqual(departmentOf(p("Wabi", { collection_titles: ["Best sellers", "Bathroom"] })), { group: "Bath", from: "collection" });
  assert.deepEqual(departmentOf(p("Rustic Coffee Mug")), { group: "Kitchen", from: "name" });
  assert.deepEqual(departmentOf(p("Zed 9", { product_type: "GUITAR PEDALS" })), { group: "Guitar pedals", from: "type" });
  assert.deepEqual(departmentOf(p("Zed 9")), { group: null, from: null });
  assert.equal(departmentOf(p("Loft Bed With Stairs And Storage")).group, "Furniture");
});

test("an edit without the category keeps the product where it was", () => {
  const saved = departmentFields({ ...p("Zed 9"), ...shopify("Home & Garden > Lighting > Lamps"), collection_titles: ["New in"] }, "other");
  assert.equal(saved.group, "Lighting");
  const again = withSaved(p("Zed 9"), saved);
  assert.equal(departmentFields(again, categorizeProduct(again)).group, "Lighting");
  assert.deepEqual(again.collection_titles, ["New in"]);
  // Taken off in Shopify: goes
  assert.equal(departmentOf(withSaved({ ...p("Zed 9"), category: null }, saved)).group, null);
});

test("small aisles go under More", () => {
  assert.deepEqual(aislesOf(["Bath", "Bath", "Bath", "Pets", null]), [{ name: "Bath", count: 3 }, { name: "More", count: 2 }]);
});

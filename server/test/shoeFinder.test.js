// node --test server/test
// "Search any shoe" on Alerts, the way people type it
const test = require("node:test");
const assert = require("node:assert");
const { makeIndex, findShoes, queryWords } = require("../src/utils/shoeFinder.js");

const index = makeIndex([
  { name: "Jordan 4 Retro Travis Scott Cactus Jack", sku: "308497-406", sold: 15 },
  { name: "Jordan 4 Retro Bred Reimagined", sku: "FV5029-006", sold: 9 },
  { name: "Jordan 4 Retro Black Cat (2025)", sku: "FV5029-010", sold: 4 },
  { name: "Jordan 11 Retro Bred (2019)", sku: "378037-061" },
  { name: "Jordan 14 Retro Black Toe", sku: "487471-160" },
  { name: "Jordan 1 Low OG Travis Scott Mocha" },
  { name: "Nike Dunk Low Panda" },
  { name: "Nike Kobe 6 Protro Grinch" },
  { name: "adidas Yeezy Boost 350 V2 Zebra" },
  { name: "New Balance 990v4 Grey" },
  { name: "Nike Air Force 1 Low '07 White" },
]);
const first = (q) => findShoes(index, q).items[0]?.name;

test("the searches people actually type", () => {
  for (const [q, name] of [
    ["jordan 4 travis", "Jordan 4 Retro Travis Scott Cactus Jack"],
    ["jordn 4 travs", "Jordan 4 Retro Travis Scott Cactus Jack"],
    ["travis 4s", "Jordan 4 Retro Travis Scott Cactus Jack"],
    ["aj4 bred", "Jordan 4 Retro Bred Reimagined"],
    ["bred 4s", "Jordan 4 Retro Bred Reimagined"],
    ["nike jordan 4 black cat size 10", "Jordan 4 Retro Black Cat (2025)"],
    ["blak cat", "Jordan 4 Retro Black Cat (2025)"],
    ["panda dunks", "Nike Dunk Low Panda"],
    ["kobe grinch", "Nike Kobe 6 Protro Grinch"],
    ["grich kobes", "Nike Kobe 6 Protro Grinch"],
    ["yezy zebra", "adidas Yeezy Boost 350 V2 Zebra"],
    ["350s zeb", "adidas Yeezy Boost 350 V2 Zebra"],
    ["new balence 990 gray", "New Balance 990v4 Grey"],
    ["990", "New Balance 990v4 Grey"],
    ["af1 white", "Nike Air Force 1 Low '07 White"],
    ["fv5029 006", "Jordan 4 Retro Bred Reimagined"],
  ]) assert.equal(first(q), name, q);
});

test("a number means that number", () => {
  assert.ok(findShoes(index, "jordan 4").items.every((i) => i.name.startsWith("Jordan 4 ")));
  assert.deepEqual(findShoes(index, "jordan 1").items.map((i) => i.name), ["Jordan 1 Low OG Travis Scott Mocha"]);
  assert.deepEqual(findShoes(index, "jordan 5").items, []);
});

test("it says what it understood", () => {
  const fixed = findShoes(index, "jordn 4 brd");
  assert.deepEqual([fixed.text, fixed.changed], ["jordan 4 bred", true]);
  // Half typed isn't a typo, and a shoe nobody has had is left as typed
  assert.deepEqual([findShoes(index, "jordan 4 trav").text, findShoes(index, "jordan 4 trav").changed], ["jordan 4 trav", false]);
  assert.equal(findShoes(index, "salomon xt-6").text, "salomon xt 6");
  // One word that isn't there: the rest still finds something, marked close
  const close = findShoes(index, "jordan 4 bred qqqqqqq");
  assert.equal(close.close, true);
  assert.equal(close.items[0].name, "Jordan 4 Retro Bred Reimagined");
});

test("a listing's own typo doesn't hide the real thing, and adult sizes come first", () => {
  const more = makeIndex([
    { name: "Jordan 1 Travs Scott" }, ...Array.from({ length: 12 }, (_, i) => ({ name: `Jordan 4 Travis Scott ${2000 + i}` })),
    { name: "Jordan 5 Grape (GS)", sold: 50 }, { name: "Jordan 5 Grape" }, { name: "Jordan 11 Gamma Blue" }, { name: "Game Royal Tee" }, { name: "Game Day" },
  ]);
  const found = findShoes(more, "jordan 4 travs");
  assert.deepEqual([found.text, found.changed, found.close, found.items.length], ["jordan 4 travis", true, false, 12]);
  assert.equal(findShoes(more, "jordan 5 grape").items[0].name, "Jordan 5 Grape");
  assert.equal(findShoes(more, "jordan 5 grape gs").items[0].name, "Jordan 5 Grape (GS)");
  assert.equal(findShoes(more, "gama blue").text, "gamma blue");
});

test("odd input", () => {
  for (const q of ["", " ", "???", "size 10", "the", ".", "constructor", "4", "'".repeat(90), undefined]) assert.ok(Array.isArray(findShoes(index, q).items), String(q));
  assert.deepEqual(queryWords("Womens Nike Shoes"), ["nike"]);
});

test("\"air max 95\" is a shoe, not a price, and a number finds its versions", () => {
  const more = makeIndex([
    { name: "Nike Air Max 95 Neon" }, { name: "Nike Air Max 1 Patta" }, { name: "Nike Air Zoom Tempo" }, { name: "New Balance 990", line: true },
    { name: "New Balance 990v4 Navy" }, { name: "New Balance 2002R Sea Salt" }, { name: "New Balance 2002", line: true }, { name: "Salomon XT-6 Koi" }, { name: "Timberland 6 Inch Boot" },
  ]);
  const all = (q) => findShoes(more, q).items.map((i) => i.name);
  assert.deepEqual(all("air max 95"), ["Nike Air Max 95 Neon"]);
  assert.deepEqual(all("airmax 95 max 200"), ["Nike Air Max 95 Neon"]);
  assert.ok(all("new balence 990").includes("New Balance 990v4 Navy"));
  assert.ok(all("nb 2002").includes("New Balance 2002R Sea Salt"));
  assert.ok(findShoes(more, "nb 200").close);
  assert.deepEqual(all("xt6"), ["Salomon XT-6 Koi"]);
  assert.deepEqual(all("timbs"), ["Timberland 6 Inch Boot"]);
});

test("uploaded sales: every real shoe can be searched, clothing and notes can't", () => {
  const { soldShoe } = require("../src/utils/soldShoe.js");
  const sold = (name, style_code, size) => ({ name, style_code, size });
  assert.ok(soldShoe(sold("Jordan 4 Retro Bred (2019)", "308497-060", ""), true));
  assert.ok(soldShoe(sold("NikeCraft Mars Yard Shoe 3.0 Tom Sachs Space Camp", "HQ1234-100", "9"), false));
  assert.ok(soldShoe(sold("Jordan 1 Low SE Craft Inside Out Tech Grey", null, "10M/11.5W"), true));
  assert.ok(!soldShoe(sold("Fire Red 4", null, "9"), false));
  assert.ok(!soldShoe(sold("Laboratory Spin Logo Socks White", "LAB-SOCK-1", "10"), false));
  assert.ok(!soldShoe(sold("Chrome Hearts Miami Art Basel Tee", "CH123456", "L"), false));
  assert.ok(!soldShoe(sold("Boston Red Sox World Series Hat Blue", null, "7"), false));
});

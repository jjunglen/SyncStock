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

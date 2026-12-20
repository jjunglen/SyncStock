const test = require("node:test");
const assert = require("node:assert");
const { bestSellers, soldOut, urlKeyOf } = require("../src/services/wanted.service.js");

const sale = (name, style_code) => ({ name, style_code });
const row = (product_name, sku, available, size = "10M/11.5W") => ({ product_name, sku, available, size });

test("popular: sold 3 or more, most first, under the store's own name", () => {
  const sales = [...Array(3).fill(sale("Jordan 4 Bred", "FV5029-006")), ...Array(5).fill(sale("Jordan 5 Wolf Grey", "DD0587 002")), ...Array(2).fill(sale("Rare one", "AA1111-111"))];
  const list = bestSellers(sales, [row("Jordan 4 Retro Bred Reimagined", "FV5029006", 0)]);
  assert.deepStrictEqual(list.map((x) => x.name), ["Jordan 5 Wolf Grey", "Jordan 4 Retro Bred Reimagined"]);
});

test("popular: nothing that's in stock, by style code or by name", () => {
  const sales = [...Array(4).fill(sale("Jordan 4 Bred", "FV5029-006")), ...Array(4).fill(sale("Jordan 5 Wolf Grey", "DD0587-002"))];
  assert.deepStrictEqual(bestSellers(sales, [row("Anything", "FV5029-006", 1), row("Jordan 5 Wolf Grey", "", 2)]), []);
});

test("popular: sales without a real style code are left out", () => {
  assert.deepStrictEqual(bestSellers(Array(9).fill(sale("BAPE TEE", "TEE")), []), []);
});

test("sold out: only when no listing with that name is in stock", () => {
  const list = soldOut([row("Lamp", "", 0, "Small"), row("lamp ", "", 1, "Large"), row("Rug", "", 0, "2x3"), row("Rug", "", 0, "5x7")]);
  assert.strictEqual(list.length, 1);
  assert.deepStrictEqual(list[0].map((r) => r.size), ["2x3", "5x7"]);
});

test("a name as StockX writes it in an address", () => {
  assert.strictEqual(urlKeyOf("Jordan 4 Retro Flight Club (Women's) & Co."), "jordan-4-retro-flight-club-womens-and-co");
});

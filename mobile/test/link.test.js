import { test } from "node:test";
import assert from "node:assert/strict";
import { readStoreLink, safePath, storeUrl } from "../src/link.js";

test("a store, however its address arrives", () => {
  for (const [typed, want] of [
    ["laboratory", { store: "laboratory", to: "/" }],
    ["  Laboratory ", { store: "laboratory", to: "/" }],
    ["laboratory.syncstock.io", { store: "laboratory", to: "/" }],
    ["https://laboratory.syncstock.io/p/jordan-1?size=9.5M", { store: "laboratory", to: "/p/jordan-1?size=9.5M" }],
    ["https://api.syncstock.io/api/store/qr/home-neat-home", { store: "home-neat-home", to: "/" }],
    ["https://laboratory.syncstock.io/store/signup?from=instore", { store: "laboratory", to: "/" }],
  ]) assert.deepEqual(readStoreLink(typed), want, typed);
});

test("anything else is not a store", () => {
  for (const bad of ["", null, "www", "https://www.syncstock.io/", "https://api.syncstock.io/api/x", "https://syncstock.io", "https://evil.com/laboratory.syncstock.io", "https://laboratory.syncstock.io.evil.com", "https://a.b.syncstock.io", "javascript:alert(1)", "two words", "-x", "wifi:T:WPA;S:shop;;"]) assert.equal(readStoreLink(bad), null, String(bad));
});

test("only pages on the store's own site", () => {
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "", undefined, "/store/login?redirect=/x"]) assert.equal(safePath(bad), "/");
  assert.equal(storeUrl("lab", "/browse?size=9"), "https://lab.syncstock.io/browse?size=9&app=1");
  assert.equal(new URL(storeUrl("lab", "//evil.com")).host, "lab.syncstock.io");
});

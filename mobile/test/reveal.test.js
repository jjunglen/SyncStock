import assert from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// public/reveal.js goes onto every page as it is, with no build step to
// catch a mistake, and must do nothing except on the first page of a launch
const code = readFileSync(new URL("../public/reveal.js", import.meta.url), "utf8");
const run = (href) => {
  const { protocol, search, hash, pathname } = new URL(href);
  const added = [];
  const cleaned = [];
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  const w = {
    location: { protocol, search, hash, pathname }, innerWidth: 393, innerHeight: 852, devicePixelRatio: 3,
    history: { state: null, replaceState: (s, t, url) => cleaned.push(url) },
    Path2D: class { addPath() {} arc() {} }, DOMMatrix: class {}, MutationObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}, setInterval() {}, clearInterval() {}, setTimeout() {}, requestAnimationFrame() {},
    document: { createElement: () => ({ style: {}, setAttribute() {}, getContext: () => pen }), documentElement: { append: (e) => added.push(e) }, querySelector: () => null },
  };
  w.window = w.self = w.top = w;
  vm.runInNewContext(code, w);
  return { covered: added.length === 1 && w.__reveal.waiting, cleaned };
};

test("covers the first page of a launch only", () => {
  assert.equal(run("capacitor://localhost/index.html").covered, true);
  assert.equal(run("capacitor://localhost/index.html?stores=1").covered, false);
  assert.equal(run("https://lab.syncstock.io/store/dashboard?app=1").covered, false);
});

test("a store's page takes over from the app, and the note leaves the address", () => {
  const { covered, cleaned } = run(`https://lab.syncstock.io/browse?app=1#launch=${Date.now()}`);
  assert.equal(covered, true);
  assert.deepEqual(cleaned, ["/browse?app=1"]);
});

test("a store that took too long has nothing to open", () => {
  const { covered, cleaned } = run(`https://lab.syncstock.io/?app=1#launch=${Date.now() - 5000}`);
  assert.equal(covered, false);
  assert.equal(cleaned.length, 1);
});

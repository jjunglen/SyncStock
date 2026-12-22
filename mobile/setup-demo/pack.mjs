// Packs the setup demo into one file that opens anywhere, offline:
//   npm run setup-demo → docs/app-prototypes/setup-demo.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, p), "utf8");
const closed = (s) => s.replace(/<\/script/gi, "<\\/script");
const png = (f) => `data:image/png;base64,${fs.readFileSync(path.join(here, "../../client/public/brand", f)).toString("base64")}`;

let js = read("../dist-setup-demo/inner.js");
for (const f of ["syncstock-mark-dark.png", "syncstock-mark.png"]) js = js.replaceAll(`/brand/${f}`, png(f));

// Only the sample store, and only its photos
const store = JSON.parse(read("../prototype/data/stores.json"))["corner-kicks"];
const all = JSON.parse(read("../prototype/data/images.json"));
const images = [];
const kept = new Map();
const keep = (n) => {
  if (typeof n !== "number") return n;
  if (!kept.has(n)) kept.set(n, images.push(all[n]) - 1);
  return kept.get(n);
};
for (const i of store.items) i[9] = i[9].map(keep);
for (const p of [...store.popular, ...store.out]) p.image = keep(p.image);

const inner = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SyncStock</title><style>${read("../dist-setup-demo/inner.css").replace(/<\/style/gi, "<\\/style")}</style></head><body><div id="root"></div><script type="text/plain" id="code">${closed(js)}</script><script>window.__start=()=>{const s=document.createElement("script");s.textContent=document.getElementById("code").textContent;document.body.append(s)};${read("../prototype/start.js")}</script></body></html>`;

const put = (html, mark, text) => html.replace(mark, () => text);
let out = read("outer.html");
out = put(out, "/*INNER*/", inner.replace(/<\/script/gi, "<@@/script"));
out = put(out, "/*STORES*/", closed(JSON.stringify({ "corner-kicks": store })));
out = put(out, "/*IMAGES*/", JSON.stringify(images));
const to = path.join(here, "../../docs/app-prototypes/setup-demo.html");
fs.writeFileSync(to, out);
console.log(`${path.relative(process.cwd(), to)}  ${(out.length / 1e6).toFixed(1)} MB`);

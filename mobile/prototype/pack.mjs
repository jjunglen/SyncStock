// Packs the prototype into one file that opens anywhere, offline:
//   npm run prototype → docs/app-prototypes/app.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, p), "utf8");
const closed = (s) => s.replace(/<\/script/gi, "<\\/script");
const data = (p) => `data:image/png;base64,${fs.readFileSync(path.join(here, p)).toString("base64")}`;

let js = read("../dist-prototype/inner.js");
for (const f of ["syncstock-mark-dark.png", "syncstock-mark.png"]) js = js.replaceAll(`/brand/${f}`, data(`../../client/public/brand/${f}`));

const inner = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SyncStock</title><style>${read("../dist-prototype/inner.css").replace(/<\/style/gi, "<\\/style")}</style></head><body><div id="root"></div><script type="text/plain" id="reveal">${closed(read("../public/reveal.js"))}</script><script type="text/plain" id="code">${closed(js)}</script><script>window.__start=()=>{const s=document.createElement("script");s.textContent=document.getElementById("code").textContent;document.body.append(s)};${read("start.js")}</script></body></html>`;

const put = (html, mark, text) => html.replace(mark, () => text);
let out = read("outer.html");
// Marked apart from the \/ inside the code itself; outer.html puts it back
out = put(out, "/*INNER*/", inner.replace(/<\/script/gi, "<@@/script"));
out = put(out, "/*STORES*/", closed(read("data/stores.json")));
out = put(out, "/*IMAGES*/", read("data/images.json"));
const to = path.join(here, "../../docs/app-prototypes/app.html");
fs.writeFileSync(to, out);
console.log(`${path.relative(process.cwd(), to)}  ${(out.length / 1e6).toFixed(1)} MB`);

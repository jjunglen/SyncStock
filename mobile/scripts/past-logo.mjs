// Is the app past its opening logo? Run by .github/workflows/iphone-app.yml on
// a simulator screenshot. The logo screen, and a page that never loaded, are
// one flat colour in the lower part of the screen; every real page has
// buttons or text there.
//   node scripts/past-logo.mjs first-screen.png   → exit 0 when it is
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { pathToFileURL } from "node:url";

export function pixels(png) {
  let at = 8;
  let head;
  const data = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") head = body;
    if (type === "IDAT") data.push(body);
    at += size + 12;
  }
  const width = head.readUInt32BE(0);
  const height = head.readUInt32BE(4);
  const step = { 2: 3, 6: 4 }[head[9]];
  if (head[8] !== 8 || !step || head[12]) throw new Error("Not a kind of PNG this can read");
  const raw = inflateSync(Buffer.concat(data));
  const row = width * step;
  const out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const left = x >= step ? out[y * row + x - step] : 0;
      const up = y ? out[(y - 1) * row + x] : 0;
      const corner = y && x >= step ? out[(y - 1) * row + x - step] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + add;
    }
  }
  return { width, height, step, out };
}

export function pastLogo(png) {
  const { width, height, step, out } = pixels(png);
  const top = Math.floor(height * 0.6);
  const bottom = Math.floor(height * 0.95);
  const first = top * width * step;
  let other = 0;
  for (let i = first; i < bottom * width * step; i += step) {
    if ([0, 1, 2].some((c) => Math.abs(out[i + c] - out[first + c]) > 24)) other++;
  }
  return other / ((bottom - top) * width) > 0.005;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  process.exit(pastLogo(readFileSync(process.argv[2])) ? 0 : 1);
}

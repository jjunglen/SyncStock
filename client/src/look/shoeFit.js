import { cardImage } from "../lib/cardImage.js";

// Soles, tops and heels are shot with blank white around them, a different
// amount each time. This finds the shoe in a photo and zooms to it, so it's
// as big as its frame allows and only blank space is trimmed.
const PAPER = 236; // darker than this is shoe, not background
const found = new Map(); // photo address -> where the shoe is, 0 to 1

// Read from a tiny copy of its own (about 1 KB): the photo on the page is
// loaded the plain way, which a canvas may not read
const findShoe = (src) => {
  if (!found.has(src)) {
    found.set(src, (async () => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = cardImage(src, 64);
      await img.decode();
      const w = 64;
      const h = Math.max(1, Math.round((64 * img.naturalHeight) / img.naturalWidth));
      const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      let [left, top, right, bottom] = [w, h, 0, 0];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (Math.min(data[i], data[i + 1], data[i + 2]) >= PAPER) continue;
          left = Math.min(left, x);
          right = Math.max(right, x + 1);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y + 1);
        }
      }
      return right > left ? { left: left / w, right: right / w, top: top / h, bottom: bottom / h } : null;
    })().catch(() => null)); // the photo shows whole, as shot
  }
  return found.get(src);
};

// How far to zoom and move a photo that shows whole in its frame
export const zoomTo = (shoe, photo, frame) => {
  const wide = photo > frame ? 1 : photo / frame;
  const tall = photo > frame ? frame / photo : 1;
  const zoom = Math.max(1, Math.min(2, 0.97 / ((shoe.right - shoe.left) * wide), 0.97 / ((shoe.bottom - shoe.top) * tall)));
  const x = ((shoe.left + shoe.right) / 2 - 0.5) * wide * zoom;
  const y = ((shoe.top + shoe.bottom) / 2 - 0.5) * tall * zoom;
  return { zoom, x: -x, y: -y };
};

export const fitShoe = async (img, src) => {
  const shoe = await findShoe(src);
  if (!shoe || !img.clientHeight || !img.naturalHeight) return;
  const { zoom, x, y } = zoomTo(shoe, img.naturalWidth / img.naturalHeight, img.clientWidth / img.clientHeight);
  img.style.padding = "0";
  img.style.transform = `translate(${(x * 100).toFixed(2)}%, ${(y * 100).toFixed(2)}%) scale(${zoom.toFixed(3)})`;
};

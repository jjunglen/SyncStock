const sharp = require("sharp");

// A store's photo → the shared catalog's look: the shoe on a white square,
// always as wide, always standing on the same line, so a row of them looks
// like one set.
const SIDE = 600; // as wide as a card shows it (client lib/cardImage.js)
const WIDE = 528; // the shoe: 6% white on each side
const TALL = 440; // a boot or high top stops here instead
const GROUND = 480; // where every sole rests
const WHITE = { r: 255, g: 255, b: 255 };
const ALMOST_WHITE = 12; // how far from white still counts as background

const alignShoe = async (photo) => {
  // Turned the right way up, see-through parts white, at a workable size
  const { data, info } = await sharp(photo)
    .rotate()
    .flatten({ background: WHITE })
    .resize(1000, 1000, { fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  // The box around everything that isn't white. A row or column needs a few
  // such dots, so a speck of dust doesn't count.
  const across = new Uint32Array(width);
  const down = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      if (Math.min(data[i], data[i + 1], data[i + 2]) < 255 - ALMOST_WHITE) {
        across[x]++;
        down[y]++;
      }
    }
  }
  const enough = (n) => n >= 3;
  const left = across.findIndex(enough);
  const top = down.findIndex(enough);
  if (left < 0 || top < 0) throw new Error("the photo is blank");
  const right = across.findLastIndex(enough);
  const bottom = down.findLastIndex(enough);
  const box = { left, top, width: right - left + 1, height: bottom - top + 1 };
  // Reaching all four edges, it has a background of its own: nothing to line
  // up, and it wouldn't match the others
  if (left < 3 && top < 3 && right > width - 4 && bottom > height - 4) throw new Error("the photo isn't on a white background");

  const shoe = await sharp(data, { raw: { width, height, channels } }).extract(box).resize(WIDE, TALL, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
  return sharp({ create: { width: SIDE, height: SIDE, channels: 3, background: WHITE } })
    .composite([{ input: shoe.data, left: Math.round((SIDE - shoe.info.width) / 2), top: GROUND - shoe.info.height }])
    .webp({ quality: 85 })
    .toBuffer();
};

module.exports = { alignShoe, SIDE, WIDE, TALL, GROUND };

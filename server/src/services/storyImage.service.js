const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { renderAsync } = require("@resvg/resvg-js");
const { textOnColor } = require("../utils/storeSettings.js");
const { sizeLine, priceLine, DEFAULT_STYLE, STORY_FONTS, DEFAULT_FONT } = require("../utils/storyDetails.js");

// Instagram story images (1080×1920) for new arrivals, emailed to the
// merchant (stories.service.js). The layout, top to bottom: the
// store's logo, or SyncStock's (top right, below Instagram's name bar), the
// product's first Shopify photo, "Size 10 - Brand New" and the price in
// boxes (black on white by default; colors are a store setting), then
// empty space for the link sticker the merchant adds in Instagram.
// Instagram covers roughly the top and bottom 250px with its own
// buttons, so nothing important sits there.
const WIDTH = 1080;
const HEIGHT = 1920;
// Where things go and how big the text is: the photo and label
// positions without and with the item name (a store setting), and the
// largest the label text gets (it shrinks further for long lines). The
// shoe is the star — the text stays about two thirds of its old size.
// With the name shown the photo is a little shorter so the name, size
// and price all fit above the link sticker's space.
const DEFAULT_LAYOUT = {
  photo: { top: 470, width: 960, height: 820 },
  labelTop: 1350,
  photoWithName: { top: 470, width: 960, height: 660 },
  labelTopWithName: 1180,
  maxFont: 64,
  nameGap: 44,
};
const PHOTO = DEFAULT_LAYOUT.photo;

// Label fonts (STORY_FONTS), read from @fontsource once each
const fontFiles = {};
const fontFor = (key) => {
  const font = STORY_FONTS[key] || STORY_FONTS[DEFAULT_FONT];
  const file = path.join(
    __dirname,
    `../../node_modules/@fontsource/${font.package}/files/${font.package}-latin-${font.weight}-normal.woff`,
  );
  fontFiles[file] ||= fs.readFileSync(file);
  return { ...font, data: fontFiles[file] };
};

// satori is an ES module
let satoriFn = null;
const satori = async (...args) => {
  satoriFn ||= (await import("satori")).default;
  return satoriFn(...args);
};

// Element helper — satori takes React-style objects
const el = (type, style, children) => ({ type, props: { style, children } });

// The photo at Shopify's CDN, asked for at a sensible size
const photoUrl = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith("shopify.com")) u.searchParams.set("width", "1200");
    return u.toString();
  } catch {
    return url;
  }
};

const rawInfo = ({ width, height, channels }) => ({ width, height, channels });

// The product photo, trimmed of its empty margins and fitted to the
// photo area on white, so every shoe fills the story the same way
const productPhoto = async (url, area = PHOTO) => {
  const resp = await fetch(photoUrl(url), { signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw new Error(`Photo download failed (${resp.status})`);
  const original = Buffer.from(await resp.arrayBuffer());
  let image = sharp(original).flatten({ background: "#ffffff" });
  try {
    const trimmed = await image.trim({ threshold: 12 }).raw().toBuffer({ resolveWithObject: true });
    image = sharp(trimmed.data, { raw: rawInfo(trimmed.info) });
  } catch {
    image = sharp(original).flatten({ background: "#ffffff" }); // nothing to trim
  }
  const fitted = await image
    .resize(area.width - 40, area.height - 40, { fit: "inside", withoutEnlargement: false })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { input: fitted.data, raw: rawInfo(fitted.info), width: fitted.info.width, height: fitted.info.height };
};

const isWhite = (hex) => /^#f[a-f0-9]f[a-f0-9]f[a-f0-9]$/i.test(hex); // near-white

// The logo, top right: the store's own (Store settings → Branding) when
// it has one, otherwise the SyncStock mark — dark letters on a light
// background, white letters on a dark one. Both fit the same 140px-tall
// space; the store's logo has its empty border trimmed first.
const LOGO_FILES = {
  dark: path.join(__dirname, "../assets/syncstock-mark-dark.png"),
  light: path.join(__dirname, "../assets/syncstock-mark-light.png"),
};
const LOGO_HEIGHT = 140;
const LOGO_MAX_WIDTH = 380;
const LOGO_TOP = 270;
const LOGO_RIGHT = 60;
const logos = {};
const syncstockLogo = async (background) => {
  const variant = textOnColor(background) === "#ffffff" ? "light" : "dark";
  if (logos[variant]) return logos[variant];
  const png = await sharp(LOGO_FILES[variant]).resize({ height: LOGO_HEIGHT }).png().toBuffer();
  const { width, height } = await sharp(png).metadata();
  logos[variant] = { input: png, width, height };
  return logos[variant];
};
const storeLogo = async ({ key, data }) => {
  if (logos[key]) return logos[key];
  let image = sharp(data);
  try {
    image = sharp(await image.trim().toBuffer());
  } catch {
    image = sharp(data); // nothing to trim
  }
  const png = await image.resize(LOGO_MAX_WIDTH, LOGO_HEIGHT, { fit: "inside" }).png().toBuffer();
  const { width, height } = await sharp(png).metadata();
  logos[key] = { input: png, width, height };
  return logos[key];
};
const storyLogo = (background, logo) => (logo?.data ? storeLogo(logo) : syncstockLogo(background));

// Label box (size line, price); the font shrinks for long lines so the
// box always fits the story's width
const LABEL_TEXT_WIDTH = 900;
const perCharEm = (font) => font.widthEm + (font.letterSpacing || 0);
const labelFontSize = (shown, font, maxFont = DEFAULT_LAYOUT.maxFont) =>
  Math.min(
    Math.round(maxFont * (font.scale || 1)),
    Math.floor(LABEL_TEXT_WIDTH / (Math.max(shown.length, 1) * perCharEm(font))),
  );
const labelBox = (text, style, font, maxFont) => {
  const shown = font.upper ? text.toUpperCase() : text;
  const fontSize = labelFontSize(shown, font, maxFont);
  return el(
    "div",
    {
      display: "flex",
      backgroundColor: style.box,
      color: style.text,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize,
      letterSpacing: font.letterSpacing ? `${font.letterSpacing}em` : undefined,
      ...(font.stroke && { WebkitTextStroke: `${font.stroke}px ${style.text}` }),
      lineHeight: 1.15,
      padding: `${Math.round(fontSize * 0.06)}px ${Math.round(fontSize * 0.31)}px ${Math.round(fontSize * 0.1)}px`,
    },
    shown,
  );
};

// The item name: plain text (no box) in the same size as the "Size -
// Condition" box, black on a light background and white on a dark one,
// with a gap before the size line. It wraps onto up to three lines; a
// longer name is cut after the last whole word that fits (no "…").
const NAME_LINES = 3;
const NAME_FILL = 0.95; // letter widths are averages — leave some slack
const nameText = (name, style, font, fontSize) => {
  let text = font.upper ? name.toUpperCase() : name;
  const max = Math.floor((NAME_LINES * LABEL_TEXT_WIDTH * NAME_FILL) / (fontSize * perCharEm(font)));
  if (text.length > max) text = text.slice(0, max + 1).replace(/\s+\S*$/, "");
  const color = textOnColor(style.background);
  return el(
    "div",
    {
      display: "flex",
      justifyContent: "center",
      textAlign: "center",
      maxWidth: LABEL_TEXT_WIDTH + 60,
      color,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize,
      letterSpacing: font.letterSpacing ? `${font.letterSpacing}em` : undefined,
      ...(font.stroke && { WebkitTextStroke: `${font.stroke}px ${color}` }),
      lineHeight: 1.15,
      padding: "0 30px",
    },
    text,
  );
};

// One product (all its in-stock variants) → JPEG buffer.
// style: { background, box, text, font, showName } — see storyStyle — plus
// logo: { key, data } when the store has its own logo
const renderStory = async (variants, style = DEFAULT_STYLE, layout = DEFAULT_LAYOUT, store = null) => {
  if (style.layout === "magazine") return renderMagazine(variants, style, store);
  const first = variants[0];
  const font = fontFor(style.font);
  const area = style.showName ? layout.photoWithName : layout.photo;
  const [photo, mark] = await Promise.all([productPhoto(first.image_url, area), storyLogo(style.background, style.logo)]);
  const name = style.showName ? first.product_name : null;
  const size = sizeLine(variants);
  const price = priceLine(variants, store);
  // Most product photos have a white background, which would show as a
  // hard-edged square on any other color — so they sit on a white card
  const card = !isWhite(style.background);

  const tree = el(
    "div",
    { display: "flex", width: WIDTH, height: HEIGHT, backgroundColor: style.background, position: "relative" },
    [
      el(
        "div",
        {
          position: "absolute",
          top: area.top,
          left: (WIDTH - area.width) / 2,
          width: area.width,
          height: area.height,
          display: "flex",
          ...(card && { backgroundColor: "#ffffff", borderRadius: 36 }),
        },
        [],
      ),
      el(
        "div",
        {
          position: "absolute",
          top: style.showName ? layout.labelTopWithName : layout.labelTop,
          left: 0,
          width: WIDTH,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        },
        [
          name &&
            nameText(
              name,
              style,
              font,
              labelFontSize(font.upper ? (size || price || name).toUpperCase() : size || price || name, font, layout.maxFont),
            ),
          // The gap between the name and the size line
          name && el("div", { display: "flex", height: layout.nameGap, width: 10 }, []),
          size && labelBox(size, style, font, layout.maxFont),
          price && labelBox(price, style, font, layout.maxFont),
        ].filter(Boolean),
      ),
    ],
  );

  return finish(tree, [font], [
    photoIn(photo, area),
    { input: mark.input, top: LOGO_TOP, left: WIDTH - LOGO_RIGHT - mark.width },
  ]);
};

// The photo, in the middle of its area
const photoIn = (photo, area) => ({
  input: photo.input,
  raw: photo.raw,
  top: Math.round(area.top + (area.height - photo.height) / 2),
  left: Math.round((WIDTH - photo.width) / 2),
});

// Draws the background and text, then puts the pictures on it → JPEG
const finish = async (tree, fonts, pictures) => {
  const svg = await satori(tree, {
    width: WIDTH,
    height: HEIGHT,
    fonts: fonts.map((font) => ({ name: font.family, data: font.data, weight: font.weight, style: "normal" })),
  });
  // Drawn off the main thread, so other requests aren't held up. The text
  // is already shapes by now, so the system's fonts aren't needed.
  const drawn = await renderAsync(svg, { fitTo: { mode: "width", value: WIDTH }, font: { loadSystemFonts: false } });
  // The photo and logo go straight onto the finished background: passing
  // them through the text layout took most of the time
  return sharp(drawn.pixels, { raw: { width: drawn.width, height: drawn.height, channels: 4 } })
    .composite(pictures)
    .removeAlpha()
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
};

// The Magazine layout. Text shrinks until it fits, so nothing is cut off.
// Everything ends by about 1440, leaving a clear strip down to 1670 (where
// Instagram's own buttons start) for the link sticker.
const MARGIN = 60;
const INNER = WIDTH - MARGIN * 2;
const ACCENT = "#c8372d"; // the condition, on a white background
const fitSize = (text, font, width, max, lines) => {
  for (let size = max; size > 20; size -= 2) {
    const perLine = Math.floor(width / (size * font.widthEm * 1.1));
    let used = 1;
    let length = 0;
    let fits = true;
    for (const word of text.split(" ")) {
      if (word.length > perLine) fits = false;
      if (length && length + 1 + word.length > perLine) {
        used++;
        length = word.length;
      } else length += (length ? 1 : 0) + word.length;
    }
    if (fits && used <= lines) return size;
  }
  return 20;
};
// The logo stands on the top line, a little smaller than in Classic. Made
// once per logo, like the full-size one.
const smallLogos = new WeakMap();
const smallLogo = async (logo) => {
  if (!smallLogos.has(logo)) {
    const { data, info } = await sharp(logo.input)
      .resize({ height: 118, width: 330, fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    smallLogos.set(logo, { input: data, raw: rawInfo(info), width: info.width, height: info.height });
  }
  return smallLogos.get(logo);
};
const renderMagazine = async (variants, style, store) => {
  const serif = fontFor("elegant");
  const sans = fontFor("modern");
  const first = variants[0];
  const onWhite = isWhite(style.background);
  const ink = textOnColor(style.background);
  // On a color the photo sits on a white card, as in Classic
  const area = { top: 436, width: onWhite ? INNER + 40 : INNER, height: 560 };
  const [photo, fullMark] = await Promise.all([productPhoto(first.image_url, area), storyLogo(style.background, style.logo)]);
  const mark = await smallLogo(fullMark);

  const [sizes, condition] = String(sizeLine(variants) || "").split(" - ");
  // "7 3/8" stays on one line
  const size = sizes.replace(/(\d) (\d\/\d)/g, "$1\u00a0$2");
  const price = priceLine(variants, store);
  const storeName = String(store?.name || "").toUpperCase();
  const nameWidth = INNER - mark.width - 40;
  const text = (value, font, fontSize, style2 = {}) =>
    el("div", { display: "flex", fontFamily: font.family, fontWeight: font.weight, fontSize, lineHeight: 1.08, color: ink, ...style2 }, value);
  const at = (top, style2, children) => el("div", { position: "absolute", left: MARGIN, top, width: INNER, display: "flex", ...style2 }, children);

  const tree = el(
    "div",
    { display: "flex", width: WIDTH, height: HEIGHT, backgroundColor: style.background, position: "relative" },
    [
      storeName &&
        at(270, { width: nameWidth, height: 118, alignItems: "center" }, [
          text(storeName, sans, fitSize(storeName, sans, nameWidth * 0.86, 28, 3), { letterSpacing: 4 }),
        ]),
      at(400, { height: 4, backgroundColor: ink }, []),
      !onWhite && at(area.top, { height: area.height, backgroundColor: "#ffffff", borderRadius: 36 }, []),
      at(1004, { height: 240, alignItems: "center", justifyContent: "center" }, [
        text(first.product_name, serif, fitSize(first.product_name, serif, INNER - 10, 72, 3), {
          justifyContent: "center",
          textAlign: "center",
          maxWidth: INNER,
        }),
      ]),
      at(1256, { height: 3, backgroundColor: ink }, []),
      at(1280, { justifyContent: "space-between", alignItems: "flex-start" }, [
        el("div", { display: "flex", flexDirection: "column", width: 540 }, [
          size && text(size, sans, fitSize(size, sans, 530, 38, 3), { marginBottom: 14 }),
          condition && text(condition, sans, 28, { color: onWhite ? ACCENT : ink }),
        ].filter(Boolean)),
        price && text(price, serif, fitSize(price, serif, 400, 88, 1), { marginTop: -10 }),
      ].filter(Boolean)),
    ].filter(Boolean),
  );
  return finish(tree, [serif, sans], [
    photoIn(photo, area),
    { input: mark.input, raw: mark.raw, top: 388 - mark.height, left: WIDTH - MARGIN - mark.width },
  ]);
};

// A small copy for the posting page's list: full-size pictures by the
// dozen use up an iPhone's memory
const storyThumb = (jpg) => sharp(jpg).resize({ width: 300 }).jpeg({ quality: 80 }).toBuffer();

module.exports = { renderStory, storyThumb, DEFAULT_LAYOUT };

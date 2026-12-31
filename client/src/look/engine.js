import { getCurrency, price, steps } from "../lib/currency.js";

// The thinking behind the new look's lists: reading what a shopper typed,
// and filters built from what's really there. Works on the items from
// catalog.js, with no server calls, so every count is instant.

export const HOT = 0.9; // a hot deal: 10% or more under StockX / past sales

const LINES = ["Jordan 1", "Jordan 2", "Jordan 3", "Jordan 4", "Jordan 5", "Jordan 6", "Jordan 7", "Jordan 8", "Jordan 9", "Jordan 10", "Jordan 11", "Jordan 12", "Jordan 13", "Jordan 14", "Jordan Spizike", "Foamposite", "Dunk", "SB Dunk", "Kobe", "Kobe 4", "Kobe 5", "Kobe 6", "Kobe 8", "KD", "LeBron", "Air Force 1", "Air Max 1", "Air Max 90", "Air Max 95", "Air Max 97", "Air Max Plus", "Shox", "Blazer", "Vomero", "Yeezy 350", "Yeezy Boost 350", "Yeezy Boost 700", "Yeezy Slide", "Yeezy Foam", "Samba", "Gazelle", "Superstar", "NMD", "Adistar", "New Balance 550", "New Balance 990", "New Balance 992", "New Balance 993", "New Balance 1906R", "New Balance 2002R", "New Balance 9060", "Gel-Kayano", "Gel-NYC", "Gel-1130", "Travis Scott", "Off-White", "Box Logo"];
export const POPULAR = ["Jordan 1", "Jordan 3", "Jordan 4", "Jordan 11", "Foamposite", "Dunk", "Kobe", "New Balance 990", "Supreme", "Essentials"];

export const plain = (q) => String(q || "").toLowerCase().replace(/\bair jordan\b/g, "jordan").replace(/[()]/g, " ");
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const lineTests = new Map();
// "Jordan 1" isn't Jordan 11, but "990" is a 990v4
export const isLine = (name, line) => {
  if (!lineTests.has(line)) lineTests.set(line, new RegExp(`(^|\\W)${esc(line)}(?!\\d)`, "i"));
  return lineTests.get(line).test(name);
};
export const hasWords = (text, words) => words.every((w) => (/^\d+$/.test(w) ? isLine(text, w) : text.includes(w)));

export const models = (items) =>
  LINES.map((line) => [line, items.filter((i) => isLine(i.name, line)).length]).filter((x) => x[1]);
export const lineOf = (name) => LINES.filter((l) => isLine(name, l)).sort((a, b) => b.length - a.length)[0] || null;

// ---- Typos: the closest word on a real item, unless it's already on one
const apart = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};

// Shoes or clothing: the words for those (sizes, models, nicknames) mean
// something here. At a home store "shoe rack" is just a rack.
export const isWearStore = (items) => items.some((i) => ["shoe", "kid", "cloth"].includes(i.kind));

export const makeVocabulary = (items) => {
  const words = new Map();
  for (const text of [...items.map((i) => i.text), ...(isWearStore(items) ? [...LINES, ...POPULAR] : [])]) {
    for (const w of plain(text).split(/[^a-z0-9]+/)) if (w.length > 2 && !/\d/.test(w)) words.set(w, (words.get(w) || 0) + 1);
  }
  return { words, fixed: new Map() };
};
const spell = (w, { words, fixed }) => {
  if (fixed.has(w)) return fixed.get(w);
  let best = w;
  if (w.length > 3 && !/\d/.test(w) && ![...words.keys()].some((k) => k.includes(w))) {
    if (w.endsWith("s") && words.has(w.slice(0, -1))) best = w.slice(0, -1);
    else {
      const near = [...words]
        .filter(([k]) => Math.abs(k.length - w.length) < 3)
        .map(([k, n]) => [k, apart(w, k), n, k[0] === w[0]])
        .filter((x) => x[1] <= (w.length > 6 ? 2 : 1))
        .sort((a, b) => a[1] - b[1] || b[3] - a[3] || b[2] - a[2]);
      if (near.length) best = near[0][0];
    }
  }
  fixed.set(w, best);
  return best;
};

const NICKNAMES = [
  [/\bairmax\b/g, "air max"], [/\bnew bal\w*/g, "new balance"], [/\btimbs?\b/g, "timberland"], [/\bxt(\d)\b/g, "xt-$1"],
  [/\b(?:air jordan|jordans?|aj|j)\s?(\d{1,2})s?\b/g, "jordan $1"], [/\bjordans\b/g, "jordan"], [/\baf1s?\b/g, "air force 1"],
  [/\bair ?forces?\b(?! 1)/g, "air force 1"], [/\bam\s?(\d{1,2})s?\b/g, "air max $1"], [/\btns?\b/g, "air max plus"], [/\bfoams?\b(?! r)/g, "foamposite"],
  [/\bnbs?\b/g, "new balance"], [/\bfog\b/g, "fear of god"], [/\byzys?\b/g, "yeezy"], [/\bow\b/g, "off-white"],
  [/\b(?:t-?shirts?|shirts?|tees)\b/g, "tee"], [/\bsweatshirts?\b/g, "hoodie"], [/\b(\d{3,4})s\b/g, "$1"],
];
const FILLER = new Set("a an the i me my in for of with and or to any some got have do you show find want need looking look get please pair pairs size sz men mens men's that is are".split(" "));
const LETTERS = { small: "S", medium: "M", large: "L", "extra large": "XL" };

// "jordan 4 size 10 under $200 new" → the words, and everything else they
// said. `said` is what it understood, each part with its own text so it
// can be taken back. Women's sizes are 1.5 above men's.
export function readSearch(raw, { items, vocabulary, women = false }) {
  if (!raw.trim()) return null;
  const wear = isWearStore(items);
  let rest = ` ${raw.toLowerCase().replace(/[’`]/g, "'")} `;
  // The "max" in "air max 95" is a shoe, not a price (undone with the nicknames)
  if (wear) rest = rest.replace(/\bair max\b/g, "airmax");
  // "under COP 200,000", "under 200.000": the way other currencies are typed
  if (getCurrency() !== "USD") {
    rest = rest.replace(/\d{1,3}(?:[.,]\d{3})+(?!\d)/g, (n) => n.replace(/[.,]/g, ""));
    rest = rest.replace(new RegExp(`\\b${getCurrency().toLowerCase()}\\s?(?=\\d)`, "g"), "$$").replace(new RegExp(`(\\d)\\s?${getCurrency().toLowerCase()}\\b`, "g"), "$1");
  }
  const a = { size: null, mine: false, cond: null, lo: null, hi: null, hot: false, kind: null, cheap: false, said: [], dropped: [], missed: [], words: [], fixed: false };
  const take = (re, fn, only = true) => {
    const m = only && rest.match(re);
    if (!m) return false;
    const label = fn(m);
    if (!label) return false;
    rest = rest.replace(m[0], "  ");
    a.said.push({ part: label[0], label: label[1], text: m[0].trim() });
    return true;
  };
  const real = (n) => n >= 3.5 && n <= 18;
  const say = (z) => (typeof z === "number" ? `Size ${women ? z + 1.5 : z}` : `Size ${z}`);
  const put = (z) => {
    a.size = z;
    return ["size", say(z)];
  };
  // "women's 11" or "men's 9" is always a size
  take(/\b(women'?s|wmns|ladies'?|men'?s)\s*(?:size\s*|sz\s*)?(\d{1,2}(?:\.5)?)(?=\s)/, (m) => {
    const z = +m[2] - (m[1][0] === "m" ? 0 : 1.5);
    return real(z) && put(z);
  }, wear);
  const hers = /\b(?:women'?s|wmns|ladies'?)\b/.test(rest) && /\d/.test(rest);
  const theirs = (n) => (hers || (women && !/\bmen'?s\b/.test(rest)) ? n - 1.5 : n);

  take(/(?:\bfrom |\bbetween )?\$?(\d{2,9})\s?(?:-|to|and)\s?\$?(\d{2,9})(?=\s)/, (m) => {
    if (+m[2] <= +m[1] || +m[1] < 20 || (steps() === 1 && m[2].length > 4)) return null;
    a.lo = +m[1];
    a.hi = +m[2];
    return ["price", `${price(a.lo)} to ${price(a.hi)}`];
  });
  take(/\b(?:under|below|less than|up to|max|no more than)\s*\$?(\d{2,9})\b|<\s*\$?(\d{2,9})\b/, (m) => {
    a.hi = +(m[1] || m[2]);
    return ["price", `Up to ${price(a.hi)}`];
  });
  take(/\b(?:over|above|more than|at least)\s*\$?(\d{2,9})\b/, (m) => {
    a.lo = +m[1];
    return ["price", `${price(a.lo)} and up`];
  });
  take(/\s\$(\d{2,9})\b/, (m) => {
    a.hi = +m[1];
    return ["price", `Up to ${price(a.hi)}`];
  });
  take(/\b(?:cheap(?:est)?|lowest price|affordable|budget)\b/, () => ((a.cheap = true), ["sort", "Cheapest first"]));
  take(/\b(?:hot )?(?:deals?|steals?|discount(?:ed)?)\b|\b(?:on )?sale\b/, () => ((a.hot = true), ["hot", "Hot deals"]));
  if (!take(/\b(?:brand new|deadstock|unworn|ds|new(?! bal))\b/, () => ((a.cond = "brand_new"), ["cond", "New"]))) {
    take(/\b(?:pre-? ?owned|used|worn|vnds|second ?hand)\b/, () => ((a.cond = "pre_owned"), ["cond", "Pre-owned"]));
  }
  take(/\b(?:in )?my size\b/, () => ((a.mine = true), ["size", "Your size"]), wear);
  if (wear && !a.mine && a.size === null) {
    const tries = [
      [/\b(?:size|sz)\s*(\d{1,2}(?:\.5)?)\s?([cyk])\b/, (m) => put(`${m[1]}${m[2].toUpperCase()}`)],
      [/\b(?:size|sz)\s*(\d{1,2}(?:\.5)?)(?=\s)/, (m) => real(theirs(+m[1])) && put(theirs(+m[1]))],
      [/\b(?:size|sz)\s*(xxxl|xxl|xl|xxs|xs|s|m|l|extra large|small|medium|large)\b/, (m) => put(LETTERS[m[1]] || m[1].toUpperCase())],
      [/\b(\d{1,2})([cyk])\b/, (m) => put(`${m[1]}${m[2].toUpperCase()}`)],
      [/\s(\d{1,2}\.5)(?=\s)/, (m) => real(theirs(+m[1])) && put(theirs(+m[1]))],
      [/\b(xxxl|xxl|xl|xs|extra large|small|medium|large)\s*$/, (m) => put(LETTERS[m[1]] || m[1].toUpperCase())],
    ];
    tries.some(([re, fn]) => take(re, fn));
  }
  if (wear && !take(/\b(?:kids?'?s?|toddlers?'?|youth|children'?s?|my (?:son|daughter))\b/, () => ((a.kind = "kid"), ["kind", "Kids"]))) {
    take(/\b(?:clothes|clothing|apparel)\b/, () => ((a.kind = "cloth"), ["kind", "Clothing"]));
  }
  if (a.kind) rest = rest.replace(/\b(?:shoes?|sneakers?|kicks)\b/g, " ");
  else take(/\b(?:shoes?|sneakers?|kicks)\b/, () => ((a.kind = "shoe"), ["kind", "Shoes"]), wear);

  if (wear) {
    for (const [re, to] of NICKNAMES) rest = rest.replace(re, to);
    // "bred 4s", "black cat 4s": Jordans, unless they named another shoe
    rest = rest.replace(/\b(\d{1,2})s\b/, /\b(?:jordan|kobes?|lebrons?|kds?|ja)\b/.test(rest) ? "$1" : "jordan $1");
  }
  const typed = plain(rest).replace(/[^a-z0-9.'&/-]+/g, " ").split(" ").filter((x) => x && x !== "-" && !FILLER.has(x));
  let words = typed.map((w) => spell(w, vocabulary));
  a.fixed = words.join() !== typed.join();

  // A last plain number is a size when the shoe already has its own, or
  // when nothing goes by it ("jordan 4 10", "foamposite 9")
  const known = (l) => items.some((i) => hasWords(i.text, l));
  const last = words[words.length - 1];
  if (
    wear && a.size === null && !a.mine && words.length > 1 && /^[1-9]\d?$/.test(last) && real(theirs(+last)) &&
    (words.filter((x) => /^\d+$/.test(x)).length > 1 || !known(words)) && known(words.slice(0, -1))
  ) {
    const z = theirs(+last);
    a.said.push({ part: "size", label: put(z)[1], text: last });
    words = words.slice(0, -1);
  }
  a.words = words;
  // "jordan 4" means those together when the store has that, so a Jordan
  // wallet with "4 card slots" stays out
  a.together = words.flatMap((w, k) => (/^\d+$/.test(w) && k && /^[a-z]/.test(words[k - 1]) ? [new RegExp(`${esc(words[k - 1])}\\s+${w}(?!\\d)`)] : [])).filter((re) => items.some((i) => hasWords(i.text, words) && re.test(i.text)));
  return a;
}

// Does this item fit what they asked for? (parts in a.dropped are ignored)
export const fitsSearch = (i, a, isMine) => {
  const on = (k) => !a.dropped.includes(k);
  return (
    hasWords(i.text, a.words) &&
    a.together.every((re) => re.test(i.text)) &&
    (!a.kind || !on("kind") || i.kind === a.kind) &&
    (!on("size") || ((a.size === null || i.mens === a.size || i.size === a.size) && (!a.mine || isMine(i)))) &&
    (!a.cond || !on("cond") || condFits(i, a.cond)) &&
    (!a.hot || !on("hot") || i.off > 0) &&
    (!on("price") || (i.price >= (a.lo ?? 0) && i.price <= (a.hi ?? Infinity)))
  );
};

// Nothing has all of it: let go of the least important part first, and say so
const LET_GO = [["price"], ["cond"], ["hot"], ["price", "cond"], ["price", "hot"], ["size"], ["price", "size"], ["price", "cond", "hot", "size"], ["price", "cond", "hot", "size", "kind"]];
export const loosen = (a, items, isMine) => {
  if (!a || !a.said.length || items.some((i) => fitsSearch(i, a, isMine)) || !items.some((i) => hasWords(i.text, a.words))) return a;
  for (const dropped of LET_GO) {
    const b = { ...a, dropped };
    if (items.some((i) => fitsSearch(i, b, isMine))) {
      return { ...b, missed: a.said.filter((s) => dropped.includes(s.part)).map((s) => s.label) };
    }
  }
  return a;
};

// Items marked "either" are listed as both, like the rest of the site
export const condFits = (i, cond) => i.cond === cond || i.cond === "either";

// ---- Trading cards: sealed, raw (at a condition or better) or graded (by
// anyone, or one company). The same kinds and words as the rest of the site.
const RAW = { raw_NM: ["NM"], raw_LP: ["NM", "LP"], raw_MP: ["NM", "LP", "MP"], raw: ["NM", "LP", "MP", "HP", "DMG"] };
export const CARD_KINDS = [["sealed", "Sealed"], ["raw", "Raw"], ["raw_NM", "Raw, Near Mint"], ["raw_LP", "Raw, Lightly Played or better"], ["raw_MP", "Raw, Moderately Played or better"], ["graded", "Graded"], ["graded_PSA", "Graded by PSA"], ["graded_BGS", "Graded by Beckett"], ["graded_CGC", "Graded by CGC"], ["graded_OTHER", "Graded by others"]];
export const cardFits = (i, kind) => {
  if (!i.card) return false;
  if (kind === "sealed") return i.cond === "sealed" || i.cond === "sealed_damaged";
  if (RAW[kind]) return !i.is_graded && RAW[kind].includes(i.cond);
  if (!i.is_graded) return false;
  const by = kind.slice(7);
  return !by || (by === "OTHER" ? !["PSA", "BGS", "CGC"].includes(i.grading_company) : i.grading_company === by);
};

// ---- Filters. f: { kind, brand (one brand's page), brands, line, conds,
// sizes, lo, hi, hot, sort }. skip leaves one out, to count its choices.
export const passes = (i, f, ctx, skip) => {
  const a = ctx.ask;
  return (
    (a ? fitsSearch(i, a, ctx.isMine) : f.brand ? i.brand === f.brand : !f.kind || i.kind === f.kind) &&
    (skip === "line" || !f.line || isLine(i.name, f.line)) &&
    (skip === "size" || !f.sizes.length || f.sizes.includes(i.size)) &&
    (skip === "brand" || !f.brands.length || f.brands.includes(i.brand)) &&
    (skip === "cond" || !f.conds.length || f.conds.some((c) => condFits(i, c))) &&
    (skip === "card" || !f.card || cardFits(i, f.card)) &&
    (skip === "hot" || !f.hot || i.off > 0) &&
    (skip === "price" || (i.price >= (f.lo ?? 0) && i.price <= (f.hi ?? Infinity)))
  );
};

const newest = (a, b) => b.at - a.at;
export const SORTS = {
  "": { label: "Newest", by: newest },
  price_asc: { label: "Lowest price", by: (a, b) => a.price - b.price || newest(a, b) },
  price_desc: { label: "Highest price", by: (a, b) => b.price - a.price || newest(a, b) },
  savings: { label: "Biggest savings", by: (a, b) => b.off - a.off || newest(a, b) },
};
export const listFor = (items, f, ctx) =>
  items.filter((i) => passes(i, f, ctx)).sort((SORTS[f.sort || (ctx.ask?.cheap ? "price_asc" : "")] || SORTS[""]).by);

const tally = (items, get) => {
  const m = new Map();
  for (const i of items) m.set(get(i), (m.get(get(i)) || 0) + 1);
  return [...m];
};

// What the filter offers: only what's in this list, and only when there's
// really a choice. One brand: its models instead of brands.
export function facets(items, f, ctx) {
  const open = (skip) => items.filter((i) => passes(i, f, ctx, skip));
  const all = open();
  const sizes = {};
  for (const i of open("size")) ((sizes[i.kind] ||= new Map()).set(i.size, { size: i.size, label: i.label, order: i.order, n: (sizes[i.kind].get(i.size)?.n || 0) + 1 }));
  const groups = ["shoe", "cloth", "kid"]
    .filter((k) => sizes[k] && (sizes[k].size > 1 || f.sizes.some((z) => sizes[k].has(z))))
    .map((k) => ({ kind: k, sizes: [...sizes[k].values()].filter((s) => s.size).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)) }));
  const brands = f.brand ? [] : tally(open("brand"), (i) => i.brand).filter((b) => b[0]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const b of f.brands) if (!brands.some((x) => x[0] === b)) brands.push([b, 0]);
  const inLine = open("line");
  const one = new Set(inLine.map((i) => i.brand)).size === 1;
  const lines = !f.brand && (f.line || one) ? models(inLine).sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true })) : [];
  // Only the kinds that are here, and only when there's more than one
  const forCard = open("card");
  const cards = CARD_KINDS.map(([key, label]) => ({ key, label, n: forCard.filter((i) => cardFits(i, key)).length })).filter((c) => c.n || c.key === f.card);
  const forCond = open("cond").filter((i) => !i.card);
  const conds = [["brand_new", "New"], ["pre_owned", "Pre-owned"]].map(([k, label]) => ({ key: k, label, n: forCond.filter((i) => condFits(i, k)).length }));
  const forHot = open("hot");
  const prices = open("price").map((i) => i.price).filter(Boolean);
  const low = prices.length ? Math.floor(Math.min(...prices)) : 0;
  const high = prices.length ? Math.ceil(Math.max(...prices)) : 0;
  return {
    count: all.length,
    groups: ctx.ask?.size != null ? [] : groups,
    brands: brands.length > 1 || f.brands.length ? brands : [],
    lines: lines.length > 1 || f.line ? lines : [],
    // All "new or pre-owned" isn't a choice
    conds: (conds.every((c) => c.n) && forCond.some((i) => i.cond !== "either")) || f.conds.length ? conds : [],
    cards: cards.filter((c) => /^(sealed|raw|graded)$/.test(c.key)).length > 1 || cards.some((c) => c.key.startsWith("graded_")) || f.card ? cards : [],
    hot: { n: forHot.filter((i) => i.off > 0).length, show: f.hot || (forHot.some((i) => i.off > 0) && !forHot.every((i) => i.off > 0)) },
    price: { low, high, top: Math.max(100 * steps(), Math.ceil(high / (50 * steps())) * 50 * steps()), show: high > low || f.lo != null || f.hi != null },
    savings: all.filter((i) => i.off > 0).length > 1 || f.sort === "savings",
  };
}

// Up to five one-tap picks that would really narrow this list
export function quickPicks(items, f, ctx) {
  const list = items.filter((i) => passes(i, f, ctx));
  const n = list.length;
  if (n < 3) return [];
  const out = [];
  // id: stays the same as the pick moves ("Up to $150" to "Up to $100"), so
  // its count rolls on
  const add = (id, label, change, count) => count > 0 && count < n && out.push({ id, label, change, n: count });
  const a = ctx.ask;
  if (!f.sizes.length && a?.size == null && !a?.mine && ctx.mySizes.length) add("mine", "Your size", { sizes: ctx.mySizes }, list.filter(ctx.isMine).length);
  const brands = tally(list, (i) => i.brand).filter((b) => b[0]).sort((x, y) => y[1] - x[1]);
  if (brands.length > 1) {
    if (!f.brands.length && !f.brand) brands.slice(0, 2).forEach(([b, c]) => add(b, b, { brands: [b] }, c));
  } else if (!f.line && !f.brand) {
    models(list).sort((x, y) => y[1] - x[1]).slice(0, 2).forEach(([l, c]) => add(l, l, { line: l }, c));
  }
  if (!f.hot && !a?.hot) add("hot", "Hot deals", { hot: true }, list.filter((i) => i.off > 0).length);
  if (f.lo == null && f.hi == null && a?.hi == null && a?.lo == null) {
    const best = [50, 75, 100, 150, 200, 250, 300, 400, 500, 750]
      .map((n) => n * steps())
      .map((x) => [x, list.filter((i) => i.price <= x).length])
      .filter((x) => x[1] > 0 && x[1] < n)
      .sort((x, y) => Math.abs(x[1] / n - 0.45) - Math.abs(y[1] / n - 0.45))[0];
    if (best) add("price", `Up to ${price(best[0])}`, { hi: best[0] }, best[1]);
  }
  if (!f.conds.length && !a?.cond) add("new", "New", { conds: ["brand_new"] }, list.filter((i) => condFits(i, "brand_new")).length);
  return out.slice(0, 5);
}

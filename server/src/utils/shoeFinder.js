// Finding a shoe the way people type it (Alerts → "Search any shoe"):
// typos, nicknames, half-typed words and extra words. Kept apart from the
// database so it can be tested (services/shoeFinder.service.js).

const clean = (s) => String(s || "").toLowerCase().replace(/[’'`]/g, "").normalize("NFD").replace(/\p{M}/gu, "").replace(/\bgray\b/g, "grey");
const tokensOf = (s) => clean(s).split(/[^a-z0-9.]+/).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);

const NICKNAMES = [
  [/\bairmax\b/g, "air max"],
  [/\b(?:air jordan|jordans?|aj|j)\s?(\d{1,2})s?\b/g, "jordan $1"],
  [/\bjordans\b/g, "jordan"],
  [/\baf1s?\b/g, "air force 1"],
  [/\bam\s?(\d{1,2})s?\b/g, "air max $1"],
  [/\btns?\b/g, "air max plus"],
  [/\bfoams\b/g, "foamposite"],
  [/\bnbs?\b|\bnew bal\w*/g, "new balance"],
  [/\bfog\b/g, "fear of god"],
  [/\byzys?\b/g, "yeezy"],
  [/\bow\b/g, "off white"],
  [/\bcactus jack\b/g, "travis scott"],
  [/\bcdg\b/g, "comme des garcons"],
  [/\btimbs?\b/g, "timberland"],
  [/\bxt(\d)\b/g, "xt $1"],
  [/\b(\d{3,4})s\b/g, "$1"], // "350s"
];
// What's said about a pair but isn't its name: "size 10", "mens", "new"
const SAID = [
  /\b(?:size|sz)\s*\d{1,2}(?:\.5)?\s?[cymw]?\b/g,
  /\b(?:under|below|up to|max|over)\s*\$?\d+\b/g,
  /\$\d+/g,
];
const FILLER = new Set("a an the i me my in for of with and or to any some do you have want need looking look get please pair pairs size sz men mens women womens shoe shoes sneaker sneakers kicks new used brand".split(" "));
// Helps when it's in the name, never missed when it isn't: a "nike jordan
// 4" is listed as "Jordan 4 Retro"
const OPTIONAL = new Set("nike adidas air retro og".split(" "));

const editDistance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};

// What they typed → the words to look for
const queryWords = (q) => {
  // The "max" in "air max 95" is a shoe, not a price
  let text = clean(String(q || "").slice(0, 80)).replace(/\bair max\b/g, "airmax");
  for (const re of SAID) text = text.replace(re, " ");
  for (const [re, to] of NICKNAMES) text = text.replace(re, to);
  // "black cat 4s", "bred 11s": Jordans, unless they named another shoe
  if (/\b\d{1,2}s\b/.test(text)) {
    text = text.replace(/\b(\d{1,2})s\b/, /\b(jordan|kobe|kobes|lebron|lebrons|kd|kds|ja)\b/.test(text) ? "$1" : "jordan $1");
  }
  const all = tokensOf(text);
  const kept = all.filter((w, i) => !FILLER.has(w) || (w === "new" && all[i + 1] === "balance"));
  return (kept.length ? kept : all).slice(0, 8);
};

// names: [{ name, sku, … }] → an index to search
const makeIndex = (entries) => {
  const words = new Map(); // word → { n: names with it, at: [entry numbers] }
  const codes = new Map(); // style code, letters and numbers only → entry number
  entries.forEach((entry, i) => {
    for (const w of new Set(tokensOf(entry.name))) {
      if (!words.has(w)) words.set(w, { n: 0, at: [] });
      const at = words.get(w);
      at.n++;
      at.at.push(i);
    }
    const code = clean(entry.sku).replace(/[^a-z0-9]/g, "");
    if (code.length >= 5 && !codes.has(code)) codes.set(code, i);
  });
  return { entries, words, codes };
};

// The words in the index a typed one could mean → how sure, 0 to 1
const meanings = (typed, { words }) => {
  const found = new Map();
  if (/^\d/.test(typed)) {
    // Numbers mean what they say: a 4 is never a 14. A longer one is also
    // its versions ("990" → "990v4", "2002" → "2002r").
    if (words.has(typed)) found.set(typed, 1);
    if (typed.length > 2) for (const w of words.keys()) if (w !== typed && w.startsWith(typed) && !/\d/.test(w[typed.length])) found.set(w, 0.95);
    return found;
  }
  if (words.has(typed)) found.set(typed, 1);
  if (typed.length > 1) for (const w of words.keys()) if (w !== typed && w.startsWith(typed)) found.set(w, 0.85);
  // "kobes" → "kobe"
  if (!found.size && typed.length > 3 && typed.endsWith("s") && words.has(typed.slice(0, -1))) found.set(typed.slice(0, -1), 0.95);
  // A word on only a name or two can be a listing's own typo ("Travs"), so
  // the common word next to it counts too
  const rare = [...found.keys()].reduce((n, w) => n + words.get(w).n, 0) < 3;
  if ((found.size && !rare) || typed.length < 3) return found;
  // A typo: 1 letter off, 2 in longer words. One that's off by more than
  // the best isn't it. Three letters only ever miss one ("brd").
  const most = typed.length > 5 ? 2 : 1;
  let best = most;
  const near = [];
  for (const [w, { n }] of words) {
    if (w === typed || w.length < 3 || /\d/.test(w) || Math.abs(w.length - typed.length) > most) continue;
    if (typed.length === 3 && (w.length !== 4 || w[0] !== typed[0])) continue;
    if (found.size && n < 10) continue;
    const off = editDistance(typed, w);
    if (off > best) continue;
    best = off;
    near.push([w, off, n]);
  }
  for (const [w, off, n] of near) {
    // Same first letter and a common word: more likely what was meant
    if (off === best && !found.has(w)) found.set(w, 0.7 - off * 0.1 + (w[0] === typed[0] ? 0.05 : 0) + Math.min(n, 1000) / 20000);
  }
  return found;
};

// { text: the search as understood, changed: a typo was fixed, items, close:
// one of the words was left out to find anything }
const findShoes = (index, q, limit = 12) => {
  const typed = queryWords(q);
  const none = { text: typed.join(" "), changed: false, close: false, items: [] };
  if (!typed.length) return none;
  const code = clean(q).replace(/[^a-z0-9]/g, "");
  const byCode = index.codes.get(code);

  const meant = typed.map((w) => meanings(w, index));
  // The search as understood. With results, a word means what it does in the
  // best one ("gama blue" is Gamma, not Game)
  const understood = (top) => {
    const inTop = top && new Set(tokensOf(top.name));
    const words = typed.map((w, i) => {
      const all = [...meant[i]].sort((a, b) => b[1] - a[1]);
      const best = (inTop && all.find(([m]) => inTop.has(m))) || all[0];
      return !best || best[1] >= 0.8 ? w : best[0]; // as typed, or still typing
    });
    return { text: words.join(" "), changed: words.some((w, i) => w !== typed[i]) };
  };

  const needed = typed.map((w, i) => ({ w, i })).filter(({ w }) => !OPTIONAL.has(w));
  const must = needed.length ? needed : typed.map((w, i) => ({ w, i }));
  const scores = new Map(); // entry number → { score, hits }
  typed.forEach((w, i) => {
    const here = new Map();
    for (const [word, sure] of meant[i]) for (const at of index.words.get(word).at) here.set(at, Math.max(here.get(at) || 0, sure));
    const counts = must.some((m) => m.i === i);
    for (const [at, sure] of here) {
      const s = scores.get(at) || { score: 0, hits: 0 };
      s.score += counts ? sure : sure * 0.2;
      if (counts) s.hits++;
      scores.set(at, s);
    }
  });

  const pick = (hits) => [...scores].filter(([, s]) => s.hits >= hits);
  let found = pick(must.length);
  // Nothing has every word: let one go, but only from a longer search
  const close = !found.length && must.length > 2;
  if (close) found = pick(must.length - 1);

  // "jordan 4" side by side beats a Jordan 11 with a 4 somewhere
  const pairs = understood().text.split(" ").flatMap((w, i, all) => (i && /^\d/.test(w) ? [` ${all[i - 1]} ${w}`] : []));
  const kids = /\b(gs|ps|td|kids?|toddlers?|infants?)\b/i;
  const wantsKids = kids.test(q);
  const ranked = found
    .map(([at, s]) => {
      const entry = index.entries[at];
      const name = ` ${tokensOf(entry.name).join(" ")} `;
      const together = pairs.filter((p) => name.includes(`${p} `) || (/\d{3}$/.test(p) && name.split(p).slice(1).some((after) => !/^\d/.test(after)))).length;
      return { entry, together, score: s.score + together + Math.min(Math.log10((entry.sold || 0) + 1), 2) * 0.15 - name.length / 1000 - (!wantsKids && kids.test(name) ? 0.3 : 0) };
    });
  // The model they asked for, when there is one
  const exact = pairs.length ? ranked.filter((r) => r.together === pairs.length) : [];
  const items = (exact.length ? exact : ranked).sort((a, b) => b.score - a.score).map((r) => r.entry);
  if (byCode !== undefined) {
    const hit = index.entries[byCode];
    return { text: String(q).trim(), changed: false, close: false, items: [hit, ...items.filter((e) => e !== hit)].slice(0, limit) };
  }
  return { ...understood(items[0]), close: close && items.length > 0, items: items.slice(0, limit) };
};

module.exports = { queryWords, makeIndex, findShoes };

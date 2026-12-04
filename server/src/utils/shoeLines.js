// Shoe lines for "New arrivals in my size" → Only what I pick. A shopper
// picks lines ("Kobe", "Jordan 4") and only new pairs named like one of
// them count (alert.service.js).
//
// CATALOG is the known lines, each with its other spellings (AJ4 = Jordan
// 4) and, for models, the line it belongs to (Kobe 6 → Kobe). Picking a
// parent covers its models. A catalog line matches a product name when
// its name, one of its spellings or one of its models' does, as whole
// adjacent words: "Jordan 1" matches "Air Jordan 1 Retro High" but not
// "Jordan 11". Shoppers see only the lines their store has in stock, plus
// lines mined from the store's own names (services/shoeLines.service.js).
//
// A pick that isn't in the catalog (typed, or mined) matches when the
// name has every one of its words, in any order.
//
// Brands (Nike, Adidas) group lines: picking "Nike" covers Dunk, Kobe and
// the rest of its lines, and any name with the word Nike. Jordan is its
// own brand (as StockX lists it), so it's a line with models, not Nike.

const line = (name, aliases = [], parent = null) => ({ name, aliases, parent });

const NAMED = [
  line("Jordan", ["air jordan", "aj"]),
  line("Kobe", ["mamba"]),
  line("LeBron", ["lebron james"]),
  line("Sabrina"),
  line("KD", ["kevin durant"]),
  line("Ja", ["ja morant"]),
  line("Dunk"),
  line("Dunk Low", [], "Dunk"),
  line("Dunk High", [], "Dunk"),
  line("SB Dunk", ["dunk sb"], "Dunk"),
  line("Air Force 1", ["af1", "af 1", "air force one"]),
  line("Air Max", ["airmax"]),
  line("Air Max 1", ["am1", "airmax 1"], "Air Max"),
  line("Air Max 90", ["am90", "airmax 90"], "Air Max"),
  line("Air Max 95", ["am95", "airmax 95"], "Air Max"),
  line("Air Max 97", ["am97", "airmax 97"], "Air Max"),
  line("Air Max Plus", ["tn", "air max tn"], "Air Max"),
  line("Foamposite", ["foams", "foamposite one", "foamposite pro"]),
  line("Uptempo", ["air more uptempo"]),
  line("Vomero 5", ["vomero"]),
  line("Cortez"),
  line("Blazer"),
  line("Shox"),
  line("Travis Scott", ["cactus jack", "travis"]),
  line("Off-White", ["off white", "offwhite"]),
  line("Fragment", ["fragment design"]),
  line("A Ma Maniére", ["a ma maniere"]),
  line("Union", ["union la"]),
  line("Sacai"),
  line("Supreme"),
  line("Yeezy", ["yzy"]),
  line("Yeezy 350", ["yeezy boost 350", "350 v2", "yzy 350"], "Yeezy"),
  line("Yeezy 700", ["yeezy boost 700", "yzy 700"], "Yeezy"),
  line("Yeezy Slide", ["yzy slide"], "Yeezy"),
  line("Yeezy Foam Runner", ["foam runner", "foam rnnr", "yeezy foam rnnr"], "Yeezy"),
  line("Samba"),
  line("Gazelle"),
  line("Campus"),
  line("Superstar"),
  line("Spezial", ["handball spezial"]),
  line("New Balance", ["nb"]),
  line("New Balance 990", ["990v1", "990v2", "990v3", "990v4", "990v5", "990v6"], "New Balance"),
  line("New Balance 992", [], "New Balance"),
  line("New Balance 993", [], "New Balance"),
  line("New Balance 2002R", ["2002r"], "New Balance"),
  line("New Balance 550", ["bb550"], "New Balance"),
  line("New Balance 9060", ["u9060"], "New Balance"),
  line("New Balance 1906R", ["1906r"], "New Balance"),
  line("Asics", ["onitsuka tiger"]),
  line("Gel-Kayano 14", ["kayano 14", "gel kayano 14"], "Asics"),
  line("Gel-1130", ["gel 1130"], "Asics"),
  line("GT-2160", ["gt 2160"], "Asics"),
  line("Salomon"),
  line("XT-6", ["xt 6"], "Salomon"),
  line("Bape", ["bapesta", "bape sta", "a bathing ape"]),
  line("Converse", ["chuck taylor", "chuck 70"]),
  line("Vans", ["old skool"]),
  line("Crocs"),
  line("UGG"),
  line("Birkenstock", ["boston clog"]),
  line("Hoka"),
  line("Timberland", ["timbs"]),
  line("Reebok"),
  line("NMD", ["nmd r1", "nmd s1"]),
  line("Nocta"),
  line("Saucony"),
  line("Fear of God", ["fear of god athletics"]),
  line("Penny", ["air penny", "foamposite penny"]),
  line("Puma"),
  line("GT Cut", ["zoom gt cut"]),
  line("Vapormax", ["air vapormax"]),
  line("Huarache", ["air huarache"]),
  line("Curry", ["curry flow"]),
  line("Kaws"),
  line("Palace"),
  line("Anta", ["anta kai"]),
  line("Denim Tears"),
];


// Numbered models, every one known whether or not a store has carried it
// (Jordan 14, Kobe 3…), with their other spellings: "AJ14", "Jordan XIV"
// (Jordan runs to 40, the current signature line; "Jordan XL" reads like
// a clothing size, so 40 only answers to "Air Jordan XL")
// 1 → "i", 14 → "xiv", 40 → "xl"
const roman = (n) =>
  [[40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]].reduce((out, [v, r]) => {
    while (n >= v) {
      out += r;
      n -= v;
    }
    return out;
  }, "");
const NUMBERED = [
  { base: "Jordan", upTo: 40, aliases: (n) => [`aj${n}`, `aj ${n}`, `air jordan ${roman(n)}`, ...(n === 40 ? [] : [`jordan ${roman(n)}`]), ...(n === 1 ? ["jordan one"] : [])] },
  { base: "Kobe", upTo: 11, aliases: (n) => [`kobe ${roman(n)}`] },
  { base: "LeBron", upTo: 22, aliases: (n) => [`lebron ${roman(n)}`] },
  { base: "KD", upTo: 18, aliases: () => [] },
  { base: "Sabrina", upTo: 3, aliases: () => [] },
  { base: "Ja", upTo: 3, aliases: () => [] },
];
const numbered = NUMBERED.flatMap(({ base, upTo, aliases }) =>
  Array.from({ length: upTo }, (_, i) => line(`${base} ${i + 1}`, aliases(i + 1), base)),
);

// Brands and the lines under them (only those with more than one line;
// New Balance, Asics… are already a line with models)
const BRANDS = {
  Nike: {
    aliases: [],
    members: ["Dunk", "Air Force 1", "Air Max", "Kobe", "LeBron", "KD", "Sabrina", "Ja", "Foamposite", "Uptempo", "Vomero 5",
      "Cortez", "Blazer", "Shox", "Nocta", "Penny", "GT Cut", "Vapormax", "Huarache"],
  },
  Adidas: { aliases: ["adi"], members: ["Yeezy", "Samba", "Gazelle", "Campus", "Superstar", "Spezial", "NMD"] },
};
const brandLines = Object.entries(BRANDS).map(([name, b]) => ({ ...line(name, b.aliases), members: b.members }));
const BRAND_OF = new Map(Object.entries(BRANDS).flatMap(([name, b]) => b.members.map((m) => [m, name])));

const CATALOG = [...NAMED, ...numbered, ...brandLines];

const BY_NAME = new Map(CATALOG.map((l) => [l.name.toLowerCase(), l]));
const MAX_PICKS = 20;

const lower = (s) => String(s || "").toLowerCase();
const words = (s) =>
  lower(s)
    .replace(/[’'`]/g, "")
    .replace(/é/g, "e")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The words of a phrase next to each other ("off-white" = "off white")
const phraseRegex = (phrase) => {
  const w = words(phrase);
  return w.length ? new RegExp(`(^|[^a-z0-9])${w.map(escape).join("[^a-z0-9]+")}($|[^a-z0-9])`) : null;
};
const cleanName = (name) => lower(name).replace(/[’'`]/g, "").replace(/é/g, "e");

const childrenOf = (name) => CATALOG.filter((l) => l.parent === name);
// A brand's lines ("Nike" → Dunk, Kobe…), or []
const brandMembers = (name) => (BRANDS[name]?.members || []).map((m) => CATALOG.find((l) => l.name === m)).filter(Boolean);
// The brand a line (or its parent line) is under, or null
const brandOf = (name) => {
  const l = CATALOG.find((c) => c.name === name);
  return l ? BRAND_OF.get(l.parent || l.name) || null : null;
};

// Every phrase a catalog line answers to: its own, its spellings, its models'
const regexCache = new Map();
const lineRegexes = (l) => {
  if (!regexCache.has(l.name)) {
    const phrases = [l.name, ...l.aliases];
    const regexes = phrases.map(phraseRegex).filter(Boolean);
    for (const child of childrenOf(l.name)) regexes.push(...lineRegexes(child));
    for (const member of brandMembers(l.name)) regexes.push(...lineRegexes(member));
    regexCache.set(l.name, regexes);
  }
  return regexCache.get(l.name);
};

const catalogLine = (pick) => BY_NAME.get(lower(pick).trim()) || null;

// Does this product name count for the pick?
const nameMatches = (name, pick) => {
  const text = cleanName(name);
  const known = catalogLine(pick);
  if (known) return lineRegexes(known).some((r) => r.test(text));
  const w = words(pick);
  return w.length > 0 && w.every((word) => phraseRegex(word).test(text));
};

const matchesAnyPick = (name, picks) => (picks || []).some((p) => nameMatches(name, p));

// The most specific catalog line a product is from ("Kobe 6"), or null
const specificLineFor = (name) => {
  const text = cleanName(name);
  // Brands aren't a shoe's line (too broad for "Every … in my size")
  const hits = CATALOG.filter((l) => !l.members && [l.name, ...l.aliases].some((p) => phraseRegex(p)?.test(text)));
  return hits.find((l) => l.parent) || hits[0] || null;
};
// What the product pop-out offers: the broad line ("Kobe" for a Kobe 6),
// except in families whose models are different shoes (a Jordan 4 offers
// "Jordan 4", not every Jordan)
const FAMILIES = new Set(["Jordan", "New Balance", "Asics", "Salomon"]);
const lineFor = (name) => {
  const l = specificLineFor(name);
  if (!l) return null;
  return l.parent && !FAMILIES.has(l.parent) ? l.parent : l.name;
};

// Picks as the shopper sent them, cleaned: trimmed, 2–80 letters,
// numbers and a few marks; other spellings become the catalog's name
// ("aj4" → "Jordan 4"); models under a picked parent are dropped (Kobe
// covers Kobe 6); no repeats; at most MAX_PICKS. null = everything.
// { picks } or { error }.
const cleanPicks = (input) => {
  if (input === null) return { picks: null };
  if (!Array.isArray(input)) return { error: "Picks must be a list" };
  const picks = [];
  for (const raw of input) {
    const typed = String(raw ?? "").replace(/\s+/g, " ").trim();
    // Up to 80: a single shoe can be picked by its full name
    if (typed.length < 2 || typed.length > 80 || !/^[\p{L}\p{N} '&.\-]+$/u.test(typed)) {
      return { error: `"${typed.slice(0, 40)}" isn't a shoe we can match. Use letters and numbers.` };
    }
    const alias = CATALOG.find((l) => l.aliases.some((a) => lower(a) === lower(typed)));
    const pick = catalogLine(typed)?.name || alias?.name || typed;
    if (!picks.some((p) => lower(p) === lower(pick))) picks.push(pick);
  }
  // A model under a picked line, or a line under a picked brand, is
  // already covered
  const picked = (name) => name && picks.some((q) => lower(q) === lower(name));
  const kept = picks.filter((p) => {
    const l = catalogLine(p);
    return !(picked(l?.parent) || picked(l && brandOf(l.name)));
  });
  if (!kept.length) return { error: "Pick at least one shoe line, or choose Everything" };
  if (kept.length > MAX_PICKS) return { error: `Pick up to ${MAX_PICKS} shoe lines` };
  return { picks: kept };
};

// Typo-tolerant word match for search ("jorden" ≈ "jordan"): numbers must
// be exact; 1 letter off from 4 letters up, 2 from 7 up
// Letters changed, added, dropped or swapped ("nkie" → "nike" is 1)
const editDistance = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};
const wordClose = (typed, word, last) => {
  if (word === typed || (last && word.startsWith(typed))) return true;
  if (/\d/.test(typed) || /\d/.test(word)) return false;
  const allowed = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0;
  return allowed > 0 && editDistance(typed, last ? word.slice(0, Math.max(typed.length, 1)) : word) <= allowed;
};
// Does a search ("jorden 4", "kob") find this phrase? Every typed word
// must be close to one of its words (the last may be half typed)
const searchHits = (query, phrase) => {
  const q = words(query);
  const p = words(phrase);
  return q.length > 0 && q.every((t, i) => p.some((w) => wordClose(t, w, i === q.length - 1)));
};
const lineSearchHits = (query, l) => [l.name, ...l.aliases].some((p) => searchHits(query, p));

// "Did you mean": each typed word that isn't a word in the store's shoe
// names, swapped for the closest one that is: "jjjjounded" → "JJJJound",
// "orden" → "Jordan". Up to 1 letter off for 4-letter words, 2 from 5
// letters; closer wins, then the more common word (catalog lines count
// extra, so "Jordan" beats a rare "Order"). A model number that doesn't
// exist after its line becomes the closest one that does: "jordan 111" →
// "Jordan 11". vocab: Map of lowercase word → { display, count }
// (services/shoeLines.service.js). { text, changed, others }: others are
// the other model numbers it could be ("Jordan 1" for "jordan 111").
const RANGES = new Map(NUMBERED.map((n) => [n.base.toLowerCase(), n.upTo]));
// The real model numbers a typed one could be, best first: one digit
// off, or the start of what they typed ("111" → 11, then 1; "41" → 4,
// then 40). Up to 3.
const closestNumbers = (typed, upTo) => {
  const found = [];
  for (let n = 1; n <= upTo; n++) {
    const s = String(n);
    const d = editDistance(typed, s);
    const prefix = typed.startsWith(s);
    if (d <= 1 || (prefix && d <= 2)) found.push({ s, d, prefix });
  }
  return found
    // Fewest digits off, then the start of what they typed, then the
    // nearest in value ("41" → 4, then 40)
    .sort((a, b) => a.d - b.d || b.prefix - a.prefix || Math.abs(a.s - typed) - Math.abs(b.s - typed))
    .slice(0, 3)
    .map((f) => f.s);
};
const correctQuery = (query, vocab) => {
  let changed = false;
  const out = [];
  let numberFix = null; // { at, options } for the other model numbers
  for (const w of words(query)) {
    // A model number after its line ("jordan 111")
    if (/^\d+$/.test(w)) {
      const upTo = RANGES.get(String(out[out.length - 1] || "").toLowerCase());
      const n = Number(w);
      const options = upTo && (n < 1 || n > upTo) ? closestNumbers(w, upTo) : [];
      if (options.length) {
        changed = true;
        numberFix = { at: out.length, options };
        out.push(options[0]);
      } else out.push(w);
      continue;
    }
    if (/^\d/.test(w) || vocab.has(w)) {
      out.push(vocab.get(w)?.display || w);
      continue;
    }
    const allowed = w.length >= 5 ? 2 : w.length === 4 ? 1 : 0;
    let best = null;
    if (allowed) {
      for (const [word, v] of vocab) {
        if (Math.abs(word.length - w.length) > allowed || /^\d/.test(word)) continue;
        const d = editDistance(w, word);
        if (d > allowed) continue;
        const score = d * 2 - Math.log10(v.count + 1);
        if (!best || score < best.score) best = { score, display: v.display };
      }
    }
    if (best) {
      changed = true;
      out.push(best.display);
    } else out.push(w);
  }
  const others = numberFix
    ? numberFix.options.slice(1).map((o) => out.map((w, i) => (i === numberFix.at ? o : w)).join(" "))
    : [];
  return { text: out.join(" "), changed, others };
};

module.exports = {
  CATALOG,
  catalogLine,
  childrenOf,
  brandMembers,
  brandOf,
  nameMatches,
  matchesAnyPick,
  lineFor,
  specificLineFor,
  cleanPicks,
  searchHits,
  lineSearchHits,
  correctQuery,
  words,
};

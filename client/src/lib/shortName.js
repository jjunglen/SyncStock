// A product's name for a card. Some stores (home goods, Amazon-style
// listings) put search keywords in the title: "Black Robe Hook Wall Hook
// Towel Hook for Bathroom Stainless Steel Coat Hook Rustproof Hook Hanger
// for Kitchen…". On a card, a name over 60 characters is shown up to its
// first natural break (a comma, " | ", " – ", " - ", or a lowercase
// " for " / " with ") — "Black Robe Hook Wall Hook Towel Hook". Not
// brackets or a capital "For": streetwear names keep "(FW21) Olive Grid
// Camo" and "Cactus Jack by Travis Scott For Mastermind". Never cut mid-phrase and
// never with "…" (shoppers have to tell similar products apart); if
// there's no break that leaves at least 3 words, the full name is shown.
// The product view and the product's own page always show the full name.
const LONG = 60;
const BREAKS = [",", " | ", " – ", " — ", " - ", " for ", " with ", ";"];

export function shortName(name) {
  const full = String(name || "").trim();
  if (full.length <= LONG) return full;
  let cut = -1;
  for (const mark of BREAKS) {
    const at = full.indexOf(mark);
    // Keep at least 3 words before the break
    if (at > 0 && full.slice(0, at).trim().split(/\s+/).length >= 3 && (cut === -1 || at < cut)) cut = at;
  }
  if (cut === -1) return full;
  return full.slice(0, cut).replace(/[\s,;:|–—-]+$/, "");
}

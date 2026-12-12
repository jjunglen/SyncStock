import { useLayoutEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { itemConditionLabel } from "../../lib/alertOptions.js";
import { DealChip } from "./DealChip.jsx";
import { shortName } from "../../lib/shortName.js";

// The face of every product card (signed-in cards: ProductCard.jsx; the
// public tiles: store/ProductTile.jsx), so they always match:
//   photo (inset, its own rounded corners), Good deal chip top left
//   (its comparison drops down over the photo), size top right,
//   centered name (in full, never cut off), then one row: condition on the left (solid brand for
//   brand new, the soft brand tag for pre-owned), brand on the right,
//   then a divider and the price row: price (with the market price struck
//   through on a deal) and the card's actions (Track bell, Details).
//
// Corners: the card is rounded-xl (1.4rem) with 8px (p-2) around the
// photo, so the photo's corner is 1.4rem − 8px = 0.9rem and the two curves
// run parallel. The size and deal chip sit 8px inside the photo, so theirs
// is 0.9rem − 8px = 0.4rem. The price sits 12px in from the left; the last action is
// pulled out (-mr-2) so its icon sits 12px in from the right.
//
// size: "lg" (List view), "md" (2 across, the default), "sm" (4 across,
// the home page strip). photo: what fills the photo box. actions: buttons
// for the right of the price row (they keep their taps to themselves).
// nameTo: makes the name a link (the public tiles link it to the
// product's own page, for shoppers and search engines). footer: a line
// under the price row, edge to edge (the shopper cards' Buy now).

const SIZE_PILL = {
  lg: "px-3 py-1 text-sm",
  // (phone-width cards: a little smaller, so it clears the deal chip)
  md: "px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs",
  sm: "px-2 py-0.5 text-[10px]",
};
const NAME = { lg: "text-lg", md: "text-base", sm: "text-sm" };
// (2 across: a step smaller on phone-width cards, so the price and up to
// three icons — Track, Add to cart, Details — fit the narrow row)
const PRICE = { lg: "text-2xl", md: "text-lg sm:text-xl", sm: "text-lg" };
// Four-digit prices ($1250) on phone-width 2-across cards: one step smaller
// still, so they fit beside the cart, Track and Details buttons
const PRICE_LONG_MD = "text-base sm:text-xl";
// The icons on phone-width 2-across cards: 28px instead of 32px, pulled out
// 6px so the last icon still sits 12px in from the card's edge
// 4 across: the buttons get a line of their own under the price, edge to
// edge — Add to cart stretches (the 8px pull-out keeps the last icon 12px
// in from the card's edge, the same as the price on the left)
const FULL_ROW_ACTIONS = "w-[calc(100%+0.5rem)] [&>button:first-child]:flex-1";
const COMPACT_ACTIONS =
  "max-sm:-mr-1.5 max-sm:[&>button]:size-7 max-sm:[&>a]:size-7 max-sm:[&>span]:size-7";
// (2 across: 12px on phone-width cards, so nearly every pair fits as is)
const TAG = { lg: "px-3 py-1 text-sm", md: "px-1.5 py-1 text-xs sm:px-2.5 sm:text-[13px]", sm: "px-2 py-0.5 text-xs" };
const MIN_TAG_FONT = 9;

// Condition and brand share one row. When they don't fit (a narrow phone
// card, a long brand like "New Balance"), both shrink by the same amount
// — text and side padding — down to 9px text; past that (never seen at
// phone widths) the brand moves to its own line. Nothing is ever cut
// off with "…". Measured per card, again when the card's width changes.
function useFitTags() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const fit = () => {
      const tags = [...row.children].filter((t) => t.textContent);
      for (const t of tags) {
        t.style.fontSize = "";
        t.style.paddingLeft = "";
        t.style.paddingRight = "";
      }
      if (!tags.length) return;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const needed = () => tags.reduce((sum, t) => sum + t.scrollWidth, 0) + gap * (tags.length - 1);
      const room = row.clientWidth;
      if (needed() <= room) return;
      const base = parseFloat(getComputedStyle(tags[0]).fontSize);
      const basePads = tags.map((t) => parseFloat(getComputedStyle(t).paddingLeft));
      // Text doesn't shrink perfectly evenly: shrink, measure, and nudge
      // again (a few rounds) until the row truly fits
      let scale = 1;
      for (let round = 0; round < 4; round++) {
        const over = needed();
        if (over <= room - 1) break;
        scale = Math.max(MIN_TAG_FONT / base, scale * ((room - 2) / over));
        tags.forEach((t, i) => {
          t.style.fontSize = `${base * scale}px`;
          t.style.paddingLeft = t.style.paddingRight = `${Math.max(4, basePads[i] * scale)}px`;
        });
        if (scale <= MIN_TAG_FONT / base) break;
      }
    };
    fit();
    const watch = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    watch?.observe(row);
    // The font may finish loading after the first measure
    document.fonts?.ready.then(fit).catch(() => {});
    return () => watch?.disconnect();
  }, []);
  return ref;
}

// Brand new (and sealed, graded): solid brand; pre-owned and the rest: the
// soft brand tag (App.css .tag-new / .tag-used)
const NEW_CONDITIONS = ["brand_new", "sealed", "graded"];

const money = (n) => `$${Math.round(Number(n))}`;

export default function CardFace({ item, size = "md", photo, actions, nameTo, footer }) {
  const condition = itemConditionLabel(item);
  const price = Number(item.price);
  const market = item.deal?.market;
  const tagRow = useFitTags();
  // Long keyword-stuffed names end at their first natural break on the
  // card (lib/shortName.js); the full name is the tooltip
  const name = shortName(item.product_name);
  const fullTitle = name !== item.product_name ? item.product_name : undefined;

  return (
    <div className="flex h-full flex-col gap-3 p-2">
      <div className="relative shrink-0">
        <div data-photo-box className="relative aspect-square overflow-hidden rounded-[0.9rem] bg-white">{photo}</div>
        {item.size && (
          <span
            className={`pointer-events-none absolute top-2 right-2 z-[2] rounded-[0.4rem] bg-black/70 font-medium whitespace-nowrap text-white ${SIZE_PILL[size]}`}
          >
            {item.size}
          </span>
        )}
        {item.deal && (
          // Across the photo's width, so the comparison has room to drop
          // down over it; only the chip and the dropdown take taps
          <div className="pointer-events-none absolute inset-x-2 top-2 z-[3] [&>div]:mb-0 [&>div]:flex [&>div>*]:pointer-events-auto [&_.deal-chip]:rounded-[0.4rem]">
            <DealChip item={item} compact={size === "sm"} large={size === "lg"} iconOnlyOnPhones={size === "md"} light down />
          </div>
        )}
      </div>

      {nameTo ? (
        <Link to={nameTo} title={fullTitle} className={`card-title min-h-[2.5em] px-1 text-center leading-tight font-medium text-text text-balance ${NAME[size]}`}>
          {name}
        </Link>
      ) : (
        <p title={fullTitle} className={`card-title min-h-[2.5em] px-1 text-center leading-tight font-medium text-text text-balance ${NAME[size]}`}>
          {name}
        </p>
      )}

      {(condition || item.brand) && (
        // Condition on the left, brand on the right, always one row (they
        // shrink to fit: useFitTags above)
        <div ref={tagRow} className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 sm:px-1">
          {condition ? (
            <span className={`shrink-0 whitespace-nowrap rounded-md font-medium ${NEW_CONDITIONS.includes(item.condition) ? "tag-new" : "tag-used"} ${TAG[size]}`}>
              {condition}
            </span>
          ) : (
            <span />
          )}
          {item.brand && (
            <span className={`ml-auto whitespace-nowrap rounded-md bg-text/10 font-medium text-text ${TAG[size]}`}>
              {item.brand}
            </span>
          )}
        </div>
      )}

      {/* Price on the left, the card's buttons on the right; on a card too
          narrow for both (4 across), the buttons drop to a line of their
          own, still on the right. The price is set without extra line
          height (leading-none), so it centers on the buttons. */}
      <div className="mx-1 mb-1 mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-2 border-t border-border pt-3">
        <span className="flex min-w-min flex-1 basis-0 flex-wrap items-baseline gap-x-1.5 leading-none">
          <span className={`font-bold leading-none tracking-tight text-text ${size === "md" && money(price).length >= 5 ? PRICE_LONG_MD : PRICE[size]}`}>{money(price)}</span>
          {market > price && <span className="text-sm leading-none text-text-muted line-through">{money(market)}</span>}
        </span>
        {actions && <span className={`-mr-2 ml-auto flex shrink-0 items-center ${size === "md" ? COMPACT_ACTIONS : ""} ${size === "sm" ? FULL_ROW_ACTIONS : ""}`}>{actions}</span>}
      </div>
      {footer && <div className="mx-1 mb-1">{footer}</div>}
    </div>
  );
}

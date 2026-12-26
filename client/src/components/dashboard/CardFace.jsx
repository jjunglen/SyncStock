import { Link } from "react-router-dom";
import { itemConditionLabel } from "../../lib/alertOptions.js";
import { DealChip } from "./DealChip.jsx";
import { shortName } from "../../lib/shortName.js";
import { price as inCurrency } from "../../lib/currency.js";

// The face of every product card (signed-in cards: ProductCard.jsx; the
// public tiles: store/ProductTile.jsx), so they always match. A clean,
// left-aligned layout:
//   photo, edge to edge (the card's rounded, clipped box gives it its top
//   corners), with the Good deal chip top left
//   the name, left aligned and in full (never cut off with "…")
//   one quiet line: size (bold) · condition, with the card's small
//   buttons (Track, Share, Details) on its right
//   the price, large, with Buy now and Add to cart beside it (footer)
//
// size: "lg" (List view), "md" (2 across, the default), "sm" (4 across,
// the home page strip). photo: what fills the photo box. actions: small
// buttons for the right of the size line (they keep their taps to
// themselves). nameTo: makes the name a link (the public tiles link it to
// the product's own page, for shoppers and search engines). footer: the
// buying buttons, beside the price (on cards too narrow for both, a line
// of their own under it).

const NAME = { lg: "text-lg", md: "text-[15px] sm:text-base", sm: "text-sm" };
const PRICE = { lg: "text-3xl", md: "text-xl sm:text-2xl", sm: "text-xl" };
const META = { lg: "text-sm", md: "text-xs sm:text-sm", sm: "text-xs" };
// Where the buying buttons go: beside the price when there's room (List
// view, 2 across from tablet up), otherwise under it, full width
const FOOTER = { lg: "w-[min(17rem,60%)]", md: "w-full sm:w-[min(15rem,62%)]", sm: "w-full" };
// The small buttons on phone-width 2-across cards: 28px instead of 32px
const COMPACT_ACTIONS = "max-sm:[&>button]:size-7 max-sm:[&>a]:size-7 max-sm:[&>span]:size-7";

const money = (n) => inCurrency(Math.round(Number(n)));

export default function CardFace({ item, size = "md", photo, actions, nameTo, footer }) {
  const condition = itemConditionLabel(item);
  const price = Number(item.price);
  const market = item.deal?.market;
  // Long keyword-stuffed names end at their first natural break on the
  // card (lib/shortName.js); the full name is the tooltip
  const name = shortName(item.product_name);
  const fullTitle = name !== item.product_name ? item.product_name : undefined;
  const nameClass = `card-title leading-snug font-semibold text-text text-pretty ${NAME[size]}`;

  return (
    <div className="flex h-full flex-col">
      <div className="relative shrink-0">
        <div data-photo-box className="relative aspect-square overflow-hidden bg-white">{photo}</div>
        {item.deal && (
          // Across the photo's width, so the comparison has room to drop
          // down over it; only the chip and the dropdown take taps
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[3] [&>div]:mb-0 [&>div]:flex [&>div>*]:pointer-events-auto [&_.deal-chip]:rounded-[0.45rem]">
            <DealChip item={item} compact={size === "sm"} large={size === "lg"} light down />
          </div>
        )}
      </div>

      <div className={`flex flex-1 flex-col ${size === "lg" ? "p-5" : "p-3 sm:p-4"}`}>
        {nameTo ? (
          <Link to={nameTo} title={fullTitle} className={nameClass}>
            {name}
          </Link>
        ) : (
          <p title={fullTitle} className={nameClass}>
            {name}
          </p>
        )}

        {/* Size · condition, then the card's small buttons on the right
            (they wrap under it on the narrowest cards rather than squeeze) */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className={`min-w-0 flex-1 basis-auto text-text-muted ${META[size]}`}>
            {item.size && <span className="font-semibold text-text">{item.size}</span>}
            {item.size && condition && <span aria-hidden="true"> · </span>}
            {condition}
          </p>
          {actions && (
            <span className={`-mr-2 ml-auto flex shrink-0 items-center ${size === "md" ? COMPACT_ACTIONS : ""}`}>{actions}</span>
          )}
        </div>

        {/* The price (the market price struck through on a deal), with the
            buying buttons beside it */}
        <div className={`mt-auto flex flex-wrap items-center gap-x-3 gap-y-2.5 ${size === "lg" ? "pt-5" : "pt-3 sm:pt-4"}`}>
          <span className="mr-auto flex flex-wrap items-baseline gap-x-1.5 leading-none">
            <span className={`font-bold leading-none tracking-tight text-text ${PRICE[size]}`}>{money(price)}</span>
            {market > price && <span className="text-sm leading-none text-text-muted line-through">{money(market)}</span>}
          </span>
          {footer && <div className={FOOTER[size]}>{footer}</div>}
        </div>
      </div>
    </div>
  );
}

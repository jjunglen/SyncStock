import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LuInfo, LuX, LuArrowRight, LuExternalLink } from "react-icons/lu";
import { useLayout } from "../ui/AnimatedToggleLayout.jsx";
import TrackButton from "../store/TrackButton.jsx";
import CartButton from "../store/CartButton.jsx";
import ShareButton from "../store/ShareButton.jsx";
import CardPhotos from "./CardPhotos.jsx";
import CardFace from "./CardFace.jsx";
import { useDetailsHint, dismissDetailsHint } from "../../lib/detailsHint.js";
import { API_URL } from "../../lib/api.js";
import usePulse from "../../lib/usePulse.js";

// Clicks on the card open the product; these stay inside the card
const keepInCard = (e) => e.stopPropagation();

const iconButton =
  "inline-flex size-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-text/5 hover:text-text";

// "Details" (an info icon and the word, in a soft outline, in the price
// row) — only when the product has a Shopify description; opens the panel
// below. Its width is set inline: the 2-across phone row squares its
// buttons to 28px (CardFace COMPACT_ACTIONS), which would cut the word. If the shopper sits idle on
// the page, one card's button gets a bubble over it, "Want more info on
// this pair?" (lib/detailsHint.js picks the card, once per visit). The
// bubble is part of the button, so tapping it opens Details too.
// tight: 2-across cards, where phone-width rows have no room to spare
// (so no gap there before the button)
function DetailsButton({ item, open, onToggle, tight }) {
  const hinting = useDetailsHint(item.id) && !open;
  return (
    <button
      type="button"
      data-details-hint={item.id}
      onClick={(e) => {
        keepInCard(e);
        dismissDetailsHint();
        onToggle();
      }}
      aria-expanded={open}
      style={{ width: "auto" }}
      className={`relative mr-2 inline-flex h-8 ${tight ? "sm:ml-2" : "ml-2"} items-center gap-1 rounded-lg border border-text/20 px-2 text-xs font-medium whitespace-nowrap details-btn max-sm:mr-1 max-sm:h-7 max-sm:px-[5px] ${
        hinting || open ? "text-text" : "text-text-muted"
      }`}
    >
      <LuInfo size={14} aria-hidden="true" className="max-sm:hidden" />
      Details
      {hinting && (
        <span data-details-hint-bubble role="status" className="details-hint">
          Want more info on this {item.category === "sneakers" ? "pair" : "item"}?
        </span>
      )}
    </button>
  );
}

// The back of the card (the card flips over to show it: flipCard below):
// the product's description from Shopify. Only built while it's showing.
// Always white text on a dark panel (in both themes): fixed colors also
// keep older iPhone/iPad Safari from drawing dark text on a dark panel.
// onOpen: "See condition" opens the full product (condition, notes, sizes)
function DetailsPanel({ item, open, onClose, onOpen }) {
  return (
    <div onClick={keepInCard} className="@container absolute inset-0 z-10 flex flex-col bg-neutral-950/95 text-white">
      <div className="flex items-start justify-between gap-2 px-3 pt-3 pb-2 border-b border-white/10">
        <p className="text-xs font-semibold leading-tight line-clamp-2">{item.product_name}</p>
        <button
          type="button"
          onClick={(e) => {
            keepInCard(e);
            onClose();
          }}
          tabIndex={open ? 0 : -1}
          aria-label="Close details"
          className="shrink-0 p-1 -m-1 text-white/60 hover:text-white"
        >
          <LuX size={16} />
        </button>
      </div>
      <p className="flex-1 overflow-y-auto px-3 py-2.5 text-sm leading-relaxed whitespace-pre-line">
        {item.description}
      </p>
      {/* Buy now on the left (in stock only), See condition on the right.
          Both sit 14px in from the card's edges, so their corners are the
          card's (1.4rem) less 14px: the curves run parallel to the card's.
          On narrow cards (2 across on a phone: under 17rem) they stack,
          each the full width, so neither gets squeezed or cut off */}
      {(onOpen || item.available > 0) && (
        <div className="flex flex-col gap-2 border-t border-white/10 p-3.5 [&>*]:w-full @[17rem]:flex-row @[17rem]:items-center @[17rem]:[&>*]:w-auto">
          {item.available > 0 && <BuyNowButton item={item} inPanel tabIndex={open ? 0 : -1} />}
          {onOpen && (
          <button
            type="button"
            onClick={(e) => {
              keepInCard(e);
              onOpen();
            }}
            tabIndex={open ? 0 : -1}
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(1.4rem-14px)] border border-white/15 px-3.5 text-sm font-medium text-white hover:bg-white/10 @[17rem]:ml-auto @[17rem]:border-transparent"
          >
            See condition <LuArrowRight size={15} aria-hidden="true" />
          </button>
          )}
        </div>
      )}
    </div>
  );
}

// Buy now (in stock only): straight to the store's checkout for this pair
// in a new tab, through the same tracked link as the product view's Buy
// now (/api/redirect), so the tap shows in the merchant's activity and a
// sale gets credited. Its tap stays on the button (doesn't open the
// product). Brand orange (App.css .buy-now-cta), with Add to cart as a
// white square bag button beside it, both beside the price (CardFace).
// It pulses on the tap ("pulse to confirm"), since the checkout opens in
// another tab and this one would otherwise show nothing happened.
// inPanel: the smaller, fixed-width version in the Details panel's footer
function BuyNowButton({ item, compact, inPanel, tabIndex }) {
  const [tapped, setTapped] = useState(false);
  const pulse = usePulse(tapped);
  const buy = (e) => {
    keepInCard(e);
    setTapped(true);
    setTimeout(() => setTapped(false), 700);
    const params = new URLSearchParams({ inventory_id: item.id });
    window.open(`${API_URL}/redirect?${params}`, "_blank");
  };
  return (
    <button
      type="button"
      onClick={buy}
      aria-label={`Buy ${item.product_name} now (opens the store's checkout in a new tab)`}
      title="Buy now: opens the store's checkout in a new tab"
      tabIndex={tabIndex}
      className={`${pulse} buy-now-cta flex items-center justify-center gap-1.5 font-bold ${
        inPanel ? "h-10 flex-none rounded-[calc(1.4rem-14px)] px-5 text-sm" : `min-w-0 flex-1 rounded-[0.75rem] ${compact ? "h-9 text-xs" : "h-10 text-sm"}`
      }`}
    >
      Buy now <LuExternalLink size={compact ? 13 : 15} aria-hidden="true" />
    </button>
  );
}

// The card's background:
//   "liquid": the orange and purple pooled inside each card, still, with a
//             glass edge and sheen (App.css .card-flow.still); the page
//             stays plain
//   "flow":   the same colors drifting slowly (.card-flow)
//   "glass":  the card as frosted glass (a light wash, bright top edge,
//             diagonal sheen, drop shadow) on the plain page (.card-glass)
const CARD_BACKGROUND = "glass";

// The liquid flow behind the card (App.css .card-flow): its blobs move
// only while the card is on screen, so a long grid stays light on iPhones
function CardFlow({ id, still = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (still || !el || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => el.classList.toggle("on", entry.isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, [still]);
  // Each card starts somewhere different in the loop
  const seed = [...String(id)].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return (
    <div ref={ref} className={`card-flow${still ? " still" : ""}`} style={{ "--flow-delay": `-${seed % 13}s` }} aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

// onOpen: opens the product (the dashboard's product view); the details
// panel's "See condition" uses it
// signedIn: adds the Track bell to the price row; in-stock items also get
// Add to cart there (CartButton)
// share: adds the Share button beside the bell (the shopper's dashboard on
// a store site; not the marketing previews, which have no store to link to)
// The card flip (Details, and back): the whole card (its cell: frame,
// border and all) turns a quarter away (App.css .flip-out), the face is
// swapped while it's edge-on, and it turns the last quarter back
// (.flip-in). Two flat half-turns, not a two-sided 3D card: no
// backface-visibility (older iPhone Safari let the front show through,
// mirrored), only the turning card gets a 3D layer (50 of them ran iPhone
// Safari out of memory), and it ends flat, so the text stays sharp. CSS
// animations win over the inline transform Framer Motion sets on the
// cell. Reduce Motion: a quick fade instead (App.css).
const FLIP_EVENT = "syncstock:card-flip";
function playOnce(el, cls, ms) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener("animationend", onEnd);
      resolve();
    };
    const onEnd = (e) => e.target === el && finish();
    el.addEventListener("animationend", onEnd);
    el.classList.add(cls);
    // In case the animation never runs (a card scrolled out of view)
    setTimeout(finish, ms + 100);
  });
}
async function flipCard(cell, swap, dir) {
  if (!cell) return swap();
  cell.style.setProperty("--flip-dir", dir);
  await playOnce(cell, "flip-out", 200);
  flushSync(swap);
  cell.classList.remove("flip-out");
  await playOnce(cell, "flip-in", 280);
  cell.classList.remove("flip-in");
}

// The card's face (photo, deal, size, name, tags, price) is CardFace.jsx,
// shared with the public tiles.
const SIZE_FOR = { list: "lg", "2col": "md", "4col": "sm" };

export default function ProductCard({ item, onOpen, signedIn, share }) {
  const layout = useLayout();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const cardRef = useRef(null);
  const turning = useRef(false);

  // Flip to the back (Details) or the front. The card's cell (CellToggle)
  // is what turns, so the frame turns with it.
  const flipTo = (open) => {
    if (turning.current) return;
    turning.current = true;
    if (open) window.dispatchEvent(new CustomEvent(FLIP_EVENT, { detail: item.id }));
    flipCard(cardRef.current?.parentElement, () => setDetailsOpen(open), 1).finally(() => {
      turning.current = false;
    });
  };
  // One card flipped at a time: another card opening its Details turns
  // this one back
  const flipBack = useRef(null);
  useEffect(() => {
    flipBack.current = () => detailsOpen && flipTo(false);
  });
  useEffect(() => {
    const onFlip = (e) => e.detail !== item.id && flipBack.current();
    window.addEventListener(FLIP_EVENT, onFlip);
    return () => window.removeEventListener(FLIP_EVENT, onFlip);
  }, [item.id]);

  // Details covers the whole card: if the card's top has scrolled up under
  // the header, glide it back into view (just below the 64px header) so
  // the back reads from the start
  const toggleDetails = () => {
    const opening = !detailsOpen;
    flipTo(opening);
    const top = cardRef.current?.getBoundingClientRect().top;
    if (opening && top != null && top < 76) {
      window.scrollBy({ top: top - 80, behavior: "smooth" });
    }
  };
  const hasDetails = !!item.description;
  const size = SIZE_FOR[layout] || "md";

  const actions = (
    <>
      {/* The price row keeps just the quiet icons (Track, Details); buying
          (Buy now, Add to cart) has the line below to itself */}
      {signedIn && item.shopify_product_id && <TrackButton item={item} signedIn variant="row" className="bell-btn" />}
      {share && item.shopify_product_id && <ShareButton item={item} className={size === "md" ? "max-sm:size-7" : ""} />}
      {hasDetails ? (
        <DetailsButton item={item} open={detailsOpen} onToggle={toggleDetails} tight={size === "md"} />
      ) : (
        // The card itself opens the product; the arrow just says so
        <span className={iconButton} aria-hidden="true">
          <LuArrowRight size={16} />
        </span>
      )}
    </>
  );

  return (
    // Fills the card's full height (a grid row is as tall as its tallest
    // card), so the back covers all of it
    <div ref={cardRef} data-card={item.id} className="relative isolate h-full">
      {CARD_BACKGROUND === "glass" ? (
        <div className="card-glass" aria-hidden="true" />
      ) : (
        <CardFlow id={item.id} still={CARD_BACKGROUND === "liquid"} />
      )}
      {/* The front stays in place (hidden) under the back, holding the
          card's height */}
      <div className={`h-full ${detailsOpen ? "invisible" : ""}`}>
      <CardFace
        item={item}
        size={size}
        photo={<CardPhotos item={item} imgClassName="p-2" large={size === "lg"} />}
        actions={actions}
        footer={
          item.available > 0 && (
            <div className="flex items-center gap-1.5">
              <BuyNowButton item={item} compact={size === "sm"} />
              <CartButton item={item} variant="square" compact={size === "sm"} />
            </div>
          )
        }
      />
      </div>
      {hasDetails && detailsOpen && (
        <DetailsPanel
          item={item}
          open
          onClose={() => flipTo(false)}
          onOpen={onOpen && (() => {
            // Straight to the product: the card is simply face up again
            // behind it
            setDetailsOpen(false);
            onOpen();
          })}
        />
      )}
    </div>
  );
}

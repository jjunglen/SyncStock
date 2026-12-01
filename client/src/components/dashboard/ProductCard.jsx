import { useRef, useState } from "react";
import { LuInfo, LuX, LuArrowRight } from "react-icons/lu";
import { useLayout } from "../ui/AnimatedToggleLayout.jsx";
import TrackButton from "../store/TrackButton.jsx";
import CartButton from "../store/CartButton.jsx";
import CardPhotos from "./CardPhotos.jsx";
import CardFace from "./CardFace.jsx";

// Clicks on the card open the product; these stay inside the card
const keepInCard = (e) => e.stopPropagation();

const iconButton =
  "inline-flex size-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-text/5 hover:text-text";

// "Details" (an info icon in the price row) — only when the product has a
// Shopify description; opens the panel below
function DetailsButton({ open, onToggle }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        keepInCard(e);
        onToggle();
      }}
      aria-expanded={open}
      aria-label="Details"
      title="Details"
      className={iconButton}
    >
      <LuInfo size={16} aria-hidden="true" />
    </button>
  );
}

// Slides up over the card with the product's description from Shopify.
// Always white text on a dark panel (in both themes): fixed colors also
// keep older iPhone/iPad Safari from drawing dark text on a dark panel.
// onOpen: "See condition" opens the full product (condition, notes, sizes)
function DetailsPanel({ item, open, onClose, onOpen }) {
  return (
    <div
      onClick={keepInCard}
      aria-hidden={!open}
      className={`absolute inset-0 z-10 flex flex-col bg-neutral-950/95 backdrop-blur-sm text-white transition-transform duration-300 ease-out ${
        open ? "translate-y-0" : "translate-y-full pointer-events-none"
      }`}
    >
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
      {onOpen && (
        <div className="flex justify-end border-t border-white/10 px-3 py-2">
          <button
            type="button"
            onClick={(e) => {
              keepInCard(e);
              onClose();
              onOpen();
            }}
            tabIndex={open ? 0 : -1}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 -mr-1 text-sm font-medium text-white hover:bg-white/10"
          >
            See condition <LuArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

// onOpen: opens the product (the dashboard's product view); the details
// panel's "See condition" uses it
// signedIn: adds the Track bell to the price row; in-stock items also get
// Add to cart there (CartButton)
// The card's face (photo, deal, size, name, tags, price) is CardFace.jsx,
// shared with the public tiles.
const SIZE_FOR = { list: "lg", "2col": "md", "4col": "sm" };

export default function ProductCard({ item, onOpen, signedIn }) {
  const layout = useLayout();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const cardRef = useRef(null);

  // Details covers the whole card: if the card's top has scrolled up under
  // the header, glide it back into view (just below the 64px header) so
  // the panel reads from the start
  const toggleDetails = () => {
    const opening = !detailsOpen;
    setDetailsOpen(opening);
    const top = cardRef.current?.getBoundingClientRect().top;
    if (opening && top != null && top < 76) {
      window.scrollBy({ top: top - 80, behavior: "smooth" });
    }
  };
  const hasDetails = !!item.description;
  const size = SIZE_FOR[layout] || "md";

  const actions = (
    <>
      {/* Add to cart right from the card (in stock only), first and in
          the template's main button so it stands out; then Track */}
      {item.available > 0 && <CartButton item={item} iconOnlyOnPhones={size === "md"} compact={size === "sm"} />}
      {signedIn && item.shopify_product_id && <TrackButton item={item} signedIn variant="row" />}
      {hasDetails ? (
        <DetailsButton open={detailsOpen} onToggle={toggleDetails} />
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
    // card): the hidden details panel sits just below this box, so a
    // shorter box would let it peek out at the bottom
    <div ref={cardRef} className="relative h-full">
      <CardFace
        item={item}
        size={size}
        photo={<CardPhotos item={item} imgClassName="p-2" large={size === "lg"} />}
        actions={actions}
      />
      {hasDetails && <DetailsPanel item={item} open={detailsOpen} onClose={() => setDetailsOpen(false)} onOpen={onOpen} />}
    </div>
  );
}

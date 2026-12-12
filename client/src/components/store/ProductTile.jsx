import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { LuArrowRight } from "react-icons/lu";
import { productPath } from "../../lib/productPath.js";
import TrackButton from "./TrackButton.jsx";
import ShareButton from "./ShareButton.jsx";
import CardPhotos from "../dashboard/CardPhotos.jsx";
import CardFace from "../dashboard/CardFace.jsx";
import { cardImage } from "../../lib/cardImage.js";

// A product on the store's public pages (home, Browse, more like this):
// the same face as the signed-in cards (components/dashboard/CardFace.jsx).
// A tap anywhere opens the product's own page (/p/…); the name is a real
// link to it, so search engines can reach every product without an account.
// Photos swipe right on the tile (CardPhotos: the next photo loads only
// when swiped, resized for cards). Pass signedIn (from useSignedIn) to add
// the Track bell to the price row. The Share button sits beside it.
// swipe={false}: one photo, smaller text and no buttons (the home page's
// moving strip).
export default function ProductTile({ item, className = "", signedIn, swipe = true }) {
  const navigate = useNavigate();
  const to = productPath(item);

  const photo = swipe ? (
    <CardPhotos item={item} imgClassName="p-2" emptyClassName="bg-white" />
  ) : (
    <img
      src={cardImage(item.image_url)}
      alt={item.product_name}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-contain p-2"
    />
  );

  const actions = swipe ? (
    <>
      {signedIn !== undefined && item.shopify_product_id && <TrackButton item={item} signedIn={signedIn} variant="row" />}
      {item.shopify_product_id && <ShareButton item={item} />}
      {/* Just a hint that the card opens: left off phones, where the
          whole card is the tap target and the row needs room (Hick's
          and Fitts's laws: fewer, bigger buttons) */}
      <span className="inline-flex size-8 items-center justify-center rounded-lg text-text-muted max-sm:hidden" aria-hidden="true">
        <LuArrowRight size={16} />
      </span>
    </>
  ) : null;

  return (
    <div
      onClick={(e) => {
        // The name's own link handles its clicks
        if (e.defaultPrevented || e.target.closest("a")) return;
        // Expand the same element: this card's photo grows into the
        // product page's photo (App.css, StoreProduct.jsx). Only the
        // tapped card carries the name, so it's unique on the page.
        const box = e.currentTarget.querySelector("[data-photo-box]");
        if (box && document.startViewTransition) {
          box.style.viewTransitionName = "product-photo";
          const state = { cardPhoto: box.querySelector("img")?.currentSrc || cardImage(item.image_url) };
          // BrowserRouter ignores navigate's viewTransition option, so the
          // page swap runs inside the transition here
          document.startViewTransition(() => flushSync(() => navigate(to, { state })));
          return;
        }
        navigate(to);
      }}
      className={`group relative cursor-pointer overflow-hidden supports-[overflow:clip]:overflow-clip rounded-xl border border-border bg-card transition-colors hover:border-text/20 ${className}`}
    >
      <CardFace item={item} size={swipe ? "md" : "sm"} photo={photo} actions={actions} nameTo={to} />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { cardImage } from "../../lib/cardImage.js";

// A product card's photos, swipeable right on the card (Browse inventory,
// In stock) so shoppers can flip through them without opening it.
// Phones swipe (native scroll-snap); desktops get arrows on hover (and
// trackpad swipes). A tap on a photo still opens the product; the arrows
// keep their clicks inside the card. Dots show where you are.
// Fills its parent (a sized, relative photo box).
//
// Memory: only the first photo loads with the card, and each next one
// only once the shopper starts swiping toward it (a long list of cards
// with every photo loaded ran iPhone Safari out of memory). Photos come
// resized for cards (lib/cardImage.js).
//
// The product page uses it too: fullSize keeps the original photos, and
// index / onIndexChange let its thumbnails pick the photo and follow swipes.
//
// With a mouse: drag the photo sideways to swipe (it snaps to the nearest
// photo, or the next one after a short drag); a drag never counts as a
// click, so it doesn't open the product. Arrows show on hover on any
// screen with a mouse or trackpad.

// Reveal with masks: a photo wipes in as it arrives (App.css .mask-reveal).
// Added on load, so a photo that loaded before the page was ready just shows.
const revealOnLoad = (e) => e.currentTarget.classList.add("mask-reveal");

const MAX_PHOTOS = 8;

export default function CardPhotos({ item, imgClassName = "", emptyClassName = "bg-surface-muted", large = false, fullSize = false, index: shown, onIndexChange }) {
  const photos = useMemo(() => {
    const list = item.image_urls?.length ? item.image_urls : [item.image_url];
    const unique = [...new Set(list.filter(Boolean))];
    return fullSize ? unique : unique.slice(0, MAX_PHOTOS).map((url) => cardImage(url));
  }, [item.image_urls, item.image_url, fullSize]);
  const scroller = useRef(null);
  const [index, setIndex] = useState(0);
  // Photos up to this one have their image loaded
  const [reach, setReach] = useState(0);
  const loadUpTo = (i) => setReach((r) => Math.max(r, Math.min(i, photos.length - 1)));

  // A photo picked from outside (the product page's thumbnails): load it
  // and glide there
  useEffect(() => {
    const el = scroller.current;
    if (shown == null || !el || Math.round(el.scrollLeft / el.clientWidth) === shown) return;
    setReach((r) => Math.max(r, shown));
    el.scrollTo({ left: shown * el.clientWidth, behavior: "smooth" });
  }, [shown]);

  if (!photos.length) return <div className={`h-full w-full ${emptyClassName}`} />;

  if (photos.length === 1) {
    return <img src={photos[0]} alt={item.product_name} loading="lazy" decoding="async" onLoad={revealOnLoad} className={`h-full w-full object-contain ${imgClassName}`} />;
  }

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const at = Math.round(el.scrollLeft / el.clientWidth);
    if (at !== index) onIndexChange?.(at);
    setIndex(at);
    loadUpTo(at + 1);
  };

  // Mouse drag-to-swipe (fingers and trackpads scroll natively)
  const startDrag = (e) => {
    loadUpTo(index + 1);
    const el = scroller.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    const startX = e.clientX;
    const startLeft = el.scrollLeft;
    const width = el.clientWidth;
    let moved = false;
    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        el.style.scrollSnapType = "none";
        el.style.cursor = "grabbing";
      }
      // Rubber band past the edge: before the first photo or after the
      // last, the strip follows the mouse at a third of the distance,
      // then springs back on release (phones bounce on their own)
      const wanted = startLeft - dx;
      const max = el.scrollWidth - width;
      const over = wanted < 0 ? wanted : wanted > max ? wanted - max : 0;
      el.scrollLeft = Math.max(0, Math.min(max, wanted));
      el.style.transition = "";
      el.style.transform = over ? `translateX(${-over / 3}px)` : "";
      loadUpTo(Math.ceil(el.scrollLeft / width) + 1);
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (!moved) return;
      if (el.style.transform) {
        el.style.transition = "transform 450ms cubic-bezier(.2,1.5,.4,1)";
        el.style.transform = "";
      }
      const dx = ev.clientX - startX;
      const from = Math.round(startLeft / width);
      // A short drag (a sixth of the photo) is enough to move one photo
      const to = Math.abs(dx) > width / 6 ? from + (dx < 0 ? 1 : -1) : from;
      const target = Math.max(0, Math.min(photos.length - 1, to));
      el.style.cursor = "";
      el.scrollTo({ left: target * width, behavior: "smooth" });
      // Put snapping back once the glide has arrived (snapping mid-glide
      // could pull it back to where it started)
      const started = performance.now();
      const settle = () => {
        if (Math.abs(el.scrollLeft - target * width) < 2 || performance.now() - started > 1000) {
          el.scrollLeft = target * width;
          el.style.scrollSnapType = "";
          return;
        }
        requestAnimationFrame(settle);
      };
      requestAnimationFrame(settle);
      // The click that ends a drag doesn't open the product
      el.addEventListener(
        "click",
        (c) => {
          c.preventDefault();
          c.stopPropagation();
        },
        { capture: true, once: true },
      );
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const go = (e, step) => {
    e.preventDefault();
    e.stopPropagation();
    const el = scroller.current;
    if (!el) return;
    const next = (index + step + photos.length) % photos.length;
    loadUpTo(Math.max(next, index + 1));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };

  const arrow = `absolute top-1/2 -translate-y-1/2 z-[1] hidden items-center justify-center rounded-full bg-white/90 text-neutral-800 shadow-sm ring-1 ring-black/10 transition-opacity hover:bg-white [@media(hover:hover)]:flex opacity-0 group-hover/photos:opacity-100 focus-visible:opacity-100 ${
    large ? "h-10 w-10" : "h-8 w-8"
  }`;

  return (
    <div className="group/photos relative h-full w-full">
      <div
        ref={scroller}
        onScroll={onScroll}
        // A finger (or mouse) on the photo: the next photo starts loading;
        // a mouse can drag to swipe
        onPointerDown={startDrag}
        onMouseEnter={() => loadUpTo(1)}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [@media(hover:hover)]:cursor-grab"
        aria-label={`${photos.length} photos of ${item.product_name}`}
      >
        {photos.map((src, i) =>
          i <= reach ? (
            <img
              key={src}
              src={src}
              alt={i === 0 ? item.product_name : `${item.product_name}, photo ${i + 1}`}
              loading="lazy"
              decoding="async"
              draggable={false}
              onLoad={revealOnLoad}
              className={`h-full w-full shrink-0 snap-center snap-always object-contain ${imgClassName}`}
            />
          ) : (
            <div key={src} className="h-full w-full shrink-0 snap-center snap-always" aria-hidden="true" />
          ),
        )}
      </div>

      <button type="button" onClick={(e) => go(e, -1)} aria-label="Previous photo" className={`${arrow} left-2`}>
        <LuChevronLeft size={large ? 20 : 16} aria-hidden="true" />
      </button>
      <button type="button" onClick={(e) => go(e, 1)} aria-label="Next photo" className={`${arrow} right-2`}>
        <LuChevronRight size={large ? 20 : 16} aria-hidden="true" />
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1" aria-hidden="true">
        {photos.map((src, i) => (
          <span
            key={src}
            className={`h-1.5 rounded-full transition-all ${i === index ? "w-3 bg-neutral-800" : "w-1.5 bg-neutral-400/70"}`}
          />
        ))}
      </div>
    </div>
  );
}

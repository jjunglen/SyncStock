import { flushSync } from "react-dom";

// "Expand the same element": the shoe pop-up (ProductModal) grows out of
// the card's photo, and shrinks back into it on close, with a View
// Transition. The card's photo box (CardFace [data-photo-box], inside
// ProductCard [data-card]) and the pop-up's photo share the name
// "product-photo" for the moment of the swap only (two at once would
// cancel it). No card on screen (opened from an alert link), no View
// Transitions or reduced motion: it just opens and closes.

const cardPhoto = (id) =>
  document.querySelector(`[data-card="${CSS.escape(String(id))}"] [data-photo-box]`);

const canAnimate = () =>
  typeof document !== "undefined" &&
  !!document.startViewTransition &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function popOpen(id, open) {
  const box = canAnimate() && cardPhoto(id);
  if (!box) return open();
  box.style.viewTransitionName = "product-photo";
  document.startViewTransition(() => {
    box.style.viewTransitionName = "";
    flushSync(open);
  });
}

export function popClose(id, close) {
  const box = canAnimate() && cardPhoto(id);
  if (!box) return close();
  const t = document.startViewTransition(() => {
    flushSync(close);
    box.style.viewTransitionName = "product-photo";
  });
  t.finished.finally(() => {
    box.style.viewTransitionName = "";
  });
}

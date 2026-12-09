import { useSyncExternalStore } from "react";

// "Want more info on this pair?": when a shopper sits still on their
// product cards for a while, one card's Details (info) button gets a small
// bubble pointing at it. Only one card at a time (the one with a Details
// button nearest the middle of the screen), and once per visit
// (sessionStorage), so it never nags. Scrolling, typing or tapping
// anywhere puts it away; moving the mouse doesn't (that's how they'd reach
// it). It also goes away on its own.
//
// Cards opt in by putting data-details-hint={item.id} on their Details
// button and reading useDetailsHint(item.id).

const IDLE_MS = 8000;
const SHOW_MS = 12000;
const SEEN_KEY = "syncstock:details-hint-seen";

let current = null;
let idleTimer = null;
let hideTimer = null;
const subs = new Set();

const seen = () => {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* private mode: it may show again next visit */
  }
};

const set = (id) => {
  if (current === id) return;
  current = id;
  subs.forEach((fn) => fn());
};

const pick = () => {
  if (seen() || document.visibilityState !== "visible") return;
  // Not while the product view (or any full-screen panel) is open
  if (document.querySelector(".fixed.inset-0.z-50")) return;
  const mid = window.innerHeight / 2;
  let best = null;
  let bestDistance = Infinity;
  for (const button of document.querySelectorAll("[data-details-hint]")) {
    if (button.getAttribute("aria-expanded") === "true") continue;
    const r = button.getBoundingClientRect();
    // Fully on screen, clear of the 64px header, with room above for the bubble
    if (!r.width || r.top < 140 || r.bottom > window.innerHeight - 8) continue;
    const distance = Math.abs((r.top + r.bottom) / 2 - mid);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = button;
    }
  }
  if (!best) return;
  markSeen();
  set(best.dataset.detailsHint);
  hideTimer = setTimeout(() => set(null), SHOW_MS);
};

const restartIdle = () => {
  clearTimeout(idleTimer);
  if (!seen()) idleTimer = setTimeout(pick, IDLE_MS);
};

// Any real activity: put the bubble away and start the idle clock over
// (a tap on the bubble or its button is left alone: their click opens
// Details, which hides the bubble itself)
const onActivity = (e) => {
  if (current && e?.target?.closest?.("[data-details-hint-bubble], [data-details-hint]")) return;
  clearTimeout(hideTimer);
  set(null);
  restartIdle();
};
// Mouse movement only restarts the clock (it never hides the bubble)
const onMove = () => {
  if (!current) restartIdle();
};

const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart"];

const subscribe = (fn) => {
  subs.add(fn);
  if (subs.size === 1) {
    ACTIVITY.forEach((e) => window.addEventListener(e, onActivity, { capture: true, passive: true }));
    // The page's own scroll only (a photo strip settling inside a card
    // fires scroll events too, and isn't the shopper)
    window.addEventListener("scroll", onActivity, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    restartIdle();
  }
  return () => {
    subs.delete(fn);
    if (subs.size === 0) {
      ACTIVITY.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      window.removeEventListener("scroll", onActivity);
      window.removeEventListener("pointermove", onMove);
      clearTimeout(idleTimer);
      clearTimeout(hideTimer);
      current = null;
    }
  };
};

export function useDetailsHint(id) {
  return useSyncExternalStore(subscribe, () => current === String(id), () => false);
}

export function dismissDetailsHint() {
  clearTimeout(hideTimer);
  set(null);
}

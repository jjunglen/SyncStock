import { useLayoutEffect } from "react";

// Closing a pop-up: it shrinks back into the card or button it came from, so
// the eye lands where it left off. Every way of closing gets it (the X, the
// dimmed page, Escape, Back). What moves is a copy: the pop-up itself is
// already gone, so nothing waits on the animation.

const MS = 380;
const EASE = "cubic-bezier(.4, 0, .15, 1)";
// A pop-up can open a moment after the tap (it saved something first)
const TAP_MS = 5000;
const CARD = ".k-card, .k-dealcard, .k-row, .k-all";
const PHOTO = ".k-tile, .k-all-photo, .k-thumb";

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
export const openSheets = (kind = ".k-sheet") => document.querySelectorAll(`.k-over:not(.k-away) ${kind}`).length;

// ---- What was tapped last, and which pop-up it was in
let tap = null;
let swiped = 0;
const cameFrom = new WeakMap(); // pop-up → what opened it
if (typeof window !== "undefined") {
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target.closest?.(CARD) || e.target.closest?.("button, a, summary, [role='button']");
      if (el) tap = { el, sheet: el.closest(".k-sheet"), at: Date.now() };
    },
    true,
  );
  // Swiping back on a phone already slides the page away
  window.addEventListener("popstate", (e) => {
    if (e.hasUAVisualTransition) swiped = Date.now();
  });
}

const opener = () => {
  if (!tap || Date.now() - tap.at > TAP_MS) return null;
  // One pop-up in place of another goes back to where the first came from
  return tap.el.isConnected ? tap.el : cameFrom.get(tap.sheet) || null;
};

// Where on the screen it goes back to, when that's still in view
const landing = (el, isShoe) => {
  if (!el?.isConnected) return null;
  const spot = (isShoe && el.querySelector(PHOTO)) || el;
  const r = spot.getBoundingClientRect();
  const seen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
  return seen ? r : null;
};

// The same thing to look at, already settled and scrolled the same way
const copyOf = (over, sheet) => {
  const ghost = over.cloneNode(true);
  const box = ghost.children[[...over.children].indexOf(sheet)];
  ghost.classList.add("k-away");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  const scrolled = [sheet, ...sheet.querySelectorAll(".k-body, .k-track")].map((el) => [el.scrollLeft, el.scrollTop]);
  const settle = () => [box, ...box.querySelectorAll(".k-body, .k-track")].forEach((el, i) => el.scrollTo({ left: scrolled[i][0], top: scrolled[i][1], behavior: "instant" }));
  const typed = [...sheet.querySelectorAll("input, textarea")].map((el) => el.value);
  box.querySelectorAll("input, textarea").forEach((el, i) => {
    if (el.type !== "file") el.value = typed[i];
  });
  return { ghost, box, settle };
};

const leave = (sheet, from) => {
  const over = sheet.parentElement;
  if (!over || calm() || document.hidden || Date.now() - swiped < 400) return;
  const parent = over.parentNode;
  const r = sheet.getBoundingClientRect();
  const isShoe = sheet.classList.contains("k-sheet-shoe");
  const hero = isShoe ? sheet.querySelector(".k-hero")?.getBoundingClientRect() : null;
  const radius = getComputedStyle(sheet).borderRadius;
  const before = openSheets();
  const { ghost, box, settle } = copyOf(over, sheet);
  // Once the page has settled: did it close, or did another take its place?
  queueMicrotask(() => {
    if (sheet.isConnected || !parent.isConnected || openSheets() >= before + (sheet.matches(".k-sheet") ? 0 : 1)) return;
    const side = sheet.classList.contains("k-sheet-side");
    const to = side ? null : landing(from, isShoe);
    Object.assign(box.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, maxHeight: "none", margin: "0", transformOrigin: "0 0", willChange: "transform" });
    ghost.firstElementChild.style.animation = box.style.animation = "none";
    parent.appendChild(ghost);
    settle();
    ghost.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS * 0.8, easing: "ease-out", fill: "forwards" });

    let frames;
    if (to) {
      // A pair's photo lands on its card's photo; anything else, whole
      const top = hero ? Math.max(hero.top, r.top) : 0;
      const showing = hero && Math.min(hero.bottom, r.bottom) - top > hero.height * 0.6;
      const b = showing ? { x: hero.left - r.left, y: hero.top - r.top, w: hero.width, h: hero.height } : { x: 0, y: 0, w: r.width, h: r.height };
      const s = Math.max(to.width / b.w, to.height / b.h);
      const w = to.width / s;
      const h = to.height / s;
      const x = b.x + (b.w - w) / 2;
      const y = b.y + (showing ? (b.h - h) / 2 : 0);
      const corner = Math.min(20, to.height / 2) / s;
      frames = [
        { transform: "none", clipPath: `inset(0px 0px 0px 0px round ${radius})`, opacity: 1 },
        { opacity: 1, offset: 0.88 },
        { transform: `translate(${to.left - r.left - x * s}px, ${to.top - r.top - y * s}px) scale(${s})`, clipPath: `inset(${y}px ${r.width - x - w}px ${r.height - y - h}px ${x}px round ${corner}px)`, opacity: 0 },
      ];
    } else {
      // Nothing left to go back to: the way it came
      const away = side ? "translateX(100%)" : window.innerWidth < 700 ? "translateY(60%)" : "translateY(12px) scale(.98)";
      frames = [{ transform: "none", opacity: 1 }, { transform: away, opacity: side ? 1 : 0 }];
    }
    const move = box.animate(frames, { duration: to ? MS : MS * 0.75, easing: EASE, fill: "forwards" });
    const done = () => ghost.remove();
    move.onfinish = done;
    move.oncancel = done;
    setTimeout(done, MS * 3); // a tab put away mid-way
    // What it lands on gives a little, like something was set down
    if (to && !from.matches(".k-row, .k-all")) from.animate([{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], { duration: 260, delay: MS * 0.75, easing: "ease-out" });
    else if (to && from.matches(".k-row")) from.animate([{ background: "var(--k-tile)" }, { background: "transparent" }], { duration: 600, delay: MS * 0.6, easing: "ease-out" });
  });
};

// box: the pop-up's panel, beside its dimmed page
export function useLeave(box) {
  useLayoutEffect(() => {
    const sheet = box.current;
    const from = opener();
    if (from) cameFrom.set(sheet, from);
    return () => leave(sheet, from);
  }, [box]);
}

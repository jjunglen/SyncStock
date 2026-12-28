// How a tap looks on the shopper site and in the phone app. The orange
// follows what you can see, never the invisible room around it:
//   a button with a shape (filled or outlined) fills from the fingertip,
//   an icon on its own glows and makes its own move (data-tap below),
//   words on their own turn orange for a moment.
// Played with element.animate, so React's classes are never touched.
const MOVES = {
  bell: { transformOrigin: ["50% 10%", "50% 10%"], rotate: ["0deg", "16deg", "-12deg", "7deg", "0deg"], ms: 600 },
  hop: { translate: ["0 0", "0 -4px", "0 1px", "0 0"], rotate: ["0deg", "-7deg", "2deg", "0deg"], ms: 460 },
  fly: { translate: ["0 0", "3px -3px", "0 0"], scale: [1, 1.12, 1], ms: 460 },
  left: { translate: ["0 0", "-4px 0", "0 0"], ms: 360 },
  right: { translate: ["0 0", "4px 0", "0 0"], ms: 360 },
  turn: { rotate: ["0deg", "90deg"], ms: 340 },
  pop: { scale: [1, 0.84, 1.08, 1], ms: 380 },
};
const EASE = "cubic-bezier(.3, .7, .3, 1)";
const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const seen = (e) => e && e.getClientRects().length > 0;

const hasShape = (css) => {
  const clear = /^(transparent|rgba\(.*, 0\))$/.test(css.backgroundColor);
  return !clear || (parseFloat(css.borderTopWidth) > 0 && parseFloat(css.borderLeftWidth) > 0);
};

// A drop of orange behind the button's words and icon, gone when it's done.
// Tags of its own, so no "button span" style reaches it.
const drop = (el, css, x, y, size, clip) => {
  const box = document.createElement("k-ink");
  box.setAttribute("aria-hidden", "true");
  if (clip) box.style.overflow = "hidden";
  const dot = document.createElement("k-dot");
  dot.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
  box.append(dot);
  if (css.position === "static") el.dataset.ink = "rel";
  else el.dataset.ink = "";
  el.append(box);
  const run = dot.animate({ transform: ["scale(.1)", "scale(1)"], opacity: clip ? [1, 0.92, 0] : [0.5, 0.42, 0] }, { duration: clip ? 620 : 520, easing: "ease-out", fill: "forwards" });
  run.onfinish = run.oncancel = () => {
    box.remove();
    if (!el.querySelector(":scope > k-ink")) delete el.dataset.ink;
  };
};

export function lookTap(el, e) {
  if (!el.animate || calm()) return;
  const css = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const icon = [...el.querySelectorAll(".k-swap, svg")].find(seen);
  const words = el.innerText?.trim();
  const shape = hasShape(css);
  const tab = el.classList.contains("k-tab");

  if (icon) {
    const { ms, ...move } = MOVES[el.dataset.tap] || MOVES.pop;
    icon.animate(move, { duration: ms, easing: "ease-out" });
  }
  if (shape) {
    // Borders sit outside the box the drop is placed in
    const inX = r.left + (parseFloat(css.borderLeftWidth) || 0);
    const inY = r.top + (parseFloat(css.borderTopWidth) || 0);
    const pointed = e?.clientX > 0 || e?.clientY > 0; // not from a keyboard
    const x = pointed ? e.clientX - inX : r.width / 2;
    const y = pointed ? e.clientY - inY : r.height / 2;
    drop(el, css, x, y, 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)), true);
    // The wider the button, the less it dips, so all move the same few points
    const dip = 1 - Math.min(0.08, 7 / r.width);
    el.animate({ scale: [1, dip, 1 + (1 - dip) / 4, 1] }, { duration: 420, easing: EASE });
  } else if (icon && (!words || tab)) {
    const i = icon.getBoundingClientRect();
    drop(el, css, i.left + i.width / 2 - r.left, i.top + i.height / 2 - r.top, Math.max(i.width, i.height) * 1.9, false);
  } else {
    const glow = getComputedStyle(el).getPropertyValue("--k-pulse").trim() || "#ff7a1f";
    el.animate({ color: [glow, css.color] }, { duration: 520, easing: "ease-in" });
  }
}

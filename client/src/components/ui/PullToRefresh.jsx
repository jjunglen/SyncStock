import { useEffect, useRef } from "react";
import { LuArrowDown, LuLoaderCircle } from "react-icons/lu";

// Pull to refresh, like Instagram: at the top of the page, pull down
// (a finger on phones; a two-finger trackpad pull or the mouse wheel past
// the top on computers) and the page itself comes down with it, with a
// rubber-band give, showing a spinner in the gap above. Let go past the
// line and the page eases back to hold the spinner while it checks for
// new stock, then snaps back up; let go short of it and it just snaps
// back. onRefresh returns a promise; the spinner stays until it settles
// (and at least a moment, so it reads as a check).
//
// targetRef: the page content that moves (below the fixed header; never
// anything fixed: a transform would pin fixed children to it). Its
// transform is cleared once it's back, so it's only moved mid-pull.
// Everything follows the finger directly (styles set on the elements, no
// re-render per move). It never starts while a pop-up is open, or when
// the page isn't at the very top, and a mostly sideways swipe (a card's
// photos) cancels it. App.css stops the browser's own bounce and reload
// while this is on the page (html:has([data-pull-refresh])).

const TRIGGER = 72; // px the page has come down that refreshes on release
const MAX = 150; // the most it comes down (the rubber band's stretch)
const REST = 60; // where it holds while refreshing
const WHEEL_TRIGGER = 240; // px of wheel/trackpad pull past the top
const MIN_SPIN = 700;
const SNAP = "transform 420ms cubic-bezier(.22, 1, .36, 1)";
const SIZE = 36; // the spinner circle

// Rubber band: the further it's pulled, the less it gives
const stretch = (dy) => MAX * (1 - Math.exp(-dy / 260));

// A pop-up (modal, drawer, sheet) is open: they lock the page's scroll or
// mark themselves modal
const popupOpen = () =>
  document.body.style.overflow === "hidden" || !!document.querySelector('[aria-modal="true"]');

export default function PullToRefresh({ onRefresh, targetRef, top = 64 }) {
  const ref = useRef(null);
  const latest = useRef(onRefresh);
  useEffect(() => {
    latest.current = onRefresh;
  });

  useEffect(() => {
    const el = ref.current;
    const icon = el?.children[0];
    const spinner = el?.children[1];
    if (!el || !icon || !spinner) return;
    let busy = false;
    let wasReady = false;
    let clearTimer = null;

    const animate = (on) => {
      const page = targetRef?.current;
      el.style.transition = on ? `${SNAP}, opacity 250ms` : "none";
      if (page) page.style.transition = on ? SNAP : "none";
    };
    // pull: how far the page has come down
    const show = (pull, spinning = false) => {
      const page = targetRef?.current;
      clearTimeout(clearTimer);
      if (page) page.style.transform = `translate3d(0, ${pull}px, 0)`;
      // The circle sits in the middle of the gap the page leaves
      el.style.transform = `translate(-50%, ${Math.max(pull / 2 - SIZE / 2, -SIZE)}px)`;
      el.style.opacity = pull > 8 ? String(Math.min(1, (pull - 8) / 40)) : "0";
      const p = Math.min(pull / TRIGGER, 1);
      el.dataset.ready = p >= 1 ? "1" : "";
      // A tick on Android the moment letting go would refresh
      if (p >= 1 && !wasReady && !spinning) navigator.vibrate?.(8);
      wasReady = p >= 1;
      // The arrow turns as it's pulled (pointing up once letting go will
      // refresh), then a spinner while it checks
      icon.style.display = spinning ? "none" : "";
      spinner.style.display = spinning ? "" : "none";
      icon.style.transform = `rotate(${p >= 1 ? 180 : p * 150}deg)`;
    };
    // Snap back up; once there, the page's transform is cleared
    const settle = () => {
      animate(true);
      show(0);
      clearTimer = setTimeout(() => {
        const page = targetRef?.current;
        if (page) {
          page.style.transform = "";
          page.style.transition = "";
        }
      }, 450);
    };
    const run = () => {
      busy = true;
      animate(true);
      show(REST, true);
      const started = Date.now();
      Promise.resolve(latest.current?.())
        .catch(() => {})
        .finally(() =>
          setTimeout(() => {
            busy = false;
            settle();
          }, Math.max(0, MIN_SPIN - (Date.now() - started))),
        );
    };

    // Touch
    let start = null;
    let pull = 0;
    const onStart = (e) => {
      if (busy || window.scrollY > 0 || e.touches.length !== 1 || popupOpen()) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      pull = 0;
    };
    const onMove = (e) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      // Sideways (a card's photos), upward, or the page has scrolled: not a pull
      if ((pull === 0 && Math.abs(dx) > Math.abs(dy)) || dy <= 0 || window.scrollY > 0) {
        if (pull > 0) settle();
        start = null;
        return;
      }
      e.preventDefault();
      if (pull === 0) animate(false);
      pull = stretch(dy);
      show(pull);
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      if (pull >= TRIGGER) run();
      else if (pull > 0) settle();
    };

    // Trackpad / mouse wheel past the top. A pull only counts if the
    // gesture began at the top, so a scroll's momentum arriving there
    // doesn't refresh.
    let wheel = 0;
    let lastWheel = 0;
    let gestureAtTop = false;
    let wheelIdle = null;
    const onWheel = (e) => {
      if (busy || popupOpen()) return;
      const now = Date.now();
      if (now - lastWheel > 300) {
        gestureAtTop = window.scrollY <= 0;
        wheel = 0;
      }
      lastWheel = now;
      if (!gestureAtTop || window.scrollY > 0 || e.deltaY >= 0) return;
      wheel -= e.deltaY;
      animate(false);
      show(stretch((wheel / WHEEL_TRIGGER) * 200));
      clearTimeout(wheelIdle);
      if (wheel >= WHEEL_TRIGGER) {
        wheel = 0;
        gestureAtTop = false; // one refresh per gesture
        run();
      } else {
        wheelIdle = setTimeout(() => !busy && settle(), 250);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      clearTimeout(wheelIdle);
      clearTimeout(clearTimer);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("wheel", onWheel);
    };
  }, [targetRef]);

  return (
    <div
      ref={ref}
      data-pull-refresh
      role="status"
      aria-label="Pull down to check for new stock"
      style={{ top, transform: `translate(-50%, -${SIZE}px)`, opacity: 0, width: SIZE, height: SIZE }}
      className="pointer-events-none fixed left-1/2 z-30 flex items-center justify-center rounded-full border border-border bg-surface text-text-muted shadow-md data-[ready=1]:text-text"
    >
      <LuArrowDown size={17} aria-hidden="true" className="transition-transform duration-150" />
      <LuLoaderCircle size={17} aria-hidden="true" className="animate-spin" style={{ display: "none" }} />
    </div>
  );
}

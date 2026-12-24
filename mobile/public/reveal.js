// Opening the app: the logo turns into a window onto the page, then grows
// until the page fills the screen. It starts exactly where the phone's own
// logo screen leaves off (Splash.imageset), so the two look like one.
//
// The app runs this before every page: its own screens (App.jsx says when to
// open) and a store's site, which opens by itself once there's something to
// see. Only the first page of a launch gets it: a store page is told with
// #launch=<time>. Plain script, no build step: CapacitorView.swift adds this
// file to every page as it is.
(() => {
  if (window.__reveal || window.top !== window.self && !window.__boot) return;
  const own = window.__boot ? !window.__boot.store : location.protocol === "capacitor:";
  const told = /^#launch=(\d+)$/.exec(window.__launch ?? location.hash);
  // Too late (a slow connection): the app already opened on "Opening"
  const launch = told ? Date.now() - told[1] < 4000 : own && !(window.__search ?? location.search);
  if (told && !window.__boot) history.replaceState(history.state, "", location.pathname + location.search);
  if (!launch) return;

  // The logo in the logo screen's own measurements: 2732 across, as wide as
  // the phone's longer side. The second S is the first one mirrored.
  const FULL = 2732;
  const S = "M1358.3 1318H1275A14 14 0 0 0 1261 1332V1334.500A14 14 0 0 0 1275 1348.500H1317A44 44 0 0 1 1361 1392.500V1408A44 44 0 0 1 1317 1452H1265A44 44 0 0 1 1221 1408V1400.300H1261V1408.500A8.500 8.500 0 0 0 1269.500 1417H1313A8.500 8.500 0 0 0 1321.500 1408.500V1392A9.500 9.500 0 0 0 1312 1382.500H1267A46.500 48.500 0 0 1 1220.500 1334V1332A51 51 0 0 1 1271.500 1281H1318.500A41 41 0 0 1 1358.300 1318Z";
  const DOT = { x: 1367, y: 1253.4, r: 25.3 };
  const ink = new Path2D(S);
  ink.addPath(new Path2D(S), new DOMMatrix([-1, 0, 0, 1, 2733, 0]));
  const dot = new Path2D();
  dot.arc(DOT.x, DOT.y, DOT.r, 0, 7);

  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const back = dark ? "#131417" : "#fff";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483647;touch-action:none";
  const pen = canvas.getContext("2d");
  let started = 0;
  let corners = 0; // the size at which the page fills the screen
  let over = false;

  // solid: how much of the logo's own color is left. size: 1 = as drawn.
  const draw = (solid, size) => {
    const w = innerWidth;
    const h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const unit = (Math.max(w, h) / FULL) * dpr;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalCompositeOperation = "source-over";
    pen.globalAlpha = 1;
    pen.fillStyle = back;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    // It grows from the dot: the one part of the logo that ends up covering
    // the whole screen
    const x = canvas.width / 2 + (DOT.x - FULL / 2) * unit;
    const y = canvas.height / 2 + (DOT.y - FULL / 2) * unit;
    pen.setTransform(unit * size, 0, 0, unit * size, x - DOT.x * unit * size, y - DOT.y * unit * size);
    pen.globalCompositeOperation = "destination-out";
    pen.fill(ink);
    pen.fill(dot);
    if (solid > 0) {
      pen.globalCompositeOperation = "source-over";
      pen.globalAlpha = solid;
      pen.fillStyle = dark ? "#fbfbfb" : "#0b0b0b";
      pen.fill(ink);
      pen.fillStyle = "#04f490";
      pen.fill(dot);
    }
    // The size at which the dot alone covers the farthest corner
    return Math.hypot(Math.max(x, canvas.width - x), Math.max(y, canvas.height - y)) / (DOT.r * unit) + 1;
  };

  const finish = () => {
    if (over) return;
    over = true;
    window.__reveal.waiting = false;
    removeEventListener("resize", still);
    // Give the memory back straight away
    canvas.width = canvas.height = 0;
    canvas.remove();
  };
  const still = () => !started && draw(1, 1);

  const FADE = 150;
  const GROW = 200; // starts growing
  const END = 950;
  // A faint tint stays while it's small, so the shape shows even over a page
  // the same color as the logo screen
  const TINT = 0.16;
  const step = (now) => {
    if (over) return;
    const t = now - started;
    if (t >= (calm ? 250 : END)) return finish();
    if (calm) canvas.style.opacity = 1 - t / 250;
    else {
      const g = Math.max(0, (t - GROW) / (END - GROW));
      const solid = t < FADE ? 1 - (1 - TINT) * (t / FADE) : TINT * (1 - g);
      corners = draw(solid, corners ** (g * g * (1.6 - 0.6 * g)));
    }
    requestAnimationFrame(step);
  };
  const open = () => {
    if (started || over) return;
    window.__reveal.waiting = false;
    canvas.style.pointerEvents = "none";
    requestAnimationFrame((now) => {
      if (over) return;
      started = now || 1;
      requestAnimationFrame(step);
    });
    // Whatever happens, never leave it covering the page
    setTimeout(finish, 2000);
  };

  window.__reveal = { waiting: true, open };
  corners = draw(1, 1);
  addEventListener("resize", still);
  document.documentElement.append(canvas);
  if (own) return;

  // ---- A store's site. Edge to edge from the first moment (the site does
  // the same a little later, client/src/lib/native.js)
  const cover = () => {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta && !/viewport-fit/.test(meta.content)) meta.content += ", viewport-fit=cover";
    return meta;
  };
  const watch = new MutationObserver(() => cover() && watch.disconnect());
  if (!cover()) watch.observe(document.documentElement, { childList: true, subtree: true });

  // Open once its items are drawn and the photos on screen have arrived, or
  // after 3 seconds with whatever is there
  const began = Date.now();
  let drawn = 0;
  const look = setInterval(() => {
    const root = document.getElementById("root");
    const there = root && root.innerText.trim().length > 40 && !root.querySelector(".k-ghosts, .k-loading, [aria-label^=Loading], .animate-spin, .animate-pulse");
    if (there) drawn ||= Date.now();
    else drawn = 0;
    const onScreen = (i) => {
      const b = i.getBoundingClientRect();
      return b.width && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0;
    };
    const photos = !drawn || [...root.querySelectorAll("img")].every((i) => i.complete || !onScreen(i));
    if (!(drawn && (photos || Date.now() - drawn > 700)) && Date.now() - began < 3000) return;
    clearInterval(look);
    open();
  }, 60);
})();

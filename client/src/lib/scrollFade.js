// Masked scroll edges: any row marked data-scroll-fade gets data-fade =
// "right", "left" or "both" while there's more to scroll that way, and
// App.css fades that edge out. Nothing to scroll, no fade (so a row that
// fits keeps its crisp edges). One watcher for the whole site (main.jsx).
function update(el) {
  const max = el.scrollWidth - el.clientWidth;
  const left = el.scrollLeft > 2;
  const right = max > 2 && el.scrollLeft < max - 2;
  const fade = left && right ? "both" : left ? "left" : right ? "right" : "";
  if (el.dataset.fade !== fade) el.dataset.fade = fade;
}

export function installScrollFade() {
  if (typeof document === "undefined" || typeof ResizeObserver === "undefined") return;
  const sizes = new ResizeObserver((entries) => entries.forEach((e) => update(e.target)));
  const seen = new WeakSet();
  const scan = () =>
    document.querySelectorAll("[data-scroll-fade]").forEach((el) => {
      if (seen.has(el)) return update(el);
      seen.add(el);
      sizes.observe(el);
      update(el);
    });
  document.addEventListener(
    "scroll",
    (e) => e.target instanceof Element && e.target.hasAttribute("data-scroll-fade") && update(e.target),
    true,
  );
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
}

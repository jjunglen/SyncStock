// Runs first in the pretend phone's page: waits for its sample data, then
// starts the app. Storage is per store, like the real site's.
(() => {
  window.addEventListener("message", function begin({ data }) {
    if (data?.type !== "boot") return;
    window.removeEventListener("message", begin);
    const boot = (window.__boot = data.boot);
    const memory = (all) => ({
      getItem: (k) => (k in all ? all[k] : null),
      setItem: (k, v) => void (all[k] = String(v)),
      removeItem: (k) => void delete all[k],
      get length() { return Object.keys(all).length; },
      key: (i) => Object.keys(all)[i] ?? null,
      clear: () => Object.keys(all).forEach((k) => delete all[k]),
    });
    const place = boot.store || "app";
    Object.defineProperty(window, "localStorage", { value: memory((boot.db.storage[place] ||= {})) });
    Object.defineProperty(window, "sessionStorage", { value: memory((boot.db.session[place] ||= {})) });
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      const c = /prefers-color-scheme:\s*(dark|light)/.exec(q);
      return c ? { matches: (c[1] === "dark") === boot.dark, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : real(q);
    };
    // The app's own screens read ?stores=1 and friends from the address
    if (!boot.store) window.__search = boot.search ? `?${boot.search}` : "";
    document.documentElement.style.setProperty("--p-top", `${boot.top}px`);
    document.documentElement.style.setProperty("--p-bottom", `${boot.bottom}px`);
    // The phone app adds this to every page (ios/App/App/CapacitorView.swift)
    const reveal = document.getElementById("reveal");
    if (reveal && !boot.web) {
      window.__launch = boot.launch || "";
      new Function(reveal.textContent)();
    }
    window.__start();
  });
  window.parent.postMessage({ from: "syncstock", type: "ready" }, "*");
})();

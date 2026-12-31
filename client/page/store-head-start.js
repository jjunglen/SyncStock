/* global __LOOK__, __API__ */
// A store's shopper page, before the app's own files have even arrived:
// starts loading the screens (Look) and what's in stock, all at once,
// instead of one after the other. look/data.js picks the stock up. Put into
// index.html as it's built (vite.config.js), which fills in __LOOK__ and __API__.
(function () {
  try {
    var store = /^([a-z0-9-]+)\.syncstock\.io$/.exec(location.hostname);
    if (!store || /^(www|api|app|jape)$/.test(store[1])) return;
    if (!/^\/(browse|preview|store|store\/(dashboard|profile|sell|track)|p\/.+)?\/?$/.test(location.pathname)) return;
    if (localStorage.getItem("syncstock_look") === "old") return;
    __LOOK__.forEach(function (file) {
      var link = document.createElement("link");
      link.rel = /\.css$/.test(file) ? "preload" : "modulepreload";
      if (link.rel === "preload") link.as = "style";
      link.href = file;
      document.head.appendChild(link);
    });
    if (!__API__) return;
    var early = fetch(__API__ + "/inventory/catalog", { credentials: "include" });
    early.catch(function () {});
    window.__earlyStock = early;
  } catch {
    // The app loads it all itself
  }
})();

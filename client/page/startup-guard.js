// Written into the page itself by vite.config.js (not bundled), so it works
// when the app's own files don't load. Each deploy renames those files and
// removes the old ones: a page fetched just before the switch asks for files
// that are gone, which left it blank. This loads the page again instead,
// waiting a little longer each time, and after a few tries shows a Refresh
// button. Once the app has started (main.jsx sets __appStarted) it does
// nothing; files missing later are main.jsx's vite:preloadError.
// Plain old JavaScript on purpose: it isn't rewritten for older iPhones.
(function () {
  var KEY = "syncstock_startup_tries";
  var WAITS = [0, 2000, 5000, 8000];
  var handled = false;

  // Pages with their text already in them (www) stay as they are
  function say(text, withButton) {
    var root = document.getElementById("root");
    if (!root || root.childNodes.length) return;
    var box = document.createElement("div");
    box.id = "startup-note";
    box.setAttribute("role", "status");
    box.style.cssText =
      "position:fixed;top:0;right:0;bottom:0;left:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font:500 17px/1.5 system-ui,-apple-system,sans-serif;background:#fff;color:#18181b";
    var line = document.createElement("p");
    line.style.cssText = "margin:0;max-width:320px";
    line.textContent = text;
    box.appendChild(line);
    if (withButton) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = "Refresh";
      button.style.cssText =
        "margin-top:20px;min-height:48px;padding:0 28px;border:0;border-radius:999px;font:inherit;font-weight:600;background:#18181b;color:#fff;cursor:pointer";
      button.onclick = function () {
        location.reload();
      };
      box.appendChild(button);
    }
    document.body.appendChild(box);
  }

  function whenReady(fn) {
    if (document.body && document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  function giveUp() {
    whenReady(function () {
      say("This page didn't load. Check your connection, then refresh.", true);
    });
  }

  function recover() {
    if (handled || window.__appStarted) return;
    handled = true;
    var tries;
    // The count is kept for a minute, so a real outage can't reload forever.
    // Where it can't be kept, don't reload at all.
    try {
      var saved = JSON.parse(sessionStorage.getItem(KEY)) || {};
      tries = Date.now() - saved.at < 60000 ? saved.n : 0;
      if (tries >= WAITS.length || navigator.onLine === false) {
        sessionStorage.removeItem(KEY);
        return giveUp();
      }
      sessionStorage.setItem(KEY, JSON.stringify({ n: tries + 1, at: Date.now() }));
    } catch {
      return giveUp();
    }
    if (WAITS[tries]) {
      whenReady(function () {
        say("Getting the latest version…");
      });
    }
    setTimeout(function () {
      location.reload();
    }, WAITS[tries]);
  }

  // A file that fails to load reports on its own tag, so listen on the way down
  window.addEventListener(
    "error",
    function (event) {
      var el = event.target;
      if (!el || (el.tagName !== "SCRIPT" && el.tagName !== "LINK")) return;
      if (el.tagName === "LINK" && el.rel !== "stylesheet") return;
      if ((el.src || el.href || "").indexOf(location.origin + "/assets/") === 0) recover();
    },
    true
  );
})();

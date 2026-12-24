import { boot, db } from "./demo.js";
import { leave } from "./phone.js";
import * as os from "./overlays.js";

// The app puts window.Capacitor on a store's page before anything else runs,
// so this is the prototype's first import. The same calls, pretend answers.
// boot.web: the same store as a plain website, to check that one too.
if (boot.store && !boot.web) {
  window.Capacitor = {
    isNativePlatform: () => true,
    openShell: (q) => leave({ search: new URLSearchParams(q).toString() }),
    Plugins: {
      Haptics: { impact: async () => {} },
      StatusBar: { setStyle: async ({ style }) => window.parent.postMessage({ from: "syncstock", type: "bar", dark: style === "DARK" }, "*") },
      Browser: { open: async ({ url }) => os.page(url) },
      Share: { share: async ({ text }) => os.share(text) },
      App: { addListener: () => {} },
      Preferences: { get: async ({ key }) => ({ value: typeof db.prefs[key] === "object" ? JSON.stringify(db.prefs[key]) : db.prefs[key] || "" }), set: async ({ key, value }) => void (db.prefs[key] = value) },
      FirebaseMessaging: {
        addListener: () => {},
        checkPermissions: async () => ({ receive: db.prefs.notify || "prompt" }),
        requestPermissions: async () => {
          if (!db.prefs.notify) db.prefs.notify = (await os.allow('"SyncStock" would like to send you notifications', "Notifications may include alerts, sounds and icon badges.")) ? "granted" : "denied";
          return { receive: db.prefs.notify };
        },
        getToken: async () => ({ token: "demo-phone" }),
      },
    },
  };
}

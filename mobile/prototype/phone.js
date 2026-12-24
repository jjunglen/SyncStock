// Stands in for mobile/src/phone.js
import { boot, db } from "./demo.js";
import * as os from "./overlays.js";

export const leave = (next) => window.parent.postMessage({ from: "syncstock", type: "go", next, db }, "*");

export const saved = {
  get: async (key) => (db.prefs[key] ? structuredClone(db.prefs[key]) : null),
  set: async (key, value) => {
    db.prefs[key] = structuredClone(value);
  },
};
export const tap = () => {};
export const showPage = (url) => os.page(url);
export const opening = () => !!window.__reveal?.waiting;
export const open = () => window.__reveal?.open();
export const goTo = (url) => {
  const u = new URL(url);
  u.searchParams.delete("app");
  setTimeout(() => leave({ store: u.hostname.split(".")[0], path: u.pathname + u.search, launch: u.hash }), 350);
};
export const ready = () => {};
export const scan = async () => {
  if (!db.prefs.camera && !(db.prefs.camera = await os.allow('"SyncStock" would like to access the camera', "SyncStock uses the camera to scan a store's QR code."))) throw new Error("off");
  return os.camera();
};
export const hasGoogle = true;
export const signInWith = async (provider) => ((await os.signIn(provider)) ? {} : null);
export const forgetSignIn = () => {};
export const pushToken = async () => db.prefs.push_token || "";
export const forgetPush = () => {
  db.prefs.push_token = "";
};
export const onLink = (fn) => {
  boot.onLink = fn;
};

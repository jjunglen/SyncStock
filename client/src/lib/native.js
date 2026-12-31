import { installEasyKeyboard } from "./easyKeyboard.js";

// The site's side of the SyncStock phone app (mobile/). Inside the app,
// window.Capacitor is there on every *.syncstock.io page, with the phone's
// own features as plugins. In a browser all of this does nothing.
const cap = () => (typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.() ? window.Capacitor : null);
export const native = () => !!cap();
export const plugin = (name) => cap()?.Plugins?.[name] || null;

// The app's own screens (find a store, sign in, your stores) are files in
// the app. Opening them leaves the store's site.
export const toApp = (params = {}) => {
  const q = new URLSearchParams(params);
  if (cap()?.openShell) cap().openShell(Object.fromEntries(q)); // the prototype
  else window.location.assign(`capacitor://localhost/index.html?${q}`);
};

// The stores they've opened in the app, last used first. The app keeps the
// list on the phone (mobile/src/App.jsx).
const STORE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const myStores = async () => {
  try {
    const { value } = await plugin("Preferences").get({ key: "me" });
    return (JSON.parse(value)?.stores || []).filter((s) => STORE.test(s?.subdomain || "") && s.name).map(({ subdomain, name, logo_url }) => ({ subdomain, name, logo_url }));
  } catch {
    return [];
  }
};

// A page that isn't the store's (checkout, policies): over the app, with a
// Done button, so they come back to where they were
export const openOver = (url) => {
  plugin("Browser")?.open({ url, presentationStyle: "fullscreen" }).catch(() => {});
};

// A light tap under the finger. Only for things that change something.
export const tapFelt = () => {
  plugin("Haptics")?.impact({ style: "LIGHT" }).catch(() => {});
};

// Kept by the app for every store: which phone token is getting push ("" = off)
const PUSH_KEY = "push_token";
const savedToken = async () => (await plugin("Preferences")?.get({ key: PUSH_KEY }))?.value || "";
export const appPush = {
  status: async () => {
    const { receive } = await plugin("FirebaseMessaging").checkPermissions();
    if (receive === "denied") return "denied";
    return receive === "granted" && (await savedToken()) ? "subscribed" : "not-subscribed";
  },
  on: async (send) => {
    const { receive } = await plugin("FirebaseMessaging").requestPermissions();
    if (receive !== "granted") throw new Error("Notifications are off for SyncStock. Turn them on in your phone's Settings.");
    const { token } = await plugin("FirebaseMessaging").getToken();
    await send(token);
    await plugin("Preferences").set({ key: PUSH_KEY, value: token });
  },
  off: async (send) => {
    const token = await savedToken();
    if (token) await send(token);
    await plugin("Preferences").set({ key: PUSH_KEY, value: "" });
  },
};

// A link to a store from outside (a notification, a text, a scanned code)
export const openLink = (url) => {
  let to;
  try {
    to = new URL(url);
  } catch {
    return;
  }
  if (to.protocol !== "https:" || !/^[a-z0-9-]+\.syncstock\.io$/.test(to.hostname)) return;
  if (to.hostname === window.location.hostname) window.location.assign(to.pathname + to.search);
  else toApp({ open: to.href });
};

export function setupNative() {
  if (!native()) return;
  installEasyKeyboard(plugin("Keyboard"));
  // Edge to edge: look.css keeps clear of the clock and the home bar
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover");
  document.documentElement.classList.add("k-native");
  plugin("App")?.addListener("appUrlOpen", ({ url }) => openLink(url));
  plugin("FirebaseMessaging")?.addListener("notificationActionPerformed", ({ notification }) => openLink(notification?.data?.url));
  // Links to anywhere else open over the app. (Texts and emails are the
  // phone's own: it handles sms: and mailto: itself.)
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || !/^https?:$/.test(a.protocol) || a.host === window.location.host) return;
    e.preventDefault();
    openOver(a.href);
  });
}

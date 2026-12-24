import { registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Preferences } from "@capacitor/preferences";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { CapacitorBarcodeScanner } from "@capacitor/barcode-scanner";
import { SocialLogin } from "@capgo/capacitor-social-login";
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from "./settings.js";

// Everything the app's screens ask of the phone, in one place. The
// prototype swaps this file for a pretend phone (prototype/phone.js).

// By name: importing the package would also bring Firebase's whole website
// library, which a phone never uses
const FirebaseMessaging = registerPlugin("FirebaseMessaging");

const quiet = (p) => p.catch(() => {});

export const saved = {
  get: async (key) => {
    const { value } = await Preferences.get({ key });
    try {
      return value ? JSON.parse(value) : null;
    } catch {
      return null;
    }
  },
  set: (key, value) => (value == null ? Preferences.remove({ key }) : Preferences.set({ key, value: JSON.stringify(value) })),
};

export const tap = () => quiet(Haptics.impact({ style: ImpactStyle.Light }));
export const showPage = (url) => quiet(Browser.open({ url }));
// The opening animation (public/reveal.js): the logo covers the first page
// of a launch until it's told to open. Later pages have nothing to open.
export const opening = () => !!window.__reveal?.waiting;
export const open = () => window.__reveal?.open();
// replace: swiping back from a store never lands on "Opening"
export const goTo = (url) => window.location.replace(url);
export const ready = (dark) => {
  quiet(StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }));
  quiet(SplashScreen.hide({ fadeOutDuration: 200 }));
};

// Reads one QR code. "" when they close the camera; throws when the camera
// is off for the app.
export const scan = async () => {
  try {
    const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({ hint: 0, scanInstructions: "Point at the store's QR code", cameraDirection: 1 });
    return ScanResult || "";
  } catch (e) {
    if (/cancel/i.test(e?.message || "")) return "";
    throw e;
  }
};

export const hasGoogle = !!GOOGLE_IOS_CLIENT_ID;
let started = null;
const start = () =>
  (started ||= SocialLogin.initialize({
    apple: { useProperTokenExchange: true },
    ...(hasGoogle && { google: { iOSClientId: GOOGLE_IOS_CLIENT_ID, iOSServerClientId: GOOGLE_WEB_CLIENT_ID, mode: "online" } }),
  }));

// → what the server needs to check it, or null when they backed out
export const signInWith = async (provider) => {
  await start();
  try {
    const { result } = await SocialLogin.login({ provider, options: { scopes: provider === "apple" ? ["email", "name"] : ["email", "profile"] } });
    if (provider === "google") return { id_token: result.idToken };
    const { givenName, familyName } = result.profile || {};
    return { identity_token: result.idToken, authorization_code: result.authorizationCode, full_name: [givenName, familyName].filter(Boolean).join(" ") };
  } catch (e) {
    if (/cancel|1001/i.test(`${e?.message} ${e?.code}`)) return null;
    throw e;
  }
};
export const forgetSignIn = () => quiet(start().then(() => (hasGoogle ? SocialLogin.logout({ provider: "google" }) : null)));

// The phone's push token when notifications are on ("" when off). Turned on
// from a store's page, after the first alert (client/src/lib/native.js).
export const pushToken = async () => {
  const { value } = await Preferences.get({ key: "push_token" });
  if (!value) return "";
  const { receive } = await FirebaseMessaging.checkPermissions();
  if (receive !== "granted") return "";
  // The phone can change it; the newest one is what works
  const { token } = await FirebaseMessaging.getToken();
  if (token !== value) await Preferences.set({ key: "push_token", value: token });
  return token;
};
export const forgetPush = () => quiet(Preferences.set({ key: "push_token", value: "" }));

// Links and tapped notifications that open the app
export const onLink = (fn) => {
  App.addListener("appUrlOpen", ({ url }) => fn(url));
  quiet(FirebaseMessaging.addListener("notificationActionPerformed", ({ notification }) => fn(notification?.data?.url)));
};

import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "./api.js";
import { readStoreLink, safePath, storeUrl } from "./link.js";
import * as phone from "./phone.js";
import { Email, Find, Offline, Opening, SignIn, Sizes, Stores, TryIt, Verify, Welcome } from "./screens.jsx";

// The app's own screens: everything before a store is open, and moving
// between stores. A store itself is its live site, opened inside the app.
//
// It comes back here with a note in the address (client/src/lib/native.js):
//   ?stores=1            "Your stores"
//   ?find=1|scan         a new store, from the one that's open
//   ?signin=login&store=&to=   signing in, then back to that page
//   ?open=https://…      a link or notification for another store
//   ?signedout=1|deleted, ?left=store

// Kept on the phone: { token, account, stores: [{ subdomain, name, logo_url }] }.
// The first store is the one they used last.
const EMPTY = { token: null, account: null, stores: [] };
const brief = (s) => ({ subdomain: s.subdomain, name: s.name, logo_url: s.logo_url || null, wear: s.wear ?? (s.categories || s.enabled_categories || []).some((c) => c === "sneakers" || c === "clothing") });
const inFront = (list, s) => [brief(s), ...list.filter((x) => x.subdomain !== s.subdomain)].slice(0, 50);

export default function App() {
  const [me, setMe] = useState(EMPTY);
  const [at, setAt] = useState({ screen: "start" });
  const now = useRef(EMPTY);
  const turn = useRef(0);
  const left = useRef(false); // on the way to a store's page

  const keep = useCallback((changes) => {
    now.current = { ...now.current, ...changes };
    setMe(now.current);
    return phone.saved.set("me", now.current);
  }, []);
  const show = useCallback((screen, more = {}) => {
    turn.current += 1; // anything still loading for the last screen is dropped
    setAt({ ...more, screen });
    window.scrollTo(0, 0);
  }, []);

  // ---- Opening a store
  const enter = useCallback(async (store, to = "/") => {
    left.current = false;
    show("opening", { store, to });
    const mine = turn.current;
    const { token } = now.current;
    const wrong = (why) => mine === turn.current && show("offline", { store, to, why });
    let url = storeUrl(store.subdomain, to);
    if (token) {
      const res = await ask("POST", `/app/stores/${store.subdomain}/open`, { token, body: { to: safePath(to) } });
      if (mine !== turn.current) return;
      if (res.status === 404) {
        await keep({ stores: now.current.stores.filter((s) => s.subdomain !== store.subdomain) });
        return wrong(`${store.name} isn't on SyncStock right now.`);
      }
      // Logged out everywhere from another device: look around, then sign in again
      if (res.status === 401) await keep({ token: null, account: null });
      else if (!res.ok) return wrong(res.message);
      else url = res.data.url;
    } else {
      // Nothing to ask for, but is there a connection?
      const res = await ask("GET", "/store", { store: store.subdomain });
      if (mine !== turn.current) return;
      if (!res.ok) return wrong(res.status === 404 ? `${store.name} isn't on SyncStock right now.` : res.message);
    }
    await keep({ stores: inFront(now.current.stores, store) });
    // Still behind the logo: the store's page takes over from it
    phone.goTo(phone.opening() ? `${url}#launch=${Date.now()}` : url);
    left.current = true;
    // The page never came (a tunnel, a dropped signal)
    setTimeout(() => wrong("This is taking longer than it should. Check your connection and try again."), 15000);
  }, [keep, show]);

  // Signed in and sizes known: into the store, or on to picking one
  const onward = useCallback((store, to) => {
    const { account, stores } = now.current;
    if (account?.needs_sizes && (!store || store.wear !== false)) show("sizes", { store, to });
    else if (store) enter(store, to);
    else show(stores.length ? "stores" : "find");
  }, [enter, show]);

  // A store picked, scanned or linked to. New here: signing in comes first,
  // with a way around it.
  const pick = useCallback((store, to = "/") => {
    if (now.current.token || now.current.stores.length) enter(store, to);
    else show("signin", { store: brief(store), to, first: true });
  }, [enter, show]);

  // → a message when it isn't a store they can open
  const openLink = useCallback(async (text) => {
    const link = readStoreLink(text);
    if (!link) return "That isn't a store on SyncStock. Check the address, or ask the store for its link.";
    const known = now.current.stores.find((s) => s.subdomain === link.store);
    if (known) return pick(known, link.to), "";
    const res = await ask("GET", "/store", { store: link.store });
    if (res.status === 404) return `We couldn't find "${link.store}" on SyncStock. Check the spelling, or ask the store for its link.`;
    if (!res.ok) return res.message;
    pick({ ...res.data, subdomain: link.store }, link.to);
    return "";
  }, [pick]);

  const signedIn = useCallback(async (data, store, to) => {
    await keep({ token: data.token, account: data.account });
    // Stores they joined on the web come along
    const res = await ask("GET", "/app/stores", { token: data.token });
    if (res.ok) {
      const have = new Set(now.current.stores.map((s) => s.subdomain));
      await keep({ stores: [...now.current.stores, ...res.data.yours.filter((s) => !have.has(s.subdomain)).map(brief)] });
    }
    const push = await phone.pushToken().catch(() => "");
    if (push) ask("POST", "/app/devices", { token: data.token, body: { token: push, platform: "ios" } });
    onward(store, to);
  }, [keep, onward]);

  const signOut = useCallback(async () => {
    const { token } = now.current;
    const push = await phone.pushToken().catch(() => "");
    if (token && push) await ask("DELETE", "/app/devices", { token, body: { token: push } });
    phone.forgetPush();
    phone.forgetSignIn();
    await keep({ token: null, account: null });
  }, [keep]);

  // ---- Starting up
  useEffect(() => {
    let live = true;
    phone.onLink((url) => live && url && openLink(url));
    (async () => {
      const kept = await phone.saved.get("me").catch(() => null);
      now.current = { ...EMPTY, ...kept };
      if (!live) return;
      setMe(now.current);
      const ask4 = new URLSearchParams(window.location.search);
      window.history.replaceState(null, "", window.location.pathname);
      const { token, account, stores } = now.current;
      const find = (sub) => stores.find((s) => s.subdomain === sub) || (sub ? { subdomain: sub, name: "this store", logo_url: null } : null);

      if (ask4.has("signedout")) {
        const deleted = ask4.get("signedout") === "deleted";
        await signOut();
        if (deleted) await keep(EMPTY);
        show("welcome", { note: deleted ? "Your account is deleted." : "You're logged out." });
      } else if (ask4.has("left")) {
        const rest = stores.filter((s) => s.subdomain !== ask4.get("left"));
        await keep({ stores: rest });
        show(rest.length ? "stores" : "find");
      } else if (ask4.has("signin")) {
        const store = find(ask4.get("store"));
        const to = safePath(ask4.get("to"));
        // Still signed in to the app, the store's own login just ran out:
        // one try at going straight back, then they sign in
        const again = sessionStorage.getItem("retried") === store?.subdomain;
        if (token && store && !again) {
          sessionStorage.setItem("retried", store.subdomain);
          enter(store, to);
        } else {
          sessionStorage.removeItem("retried");
          show("signin", { store, to, mode: ask4.get("signin") });
        }
      } else if (ask4.has("open")) {
        const note = await openLink(ask4.get("open"));
        if (note) show(stores.length ? "stores" : "welcome", { note });
      } else if (ask4.has("find")) show("find", { inside: true, scan: ask4.get("find") === "scan" });
      else if (ask4.has("stores")) show("stores");
      else if (token && account?.needs_sizes && !stores.length) show("find");
      else if (stores.length) enter(stores[0]);
      else show("welcome");
      phone.ready(document.documentElement.dataset.theme !== "light");
    })();
    return () => {
      live = false;
    };
  }, [enter, keep, openLink, show, signOut]);

  // ---- Light or dark, as the phone is set
  useEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const set = () => {
      document.documentElement.dataset.theme = dark.matches ? "dark" : "light";
      if (at.screen !== "start") phone.ready(dark.matches);
    };
    set();
    dark.addEventListener("change", set);
    return () => dark.removeEventListener("change", set);
  }, [at.screen]);

  // ---- The logo opens onto the first screen. On the way into a store it
  // waits for the store's page, unless that's slow.
  useEffect(() => {
    if (at.screen === "start") return undefined;
    if (at.screen !== "opening") return void phone.open();
    const asking = setTimeout(() => !left.current && phone.open(), 2500);
    const leaving = setTimeout(phone.open, 6500);
    return () => {
      clearTimeout(asking);
      clearTimeout(leaving);
    };
  }, [at.screen]);

  const home = me.stores.length ? "stores" : "welcome";
  const p = { me, at, show, pick, enter, openLink, signedIn, home };
  const { screen } = at;
  return (
    <div className="k-root s-root" key={screen}>
      {screen === "welcome" && <Welcome {...p} />}
      {screen === "preview" && <TryIt {...p} />}
      {screen === "find" && <Find {...p} />}
      {screen === "signin" && <SignIn {...p} />}
      {screen === "email" && <Email {...p} />}
      {screen === "verify" && <Verify {...p} />}
      {screen === "sizes" && <Sizes {...p} saveSizes={(account) => keep({ account })} next={() => (at.store ? enter(at.store, at.to) : show(me.stores.length ? "stores" : "find"))} />}
      {screen === "stores" && <Stores {...p} signOut={async () => { await signOut(); show("welcome", { note: "You're logged out." }); }} />}
      {screen === "opening" && <Opening store={at.store} />}
      {screen === "offline" && <Offline {...p} />}
    </div>
  );
}

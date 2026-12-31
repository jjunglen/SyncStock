import { useEffect, useRef, useState } from "react";
import { FaApple } from "react-icons/fa6";
import { FcGoogle } from "react-icons/fc";
import { LuBell, LuChevronLeft, LuChevronRight, LuCloudOff, LuEye, LuEyeOff, LuLink, LuMail, LuPlus, LuScanLine, LuSearch, LuX } from "react-icons/lu";
import { SIZES_BY_CATEGORY } from "../../client/src/lib/categories.js";
import { sizeLabel } from "../../client/src/look/items.js";
import { nextField } from "../../client/src/lib/easyKeyboard.js";
import { useLeave } from "../../client/src/look/leave.js";
import Preview from "../../client/src/look/preview.jsx";
import { SAMPLE_KINDS } from "../../client/src/look/previewKinds.js";
import markDark from "../../client/public/brand/syncstock-mark-dark.png";
import markLight from "../../client/public/brand/syncstock-mark.png";
import { ask } from "./api.js";
import * as phone from "./phone.js";

const KIND = { sneakers: "Sneakers", clothing: "Clothing", trading_cards: "Trading cards" };
const kindsOf = (s) => (s.categories || []).map((c) => (c === "other" ? s.other_name || "More" : KIND[c])).filter(Boolean);

// ---- Pieces
const Mark = ({ size = 40 }) => (
  <picture className="s-mark" style={{ height: size }}>
    <img className="s-onlight" src={markDark} alt="SyncStock" />
    <img className="s-ondark" src={markLight} alt="" />
  </picture>
);
export function Logo({ store, big = false }) {
  const [bad, setBad] = useState(false);
  return (
    <span className={`s-logo ${big ? "s-logo-big" : ""}`} aria-hidden="true">
      {store.logo_url && !bad ? <img src={store.logo_url} alt="" onError={() => setBad(true)} /> : <b>{store.name.replace(/^the /i, "")[0]?.toUpperCase()}</b>}
    </span>
  );
}
const Back = ({ onClick }) => <button type="button" className="k-back s-back" data-tap="left" aria-label="Back" onClick={onClick}><LuChevronLeft /></button>;
const Oops = ({ children }) => (children ? <p className="s-oops" role="alert">{children}</p> : null);
const Head = ({ title, children }) => <div className="s-head"><h1>{title}</h1>{children && <p>{children}</p>}</div>;

// The camera, and what it found. Shared by every screen that offers it.
function useScan(openLink) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const scan = async () => {
    setError("");
    try {
      const found = await phone.scan();
      if (!found) return;
      setBusy(true);
      setError(await openLink(found));
    } catch {
      setError("SyncStock can't use the camera. Allow it in your phone's Settings, or search for the store.");
    } finally {
      setBusy(false);
    }
  };
  return { scan, error, busy };
}

// ================================================================ First open
// No store picked yet, so it shows each kind of thing stores sell
const DIALS = [
  { row: ["9", "9.5", "10", "10.5", "11"], title: "Back in your size", text: "Size 10 just landed" },
  { row: ["S", "M", "L", "XL", "2XL"], title: "Back in your size", text: "Size L just landed" },
  { row: ["Packs", "Cards", "Boxes"], title: "Back in stock", text: "Your card just landed", words: true },
  { row: ["Lamps", "Tables", "Chairs"], title: "Back in stock", text: "Your table just landed", words: true },
];
// Twice around, then it rests on the first
function Dial() {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (turn >= DIALS.length * 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const next = setTimeout(() => setTurn(turn + 1), 3000);
    return () => clearTimeout(next);
  }, [turn]);
  const { row, title, text, words } = DIALS[turn % DIALS.length];
  const mine = Math.floor(row.length / 2);
  return (
    <div className="s-dial" aria-hidden="true" key={turn}>
      <div className={`s-dial-row ${words ? "s-words" : ""}`}>
        <span className="s-side">{row.slice(0, mine).map((z) => <span key={z}>{z}</span>)}</span>
        <span className="s-mine">{row[mine]}</span>
        <span className="s-side">{row.slice(mine + 1).map((z) => <span key={z}>{z}</span>)}</span>
      </div>
      <div className="s-ping"><i><LuBell /></i><span><b>{title}</b><br />{text}</span></div>
    </div>
  );
}
export function Welcome({ show, openLink, at, me }) {
  const { scan, error, busy } = useScan(openLink);
  return (
    <main className="s-page s-welcome">
      <Mark />
      <Dial />
      <div className="s-bottom">
        {at.note && <p className="s-note" role="status">{at.note}</p>}
        <Head title="Never miss a restock">Shoes, clothing, cards and more. We'll alert you when it's back.</Head>
        <Oops>{error}</Oops>
        <button type="button" className="k-go" onClick={() => show(me.stores.length ? "stores" : "find")}>{me.stores.length ? "Your stores" : "Find your store"}</button>
        <button type="button" className="k-go k-line1" disabled={busy} onClick={scan}><LuScanLine aria-hidden="true" />Scan a store's code</button>
        <div className="s-pair">
          <button type="button" className="k-quiet" onClick={() => show("preview")}>Try it first</button>
          <button type="button" className="k-quiet" onClick={() => show("signin", { back: "welcome" })}>I have an account</button>
        </div>
      </div>
    </main>
  );
}

// What an alert is like, before picking a store. Samples only.
export const TryIt = ({ show, me }) => (
  <main className="s-page s-try">
    <Preview kinds={SAMPLE_KINDS} onBack={() => show("welcome")}>
      <button type="button" className="k-go" onClick={() => show(me.stores.length ? "stores" : "find")}>{me.stores.length ? "Your stores" : "Find your store"}</button>
    </Preview>
  </main>
);

// ================================================================ Find a store
let directory = null;
export function Find({ me, at, show, home, pick, enter, openLink }) {
  const [list, setList] = useState(directory);
  const [failed, setFailed] = useState("");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [link, setLink] = useState(false);
  const { scan, error, busy } = useScan(openLink);
  const load = async () => {
    setFailed("");
    const res = await ask("GET", "/directory");
    if (res.ok) setList((directory = res.data));
    else setFailed(res.message);
  };
  useEffect(() => {
    if (!directory) load();
    if (at.scan) scan();
  }, []);
  const kinds = [...new Set((list || []).flatMap(kindsOf))];
  const words = q.trim().toLowerCase();
  const found = (list || []).filter((s) => (!kind || kindsOf(s).includes(kind)) && `${s.name} ${s.subdomain}`.toLowerCase().includes(words));
  return (
    <main className="s-page">
      {/* Came from inside a store: back is back in it */}
      <Back onClick={() => (at.inside && me.stores.length ? enter(me.stores[0]) : show(home))} />
      <Head title={at.inside ? "Find a new store" : "Find your store"} />
      <div className="s-seek">
        <label className="k-find"><LuSearch aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Store name" aria-label="Store name" autoComplete="off" autoCorrect="off" enterKeyHint="search" /></label>
        <button type="button" className="s-scan" aria-label="Scan a store's code" disabled={busy} onClick={scan}><LuScanLine /></button>
      </div>
      <Oops>{error}</Oops>
      {kinds.length > 1 && (
        <div className="s-kinds" role="group" aria-label="What they sell">
          {["", ...kinds].map((k) => <button key={k} type="button" className={`k-pill ${kind === k ? "k-on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{k || "All"}</button>)}
        </div>
      )}
      <div aria-live="polite">
        {!list && !failed && <ul className="s-list s-ghosts" aria-label="Loading"><li /><li /><li /></ul>}
        {failed && <div className="s-none"><p>{failed}</p><button type="button" className="k-go k-line1" onClick={load}>Try again</button></div>}
        {list && !found.length && <p className="s-none">{words ? `No store called "${q.trim()}" here. If a store gave you a code or a link, use that.` : "No stores here yet."}</p>}
        {found.length > 0 && (
          <ul className="s-list">
            {found.map((s) => (
              <li key={s.subdomain}>
                <button type="button" onClick={() => pick(s)}><Logo store={s} /><span className="k-grow"><b>{s.name}</b><span className="k-mute">{kindsOf(s).join(", ")}</span></span><LuChevronRight aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" className="s-link" onClick={() => setLink(true)}><LuLink aria-hidden="true" />Have a store's link? Type it in</button>
      {link && <LinkSheet openLink={openLink} onClose={() => setLink(false)} />}
    </main>
  );
}

function LinkSheet({ openLink, onClose }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(await openLink(text));
    setBusy(false);
  };
  return (
    <Sheet title="Open a store's link" onClose={onClose}>
      <form className="s-form" onSubmit={go}>
        <label>Store link<input value={text} onChange={(e) => setText(e.target.value)} placeholder="yourstore.syncstock.io" autoCapitalize="none" autoCorrect="off" autoComplete="off" inputMode="url" autoFocus /></label>
        <Oops>{error}</Oops>
        <button type="submit" className="k-go" disabled={busy || !text.trim()}>{busy ? "Looking" : "Open store"}</button>
      </form>
    </Sheet>
  );
}

export function Sheet({ title, onClose, children }) {
  const box = useRef(null);
  useLeave(box);
  useEffect(() => {
    const before = document.activeElement;
    if (!box.current.contains(before)) box.current.focus({ preventScroll: true });
    const key = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div className="k-over">
      <div className="k-shade" onClick={onClose} />
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="k-sheet">
        <div className="k-head"><div><h2>{title}</h2></div><button type="button" className="k-ring" data-tap="turn" aria-label="Close" onClick={onClose}><LuX /></button></div>
        <div className="k-body s-body">{children}</div>
      </section>
    </div>
  );
}

// ================================================================ Signing in
const Legal = () => (
  <p className="s-legal">By continuing you agree to the <button type="button" onClick={() => phone.showPage("https://www.syncstock.io/terms")}>Terms</button> and <button type="button" onClick={() => phone.showPage("https://www.syncstock.io/privacy")}>Privacy Policy</button>.</p>
);
export function SignIn({ at, show, signedIn, enter, home }) {
  const { store, to, first } = at;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const use = async (provider) => {
    setBusy(provider);
    setError("");
    try {
      const proof = await phone.signInWith(provider);
      if (proof) {
        const res = await ask("POST", `/app/auth/${provider}`, { body: proof });
        if (res.ok) return await signedIn(res.data, store, to);
        setError(res.message);
      }
    } catch {
      setError(`${provider === "apple" ? "Apple" : "Google"} sign-in didn't work. Try again, or use your email.`);
    }
    setBusy("");
  };
  const email = (mode) => show("email", { ...at, mode });
  return (
    <main className="s-page">
      <Back onClick={() => (first ? show("find") : store ? enter(store) : show(at.back || home))} />
      {store && <Logo store={store} big />}
      <Head title={store ? `Get alerts from ${store.name}` : "Log in or sign up"}>{store ? `${store.wear === false ? "Tell us what you want" : "Save your sizes"} and hear the moment something lands. Free, always.` : "One account for every store you follow."}</Head>
      <div className="s-stack">
        <button type="button" className="k-go" disabled={!!busy} onClick={() => use("apple")}><FaApple aria-hidden="true" />{busy === "apple" ? "Signing in" : "Continue with Apple"}</button>
        {phone.hasGoogle && <button type="button" className="k-go k-line1" disabled={!!busy} onClick={() => use("google")}><FcGoogle aria-hidden="true" />{busy === "google" ? "Signing in" : "Continue with Google"}</button>}
        <button type="button" className="k-go k-line1" disabled={!!busy} onClick={() => email(at.mode === "login" || !store ? "login" : "signup")}><LuMail aria-hidden="true" />Continue with email</button>
        <Oops>{error}</Oops>
        {store && <button type="button" className="k-quiet" disabled={!!busy} onClick={() => enter(store, first ? to : "/")}>Look around first</button>}
      </div>
      <Legal />
    </main>
  );
}

export function Email({ at, show, signedIn }) {
  const { store, to } = at;
  // An account is made at a store, so signing up needs one
  const [mode, setMode] = useState(at.mode === "signup" && store ? "signup" : "login");
  const [form, setForm] = useState({ name: "", email: at.email || "", password: "" });
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const put = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const turn = (m) => {
    setMode(m);
    setError("");
    setNote("");
  };
  const send = async (e) => {
    e.preventDefault();
    const email = form.email.trim();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter your email address, like name@example.com.");
    if (mode === "signup" && !(form.password.length >= 8 && /\d/.test(form.password))) return setError("Use at least 8 characters with a number in it.");
    setBusy(true);
    if (mode === "forgot") {
      const res = await ask("POST", "/auth/forgot-password", { body: { email }, store: store?.subdomain });
      if (res.ok) setNote(`If ${email} has an account, a link to set a new password is on its way.`);
      else setError(res.message);
    } else if (mode === "signup") {
      const res = await ask("POST", "/auth/signup", { body: { email, password: form.password, full_name: form.name.trim() }, store: store.subdomain });
      if (res.ok && res.data?.needs_verification) return show("verify", { store, to, email, password: form.password });
      if (res.ok) return logIn(email);
      // They have one already: over to logging in, with the email kept
      if (res.code === "ACCOUNT_EXISTS") {
        turn("login");
        setForm({ ...form, password: "" });
      }
      setError(res.message);
    } else return logIn(email);
    setBusy(false);
  };
  const logIn = async (email) => {
    const res = await ask("POST", "/app/auth/login", { body: { email, password: form.password } });
    if (res.ok) return signedIn(res.data, store, to);
    if (res.code === "EMAIL_NOT_VERIFIED") return show("verify", { store, to, email, password: form.password });
    setError(res.message);
    setBusy(false);
  };
  const title = { login: "Log in", signup: "Create your account", forgot: "Forgot your password?" }[mode];
  return (
    <main className="s-page">
      <Back onClick={() => (mode === "forgot" ? turn("login") : show("signin", at))} />
      <Head title={title}>{mode === "forgot" ? "We'll email you a link to set a new one." : store ? `For alerts from ${store.name} and any other store you follow.` : "The same login as on a store's site."}</Head>
      <form className="s-form" onSubmit={send} onKeyDown={nextField} noValidate>
        {mode === "signup" && <label>Name<input value={form.name} onChange={put("name")} autoComplete="name" enterKeyHint="next" /></label>}
        <label>Email<input type="email" value={form.email} onChange={put("email")} autoComplete="username" autoCapitalize="none" autoCorrect="off" enterKeyHint={mode === "forgot" ? "go" : "next"} /></label>
        {mode !== "forgot" && (
          <label>Password
            <span className="s-pass"><input type={seen ? "text" : "password"} value={form.password} onChange={put("password")} autoComplete={mode === "signup" ? "new-password" : "current-password"} autoCapitalize="none" enterKeyHint="go" /><button type="button" aria-label={seen ? "Hide password" : "Show password"} onClick={() => setSeen(!seen)}>{seen ? <LuEyeOff /> : <LuEye />}</button></span>
            {mode === "signup" && <small>At least 8 characters, with a number</small>}
          </label>
        )}
        <Oops>{error}</Oops>
        {note && <p className="s-note" role="status">{note}</p>}
        <button type="submit" className="k-go" disabled={busy}>{busy ? "One moment" : { login: "Log in", signup: "Create account", forgot: "Send the link" }[mode]}</button>
      </form>
      {mode === "login" && <button type="button" className="k-quiet" onClick={() => turn("forgot")}>Forgot your password?</button>}
      {mode !== "forgot" && (store ? <button type="button" className="k-quiet" onClick={() => turn(mode === "login" ? "signup" : "login")}>{mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}</button> : <button type="button" className="k-quiet" onClick={() => show("find")}>New here? Pick a store to start</button>)}
      {mode === "signup" && <Legal />}
    </main>
  );
}

// The link in the email opens a browser; coming back here finishes it
export function Verify({ at, show, signedIn }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    setError("");
    const res = await ask("POST", "/app/auth/login", { body: { email: at.email, password: at.password } });
    if (res.ok) return signedIn(res.data, at.store, at.to);
    setError(res.code === "EMAIL_NOT_VERIFIED" ? "Not confirmed yet. Tap the link in the email, then try again." : res.message);
    setBusy(false);
  };
  return (
    <main className="s-page">
      <Back onClick={() => show("email", { ...at, mode: "login" })} />
      <span className="s-icon"><LuMail aria-hidden="true" /></span>
      <Head title="Check your email">We sent a link to <b>{at.email}</b>. Tap it, then come back here.</Head>
      <div className="s-stack">
        <Oops>{error}</Oops>
        <button type="button" className="k-go" disabled={busy} onClick={check}>{busy ? "Checking" : "I tapped the link"}</button>
      </div>
      <p className="s-legal">Nothing there? Look in spam or junk.</p>
    </main>
  );
}

// ================================================================ Sizes
export function Sizes({ me, saveSizes, next }) {
  const [tab, setTab] = useState("sneakers");
  const [women, setWomen] = useState(false);
  const [picked, setPicked] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await ask("PUT", "/app/me/sizes", { token: me.token, body: { sizes: picked } });
    if (res.ok) {
      await saveSizes(res.data);
      return next();
    }
    setError(res.message);
    setBusy(false);
  };
  const seg = (label, options, value, set) => <div className="k-seg" role="group" aria-label={label}>{options.map(([k, t]) => <button key={String(k)} type="button" aria-pressed={value === k} onClick={() => set(k)}>{t}</button>)}</div>;
  return (
    <main className="s-page s-hasbar">
      <Head title="What sizes do you wear?">Pick every one that fits. You can change them any time.</Head>
      {seg("Shoes or clothing", [["sneakers", "Shoes"], ["clothing", "Clothing"]], tab, setTab)}
      {tab === "sneakers" && seg("Men's or women's sizes", [[false, "Men's"], [true, "Women's"]], women, setWomen)}
      <div className="k-sizes s-sizes">
        {SIZES_BY_CATEGORY[tab].map((z) => <button key={z} type="button" aria-pressed={picked.includes(z)} onClick={() => { phone.tap(); setPicked(picked.includes(z) ? picked.filter((x) => x !== z) : [...picked, z]); }}>{sizeLabel(z, women && tab === "sneakers")}</button>)}
      </div>
      <div className="s-bar">
        <Oops>{error}</Oops>
        {picked.length > 0
          ? <button type="button" className="k-go" disabled={busy} onClick={save}>{busy ? "Saving" : `Save ${picked.length} ${picked.length === 1 ? "size" : "sizes"}`}</button>
          : <button type="button" className="k-go k-line1" onClick={next}>Skip for now</button>}
      </div>
    </main>
  );
}

// ================================================================ Your stores
export function Stores({ me, at, enter, show, openLink, signOut }) {
  const [now, setNow] = useState({}); // how each looks today: logo, name, what fits
  const [asking, setAsking] = useState(false);
  const { scan, error, busy } = useScan(openLink);
  useEffect(() => {
    if (!me.token) return;
    ask("GET", "/app/stores", { token: me.token }).then((res) => res.ok && setNow(Object.fromEntries(res.data.yours.map((s) => [s.subdomain, s]))));
  }, [me.token]);
  return (
    <main className="s-page">
      {me.stores.length > 0 && <Back onClick={() => enter(me.stores[0])} />}
      <Head title="Your stores" />
      {at.note && <p className="s-note" role="status">{at.note}</p>}
      <Oops>{error}</Oops>
      <ul className="s-list">
        {me.stores.map((s) => ({ ...s, ...now[s.subdomain] })).map((s, i) => (
          <li key={s.subdomain}>
            <button type="button" onClick={() => enter(s)}>
              <Logo key={s.logo_url} store={s} />
              <span className="k-grow"><b>{s.name}</b><span className="k-mute">{s.in_your_sizes ? `${s.in_your_sizes} in your size` : i === 0 ? "Open now" : "Tap to open"}</span></span>
              <LuChevronRight aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="s-stack">
        <button type="button" className="k-go" onClick={() => show("find")}><LuPlus aria-hidden="true" />Add a store</button>
        <button type="button" className="k-go k-line1" disabled={busy} onClick={scan}><LuScanLine aria-hidden="true" />Scan a store's code</button>
      </div>
      {me.token ? (
        <p className="s-who"><span className="k-mute">Logged in as {me.account?.email}</span><button type="button" className="k-link" onClick={() => setAsking(true)}>Log out</button></p>
      ) : <button type="button" className="k-quiet" onClick={() => show("signin", { back: "stores" })}>Log in or sign up</button>}
      {asking && (
        <Sheet title="Log out?" onClose={() => setAsking(false)}>
          <div className="s-form"><p className="k-mute">Your alerts will be here when you log back in.</p><button type="button" className="k-go" onClick={signOut}>Log out</button><button type="button" className="k-quiet" onClick={() => setAsking(false)}>Stay logged in</button></div>
        </Sheet>
      )}
    </main>
  );
}

// ================================================================ On the way into a store
export const Opening = ({ store }) => (
  <main className="s-page s-middle s-opening" role="status"><Logo store={store} big /><h1>{store.name}</h1><span className="s-wait" aria-hidden="true" /><span className="sr-only">Opening</span></main>
);

export function Offline({ at, me, show, enter }) {
  const others = me.stores.length > 0;
  return (
    <main className="s-page s-middle">
      <span className="s-icon"><LuCloudOff aria-hidden="true" /></span>
      <Head title={`Couldn't open ${at.store.name}`}>{at.why}</Head>
      <div className="s-stack">
        <button type="button" className="k-go" onClick={() => enter(at.store, at.to)}>Try again</button>
        <button type="button" className="k-quiet" onClick={() => show(others ? "stores" : "find")}>{others ? "Your stores" : "Find a store"}</button>
      </div>
    </main>
  );
}

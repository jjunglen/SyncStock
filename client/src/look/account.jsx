import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { LuBanknote, LuBell, LuCheck, LuChevronDown, LuChevronRight, LuCircleHelp, LuEye, LuLayers, LuLogOut, LuMoon, LuPause, LuPlay, LuPlus, LuRuler, LuScanLine, LuSearch, LuSmartphone, LuStore, LuSun, LuTrendingDown, LuUser, LuX } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { removeFromCart, useCart } from "../lib/cart.js";
import { SIZES_BY_CATEGORY } from "../lib/categories.js";
import { EMPTY_CARD_PREFS, cardPrefsLabel, cardPrefsOf, cardPrefsSummary, savedCardPrefs } from "../lib/alertOptions.js";
import { getSubdomain } from "../lib/getSubdomain.js";
import { isPushSupported, subscribeToPush, getPushSubscriptionStatus, unsubscribeFromPush } from "../lib/push.js";
import { inApp } from "../lib/inApp.js";
import { myStores, native, toApp } from "../lib/native.js";
import { showToast } from "../lib/toast.js";
import { useStoreInfo } from "../lib/storeInfo.js";
import DeleteAccount from "../components/auth/DeleteAccount.jsx";
import LogoutEverywhere from "../components/auth/LogoutEverywhere.jsx";
import CardPrefsPicker from "../components/dashboard/CardPrefsPicker.jsx";
import SizeAlertPicks from "../components/dashboard/SizeAlertPicks.jsx";
import SyncStockMark from "../components/ui/SyncStockMark.jsx";
import { checkOut, savePlace } from "./data.js";
import { NO_FILTERS, alertsPath, listPath } from "./address.js";
import { useAlertSave } from "./alerts.js";
import { Photo } from "./wanted.jsx";
import { cardSize, kindsOf, sizeLabel } from "./items.js";
import { Cards, Choice, MensWomens, Row, Sheet, Switch } from "./parts.jsx";
import Preview from "./preview.jsx";
import { previewKinds } from "./previewKinds.js";
import { money, useLook } from "./shared.js";
import { sign } from "../lib/currency.js";

const SITE = "https://www.syncstock.io";
const FAQ = [
  ["Is it free?", "Yes, always free for shoppers. The store pays for SyncStock, not you."],
  ["Do I need an account?", "No to browse what's in stock. Only to save your alerts, so we know where to reach you."],
  ["How fast will I hear about a restock?", "Within a few minutes of it going live. We wait until the store finishes listing a drop, so you get one message with everything you want, not ten."],
  ["Will my phone blow up?", "No. A pair you set an alert for reaches you right away. If more land within the hour, that notification updates without a sound. Other new arrivals come at most once an hour, up to 3 times a day, and never overnight. You can change how often under Profile."],
  ["How do I stop alerts?", "Turn any channel off under Profile, or delete an alert."],
];
const Faq = ({ open }) => (
  <div className="k-faq">
    {FAQ.map(([q, a]) => <details key={q} open={open}><summary>{q}<LuChevronDown aria-hidden="true" /></summary><p>{a}</p></details>)}
  </div>
);

// ================================================================ First visit, signed out
export function Front() {
  const { items, storeName, go, women, wear } = useLook();
  const top = items.find((i) => i.kind === "shoe" && i.size) || items[0];
  return (
    <>
      <StoreSchema kinds={kindsOf(items).map(([, label]) => label)} />
      <section className="k-front">
        <div>
          <h1>Never miss {wear ? "your size" : "a restock"} at {storeName}</h1>
          <p>{wear ? "Save your sizes, pick" : "Pick"} what you want, and we'll tell you the moment it's back, by email or push.</p>
          <div className="k-two">
            <Link className="k-go" to="/store/signup">Create your alerts</Link>
            <button type="button" className="k-go k-line1" onClick={() => go("/browse")}>Browse inventory</button>
          </div>
          {/* The app offers it on its own first screen */}
          {!native() && previewKinds(items).length > 0 && <Link className="k-link k-front-try" to="/preview">Try it first, no sign-up</Link>}
        </div>
        {top && (
          <div className="k-ping">
            <span className="k-thumb"><img src={cardImage(top.photos[0], 300)} alt="" /></span>
            <span><b>{wear ? "Back in your size" : "Back in stock"}</b><br />{top.name}{top.size ? `, size ${sizeLabel(top.size, women)}` : ""}<br /><span className="k-mute">Email sent, push sent</span></span>
          </div>
        )}
      </section>
      <div className="k-title"><h2>In stock right now</h2><button type="button" className="k-link" onClick={() => go(listPath(NO_FILTERS))}>Browse everything</button></div>
      <Cards items={items.slice(0, 8)} listKey="front" />
      <div className="k-title" id="how-it-works"><h2>How it works</h2></div>
      <div className="k-steps">
        {[[LuBell, wear ? "Alerts the second your size drops" : "Alerts the second it's back", native() ? "By email, push or your inbox in the app." : "By email, push or your inbox on this site."], [LuSearch, "Search the whole store", wear ? "By name, SKU or size, even with a typo." : "By name or SKU, even with a typo."], [LuTrendingDown, "Price-drop alerts", "Hear when something you want gets cheaper."]].map(([Icon, t, d]) => <div key={t}><Icon aria-hidden="true" /><b>{t}</b><p>{d}</p></div>)}
      </div>
      <div className="k-title"><h2>Questions and answers</h2></div>
      <Faq />
    </>
  );
}

// "Try it": the alert they'd get, before signing up
export function TryIt() {
  const { items, storeName, go, signedIn } = useLook();
  const logo = useStoreInfo()?.logo_url;
  const kinds = previewKinds(items);
  if (!kinds.length) return <Navigate to="/" replace />;
  return (
    <Preview kinds={kinds} from={storeName} logo={logo} onBack={() => go("/")}>
      {signedIn ? <button type="button" className="k-go" onClick={() => go(alertsPath("find"))}>Set a real alert</button> : <Link className="k-go" to="/store/signup">Create your alerts, free</Link>}
    </Preview>
  );
}

// For search engines: who this store is (its name, address and logo) and
// its website. Each product's page carries its own.
function StoreSchema({ kinds }) {
  const store = useStoreInfo();
  const sub = getSubdomain() || (import.meta.env.DEV && import.meta.env.VITE_DEV_STORE);
  if (!store?.name || !sub) return null;
  const site = `https://${sub}.syncstock.io`;
  const about = kinds.slice(0, 6).join(", ");
  const data = [
    { "@context": "https://schema.org", "@type": "OnlineStore", "@id": `${site}/#store`, name: store.name, url: `${site}/`, ...(store.logo_url && { logo: store.logo_url, image: store.logo_url }), description: `${about ? `${about} in stock at ${store.name}` : `Shop ${store.name}`}. Get an alert the moment what you want is back.` },
    { "@context": "https://schema.org", "@type": "WebSite", name: store.name, url: `${site}/`, publisher: { "@id": `${site}/#store` } },
  ];
  return data.map((d) => <script key={d["@type"]} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(d).replace(/</g, "\\u003c") }} />);
}

export function Footer() {
  const { go, signedIn, openSheet, items, wear } = useLook();
  const kinds = kindsOf(items).slice(0, 4);
  const sells = useStoreInfo()?.sell_enabled;
  // The app has its tabs and menu instead
  if (inApp()) return null;
  return (
    <footer className="k-footer">
      <nav aria-label="Shop"><b>Shop</b>{kinds.map(([k, label]) => <Link key={k} to={listPath({ ...NO_FILTERS, kind: k })}>{label}</Link>)}{items.some((i) => i.off) && <Link to={listPath({ ...NO_FILTERS, hot: true, sort: "savings" })}>Hot deals</Link>}{sells && <Link to="/store/sell">Sell your items</Link>}</nav>
      <nav aria-label="Your account"><b>Your account</b>{signedIn ? <><Link to="/store/profile">{wear ? "Profile and sizes" : "Profile"}</Link><Link to={alertsPath("watch")}>Your alerts</Link></> : <><button type="button" onClick={() => go("/store/signup")}>Sign up for alerts</button><button type="button" onClick={() => go("/store/login")}>Log in</button></>}<button type="button" onClick={() => openSheet({ type: "how" })}>How alerts work</button></nav>
      <nav aria-label="About"><b>About</b><a href={`${SITE}/stores`}>More stores on SyncStock</a><a href={`${SITE}/privacy`}>Privacy Policy</a><a href={`${SITE}/terms`}>Terms of Service</a><a href={`${SITE}/cookies`}>Cookie Policy</a></nav>
      <p>Powered by SyncStock</p>
    </footer>
  );
}

// ================================================================ Alerts
// The store's logo and ours, side by side. No logo, or one that won't
// load: the store's first letter, like the bar at the top.
function Logos() {
  const { storeName } = useLook();
  const logo = useStoreInfo()?.logo_url;
  const [bad, setBad] = useState(null);
  return (
    <div className="k-logos" role="img" aria-label={`${storeName} and SyncStock`}>
      <span>{logo && bad !== logo ? <img src={logo} alt="" onError={() => setBad(logo)} /> : <b>{storeName.replace(/^the /i, "")[0]}</b>}</span>
      <LuX aria-hidden="true" />
      <span><SyncStockMark size={64} onLight /></span>
    </div>
  );
}

// The newest arrivals, gliding up one after another like notifications.
// Decoration for a mouse or a finger: the same pairs are in the lists
// below, so screen readers and the keyboard skip it. The list is there
// twice, so when the first one has gone by it starts over with no jump.
const DAY = 24 * 60 * 60 * 1000;
function Arrivals() {
  const { items, now, openShoe, women } = useLook();
  const [still, setStill] = useState(false);
  const today = items.filter((i) => now - i.at < DAY).length;
  const seen = new Set();
  const list = items.filter((i) => i.photos[0] && !seen.has(i.name) && seen.add(i.name)).slice(0, 10);
  if (list.length < 4) return null;
  return (
    <div className={`k-rise ${still ? "k-still" : ""}`}>
      <div className="k-rise-head">
        <span>{today ? <><b>{today} new</b> in the last 24 hours</> : <b>Newest in the store</b>}</span>
        <button type="button" aria-label={still ? "Play new arrivals" : "Pause new arrivals"} onClick={() => setStill(!still)}>{still ? <LuPlay /> : <LuPause />}</button>
      </div>
      <div className="k-rise-view" aria-hidden="true">
        <div className="k-rise-roll" style={{ animationDuration: `${list.length * 3.2}s` }}>
          {[...list, ...list].map((i, k) => (
            <button key={`${i.id}${k}`} type="button" tabIndex={-1} onClick={(e) => openShoe(i, e.currentTarget)}>
              <span className="k-thumb"><Photo src={i.photos[0]} /></span>
              <span className="k-grow"><b>{i.name}</b><br />{i.size ? `${cardSize(i.size, women)}, ` : ""}{money(i.price)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// The top of Home. Until alerts are set up: the three steps, with the next
// one as the button. After that: what they're watching and the new arrivals.
export function AlertsHead() {
  const { profile, alerts, mySizes, openSheet, go, wear } = useLook();
  const find = () => go(alertsPath("find"));
  const ways = [profile?.notify_email && "email", profile?.notify_inapp && "push"].filter(Boolean);
  const steps = [
    ...(wear ? [["Save your sizes", mySizes.length > 0, "Add your sizes", () => openSheet({ type: "sizes" })]] : []),
    [wear ? "Pick a shoe to watch" : "Pick something to watch", alerts?.length > 0, wear ? "Pick a shoe" : "Find it", find],
    ["Choose email or push", ways.length > 0, "Choose how", () => openSheet({ type: "notify" })],
  ];
  const title = wear ? "Never miss your size" : "Never miss a restock";
  const next = profile && alerts ? steps.find((s) => !s[1]) : null;
  if (next) {
    return (
      <section className="k-hear" aria-label="Set up your alerts">
        <div>
          <Logos />
          <h2>{title}</h2>
          <p>{steps.length === 3 ? "Three" : "Two"} quick steps, and we'll tell you the moment it lands.</p>
          <button type="button" className="k-go" onClick={next[3]}>{next[2]}</button>
        </div>
        <ol>
          {steps.map(([label, done, , open], i) => (
            <li key={label}>
              <button type="button" className={done ? "k-done" : ""} onClick={open}>
                <i aria-hidden="true">{done ? <LuCheck /> : i + 1}</i><span className="k-grow">{label}{done && <span className="sr-only">, done</span>}</span><LuChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  const n = (alerts || []).filter((a) => a.active).length;
  return (
    <section className="k-hear" aria-label="Your alerts">
      <div>
        <Logos />
        <h2>{title}</h2>
        <p>{n ? `You have ${n} ${n === 1 ? "alert" : "alerts"} on. We'll reach you by ${ways.join(" and ")}.` : "We'll tell you the moment it lands."}</p>
        <div className="k-all-go">
          <button type="button" className="k-go" data-tap="bell" onClick={find}><LuBell aria-hidden="true" />{wear ? "Find a pair" : "Find something"}</button>
          <button type="button" className="k-go k-line1" onClick={() => go(alertsPath("watch"))}>Your alerts</button>
        </div>
      </div>
      <Arrivals />
    </section>
  );
}

export function EditAlertSheet({ id, onClose }) {
  const { alerts, women } = useLook();
  const { save, remove } = useAlertSave();
  const a = alerts?.find((x) => x.id === id);
  const [lo, setLo] = useState(() => Number(a?.min_price) || "");
  const [hi, setHi] = useState(() => Number(a?.max_price) || "");
  const [cond, setCond] = useState(a?.condition_preference || "either");
  const isCard = a?.category === "trading_cards";
  const [prefs, setPrefs] = useState(() => (a ? cardPrefsOf(a) : EMPTY_CARD_PREFS));
  const [error, setError] = useState("");
  if (!a) return null;
  const done = async (run) => {
    const problem = await run();
    if (problem) setError(problem);
    else onClose();
  };
  return (
    <Sheet
      title="Edit alert"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="k-go" onClick={() => done(() => save(id, { min_price: lo ? Number(lo) : null, max_price: hi ? Number(hi) : null, ...(isCard ? { card_prefs: prefs } : { condition_preference: cond }) }))}>Save</button>
          <button type="button" className="k-quiet k-danger" onClick={() => done(() => remove(id))}>Delete alert</button>
        </>
      }
    >
      <div className="k-row"><span className="k-thumb k-white">{a.image_url && <img src={cardImage(a.image_url, 200)} alt="" />}</span><span className="k-grow"><span className="k-row-name">{a.product_name}</span><span className="k-mute">{a.size ? (/^[\dA-Z/.]{1,9}$/.test(a.size) ? `Size ${sizeLabel(a.size, women)}` : a.size) : isCard ? cardPrefsLabel(a) : ["sneakers", "clothing"].includes(a.category) ? "Any size" : ""}</span></span></div>
      <h3>Price</h3>
      <div className="k-price"><label><span>{sign()}</span><input type="number" inputMode="numeric" min="0" value={lo} placeholder="0" aria-label="Lowest price" onChange={(e) => setLo(e.target.value)} /></label><span className="k-mute">to</span><label><span>{sign()}</span><input type="number" inputMode="numeric" min="0" value={hi} placeholder="Any" aria-label="Highest price" onChange={(e) => setHi(e.target.value)} /></label></div>
      {isCard ? <div className="k-inset k-tw"><CardPrefsPicker value={prefs} onChange={setPrefs} kinds={a.attributes?.card_type === "sealed" ? ["sealed"] : null} /></div> : <><h3>Condition</h3>
      <Choice className="k-threes" label="Condition" options={[["either", "Either"], ["brand_new", "New"], ["pre_owned", "Pre-owned"]]} value={cond} onChange={setCond} /></>}
      {error && <p className="k-oops" role="alert">{error}</p>}
    </Sheet>
  );
}

// ================================================================ You
const sizesOf = (sizes, category) => (SIZES_BY_CATEGORY[category] || []).filter((z) => sizes.includes(z));
// Push is per device, not on their account. Shared, so the tile on Profile
// changes as the switch in the pop-up does. null: can't be had here.
let pushNow = null;
const pushWatchers = new Set();
const sayPush = (status) => {
  pushNow = status;
  pushWatchers.forEach((tell) => tell(status));
};
const askPush = () => isPushSupported() && getPushSubscriptionStatus().then(sayPush).catch(() => {});
function usePush() {
  const [status, setStatus] = useState(pushNow);
  useEffect(() => {
    pushWatchers.add(setStatus);
    askPush();
    return () => {
      pushWatchers.delete(setStatus);
    };
  }, []);
  return status;
}

// One tile: what it's about, and what it's set to
const Tile = ({ icon, label, value, note, className = "", ...rest }) => (
  <button type="button" className={`k-now ${className}`} {...rest}>
    <span className="k-now-top">{icon}<span>{label}</span></span>
    <span className="k-now-is">{value}</span>
    {note && <span className="k-now-note">{note}</span>}
  </button>
);

// Profile: a tile for each thing, showing what's on. Each opens what it's
// about and nothing else.
export function You() {
  const { profile, mySizes, women, openSheet, alerts, go, wear, storeName, theme, toggleTheme } = useLook();
  const store = useStoreInfo();
  const push = usePush();
  const title = <div className="k-title"><h1>Profile</h1></div>;
  if (!profile) return <div className="k-narrow">{title}<p className="k-mute k-inset" role="status">Loading</p></div>;

  const texts = store?.sms_available && profile.phone_verified;
  const ways = [
    isPushSupported() && ["Push notifications", push === "subscribed" && profile.notify_inapp],
    ["Email", profile.notify_email],
    ["Inbox", profile.notify_inapp],
    texts && ["Texts", profile.notify_sms],
  ].filter(Boolean);
  const anyOn = ways.some(([, on]) => on);
  const news = wear && profile.notify_size_alerts && mySizes.length > 0;
  const shoes = sizesOf(mySizes, "sneakers").map((z) => sizeLabel(z, women));
  const clothes = sizesOf(mySizes, "clothing");
  const few = (list) => `${list.slice(0, 3).join(", ")}${list.length > 3 ? ` +${list.length - 3}` : ""}`;
  const watching = (alerts || []).filter((a) => a.active !== false).length;
  const open = (type) => ({ "aria-haspopup": "dialog", onClick: () => openSheet({ type }) });

  const tiles = [
    <Tile
      key="notify" className={`k-now-wide ${anyOn ? "k-now-lit" : ""}`} data-tap="bell" icon={<LuBell aria-hidden="true" />} label="Notifications" {...open("notify")}
      value={<span className="k-via">{ways.map(([way, on]) => <span key={way} className={on ? "k-way-on" : ""}>{on && <LuCheck aria-hidden="true" />}{way}<span className="sr-only">{on ? " on" : " off"}</span></span>)}</span>}
      note={!anyOn ? "Everything is off" : news ? `Your alerts right away, new arrivals ${paceOf(profile)[3]}` : "Only the alerts you set, right away"}
    />,
    wear && <Tile key="sizes" icon={<LuRuler aria-hidden="true" />} label="Your sizes" value={shoes.length ? few(shoes) : clothes.length ? few(clothes) : "Add"} note={shoes.length && clothes.length ? `Clothing ${few(clothes)}` : shoes.length ? "Shoes" : clothes.length ? "Clothing" : "So you see what fits"} {...open("sizes")} />,
    <Tile key="alerts" icon={<LuEye aria-hidden="true" />} label="My alerts" value={watching} note={watching ? "Watching for you" : "Nothing yet"} onClick={() => go(alertsPath("watch"))} />,
    store?.enabled_categories?.includes("trading_cards") && <Tile key="cards" className="k-now-words" icon={<LuLayers aria-hidden="true" />} label="Trading cards" value={savedCardPrefs(profile) ? cardPrefsSummary(savedCardPrefs(profile)) : "Anything"} note="What you collect" {...open("cards")} />,
    <Tile key="me" className="k-now-words" icon={<LuUser aria-hidden="true" />} label="Account" value={profile.full_name || "Add your name"} note="Email, devices, delete" {...open("me")} />,
    <Tile key="look" className="k-now-words" role="switch" aria-checked={theme === "dark"} aria-label="Dark mode" icon={theme === "dark" ? <LuMoon aria-hidden="true" /> : <LuSun aria-hidden="true" />} label="Look" value={theme === "dark" ? "Dark" : "Light"} note="Tap to switch" onClick={toggleTheme} />,
    native() && <Tile key="stores" className="k-now-words" icon={<LuStore aria-hidden="true" />} label="Your stores" value={storeName} note="Switch or add" {...open("stores")} />,
    <Tile key="help" className="k-now-words" icon={<LuCircleHelp aria-hidden="true" />} label="Help" value="How alerts work" {...open("how")} />,
  ].filter(Boolean);
  // The first tile is two wide. The last one takes what's left of its row.
  const rest = (across) => 1 + ((across - ((tiles.length + 1) % across)) % across);
  return (
    <div className="k-narrow k-you">
      {title}
      <div className="k-nows" style={{ "--two": rest(2), "--four": rest(4) }}>{tiles}</div>
      <div className="k-ends"><button type="button" className="k-quiet" {...open("logout")}><LuLogOut aria-hidden="true" />Log out</button></div>
    </div>
  );
}

export function SizesSheet({ category, onClose }) {
  const { mySizes, saveProfile, women } = useLook();
  const [picked, setPicked] = useState(mySizes);
  const [tab, setTab] = useState(category || "sneakers");
  const flip = (z) => setPicked(picked.includes(z) ? picked.filter((x) => x !== z) : [...picked, z]);
  return (
    <Sheet title="Your sizes" note="Pick every size you wear" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" onClick={async () => { if (await saveProfile({ sizes: picked })) onClose(); }}>Save</button>}>
      <Choice label="Shoes or clothing" options={[["sneakers", "Shoes"], ["clothing", "Clothing"]]} value={tab} onChange={setTab} />
      {tab === "sneakers" && <MensWomens className="k-small" />}
      <div className="k-sizes k-sizes-big">{SIZES_BY_CATEGORY[tab].map((z) => <button key={z} type="button" aria-pressed={picked.includes(z)} onClick={() => flip(z)}>{sizeLabel(z, women && tab === "sneakers")}</button>)}</div>
    </Sheet>
  );
}

// How often new arrivals reach them (server utils/notifyPace.js)
const PACES = [
  ["now", "Right away", "As they land, except from 10pm to 8am.", "as they land"],
  ["hourly", "Hourly", "Once an hour at most, up to 3 times a day, and never from 10pm to 8am.", "hourly"],
  ["daily", "Once a day", "One summary, around 6pm.", "once a day"],
];
const paceOf = (profile) => PACES.find(([k]) => k === profile.notify_pace) || PACES[1];

// Three questions: about what, how often, and how it reaches them. Every
// change saves as it's made.
export function NotifySheet({ onClose }) {
  const { profile, saveProfile, mySizes, women, openSheet, wear, alerts, go } = useLook();
  // What they're picking. An empty list is "Only what I pick" with nothing
  // picked yet: it stays on screen, but isn't saved, since nothing picked
  // would mean no alerts at all. undefined: whatever is saved.
  const [draft, setDraft] = useState(undefined);
  const store = useStoreInfo();
  const push = usePush();
  const [changing, setChanging] = useState(false);
  const [choosing, setChoosing] = useState(false);
  if (!profile) return null;
  const setPushOn = async (on) => {
    if (changing) return;
    setChanging(true);
    try {
      await (on ? subscribeToPush() : unsubscribeFromPush());
      sayPush(on ? "subscribed" : "not-subscribed");
      // The server only pushes what it also puts in the inbox
      if (on && !profile.notify_inapp) await saveProfile({ notify_inapp: true });
      showToast({ message: on ? "Push notifications are on" : "Push notifications are off on this device" });
    } catch (e) {
      // They may have just blocked it
      askPush();
      showToast({ tone: "error", message: on ? e.message || "Couldn't turn on push notifications" : "Couldn't turn off push notifications. Try again." });
    }
    setChanging(false);
  };
  const set = (label, hint, key) => (
    <div className="k-set"><span className="k-grow"><b>{label}</b><br /><span className="k-mute">{hint}</span></span><Switch on={profile[key]} label={label} onChange={(on) => saveProfile({ [key]: on })} /></div>
  );
  const saved = Array.isArray(profile.size_alert_picks) && profile.size_alert_picks.length ? profile.size_alert_picks : null;
  const picks = draft === undefined || (draft && !draft.length && saved) ? saved : draft;
  const choosePicks = async (next) => {
    setDraft(next);
    const keep = next?.length ? next : null;
    if ((keep || saved) && !(await saveProfile({ size_alert_picks: keep }))) setDraft(undefined);
  };
  const worn = [...sizesOf(mySizes, "sneakers").map((z) => sizeLabel(z, women)), ...sizesOf(mySizes, "clothing")];
  const arrivals = wear && profile.notify_size_alerts && mySizes.length > 0;
  const pace = paceOf(profile);
  const watching = (alerts || []).filter((a) => a.active !== false).length;
  return (
    <Sheet title="Notifications" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" onClick={onClose}>Done</button>}>
      <h3>Tell me about</h3>
      <button type="button" className="k-set" onClick={() => go(alertsPath("watch"))}><span className="k-grow"><b>Alerts I set</b><br /><span className="k-mute">Always, right away</span></span><span className="k-mute">{watching} on</span><LuChevronRight aria-hidden="true" /></button>
      {wear && set("New arrivals in my size", "Any new pair that fits, even shoes you aren't tracking", "notify_size_alerts")}
      {wear && profile.notify_size_alerts && !mySizes.length && <button type="button" className="k-go k-line1" onClick={() => openSheet({ type: "sizes" })}>Add your sizes first</button>}
      {arrivals && (
        <>
          <button type="button" className="k-set k-opens" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><span className="k-grow"><b>Which ones</b><br /><span className="k-mute">{saved ? `Only ${saved.join(", ")}` : "Everything that fits"}</span></span><LuChevronDown aria-hidden="true" /></button>
          {choosing && <div className="k-inset k-tw k-which"><SizeAlertPicks picks={picks} sizes={worn} onChange={choosePicks} /></div>}
          <h3>New arrivals, how often</h3>
          <Choice className="k-threes" label="How often for new arrivals" options={PACES.map(([k, label]) => [k, label])} value={pace[0]} onChange={(notify_pace) => saveProfile({ notify_pace })} />
          <p className="k-mute k-inset k-pacenote" role="status">{pace[2]}</p>
        </>
      )}
      <h3>Send them by</h3>
      {isPushSupported() && (
        <div className="k-set">
          <span className="k-grow"><b>Push notifications</b><br /><span className="k-mute">{push === "denied" ? (native() ? "Off in your phone's Settings. Turn on notifications for SyncStock there" : "Blocked. Allow notifications for this site in your browser's settings") : `On this device, even when the ${native() ? "app" : "site"} is closed`}</span></span>
          {push !== "denied" && <Switch on={push === "subscribed"} label="Push notifications" onChange={setPushOn} />}
        </div>
      )}
      {set("Email", profile.email, "notify_email")}
      {set("Inbox", "Kept under Alerts. Push notifications need this on", "notify_inapp")}
      {store?.sms_available
        ? <button type="button" className="k-set" onClick={() => go("/store/profile?all=1")}><span className="k-grow"><b>Text messages</b><br /><span className="k-mute">{profile.phone_verified ? (profile.notify_sms ? profile.phone_number : "Off") : "Add your number"}</span></span><LuChevronRight aria-hidden="true" /></button>
        : <div className="k-set"><span className="k-grow"><b>Text messages</b><br /><span className="k-mute">Coming soon</span></span></div>}
      {store?.reminder_emails && profile.notify_email && set("Weekly reminder", "One email a week at most: things you missed that are still in stock, and new ones you might like", "notify_reminders")}
    </Sheet>
  );
}

// What kind of trading cards they collect: new card alerts start with it
export function CardsSheet({ onClose }) {
  const { profile, saveProfile } = useLook();
  const [prefs, setPrefs] = useState(() => savedCardPrefs(profile) || EMPTY_CARD_PREFS);
  return (
    <Sheet title="Trading cards" note="New card alerts start with these" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" onClick={async () => { if (await saveProfile({ card_prefs: prefs })) onClose(); }}>Save</button>}>
      <div className="k-inset k-tw"><CardPrefsPicker value={prefs} onChange={setPrefs} mode="profile" /></div>
    </Sheet>
  );
}

export function MeSheet({ onClose }) {
  const { profile, saveProfile, storeName } = useLook();
  const [name, setName] = useState(profile?.full_name || "");
  const [email, setEmail] = useState(profile?.email || "");
  const save = async (e) => {
    e.preventDefault();
    if (await saveProfile({ full_name: name, email })) onClose();
  };
  return (
    <Sheet title="Account" onClose={onClose} kind="tall">
      <form className="k-form" onSubmit={save}>
        <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <button type="submit" className="k-go">Save changes</button>
      </form>
      <div className="k-inset k-tw"><LogoutEverywhere /><DeleteAccount storeName={storeName} /></div>
    </Sheet>
  );
}

// ================================================================ Menu, help, log out
export function MenuSheet({ onClose }) {
  const { signedIn, go, openSheet, theme, toggleTheme, navigate, wear } = useLook();
  const cart = useCart();
  const sells = useStoreInfo()?.sell_enabled;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const total = cart.reduce((t, i) => t + (parseFloat(i.price) || 0), 0);
  const pay = async () => {
    setBusy(true);
    setNote(await checkOut(cart, signedIn, navigate));
    setBusy(false);
  };
  const row = (Icon, label, onClick, hint) => <button key={label} type="button" className="k-set k-menurow" onClick={onClick}><Icon aria-hidden="true" /><span className="k-grow">{label}</span><span className="k-mute">{hint}</span></button>;
  return (
    <Sheet title="Menu" onClose={onClose} kind="side">
      <h3>Your cart{cart.length ? ` (${cart.length})` : ""}</h3>
      {note && <p className="k-oops" role="alert">{note}</p>}
      {cart.map((i) => <Row key={i.id} item={i}><button type="button" className="k-x" aria-label={`Remove ${i.product_name}`} onClick={() => removeFromCart(i.id)}><LuX /></button></Row>)}
      {cart.length ? <div className="k-ends"><button type="button" className="k-go" disabled={busy} onClick={pay}>{busy ? "Opening checkout" : `Check out, ${money(Math.round(total))}`}</button></div> : <p className="k-mute k-inset">Nothing in it yet.</p>}
      <h3>More</h3>
      {sells && row(LuBanknote, "Sell your items", () => go("/store/sell"), "Beta")}
      {signedIn && row(LuUser, wear ? "Profile and sizes" : "Profile", () => go("/store/profile"))}
      {!signedIn && !native() && row(LuBell, "Try alerts first", () => go("/preview"))}
      {row(LuCircleHelp, "How alerts work", () => openSheet({ type: "how" }))}
      {native() && row(LuStore, "Your stores", () => openSheet({ type: "stores" }), "Switch or add")}
      {!inApp() && row(LuSmartphone, "Add to your home screen", () => openSheet({ type: "install" }))}
      {row(theme === "dark" ? LuSun : LuMoon, theme === "dark" ? "Light mode" : "Dark mode", toggleTheme)}
      {signedIn ? row(LuLogOut, "Log out", () => openSheet({ type: "logout" })) : row(LuUser, "Log in or sign up", () => go("/store/login"))}
      <p className="k-legal">{!native() && <a href={`${SITE}/stores`}>More stores</a>}<a href={`${SITE}/privacy`}>Privacy</a><a href={`${SITE}/terms`}>Terms</a><a href={`${SITE}/cookies`}>Cookies</a></p>
    </Sheet>
  );
}

// The app only: between their stores, and to a new one. Opened by the store's
// name at the top, the menu and Profile.
const Logo = ({ store }) => {
  const [bad, setBad] = useState(false);
  return <span className="k-storelogo" aria-hidden="true">{store.logo_url && !bad ? <img src={store.logo_url} alt="" onError={() => setBad(true)} /> : store.name.replace(/^the /i, "")[0]?.toUpperCase()}</span>;
};
export function StoresSheet({ onClose }) {
  const { storeName } = useLook();
  const logo = useStoreInfo()?.logo_url;
  const here = getSubdomain();
  const [others, setOthers] = useState(null);
  const [going, setGoing] = useState("");
  useEffect(() => {
    let live = true;
    myStores().then((list) => live && setOthers(list.filter((s) => s.subdomain !== here)));
    return () => {
      live = false;
    };
  }, [here]);
  const open = (s) => {
    setGoing(s.subdomain);
    toApp({ open: `https://${s.subdomain}.syncstock.io/` });
  };
  return (
    <Sheet
      title="Your stores"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="k-go" onClick={() => toApp({ find: "1" })}><LuPlus aria-hidden="true" />Find a new store</button>
          <button type="button" className="k-quiet" onClick={() => toApp({ find: "scan" })}><LuScanLine aria-hidden="true" />Scan a store's code</button>
        </>
      }
    >
      <div className="k-set k-storerow" aria-current="true"><Logo store={{ name: storeName, logo_url: logo }} /><span className="k-grow">{storeName}<br /><span className="k-mute">You're here</span></span><LuCheck aria-hidden="true" /></div>
      {others?.map((s) => (
        <button key={s.subdomain} type="button" className="k-set k-storerow" disabled={!!going} onClick={() => open(s)}>
          <Logo store={s} /><span className="k-grow">{s.name}{going === s.subdomain && <><br /><span className="k-mute" role="status">Opening</span></>}</span><LuChevronRight aria-hidden="true" />
        </button>
      ))}
      {others?.length === 0 && <p className="k-mute k-inset">Add another store and switch between them here.</p>}
    </Sheet>
  );
}

export const HowSheet = ({ onClose }) => <Sheet title="How alerts work" onClose={onClose}><Faq open /></Sheet>;

export const InstallSheet = ({ onClose }) => (
  <Sheet title="Add to your home screen" onClose={onClose} foot={<button type="button" className="k-go" onClick={onClose}>Got it</button>}>
    <p className="k-mute k-inset">Opens full screen like an app, and lets iPhones get push notifications.</p>
    <ol className="k-howto"><li>Tap the Share button in Safari (in Chrome, the three dots).</li><li>Choose "Add to Home Screen".</li><li>Tap Add, then open it from your home screen.</li></ol>
  </Sheet>
);

export function LogoutSheet({ onClose }) {
  const [busy, setBusy] = useState(false);
  const out = async () => {
    setBusy(true);
    try {
      await api.post("/auth/logout");
    } catch {
      // Signed out on the next page load either way
    }
    savePlace({ last: null, shoe: null });
    if (native()) return toApp({ signedout: "1" });
    // A full reload, so every part of the page forgets the account
    window.location.assign("/");
  };
  return (
    <Sheet title="Log out?" onClose={onClose} foot={<><button type="button" className="k-go" disabled={busy} onClick={out}>Log out</button><button type="button" className="k-quiet" onClick={onClose}>Stay logged in</button></>}>
      <p className="k-mute k-inset">Your alerts will be here when you log back in.</p>
    </Sheet>
  );
}


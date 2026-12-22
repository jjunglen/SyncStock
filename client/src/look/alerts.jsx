import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuBell, LuCheck, LuChevronDown, LuChevronRight, LuFootprints, LuPackage, LuSearch, LuSmartphone } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { SIZES_BY_CATEGORY } from "../lib/categories.js";
import { cardPrefsLabel } from "../lib/alertOptions.js";
import { getPushSubscriptionStatus, subscribeToPush } from "../lib/push.js";
import { searchAlertPath } from "../lib/searchAlert.js";
import { showToast } from "../lib/toast.js";
import { NO_FILTERS, alertsPath, listPath } from "./address.js";
import { matchWanted, useAlertSave, useAlertSet, useNotHere, wordsOf } from "./alerts.js";
import { hasWords } from "./engine.js";
import { mensOf, sizeLabel } from "./items.js";
import { Num } from "./Num.jsx";
import { MensWomens, Sheet, Switch } from "./parts.jsx";
import { money, showPhoto, useLook } from "./shared.js";

const AppQr = lazy(() => import("./AppQr.jsx"));

// A row's photo. A sold pair's photo can be gone from the store: a plain
// icon then, not a broken picture
export function Photo({ src }) {
  const { wear } = useLook();
  const [bad, setBad] = useState(null);
  const Icon = wear ? LuFootprints : LuPackage;
  return src && bad !== src ? <img src={cardImage(src, 200)} alt="" loading="lazy" onError={() => setBad(src)} /> : <Icon className="k-nophoto" aria-hidden="true" />;
}

// Signed out, an alert starts with an account, then lands back on it
const useAsk = () => {
  const { signedIn, openSheet, go } = useLook();
  return (target, preset) => {
    if (signedIn) openSheet({ type: "alert", target, preset });
    else go(`/store/signup?redirect=${encodeURIComponent(alertsPath("find", target.name))}`);
  };
};
const targetOf = (x) => ({ name: x.name, sku: x.sku, image: x.image, category: x.category, store_product_id: x.product_id || undefined, sizes: x.sizes, card_kinds: x.card_kinds });
const useWatched = () => {
  const { alerts } = useLook();
  return useMemo(() => new Set((alerts || []).filter((a) => a.active).map((a) => a.product_name?.toLowerCase())), [alerts]);
};

// ================================================================ Not here yet
// Something the store doesn't have right now: its photo, and one button
const TAG = { popular: "Popular here", out: "Sold out" };
function WantedCard({ item, on }) {
  const { go } = useLook();
  const ask = useAsk();
  const [bad, setBad] = useState(false);
  const act = () => (on ? go(alertsPath("watch")) : ask(targetOf(item)));
  return (
    <article className="k-card k-want">
      <div className="k-tile" onClick={act}>
        <div className="k-tag"><span>{TAG[item.of]}</span></div>
        {item.image && !bad ? (
          <div className={`k-gal ${item.category === "sneakers" ? "" : ["clothing", "trading_cards"].includes(item.category) ? "k-whole" : "k-whole k-fill"}`}>
            <span className="k-photo">
              <img src={cardImage(item.image, 500)} alt="" loading="lazy" decoding="async" ref={(img) => img?.complete && img.naturalWidth > 0 && showPhoto(img)} onLoad={(e) => showPhoto(e.currentTarget)} onError={() => setBad(true)} />
            </span>
          </div>
        ) : (
          <div className="k-day"><LuBell aria-hidden="true" /></div>
        )}
      </div>
      <button type="button" className="k-name" onClick={act}>{item.name}</button>
      <div className="k-foot">
        <button type="button" className={`k-alertme ${on ? "k-set-on" : ""}`} aria-label={on ? `Alert on for ${item.name}, see your alerts` : `Alert me about ${item.name}`} onClick={act}>
          {on ? <LuCheck aria-hidden="true" /> : <LuBell aria-hidden="true" />}{on ? "Alert on" : "Alert me"}
        </button>
      </div>
    </article>
  );
}
export function WantedGrid({ items }) {
  const on = useWatched();
  return <div className="k-grid">{items.map((i) => <WantedCard key={`${i.of}${i.name}`} item={i} on={on.has(i.name.toLowerCase())} />)}</div>;
}

// Shoes the store doesn't list, from StockX, each one tap from an alert
export function Elsewhere({ words, ask = {}, skip }) {
  const { items, signedIn, wear } = useLook();
  const start = useAsk();
  const [found, setFound] = useState({ words: "", list: [] });
  useEffect(() => {
    if (!signedIn || !wear || words.length < 3) return undefined;
    const stop = new AbortController();
    const t = setTimeout(() => {
      api
        .get(`/stockx/search?q=${encodeURIComponent(words)}`, { signal: stop.signal })
        .then((res) => setFound({ words, list: res.data.data || [] }))
        .catch(() => {});
    }, 700);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [words, signedIn, wear]);
  const have = useMemo(() => new Set([...items.map((i) => i.name.toLowerCase()), ...(skip || [])]), [items, skip]);
  const list = found.words === words ? found.list.filter((x) => x.title && !have.has(x.title.toLowerCase())).slice(0, 6) : [];
  const category = !wear ? "other" : ask.kind === "cloth" ? "clothing" : "sneakers";
  const preset = { size: ask.size, cond: ask.cond, hi: ask.hi };
  return (
    <section className="k-elsewhere">
      {list.length > 0 && <h2 className="k-sub">Get told when it lands</h2>}
      {list.map((x) => (
        <div key={x.productId || x.title} className="k-row">
          <span className="k-thumb k-white">{x.image_url && <img src={x.image_url} alt="" loading="lazy" />}</span>
          <span className="k-grow k-row-name">{x.title}</span>
          <button type="button" className="k-pill" aria-label={`Alert for ${x.title}`} onClick={() => start({ name: x.title, sku: x.styleId, image: x.image_url, category, stockx_product_id: x.productId, stockx_url_key: x.urlKey }, preset)}><LuBell aria-hidden="true" />Alert</button>
        </div>
      ))}
      <Link className={list.length ? "k-quiet" : "k-go"} to={searchAlertPath(words, category, signedIn)}>Alert me for "{words}"</Link>
    </section>
  );
}

// ================================================================ Alerts
// One header to find something, then three tabs, so nothing sits far down.
// Something new and unread opens on that instead.
export function Alerts({ view }) {
  const { inbox, alerts, signedIn, signedOut, go, wear } = useLook();
  const params = new URLSearchParams(view.search);
  const asked = ["find", "new", "watch"].includes(params.get("show")) ? params.get("show") : null;
  const [text, setText] = useState(params.get("q") || "");
  const unread = (inbox || []).filter((n) => !n.read).length;
  // Where it opens is decided once: reading the last new one stays put
  const [opens, setOpens] = useState(null);
  if (!opens && (signedOut || (signedIn && inbox))) setOpens(unread ? "new" : "find");
  const tab = asked || opens;
  const show = (k) => go(alertsPath(k), { replace: true, list: true });
  const box = useRef(null);
  const tabs = [
    ["find", wear ? "Find a pair" : "Find it", 0],
    ["new", "New for you", unread],
    ["watch", "Watching", alerts?.length || 0],
  ];
  const say = wear ? "Search any shoe" : "Search for an item";
  return (
    <div className="k-alerts">
      <section className="k-atop">
        <span className="k-bell"><LuBell aria-hidden="true" /></span>
        <div>
          <h1>{wear ? "Never miss your pair" : "Never miss a restock"}</h1>
          <p>{wear ? "Find any shoe, pick your size, and we'll tell you when it lands." : "Find what you're waiting for and we'll tell you when it's in."}</p>
        </div>
        <form className="k-find" role="search" onSubmit={(e) => { e.preventDefault(); box.current.blur(); }}>
          <LuSearch aria-hidden="true" />
          <input
            ref={box} type="search" value={text} placeholder={say} aria-label={say} autoComplete="off" autoCorrect="off" enterKeyHint="search"
            onChange={(e) => {
              setText(e.target.value);
              if (tab !== "find") show("find");
            }}
          />
        </form>
      </section>
      <div className="k-seg k-tabs" role="group" aria-label="Alerts">
        {tabs.map(([k, label, n]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => show(k)}>
            {label}{n > 0 && <span className={`k-count ${k === "new" ? "k-hotcount" : ""}`}><Num n={n} /></span>}
          </button>
        ))}
      </div>
      {!tab && <p className="k-mute k-inset" role="status">Loading</p>}
      {tab === "find" && <Find q={text.trim()} />}
      {tab === "new" && (signedIn ? <Inbox /> : <LogIn what="what's new for you" show="new" />)}
      {tab === "watch" && (signedIn ? <Watching /> : <LogIn what="what you're watching" show="watch" />)}
    </div>
  );
}

function LogIn({ what, show }) {
  return (
    <div className="k-empty">
      <p>Log in to see {what}.</p>
      <Link className="k-go" to={`/store/login?redirect=${encodeURIComponent(alertsPath(show))}`}>Log in</Link>
    </div>
  );
}

const FIRST = 12;
function Find({ q }) {
  const { items, go, wear } = useLook();
  const list = useNotHere();
  const [pick, setPick] = useState("all");
  const [n, setN] = useState(FIRST);
  const kinds = [["popular", "Popular"], ["out", "Sold out"]].filter(([k]) => list?.some((x) => x.of === k));
  const of = kinds.some(([k]) => k === pick) ? pick : "all";
  const match = useMemo(() => matchWanted(list || [], q), [list, q]);
  const shown = match.filter((x) => of === "all" || x.of === of);
  const inStock = useMemo(() => {
    const words = wordsOf(q);
    return words.length ? items.filter((i) => hasWords(i.text, words)).length : 0;
  }, [items, q]);
  const names = useMemo(() => match.map((x) => x.name.toLowerCase()), [match]);
  const nothing = q ? `We don't have "${q}" yet. Set an alert and we'll tell you if it lands.` : wear ? "Search for any shoe above and we'll tell you when it lands." : "Nothing is sold out right now. Search for something and we'll tell you when it lands.";
  return (
    <>
      {inStock > 0 && (
        <button type="button" className="k-instock" onClick={() => go(listPath(NO_FILTERS, q))}>
          <LuCheck aria-hidden="true" /><span className="k-grow"><Num n={inStock} /> in stock now for "{q}"</span><LuChevronRight aria-hidden="true" />
        </button>
      )}
      {kinds.length > 1 && (
        <div className="k-picks k-wantpicks" role="group" aria-label="Show">
          {[["all", "All"], ...kinds].map(([k, label]) => (
            <button key={k} type="button" className={`k-pill ${of === k ? "k-on" : ""}`} aria-pressed={of === k} onClick={() => { setPick(k); setN(FIRST); }}>
              {label}<span className="k-mute"><Num n={match.filter((x) => k === "all" || x.of === k).length} /></span>
            </button>
          ))}
        </div>
      )}
      {!list && <div className="k-grid k-ghosts" role="status" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <span key={i} />)}</div>}
      {shown.length > 0 && <WantedGrid items={shown.slice(0, n)} />}
      {shown.length > n && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setN(n + 24)}>Show more</button></div>}
      {list && !shown.length && <div className="k-empty"><p>{nothing}</p></div>}
      {q.length > 1 && <Elsewhere words={q} skip={names} />}
    </>
  );
}

function Inbox() {
  const { inbox, readInbox, go, byId, openSheet } = useLook();
  const [all, setAll] = useState(false);
  const list = inbox || [];
  const open = (n) => {
    if (!n.read) readInbox(n.id);
    if (n.inventory_id) go(`/store/dashboard?item=${n.inventory_id}${n.alert_id ? `&alert=${n.alert_id}` : "&from=alert"}`);
  };
  if (inbox === null) return <p className="k-mute k-inset" role="status">Loading</p>;
  if (!list.length) {
    return (
      <div className="k-empty">
        <p>When something you want comes in, it shows up here.</p>
        <button type="button" className="k-go" onClick={() => go(alertsPath("find"), { replace: true })}>Find something to watch</button>
      </div>
    );
  }
  return (
    <div className="k-lists">
      <div className="k-listtop">
        {list.some((n) => !n.read) && <button type="button" className="k-link" onClick={() => readInbox()}>Mark all read</button>}
        <button type="button" className="k-link" onClick={() => openSheet({ type: "clearinbox" })}>Clear all</button>
      </div>
      {(all ? list : list.slice(0, 10)).map((n) => (
        <button key={n.id} type="button" className="k-row" onClick={() => open(n)}>
          <span className="k-thumb"><Photo src={n.image_url} /></span>
          <span className="k-grow"><span className="k-row-name">{n.message}</span><span className="k-mute">{new Date(n.sent_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{n.inventory_id && !byId.has(n.inventory_id) ? ", sold" : ""}</span></span>
          {!n.read && <i className="k-dot"><span className="sr-only">New</span></i>}
        </button>
      ))}
      {!all && list.length > 10 && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setAll(true)}>See all {list.length}</button></div>}
    </div>
  );
}

function Watching() {
  const { alerts, openSheet, women, go } = useLook();
  return (
    <div className="k-lists">
      {alerts && !alerts.length && (
        <div className="k-empty">
          <p>You're not watching anything yet. Find it, tap "Alert me", and we'll tell you as soon as it's in.</p>
          <button type="button" className="k-go" onClick={() => go(alertsPath("find"), { replace: true })}>Find something to watch</button>
        </div>
      )}
      {(alerts || []).map((a) => <AlertRow key={a.id} alert={a} onEdit={() => openSheet({ type: "editalert", id: a.id })} women={women} />)}
      <button type="button" className="k-set" onClick={() => openSheet({ type: "notify" })}><span className="k-grow">Alert settings</span><LuChevronRight aria-hidden="true" /></button>
    </div>
  );
}

const priceWords = (a) => {
  const lo = Number(a.min_price) || null;
  const hi = Number(a.max_price) || null;
  return lo && hi ? `$${lo} to $${hi}` : hi ? `up to $${hi}` : lo ? `$${lo} and up` : "any price";
};

function AlertRow({ alert: a, onEdit, women }) {
  const { save } = useAlertSave();
  const { go } = useLook();
  const toggle = async (active) => {
    const problem = await save(a.id, { active });
    if (problem) showToast({ tone: "error", message: problem });
  };
  const size = a.size ? (/^[\dA-Z/.]{1,9}$/.test(a.size) ? `Size ${sizeLabel(a.size, women)}` : a.size) : ["sneakers", "clothing"].includes(a.category) ? "Any size" : "";
  const words = [size, priceWords(a), a.category === "trading_cards" ? cardPrefsLabel(a) : a.condition_preference === "brand_new" ? "new" : a.condition_preference === "pre_owned" ? "pre-owned" : ""].filter(Boolean).join(", ");
  return (
    <div className={`k-row ${a.active ? "" : "k-off"}`}>
      <span className="k-thumb k-white"><Photo src={a.image_url} /></span>
      <span className="k-grow">
        <button type="button" onClick={onEdit} aria-label={`Edit alert for ${a.product_name}`}><span className="k-row-name">{a.product_name}</span></button>
        <span className="k-mute">{words[0].toUpperCase() + words.slice(1)}</span>
        {a.in_stock && <button type="button" className="k-pill k-nowin" onClick={() => go(`/store/dashboard?item=${a.in_stock.id}&alert=${a.id}`)}>In stock now, {money(Math.round(Number(a.in_stock.price)))}</button>}
      </span>
      <Switch on={a.active} label={`Notifications for ${a.product_name}`} onChange={toggle} />
    </div>
  );
}

// Clearing can't be undone, so it asks first
export function ClearInboxSheet({ onClose }) {
  const { inbox, clearInbox } = useLook();
  const [busy, setBusy] = useState(false);
  const n = inbox?.length || 0;
  const clear = async () => {
    setBusy(true);
    const ok = await clearInbox();
    if (ok) onClose();
    else setBusy(false);
  };
  return (
    <Sheet title="Clear all notifications?" onClose={onClose} foot={<><button type="button" className="k-go" disabled={busy} onClick={clear}>{busy ? "Clearing" : "Clear all"}</button><button type="button" className="k-quiet" onClick={onClose}>Keep them</button></>}>
      <p className="k-mute k-inset">{n === 1 ? "This one is" : `All ${n} are`} deleted for good. Your alerts stay on.</p>
    </Sheet>
  );
}

// ================================================================ Right after an alert is set
export function AlertedSheet({ what, onClose }) {
  const { go, openSheet, profile } = useLook();
  const how = profile?.notify_email ? "email you" : "tell you";
  const see = () => go(alertsPath("watch"));
  return (
    <Sheet
      title="Your alert is on"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="k-go k-phoneonly" onClick={() => openSheet({ type: "install" })}>Add the app</button>
          <button type="button" className="k-go k-deskonly" onClick={see}>See your alerts</button>
          <button type="button" className="k-quiet k-phoneonly" onClick={see}>See your alerts</button>
        </>
      }
    >
      <div className="k-done-top"><span className="k-bell"><LuCheck aria-hidden="true" /></span><p>We'll {how} the moment <b>{what}</b> is in.</p></div>
      <section className="k-appbox">
        <span className="k-appicon k-phoneonly"><LuSmartphone aria-hidden="true" /></span>
        <span className="k-qr k-deskonly"><Suspense fallback={null}><AppQr /></Suspense></span>
        <div>
          <h3>Want this on your phone?</h3>
          <p className="k-phoneonly">Add it to your home screen and turn on push, so you're first in line.</p>
          <p className="k-deskonly">Scan this with your phone's camera, then add it to your home screen and turn on push, so you're first in line.</p>
        </div>
      </section>
    </Sheet>
  );
}

// In the app: the same moment, asking for notifications. Already on (from
// another store), it only says the alert is set.
export function AppPushSheet({ what, onClose }) {
  const { go } = useLook();
  const [push, setPush] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    getPushSubscriptionStatus().then(setPush).catch(() => setPush("not-subscribed"));
  }, []);
  const turnOn = async () => {
    setBusy(true);
    setError("");
    try {
      await subscribeToPush();
      setPush("subscribed");
    } catch (e) {
      setError(e.message || "Couldn't turn on notifications. Try again.");
    }
    setBusy(false);
  };
  const on = push === "subscribed";
  return (
    <Sheet
      title="Your alert is on"
      onClose={onClose}
      foot={
        on ? <button type="button" className="k-go" onClick={onClose}>Done</button> : (
          <>
            <button type="button" className="k-go" disabled={busy || !push} onClick={turnOn}>Turn on notifications</button>
            <button type="button" className="k-quiet" onClick={onClose}>Not now</button>
          </>
        )
      }
    >
      <div className="k-done-top">
        <span className="k-bell"><LuCheck aria-hidden="true" /></span>
        <p>We'll tell you the moment <b>{what}</b> is in.</p>
        <p role="status">{on ? "Notifications are on for this phone." : "Pairs can sell in minutes. A notification gets you there first."}</p>
      </div>
      {error && <p className="k-oops" role="alert">{error}</p>}
      {on && <button type="button" className="k-quiet" onClick={() => go(alertsPath("watch"))}>See your alerts</button>}
    </Sheet>
  );
}

// ================================================================ On a product's page
// Not your size? The sizes in stock open that pair; any other gets an alert.
// Open on a tablet or computer, one line on a phone until it's tapped.
export function NotYourSize({ item, onOpen }) {
  const { items, alerts, mySizes, women, signedIn, go } = useLook();
  const done = useAlertSet();
  const chart = SIZES_BY_CATEGORY[item.category] || [];
  const name = item.name.toLowerCase();
  const here = useMemo(() => {
    const m = new Map();
    for (const i of items) if (i.name.toLowerCase() === name && i.size && (!m.has(i.size) || i.cond === item.cond)) m.set(i.size, i.id);
    return m;
  }, [items, name, item.cond]);
  const on = new Set((alerts || []).filter((a) => a.active && a.product_name?.toLowerCase() === name).map((a) => a.size));
  const [open, setOpen] = useState(() => window.innerWidth >= 700);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!chart.length || !item.size) return null;
  const free = (z) => z !== item.size && !here.has(z) && !on.has(z);
  // Starts on theirs, when it's one they can get an alert for
  const sizes = (picked || mySizes.filter((z) => chart.includes(z))).filter(free);
  const what = sizes.length === 1 ? `size ${sizeLabel(sizes[0], women && mensOf(sizes[0]) !== null)}` : `${sizes.length} sizes`;
  const save = async () => {
    if (!signedIn) {
      go(`/store/signup?redirect=${encodeURIComponent(`/store/dashboard?track=${item.id}`)}`);
      return;
    }
    if (!sizes.length) {
      setError("Pick a size first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/alerts", { product_name: item.name, category: item.category, sizes, sku: item.sku || null, image_url: item.photos[0] || null, notify_email: true, notify_inapp: true });
      setPicked([]);
      done(`${item.name} in ${what}`);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't set that alert. Try again.");
    }
    setBusy(false);
  };
  if (!open) return <button type="button" className="k-oneline" aria-expanded="false" onClick={() => setOpen(true)}><LuBell aria-hidden="true" /><span className="k-grow">Not your size? Get an alert</span><LuChevronDown aria-hidden="true" /></button>;
  return (
    <section className="k-other" aria-label="Other sizes">
      <h2><LuBell aria-hidden="true" />Not your size?</h2>
      <p className="k-mute">{here.size > 1 ? "Sizes marked In stock open that one. Pick any other and we'll tell you when it's in." : "Pick one and we'll tell you when it's in."}</p>
      {item.category === "sneakers" && <MensWomens />}
      <div className="k-sizes">
        {chart.map((z) => {
          const label = sizeLabel(z, women);
          if (z === item.size) return <button key={z} type="button" disabled>{label}<small>This one</small></button>;
          if (here.has(z)) return <button key={z} type="button" className="k-here" aria-label={`Size ${label}, in stock`} onClick={() => onOpen(here.get(z))}>{label}<small>In stock</small></button>;
          if (on.has(z)) return <button key={z} type="button" disabled aria-label={`Size ${label}, alert on`}>{label}<small>Alert on</small></button>;
          return <button key={z} type="button" aria-pressed={sizes.includes(z)} onClick={() => { setError(""); setPicked(sizes.includes(z) ? sizes.filter((x) => x !== z) : [...sizes, z]); }}>{label}</button>;
        })}
      </div>
      {error && <p className="k-oops" role="alert">{error}</p>}
      <button type="button" className="k-go k-line1" disabled={busy} onClick={save}>{busy ? "Saving" : sizes.length ? `Alert me for ${what}` : "Alert me"}</button>
    </section>
  );
}

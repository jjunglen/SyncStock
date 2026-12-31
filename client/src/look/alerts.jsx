import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuBell, LuCheck, LuChevronDown, LuChevronLeft, LuChevronRight, LuSearch, LuSmartphone } from "react-icons/lu";
import api from "../lib/api.js";
import { SIZES_BY_CATEGORY } from "../lib/categories.js";
import { cardPrefsLabel } from "../lib/alertOptions.js";
import { getPushSubscriptionStatus, subscribeToPush } from "../lib/push.js";
import { showToast } from "../lib/toast.js";
import { NO_FILTERS, alertsPath, listPath } from "./address.js";
import { useReleases } from "./data.js";
import { inStockCards, matchWanted, photosFirst, useAlertSave, useAlertSet, useLookup, useNotHere, usePopularHere, withFound, wordsOf } from "./alerts.js";
import { hasWords } from "./engine.js";
import { mensOf, sizeLabel } from "./items.js";
import { Num } from "./Num.jsx";
import { MensWomens, Sheet, Switch, YourSize } from "./parts.jsx";
import { money, useLook } from "./shared.js";
import { Upcoming } from "./upcoming.jsx";
import { Elsewhere, LineAlert, Photo, Rail, WantedCards, WantedGrid } from "./wanted.jsx";
import { price } from "../lib/currency.js";

const AppQr = lazy(() => import("./AppQr.jsx"));

// ================================================================ Alerts
// One header to find something, then its tabs, so nothing sits far down.
// Something new and unread opens on that instead.
export function Alerts({ view }) {
  const { inbox, alerts, signedIn, signedOut, go, wear, shoes } = useLook();
  const releases = useReleases(shoes);
  // Only once the server says there is one, so the tab never flashes by
  const hasSoon = shoes && !!releases && !releases.off && !releases.failed;
  const params = new URLSearchParams(view.search);
  const said = params.get("show");
  // "popular": Find, with everything popular as a list
  const popular = said === "popular";
  const asked = popular ? "find" : ["find", "new", "watch"].includes(said) || (said === "soon" && hasSoon) ? said : null;
  const [text, setText] = useState(params.get("q") || "");
  const unread = (inbox || []).filter((n) => !n.read).length;
  // Where it opens is decided once: reading the last new one stays put
  const [opens, setOpens] = useState(null);
  if (!opens && (signedOut || (signedIn && inbox))) setOpens(unread ? "new" : "find");
  const tab = asked || opens;
  const show = (k) => go(alertsPath(k), { replace: true, list: true });
  const box = useRef(null);
  const tabs = [
    ["find", wear ? "Find a pair" : "Find it", 0, "Find"],
    ["new", "New for you", unread, "New"],
    ...(hasSoon ? [["soon", "Upcoming", 0]] : []),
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
              if (popular || (tab !== "find" && tab !== "soon")) show("find");
            }}
          />
        </form>
      </section>
      <div className={`k-seg k-tabs ${hasSoon ? "k-tabs4" : ""}`} role="group" aria-label="Alerts">
        {tabs.map(([k, label, n, short]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => show(k)}>
            {hasSoon && short ? <><span className="k-long">{label}</span><span className="k-short" aria-hidden="true">{short}</span></> : label}{n > 0 && <span className={`k-count ${k === "new" ? "k-hotcount" : ""}`}><Num n={n} /></span>}
          </button>
        ))}
      </div>
      {!tab && <p className="k-mute k-inset" role="status">Loading</p>}
      {tab === "find" && <Find key={popular} q={text.trim()} popularOnly={popular && !text.trim()} />}
      {tab === "soon" && <Upcoming q={text.trim()} list={releases?.items} />}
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
const FEW = 6;
function Find({ q, popularOnly }) {
  const { items, go, wear } = useLook();
  const list = useNotHere();
  const here = usePopularHere();
  const [more, setMore] = useState({ q: "", n: 0 });
  // Searching: a few of the store's own, so the other shoes sit close by
  const n = more.q === q && more.n ? more.n : q ? FEW : FIRST;
  const found = useLookup(q);
  // As the server understood it ("jordn 4 brd" → "jordan 4 bred")
  const said = found?.text || q;
  // In stock in one size is still worth an alert in another. Asked for by
  // name (a few shoes): first. A broad search ("jordan"): after the rest.
  const match = useMemo(() => {
    if (!q) return list || [];
    const here = inStockCards(items, said);
    const rest = withFound(matchWanted(list || [], said), found, items);
    return photosFirst(here.length < 4 ? [...here, ...rest] : [...rest, ...here]);
  }, [list, items, q, said, found]);
  const inStock = useMemo(() => {
    const words = q ? wordsOf(said) : [];
    return words.length ? items.filter((i) => hasWords(i.text, words)).length : 0;
  }, [items, q, said]);
  const looking = q.length > 1 && !found;
  const names = useMemo(() => match.map((x) => x.name.toLowerCase()), [match]);
  const nothing = q ? `We don't have "${said}" yet. Set an alert and we'll tell you if it lands.` : wear ? "Search for any shoe above and we'll tell you when it lands." : "Nothing is sold out right now. Search for something and we'll tell you when it lands.";
  // Searching: every match in one grid. Otherwise what's popular to swipe,
  // then what's sold out.
  const popular = q ? [] : [...match.filter((x) => x.of === "popular"), ...here];
  const grid = q ? match : match.filter((x) => x.of === "out");
  const seeAll = () => go(alertsPath("popular"));
  if (popularOnly && popular.length) {
    return (
      <section aria-label="Popular here">
        <div className="k-listhead k-popularhead">
          <button type="button" className="k-back" data-tap="left" aria-label="Back to Find" onClick={() => go(alertsPath("find"), { replace: true })}><LuChevronLeft aria-hidden="true" /></button>
          <h2>Popular here</h2><span className="k-mute">{popular.length}</span>
        </div>
        <WantedGrid items={popular.slice(0, more.n || 24)} plain />
        {popular.length > (more.n || 24) && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setMore({ q, n: (more.n || 24) + 24 })}>Show more</button></div>}
      </section>
    );
  }
  return (
    <>
      {found?.changed && <p className="k-mute k-inset k-showing" role="status">Showing results for <b>{said}</b></p>}
      {inStock > 0 && (
        <button type="button" className="k-instock" onClick={() => go(listPath(NO_FILTERS, said))}>
          <LuCheck aria-hidden="true" /><span className="k-grow"><Num n={inStock} /> in stock now for "{said}"</span><LuChevronRight aria-hidden="true" />
        </button>
      )}
      {q && found && <LineAlert words={said} found={match} />}
      {(!list || (looking && !match.length)) && <div className="k-grid k-ghosts" role="status" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <span key={i} />)}</div>}
      {popular.length > 0 && <Rail title="Popular here" kind="k-bigrail" total={popular.length} onAll={popular.length > FIRST ? seeAll : null}>
          <WantedCards items={popular.slice(0, FIRST)} plain />
          {popular.length > FIRST && <button type="button" className="k-seeall" onClick={seeAll}><span>See all {popular.length}</span><span className="k-ring"><LuChevronRight aria-hidden="true" /></span></button>}
        </Rail>}
      {grid.length > 0 && (
        <section aria-label={q ? "Matches" : "Sold out"}>
          {!q && <h2 className="k-month">Sold out</h2>}
          {q && found?.close && <h2 className="k-month">Close to what you typed</h2>}
          <WantedGrid items={grid.slice(0, n)} plain={!q} />
          {grid.length > n && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setMore({ q, n: n + 24 })}>Show more</button></div>}
        </section>
      )}
      {list && !looking && !match.length && !inStock && <div className="k-empty"><p>{nothing}</p></div>}
      {q.length > 1 && !looking && <Elsewhere words={said} skip={names} everyone={found?.everyone} />}
    </>
  );
}

function Inbox() {
  const { inbox, readInbox, go, byId, openSheet, now } = useLook();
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
  // Today, the week before it, then the rest
  const today = new Date(now).setHours(0, 0, 0, 0);
  const groups = [["Today", today, Infinity], ["This week", today - 6 * 86400000, today], ["Earlier", -Infinity, today - 6 * 86400000]]
    .map(([title, from, to]) => [title, (all ? list : list.slice(0, 10)).filter((n) => new Date(n.sent_at) >= from && new Date(n.sent_at) < to)])
    .filter(([, some]) => some.length);
  return (
    <div className="k-lists">
      <div className="k-listtop">
        {list.some((n) => !n.read) && <button type="button" className="k-link" onClick={() => readInbox()}>Mark all read</button>}
        <button type="button" className="k-link" onClick={() => openSheet({ type: "clearinbox" })}>Clear all</button>
      </div>
      {groups.map(([title, some]) => (
        <section key={title}>
          <h2 className="k-group">{title}</h2>
          {some.map((n) => (
            <button key={n.id} type="button" className="k-row" onClick={() => open(n)}>
              <span className="k-thumb"><Photo src={n.image_url} /></span>
              <span className="k-grow"><span className="k-row-name">{n.message}</span><span className="k-mute">{new Date(n.sent_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{n.inventory_id && !byId.has(n.inventory_id) ? ", sold" : ""}</span></span>
              {!n.read && <i className="k-dot"><span className="sr-only">New</span></i>}
            </button>
          ))}
        </section>
      ))}
      {!all && list.length > 10 && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setAll(true)}>See all {list.length}</button></div>}
    </div>
  );
}

function Watching() {
  const { alerts, openSheet, women, go } = useLook();
  const row = (a) => <AlertRow key={a.id} alert={a} onEdit={() => openSheet({ type: "editalert", id: a.id })} women={women} />;
  const ready = (alerts || []).filter((a) => a.in_stock);
  const rest = (alerts || []).filter((a) => !a.in_stock);
  return (
    <div className="k-lists">
      {alerts && !alerts.length && (
        <div className="k-empty">
          <p>You're not watching anything yet. Find it, tap "Alert me", and we'll tell you as soon as it's in.</p>
          <button type="button" className="k-go" onClick={() => go(alertsPath("find"), { replace: true })}>Find something to watch</button>
        </div>
      )}
      {ready.length > 0 && <section><h2 className="k-group">Ready to buy</h2><div className="k-readies">{ready.map(row)}</div></section>}
      {rest.length > 0 && <section>{ready.length > 0 && <h2 className="k-group">Still watching</h2>}{rest.map(row)}</section>}
      <button type="button" className="k-set" onClick={() => openSheet({ type: "notify" })}><span className="k-grow">Notifications</span><LuChevronRight aria-hidden="true" /></button>
    </div>
  );
}

const priceWords = (a) => {
  const lo = Number(a.min_price) || null;
  const hi = Number(a.max_price) || null;
  return lo && hi ? `${price(lo)} to ${price(hi)}` : hi ? `up to ${price(hi)}` : lo ? `${price(lo)} and up` : "any price";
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
    <div className={`k-row ${a.active ? "" : "k-off"} ${a.in_stock ? "k-ready" : ""}`}>
      <span className="k-thumb k-white"><Photo src={a.image_url} /></span>
      <span className="k-grow">
        <button type="button" onClick={onEdit} aria-label={`Edit alert for ${a.product_name}`}><span className="k-row-name">{a.product_name}</span></button>
        <span className="k-mute">{words[0].toUpperCase() + words.slice(1)}</span>
      </span>
      <Switch on={a.active} label={`Notifications for ${a.product_name}`} onChange={toggle} />
      {a.in_stock && <button type="button" className="k-alertme k-set-on" onClick={() => go(`/store/dashboard?item=${a.in_stock.id}&alert=${a.id}`)}>In stock now, {money(Math.round(Number(a.in_stock.price)))}<LuChevronRight aria-hidden="true" /></button>}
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
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!chart.length || !item.size) return null;
  const free = (z) => z !== item.size && !here.has(z) && !on.has(z);
  // Nothing picked to start with: their own sizes are only marked
  const sizes = picked.filter(free);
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
          return <button key={z} type="button" aria-pressed={sizes.includes(z)} onClick={() => { setError(""); setPicked(sizes.includes(z) ? sizes.filter((x) => x !== z) : [...sizes, z]); }}>{mySizes.includes(z) && <YourSize />}{label}</button>;
        })}
      </div>
      {error && <p className="k-oops" role="alert">{error}</p>}
      <button type="button" className="k-go k-line1" disabled={busy} onClick={save}>{busy ? "Saving" : sizes.length ? `Alert me for ${what}` : "Alert me"}</button>
    </section>
  );
}

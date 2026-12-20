import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuBanknote, LuBell, LuCheck, LuChevronDown, LuChevronRight, LuCircleHelp, LuFootprints, LuLogOut, LuMoon, LuPause, LuPlay, LuPlus, LuSearch, LuSmartphone, LuSun, LuTrendingDown, LuUser, LuX } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { removeFromCart, useCart } from "../lib/cart.js";
import { SIZES_BY_CATEGORY } from "../lib/categories.js";
import { setTrackedAlerts } from "../lib/quickTrack.js";
import { isPushSupported, subscribeToPush, getPushSubscriptionStatus } from "../lib/push.js";
import { showToast } from "../lib/toast.js";
import { useStoreInfo } from "../lib/storeInfo.js";
import LogoutEverywhere from "../components/auth/LogoutEverywhere.jsx";
import SizeAlertPicks from "../components/dashboard/SizeAlertPicks.jsx";
import SyncStockMark from "../components/ui/SyncStockMark.jsx";
import { checkOut, savePlace } from "./data.js";
import { ALERTS, NO_FILTERS, listPath } from "./address.js";
import { sizeLabel } from "./items.js";
import { Cards, Choice, Row, Sheet, Switch } from "./parts.jsx";
import { money, useLook } from "./shared.js";

const SITE = "https://www.syncstock.io";
const FAQ = [
  ["Is it free?", "Yes, always free for shoppers. The store pays for SyncStock, not you."],
  ["Do I need an account?", "No to browse what's in stock. Only to save your sizes and alerts, so we know where to reach you."],
  ["How fast will I hear about a restock?", "Within a few minutes of it going live. We wait until the store finishes listing a drop, so you get one message with everything in your size, not ten."],
  ["How do I stop alerts?", "Turn any channel off under You, or delete an alert."],
];
const Faq = ({ open }) => (
  <div className="k-faq">
    {FAQ.map(([q, a]) => <details key={q} open={open}><summary>{q}<LuChevronDown aria-hidden="true" /></summary><p>{a}</p></details>)}
  </div>
);

// ================================================================ First visit, signed out
export function Front() {
  const { items, storeName, go, women } = useLook();
  const top = items.find((i) => i.kind === "shoe" && i.size) || items[0];
  return (
    <>
      <section className="k-front">
        <div>
          <h1>Never miss your size at {storeName}</h1>
          <p>Save your sizes, pick what you want, and we'll tell you the moment it's back, by email or push.</p>
          <div className="k-two">
            <Link className="k-go" to="/store/signup">Create your alerts</Link>
            <button type="button" className="k-go k-line1" onClick={() => go("/browse")}>Browse inventory</button>
          </div>
        </div>
        {top && (
          <div className="k-ping">
            <span className="k-thumb"><img src={cardImage(top.photos[0], 300)} alt="" /></span>
            <span><b>Back in your size</b><br />{top.name}{top.size ? `, size ${sizeLabel(top.size, women)}` : ""}<br /><span className="k-mute">Email sent, push sent</span></span>
          </div>
        )}
      </section>
      <div className="k-title"><h2>In stock right now</h2><button type="button" className="k-link" onClick={() => go(listPath({ ...NO_FILTERS, kind: "shoe" }))}>Browse everything</button></div>
      <Cards items={items.slice(0, 8)} listKey="front" />
      <div className="k-title" id="how-it-works"><h2>How it works</h2></div>
      <div className="k-steps">
        {[[LuBell, "Alerts the second your size drops", "By email, push or your inbox on this site."], [LuSearch, "Search the whole store", "By name, SKU or size, even with a typo."], [LuTrendingDown, "Price-drop alerts", "Hear when something you want gets cheaper."]].map(([Icon, t, d]) => <div key={t}><Icon aria-hidden="true" /><b>{t}</b><p>{d}</p></div>)}
      </div>
      <div className="k-title"><h2>Questions and answers</h2></div>
      <Faq />
    </>
  );
}

export function Footer() {
  const { go, signedIn, openSheet } = useLook();
  const sells = useStoreInfo()?.sell_enabled;
  return (
    <footer className="k-footer">
      <nav aria-label="Shop"><b>Shop</b><Link to={listPath({ ...NO_FILTERS, kind: "shoe" })}>Sneakers</Link><Link to={listPath({ ...NO_FILTERS, kind: "cloth" })}>Clothing</Link><Link to={listPath({ ...NO_FILTERS, hot: true, sort: "savings" })}>Hot deals</Link>{sells && <Link to="/store/sell">Sell your items</Link>}</nav>
      <nav aria-label="Your account"><b>Your account</b>{signedIn ? <><Link to="/store/profile">Profile and sizes</Link><Link to={ALERTS}>Your alerts</Link></> : <><button type="button" onClick={() => go("/store/signup")}>Sign up for alerts</button><button type="button" onClick={() => go("/store/login")}>Log in</button></>}<button type="button" onClick={() => openSheet({ type: "how" })}>How alerts work</button></nav>
      <nav aria-label="About"><b>About</b><a href={`${SITE}/stores`}>More stores on SyncStock</a><a href={`${SITE}/privacy`}>Privacy Policy</a><a href={`${SITE}/terms`}>Terms of Service</a><a href={`${SITE}/cookies`}>Cookie Policy</a></nav>
      <p>Powered by SyncStock</p>
    </footer>
  );
}

// A row's photo. A sold pair's photo can be gone from the store: a plain
// icon then, not a broken picture
function Photo({ src }) {
  const [bad, setBad] = useState(null);
  return src && bad !== src ? <img src={cardImage(src, 200)} alt="" loading="lazy" onError={() => setBad(src)} /> : <LuFootprints className="k-nophoto" aria-hidden="true" />;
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
              <span className="k-grow"><b>{i.name}</b><br />{i.size ? `Size ${sizeLabel(i.size, women)}, ` : ""}{money(i.price)}</span>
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
  const { profile, alerts, mySizes, openSheet, go } = useLook();
  const ways = [profile?.notify_email && "email", profile?.notify_inapp && "push"].filter(Boolean);
  const steps = [
    ["Save your sizes", mySizes.length > 0, "Add your sizes", () => openSheet({ type: "sizes" })],
    ["Pick a shoe to watch", alerts?.length > 0, "Pick a shoe", () => go("/store/track")],
    ["Choose email or push", ways.length > 0, "Choose how", () => openSheet({ type: "notify" })],
  ];
  const next = profile && alerts ? steps.find((s) => !s[1]) : null;
  if (next) {
    return (
      <section className="k-hear" aria-label="Set up your alerts">
        <div>
          <Logos />
          <h2>Never miss your size</h2>
          <p>Three quick steps, and we'll tell you the moment it lands.</p>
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
  const n = alerts?.length || 0;
  return (
    <section className="k-hear" aria-label="Your alerts">
      <div>
        <Logos />
        <h2>Never miss your size</h2>
        <p>{n ? `You have ${n} ${n === 1 ? "alert" : "alerts"} on. We'll reach you by ${ways.join(" and ")}.` : "We'll tell you the moment it lands."}</p>
        <div className="k-all-go">
          <button type="button" className="k-go" onClick={() => go("/store/track")}><LuPlus aria-hidden="true" />New alert</button>
          <button type="button" className="k-go k-line1" onClick={() => go(ALERTS)}>Your alerts</button>
        </div>
      </div>
      <Arrivals />
    </section>
  );
}

export function Alerts() {
  const { inbox, readInbox, alerts, openSheet, go, byId, women } = useLook();
  const [all, setAll] = useState(false);
  const list = inbox || [];
  const shown = all ? list : list.slice(0, 3);
  const unread = list.some((n) => !n.read);
  const heading = useRef(null);
  // Closing from far down goes back to the top of the list
  const close = () => {
    setAll(false);
    requestAnimationFrame(() => heading.current?.getBoundingClientRect().top < 100 && window.scrollTo(0, 0));
  };
  const open = (n) => {
    if (!n.read) readInbox(n.id);
    if (n.inventory_id) go(`/store/dashboard?item=${n.inventory_id}${n.alert_id ? `&alert=${n.alert_id}` : "&from=alert"}`);
  };
  return (
    <div className="k-narrow">
      <div className="k-title"><h1>Alerts</h1><Link className="k-go k-go-small" to="/store/track"><LuPlus aria-hidden="true" />New alert</Link></div>
      <div ref={heading} className={`k-title k-tight ${all ? "k-pin" : ""}`}>
        <h2>New for you</h2>
        <span className="k-links">
          {unread && <button type="button" className="k-link" onClick={() => readInbox()}>Mark all read</button>}
          {list.length > 3 && <button type="button" className="k-pill" aria-expanded={all} onClick={() => (all ? close() : setAll(true))}>{all ? "Show fewer" : `See all ${list.length}`}<LuChevronDown className="k-turn" aria-hidden="true" /></button>}
        </span>
      </div>
      {inbox === null ? <p className="k-mute k-inset">Loading</p> : !list.length ? <p className="k-mute k-inset">When something you want comes in, it shows up here.</p> : shown.map((n) => (
        <button key={n.id} type="button" className="k-row" onClick={() => open(n)}>
          <span className="k-thumb"><Photo src={n.image_url} /></span>
          <span className="k-grow"><span className="k-row-name">{n.message}</span><span className="k-mute">{new Date(n.sent_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{n.inventory_id && !byId.has(n.inventory_id) ? ", sold" : ""}</span></span>
          {!n.read && <i className="k-dot"><span className="sr-only">New</span></i>}
        </button>
      ))}
      {all && <button type="button" className="k-link k-inset" onClick={close}>Show fewer</button>}
      <div className="k-title"><h2>Watching{alerts?.length ? ` (${alerts.length})` : ""}</h2></div>
      {alerts && !alerts.length && <p className="k-mute k-inset">Looking for something specific? Add it here and we'll tell you as soon as it's in stock.</p>}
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

function useAlertSave() {
  const { alerts, setAlerts } = useLook();
  const put = (list) => {
    setAlerts(list);
    setTrackedAlerts(list);
  };
  return {
    save: async (id, changes) => {
      const before = alerts;
      put(alerts.map((a) => (a.id === id ? { ...a, ...changes } : a)));
      try {
        const res = await api.put(`/alerts/${id}`, changes);
        put(before.map((a) => (a.id === id ? { ...a, ...changes, ...res.data.data, in_stock: a.in_stock } : a)));
        return "";
      } catch (err) {
        put(before);
        return err.response?.data?.message || "Couldn't save. Try again.";
      }
    },
    remove: async (id) => {
      const before = alerts;
      put(alerts.filter((a) => a.id !== id));
      try {
        await api.delete(`/alerts/${id}`);
        return "";
      } catch {
        put(before);
        return "Couldn't delete that. Try again.";
      }
    },
  };
}

function AlertRow({ alert: a, onEdit, women }) {
  const { save } = useAlertSave();
  const { go } = useLook();
  const toggle = async (active) => {
    const problem = await save(a.id, { active });
    if (problem) showToast({ tone: "error", message: problem });
  };
  return (
    <div className={`k-row ${a.active ? "" : "k-off"}`}>
      <span className="k-thumb k-white"><Photo src={a.image_url} /></span>
      <span className="k-grow">
        <button type="button" onClick={onEdit} aria-label={`Edit alert for ${a.product_name}`}><span className="k-row-name">{a.product_name}</span></button>
        <span className="k-mute">{[a.size ? `Size ${sizeLabel(a.size, women)}` : "Any size", priceWords(a), a.condition_preference === "brand_new" ? "new" : a.condition_preference === "pre_owned" ? "pre-owned" : ""].filter(Boolean).join(", ")}</span>
        {a.in_stock && <button type="button" className="k-pill k-nowin" onClick={() => go(`/store/dashboard?item=${a.in_stock.id}&alert=${a.id}`)}>In stock now, {money(Math.round(Number(a.in_stock.price)))}</button>}
      </span>
      <Switch on={a.active} label={`Notifications for ${a.product_name}`} onChange={toggle} />
    </div>
  );
}

export function EditAlertSheet({ id, onClose }) {
  const { alerts, women } = useLook();
  const { save, remove } = useAlertSave();
  const a = alerts?.find((x) => x.id === id);
  const [lo, setLo] = useState(() => Number(a?.min_price) || "");
  const [hi, setHi] = useState(() => Number(a?.max_price) || "");
  const [cond, setCond] = useState(a?.condition_preference || "either");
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
          <button type="button" className="k-go" onClick={() => done(() => save(id, { min_price: lo ? Number(lo) : null, max_price: hi ? Number(hi) : null, condition_preference: cond }))}>Save</button>
          <button type="button" className="k-quiet k-danger" onClick={() => done(() => remove(id))}>Delete alert</button>
        </>
      }
    >
      <div className="k-row"><span className="k-thumb k-white">{a.image_url && <img src={cardImage(a.image_url, 200)} alt="" />}</span><span className="k-grow"><span className="k-row-name">{a.product_name}</span><span className="k-mute">{a.size ? `Size ${sizeLabel(a.size, women)}` : "Any size"}</span></span></div>
      <h3>Price</h3>
      <div className="k-price"><label><span>$</span><input type="number" inputMode="numeric" min="0" value={lo} placeholder="0" aria-label="Lowest price" onChange={(e) => setLo(e.target.value)} /></label><span className="k-mute">to</span><label><span>$</span><input type="number" inputMode="numeric" min="0" value={hi} placeholder="Any" aria-label="Highest price" onChange={(e) => setHi(e.target.value)} /></label></div>
      <h3>Condition</h3>
      <Choice className="k-threes" label="Condition" options={[["either", "Either"], ["brand_new", "New"], ["pre_owned", "Pre-owned"]]} value={cond} onChange={setCond} />
      {error && <p className="k-oops" role="alert">{error}</p>}
    </Sheet>
  );
}

// ================================================================ You
const sizesOf = (sizes, category) => (SIZES_BY_CATEGORY[category] || []).filter((z) => sizes.includes(z));
export function You() {
  const { profile, saveProfile, mySizes, women, openSheet, alerts, go } = useLook();
  const store = useStoreInfo();
  const row = (label, value, onClick) => <button key={label} type="button" className="k-set" onClick={onClick}><span>{label}</span><span className="k-grow k-val">{value}</span><LuChevronRight aria-hidden="true" /></button>;
  const say = (category) => sizesOf(mySizes, category).map((z) => sizeLabel(z, women && category === "sneakers")).join(", ") || "Add yours";
  const picks = Array.isArray(profile?.size_alert_picks) ? profile.size_alert_picks : null;
  // On means everything that fits, so it needs their sizes first
  const allArrivals = async (on) => {
    const saved = await saveProfile(on ? { notify_size_alerts: true, size_alert_picks: null } : { notify_size_alerts: false });
    if (saved && on && !mySizes.length) openSheet({ type: "sizes" });
  };
  return (
    <div className="k-narrow">
      <div className="k-title"><h1>You</h1></div>
      {!profile ? <p className="k-mute k-inset" role="status">Loading</p> : (
        <>
          <div className="k-title k-tight"><h2>Your sizes</h2></div>
          {row("Shoe size", say("sneakers"), () => openSheet({ type: "sizes", category: "sneakers" }))}
          {row("Clothing size", say("clothing"), () => openSheet({ type: "sizes", category: "clothing" }))}
          <div className="k-title k-tight"><h2>Notifications</h2></div>
          <div className="k-set">
            <span className="k-grow">All new arrivals in your size<br /><span className="k-mute">{!profile.notify_size_alerts ? "Get told about every new pair that fits you" : picks ? `On, only for ${picks.join(", ")}` : "On, for everything that fits you"}</span></span>
            <Switch on={profile.notify_size_alerts && !picks} label="All new arrivals in your size" onChange={allArrivals} />
          </div>
          {row("Only certain shoes", picks && profile.notify_size_alerts ? `${picks.length} picked` : "Choose", async () => {
            // Picking shoes means wanting them: turns new arrivals on
            if (profile.notify_size_alerts || (await saveProfile({ notify_size_alerts: true }))) openSheet({ type: "notify", pick: true });
          })}
          {row("Send alerts by", [profile.notify_email && "Email", profile.notify_inapp && "push"].filter(Boolean).join(", ") || "Off", () => openSheet({ type: "notify" }))}
          {row("Watching", `${alerts?.length || 0} ${alerts?.length === 1 ? "alert" : "alerts"}`, () => go(ALERTS))}
          {store?.sms_available && row("Text messages", profile.phone_verified ? (profile.notify_sms ? profile.phone_number : "Off") : "Add your number", () => go("/store/profile?all=1"))}
          <div className="k-title k-tight"><h2>Account</h2></div>
          {row("Name and email", profile.email, () => openSheet({ type: "me" }))}
          <button type="button" className="k-set" onClick={() => openSheet({ type: "logout" })}><span className="k-grow">Log out</span></button>
          <div className="k-inset k-tw"><LogoutEverywhere /></div>
        </>
      )}
    </div>
  );
}

export function SizesSheet({ category, onClose }) {
  const { mySizes, saveProfile, women, setWomen } = useLook();
  const [picked, setPicked] = useState(mySizes);
  const [tab, setTab] = useState(category || "sneakers");
  const flip = (z) => setPicked(picked.includes(z) ? picked.filter((x) => x !== z) : [...picked, z]);
  return (
    <Sheet title="Your sizes" note="Pick every size you wear" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" onClick={async () => { if (await saveProfile({ sizes: picked })) onClose(); }}>Save</button>}>
      <Choice label="Shoes or clothing" options={[["sneakers", "Shoes"], ["clothing", "Clothing"]]} value={tab} onChange={setTab} />
      {tab === "sneakers" && <Choice className="k-small" label="Men's or women's" options={[["m", "Men's"], ["w", "Women's"]]} value={women ? "w" : "m"} onChange={(v) => setWomen(v === "w")} />}
      <div className="k-sizes k-sizes-big">{SIZES_BY_CATEGORY[tab].map((z) => <button key={z} type="button" aria-pressed={picked.includes(z)} onClick={() => flip(z)}>{sizeLabel(z, women && tab === "sneakers")}</button>)}</div>
    </Sheet>
  );
}

// pick: opens ready to pick shoes ("Only certain shoes")
export function NotifySheet({ onClose, pick = false }) {
  const { profile, saveProfile, mySizes, women, openSheet } = useLook();
  // What they're picking. An empty list is "Only what I pick" with nothing
  // picked yet: it stays on screen, but isn't saved, since nothing picked
  // would mean no alerts at all. undefined: whatever is saved.
  const [draft, setDraft] = useState(pick ? [] : undefined);
  const store = useStoreInfo();
  const [push, setPush] = useState(null);
  const [asked, setAsked] = useState(false);
  if (!asked) {
    setAsked(true);
    if (isPushSupported()) getPushSubscriptionStatus().then(setPush).catch(() => {});
  }
  if (!profile) return null;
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
  const wear = [...sizesOf(mySizes, "sneakers").map((z) => sizeLabel(z, women)), ...sizesOf(mySizes, "clothing")];
  return (
    <Sheet title="Alert settings" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" onClick={onClose}>Done</button>}>
      {set("New arrivals in your size", "Any new pair that fits, even shoes you aren't tracking", "notify_size_alerts")}
      {profile.notify_size_alerts && (mySizes.length ? (
        <div className="k-inset k-tw">
          <SizeAlertPicks picks={picks} sizes={wear} onChange={choosePicks} />
        </div>
      ) : <button type="button" className="k-go k-line1" onClick={() => openSheet({ type: "sizes" })}>Add your sizes first</button>)}
      <h3>Send alerts by</h3>
      {set("Email", "When something you want drops", "notify_email")}
      {set("Inbox on this site", "Shows under Alerts, and sends push if it's on", "notify_inapp")}
      {isPushSupported() && push !== "subscribed" && push !== true && (
        <div className="k-set"><span className="k-grow"><b>Push on this device</b><br /><span className="k-mute">Pops up even when the site is closed</span></span><button type="button" className="k-pill" onClick={() => subscribeToPush().then(() => { setPush(true); showToast({ message: "Push is on for this device" }); }).catch((e) => showToast({ tone: "error", message: e.message || "Couldn't turn on push" }))}>Turn on</button></div>
      )}
      {!store?.sms_available && <div className="k-set"><span className="k-grow"><b>Text messages</b><br /><span className="k-mute">Coming soon</span></span></div>}
    </Sheet>
  );
}

export function MeSheet({ onClose }) {
  const { profile, saveProfile } = useLook();
  const [name, setName] = useState(profile?.full_name || "");
  const [email, setEmail] = useState(profile?.email || "");
  const save = async (e) => {
    e.preventDefault();
    if (await saveProfile({ full_name: name, email })) onClose();
  };
  return (
    <Sheet title="Name and email" onClose={onClose}>
      <form className="k-form" onSubmit={save}>
        <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <button type="submit" className="k-go">Save changes</button>
      </form>
    </Sheet>
  );
}

// ================================================================ Menu, help, log out
export function MenuSheet({ onClose }) {
  const { signedIn, go, openSheet, theme, toggleTheme, navigate } = useLook();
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
      {signedIn && row(LuUser, "Profile and sizes", () => go("/store/profile"))}
      {row(LuCircleHelp, "How alerts work", () => openSheet({ type: "how" }))}
      {row(LuSmartphone, "Add to your home screen", () => openSheet({ type: "install" }))}
      {row(theme === "dark" ? LuSun : LuMoon, theme === "dark" ? "Light mode" : "Dark mode", toggleTheme)}
      {signedIn ? row(LuLogOut, "Log out", () => openSheet({ type: "logout" })) : row(LuUser, "Log in or sign up", () => go("/store/login"))}
      <p className="k-legal"><a href={`${SITE}/stores`}>More stores</a><a href={`${SITE}/privacy`}>Privacy</a><a href={`${SITE}/terms`}>Terms</a><a href={`${SITE}/cookies`}>Cookies</a></p>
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
    savePlace({ last: null });
    // A full reload, so every part of the page forgets the account
    window.location.assign("/");
  };
  return (
    <Sheet title="Log out?" onClose={onClose} foot={<><button type="button" className="k-go" disabled={busy} onClick={out}>Log out</button><button type="button" className="k-quiet" onClick={onClose}>Stay logged in</button></>}>
      <p className="k-mute k-inset">Your sizes and alerts will be here when you log back in.</p>
    </Sheet>
  );
}


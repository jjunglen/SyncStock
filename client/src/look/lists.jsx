import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuBell, LuCheck, LuChevronDown, LuChevronLeft, LuChevronRight, LuFlame, LuGrid2X2, LuMenu, LuSearch, LuSlidersHorizontal, LuSquare, LuX } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { CARD_KINDS, POPULAR, SORTS, facets, isLine, listFor, loosen, models, passes, quickPicks, readSearch } from "./engine.js";
import { AlertsHead } from "./account.jsx";
import { matchWanted, photosFirst, useLookup, useNotHere, withFound } from "./alerts.js";
import { Elsewhere, LineAlert, WantedGrid } from "./wanted.jsx";
import { NO_FILTERS, alertsPath, listPath, readFilters } from "./address.js";
import { COUNTING, readPlace, savePlace } from "./data.js";
import { cardSize, isAisle, kindName, kindsOf, sizeLabel, sizeOrder } from "./items.js";
import { Num } from "./Num.jsx";
import { Cards, Choice, Empty, MensWomens, NameLink, Sheet, Switch, YourSize } from "./parts.jsx";
import { condOf, money, showPhoto, useLook } from "./shared.js";
import { price as inCurrency, sign, steps } from "../lib/currency.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const SIZE_WORD = { shoe: "Shoe size", kid: "Kids' shoe size", cloth: "Clothing size" };
// How far down the page the size dial sticks: under the bar on a computer,
// under the clock in the phone app (look.css: 18px above that line)
const stickAt = (dialbar) => (dialbar ? parseFloat(getComputedStyle(dialbar).top) + 18 || 0 : 0);

// "48 items", with the number rolling as it changes
const Items = ({ n, one, many, after = "" }) => <><Num n={n} /> {n === 1 ? one : many}{after}</>;
const TINTS = ["#f6c9c2", "#bfe3d4", "#c6d4ff", "#f7e0a3", "#dccdf5", "#d9dce2"];

// ================================================================ Home
// What landed, in their size. The size dial stays on top as they scroll.
export function Home() {
  const { items, now, kind: savedKind, setKind, dial, setDial, mySizes, isMine, women, wear, openSheet, go, cartCount, profile, saveProfile, storeName } = useLook();
  const real = useMemo(() => kindsOf(items), [items]);
  const kind = savedKind === "all" || real.some(([k]) => k === savedKind) ? savedKind : wear ? real[0][0] : "all";
  const kinds = real.filter(([k]) => k !== "kid" || mySizes.some((z) => /[CYK]$/.test(z)) || kind === "kid");
  const here = kind === "all" ? items : items.filter((i) => i.kind === kind);

  // The dial: every size in stock, plus theirs. More than one saved size
  // gets its own stop, "Your sizes".
  const own = mySizes.filter((z) => here.some((i) => i.size === z) || (kind === "shoe" ? /M\//.test(z) : kind === "cloth" ? /^[A-Z/]+$/.test(z) && !/M\//.test(z) : false));
  const sizes = useMemo(() => {
    if (kind === "all" || isAisle(kind)) return [];
    const all = new Set(here.map((i) => i.size).filter((z) => z && (kind !== "shoe" || /^\d{1,2}(\.5)?M\b/.test(z))));
    own.forEach((z) => all.add(z));
    // "9M/10.5W" and "9M" are one stop: the dial goes by the number
    const byLabel = new Map();
    for (const z of [...all].sort((a, b) => sizeOrder(a) - sizeOrder(b))) if (!byLabel.has(sizeLabel(z))) byLabel.set(sizeLabel(z), z);
    return [...byLabel.values()];
    // own comes from the same three
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, kind, mySizes]);
  const saved = dial[kind];
  const pick = !sizes.length ? "all" : saved !== undefined && (saved === "all" || (saved === "mine" && own.length > 1) || sizes.includes(saved)) ? saved : own.length > 1 ? "mine" : own[0] || "all";
  const fits = (i) => (pick === "all" ? true : pick === "mine" ? isMine(i) : sizeLabel(i.size) === sizeLabel(pick));
  const inSize = !sizes.length ? (kind === "all" ? "" : kindName(kind)) : pick === "all" ? "every size" : pick === "mine" ? "your sizes" : `size ${sizeLabel(pick, women)}`;

  const mine = here.filter((i) => now - i.at < WEEK && fits(i));
  const sections = [
    { title: "Just landed", items: mine.filter((i) => now - i.at < HOUR) },
    { title: "Today", key: "today", items: mine.filter((i) => now - i.at >= HOUR && now - i.at < DAY), all: items.filter((i) => now - i.at < DAY).length },
    { title: "Earlier this week", key: "week", items: mine.filter((i) => now - i.at >= DAY), all: items.filter((i) => now - i.at >= DAY && now - i.at < WEEK).length },
  ];
  const lead = sections.find((s) => s.items.length);
  // Nothing new: what's still here in it, newest first
  const older = lead ? [] : here.filter(fits);
  const oneSize = sizes.length > 0 && pick !== "all" && pick !== "mine";
  // On already: new arrivals for everything in this size
  const told = oneSize && profile?.notify_size_alerts && !profile.size_alert_picks?.length && own.some((z) => sizeLabel(z) === sizeLabel(pick));
  const listHere = () => go(listPath({ ...NO_FILTERS, kind: kind === "all" ? null : kind, sizes: oneSize ? [...new Set(here.filter(fits).map((i) => i.size))] : pick === "mine" ? own : [] }));
  const stops = [["all", "All"], ...(own.length > 1 ? [["mine", "Your sizes"]] : []), ...sizes.map((z) => [z, sizeLabel(z, women)])];

  const sizeWord = kind === "shoe" ? "Shop shoe size" : SIZE_WORD[kind];
  // Every size on one screen, for jumping from one end to the other
  const everySize = () => openSheet({ type: "everysize", title: sizeWord, stops, value: pick });

  return (
    <>
      <h1 className="sr-only">New at {storeName}</h1>
      <AlertsHead />
      {kinds.length > 1 && <KindPick kinds={wear && !kinds.some(([k]) => isAisle(k)) ? kinds : [["all", "All"], ...kinds]} value={kind} onChange={setKind} items={items} />}
      {sizes.length > 0 && <div className="k-dial-head">
        <button type="button" className="k-dial-label" aria-haspopup="dialog" aria-label={`${sizeWord}, see every size`} onClick={everySize}>{sizeWord}<LuChevronDown aria-hidden="true" /></button>
        {/* On a computer. Phones and tablets have it in the pop-up */}
        {kind === "shoe" && <MensWomens />}
      </div>}
      {sizes.length > 0 && <Dial key={kind} stops={stops} value={pick} onChange={(z) => setDial(kind, z)} onAgain={everySize}>
        {kinds.length > 1 && kinds.length < 5 ? (
          <div className="k-bub">
            {kinds.map(([k, t]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{t}</button>
            ))}
          </div>
        ) : <span />}
        <button type="button" className="k-bub k-bub-menu" aria-haspopup="dialog" aria-label={`Menu, ${cartCount} in your cart`} onClick={() => openSheet({ type: "menu" })}>
          <LuMenu />
          {cartCount > 0 && <em>{cartCount}</em>}
        </button>
      </Dial>}
      {!lead && (
        <section className="k-nonew" aria-label="Nothing new">
          <span className="k-bell">{told ? <LuCheck aria-hidden="true" /> : <LuBell aria-hidden="true" />}</span>
          <div>
            <h2>{told ? `You'll hear first about ${inSize}` : inSize ? `Nothing new in ${inSize} this week` : "Nothing new this week"}</h2>
            <p>{told ? "We'll tell you the moment something lands." : oneSize ? "Get told the moment a new one lands." : "Tell us what you want and we'll tell you when it lands."}</p>
          </div>
          {told ? (
            <button type="button" className="k-go k-line1" onClick={() => openSheet({ type: "notify" })}>Notification settings</button>
          ) : oneSize ? (
            <SizeAlert key={pick} size={pick} word={inSize} profile={profile} saveProfile={saveProfile} mySizes={mySizes} />
          ) : (
            <button type="button" className="k-go" data-tap="bell" onClick={() => go(alertsPath("find"))}><LuBell aria-hidden="true" />{wear ? "Find a pair" : "Find something"}</button>
          )}
        </section>
      )}
      {older.length > 0 && (
        <section aria-label="Still in stock">
          <div className="k-when"><h2 className="k-num">Still in stock</h2><button type="button" className="k-link" onClick={listHere}>See all <Num n={older.length} /></button></div>
          <Cards items={older.slice(0, 8)} listKey={`${kind}${pick}still`} />
        </section>
      )}
      {sections.map((s) => {
        if (!s.items.length && !s.all) return null;
        return (
          <section key={s.title} aria-label={s.title}>
            <div className="k-when">
              <h2 className="k-num">{s.title}</h2>
              {s.key && s.all ? (
                <button type="button" className="k-link" onClick={() => openSheet({ type: "drops", when: s.key })}>Browse all <Num n={s.all} /></button>
              ) : <span className="k-mute"><Num n={s.items.length} /> {inSize ? `in ${inSize}` : "new"}</span>}
            </div>
            {s.items.length ? (
              <Cards items={s.items} listKey={`${kind}${pick}${s.title}`} wideFirst={s === lead} />
            ) : lead && <p className="k-mute k-none">Nothing{inSize ? ` in ${inSize}` : ""}.</p>}
          </section>
        );
      })}
    </>
  );
}

// "Alert me for size 16": saves the size and turns on new arrivals in it
function SizeAlert({ size, word, profile, saveProfile, mySizes }) {
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    await saveProfile({ sizes: [...new Set([...mySizes, size])], notify_size_alerts: true, size_alert_picks: null });
    setBusy(false);
  };
  return <button type="button" className="k-go" data-tap="bell" disabled={busy || !profile} onClick={turnOn}><LuBell aria-hidden="true" />{busy ? "Saving" : `Alert me for ${word}`}</button>;
}

// Shoes, kids, clothing on one bar. More than four (a store with aisles):
// a row of photos that slides.
function KindPick({ kinds, value, onChange, items }) {
  const row = useRef(null);
  useEffect(() => {
    const on = row.current?.querySelector("[aria-pressed=true]");
    if (on) row.current.scrollTo({ left: on.offsetLeft - (row.current.clientWidth - on.offsetWidth) / 2 });
  }, [value]);
  if (kinds.length < 5) return <Choice className="k-kinds" label="Category" options={kinds} value={value} onChange={onChange} />;
  return (
    <div ref={row} className="k-models k-aisles" role="group" aria-label="Category" data-scroll-fade>
      {kinds.map(([k, label]) => {
        const here = !k || k === "all" ? items : items.filter((i) => i.kind === k);
        return (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>
            <span className="k-tile">{here[0]?.photos[0] && <img src={cardImage(here[0].photos[0], 200)} alt="" loading="lazy" />}</span><b>{label}</b><span className="k-mute"><Num n={here.length} /></span>
          </button>
        );
      })}
    </div>
  );
}

// A row of sizes that picks the one it stops on. Pinned to the top, and
// smaller, once the page scrolls; its box keeps its height so nothing jumps.
// A computer has room for every size at once, so there it's a plain row.
function Dial({ stops, value, onChange, onAgain, children }) {
  const row = useRef(null);
  const bar = useRef(null);
  const spot = useRef(null);
  const timer = useRef(0);
  const moving = useRef(false);
  const [stuck, setStuck] = useState(false);

  const center = (smooth) => {
    const r = row.current;
    const b = r?.querySelector("[aria-pressed=true]");
    if (!b) return;
    moving.current = true;
    r.scrollTo({ left: b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2, behavior: smooth ? "smooth" : "auto" });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (moving.current = false), smooth ? 450 : 80);
  };
  const first = useRef(true);
  useEffect(() => {
    center(!first.current);
    first.current = false;
  }, [value, stops.length]);
  useEffect(() => {
    const again = () => center(false);
    document.fonts?.ready.then(again);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);

  useEffect(() => {
    const check = () => {
      const top = stickAt(bar.current);
      setStuck(spot.current ? spot.current.getBoundingClientRect().top < top - 18 : false);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  // Stopped: whichever size is in the middle
  const settle = () => {
    const r = row.current;
    if (!r || moving.current) return;
    const mid = r.getBoundingClientRect().left + r.clientWidth / 2;
    const far = (b) => {
      const x = b.getBoundingClientRect();
      return Math.abs(x.left + x.width / 2 - mid);
    };
    const b = [...r.children].reduce((a, c) => (far(c) < far(a) ? c : a));
    if (b.dataset.z !== value) choose(b.dataset.z);
  };
  const onScroll = () => {
    if (moving.current || drag.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(settle, 130);
  };
  // A mouse can't swipe: drag the row, or step with the arrows beside it
  const drag = useRef(null);
  const down = (e) => {
    const slides = row.current.scrollWidth > row.current.clientWidth + 1;
    if (slides && e.pointerType === "mouse" && e.button === 0) drag.current = { x: e.clientX, left: row.current.scrollLeft, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 5) {
      d.moved = true;
      row.current.setPointerCapture(e.pointerId);
      row.current.style.scrollSnapType = "none";
    }
    if (d.moved) row.current.scrollLeft = d.left - dx;
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    dragged.current = true;
    setTimeout(() => (dragged.current = false), 0);
    moving.current = false;
    settle();
    center(true);
    setTimeout(() => row.current && (row.current.style.scrollSnapType = ""), 460);
  };
  const dragged = useRef(false);
  const at = stops.findIndex(([z]) => z === value);
  const step = (by) => stops[at + by] && choose(stops[at + by][0]);
  // A new size starts at its newest pair, with the dial still on top
  const choose = (z) => {
    onChange(z);
    if (stuck && spot.current) {
      const top = stickAt(bar.current);
      window.scrollTo({ top: window.scrollY + spot.current.getBoundingClientRect().top - top + 20, behavior: "auto" });
    }
  };

  // Swiping sideways on a Magic Mouse or trackpad. The sliding row scrolls by
  // itself; where every size fits, the swipe walks through them. Up and down
  // still scrolls the page.
  const swipe = useRef(null);
  useEffect(() => {
    swipe.current = { at, go: (i) => choose(stops[i][0]), last: stops.length - 1 };
  });
  useEffect(() => {
    const el = bar.current;
    let sum = 0;
    let idle = 0;
    const onWheel = (e) => {
      const r = row.current;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || r.scrollWidth > r.clientWidth + 1) return;
      e.preventDefault(); // or the browser takes the swipe as Back
      clearTimeout(idle);
      idle = setTimeout(() => (sum = 0), 180);
      sum += e.deltaMode === 1 ? e.deltaX * 30 : e.deltaX;
      const by = Math.trunc(sum / 45);
      if (!by) return;
      sum -= by * 45;
      const s = swipe.current;
      const to = Math.max(0, Math.min(s.last, s.at + by));
      if (to === s.at) return;
      s.at = to;
      s.go(to);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(idle);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <>
      <div ref={spot} />
      <div ref={bar} className={`k-dialbar ${stuck ? "k-stuck" : ""}`}>
        <div ref={row} className="k-dial" role="group" aria-label="Size" onScroll={onScroll} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={(e) => dragged.current && e.stopPropagation()}>
          {stops.map(([z, label]) => (
            <button key={z} type="button" data-z={z} aria-pressed={z === value} className={String(label).length > 3 ? "k-long" : ""} onClick={() => (z === value ? onAgain() : choose(z))}>{label}</button>
          ))}
        </div>
        <button type="button" className="k-step k-step-back" data-tap="left" aria-label="Smaller size" disabled={at <= 0} onClick={() => step(-1)}><LuChevronLeft /></button>
        <button type="button" className="k-step k-step-on" data-tap="right" aria-label="Bigger size" disabled={at >= stops.length - 1} onClick={() => step(1)}><LuChevronRight /></button>
        <div className="k-bubs">{children}</div>
      </div>
    </>
  );
}

export function EverySizeSheet({ title, stops, value, onClose }) {
  const { kind, setDial, mySizes, women } = useLook();
  const pick = (z) => {
    setDial(kind, z);
    onClose();
    window.scrollTo(0, 0);
  };
  return (
    <Sheet title={title} note="Tap one to see what's new in it" onClose={onClose}>
      {kind === "shoe" && <MensWomens />}
      <div className="k-sizes k-sizes-big">
        {stops.map(([z, label]) => <button key={z} type="button" aria-pressed={z === value} onClick={() => pick(z)}>{mySizes.includes(z) && <YourSize />}{z === "all" || z === "mine" ? label : sizeLabel(z, women)}</button>)}
      </div>
    </Sheet>
  );
}

// Everything that dropped today, or earlier this week, in every size, with
// the same filters as a list in Shop
export function DropsSheet({ when, onClose }) {
  const { items, now, kind, isMine, two, wear } = useLook();
  const all = useMemo(() => items.filter((i) => (when === "today" ? now - i.at < DAY : now - i.at >= DAY && now - i.at < WEEK)), [items, now, when]);
  const tabs = kindsOf(all);
  const [f, setFilters] = useState({ ...NO_FILTERS, kind: tabs.some(([k]) => k === kind) ? kind : tabs[0]?.[0] });
  const [filtering, setFiltering] = useState(false);
  const top = useRef(null);
  const ctx = useCtx(null);
  const list = useMemo(() => listFor(all, f, ctx), [all, f, ctx]);
  const yes = list.filter(isMine);
  const no = list.filter((i) => !isMine(i));
  // A new choice starts at the top of what it shows
  const setF = (next) => {
    setFilters(next);
    top.current?.parentElement.scrollTo(0, 0);
  };
  const doneFiltering = () => {
    setFiltering(false);
    top.current?.parentElement.querySelector(".k-filterbtn")?.focus({ preventScroll: true });
  };
  const key = JSON.stringify(f);
  return (
    <>
      {/* Escape closes the filters first, then this */}
      <Sheet title={when === "today" ? "Dropped today" : "Earlier this week"} note={`${all.length} ${all.length === 1 ? "drop" : "drops"}${wear ? " in every size" : ""}`} onClose={filtering ? doneFiltering : onClose} kind="tall" wide>
        <span ref={top} hidden />
        {tabs.length > 1 && <KindPick items={all} kinds={tabs} value={f.kind} onChange={(k) => setF({ ...NO_FILTERS, kind: k, sort: f.sort })} />}
        <Listing pool={all} f={f} setF={setF} ctx={ctx} count={<Items n={list.length} one="drop" many="drops" />} onFilter={() => setFiltering(true)}>
          {(clear) => (
            <>
              {!list.length && (
                <Empty>
                  <p>Nothing matches those filters.</p>
                  <button type="button" className="k-go" onClick={clear}>Clear filters</button>
                </Empty>
              )}
              {yes.length > 0 && (
                <>
                  <h3 className="k-by">Your size</h3>
                  <Cards items={yes} listKey={`mine${key}`} big={!two} />
                </>
              )}
              {yes.length > 0 && no.length > 0 && <h3 className="k-by">Other sizes</h3>}
              {no.length > 0 && <Cards items={no} listKey={`rest${key}`} big={!two} />}
            </>
          )}
        </Listing>
      </Sheet>
      {filtering && <FilterBox pool={all} f={f} setF={setF} ctx={ctx} onClose={doneFiltering} />}
    </>
  );
}

// ================================================================ Shop
const brandTiles = (items) => {
  const by = new Map();
  for (const i of items) if (i.brand) by.set(i.brand, [...(by.get(i.brand) || []), i]);
  return [...by]
    .map(([brand, l]) => {
      const wear = l.filter((i) => i.kind === "cloth").length > l.length / 2;
      // The face of the brand: its newest shoe, or its dearest piece
      const face = wear ? l.reduce((a, i) => (i.price > a.price ? i : a)) : l.find((i) => i.kind === "shoe") || l[0];
      return { brand, n: l.length, wear, face };
    })
    .sort((a, b) => b.n - a.n || a.brand.localeCompare(b.brand));
};

function BrandTiles({ tiles, max }) {
  const { go } = useLook();
  return [["Sneakers", tiles.filter((t) => !t.wear)], ["Clothing", tiles.filter((t) => t.wear)]].map(([title, l], g) =>
    l.length > 0 && (
      <div key={title}>
        <h3 className="k-sub">{title}</h3>
        <div className="k-brands">
          {l.slice(0, max).map((t, i) => (
            <button key={t.brand} type="button" className={t.wear ? "k-whole" : ""} style={{ "--t": TINTS[(i + g * 2) % TINTS.length] }} onClick={() => go(listPath({ ...NO_FILTERS, brand: t.brand }))}>
              <b>{t.brand}</b>
              <span>{t.n} in stock</span>
              <img src={cardImage(t.face.photos[0], 360)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </div>
    ),
  );
}

// The top of Shop: the newest shoe, and the way into everything in stock
function ShopAll() {
  const { items, go, openShoe, mySizes, isMine, wear } = useLook();
  const newest = items.find((i) => i.kind === "shoe") || items[0];
  const mine = mySizes.length ? items.filter((i) => isMine(i)).length : 0;
  if (!newest) return null;
  const open = (e) => openShoe(newest, e.currentTarget.closest("section"));
  // Only what this store really sells
  const shoes = items.some((i) => i.kind === "shoe" || i.kind === "kid");
  const clothes = items.some((i) => i.kind === "cloth");
  const what = !wear ? "Everything we have" : shoes && clothes ? "All our shoes and clothing" : shoes ? "All our shoes" : "All our clothing";
  return (
    <section className={`k-tile k-all ${newest.kind === "shoe" || newest.kind === "kid" ? "" : "k-all-fill"}`} aria-label="Everything in stock">
      <div className="k-all-words">
        <button type="button" className="k-all-new" onClick={open}><b>Just dropped:</b> {newest.name}</button>
        <h2>Everything in stock</h2>
        <p>{what}, in one place. {wear ? "Search, or filter by size, brand, condition or price." : "Search, or filter by category or price."}</p>
        <div className="k-all-go">
          <button type="button" className="k-go" onClick={() => go(listPath(NO_FILTERS))}>Shop all items</button>
          {mine > 0 && <button type="button" className="k-go k-line1" onClick={() => go(listPath({ ...NO_FILTERS, sizes: mySizes }))}>{mine} in your size{mySizes.length > 1 ? "s" : ""}</button>}
        </div>
      </div>
      <div className="k-photo k-all-photo" onClick={open}>
        <img key={newest.id} src={cardImage(newest.photos[0], 900)} alt={newest.name} ref={(img) => img?.complete && img.naturalWidth > 0 && showPhoto(img)} onLoad={(e) => showPhoto(e.currentTarget)} />
      </div>
    </section>
  );
}

export function Shop() {
  const { items, go, openSheet, wear, storeName } = useLook();
  const aisles = kindsOf(items).filter(([k]) => isAisle(k));
  const hots = useMemo(() => items.filter((i) => i.off).sort(SORTS.savings.by), [items]);
  // An aisle's things rarely go by brand
  const tiles = useMemo(() => brandTiles(items.filter((i) => !isAisle(i.kind))), [items]);
  const has = (k) => items.some((i) => i.kind === k);
  return (
    <>
      <h1 className="sr-only">Shop {storeName}</h1>
      <ShopAll />
      {hots.length > 0 && (
        <section className="k-deals" aria-label="Hot deals">
          <div className="k-title">
            <h2><LuFlame aria-hidden="true" />Hot deals</h2>
            <button type="button" className="k-link" onClick={() => go(listPath({ ...NO_FILTERS, hot: true, sort: "savings" }))}>See all {hots.length}</button>
          </div>
          <div className="k-strip" data-scroll-fade>
            {hots.slice(0, 10).map((i) => <DealCard key={i.id} item={i} />)}
          </div>
        </section>
      )}
      {aisles.length > 0 && (
        <>
          <div className="k-title"><h2>Shop by category</h2></div>
          <div className="k-brands k-rooms">
            {aisles.map(([k, label], n) => {
              const here = items.filter((i) => i.kind === k);
              return (
                <button key={k} type="button" style={{ "--t": TINTS[n % TINTS.length] }} onClick={() => go(listPath({ ...NO_FILTERS, kind: k }))}>
                  <b>{label}</b><span>{here.length} in stock</span><img src={cardImage(here[0].photos[0], 360)} alt="" loading="lazy" />
                </button>
              );
            })}
          </div>
        </>
      )}
      <button type="button" className="k-oneline k-findline" onClick={() => go(alertsPath("find"))}><LuBell aria-hidden="true" /><span className="k-grow">{wear ? "Can't find your pair? Get an alert when it's in" : "Can't find it? Get an alert when it's in"}</span><LuChevronRight aria-hidden="true" /></button>
      {tiles.length > 0 && <div className="k-title">
        <h2>Shop by brand</h2>
        {tiles.length > 8 && <button type="button" className="k-link" onClick={() => openSheet({ type: "brands" })}>See all {tiles.length}</button>}
      </div>}
      <BrandTiles tiles={tiles} max={4} />
      <div className="k-ends">
        {has("shoe") && <button type="button" className="k-go" onClick={() => go(listPath({ ...NO_FILTERS, kind: "shoe" }))}>See every shoe</button>}
        {has("cloth") && <button type="button" className="k-go k-line1" onClick={() => go(listPath({ ...NO_FILTERS, kind: "cloth" }))}>See all clothing</button>}
        {!wear && <button type="button" className="k-go" onClick={() => go(listPath(NO_FILTERS))}>See everything</button>}
      </div>
    </>
  );
}

function DealCard({ item }) {
  const { openShoe, women } = useLook();
  const open = (e) => openShoe(item, e.currentTarget.closest("article"));
  return (
    <article className="k-dealcard">
      <div className="k-tile" onClick={open}>
        <div className="k-tag"><span>{condOf(item)}</span>{item.size && <span>{cardSize(item.size, women)}</span>}</div>
        <span className="k-photo"><img src={cardImage(item.photos[0], 500)} alt="" loading="lazy" /></span>
      </div>
      <NameLink item={item} onOpen={open} />
      <div className="k-cost">
        <span><span className="k-num">{money(item.price)}</span> <s aria-label={`${item.marketFrom === "sales" ? "Usually sells for" : "StockX price"} ${money(item.market)}`}>{money(item.market)}</s></span>
        <b>Save {money(item.off)}</b>
      </div>
    </article>
  );
}

export function BrandsSheet({ onClose }) {
  const { items } = useLook();
  return (
    <Sheet title="Brands" onClose={onClose} kind="tall" wide>
      <BrandTiles tiles={brandTiles(items.filter((i) => !isAisle(i.kind)))} max={999} />
    </Sheet>
  );
}

// ================================================================ Lists and search
const chipsFor = (f, women) => [
  ...(f.hot ? [["Hot deals", { hot: false }]] : []),
  ...(f.sizes.length > 3 ? [[`${f.sizes.length} sizes`, { sizes: [] }]] : f.sizes.map((z) => [`Size ${sizeLabel(z, women)}`, { sizes: f.sizes.filter((x) => x !== z) }])),
  ...f.brands.map((b) => [b, { brands: f.brands.filter((x) => x !== b) }]),
  ...(f.line && !f.brand ? [[f.line, { line: null }]] : []),
  ...f.conds.map((c) => [c === "pre_owned" ? "Pre-owned" : "New", { conds: f.conds.filter((x) => x !== c) }]),
  ...(f.card ? [[CARD_KINDS.find(([k]) => k === f.card)[1], { card: null }]] : []),
  ...(f.lo != null || f.hi != null ? [[f.lo != null && f.hi != null ? `${inCurrency(f.lo)} to ${inCurrency(f.hi)}` : f.lo != null ? `${inCurrency(f.lo)} and up` : `Up to ${inCurrency(f.hi)}`, { lo: null, hi: null }]] : []),
];

// The filters down the side are only made where there's room for them
const WIDE = "(min-width: 1080px)";
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

// The shared middle of a list and a search: Filter, the count, the view,
// one-tap picks, and filters down the side on a computer
// pool: what it lists from, when that isn't everything in stock
function Listing({ pool, f, setF, ctx, q, count, notes, onUnsay, onFilter, children }) {
  const { items: stock, women, two, setTwo, openSheet } = useLook();
  const items = pool || stock;
  const F = useMemo(() => facets(items, f, ctx), [items, f, ctx]);
  const wide = useWide();
  const picks = useMemo(() => quickPicks(items, f, ctx), [items, f, ctx]);
  const chips = chipsFor(f, women);
  const said = ctx.ask?.said || [];
  const clear = () => setF({ ...NO_FILTERS, kind: f.kind, brand: f.brand, sort: f.sort });
  return (
    <div className="k-split">
      {wide && <aside className="k-aside" aria-label="Filters">
        <div className="k-aside-head"><h2>Filters</h2>{chips.length > 0 && <button type="button" className="k-link" onClick={clear}>Clear all</button>}</div>
        <FilterBody f={f} setF={setF} F={F} />
      </aside>}
      <div className="k-results">
        <div className="k-bar">
          <button type="button" className={`k-pill k-filterbtn ${chips.length ? "k-on" : ""}`} aria-haspopup="dialog" onClick={onFilter || (() => openSheet({ type: "filter", q }))}>
            <LuSlidersHorizontal aria-hidden="true" />Filter{chips.length ? ` (${chips.length})` : ""}
          </button>
          <span className="k-mute" role="status">{count}</span>
          <button type="button" className="k-ring" aria-label={two ? "Bigger photos" : "More per row"} onClick={() => setTwo(!two)}>{two ? <LuSquare /> : <LuGrid2X2 />}</button>
        </div>
        {(said.length > 0 || chips.length > 0 || picks.length > 0) && (
          <div className="k-picks" data-scroll-fade>
            {said.map((s, i) => <button key={`s${i}`} type="button" className="k-pill k-on" aria-label={`Remove ${s.label}`} onClick={() => onUnsay(s)}>{s.label}<LuX aria-hidden="true" /></button>)}
            {chips.map(([label, change]) => <button key={label} type="button" className="k-pill k-on" aria-label={`Remove ${label}`} onClick={() => setF({ ...f, ...change })}>{label}<LuX aria-hidden="true" /></button>)}
            {picks.map((p) => <button key={p.id} type="button" className="k-pill" aria-label={`Only ${p.label}, ${p.n}`} onClick={() => setF({ ...f, ...p.change })}>{p.label}<span className="k-mute"><Num n={p.n} /></span></button>)}
          </div>
        )}
        {notes}
        {children(clear, chips.length)}
      </div>
    </div>
  );
}

const useCtx = (ask) => {
  const { isMine, mySizes } = useLook();
  return useMemo(() => ({ ask, isMine, mySizes }), [ask, isMine, mySizes]);
};

// A search box whose words live in the address: `asked` is what's there now,
// put() changes it once they pause typing
function useTyped(asked, put) {
  const [text, setText] = useState(asked);
  const [seen, setSeen] = useState(asked);
  // Back, a recent search or a taken-back part changes the box too
  if (asked !== seen) {
    setSeen(asked);
    if (asked !== text.trim()) setText(asked);
  }
  const q = text.trim();
  useEffect(() => {
    if (q === asked) return undefined;
    const t = setTimeout(() => put(q), 250);
    return () => clearTimeout(t);
  }, [q, asked, put]);
  // The merchant's search report counts searches on the server
  useEffect(() => {
    if (!COUNTING || q.length < 2) return undefined;
    const t = setTimeout(() => api.get(`/inventory/search?q=${encodeURIComponent(q.slice(0, 80))}&limit=1`).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [q]);
  return { text, setText, q };
}
const remember = (words) => {
  if (words.length < 2) return;
  savePlace({ recent: [words, ...(readPlace().recent || []).filter((x) => x.toLowerCase() !== words.toLowerCase())].slice(0, 6) });
};
// What they typed, without the part they took back
const without = (text, s) => text.replace(new RegExp(s.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’`]"), "i"), " ").replace(/\s+/g, " ").trim();
const noteFor = (ask, n) =>
  ask?.missed.length && n
    ? `Nothing with ${ask.missed.join(" and ").replace(/Up to/g, "a price up to").replace(/\bSize/g, "size")} right now. Here's the closest.`
    : ask?.fixed ? `Showing results for "${ask.words.join(" ")}"` : "";

// A list's own search: only looks through that list (its brand or category)
function useFind(f) {
  const { items, vocabulary, women, isMine } = useLook();
  const pool = useMemo(() => (f.find ? items.filter((i) => (f.brand ? i.brand === f.brand : !f.kind || i.kind === f.kind)) : items), [items, f.find, f.brand, f.kind]);
  const ask = useMemo(() => (f.find && vocabulary ? loosen(readSearch(f.find, { items, vocabulary, women }), pool, isMine) : null), [f.find, items, vocabulary, women, pool, isMine]);
  return { pool, ask, ctx: useCtx(ask) };
}

export function List({ view }) {
  const { items, go, women, two, startCount, onCount } = useLook();
  const f = useMemo(() => readFilters(view.search), [view.search]);
  const { pool, ask, ctx } = useFind(f);
  const list = useMemo(() => listFor(pool, f, ctx), [pool, f, ctx]);
  const put = useCallback((find) => go(listPath({ ...f, find }), { replace: true, list: true }), [f, go]);
  const { text, setText, q } = useTyped(f.find, put);
  const box = useRef(null);
  // Filters and categories change around the words; the box keeps them
  const setF = (next) => go(listPath({ ...next, find: q }), { replace: true, list: true });
  const lines = useMemo(() => {
    if (!f.brand) return [];
    const open = pool.filter((i) => passes(i, f, ctx, "line"));
    return models(items.filter((i) => i.brand === f.brand))
      .sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))
      .map(([line]) => ({ line, face: items.find((i) => i.brand === f.brand && isLine(i.name, line)), n: open.filter((i) => isLine(i.name, line)).length }));
  }, [items, pool, f, ctx]);
  const title = f.brand || (f.hot ? "Hot deals" : f.kind && f.kind !== "shoe" ? kindName(f.kind) : "In stock");
  const where = title === "In stock" ? "everything in stock" : f.brand || title.toLowerCase();
  const note = noteFor(ask, list.length);
  const sizes = f.sizes.length === 1 ? ` in size ${sizeLabel(f.sizes[0], women)}` : "";
  return (
    <>
      <div className="k-listhead">
        <button type="button" className="k-back" data-tap="left" aria-label="Back to Shop" onClick={() => go("/browse")}><LuChevronLeft /></button>
        <h1>{title}</h1>
      </div>
      <div className="k-findbar">
        <form className="k-find" role="search" onSubmit={(e) => { e.preventDefault(); remember(q); box.current.blur(); }}>
          <LuSearch aria-hidden="true" />
          <input ref={box} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Search ${where}`} aria-label={`Search ${where}`} autoComplete="off" autoCorrect="off" enterKeyHint="search" />
        </form>
      </div>
      {!f.brand && !f.hot && kindsOf(items).length > 1 && (
        <KindPick items={items} kinds={[["", "All"], ...kindsOf(items)]} value={f.kind || ""} onChange={(kind) => setF({ ...NO_FILTERS, kind: kind || null, sort: f.sort })} />
      )}
      {lines.length > 1 && (
        <div className="k-models" data-scroll-fade>
          <button type="button" aria-pressed={!f.line} onClick={() => setF({ ...f, line: null })}>
            <span className="k-tile"><img src={cardImage(items.find((i) => i.brand === f.brand).photos[0], 200)} alt="" /></span><b>All</b>
          </button>
          {lines.map((l) => (
            <button key={l.line} type="button" aria-pressed={f.line === l.line} onClick={() => setF({ ...f, line: f.line === l.line ? null : l.line })}>
              <span className="k-tile"><img src={cardImage(l.face.photos[0], 200)} alt="" loading="lazy" /></span><b>{l.line}</b><span className="k-mute"><Num n={l.n} /></span>
            </button>
          ))}
        </div>
      )}
      <Listing pool={pool} f={f} setF={setF} ctx={ctx} onUnsay={(s) => setText(without(text, s))} count={<Items n={list.length} one="item" many="items" after={sizes} />} notes={note && <p className="k-note">{note}</p>}>
        {(clear, filtered) => list.length ? (
          <Cards items={list} listKey={view.search} big={!two} start={startCount} onCount={onCount} />
        ) : (
          <Empty>
            <p>{f.find ? `No "${f.find}" in ${where}${filtered ? " with those filters" : ""} right now.` : "Nothing matches those filters right now."}</p>
            {filtered || !f.find ? <button type="button" className="k-go" onClick={clear}>Clear filters</button> : <button type="button" className="k-go" onClick={() => setText("")}>Clear search</button>}
            <button type="button" className="k-quiet" onClick={() => go(alertsPath("find", f.find))}>Set an alert instead</button>
          </Empty>
        )}
      </Listing>
    </>
  );
}

// Type it how you'd say it
export function Search({ view }) {
  const { items, vocabulary, women, wear, isMine, go, two, startCount, onCount, storeName } = useLook();
  const asked = new URLSearchParams(view.search).get("q") || "";
  const box = useRef(null);
  const f = useMemo(() => readFilters(view.search), [view.search]);
  const put = useCallback((words) => go(listPath(words ? f : NO_FILTERS, words), { replace: true, list: true }), [f, go]);
  const { text, setText, q } = useTyped(asked, put);

  const ask = useMemo(() => (q && vocabulary ? loosen(readSearch(q, { items, vocabulary, women }), items, isMine) : null), [q, items, vocabulary, women, isMine]);
  const ctx = useCtx(ask);
  const list = useMemo(() => (ask ? listFor(items, f, ctx) : []), [ask, items, f, ctx]);
  const setF = (next) => go(listPath(next, q), { replace: true, list: true });
  const unsay = (s) => setText(without(text, s));
  const oneSize = ask && !ask.dropped.includes("size") && (ask.size !== null || ask.mine);
  const yes = oneSize ? [] : list.filter(isMine);
  const no = oneSize ? list : list.filter((i) => !isMine(i));
  const note = noteFor(ask, list.length);

  return (
    <>
      <h1 className="sr-only">Search {storeName}</h1>
      <div className="k-findbar">
        <form className="k-find" role="search" onSubmit={(e) => { e.preventDefault(); remember(q); box.current.blur(); }}>
          <LuSearch aria-hidden="true" />
          <input ref={box} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={wear ? "Try jordan 4 size 10" : "Search the store"} aria-label={wear ? "Search shoes and clothing" : "Search the store"} autoComplete="off" autoCorrect="off" enterKeyHint="search" autoFocus={!asked} />
        </form>
      </div>
      {!ask ? (
        <SearchIdle onPick={(x) => { setText(x); remember(x); go(listPath(NO_FILTERS, x), { replace: true, list: true }); }} />
      ) : (
        <div onClickCapture={() => remember(q)}>
          <Listing f={f} setF={setF} ctx={ctx} q={q} onUnsay={unsay} count={<Items n={list.length} one="match" many="matches" after=" in stock" />} notes={note && <p className="k-note">{note}</p>}>
            {(clear, filtered) => (
              <>
                {yes.length > 0 && <><h2 className="k-sub">In your size</h2><Cards items={yes} listKey={`y${view.search}`} big={!two} /></>}
                {yes.length > 0 && no.length > 0 && <h2 className="k-sub">{ask.dropped.includes("size") ? "Sizes they do have" : "Other sizes"}</h2>}
                {no.length > 0 && <Cards items={no} listKey={`n${view.search}`} big={!two} start={startCount} onCount={onCount} />}
                {!list.length && (
                  <Empty>
                    <p>{filtered ? "Nothing with those filters." : `No "${q}" in stock right now.`}</p>
                    {filtered > 0 && <button type="button" className="k-go" onClick={clear}>Clear filters</button>}
                  </Empty>
                )}
                {ask.words.length > 0 && <NotHereYet ask={ask} />}
              </>
            )}
          </Listing>
        </div>
      )}
    </>
  );
}

function SearchIdle({ onPick }) {
  const { items, isMine, wear } = useLook();
  const [recent, setRecent] = useState(() => readPlace().recent || []);
  const now = useMemo(() => models(items.filter(isMine)).sort((a, b) => b[1] - a[1]).slice(0, 6), [items, isMine]);
  const pills = (title, list, extra) => list.length > 0 && (
    <section>
      <div className="k-title"><h2>{title}</h2>{extra}</div>
      <div className="k-pills">{list}</div>
    </section>
  );
  const pill = (x) => <button key={x} type="button" className="k-pill" onClick={() => onPick(x)}>{x}</button>;
  return (
    <>
      {pills("Recent", recent.map(pill), <button type="button" className="k-link" onClick={() => { savePlace({ recent: [] }); setRecent([]); }}>Clear</button>)}
      {pills("In your size now", now.map(([x, n]) => <button key={x} type="button" className="k-pill" onClick={() => onPick(`${x} in my size`)}>{x}<span className="k-mute">{n}</span></button>))}
      {!wear && pills("Categories", kindsOf(items).map(([, label]) => pill(label)))}
      {wear && pills("Popular", POPULAR.filter((x) => !recent.includes(x) && !now.some((y) => y[0] === x)).map(pill))}
      {pills("Ask for exactly what you want", (wear ? ["jordans under $150", "pre-owned in my size", "cheap supreme tee"] : ["under $50", `${kindsOf(items)[0]?.[1].toLowerCase()} under $100`]).map(pill))}
    </>
  );
}

// What they can't buy today: the store's own best sellers and sold-out
// items first, then any other shoe. Each one tap from an alert.
function NotHereYet({ ask }) {
  const { items } = useLook();
  const list = useNotHere();
  const words = ask.words.join(" ");
  const found = useLookup(words);
  const match = useMemo(() => photosFirst(withFound(matchWanted(list || [], ask.words), found, items)), [list, ask.words, found, items]);
  const names = useMemo(() => match.map((x) => x.name.toLowerCase()), [match]);
  return (
    <>
      {found && ask.kind !== "cloth" && <LineAlert words={found.text || words} found={match} />}
      {match.length > 0 && (
        <section aria-label="Not here yet">
          <div className="k-when k-nothere"><h2>Not here yet</h2><span className="k-mute">Get told when it lands</span></div>
          <WantedGrid items={match.slice(0, 8)} />
        </section>
      )}
      <Elsewhere words={found?.text || words} ask={ask} skip={names} everyone={found?.everyone} />
    </>
  );
}

// ================================================================ Filters
export function FilterSheet({ view, q, onClose }) {
  const { items, vocabulary, women, isMine, go } = useLook();
  const f = useMemo(() => readFilters(view.search), [view.search]);
  const found = useFind(f);
  const asked = useMemo(() => (q ? loosen(readSearch(q, { items, vocabulary, women }), items, isMine) : null), [q, items, vocabulary, women, isMine]);
  const searched = useCtx(asked);
  // Opened from a list with words in its own search box: they stay
  const setF = (next) => go(listPath(q ? next : { ...next, find: f.find }, q), { replace: true, list: true });
  return <FilterBox pool={q ? items : found.pool} f={f} setF={setF} ctx={q ? searched : found.ctx} onClose={onClose} />;
}

function FilterBox({ pool, f, setF, ctx, onClose }) {
  const F = useMemo(() => facets(pool, f, ctx), [pool, f, ctx]);
  return (
    <Sheet
      title="Filter"
      onClose={onClose}
      kind="tall"
      foot={
        <div className="k-two">
          <button type="button" className="k-quiet" onClick={() => setF({ ...NO_FILTERS, kind: f.kind, brand: f.brand })}>Clear all</button>
          <button type="button" className="k-go" onClick={onClose}>Show <Items n={F.count} one="item" many="items" /></button>
        </div>
      }
    >
      <FilterBody f={f} setF={setF} F={F} />
    </Sheet>
  );
}

const flip = (l, x) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

function FilterBody({ f, setF, F }) {
  const { women, mySizes } = useLook();
  const check = (key, label, on, n, onClick) => (
    <button key={key} type="button" role="checkbox" aria-checked={on} className="k-check" onClick={onClick}>
      <i>{on && <LuCheck aria-hidden="true" />}</i><span className="k-grow">{label}</span><span className="k-mute"><Num n={n} /></span>
    </button>
  );
  return (
    <>
      {F.groups.map((g) => {
        const on = f.sizes.filter((z) => g.sizes.some((s) => s.size === z));
        return (
          <section key={g.kind}>
            <h3>{SIZE_WORD[g.kind]}</h3>
            {g.kind === "shoe" && <MensWomens />}
            <div className="k-sizes">
              <button type="button" aria-pressed={!on.length} onClick={() => setF({ ...f, sizes: f.sizes.filter((z) => !on.includes(z)) })}>All</button>
              {g.sizes.map((s) => (
                <button key={s.size} type="button" aria-pressed={f.sizes.includes(s.size)} aria-label={`Size ${sizeLabel(s.size, women)}, ${s.n} in stock${mySizes.includes(s.size) ? ", your size" : ""}`} onClick={() => setF({ ...f, sizes: flip(f.sizes, s.size) })}>
                  {mySizes.includes(s.size) && <YourSize />}{sizeLabel(s.size, women)}<sup><Num n={s.n} /></sup>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {F.conds.length > 0 && <section><h3>Condition</h3>{F.conds.map((c) => check(c.key, c.label, f.conds.includes(c.key), c.n, () => setF({ ...f, conds: flip(f.conds, c.key) })))}</section>}
      {F.cards.length > 0 && <section><h3>Card condition</h3>{F.cards.map((c) => check(c.key, c.label, f.card === c.key, c.n, () => setF({ ...f, card: f.card === c.key ? null : c.key })))}</section>}
      {F.lines.length > 0 && (
        <section>
          <h3>Model</h3>
          <div className="k-pills">
            {F.lines.map(([l, n]) => <button key={l} type="button" className={`k-pill ${f.line === l ? "k-on" : ""}`} aria-pressed={f.line === l} onClick={() => setF({ ...f, line: f.line === l ? null : l })}>{l}<span className="k-mute"><Num n={n} /></span></button>)}
          </div>
        </section>
      )}
      {F.brands.length > 0 && <BrandList brands={F.brands} f={f} setF={setF} check={check} />}
      {F.price.show && <Price key={`${f.lo}-${f.hi}`} f={f} setF={setF} price={F.price} />}
      {F.hot.show && (
        <div className="k-set">
          <span className="k-grow"><b>Hot deals only</b><br /><span className="k-mute">10% or more under market</span></span>
          <span className="k-mute"><Num n={F.hot.n} /></span>
          <Switch on={f.hot} label="Hot deals only" onChange={(hot) => setF({ ...f, hot })} />
        </div>
      )}
      {F.count > 1 && (
        <section>
          <h3>Sort by</h3>
          <Choice className={F.savings ? "k-fours" : "k-threes"} label="Sort by" options={Object.entries(SORTS).filter(([k]) => k !== "savings" || F.savings).map(([k, s]) => [k, s.label])} value={f.sort} onChange={(sort) => setF({ ...f, sort })} />
        </section>
      )}
    </>
  );
}

// The Lab carries 40 brands: the biggest eight, then the rest on a tap
function BrandList({ brands, f, setF, check }) {
  const [all, setAll] = useState(false);
  const shown = all ? brands : brands.filter(([b], i) => i < 8 || f.brands.includes(b));
  return (
    <section>
      <h3>Brand</h3>
      {shown.map(([b, n]) => check(b, b, f.brands.includes(b), n, () => setF({ ...f, brands: flip(f.brands, b) })))}
      {brands.length > shown.length && <button type="button" className="k-link k-inset" onClick={() => setAll(true)}>All {brands.length} brands</button>}
    </section>
  );
}

function Price({ f, setF, price }) {
  const [lo, setLo] = useState(f.lo);
  const [hi, setHi] = useState(f.hi);
  const top = price.top;
  const step = 10 * steps();
  const save = (a = lo, b = hi) => {
    let x = a || null;
    let y = b || null;
    if (x != null && y != null && x > y) [x, y] = [y, x]; // typed the wrong way round
    if (x !== f.lo || y !== f.hi) setF({ ...f, lo: x, hi: y });
  };
  const num = (v) => (v === "" ? null : Math.max(0, Math.round(+v)));
  const a = Math.min(lo ?? 0, top);
  const b = Math.min(hi ?? top, top);
  return (
    <section>
      <div className="k-pricehead"><h3>Price</h3><span className="k-mute">These run {money(price.low)} to {money(price.high)}</span></div>
      <div className="k-price">
        <label><span>{sign()}</span><input type="number" inputMode="numeric" min="0" value={lo ?? ""} placeholder="0" aria-label="Lowest price" onChange={(e) => setLo(num(e.target.value))} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && save()} /></label>
        <span className="k-mute">to</span>
        <label><span>{sign()}</span><input type="number" inputMode="numeric" min="0" value={hi ?? ""} placeholder="Any" aria-label="Highest price" onChange={(e) => setHi(num(e.target.value))} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && save()} /></label>
      </div>
      <div className="k-range" style={{ "--a": `${(a / top) * 100}%`, "--b": `${(b / top) * 100}%` }}>
        <input type="range" min="0" max={top} step={step} value={a} aria-label="Lowest price" onChange={(e) => { const v = Math.min(+e.target.value, b - step); setLo(v > 0 ? v : null); }} onPointerUp={() => save()} onKeyUp={() => save()} />
        <input type="range" min="0" max={top} step={step} value={b} aria-label="Highest price" onChange={(e) => { const v = Math.max(+e.target.value, a + step); setHi(v < top ? v : null); }} onPointerUp={() => save()} onKeyUp={() => save()} />
      </div>
      <div className="k-rangeends" aria-hidden="true"><span>{money(0)}</span><span>{money(top)}</span></div>
    </section>
  );
}


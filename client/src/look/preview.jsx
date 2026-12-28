import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LuBell, LuCheck, LuChevronLeft, LuMail, LuShuffle } from "react-icons/lu";
import { cardImage } from "../lib/cardImage.js";
import { tapFelt } from "../lib/native.js";
import { cardSize, sizeLabel } from "./items.js";
import "./preview.css";
import { sign, steps } from "../lib/currency.js";

// "Try it": alerts before signing up. Pick what you're into, your size and
// one thing, and see the alert you'd get. Nothing is saved or sent. A store's
// site fills it with what's really in stock (/preview); the phone app's first
// screen, before there's a store, with samples (mobile/src/screens.jsx). Both: previewKinds.js.
//   kinds: [{ key, label, sizes: ["9M/10.5W"…] or [], items }]
//   an item: { id, name, size, price, photo } or { …, icon }

const PICKS = 4;
const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const Pic = ({ item }) => (
  <span className="k-thumb k-try-pic">{item.photo ? <img src={cardImage(item.photo, 300)} alt="" /> : <item.icon aria-hidden="true" />}</span>
);

// What happens to the one they picked, played out: it sells out, we watch,
// it's back. Skipped: the store's things spin past and one lands. Tapping
// goes straight to the end.
//   act: { item, reel: what spins past first (or null), rect: where the
//   tapped card was, any: "anything in my size" }
const SPIN = 1500;
function Story({ act, size, onDone }) {
  const { item, reel, rect, any } = act;
  const [phase, setPhase] = useState(reel ? "spin" : "fly");
  const [at, setAt] = useState(0);
  const star = useRef(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useLayoutEffect(() => {
    const to = star.current.getBoundingClientRect();
    if (!rect || !star.current.animate) return;
    const move = `translate(${rect.x + rect.width / 2 - to.x - to.width / 2}px, ${rect.y + rect.height / 2 - to.y - to.height / 2}px) scale(${rect.width / to.width})`;
    star.current.animate([{ transform: move }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.3, 1.3, .5, 1)" });
  }, [rect]);

  useEffect(() => {
    const timers = [];
    const then = (ms, run) => timers.push(setTimeout(run, ms));
    const go = (name, felt) => () => {
      setPhase(name);
      if (felt) tapFelt();
    };
    let start = 0;
    if (reel) {
      // Quick at first, slowing to a stop on the one it lands on
      const turns = 14;
      for (let i = 1; i <= turns; i++) then(SPIN * (i / turns) ** 1.9, () => setAt(i === turns ? -1 : i));
      start = SPIN + 150;
    }
    if (any) {
      then(start, go("back", true));
      then(start + 1500, () => done.current());
    } else {
      then(start + 600, go("sold", true));
      then(start + 1500, go("watch"));
      then(start + 3000, go("back", true));
      then(start + 4400, () => done.current());
    }
    return () => timers.forEach(clearTimeout);
  }, [reel, any]);

  const now = reel && phase === "spin" && at >= 0 ? reel[at % reel.length] : item;
  const says = {
    spin: any ? `Anything in ${size}` : "Picking one for you",
    fly: "Good pick",
    sold: "Somebody beat you to it",
    watch: size ? `Watching for ${size}` : "Watching for it",
    back: any ? "One just landed" : "It's back",
  }[phase];
  return (
    <div className={`k-try-stage k-is-${phase}`} onClick={onDone}>
      <div className="k-try-card" ref={star}>
        <span className="k-try-rings" aria-hidden="true"><i /><i /><i /></span>
        <div className="k-try-flip">
          <span className="k-try-reel" key={now.id + (phase === "spin" ? at : "")}><Pic item={now} /><b>{now.name}</b></span>
          <span className="k-try-stamp" aria-hidden="true">Sold out</span>
          <span className="k-try-yes" aria-hidden="true"><LuCheck /></span>
        </div>
        <span className="k-try-sparks" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--a": `${i * 25.7}deg`, "--d": `${110 + (i % 3) * 34}px` }} />)}</span>
      </div>
      <p className="k-try-says" role="status"><span key={says}>{says}</span></p>
    </div>
  );
}

// from: the store's name; none in the app before one is picked. children: what to do next.
// A made-up item's price is in US dollars: about the same in the store's
const cost = (i) => `${sign()}${(i.icon ? i.price * steps() : i.price).toLocaleString("en-US")}`;

export default function Preview({ kinds, from, logo, onBack, children }) {
  const [kind, setKind] = useState(kinds.length === 1 ? kinds[0] : null);
  const [size, setSize] = useState(null);
  const [item, setItem] = useState(null);
  const [women, setWomen] = useState(false);
  // Skipped: any new thing in their size, rather than one they picked
  const [any, setAny] = useState(false);
  const [act, setAct] = useState(null); // the story playing (Story above)
  const deck = useRef(null);
  const top = useRef(null);
  const steps = [kinds.length > 1 && "kind", (kind ? [kind] : kinds).some((k) => k.sizes.length) && "size", "item", "alert"].filter(Boolean);
  const at = !kind ? "kind" : kind.sizes.length && !size ? "size" : !item ? "item" : "alert";
  const n = steps.indexOf(at);

  // A new step starts at its heading, for eyes and for screen readers
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [at]);

  const back = () => {
    if (act) setAct(null);
    else if (at === "alert") setItem(null);
    else if (at === "item" && size) setSize(null);
    else if (at !== "kind" && kinds.length > 1) setKind(null);
    else onBack();
  };
  const again = () => {
    setItem(null);
    setSize(null);
    if (kinds.length > 1) setKind(null);
  };

  // Before a kind is picked there's nothing here. (Read once, safely: the
  // React compiler reads what a handler uses while drawing the page.)
  const all = kind?.items || [];
  const choices = [];
  if (at === "item") {
    const seen = new Set();
    // What's in their size first, then the rest: an alert is for what isn't
    // here in their size yet
    const fits = (i) => !size || i.size === size;
    for (const i of [...all.filter(fits), ...all.filter((x) => !fits(x))]) {
      if (seen.has(i.name)) continue;
      seen.add(i.name);
      if (choices.push(i) === PICKS) break;
    }
  }
  const says = !size ? "" : kind.key === "shoe" ? `size ${sizeLabel(size, women)}` : `size ${size}`;
  // reel: skipped, so the store's things spin past first
  const play = (picked, card, reel) => {
    const each = size && reel;
    const end = () => {
      setAny(!!each);
      setItem(picked);
      setAct(null);
    };
    if (calm()) return end();
    window.scrollTo(0, 0);
    // Where each card goes: into the middle for a spin, or out of the way
    const box = deck.current.getBoundingClientRect();
    for (const b of deck.current.children) {
      const r = b.getBoundingClientRect();
      b.style.setProperty("--x", `${box.x + box.width / 2 - r.x - r.width / 2}px`);
      b.style.setProperty("--y", `${box.y + 150 - r.y - r.height / 2}px`);
    }
    setAct({ item: picked, rect: card?.getBoundingClientRect() || null, reel: reel || null, any: !!each, end });
    return tapFelt();
  };
  const skip = () => {
    const spin = [...choices, ...all.filter((i) => !choices.includes(i))].slice(0, 8);
    play(choices[Math.min(1, choices.length - 1)], null, spin);
  };
  const title = act ? (act.any ? "No need to pick" : "Say it sells out") : { kind: "What are you into?", size: "What's your size?", item: "Pick one you'd want", alert: "Here's the alert you'd get" }[at];
  const hint = act ? "Tap to jump ahead." : {
    kind: `Try an alert${from ? ` from ${from}` : ""}. Nothing to sign up for yet.`,
    size: "You'll only hear about things that fit.",
    item: "Say it sold out. We'll watch for it.",
    alert: any ? "Whenever something new in your size lands. By push or email, whichever you choose." : "The moment it's back, by push or email. Whichever you choose.",
  }[at];

  return (
    <div className="k-narrow k-try">
      <div className="k-try-top">
        <button type="button" className="k-back" data-tap="left" aria-label="Back" onClick={back}><LuChevronLeft /></button>
        <span className="k-try-bar" role="img" aria-label={`Step ${n + 1} of ${steps.length}`}>{steps.map((s, i) => <i key={s} className={i <= n ? "k-on" : ""} />)}</span>
        {at === "item" && !act ? <button type="button" className="k-link k-try-jump" onClick={skip}>Skip</button> : <span className="k-try-jump" />}
      </div>
      <div className="k-try-step" key={at}>
        <h1 ref={top} tabIndex={-1}>{title}</h1>
        <p className="k-mute">{hint}</p>
        {at === "kind" && (
          <div className="k-try-kinds">
            {kinds.map((k) => <button key={k.key} type="button" onClick={() => setKind(k)}><Pic item={k.items[0]} /><b>{k.label}</b></button>)}
          </div>
        )}
        {at === "size" && (
          <>
            {kind.key === "shoe" && (
              <div className="k-seg" role="group" aria-label="Men's or women's sizes">
                {[[false, "Men's"], [true, "Women's"]].map(([w, label]) => <button key={label} type="button" aria-pressed={women === w} onClick={() => setWomen(w)}>{label}</button>)}
              </div>
            )}
            <div className="k-sizes k-try-sizes">{kind.sizes.map((z) => <button key={z} type="button" onClick={() => setSize(z)}>{kind.key === "shoe" ? sizeLabel(z, women) : z}</button>)}</div>
          </>
        )}
        {at === "item" && (
          <div className={`k-try-table ${act ? (act.reel ? "k-gather" : "k-scatter") : ""}`}>
            <div className="k-try-items" ref={deck} inert={!!act}>
            {choices.map((i) => <button key={i.id} type="button" className={act?.rect && act.item === i ? "k-picked" : ""} onClick={(e) => play(i, e.currentTarget)}><Pic item={i} /><b>{i.name}</b><span className="k-mute">{says ? cardSize(size, women) : cost(i)}</span></button>)}
            </div>
            {act ? <Story act={act} size={says} onDone={act.end} /> : <button type="button" className="k-quiet k-try-skip" onClick={skip}><LuShuffle aria-hidden="true" />{size ? `Skip, anything in ${says}` : "Skip, pick one for me"}</button>}
          </div>
        )}
        {at === "alert" && (
          <>
            <div className="k-try-phone" role="group" aria-label="Example alerts">
              <span className="k-try-day" aria-hidden="true">Example</span>
              <div className="k-try-note">
                {logo ? <img src={logo} alt="" /> : <i aria-hidden="true"><LuBell /></i>}
                <span className="k-grow"><b>{any ? "New in your size" : "Your alert just hit"}</b><br />{item.name}{says && `, ${says}`}, {cost(item)}<br /><span>{from || "Your store"}</span></span>
                <small>now</small>
              </div>
              <div className="k-try-note k-try-mail">
                <i aria-hidden="true"><LuMail /></i>
                <span className="k-grow"><b>{any ? "In your size now" : size ? "Your size is back" : "Back in stock"}</b><br />{item.name}<br /><span>Email from {from || "your store"}</span></span>
                <small>now</small>
              </div>
            </div>
            <p className="k-try-end">Tap it and you're on that exact item, ready to check out.</p>
            <div className="k-try-go">
              {children}
              <button type="button" className="k-quiet" onClick={again}>Try another</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

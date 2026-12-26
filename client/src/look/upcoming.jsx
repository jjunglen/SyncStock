import { useMemo, useState } from "react";
import { LuBell, LuCheck } from "react-icons/lu";
import { alertsPath } from "./address.js";
import { matchWanted, useAsk, useWatched } from "./alerts.js";
import { plain } from "./engine.js";
import { useLook } from "./shared.js";
import { AlertButton, Elsewhere, Photo, Rail, TilePhoto } from "./wanted.jsx";
import { getCurrency } from "../lib/currency.js";

// Alerts → Upcoming. Release dates from StockX, each section its own shape:
// the next drop as one big card, what's coming as a timeline, then what just
// came out as a row to swipe. Whether this store gets a pair isn't known
// yet, so each one is an alert.
const dayOf = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const code = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const inDays = (day, now) => {
  const n = Math.round((day - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  if (n < 0) return n === -1 ? "Out yesterday" : `Out ${-n} days ago`;
  return n === 0 ? "Out today" : n === 1 ? "Out tomorrow" : n < 15 ? `Out in ${n} days` : "";
};
const words = (day, how) => day.toLocaleDateString("en-US", how);
// StockX's photo at a size that stays sharp on the big card
const bigger = (url) => (url?.startsWith("https://images.stockx.com/") ? url.replace("w=400&h=300", "w=1000&h=750") : url);

// One pair: whether it's watched, and what a tap on it does
const usePair = (item, on) => {
  const { go, now } = useLook();
  const ask = useAsk();
  const day = dayOf(item.date);
  return {
    day,
    short: words(day, { month: "short", day: "numeric" }),
    out: inDays(day, now),
    retail: item.retail ? `Retail ${getCurrency() === "USD" ? "" : "US"}$${item.retail.toLocaleString("en-US")}` : "",
    act: () => (on ? go(alertsPath("watch")) : ask({ name: item.name, sku: item.sku, image: item.image, category: "sneakers", stockx_product_id: item.stockx_product_id, stockx_url_key: item.stockx_url_key })),
  };
};
const BigDay = ({ day }) => <div className="k-day">{words(day, { month: "long" })}<b className="k-num">{day.getDate()}</b></div>;

function DropCard({ item, on }) {
  const { day, short, out, retail, act } = usePair(item, on);
  return (
    <article className="k-card k-want k-drop">
      <div className="k-tile" onClick={act}><TilePhoto src={bigger(item.image)}><BigDay day={day} /></TilePhoto></div>
      <div className="k-drop-say">
        <p className="k-drop-out">{out || words(day, { weekday: "long", month: "long", day: "numeric" })}</p>
        <button type="button" className="k-name" onClick={act}>{item.name}</button>
        <p className="k-mute">{[out && words(day, { weekday: "long", month: "long", day: "numeric" }), retail].filter(Boolean).join(", ")}</p>
        <AlertButton on={on} name={item.name} more={`, out ${short}`} act={act} />
      </div>
    </article>
  );
}

function DropRow({ item, on }) {
  const { short, out, retail, act } = usePair(item, on);
  return (
    <div className="k-row k-droprow">
      {item.image && <span className="k-thumb" onClick={act}><Photo src={item.image} /></span>}
      <span className="k-grow">
        <button type="button" onClick={act}><span className="k-row-name">{item.name}</span></button>
        <span className="k-mute">{[out, retail].filter(Boolean).join(", ")}</span>
      </span>
      <button type="button" className={`k-ring k-bellbtn ${on ? "k-set-on" : ""}`} aria-label={on ? `Alert on for ${item.name}, see your alerts` : `Alert me about ${item.name}, out ${short}`} onClick={act}>
        <span className="k-swap" aria-hidden="true"><span data-on={!on}><LuBell /></span><span data-on={on}><LuCheck /></span></span>
      </button>
    </div>
  );
}

function JustCard({ item, on }) {
  const { day, short, out, retail, act } = usePair(item, on);
  return (
    <article className="k-card k-want">
      <div className="k-tile" onClick={act}>
        {item.image && <div className="k-tag"><span className="k-date">{short}</span></div>}
        <TilePhoto src={item.image}><BigDay day={day} /></TilePhoto>
      </div>
      <button type="button" className="k-name" onClick={act}>{item.name}</button>
      <div className="k-foot">
        <p className="k-mute k-ago">{out}{retail && <span>{retail}</span>}</p>
        <AlertButton on={on} name={item.name} more={`, out ${short}`} act={act} />
      </div>
    </article>
  );
}

// Pairs → months → days
const byMonth = (list) => {
  const months = [];
  for (const x of list) {
    const key = x.date.slice(0, 7);
    if (months.at(-1)?.key !== key) months.push({ key, days: [] });
    const { days } = months.at(-1);
    if (days.at(-1)?.date !== x.date) days.push({ date: x.date, items: [] });
    days.at(-1).items.push(x);
  }
  return months;
};

const SOON = 40;
export function Upcoming({ q, list }) {
  const { items, storeName, now } = useLook();
  const watched = useWatched();
  const on = (x) => watched.has(x.name.toLowerCase());
  const [n, setN] = useState(SOON);
  // Already on the shelf here: it's in Shop, not upcoming
  const ahead = useMemo(() => {
    const names = new Set(items.map((i) => i.name.toLowerCase()));
    const codes = new Set(items.map((i) => code(i.sku)).filter(Boolean));
    return (list || []).filter((x) => !names.has(x.name.toLowerCase()) && !codes.has(code(x.sku))).map((x) => ({ ...x, text: plain(`${x.name} ${x.brand} ${x.sku}`) }));
  }, [list, items]);
  const match = useMemo(() => matchWanted(ahead, q), [ahead, q]);
  const names = useMemo(() => match.map((x) => x.name.toLowerCase()), [match]);
  if (!list) return <div className="k-grid k-ghosts" role="status" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <span key={i} />)}</div>;
  const start = new Date(now).setHours(0, 0, 0, 0);
  const just = match.filter((x) => dayOf(x.date) < start).reverse();
  const next = match.filter((x) => dayOf(x.date) >= start);
  // Searching goes straight to the matches: no big card
  const first = q ? [] : next.filter((x) => x.date === next[0].date);
  const later = next.slice(first.length);
  return (
    <>
      {first.length > 0 && <Rail title="Next drop" kind="k-drops">{first.map((x) => <DropCard key={x.stockx_product_id} item={x} on={on(x)} />)}</Rail>}
      {later.length > 0 && (
        <section aria-label="Coming up">
          {!q && <h2 className="k-month">Coming up</h2>}
          <div className="k-months">
            {byMonth(later.slice(0, n)).map((m) => (
              <section key={m.key} className="k-monthcol">
                <h3>{words(dayOf(`${m.key}-01`), { month: "long", year: "numeric" })}</h3>
                <ol className="k-timeline">
                  {m.days.map(({ date, items: pairs }) => (
                    <li key={date}>
                      <time dateTime={date} aria-label={words(dayOf(date), { weekday: "long", month: "long", day: "numeric" })}><b className="k-num">{dayOf(date).getDate()}</b>{words(dayOf(date), { weekday: "short" })}</time>
                      <div className="k-grow">{pairs.map((x) => <DropRow key={x.stockx_product_id} item={x} on={on(x)} />)}</div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          {later.length > n && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setN(n + SOON)}>Show more</button></div>}
        </section>
      )}
      {just.length > 0 && <Rail title="Just released">{just.map((x) => <JustCard key={x.stockx_product_id} item={x} on={on(x)} />)}</Rail>}
      {!match.length && <div className="k-empty"><p>{q ? `No release date for "${q}" yet.` : "No release dates to show right now. Check back soon."}</p></div>}
      {match.length > 0 && <p className="k-mute k-soonnote">Release dates are from StockX and can change. Set an alert and we'll tell you if {storeName || "this store"} gets it.</p>}
      {q.length > 1 && <Elsewhere words={q} skip={names} />}
    </>
  );
}

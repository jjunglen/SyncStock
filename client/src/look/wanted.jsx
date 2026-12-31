import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuBell, LuCheck, LuChevronLeft, LuChevronRight, LuFootprints, LuPackage } from "react-icons/lu";
import api from "../lib/api.js";
import LinePickButton from "../components/dashboard/LinePickButton.jsx";
import { cardImage } from "../lib/cardImage.js";
import { searchAlertPath } from "../lib/searchAlert.js";
import { categoryFromStockx } from "../lib/stockxCategory.js";
import { alertsPath } from "./address.js";
import { useAsk, useWatched } from "./alerts.js";
import { sizeLabel } from "./items.js";
import { showPhoto, useLook } from "./shared.js";

// The pieces the alert screens are built from: photos, rows to swipe, and
// cards for things the store doesn't have right now

// A row's photo. A sold pair's photo can be gone from the store: a plain
// icon then, not a broken picture
export function Photo({ src }) {
  const { wear } = useLook();
  const [bad, setBad] = useState(null);
  const Icon = wear ? LuFootprints : LuPackage;
  return src && bad !== src ? <img src={cardImage(src, 200)} alt="" loading="lazy" onError={() => setBad(src)} /> : <Icon className="k-nophoto" aria-hidden="true" />;
}

const targetOf = (x) => ({ name: x.name, sku: x.sku, image: x.image, category: x.category, store_product_id: x.product_id || undefined, sizes: x.sizes, card_kinds: x.card_kinds });

// A photo on its tile; without one (or a dead link), what to show instead
export function TilePhoto({ src, kind = "", children }) {
  const [bad, setBad] = useState(null);
  if (!src || bad === src) return children;
  return (
    <div className={`k-gal ${kind}`}>
      <span className="k-photo">
        <img src={cardImage(src, 500)} alt="" loading="lazy" decoding="async" ref={(img) => img?.complete && img.naturalWidth > 0 && showPhoto(img)} onLoad={(e) => showPhoto(e.currentTarget)} onError={() => setBad(src)} />
      </span>
    </div>
  );
}

export const AlertButton = ({ on, name, more = "", act }) => (
  <button type="button" data-tap="bell" className={`k-alertme ${on ? "k-set-on" : ""}`} aria-label={on ? `Alert on for ${name}, see your alerts` : `Alert me about ${name}${more}`} onClick={act}>
    {on ? <LuCheck aria-hidden="true" /> : <LuBell aria-hidden="true" />}{on ? "Alert on" : "Alert me"}
  </button>
);

// A row to swipe; with a mouse, arrows by its title. When it's only the top
// of a longer list, "See all" stays in view at the far right.
export function Rail({ title, kind = "", total, onAll, children }) {
  const row = useRef(null);
  const move = (way) => row.current.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className={`k-rail ${kind}`} aria-label={title}>
      <div className="k-railtop">
        <h2>{title}</h2>
        <button type="button" className="k-ring k-railprev" aria-label={`Back in ${title}`} onClick={() => move(-1)}><LuChevronLeft aria-hidden="true" /></button>
        <button type="button" className="k-ring k-railnext" aria-label={`More in ${title}`} onClick={() => move(1)}><LuChevronRight aria-hidden="true" /></button>
        {onAll && <button type="button" className="k-link" aria-label={`See all ${total} in ${title}`} onClick={onAll}>See all {total}</button>}
      </div>
      <div className="k-strip" ref={row} data-scroll-fade>{children}</div>
    </section>
  );
}

// Something the store doesn't have right now: its photo, and one button
const TAG = { popular: "Popular here", out: "Sold out" };
export function WantedCard({ item, on, preset, plain }) {
  const { go, openShoe, byId, women } = useLook();
  const ask = useAsk();
  // In stock: its photo and name open it, the button is for another size
  const here = item.of === "in" ? byId.get(item.id) : null;
  const act = () => (on ? go(alertsPath("watch")) : ask(item.target || targetOf(item), preset));
  const kind = item.category === "sneakers" ? "" : ["clothing", "trading_cards"].includes(item.category) ? "k-whole" : "k-whole k-fill";
  return (
    <article className="k-card k-want">
      <div className="k-tile" onClick={here ? () => openShoe(here) : act}>
        {here && <div className="k-tag"><span>{item.here.length === 1 ? `Size ${sizeLabel(item.here[0], women)} in stock` : item.here.length ? `${item.here.length} sizes in stock` : "In stock"}</span></div>}
        {TAG[item.of] && !plain && <div className="k-tag"><span>{TAG[item.of]}</span></div>}
        <TilePhoto src={item.image} kind={kind}><div className="k-day"><LuBell aria-hidden="true" /></div></TilePhoto>
      </div>
      <button type="button" className="k-name" onClick={here ? () => openShoe(here) : act}>{item.name}</button>
      <div className="k-foot"><AlertButton on={on} name={item.name} act={act} /></div>
    </article>
  );
}

export function WantedCards({ items, plain }) {
  const on = useWatched();
  return items.map((i) => <WantedCard key={`${i.of}${i.name}`} item={i} on={on.has(i.name.toLowerCase())} plain={plain} />);
}
export const WantedGrid = (props) => <div className="k-grid"><WantedCards {...props} /></div>;

// "Every Jordan 9 in my size", for a search that names a shoe line, in stock
// or not. found: what the search turned up; clothing alone isn't a shoe line.
export function LineAlert({ words, found }) {
  const { signedIn, shoes, profile, saveProfile } = useLook();
  if (!signedIn || !shoes || words.length < 3 || (found.length > 0 && !found.some((x) => x.category === "sneakers"))) return null;
  return <div className="k-linealert"><LinePickButton key={words} item={{ category: "sneakers", product_name: words }} shared={{ profile, saveProfile }} /></div>;
}

// Shoes the store doesn't list, from StockX, on the same cards as the
// store's own: a few first, the rest on "Show more"
const FEW = 6;
// everyone: visitors who aren't signed in may search StockX too
export function Elsewhere({ words, ask = {}, skip, everyone }) {
  const { items, signedIn, wear, shoes } = useLook();
  const on = useWatched();
  const [found, setFound] = useState({ words: "", list: [], all: false });
  const looks = (signedIn || everyone) && wear && words.length > 2;
  useEffect(() => {
    if (!looks) return undefined;
    const stop = new AbortController();
    const t = setTimeout(() => {
      api
        .get(`/stockx/search?q=${encodeURIComponent(words)}`, { signal: stop.signal })
        .then((res) => setFound({ words, list: res.data.data || [], all: false }))
        .catch(() => !stop.signal.aborted && setFound({ words, list: [], all: false }));
    }, 450);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [words, looks]);
  const have = useMemo(() => new Set([...items.map((i) => i.name.toLowerCase()), ...(skip || [])]), [items, skip]);
  const busy = looks && found.words !== words;
  const category = !wear ? "other" : ask.kind === "cloth" ? "clothing" : "sneakers";
  // A hoodie gets clothing sizes; cards, watches and the rest are left out
  const list = found.words !== words ? [] : found.list.flatMap((x) => {
    const type = categoryFromStockx(x);
    if (!x.title || have.has(x.title.toLowerCase()) || !(type === "clothing" || (type === "sneakers" && shoes))) return [];
    return { name: x.title, image: x.image_url, category: type, target: { name: x.title, sku: x.styleId, image: x.image_url, category: type, stockx_product_id: x.productId, stockx_url_key: x.urlKey } };
  });
  const shown = found.all ? list : list.slice(0, FEW);
  const preset = { size: ask.size, cond: ask.cond, hi: ask.hi };
  return (
    <section className={`k-elsewhere ${busy || list.length ? "k-band" : ""}`}>
      {(busy || list.length > 0) && <h2 className="k-month">More to watch for</h2>}
      {busy && <div className="k-grid k-ghosts" role="status" aria-label="Searching">{Array.from({ length: 4 }, (_, i) => <span key={i} />)}</div>}
      {shown.length > 0 && <div className="k-grid">{shown.map((x) => <WantedCard key={x.target.stockx_product_id || x.name} item={x} on={on.has(x.name.toLowerCase())} preset={preset} />)}</div>}
      {list.length > shown.length && <div className="k-ends"><button type="button" className="k-go k-line1" onClick={() => setFound({ ...found, all: true })}>Show more</button></div>}
      {shoes && !signedIn && !everyone && <p className="k-mute k-inset"><Link className="k-link" to={`/store/login?redirect=${encodeURIComponent(alertsPath("find", words))}`}>Log in</Link> to search every shoe, not just ones we've carried.</p>}
      <Link className={busy || list.length ? "k-quiet" : "k-go"} to={searchAlertPath(words, category, signedIn)}>Alert me for "{words}"</Link>
    </section>
  );
}

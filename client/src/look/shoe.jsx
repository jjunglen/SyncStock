import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LuBell, LuCheck, LuEye, LuFlame, LuShare2, LuShoppingBag, LuTag, LuX } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { useCart } from "../lib/cart.js";
import { GS_SIZES, SIZES_BY_CATEGORY } from "../lib/categories.js";
import { countProductClick } from "../lib/productClick.js";
import { productIdFromParam, productPath } from "../lib/productPath.js";
import { applyPageMeta } from "../lib/pageMeta.js";
import { getSubdomain } from "../lib/getSubdomain.js";
import LinePickButton from "../components/dashboard/LinePickButton.jsx";
import { COUNTING, putInCart, takeTapped } from "./data.js";
import { shoePath } from "./address.js";
import { useAlertSet, useOptions } from "./alerts.js";
import { NotYourSize } from "./alerts.jsx";
import { isAisle, mensOf, sizeLabel } from "./items.js";
import { openSheets, useLeave } from "./leave.js";
import { Choice, Gallery, MensWomens, Sheet, Swap, YourSize } from "./parts.jsx";
import CardPrefsPicker from "../components/dashboard/CardPrefsPicker.jsx";
import { EMPTY_CARD_PREFS, isSealedOnly, savedCardPrefs } from "../lib/alertOptions.js";
import { buyNow, condOf, dealWords, money, useLook } from "./shared.js";
import { getCurrency, sign } from "../lib/currency.js";

// Sold out, or not in the list: the store's regular product page
const StoreProduct = lazy(() => import("../pages/store/StoreProduct.jsx"));

const SCHEMA_CONDITION = { brand_new: "https://schema.org/NewCondition", pre_owned: "https://schema.org/UsedCondition" };

// A pair's page. Opened from a card it's a pop-up over the list, at its own
// address, so Back closes it and the link can be shared. Opened from a
// link it's the whole page.
export function Shoe({ view, over, onClose }) {
  const { items, byId, status } = useLook();
  const params = new URLSearchParams(view.search);
  const productId = productIdFromParam(decodeURIComponent(view.pathname.slice(3)));
  const item = byId.get(params.get("i")) || items.find((i) => String(i.shopify_product_id) === productId);
  if (!item) {
    if (status === "loading") return over ? null : <div className="k-loading" role="status">Loading</div>;
    return over ? <Gone onClose={onClose} /> : <div className="k-embed"><Suspense fallback={null}><StoreProduct /></Suspense></div>;
  }
  const inside = <Details key={item.id} item={item} over={over} onClose={onClose} fromAlert={params.has("alert") || params.get("from") === "alert"} alertId={params.get("alert")} />;
  if (over) return <ShoeOver onClose={onClose} name={item.name}>{inside}</ShoeOver>;
  return <div className="k-shoepage">{inside}</div>;
}

function Gone({ onClose }) {
  return <Sheet title="This one just sold" onClose={onClose} foot={<button type="button" className="k-go" onClick={onClose}>Back to the list</button>}><p className="k-mute k-inset">Set an alert from Alerts and you'll hear first if it comes back.</p></Sheet>;
}

// Like parts.jsx's Sheet, without its own header: the shoe has one
function ShoeOver({ children, onClose, name }) {
  const box = useRef(null);
  const close = useRef(onClose);
  useLeave(box);
  // The card's photo grows into the page (the rest settles in around it)
  useLayoutEffect(() => {
    const from = takeTapped();
    const hero = box.current?.querySelector(".k-hero");
    if (!from || !hero?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = hero.getBoundingClientRect();
    hero.animate(
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transform: "none" }],
      { duration: 340, easing: "cubic-bezier(.22, 1, .36, 1)" },
    );
  }, []);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const page = document.querySelector(".k-page");
    page?.setAttribute("inert", "");
    document.documentElement.classList.add("k-locked");
    box.current?.focus({ preventScroll: true });
    const key = (e) => e.key === "Escape" && !openSheets(".k-sheet:not(.k-sheet-shoe)") && close.current();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      if (!openSheets(".k-sheet:not(.k-sheet-shoe)")) {
        page?.removeAttribute("inert");
        document.documentElement.classList.remove("k-locked");
      }
    };
  }, []);
  return (
    <div className="k-over">
      <div className="k-shade" onClick={onClose} />
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={name} className="k-sheet k-sheet-shoe">{children}</section>
    </div>
  );
}

function Details({ item: product, over, onClose, fromAlert, alertId }) {
  const { storeName, women, alerts, signedIn, openSheet, byId, go, profile, saveProfile } = useLook();
  // In several options: the one picked is what gets bought. It starts on
  // the one the link was for, else the cheapest.
  const options = useOptions(product);
  const [opt, setOpt] = useState(() => new URLSearchParams(window.location.search).get("i"));
  const chosen = options.find((o) => o.id === opt) || options.find((o) => o.id === product.id) || null;
  const item = chosen ? { ...product, id: chosen.id, size: chosen.size, price: chosen.price } : product;
  const gone = !!chosen && !chosen.live;
  const waiting = gone && (alerts || []).some((a) => a.active && a.product_name?.toLowerCase() === product.name.toLowerCase() && (!a.size || a.size === chosen.size));
  const navigate = useNavigate();
  const location = useLocation();
  const inCart = useCart().some((c) => c.id === item.id);
  const [photo, setPhoto] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [more, setMore] = useState(false);
  const [every, setEvery] = useState(false);

  // The page's own title, for search results and link previews
  useEffect(() => {
    const before = document.title;
    const url = `https://${getSubdomain() || "www"}.syncstock.io${productPath(product)}`;
    if (over) {
      document.title = `${product.name} — ${storeName}`;
      return () => {
        document.title = before;
      };
    }
    applyPageMeta({ title: `${product.name} — ${storeName}`, description: `${product.name}, ${money(product.price)} at ${storeName}.${product.size && !isAisle(product.kind) ? ` Size ${product.size} in stock.` : ""} Get a restock alert the moment ${isAisle(product.kind) ? "it's" : "your size is"} back.`.slice(0, 160), canonical: url, index: true });
    return undefined;
  }, [product, over, storeName]);

  useEffect(() => {
    if (COUNTING) countProductClick(product.shopify_product_id, over ? "popup" : "page");
  }, [product.shopify_product_id, over]);
  useEffect(() => {
    if (COUNTING && signedIn) api.post(`/inventory/${product.id}/view`).then((res) => setViewers(res.data.data.viewers || 0)).catch(() => {});
  }, [product.id, signedIn]);

  const openSize = (id) => {
    const next = byId.get(id);
    if (next) navigate(shoePath(next), { replace: true, state: over ? location.state : null });
  };
  const long = item.says.length > 240 && !more;
  const schema = {
    "@context": "https://schema.org", "@type": "Product", name: item.name, image: item.photos.slice(0, 6),
    ...(item.says && { description: item.says.slice(0, 1000) }), ...(item.sku && { sku: item.sku }), ...(item.brand && { brand: { "@type": "Brand", name: item.brand } }),
    offers: { "@type": "Offer", priceCurrency: getCurrency(), price: item.price.toFixed(2), availability: "https://schema.org/InStock", ...(SCHEMA_CONDITION[item.cond] && { itemCondition: SCHEMA_CONDITION[item.cond] }) },
  };

  return (
    <>
      {!over && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />}
      <div className="k-shoehead">
        <button type="button" className="k-ring" data-tap="turn" aria-label="Close" onClick={onClose}><LuX /></button>
        <button type="button" className="k-ring" data-tap="fly" aria-label={`Share ${item.name}`} onClick={() => openSheet({ type: "share", item })}><LuShare2 /></button>
      </div>
      <div className="k-shoebody">
        <div className="k-hero">
          <Gallery item={item} large index={photo} onIndex={setPhoto} />
          {item.photos.length > 1 && (
            <div className="k-thumbs">
              {item.photos.map((src, i) => <button key={src} type="button" aria-label={`Photo ${i + 1}`} aria-pressed={photo === i} onClick={() => setPhoto(i)}><img src={cardImage(src, 160)} alt="" loading="lazy" /></button>)}
            </div>
          )}
        </div>
        <div className="k-info">
          {fromAlert && <p className="k-why"><LuBell aria-hidden="true" />Back in stock{item.size ? ` in size ${sizeLabel(item.size, women)}` : ""}. Grab it before it's gone.</p>}
          <div className="k-pair">
            {item.size && !isAisle(item.kind) ? <div><span className="k-mute">{item.kind === "cloth" ? "Clothing size" : item.kind === "kid" ? "Kids' shoe size" : `${women ? "Women's" : "Men's"} shoe size`}</span><b className="k-num">{sizeLabel(item.size, women)}</b></div> : <div />}
            <div><span className="k-mute">{gone ? "Sold out, last price" : condOf(item) || "In stock"}</span><b className="k-num">{money(item.price)}</b></div>
          </div>
          <p className="k-mute k-brandname">{item.brand}</p>
          <h1>{item.name}</h1>
          {(item.sku || mensOf(item.size)) && <p className="k-mute">{[item.sku && `SKU: ${item.sku}`, mensOf(item.size) && `Men's ${sizeLabel(item.size)}, Women's ${sizeLabel(item.size, true)}`].filter(Boolean).join(" · ")}</p>}
          {item.says && <p className="k-says">{long ? `${item.says.slice(0, 200).replace(/\s+\S*$/, "")}...` : item.says}</p>}
          {long && <button type="button" className="k-link" onClick={() => setMore(true)}>Read more</button>}
          {viewers > 1 && <p className="k-seen"><LuEye aria-hidden="true" />{viewers} people viewed this this week</p>}
          {item.market > 0 && (
            <section className={`k-deal ${item.off ? "" : "k-deal-good"}`}>
              <h2>{item.off ? <LuFlame aria-hidden="true" /> : <LuTag aria-hidden="true" />}{item.off ? "Hot deal" : "Good deal"}</h2>
              <div><span>{storeName}</span><b>{money(item.price)}</b></div>
              <div className="k-mute"><span>{item.marketFrom === "sales" ? "Usually sells for" : "StockX"}</span>{item.market > item.price ? <s>{money(item.market)}</s> : <span>{money(item.market)}</span>}</div>
              <p>{item.market > item.price ? `You save ${money(Math.round(item.market - item.price))}` : dealWords(item)}</p>
            </section>
          )}
          {options.length > 1 && (
            <div className="k-opts" role="group" aria-label="Options">
              {(every ? options : options.filter((o, k) => k < 8 || o.id === item.id)).map((o) => (
                <button key={o.id} type="button" aria-pressed={o.id === item.id} className={o.live ? "" : "k-out"} onClick={() => setOpt(o.id)}><span>{o.size || "One size"}</span><span>{o.live ? money(o.price) : "Sold out"}</span></button>
              ))}
              {!every && options.length > 8 && <button type="button" className="k-link" onClick={() => setEvery(true)}>See all {options.length} options</button>}
            </div>
          )}
          {gone ? (
            <div className="k-buys">
              <button type="button" className="k-go k-icon" data-tap="bell" onClick={() => (waiting ? openSheet({ type: "notify" }) : signedIn ? openSheet({ type: "alert", target: { name: product.name, sku: product.sku, image: product.photos[0], category: product.category, store_product_id: product.shopify_product_id, sizes: [chosen.size] } }) : go(`/store/signup?redirect=${encodeURIComponent(shoePath(product))}`))}>
                {waiting ? <LuCheck aria-hidden="true" /> : <LuBell aria-hidden="true" />}{waiting ? "Alert on, see settings" : "Tell me when it's back"}
              </button>
            </div>
          ) : <div className="k-buys">
            <button type="button" className="k-go" onClick={() => buyNow(item, alertId)}>Buy now</button>
            <button type="button" className="k-quiet k-icon" data-tap="hop" onClick={() => (inCart ? openSheet({ type: "menu" }) : putInCart(item))}>
              <Swap on={inCart} off={<LuShoppingBag />} yes={<LuCheck />} />{inCart ? "In your cart, view it" : "Add to cart"}
            </button>
          </div>}
          <div className="k-extras">
            <NotYourSize item={product} onOpen={openSize} />
            {signedIn && <LinePickButton item={product} shared={{ profile, saveProfile }} />}
          </div>
        </div>
      </div>
    </>
  );
}

// ================================================================ One alert
// target: { name, sku, image, category, stockx… } or a store item.
// preset: what their search already said (size, price, condition)
const CONDS = [["either", "Either"], ["brand_new", "New"], ["pre_owned", "Pre-owned"]];
export function AlertSheet({ target, preset = {}, onClose }) {
  const { mySizes, women, profile } = useLook();
  const done = useAlertSet();
  // A trading card has no size: raw or graded, and how good
  const isCard = target.category === "trading_cards";
  const [prefs, setPrefs] = useState(() => savedCardPrefs(profile) || EMPTY_CARD_PREFS);
  // Shoes and clothing have a size chart; anything else its own options
  const charted = (SIZES_BY_CATEGORY[target.category] || []).length > 0;
  // Grade school pairs only come in youth sizes
  const chart = charted ? (target.category === "sneakers" && /\(GS\)/.test(target.name) ? GS_SIZES : SIZES_BY_CATEGORY[target.category]) : isCard ? [] : target.sizes || [];
  const [sizes, setSizes] = useState(() => {
    const said = preset.size == null ? [] : chart.filter((z) => (typeof preset.size === "number" ? mensOf(z) === preset.size : z === preset.size));
    if (!charted) return chart.length === 1 ? chart : [];
    return said; // only what they asked for: their own sizes are marked, not picked
  });
  const [max, setMax] = useState(preset.hi ?? "");
  const [cond, setCond] = useState(preset.cond || "either");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (chart.length && !sizes.length) {
      setError(charted ? "Pick at least one size." : "Pick at least one option.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/alerts", {
        category: target.category, product_name: target.name, sku: target.sku || null, sizes, condition_preference: cond, image_url: target.image || null,
        ...(isCard && { card_prefs: prefs, ...(isSealedOnly(target.card_kinds) && { card_type: "sealed" }) }),
        ...(max && { max_price: Number(max) }), notify_email: true, notify_inapp: true,
        ...(target.store_product_id ? { store_product_id: target.store_product_id } : { stockx_product_id: target.stockx_product_id, stockx_url_key: target.stockx_url_key }),
      });
      const which = !sizes.length || /^one size$/i.test(sizes[0]) ? "" : sizes.length === 1 ? ` in ${charted ? `size ${sizeLabel(sizes[0], women && mensOf(sizes[0]) !== null)}` : sizes[0]}` : ` in ${sizes.length} ${charted ? "sizes" : "options"}`;
      if (!done(`${target.name}${which}`)) onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't set that alert. Try again.");
      setBusy(false);
    }
  };
  return (
    <Sheet title="New alert" onClose={onClose} kind="tall" foot={<button type="button" className="k-go" disabled={busy} onClick={save}>{busy ? "Saving" : "Set alert"}</button>}>
      <div className="k-row"><span className="k-thumb k-white">{target.image && <img src={cardImage(target.image, 200)} alt="" />}</span><span className="k-grow k-row-name">{target.name}</span></div>
      {chart.length > 0 && (
        <>
          <h3>{charted ? "Sizes" : chart.length > 1 ? "Options" : "Option"}</h3>
          {target.category === "sneakers" && <MensWomens />}
          <div className={`k-sizes ${charted ? "" : "k-sizes-words"}`}>{chart.map((z) => <button key={z} type="button" aria-pressed={sizes.includes(z)} onClick={() => setSizes((l) => (l.includes(z) ? l.filter((x) => x !== z) : [...l, z]))}>{mySizes.includes(z) && <YourSize />}{sizeLabel(z, women)}</button>)}</div>
        </>
      )}
      {isCard && <div className="k-inset k-tw"><CardPrefsPicker value={prefs} onChange={setPrefs} kinds={target.card_kinds} /></div>}
      <h3>Most you'd pay</h3>
      <div className="k-price"><label><span>{sign()}</span><input type="number" inputMode="numeric" min="0" value={max} placeholder="Any price" aria-label="Most you'd pay" onChange={(e) => setMax(e.target.value)} /></label></div>
      {charted && <h3>Condition</h3>}
      {charted && <Choice className="k-threes" label="Condition" options={CONDS} value={cond} onChange={setCond} />}
      {error && <p className="k-oops" role="alert">{error}</p>}
    </Sheet>
  );
}

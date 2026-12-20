import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LuBell, LuCheck, LuEye, LuFlame, LuShare2, LuShoppingBag, LuX } from "react-icons/lu";
import api from "../lib/api.js";
import { cardImage } from "../lib/cardImage.js";
import { useCart } from "../lib/cart.js";
import { SIZES_BY_CATEGORY } from "../lib/categories.js";
import { countProductClick } from "../lib/productClick.js";
import { productIdFromParam, productPath } from "../lib/productPath.js";
import { applyPageMeta } from "../lib/pageMeta.js";
import { getSubdomain } from "../lib/getSubdomain.js";
import { showToast } from "../lib/toast.js";
import LinePickButton from "../components/dashboard/LinePickButton.jsx";
import OtherSizes from "../components/dashboard/OtherSizes.jsx";
import { COUNTING, putInCart, takeTapped } from "./data.js";
import { HOME, shoePath } from "./address.js";
import { mensOf, sizeLabel } from "./items.js";
import { Choice, Gallery, MensWomens, Sheet, Swap } from "./parts.jsx";
import { buyNow, condWord, money, useLook } from "./shared.js";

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
  const inside = <Details key={item.id} item={item} over={over} onClose={onClose} fromAlert={params.has("alert") || params.get("from") === "alert"} />;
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
    const key = (e) => e.key === "Escape" && !document.querySelector(".k-sheet:not(.k-sheet-shoe)") && close.current();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      if (!document.querySelector(".k-sheet:not(.k-sheet-shoe)")) {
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

function Details({ item, over, onClose, fromAlert }) {
  const { storeName, women, alerts, loadAlerts, signedIn, openSheet, byId, go } = useLook();
  const navigate = useNavigate();
  const location = useLocation();
  const inCart = useCart().some((c) => c.id === item.id);
  const [photo, setPhoto] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [more, setMore] = useState(false);

  // The page's own title, for search results and link previews
  useEffect(() => {
    const before = document.title;
    const url = `https://${getSubdomain() || "www"}.syncstock.io${productPath(item)}`;
    if (over) {
      document.title = `${item.name} — ${storeName}`;
      return () => {
        document.title = before;
      };
    }
    applyPageMeta({ title: `${item.name} — ${storeName}`, description: `${item.name}, ${money(item.price)} at ${storeName}.${item.size ? ` Size ${item.size} in stock.` : ""} Get a restock alert the moment your size is back.`.slice(0, 160), canonical: url, index: true });
    return undefined;
  }, [item, over, storeName]);

  useEffect(() => {
    if (!COUNTING) return;
    countProductClick(item.shopify_product_id, over ? "popup" : "page");
    if (signedIn) api.post(`/inventory/${item.id}/view`).then((res) => setViewers(res.data.data.viewers || 0)).catch(() => {});
  }, [item.id, item.shopify_product_id, over, signedIn]);

  const openSize = (id) => {
    const next = byId.get(id);
    if (next) navigate(shoePath(next), { replace: true, state: over ? location.state : null });
  };
  const long = item.says.length > 240 && !more;
  const schema = {
    "@context": "https://schema.org", "@type": "Product", name: item.name, image: item.photos.slice(0, 6),
    ...(item.says && { description: item.says.slice(0, 1000) }), ...(item.sku && { sku: item.sku }), ...(item.brand && { brand: { "@type": "Brand", name: item.brand } }),
    offers: { "@type": "Offer", priceCurrency: "USD", price: item.price.toFixed(2), availability: "https://schema.org/InStock", ...(SCHEMA_CONDITION[item.cond] && { itemCondition: SCHEMA_CONDITION[item.cond] }) },
  };

  return (
    <>
      {!over && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />}
      <div className="k-shoehead">
        <button type="button" className="k-ring" aria-label="Close" onClick={onClose}><LuX /></button>
        <button type="button" className="k-ring" aria-label={`Share ${item.name}`} onClick={() => openSheet({ type: "share", item })}><LuShare2 /></button>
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
            {item.size ? <div><span className="k-mute">{item.kind === "cloth" ? "Clothing size" : item.kind === "kid" ? "Kids' shoe size" : `${women ? "Women's" : "Men's"} shoe size`}</span><b className="k-num">{sizeLabel(item.size, women)}</b></div> : <div />}
            <div><span className="k-mute">{condWord(item.cond)}</span><b className="k-num">{money(item.price)}</b></div>
          </div>
          <p className="k-mute k-brandname">{item.brand}</p>
          <h1>{item.name}</h1>
          {(item.sku || mensOf(item.size)) && <p className="k-mute">{[item.sku && `SKU: ${item.sku}`, mensOf(item.size) && `Men's ${sizeLabel(item.size)}, Women's ${sizeLabel(item.size, true)}`].filter(Boolean).join(" · ")}</p>}
          {item.says && <p className="k-says">{long ? `${item.says.slice(0, 200).replace(/\s+\S*$/, "")}...` : item.says}</p>}
          {long && <button type="button" className="k-link" onClick={() => setMore(true)}>Read more</button>}
          {viewers > 1 && <p className="k-seen"><LuEye aria-hidden="true" />{viewers} people viewed this this week</p>}
          {item.off > 0 && (
            <section className="k-deal">
              <h2><LuFlame aria-hidden="true" />Hot deal</h2>
              <div><span>{storeName}</span><b>{money(item.price)}</b></div>
              <div className="k-mute"><span>{item.marketFrom === "sales" ? "Usually sells for" : "StockX"}</span><s>{money(item.market)}</s></div>
              <p>You save {money(item.off)}</p>
            </section>
          )}
          <div className="k-buys">
            <button type="button" className="k-go" onClick={() => buyNow(item)}>Buy now</button>
            <button type="button" className="k-quiet k-icon" onClick={() => (inCart ? openSheet({ type: "menu" }) : putInCart(item))}>
              <Swap on={inCart} off={<LuShoppingBag />} yes={<LuCheck />} />{inCart ? "In your cart, view it" : "Add to cart"}
            </button>
          </div>
          <div className="k-extras">
            {signedIn ? (
              <>
                <LinePickButton item={item} />
                <OtherSizes item={{ ...item, image_urls: item.photos }} alerts={alerts || []} onOpenItem={openSize} onAlertCreated={loadAlerts} />
              </>
            ) : item.size && (
              <button type="button" className="k-set" onClick={() => go(`/store/signup?redirect=${encodeURIComponent(`${HOME}?track=${item.id}`)}`)}><span className="k-grow">Need a different size? Get an alert</span><LuBell aria-hidden="true" /></button>
            )}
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
  const { mySizes, women, loadAlerts } = useLook();
  const chart = SIZES_BY_CATEGORY[target.category] || [];
  const [sizes, setSizes] = useState(() => {
    const said = preset.size == null ? [] : chart.filter((z) => (typeof preset.size === "number" ? mensOf(z) === preset.size : z === preset.size));
    return said.length ? said : mySizes.filter((z) => chart.includes(z));
  });
  const [max, setMax] = useState(preset.hi ?? "");
  const [cond, setCond] = useState(preset.cond || "either");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (chart.length && !sizes.length) {
      setError("Pick at least one size.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/alerts", {
        category: target.category, product_name: target.name, sku: target.sku || null, sizes, condition_preference: cond, image_url: target.image || null,
        ...(max && { max_price: Number(max) }), notify_email: true, notify_inapp: true,
        ...(target.store_product_id ? { store_product_id: target.store_product_id } : { stockx_product_id: target.stockx_product_id, stockx_url_key: target.stockx_url_key }),
      });
      loadAlerts();
      showToast({ message: "Alert set. We'll tell you the second it lands.", link: { to: "/store/dashboard?tab=alerts", label: "Your alerts" } });
      onClose();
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
          <h3>Sizes</h3>
          {target.category === "sneakers" && <MensWomens />}
          <div className="k-sizes">{chart.map((z) => <button key={z} type="button" aria-pressed={sizes.includes(z)} className={mySizes.includes(z) ? "k-you" : ""} onClick={() => setSizes(sizes.includes(z) ? sizes.filter((x) => x !== z) : [...sizes, z])}>{sizeLabel(z, women)}</button>)}</div>
        </>
      )}
      <h3>Most you'd pay</h3>
      <div className="k-price"><label><span>$</span><input type="number" inputMode="numeric" min="0" value={max} placeholder="Any price" aria-label="Most you'd pay" onChange={(e) => setMax(e.target.value)} /></label></div>
      <h3>Condition</h3>
      <Choice className="k-threes" label="Condition" options={CONDS} value={cond} onChange={setCond} />
      {error && <p className="k-oops" role="alert">{error}</p>}
    </Sheet>
  );
}

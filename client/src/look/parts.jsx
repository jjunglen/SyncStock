import { useEffect, useRef, useState } from "react";
import { LuCheck, LuChevronLeft, LuChevronRight, LuFlame, LuLink, LuMail, LuMessageCircle, LuEllipsis, LuShare2, LuShoppingBag, LuTag, LuX } from "react-icons/lu";
import { FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { cardImage } from "../lib/cardImage.js";
import { removeFromCart, useCart } from "../lib/cart.js";
import { shareUrl } from "../components/store/ShareButton.jsx";
import { native, plugin } from "../lib/native.js";
import { showToast } from "../lib/toast.js";
import { putInCart } from "./data.js";
import { cardSize, isAisle, sizeLabel } from "./items.js";
import { openSheets, useLeave } from "./leave.js";
import { productPath } from "../lib/productPath.js";
import { fitShoe } from "./shoeFit.js";
import { buyNow, condOf, dealWords, money, showPhoto, useLook } from "./shared.js";

// In a size button, over a size they saved: only words, never an outline or
// fill, so the only button that looks picked is one they tapped
export const YourSize = () => <small className="k-yours">Your size</small>;

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// ---- A listing's photos: swipe (or drag with a mouse). A card carries only
// its first photo until it's touched: loading every photo of every card
// ran iPhone Safari out of memory.
export function Gallery({ item, large = false, onOpen, index, onIndex }) {
  const track = useRef(null);
  const drag = useRef(null);
  const [touched, setTouched] = useState(large);
  const [at, setAt] = useState(0);
  const photos = item.photos;
  const n = photos.length;

  const go = (i) => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: calm() ? "auto" : "smooth" });
  // The photo strip on a shoe's page picks one
  useEffect(() => {
    if (index != null && track.current && Math.round(track.current.scrollLeft / track.current.clientWidth) !== index) go(index);
  }, [index]);

  const onScroll = (e) => {
    const i = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth);
    if (i !== at) {
      setAt(i);
      onIndex?.(i);
    }
  };
  const down = (e) => {
    setTouched(true);
    if (e.pointerType === "mouse" && e.button === 0 && n > 1) drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const t = e.currentTarget;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 5) d.moved = true;
    if (!d.moved) return;
    const want = d.left - dx;
    const max = t.scrollWidth - t.clientWidth;
    t.style.scrollSnapType = "none";
    t.scrollLeft = want;
    // A rubber band past the first and last photo (phones have their own)
    const over = want < 0 ? -want : want > max ? max - want : 0;
    t.style.transition = "none";
    t.style.transform = over ? `translateX(${Math.sign(over) * 48 * (1 - 1 / (Math.abs(over) / 90 + 1))}px)` : "";
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const t = e.currentTarget;
    const dx = e.clientX - d.x;
    const to = Math.max(0, Math.min(n - 1, Math.round(d.left / t.clientWidth) + (dx < -40 ? 1 : dx > 40 ? -1 : 0)));
    t.style.transition = "transform .42s var(--k-ease)";
    t.style.transform = "";
    t.scrollTo({ left: to * t.clientWidth, behavior: calm() ? "auto" : "smooth" });
    t.dataset.dragged = "1";
    setTimeout(() => {
      t.style.scrollSnapType = "";
      t.style.transition = "";
      delete t.dataset.dragged;
    }, 450);
  };

  // Every photo of a shoe after the first is zoomed to the shoe, then shown
  const shoe = item.kind !== "cloth" && !item.card && !isAisle(item.kind);
  const ready = (img, src, i) => (i && shoe ? fitShoe(img, src).then(() => showPhoto(img)) : showPhoto(img));

  return (
    <div className={`k-gal ${large ? "k-large" : ""} ${item.kind === "cloth" ? "k-whole" : item.card ? "k-whole" : isAisle(item.kind) ? "k-whole k-fill" : ""}`}>
      {/* The name under the photo is the real link; this is the bigger target */}
      <div
        ref={track}
        className="k-track"
        onScroll={onScroll}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerEnter={() => setTouched(true)}
        onTouchStart={() => setTouched(true)}
        onClick={(e) => !e.currentTarget.dataset.dragged && onOpen?.(e)}
      >
        {photos.map((src, i) => (
          <span key={src} className="k-photo">
            {/* Its card's photo is already on the phone: shown at once, until the bigger one is here */}
            {large && i === 0 && cardImage(src, 500) !== src && <img className="k-early" src={cardImage(src, 500)} alt="" aria-hidden="true" draggable="false" ref={(img) => { if (img?.complete && img.naturalWidth > 0) showPhoto(img); }} onLoad={(e) => showPhoto(e.currentTarget)} />}
            {(i === 0 || touched) && (
              <img
                src={cardImage(src, large ? 900 : 500)}
                alt={large || i === 0 ? `${item.name}${i ? `, photo ${i + 1}` : ""}` : ""}
                loading={large && i === 0 ? "eager" : "lazy"}
                decoding="async"
                draggable="false"
                // Already there (kept by the browser): no load event to wait for
                ref={(img) => { if (img?.complete && img.naturalWidth > 0) ready(img, src, i); }}
                onLoad={(e) => ready(e.currentTarget, src, i)}
              />
            )}
          </span>
        ))}
      </div>
      {/* On a card they come with the mouse, and go round: a click where a
          missing arrow was would open the pair */}
      {(large || touched) && n > 1 && (
        <>
          <button type="button" className="k-arr k-prev" data-tap="left" aria-label="Previous photo" disabled={large && at === 0} onClick={() => go((at - 1 + n) % n)}>
            <LuChevronLeft />
          </button>
          <button type="button" className="k-arr k-next" data-tap="right" aria-label="Next photo" disabled={large && at === n - 1} onClick={() => go((at + 1) % n)}>
            <LuChevronRight />
          </button>
        </>
      )}
      {n > 1 && (
        <div className="k-dots" aria-hidden="true">
          {photos.slice(0, 8).map((src, i) => (
            <i key={src} className={i === Math.min(at, 7) ? "k-on" : ""} />
          ))}
        </div>
      )}
    </div>
  );
}

// "Hot deal" (10% or more under the market) or "Good deal" (at it, or a
// little under): a tap slides it open to the left with the numbers
export function HotTag({ item }) {
  const [open, setOpen] = useState(false);
  if (!item.market) return null;
  const word = item.off ? "Hot deal" : "Good deal";
  const saves = dealWords(item);
  return (
    <button type="button" className={`k-hot ${item.off ? "" : "k-good"}`} aria-expanded={open} aria-label={`${word}, ${saves}`} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
      {item.off ? <LuFlame aria-hidden="true" /> : <LuTag aria-hidden="true" />}
      <span className="k-hot-a"><span>{word}</span></span>
      <span className="k-hot-b"><span>{saves}</span></span>
    </button>
  );
}

// An item's name: a real link to its page, so search engines can follow it
// and it can be opened in a new tab. A plain tap opens it over the list.
export function NameLink({ item, onOpen }) {
  return (
    <a
      className="k-name"
      href={productPath(item)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen(e);
      }}
    >
      {item.name}
    </a>
  );
}

// ---- A pair's card. wide: the big one that leads Home
export function Card({ item, wide = false }) {
  const { openShoe, openSheet, women } = useLook();
  const inCart = useCart().some((c) => c.id === item.id);
  const many = item.options?.length; // in several options: picked on its page
  const open = (e) => openShoe(item, e.currentTarget.closest(".k-card"));
  return (
    <article className={`k-card ${wide ? "k-wide" : ""}`}>
      <div className="k-tile">
        <div className="k-tag">{condOf(item)}</div>
        <Gallery item={item} onOpen={open} />
        <HotTag item={item} />
      </div>
      <NameLink item={item} onOpen={open} />
      <div className="k-foot">
        <div className="k-cost">
          <span className="k-num">{money(item.price)}</span>
          {many ? <span className="k-mute">{many} options</span> : item.size && <span className="k-mute">{cardSize(item.size, women)}</span>}
        </div>
        <div className="k-acts">
          <button type="button" className="k-act" data-tap="fly" aria-label={`Share ${item.name}`} onClick={() => openSheet({ type: "share", item })}>
            <LuShare2 />
          </button>
          {!many && <button
            type="button"
            data-tap="hop"
            className={`k-act ${inCart ? "k-in-cart" : ""}`}
            aria-label={inCart ? `In your cart, remove ${item.name}` : `Add to cart, ${item.name}`}
            onClick={() => (inCart ? openSheet({ type: "uncart", item }) : putInCart(item))}
          >
            <Swap on={inCart} off={<LuShoppingBag />} yes={<LuCheck />} />
          </button>}
          {many ? <button type="button" className="k-buy" aria-label={`Choose an option, ${item.name}`} onClick={open}>Choose</button> : <button type="button" className="k-buy" aria-label={`Buy now, ${item.name}`} onClick={() => buyNow(item)}>Buy now</button>}
        </div>
      </div>
    </article>
  );
}

// Two icons that blur across as one turns into the other
export function Swap({ on, off, yes }) {
  return (
    <span className="k-swap" aria-hidden="true">
      <span data-on={!on}>{off}</span>
      <span data-on={!!on}>{yes}</span>
    </span>
  );
}

// A list of cards, 24 at a time as they scroll, so a long one stays light.
// `listKey` starts it over; `start` picks up where they left off.
const BATCH = 24;
export function Cards({ items, listKey, wideFirst = false, big = false, start = 0, onCount }) {
  const [count, setCount] = useState({ key: listKey, n: Math.max(BATCH, start) });
  const n = count.key === listKey ? count.n : BATCH;
  const more = useRef(null);
  const left = items.length > n;
  useEffect(() => {
    onCount?.(n);
  }, [n, onCount]);
  useEffect(() => {
    if (!left || !more.current) return undefined;
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && setCount({ key: listKey, n: n + BATCH }), { rootMargin: "900px" });
    seen.observe(more.current);
    return () => seen.disconnect();
  }, [left, n, listKey]);
  return (
    <>
      <div className={`k-grid ${big ? "k-one" : ""}`}>
        {items.slice(0, n).map((i, k) => (
          <Card key={i.id} item={i} wide={wideFirst && k === 0} />
        ))}
      </div>
      {left && <div ref={more} className="k-more" role="status">Loading more</div>}
    </>
  );
}

// ---- Pop-ups: from the bottom on phones, in the middle on bigger screens,
// from the side for the menu. The page behind can't be reached or scrolled.
// Closed, it shrinks back into what opened it (leave.js).
export function Sheet({ title, onClose, children, foot, kind = "", wide = false, note }) {
  const box = useRef(null);
  const close = useRef(onClose);
  useLeave(box);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement;
    const page = document.querySelector(".k-page");
    page?.setAttribute("inert", "");
    document.documentElement.classList.add("k-locked");
    box.current?.focus({ preventScroll: true });
    const key = (e) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      // The next pop-up may already be open (cart → checkout)
      if (!openSheets()) {
        page?.removeAttribute("inert");
        document.documentElement.classList.remove("k-locked");
        before?.focus?.({ preventScroll: true });
      }
    };
  }, []);
  return (
    <div className={`k-over ${kind === "side" ? "k-over-side" : ""}`}>
      <div className="k-shade" onClick={onClose} />
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`k-sheet ${kind ? `k-sheet-${kind}` : ""} ${wide ? "k-sheet-wide" : ""}`}>
        <div className="k-head">
          <div>
            <h2>{title}</h2>
            {note && <p className="k-mute">{note}</p>}
          </div>
          <button type="button" className="k-ring" data-tap="turn" aria-label="Close" onClick={onClose}><LuX /></button>
        </div>
        <div className="k-body">{children}</div>
        {foot && <div className="k-sheet-foot">{foot}</div>}
      </section>
    </div>
  );
}

// ---- Share: the same ways as the rest of the site
export function ShareSheet({ item, onClose }) {
  const { storeName, women } = useLook();
  const [copied, setCopied] = useState(false);
  const url = shareUrl(item);
  const text = `${item.name}${item.size ? `, size ${sizeLabel(item.size, women)}` : ""}, ${money(item.price)} at ${storeName}`;
  const all = encodeURIComponent(`${text} ${url}`);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      showToast({ tone: "error", message: "Couldn't copy the link" });
    }
  };
  const ways = [
    ["Text", LuMessageCircle, `sms:?&body=${all}`],
    ["WhatsApp", FaWhatsapp, `https://wa.me/?text=${all}`],
    ["X", FaXTwitter, `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`],
    ["Email", LuMail, `mailto:?subject=${encodeURIComponent(item.name)}&body=${all}`],
  ];
  return (
    <Sheet title="Share" onClose={onClose}>
      <Row item={item} />
      <div className="k-ways">
        <button type="button" onClick={copy}>
          <i className={copied ? "k-done" : ""}><Swap on={copied} off={<LuLink />} yes={<LuCheck />} /></i>
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </button>
        {ways.map(([label, Icon, href]) => (
          <a key={label} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            <i><Icon /></i>
            {label}
          </a>
        ))}
        {(native() || typeof navigator.share === "function") && (
          <button type="button" onClick={() => (native() ? plugin("Share").share({ title: item.name, text, url }) : navigator.share({ title: item.name, text, url })).catch(() => {})}>
            <i><LuEllipsis /></i>
            More
          </button>
        )}
      </div>
    </Sheet>
  );
}

// One item on one line: cart, share, remove
export function Row({ item, children, onOpen }) {
  const { women } = useLook();
  const photo = item.photos?.[0] || item.image_url;
  const name = <span className="k-row-name">{item.product_name || item.name}</span>;
  return (
    <div className="k-row">
      <span className="k-thumb">{photo && <img src={cardImage(photo, 200)} alt="" loading="lazy" />}</span>
      <span className="k-grow">
        {onOpen ? <button type="button" onClick={onOpen}>{name}</button> : name}
        <span className="k-mute">{[item.size && cardSize(item.size, women), item.price && money(Math.round(item.price))].filter(Boolean).join(", ")}</span>
      </span>
      {children}
    </div>
  );
}

export function RemoveSheet({ item, onClose }) {
  return (
    <Sheet
      title="Remove from cart?"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="k-go" onClick={() => { removeFromCart(item.id); onClose(); }}>Remove</button>
          <button type="button" className="k-quiet" onClick={onClose}>Keep it</button>
        </>
      }
    >
      <Row item={item} />
    </Sheet>
  );
}

export function Switch({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={!!on} aria-label={label} className="k-switch" onClick={() => onChange(!on)} />;
}

export function Choice({ options, value, onChange, label, className = "" }) {
  return (
    <div className={`k-seg ${className}`} role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  );
}

// Which numbers shoe sizes show in, wherever sizes are picked
export function MensWomens({ className = "" }) {
  const { women, setWomen } = useLook();
  return <Choice className={`k-mw ${className}`} label="Men's or women's sizes" options={[["m", "Men's"], ["w", "Women's"]]} value={women ? "w" : "m"} onChange={(v) => setWomen(v === "w")} />;
}

export function Empty({ children }) {
  return <div className="k-empty">{children}</div>;
}

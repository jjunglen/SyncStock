import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LuEyeOff, LuGavel, LuCircleCheck, LuX } from "react-icons/lu";
import CardPhotos from "../dashboard/CardPhotos.jsx";
import { ContainerToggle, CellToggle } from "../ui/AnimatedToggleLayout.jsx";
import api from "../../lib/api.js";
import { showToast } from "../../lib/toast.js";
import { detailsLine } from "../../lib/bulkLabels.js";
import MarketLink from "./MarketLink.jsx";

// The shopper dashboard's Offers tab, only for the store's bulk buyers
// (GET /bulk/me): the pairs the store posted and the offers it accepted.
// Like Browse inventory: cards with swipeable photos that open a pop-out
// with bigger photos and the blind offer box. A buyer never sees anyone
// else's offer, or a post that went to someone else.
const money = (n) =>
  `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const dateOf = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
// Numbers only: digits, then optionally a decimal point and up to 2 cents
const AMOUNT = /^\d*(\.\d{0,2})?$/;
const errorOf = (err, fallback) => err.response?.data?.message || err.message || fallback;

// The post's photos are private (no public links): each is fetched through
// the signed-in API and shown from memory. Two per post, so both load.
function usePhotos(photos) {
  const key = photos.map((p) => p.url).join("|");
  const [srcs, setSrcs] = useState([]);
  useEffect(() => {
    let active = true;
    const made = [];
    Promise.all(
      key
        .split("|")
        .filter(Boolean)
        .map((url) =>
          api
            .get(url, { responseType: "blob" })
            .then((res) => {
              const src = URL.createObjectURL(res.data);
              made.push(src);
              return src;
            })
            .catch(() => null),
        ),
    ).then((list) => active && setSrcs(list.filter(Boolean)));
    return () => {
      active = false;
      made.forEach((src) => URL.revokeObjectURL(src));
    };
  }, [key]);
  return srcs;
}

// The blind offer box (in the pop-out)
function OfferBox({ listing, onSaved }) {
  const [amount, setAmount] = useState(listing.my_offer != null ? String(listing.my_offer) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const has = listing.my_offer != null;

  const send = async (e) => {
    e.preventDefault();
    const n = Number(amount);
    if (!amount || !AMOUNT.test(amount) || !(n > 0)) return setError("Enter a bid above $0");
    setBusy(true);
    setError("");
    try {
      const res = await api.put(`/bulk/listings/${listing.id}/offer`, { amount: n });
      showToast({ message: has ? "Offer updated" : "Offer sent" });
      onSaved(res.data.data.my_offer);
    } catch (err) {
      setError(errorOf(err, "Couldn't send your offer. Try again."));
      if (err.response?.status === 404) onSaved(undefined, true);
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (!window.confirm("Take back your offer?")) return;
    setBusy(true);
    try {
      await api.delete(`/bulk/listings/${listing.id}/offer`);
      setAmount("");
      showToast({ message: "Offer taken back" });
      onSaved(null);
    } catch (err) {
      setError(errorOf(err, "Couldn't take back your offer"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={send} className="rounded-2xl border border-border p-4">
      <p className="mb-3 flex items-center gap-1.5 text-sm font-medium">
        <LuEyeOff size={15} aria-hidden="true" /> {has ? `Your bid: ${money(listing.my_offer)}` : "Place your bid"}
      </p>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-text-muted">$</span>
          <input
            inputMode="decimal"
            pattern="[0-9]*[.]?[0-9]{0,2}"
            value={amount}
            onChange={(e) => {
              // Ignore anything but numbers (and one decimal point)
              const next = e.target.value.replace(/[^\d.]/g, "");
              if (!AMOUNT.test(next)) return;
              setAmount(next);
              setError("");
            }}
            placeholder="0"
            aria-label={`Your offer for ${listing.title}`}
            className="w-full rounded-xl border border-border bg-bg py-3 pr-3 pl-7 text-base outline-none focus:border-text-muted"
          />
        </div>
        <button type="submit" disabled={busy} className="btn-primary shrink-0 rounded-xl px-5 py-3 text-sm font-medium disabled:opacity-60">
          {has ? "Update" : "Send offer"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-xs text-text-muted">Other buyers can't see your offer. You can change it anytime.</p>
        {has && (
          <button type="button" onClick={withdraw} disabled={busy} className="shrink-0 text-xs text-text-muted underline hover:text-danger">
            Take back
          </button>
        )}
      </div>
    </form>
  );
}

// The pop-out, laid out like a product's (ProductModal.jsx): photos on the
// left (swipe, thumbnails below on computers), details and the offer box on
// the right; one column on phones
function PostModal({ listing, srcs, onClose, onSaved }) {
  const [index, setIndex] = useState(0);
  const won = listing.status === "won";

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    // Capture: runs before the pop-out's own key handling stops the event
    window.addEventListener("keydown", onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-4" role="dialog" aria-modal="true" aria-label={listing.title}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface md:max-h-[92vh] md:max-w-4xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <p className="truncate pr-4 text-sm font-medium">{listing.title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 text-text-muted hover:text-text">
            <LuX size={22} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="md:grid md:grid-cols-2 md:gap-8 md:p-6">
            <div>
              <div className="relative aspect-square max-h-[45vh] w-full overflow-hidden bg-white md:max-h-none md:rounded-2xl md:border md:border-border">
                <CardPhotos
                  item={{ product_name: listing.title, image_urls: srcs }}
                  emptyClassName="bg-surface-muted"
                 
                  large
                  fullSize
                  index={index}
                  onIndexChange={setIndex}
                />
              </div>
              {srcs.length > 1 && (
                <div className="mt-3 hidden gap-2 md:flex">
                  {srcs.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setIndex(i)}
                      aria-label={`Photo ${i + 1}`}
                      aria-pressed={index === i}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-white ${index === i ? "border-text" : "border-border"}`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 md:p-0">
              {won ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-live">
                  <LuCircleCheck size={14} aria-hidden="true" /> Accepted {dateOf(listing.sold_at)}
                </p>
              ) : (
                <p className="text-xs text-text-muted">Posted {dateOf(listing.posted_at)}</p>
              )}
              <h2 className="mt-1 font-display text-xl font-semibold text-balance md:text-2xl">{listing.title}</h2>
              <p className="mt-2 text-sm text-text-muted">{detailsLine(listing)}</p>
              <MarketLink post={listing} className="mt-2 text-sm" />

              <div className="mt-5">
                {won ? (
                  <div className="rounded-2xl border border-border p-4">
                    <p className="text-sm text-text-muted">Your offer was accepted</p>
                    <p className="mt-1 text-2xl font-semibold">{money(listing.my_offer)}</p>
                  </div>
                ) : (
                  <OfferBox listing={listing} onSaved={onSaved} />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// A card in the grid: swipeable photos (like Browse inventory), the title,
// details and the buyer's offer; a tap opens the pop-out
function PostCard({ listing, onSaved }) {
  const srcs = usePhotos(listing.photos);
  const [open, setOpen] = useState(false);
  const won = listing.status === "won";

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen(true))}
        aria-label={`Open ${listing.title}`}
        className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left transition-colors hover:border-text-muted"
      >
        <div className="relative aspect-square w-full overflow-hidden bg-white">
          <CardPhotos item={{ product_name: listing.title, image_urls: srcs }} emptyClassName="bg-surface-muted" fullSize />
        </div>
        <div className="flex flex-1 flex-col p-3">
          <p className="font-medium leading-snug">{listing.title}</p>
          <p className="text-sm text-text-muted">{detailsLine(listing)}</p>
          <MarketLink post={listing} className="mt-1" />
          <div className="mt-3 flex items-center justify-between gap-2 pt-1">
            {won ? (
              <p className="flex items-center gap-1.5 text-sm">
                <LuCircleCheck size={15} className="text-live" aria-hidden="true" />
                Accepted at <span className="font-semibold">{money(listing.my_offer)}</span>
              </p>
            ) : listing.my_offer != null ? (
              <p className="text-sm">
                Your offer: <span className="font-semibold">{money(listing.my_offer)}</span>
              </p>
            ) : (
              <p className="text-sm text-text-muted">No offer yet</p>
            )}
            {!won && (
              <span className="btn-primary shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium">
                {listing.my_offer != null ? "Change" : "Make offer"}
              </span>
            )}
          </div>
        </div>
      </div>
      {/* Drawn at the page level: inside the card's layout wrapper (which
          animates and clips), "fixed" would pin it to the card, not the screen */}
      {open && createPortal(
        // React still passes the pop-out's clicks and keys up to the card
        // (which would reopen it, or catch Enter in the bid box): stop them
        <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <PostModal
          listing={listing}
          srcs={srcs}
          onClose={() => setOpen(false)}
          onSaved={(offer, gone) => {
            onSaved(listing.id, offer, gone);
            if (gone) setOpen(false);
          }}
        />
        </div>,
        document.body,
      )}
    </>
  );
}

export default function BulkOffersTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api
      .get("/bulk/listings")
      .then((res) => {
        setData(res.data.data);
        setError("");
      })
      .catch((err) => setError(errorOf(err, "Couldn't load offers")));
  }, []);
  useEffect(load, [load]);

  // An offer sent, changed or taken back: update that card in place (the
  // pop-out stays open); a post that's gone: reload the list
  const onSaved = (id, offer, gone) => {
    if (gone) return load();
    setData((d) => ({ ...d, open: d.open.map((l) => (l.id === id ? { ...l, my_offer: offer } : l)) }));
  };

  if (error && !data) return <p className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-8">
      {data.won.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium text-text-muted">Accepted offers · {data.won.length}</h2>
          <div className="grid grid-cols-2 items-start gap-3 sm:gap-4 lg:grid-cols-3">
            {data.won.map((l) => (
              <PostCard key={l.id} listing={l} onSaved={onSaved} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <LuGavel size={18} className="text-text" />
          </div>
          <div>
            <p className="text-base font-medium">
              <span className="font-semibold">{data.open.length}</span> open {data.open.length === 1 ? "post" : "posts"}
            </p>
            <p className="text-xs text-text-muted">Tap a post to send an offer. You can change it anytime.</p>
          </div>
        </div>
        {data.open.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-muted">New posts show up here.</p>
        ) : (
          // List view or columns, the same toggle as Browse inventory (the
          // pick is shared with it, remembered on the device)
          <ContainerToggle>
            {data.open.map((l) => (
              <CellToggle key={l.id}>
                <PostCard listing={l} onSaved={onSaved} />
              </CellToggle>
            ))}
          </ContainerToggle>
        )}
      </section>
    </div>
  );
}

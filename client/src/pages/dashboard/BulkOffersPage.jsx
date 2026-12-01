import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LuGavel, LuCamera, LuPencil, LuTrash2, LuCheck, LuUserPlus, LuX } from "react-icons/lu";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import AuthPhoto from "../../components/sell/AuthPhoto.jsx";
import api from "../../lib/api.js";
import { resizePhoto } from "../../lib/photoResize.js";
import { showToast } from "../../lib/toast.js";
import { CONDITIONS, BOXES, detailsLine } from "../../lib/bulkLabels.js";
import StockxShoePicker from "../../components/bulk/StockxShoePicker.jsx";
import MarketLink from "../../components/bulk/MarketLink.jsx";

// /bulk-offers — Bulk offers (only the Laboratory): post a pair with a
// title and two photos for the store's bulk buyers, see their blind offers
// (highest first) and accept one, and choose who the bulk buyers are.
// Posts stay open until one offer is accepted or the post is removed.
const TABS = [
  { key: "posts", label: "Posts" },
  { key: "buyers", label: "Buyers" },
];

const money = (n) =>
  `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const errorOf = (err, fallback) => err.response?.data?.message || err.message || fallback;
const dateOf = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

// A post's photos (up to 2) in one place: each photo with a ✕, the first
// marked Main, and one "Add photos" spot (pick one or two at once) while
// there's room.
//   photos: [{ key, src (a chosen file) or url (saved) }]
//   onAdd(files): only as many as there's room for; onDelete(index)
//   canDelete(index): whether that photo shows a ✕ (default: all)
//   onReplace(index, file): if given, tapping a photo replaces it (live
//   posts, which keep both photos)
// Like Buy requests (components/sell/BatchPairCard.jsx): the add spot shows
// which shot to take, and on a phone it offers the camera or the photo
// library; "Take photo" goes straight to the camera.
const MAX_PHOTOS = 2;
const SHOTS = ["Pair, side view", "Box label"];
function PhotoPicker({ photos, onAdd, onDelete, onReplace, canDelete = () => true, busy = false, className = "" }) {
  const room = MAX_PHOTOS - photos.length;
  const camera = useRef(null);
  const pickFiles = (e) => {
    const files = [...(e.target.files || [])].slice(0, room);
    e.target.value = "";
    if (files.length) onAdd(files);
  };
  return (
    <div className={className}>
    <div className="grid grid-cols-2 gap-2 sm:gap-3">
      {photos.map((p, i) => (
        <div key={p.key} className="relative aspect-square overflow-hidden rounded-xl border border-border bg-surface-muted">
          {p.src ? (
            <img src={p.src} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <AuthPhoto url={p.url} className="absolute inset-0 h-full w-full" />
          )}
          {(i === 0 || onReplace) && (
            <span className="absolute bottom-2 left-2 rounded-full bg-bg/80 px-2 py-0.5 text-[11px] text-text">
              {[i === 0 && "Main", onReplace && (busy ? "Uploading…" : "Tap to replace")].filter(Boolean).join(" · ")}
            </span>
          )}
          {onReplace && !busy && (
            <label className="absolute inset-0 cursor-pointer" aria-label={`Replace photo ${i + 1}`}>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onReplace(i, file);
                }}
              />
            </label>
          )}
          {canDelete(i) && !busy && (
            <button
              type="button"
              onClick={() => onDelete(i)}
              aria-label={`Delete photo ${i + 1}`}
              title="Delete photo"
              className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-bg/80 text-text transition-colors hover:text-danger"
            >
              <LuX size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {room > 0 && (
        <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-muted px-2 text-center text-xs text-text-muted transition-colors hover:border-text-muted">
          <LuCamera size={22} aria-hidden="true" />
          {busy ? "Uploading…" : SHOTS[photos.length]}
          {!busy && <span className="text-[11px]">{photos.length ? "Photo 2 of 2" : "Add 2 photos"}</span>}
          <input type="file" accept="image/*" multiple disabled={busy} className="sr-only" onChange={pickFiles} />
        </label>
      )}
    </div>
    {room > 0 && !busy && (
      <>
        <button
          type="button"
          onClick={() => camera.current?.click()}
          className="mt-2 flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm text-text transition-colors hover:bg-surface-muted"
        >
          <LuCamera size={16} aria-hidden="true" /> Take photo
        </button>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={pickFiles} />
      </>
    )}
    </div>
  );
}

// A row of choices (one picked), e.g. Brand new | Pre-owned
function Choice({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1 text-xs text-text-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={value === o.key}
            onClick={() => onChange(o.key)}
            className={`rounded-xl border px-3 py-2 text-sm transition-colors ${
              value === o.key ? "border-text bg-surface-muted text-text" : "border-border text-text-muted hover:text-text"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// The form for a new post
function NewPost({ onPosted }) {
  // The shoe, picked from StockX (its name is the title)
  const [shoe, setShoe] = useState(null);
  const [size, setSize] = useState("");
  // Nothing picked at first: every field has to be filled in
  const [condition, setCondition] = useState("");
  const [box, setBox] = useState("");
  // Chosen photos, in order (the first is the main one): [{ key, file, src }]
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addPhotos = (files) => {
    setError("");
    setChosen((list) => [...list, ...files.map((file) => ({ key: crypto.randomUUID(), file, src: URL.createObjectURL(file) }))].slice(0, MAX_PHOTOS));
  };
  const deletePhoto = (index) =>
    setChosen((list) => {
      URL.revokeObjectURL(list[index].src);
      return list.filter((_, i) => i !== index);
    });

  const submit = async (e) => {
    e.preventDefault();
    if (chosen.length < MAX_PHOTOS) return setError("Add both photos");
    if (!shoe) return setError("Pick the shoe from the StockX search");
    if (!size.trim()) return setError("Add the size");
    if (!condition) return setError("Choose brand new or pre-owned");
    if (!box) return setError("Choose the box condition");
    setBusy(true);
    setError("");
    let listing = null;
    try {
      listing = (await api.post("/bulk/store/listings", { ...shoe, size, condition, box })).data.data;
      for (const [i, photo] of chosen.entries()) {
        const blob = await resizePhoto(photo.file);
        await api.post(`/bulk/store/listings/${listing.id}/photos/${i + 1}`, blob, { headers: { "Content-Type": "image/jpeg" } });
      }
      await api.post(`/bulk/store/listings/${listing.id}/post`);
      chosen.forEach((p) => URL.revokeObjectURL(p.src));
      setShoe(null);
      setSize("");
      setCondition("");
      setBox("");
      setChosen([]);
      showToast({ message: "Posted to your bulk buyers" });
      onPosted();
    } catch (err) {
      setError(errorOf(err, "Couldn't post that. Try again."));
      // A half-made post is kept as a draft to finish from the list
      if (listing) onPosted();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <p className="mb-3 text-sm font-medium">New post</p>
      <PhotoPicker photos={chosen} onAdd={addPhotos} onDelete={deletePhoto} busy={busy} className="mb-4 max-w-md" />
      <label htmlFor="bulk-title" className="mb-1 block text-xs text-text-muted">
        Shoe
      </label>
      <div className="mb-4">
        <StockxShoePicker
          id="bulk-title"
          value={shoe}
          onChange={(v) => {
            setShoe(v);
            setError("");
          }}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div>
          <label htmlFor="bulk-size" className="mb-1 block text-xs text-text-muted">
            Size
          </label>
          <input
            id="bulk-size"
            value={size}
            maxLength={40}
            onChange={(e) => {
              setSize(e.target.value);
              setError("");
            }}
            placeholder="10"
            className="w-28 rounded-xl border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-text-muted"
          />
        </div>
        <Choice label="Condition" options={CONDITIONS} value={condition} onChange={(v) => { setCondition(v); setError(""); }} />
        <Choice label="Box" options={BOXES} value={box} onChange={(v) => { setBox(v); setError(""); }} />
      </div>
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary rounded-xl px-5 py-2.5 text-sm font-medium disabled:opacity-60">
        {busy ? "Posting…" : "Post to buyers"}
      </button>
    </form>
  );
}

function StatusChip({ status }) {
  const label = { draft: "Draft", open: "Open", sold: "Accepted" }[status] || status;
  const tone =
    status === "sold" ? "bg-live/15 text-live" : status === "open" ? "bg-surface-muted text-text" : "border border-border text-text-muted";
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}

// A post's title, size, condition and box, changed in place (all required)
function EditDetails({ listing, onDone, onCancel }) {
  const [form, setForm] = useState({ size: listing.size || "", condition: listing.condition, box: listing.box });
  // Older posts weren't matched on StockX yet: they start with the search
  const [shoe, setShoe] = useState(
    listing.stockx_product_id
      ? { title: listing.title, style_code: listing.style_code, stockx_product_id: listing.stockx_product_id, stockx_url_key: listing.stockx_url_key }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError("");
  };

  const save = async (e) => {
    e.preventDefault();
    if (!shoe) return setError("Pick the shoe from the StockX search");
    if (!form.size.trim()) return setError("Add the size");
    setBusy(true);
    try {
      await api.put(`/bulk/store/listings/${listing.id}`, { ...shoe, ...form });
      showToast({ message: "Post updated" });
      onDone();
    } catch (err) {
      setError(errorOf(err, "Couldn't save that post"));
      setBusy(false);
    }
  };

  const field = "rounded-xl border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-text-muted";
  return (
    <form onSubmit={save} className="mb-3 flex flex-col gap-3">
      <StockxShoePicker
        value={shoe}
        onChange={(v) => {
          setShoe(v);
          setError("");
        }}
      />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <p className="mb-1 text-xs text-text-muted">Size</p>
          <input value={form.size} maxLength={40} onChange={(e) => set("size")(e.target.value)} aria-label="Size" placeholder="10" className={`w-28 ${field}`} />
        </div>
        <Choice label="Condition" options={CONDITIONS} value={form.condition} onChange={set("condition")} />
        <Choice label="Box" options={BOXES} value={form.box} onChange={set("box")} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-xl border border-border px-3 py-2 text-sm text-text-muted hover:text-text">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// One post with its photos and offers
function PostCard({ listing, onChange }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const run = async (key, fn, done) => {
    setBusy(key);
    setError("");
    try {
      await fn();
      if (done) showToast({ message: done });
      onChange();
    } catch (err) {
      setError(errorOf(err, "Something went wrong. Try again."));
    } finally {
      setBusy("");
    }
  };

  // Saved photos in order (slot 1 is the main one)
  const saved = [...listing.photos].sort((a, b) => a.slot - b.slot).map((p) => ({ key: p.id, url: p.url, slot: p.slot }));
  // New photos go into the free slots, in order
  const addPhotos = (files) =>
    run("photos", async () => {
      const free = [1, 2].filter((slot) => !saved.some((p) => p.slot === slot));
      for (const [i, file] of files.slice(0, free.length).entries()) {
        const blob = await resizePhoto(file);
        await api.post(`/bulk/store/listings/${listing.id}/photos/${free[i]}`, blob, { headers: { "Content-Type": "image/jpeg" } });
      }
    });
  // Drafts: delete (the other photo becomes the main one, server side).
  // Posted pairs keep both photos; tapping one replaces it.
  const live = listing.status === "open";
  const replacePhoto = (index, file) =>
    run("photos", async () => {
      const blob = await resizePhoto(file);
      await api.post(`/bulk/store/listings/${listing.id}/photos/${saved[index].slot}`, blob, { headers: { "Content-Type": "image/jpeg" } });
    }, "Photo replaced");
  const deletePhoto = (index) => {
    if (!window.confirm(index === 0 && saved.length > 1 ? "Delete the main photo? The other one becomes the main photo." : "Delete this photo?")) return;
    run("photos", () => api.delete(`/bulk/store/listings/${listing.id}/photos/${saved[index].slot}`), "Photo deleted");
  };

  const accept = (offer) => {
    if (!window.confirm(`Accept ${offer.buyer.name}'s offer of ${money(offer.amount)}? The post closes and they'll get an email.`)) return;
    run(`accept${offer.id}`, () => api.post(`/bulk/store/listings/${listing.id}/accept`, { offer_id: offer.id }), "Offer accepted");
  };
  const remove = () => {
    const ask = listing.status === "draft" ? "Remove this draft?" : "Remove this post? Buyers stop seeing it and its offers are deleted.";
    if (!window.confirm(ask)) return;
    run("remove", () => api.post(`/bulk/store/listings/${listing.id}/remove`), "Post removed");
  };

  const editable = listing.status === "draft" || listing.status === "open";
  // A post with no size or StockX match (made before they were asked for)
  // is hidden from buyers until it has them, so it opens ready to fill in
  const missingSize = editable && (!listing.size || !listing.stockx_product_id);
  const [editing, setEditing] = useState(missingSize);
  const winner = listing.offers.find((o) => o.id === listing.accepted_offer_id);

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row">
        {editable ? (
          <PhotoPicker
            photos={saved}
            onAdd={addPhotos}
            onDelete={deletePhoto}
            onReplace={live ? replacePhoto : undefined}
            canDelete={() => !live}
            busy={busy === "photos"}
            className="w-full max-w-[16rem] shrink-0"
          />
        ) : (
          <div className="grid w-full max-w-[16rem] shrink-0 grid-cols-2 gap-2">
            {saved.map((p) => (
              <AuthPhoto key={p.key} url={p.url} className="aspect-square w-full rounded-xl" />
            ))}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <StatusChip status={listing.status} />
            <span className="text-xs text-text-muted">
              {listing.status === "sold"
                ? `Accepted ${dateOf(listing.sold_at)}`
                : listing.status === "open"
                  ? `Posted ${dateOf(listing.posted_at)}`
                  : "Not posted yet"}
            </span>
          </div>
          {missingSize && (
            <p className="mb-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              {!listing.stockx_product_id ? "Pick the shoe from StockX" : "Add the size"}
              {!listing.stockx_product_id && !listing.size ? " and add the size" : ""}.{" "}
              {listing.status === "open" ? "Buyers can't see this post until then." : "It can't be posted until then."}
            </p>
          )}
          {editing ? (
            <EditDetails
              listing={listing}
              onCancel={missingSize ? undefined : () => setEditing(false)}
              onDone={() => {
                setEditing(false);
                onChange();
              }}
            />
          ) : (
            <>
              <p className="font-medium">{listing.title}</p>
              <p className="text-sm text-text-muted">{detailsLine(listing) || "Add the size, condition and box"}</p>
              <MarketLink post={listing} className="mt-1 mb-3" />
            </>
          )}

          {listing.status === "sold" && winner && (
            <p className="mb-3 text-sm">
              Accepted <span className="font-semibold">{money(winner.amount)}</span> from {winner.buyer.name}
              {winner.buyer.email && winner.buyer.email !== winner.buyer.name && <span className="text-text-muted"> · {winner.buyer.email}</span>}
            </p>
          )}

          {listing.status === "open" && (
            <>
              <p className="mb-1 text-xs text-text-muted">
                {listing.offers.length} of {listing.buyer_count} {listing.buyer_count === 1 ? "buyer" : "buyers"} offered
              </p>
              {listing.offers.length === 0 ? (
                <p className="py-2 text-sm text-text-muted">No offers yet</p>
              ) : (
                <ol className="divide-y divide-border border-y border-border">
                  {listing.offers.map((o, i) => (
                    <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                      <span className="w-5 text-text-muted">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {o.buyer.name}
                        {!o.buyer.active && <span className="text-text-muted"> (no longer a buyer)</span>}
                      </span>
                      <span className={i === 0 ? "font-semibold" : ""}>{money(o.amount)}</span>
                      <button
                        type="button"
                        onClick={() => accept(o)}
                        disabled={!!busy}
                        className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-surface-muted disabled:opacity-60"
                      >
                        <LuCheck size={14} aria-hidden="true" /> Accept
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}

          {error && <p className="mt-3 text-sm text-danger">{error}</p>}

          {editable && (
            <div className="mt-4 flex flex-wrap gap-2">
              {listing.status === "draft" && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => run("post", () => api.post(`/bulk/store/listings/${listing.id}/post`), "Posted to your bulk buyers")}
                  className="btn-primary rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-60"
                >
                  Post to buyers
                </button>
              )}
              {!editing && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => setEditing(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm text-text hover:bg-surface-muted disabled:opacity-60"
                >
                  <LuPencil size={14} aria-hidden="true" /> Edit details
                </button>
              )}
              <button
                type="button"
                disabled={!!busy}
                onClick={remove}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm text-text-muted hover:text-danger disabled:opacity-60"
              >
                <LuTrash2 size={14} aria-hidden="true" /> Remove
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Posts() {
  const [listings, setListings] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api
      .get("/bulk/store/listings")
      .then((res) => setListings(res.data.data))
      .catch((err) => setError(errorOf(err, "Couldn't load your posts")));
  }, []);
  useEffect(load, [load]);

  const groups = [
    { key: "open", label: "Open" },
    { key: "draft", label: "Drafts" },
    { key: "sold", label: "Accepted" },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <NewPost onPosted={load} />
      {error && <p className="text-sm text-danger">{error}</p>}
      {!listings && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {listings?.length === 0 && <p className="text-sm text-text-muted">Your posts and their offers show up here.</p>}
      {listings &&
        groups.map((g) => {
          const rows = listings.filter((l) => l.status === g.key);
          if (!rows.length) return null;
          return (
            <section key={g.key}>
              <h2 className="mb-3 text-sm font-medium text-text-muted">
                {g.label} · {rows.length}
              </h2>
              <div className="flex flex-col gap-3">
                {rows.map((l) => (
                  <PostCard key={l.id} listing={l} onChange={load} />
                ))}
              </div>
            </section>
          );
        })}
    </div>
  );
}

function Buyers() {
  const [buyers, setBuyers] = useState(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api
      .get("/bulk/store/buyers")
      .then((res) => setBuyers(res.data.data))
      .catch((err) => setError(errorOf(err, "Couldn't load your buyers")));
  }, []);
  useEffect(load, [load]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/bulk/store/buyers", { email });
      setEmail("");
      showToast({ message: "Bulk buyer added" });
      load();
    } catch (err) {
      setError(errorOf(err, "Couldn't add that buyer"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b) => {
    if (!window.confirm(`Remove ${b.name || b.email} as a bulk buyer? They stop seeing your posts right away.`)) return;
    try {
      await api.delete(`/bulk/store/buyers/${b.id}`);
      showToast({ message: "Bulk buyer removed" });
      load();
    } catch (err) {
      setError(errorOf(err, "Couldn't remove that buyer"));
    }
  };

  return (
    <div className="max-w-xl">
      <p className="mb-4 text-sm text-text-muted">
        Only these shoppers see your posts and can make offers. They sign up on your store site first, then you add them here by email.
      </p>
      <form onSubmit={add} className="mb-5 flex gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError("");
          }}
          placeholder="buyer@company.com"
          aria-label="Buyer's email"
          className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-sm outline-none focus:border-text-muted"
        />
        <button type="submit" disabled={busy || !email.trim()} className="btn-primary flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-60">
          <LuUserPlus size={16} aria-hidden="true" /> Add buyer
        </button>
      </form>
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {!buyers ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : buyers.length === 0 ? (
        <p className="text-sm text-text-muted">No bulk buyers yet</p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {buyers.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{b.name || b.email}</p>
                {b.name && <p className="truncate text-xs text-text-muted">{b.email}</p>}
              </div>
              <button type="button" onClick={() => remove(b)} aria-label={`Remove ${b.name || b.email}`} className="rounded-lg p-1.5 text-text-muted hover:text-danger">
                <LuX size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function BulkOffersPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "posts";

  return (
    <div className="flex min-h-screen w-full flex-col bg-bg text-text md:flex-row">
      <MerchantSidebar />
      <div className="min-w-0 flex-1 overflow-auto p-4 sm:p-6">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <LuGavel size={18} className="text-text" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold">Bulk offers</h1>
            <p className="text-sm text-text-muted">Post pairs for your bulk buyers. They send blind offers; you pick one.</p>
          </div>
        </div>

        <div className="mb-5 flex gap-2" role="tablist" aria-label="Bulk offers">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setParams({ tab: t.key }, { replace: true })}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                tab === t.key ? "border-primary bg-primary text-primary-text" : "border-border text-text hover:bg-text/5"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "buyers" ? <Buyers /> : <Posts />}
      </div>
    </div>
  );
}

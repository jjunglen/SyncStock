import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuX, LuSearch, LuShoppingBag, LuMousePointerClick, LuUserPlus, LuInstagram, LuMail } from "react-icons/lu";
import api from "../../lib/api.js";
import { sign } from "../../lib/currency.js";

// Recent activity on the merchant dashboard (MerchantOverview.jsx): the
// latest sales, clicks and new shoppers, and "View all", a pop-up with
// every one, a search by product, and filters (GET /api/analytics/activity).

const money = (n) => `${sign()}${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 0 : 2 })}`;
const ago = (at) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(at)) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};
const fullDate = (at) =>
  new Date(at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const KINDS = {
  sale: { icon: LuShoppingBag, label: "Sale" },
  click: { icon: LuMousePointerClick, label: "Click" },
  shopper: { icon: LuUserPlus, label: "New shopper" },
};
const clickFrom = { email: "from an alert email", story: "from an Instagram story", cart: "added to cart in SyncStock", buy_now: "Buy now in SyncStock" };
const joinedFrom = (src) =>
  src === "shopify_banner" || src === "shopify_floating" ? "Joined from your website" : src === "instore" ? "Signed up in store (QR sign)" : "Joined SyncStock";

// One event: icon, what happened, how long ago (full date on hover)
function ActivityRow({ a }) {
  const kind = KINDS[a.kind] || KINDS.click;
  const Icon = a.kind === "click" && a.channel === "story" ? LuInstagram : a.kind === "click" && a.channel === "email" ? LuMail : kind.icon;
  const text =
    a.kind === "sale"
      ? `${a.label} · ${money(a.amount)}`
      : a.kind === "click"
        ? `${a.label || "A shoe"} ${clickFrom[a.channel] || ""}`
        : joinedFrom(a.channel);
  return (
    <li className="flex items-center gap-3 border-b border-border px-2 py-2.5 last:border-0 even:bg-surface-muted/50">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-muted ${a.kind === "sale" ? "text-live" : "text-text-muted"}`}>
        <Icon size={13} aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 break-words leading-snug">
        <span className="font-medium">{kind.label}</span> <span className="text-text-muted">{text}</span>
      </p>
      <time dateTime={a.at} title={fullDate(a.at)} className="w-9 shrink-0 text-right text-xs tabular-nums text-text-muted">
        {ago(a.at)}
      </time>
    </li>
  );
}

const FILTERS = [
  ["", "All"],
  ["sale", "Sales"],
  ["click", "Clicks"],
  ["shopper", "New shoppers"],
];
const CHANNELS = [
  ["", "Every channel"],
  ["email", "Alert emails"],
  ["story", "Instagram stories"],
  ["syncstock", "In SyncStock"],
];

function Chip({ on, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        on ? "border-primary bg-primary text-primary-text" : "border-border text-text-muted hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

// Every event, newest first: search by product, filter by kind (and a
// click's channel), more as you go
function ActivityModal({ onClose }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [channel, setChannel] = useState("");
  const [rows, setRows] = useState([]);
  const [next, setNext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Page behind stays put; Escape closes
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const query = (before) => {
    const params = new URLSearchParams({ limit: "40" });
    if (kind) params.set("kind", kind);
    if (kind === "click" && channel) params.set("channel", channel);
    if (q.trim()) params.set("q", q.trim());
    if (before) params.set("before", before);
    return api.get(`/analytics/activity?${params.toString()}`);
  };

  // A new search or filter starts over (after a short pause in typing)
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      query(null)
        .then((res) => {
          if (!active) return;
          setRows(res.data.data.rows);
          setNext(res.data.data.next);
          setFailed(false);
        })
        .catch(() => active && setFailed(true))
        .finally(() => active && setLoading(false));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // query reads q, kind and channel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind, channel]);

  const loadMore = () => {
    if (!next || loading) return;
    setLoading(true);
    query(next)
      .then((res) => {
        setRows((r) => [...r, ...res.data.data.rows]);
        setNext(res.data.data.next);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  return createPortal(
    <div className="pop-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="all-activity-title"
        className="pop-panel flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface shadow-2xl sm:max-h-[85vh] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 id="all-activity-title" className="text-base font-semibold">
              All activity
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">Every sale, click and new shopper, newest first</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-text-muted hover:bg-surface-muted hover:text-text">
            <LuX size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 border-b border-border p-4">
          <div className="relative">
            <LuSearch size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              maxLength={60}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by product, like Jordan 4"
              aria-label="Search activity by product"
              className="w-full rounded-lg border border-border bg-bg py-2 pr-9 pl-9 text-sm outline-none focus:border-text-muted"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center text-text-muted hover:text-text"
              >
                <LuX size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([v, l]) => (
              <Chip
                key={l}
                on={kind === v}
                onClick={() => {
                  setKind(v);
                  if (v !== "click") setChannel("");
                }}
              >
                {l}
              </Chip>
            ))}
          </div>
          {kind === "click" && (
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map(([v, l]) => (
                <Chip key={l} on={channel === v} onClick={() => setChannel(v)}>
                  {l}
                </Chip>
              ))}
            </div>
          )}
          {q.trim() && kind !== "click" && kind !== "sale" && <p className="text-xs text-text-muted">Searching sales and clicks by product.</p>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
          {failed && <p className="p-4 text-sm text-danger">Activity didn't load. Try again.</p>}
          {!failed && !loading && rows.length === 0 && <p className="p-4 text-sm text-text-muted">Nothing matches. Try another product or filter.</p>}
          <ul className={`text-sm transition-opacity ${loading && rows.length ? "opacity-60" : ""}`}>
            {rows.map((a, i) => (
              <ActivityRow key={`${a.kind}-${a.at}-${i}`} a={a} />
            ))}
          </ul>
          {next && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={loadMore}
                disabled={loading}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:border-text-muted disabled:opacity-60"
              >
                {loading ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
          {loading && !rows.length && !failed && <p className="p-4 text-sm text-text-muted">Loading…</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function RecentActivity({ activity }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Recent activity</h3>
          <p className="mt-0.5 text-xs text-text-muted">Sales, clicks and new shoppers</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-text-muted"
        >
          View all
        </button>
      </div>
      {!activity ? null : activity.length ? (
        <ul className="-mx-2 mt-3 flex flex-col text-sm">
          {activity.map((a, i) => (
            <ActivityRow key={`${a.kind}-${a.at}-${i}`} a={a} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-text-muted">Nothing yet. Sales, clicks and new shoppers show up here.</p>
      )}
      {open && <ActivityModal onClose={() => setOpen(false)} />}
    </div>
  );
}

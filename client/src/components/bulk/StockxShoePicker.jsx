import { useEffect, useState } from "react";
import { LuLock, LuSearch } from "react-icons/lu";
import Spinner from "../ui/Spinner.jsx";
import api from "../../lib/api.js";

// Bulk offers (merchant): the post's title is picked from a StockX search,
// which locks in the shoe's name, SKU and StockX page (the buyers see the
// SKU and what it goes for there). "Change" unlocks it to search again.
//   value: { title, style_code, stockx_product_id, stockx_url_key,
//            image_url } or null; onChange(value or null)
export default function StockxShoePicker({ value, onChange, id }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState("");

  // Searches after a short pause in typing (StockX's limit is shared)
  useEffect(() => {
    const q = query.trim();
    if (value || q.length < 2) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setFailed("");
      try {
        const res = await api.get(`/stockx/search?q=${encodeURIComponent(q.slice(0, 80))}`);
        if (active) setResults(res.data.data || []);
      } catch (err) {
        if (active) {
          setResults([]);
          setFailed(err.response?.data?.message || "StockX search isn't working right now. Try again.");
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, value]);

  // Results only for a search long enough (older ones are hidden, not cleared)
  const shown = value || query.trim().length < 2 ? [] : results;

  if (value?.stockx_product_id) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-bg p-2.5">
        {value.image_url ? (
          <img src={value.image_url} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain" />
        ) : (
          <div className="h-12 w-12 shrink-0 rounded-lg bg-surface-muted" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.title}</p>
          <p className="flex items-center gap-1 text-xs text-text-muted">
            <LuLock size={11} aria-hidden="true" /> {value.style_code ? `SKU ${value.style_code}` : "Matched on StockX"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setQuery(value.title);
            onChange(null);
          }}
          className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs text-text-muted hover:text-text"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <LuSearch size={15} className="pointer-events-none absolute top-3 left-3 text-text-muted" aria-hidden="true" />
      <input
        id={id}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search StockX: Jordan 4 Black Cat, or a SKU"
        autoComplete="off"
        className="w-full rounded-xl border border-border bg-bg py-2.5 pr-9 pl-9 text-sm outline-none focus:border-text-muted"
      />
      {searching && (
        <span className="absolute top-2.5 right-3">
          <Spinner size={16} />
        </span>
      )}
      {failed && <p className="mt-1.5 text-xs text-danger">{failed}</p>}
      {shown.length > 0 && (
        <ul className="mt-1.5 max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface" role="listbox" aria-label="StockX results">
          {shown.map((r) => (
            <li key={r.productId}>
              <button
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  onChange({
                    title: r.title,
                    style_code: r.styleId || null,
                    stockx_product_id: r.productId,
                    stockx_url_key: r.urlKey,
                    image_url: r.image_url || null,
                  });
                  setResults([]);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-muted"
              >
                {r.image_url ? (
                  <img src={r.image_url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-md bg-white object-contain" />
                ) : (
                  <div className="h-10 w-10 shrink-0 rounded-md bg-surface-muted" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm">{r.title}</span>
                  {r.styleId && <span className="block text-xs text-text-muted">SKU {r.styleId}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!searching && !failed && query.trim().length >= 2 && shown.length === 0 && (
        <p className="mt-1.5 text-xs text-text-muted">Keep typing, or try the SKU.</p>
      )}
    </div>
  );
}

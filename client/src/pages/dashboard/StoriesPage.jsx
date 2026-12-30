import { useCallback, useEffect, useRef, useState } from "react";
import { LuCheck, LuChevronDown, LuInstagram, LuSearch, LuSettings, LuSlidersHorizontal, LuX } from "react-icons/lu";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import StorySettings from "../../components/dashboard/StorySettings.jsx";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import api from "../../lib/api.js";
import { categoryLabel } from "../../lib/categories.js";
import { useQrCode } from "../../lib/qrCode.js";
import { IN_SHOPIFY_ADMIN } from "../../lib/shopifyAdmin.js";

// /stories — Instagram stories. Pick items already in stock and make a
// batch, or post the new arrivals. Posting happens on a page of its own
// (server routes/stories.routes.js), which works without signing in, so a
// batch made on a computer opens on the merchant's phone from a code.

const stories = (n) => `${n} ${n === 1 ? "story" : "stories"}`;
const onPhone = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

const age = (since) => {
  const days = Math.floor((Date.now() - new Date(since)) / 86400000);
  return days < 1 ? "Added today" : days === 1 ? "Added yesterday" : `In stock ${days} days`;
};

// The batch is kept while this tab is open: posting leaves the page
const KEY = "syncstock_story_batch";
const savedBatch = () => {
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

// One item's story, small, as it will be posted
// (asked for as it comes near the screen: a batch can be 100)
function StoryPicture({ item, look }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "300px" });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return undefined;
    let url = null;
    let active = true;
    api
      .get(`/store/stories/picture/${item.product_id}`, { responseType: "blob" })
      .then((res) => {
        if (!active) return;
        url = URL.createObjectURL(res.data);
        setSrc(url);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.product_id, look, near]);
  return (
    <span ref={box} className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-lg border border-border bg-text/5 text-text-muted">
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : failed ? (
        <span className="px-2 text-center text-xs">No picture. It may have sold.</span>
      ) : (
        <Spinner size={16} />
      )}
    </span>
  );
}

function PostLink({ made, onClose }) {
  const code = useQrCode(made.url, "L");
  return (
    <div className="border-t border-border pt-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{stories(made.count)} ready</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center text-text-muted hover:text-text">
          <LuX size={18} />
        </button>
      </div>
      {made.sold > 0 && (
        <p className="mb-2 text-sm text-text-muted">{made.sold} just sold and {made.sold === 1 ? "was" : "were"} left out.</p>
      )}
      <p className="text-sm text-text-muted">Scan with your phone's camera to post them from there.</p>
      {code && <img src={code} alt="Code that opens this batch on your phone" className="my-4 w-full max-w-80 rounded-lg bg-white p-3" />}
      <Button href={made.url} target="_blank" rel="noopener" variant="secondary" className="min-h-11">Open it here</Button>
      <p className="mt-3 text-xs text-text-muted">The link works for 7 days.</p>
    </div>
  );
}

function NewArrivals() {
  const [days, setDays] = useState(1);
  const [found, setFound] = useState(null); // { days, count, items, url } or { days, error }
  const [showCode, setShowCode] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .get("/store/stories/arrivals", { params: { days } })
      .then((res) => active && setFound({ days, ...res.data.data }))
      .catch(() => active && setFound({ days, error: true }));
    return () => {
      active = false;
    };
  }, [days]);
  const data = found?.days === days ? found : null;

  return (
    <section className="max-w-2xl rounded-xl border border-border bg-surface p-4 sm:p-6">
      <h2 className="font-semibold">New arrivals</h2>
      <p className="mb-4 text-sm text-text-muted">A story for each new item, the same ones that get emailed.</p>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="How far back">
        {[[1, "Last 24 hours"], [3, "3 days"], [7, "7 days"]].map(([value, label]) => (
          <Chip key={value} on={days === value} onClick={() => { setDays(value); setShowCode(false); }}>{label}</Chip>
        ))}
      </div>
      {!data ? (
        <Spinner size={20} />
      ) : data.error ? (
        <p role="alert" className="text-sm text-danger">Couldn't load your new arrivals. Try again.</p>
      ) : !data.count ? (
        <p className="text-sm text-text-muted">Nothing new in this time.</p>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            {data.items.map((item) => (
              <img key={item.product_id} src={item.image_url} alt={item.name} title={item.name} loading="lazy" className="h-16 w-16 rounded-lg bg-white object-contain" />
            ))}
            {data.count > data.items.length && (
              <span className="flex h-16 min-w-16 items-center justify-center rounded-lg border border-border px-2 text-sm text-text-muted">
                +{data.count - data.items.length}
              </span>
            )}
          </div>
          {showCode ? (
            <PostLink made={data} onClose={() => setShowCode(false)} />
          ) : (
            <Button
              className="min-h-11"
              onClick={() => (onPhone() && !IN_SHOPIFY_ADMIN ? window.location.assign(data.url) : setShowCode(true))}
            >
              Post {stories(data.count)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function Chip({ on, children, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`min-h-11 rounded-full border px-4 text-sm transition-colors ${on ? "border-primary bg-primary font-medium text-primary-text" : "border-border text-text-muted hover:border-text/20 hover:text-text"}`}
      {...props}
    >
      {children}
    </button>
  );
}

const NO_FILTERS = { category: "", condition: "", brand: "", model: "", size: "", days: "" };

// options: [[value, label]]. The first is "no filter".
function Select({ label, value, options, onChange }) {
  // One picked earlier stays in its list when nothing matches it any more
  const all = value && !options.some(([v]) => v === value) ? [...options, [value, value]] : options;
  return (
    <span className="relative block min-w-0">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-11 w-full appearance-none truncate rounded-lg border bg-bg pl-3 pr-9 text-base outline-none focus-visible:border-text/40 sm:text-sm ${value ? "border-text/40 font-medium text-text" : "border-border text-text-muted"}`}
      >
        {all.map(([v, text]) => <option key={v} value={v} className="bg-surface text-text">{text}</option>)}
      </select>
      <LuChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
    </span>
  );
}

function Picker({ look, categories, otherName }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState({ q: "", sort: "", ...NO_FILTERS });
  const [showFilters, setShowFilters] = useState(false); // phones: folded away until tapped
  const [list, setList] = useState({ items: [], total: 0, more: false, page: 0, max: 100, options: { brands: [], models: [], sizes: [] } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [batch, setBatch] = useState(savedBatch);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState(null);
  const [note, setNote] = useState("");
  const asked = useRef(0);
  const tray = useRef(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(batch));
    } catch {
      // Storage blocked: the batch just isn't kept
    }
  }, [batch]);

  // Searches after a pause in typing
  useEffect(() => {
    const timer = setTimeout(() => setQuery((old) => (old.q === text.trim() ? old : { ...old, q: text.trim() })), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const load = useCallback((page) => {
    const mine = ++asked.current; // an older, slower answer is ignored
    setLoading(true);
    setError(false);
    api
      .get("/store/stories/inventory", { params: { ...query, page } })
      .then((res) => {
        if (mine !== asked.current) return;
        const data = res.data.data;
        setList((old) => {
          const had = page > 1 ? old.items : [];
          const ids = new Set(had.map((i) => i.product_id));
          return { ...data, items: [...had, ...data.items.filter((i) => !ids.has(i.product_id))] };
        });
      })
      .catch(() => mine === asked.current && setError(true))
      .finally(() => mine === asked.current && setLoading(false));
  }, [query]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the spinner for a new search
  useEffect(() => load(1), [load]);

  const picked = new Set(batch.map((i) => i.product_id));
  const change = (next) => {
    setBatch(next);
    setMade(null);
    setNote("");
  };
  const full = `A batch holds up to ${list.max} stories.`;
  const toggle = (item) => {
    if (picked.has(item.product_id)) return change(batch.filter((i) => i.product_id !== item.product_id));
    if (batch.length >= list.max) return setNote(full);
    change([...batch, item]);
  };
  const addAll = () => {
    // Identical units listed separately would make identical stories
    const key = (i) => `${i.name}|${i.size}|${i.price}`.toLowerCase();
    const have = new Set(batch.map(key));
    const extra = list.items.filter((i) => !picked.has(i.product_id) && !have.has(key(i)) && have.add(key(i)));
    const room = list.max - batch.length;
    change([...batch, ...extra.slice(0, room)]);
    if (extra.length > room) setNote(full);
  };

  const make = async () => {
    setMaking(true);
    setNote("");
    try {
      const res = await api.post("/store/stories/batch", { product_ids: batch.map((i) => i.product_id) });
      if (onPhone() && !IN_SHOPIFY_ADMIN) {
        window.location.assign(res.data.data.url);
      } else {
        setMade(res.data.data);
        // On a narrow window the batch is below the list
        requestAnimationFrame(() => tray.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      }
    } catch (err) {
      setNote(err.response?.data?.message || "Couldn't make your stories. Try again.");
    } finally {
      setMaking(false);
    }
  };

  const makeButton = (
    <Button className="min-h-11" loading={making} disabled={!batch.length} onClick={make}>
      {batch.length ? `Make ${stories(batch.length)}` : "Make stories"}
    </Button>
  );
  const set = (next) => setQuery((old) => ({ ...old, ...next }));
  const counted = (none, list) => [["", none], ...list.map((o) => [o.value, `${o.value} (${o.count})`])];
  const category = query.category || (categories.length === 1 ? categories[0] : "");
  // A new type or brand starts the narrower ones over
  const selects = [
    ["Condition", "condition", [["", "Any condition"], ["brand_new", "Brand new"], ["pre_owned", "Pre-owned"]]],
    ["Brand", "brand", counted("All brands", list.options.brands), { model: "", size: "" }],
    ...(category === "sneakers" ? [["Model", "model", counted("All models", list.options.models), { size: "" }]] : []),
    ["Size", "size", counted("Any size", list.options.sizes)],
    ["Time in stock", "days", [["", "Time in stock"], ["30", "30+ days"], ["60", "60+ days"], ["90", "90+ days"]]],
  ];
  const filtering = Object.keys(NO_FILTERS).filter((name) => query[name]).length;
  const folded = selects.filter(([, name]) => query[name]).length;

  return (
    <>
      <div className="grid items-start gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-0">
        <section aria-label="Your inventory" className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-6">
          <div className="relative">
            <LuSearch size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search by name or size"
              aria-label="Search your inventory"
              className="h-12 w-full rounded-lg border border-border bg-bg pl-11 pr-4 text-base outline-none focus-visible:border-text/40"
            />
          </div>
          {categories.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Type">
              {[["", "All"], ...categories.map((c) => [c, categoryLabel(c, otherName)])].map(([key, label]) => (
                <Chip key={key} on={query.category === key} onClick={() => set({ category: key, brand: "", model: "", size: "" })}>{label}</Chip>
              ))}
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Select
              label="Sort"
              value={query.sort}
              onChange={(sort) => set({ sort })}
              options={[["", "Newest first"], ["oldest", "Oldest first"], ["price_low", "Price: low to high"], ["price_high", "Price: high to low"]]}
            />
            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm sm:hidden"
            >
              <LuSlidersHorizontal size={15} aria-hidden="true" /> Filters{folded > 0 && ` (${folded})`}
            </button>
            {selects.map(([label, name, options, resets]) => (
              <div key={name} className={showFilters ? "" : "hidden sm:block"}>
                <Select label={label} value={query[name]} options={options} onChange={(value) => set({ [name]: value, ...resets })} />
              </div>
            ))}
          </div>
          {filtering > 0 && (
            <button type="button" onClick={() => set(NO_FILTERS)} className="mt-1 min-h-11 text-sm underline underline-offset-2">Reset filters</button>
          )}
          <div className={`flex min-h-11 items-center justify-between gap-3 text-sm text-text-muted ${filtering ? "" : "mt-3"}`}>
            <span role="status">{loading && !list.page ? "" : `${list.total.toLocaleString()} ${list.total === 1 ? "item" : "items"}`}</span>
            <span className="flex gap-5">
              {batch.length > 0 && (
                <button type="button" onClick={() => change([])} className="min-h-11 text-text underline underline-offset-2">Clear all</button>
              )}
              {list.items.length > 0 && (
                <button type="button" onClick={addAll} className="min-h-11 text-text underline underline-offset-2">Add all shown</button>
              )}
            </span>
          </div>
          {error && (
            <p role="alert" className="py-4 text-sm text-danger">
              Couldn't load your inventory.{" "}
              <button type="button" className="min-h-11 underline" onClick={() => load(1)}>Try again</button>
            </p>
          )}
          {!loading && !error && list.items.length === 0 && (
            <p className="py-10 text-center text-sm text-text-muted">
              {query.q || filtering ? "Nothing matches. Try a shorter search or another filter." : "Items in stock with a photo show here."}
            </p>
          )}
          <ul className={loading && list.page && !list.more ? "opacity-60" : ""}>
            {list.items.map((item) => {
              const on = picked.has(item.product_id);
              return (
                <li key={item.product_id} className="border-t border-border">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(item)}
                    className="flex w-full items-center gap-3 rounded-lg py-3 text-left hover:bg-text/[0.03] sm:gap-4 sm:px-2"
                  >
                    <img src={item.image_url} alt="" loading="lazy" width="60" height="60" className="h-15 w-15 shrink-0 rounded-lg bg-white object-contain" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-medium leading-snug">{item.name}</span>
                      {item.size && <span className="block text-sm text-text-muted">{item.size}</span>}
                      <span className="block text-sm text-text-muted">{age(item.since)}</span>
                    </span>
                    <span className="shrink-0 font-semibold">{item.price}</span>
                    <span
                      aria-hidden="true"
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-live bg-live text-[#18181b]" : "border-text/30"}`}
                    >
                      {on && <LuCheck size={15} strokeWidth={3.5} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {/* A button, not more on its own: the batch is under this list on
              a phone or tablet, and has to be reachable */}
          {!error && list.items.length === 0 && loading && <div className="flex justify-center py-8"><Spinner size={20} /></div>}
          {!error && list.items.length > 0 && list.more && (
            <div className="flex flex-col items-center gap-3 border-t border-border pt-5">
              <p className="text-sm text-text-muted">Showing {list.items.length} of {list.total.toLocaleString()}</p>
              <Button variant="secondary" className="min-h-11" loading={loading} onClick={() => load(list.page + 1)}>Load more</Button>
            </div>
          )}
        </section>

        <aside ref={tray} aria-label="Your batch" className="rounded-xl border border-border bg-surface p-4 sm:p-6 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
            <h2 className="font-semibold">Your batch{batch.length > 0 && <span className="font-normal text-text-muted"> · {batch.length}</span>}</h2>
            {batch.length > 0 && (
              <button type="button" onClick={() => change([])} className="min-h-11 text-sm underline underline-offset-2">Clear all</button>
            )}
          </div>
          {made ? (
            <PostLink made={made} onClose={() => setMade(null)} />
          ) : batch.length === 0 ? (
            <p className="rounded-lg border border-dashed border-text/20 px-4 py-8 text-center text-sm text-text-muted">Tick an item to add it.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-3">
              {batch.map((item) => (
                <li key={item.product_id} className="relative">
                  <StoryPicture item={item} look={look} />
                  <button
                    type="button"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => toggle(item)}
                    className="absolute -right-1.5 -top-1.5 flex h-11 w-11 items-center justify-center"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/30 bg-[#18181b] text-white"><LuX size={13} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p role="status" className={`text-sm text-text-muted ${note ? "mt-3" : ""}`}>{note}</p>
          {!made && <div className="mt-4 hidden lg:block">{makeButton}</div>}
        </aside>
      </div>

      {!made && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-border bg-surface px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 lg:hidden">
          <button
            type="button"
            disabled={!batch.length}
            onClick={() => tray.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="min-h-11 text-left text-sm"
          >
            {note || (batch.length ? <span className="underline underline-offset-2">{stories(batch.length)} picked</span> : "None picked yet")}
          </button>
          {makeButton}
        </div>
      )}
    </>
  );
}

export default function StoriesPage() {
  const [tab, setTab] = useState("pick");
  const [look, setLook] = useState(0); // goes up when the look changes
  const [store, setStore] = useState({ categories: [], otherName: null });
  useEffect(() => {
    api
      .get("/store/settings")
      .then((res) => setStore({ categories: res.data.data.enabled_categories, otherName: res.data.data.other_category_name }))
      .catch(() => {}); // only the category filters are missing
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col bg-bg text-text md:flex-row">
      <MerchantSidebar />
      <main className="min-w-0 max-w-6xl flex-1 p-4 sm:p-6">
        <div className="mb-2 flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2"><LuInstagram size={18} className="text-text" /></div>
          <h1 className="font-display text-2xl font-semibold">Stories</h1>
        </div>
        <p className="mb-5 text-sm text-text-muted">Turn items into Instagram stories and post them from your phone.</p>
        <div className="mb-6 flex flex-wrap gap-x-6 border-b border-border" role="group" aria-label="Stories">
          {[["pick", "From inventory"], ["new", "New arrivals"], ["settings", "Settings"]].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className={`-mb-px flex min-h-11 items-center gap-2 border-b-2 text-sm ${tab === key ? "border-text font-semibold" : "border-transparent text-text-muted hover:text-text"}`}
            >
              {key === "settings" && <LuSettings size={15} aria-hidden="true" />}
              {label}
            </button>
          ))}
        </div>
        {/* Kept while the other tabs are open, so a search isn't lost */}
        <div hidden={tab !== "pick"}><Picker look={look} categories={store.categories} otherName={store.otherName} /></div>
        {tab === "new" && <NewArrivals />}
        {tab === "settings" && (
          <section className="max-w-2xl rounded-xl border border-border bg-surface p-4 sm:p-6">
            <StorySettings onLook={() => setLook((n) => n + 1)} />
          </section>
        )}
      </main>
    </div>
  );
}

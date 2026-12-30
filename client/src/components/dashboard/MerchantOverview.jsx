import { useEffect, useMemo, useRef, useState } from "react";
import Link from "./PreviewLink.jsx";
import { LuX, LuImage } from "react-icons/lu";
import RecentActivity from "./RecentActivity.jsx";
import api from "../../lib/api.js";
import { usePreviewMode } from "../../lib/previewMode.js";
import { sign } from "../../lib/currency.js";

// The merchant dashboard's overview (GET /api/analytics/overview): pick a
// range (7, 30 or 90 days) and a number to chart. Each card shows its
// total and the change against the range before it; the chart shows it
// per day with the previous range dashed behind it. Tapping a product in
// Top products narrows everything to that product. Store visits and
// product views are kept 90 days, so there's no longer range.
// sample: (range) => data in the same shape, fetching nothing — the
// landing page's preview (marketing/DashboardPreview.jsx)

const RANGES = [7, 30, 90];
const METRICS = [
  { id: "visitors", label: "Store visitors", productLabel: "Visitors" },
  { id: "views", label: "Product views" },
  { id: "alerts", label: "Alerts sent" },
  { id: "clicks", label: "Shopper clicks" },
  { id: "revenue", label: "Revenue", money: true },
];
const SOURCES = {
  email: { label: "Alert emails", color: "var(--color-live)" },
  buy_now: { label: "Buy now in SyncStock", color: "#7f77dd" },
  cart: { label: "Cart in SyncStock", color: "#1d9e75" },
  story: { label: "Instagram stories", color: "#d4537e" },
  // Sales with no click saved (lib/purchaseLabels.js)
  labsync: { label: "LabSync links", color: "var(--color-text-muted)" },
  other: { label: "SyncStock", color: "var(--color-text-muted)" },
};

const count = (n) => Number(n || 0).toLocaleString();
const money = (n) => `${sign()}${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 0 : 2 })}`;
const short = (n, isMoney) => {
  const v = Number(n || 0);
  const s = v >= 10000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v).toLocaleString();
  return isMoney ? `${sign()}${s}` : s;
};
const dayOf = (iso) => new Date(`${iso}T12:00:00`);
const dateLabel = (iso, long = false) =>
  dayOf(iso).toLocaleDateString(undefined, long ? { weekday: "short", month: "short", day: "numeric" } : { month: "short", day: "numeric" });
const change = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : cur > 0 ? null : 0);

function Delta({ cur, prev }) {
  const d = change(cur, prev);
  if (d === null) return <p className="mt-1 text-xs text-live">New this period</p>;
  const up = d >= 0;
  return (
    <p className={`mt-1 text-xs ${up ? "text-live" : "text-danger"}`}>
      {up ? "▲" : "▼"} {Math.abs(d).toFixed(0)}% <span className="text-text-muted">vs previous</span>
    </p>
  );
}

function Panel({ title, sub, children, className = "" }) {
  return (
    <div className={`min-w-0 rounded-xl border border-border bg-surface p-4 ${className}`}>
      {title && <h2 className="text-sm font-semibold">{title}</h2>}
      {sub && <p className="mt-0.5 text-xs text-text-muted">{sub}</p>}
      {children}
    </div>
  );
}

// The selected number per day (per 3 days on 90D), the previous range dashed
function Chart({ days, range, metric, compare }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(-1);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(Math.max(260, el.getBoundingClientRect().width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bucket = range > 30 ? 3 : 1;
  const { cur, prev, labels } = useMemo(() => {
    const values = days.map((d) => d[metric.id]);
    const n = Math.ceil(range / bucket);
    const c = [];
    const p = [];
    const l = [];
    for (let b = 0; b < n; b++) {
      const end = values.length - (n - 1 - b) * bucket;
      const start = Math.max(values.length - range, end - bucket);
      const sum = (from, to) => values.slice(Math.max(0, from), Math.max(0, to)).reduce((a, x) => a + x, 0);
      c.push(sum(start, end));
      p.push(sum(start - range, end - range));
      l.push(days[end - 1]?.day);
    }
    return { cur: c, prev: p, labels: l };
  }, [days, range, metric.id, bucket]);

  const H = 230;
  const pl = 44;
  const pr = 10;
  const pt = 12;
  const pb = 24;
  const iw = width - pl - pr;
  const ih = H - pt - pb;
  const n = cur.length;
  const top = Math.max(1, ...cur, ...(compare ? prev : [])) * 1.1;
  const X = (i) => pl + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const Y = (v) => pt + ih - (v / top) * ih;
  const path = (vals) => vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top);
  const xTicks = Math.min(width < 480 ? 3 : 5, n);

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - pl) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const d = hover >= 0 ? change(cur[hover], prev[hover]) : 0;

  return (
    <div ref={wrap} className="relative mt-3">
      <svg width={width} height={H} className="block touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setHover(-1)}>
        {ticks.map((t, k) => (
          <g key={k}>
            <line x1={pl} x2={width - pr} y1={Y(t)} y2={Y(t)} stroke="var(--color-border)" strokeDasharray={k ? "2 4" : undefined} />
            <text x={pl - 6} y={Y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-text-muted)">
              {short(t, metric.money)}
            </text>
          </g>
        ))}
        {Array.from({ length: xTicks }, (_, k) => {
          const i = Math.round((k / Math.max(1, xTicks - 1)) * (n - 1));
          return (
            <text key={k} x={X(i)} y={H - 6} fontSize="10" fill="var(--color-text-muted)" textAnchor={k === 0 ? "start" : k === xTicks - 1 ? "end" : "middle"}>
              {i === n - 1 ? "Today" : labels[i] ? dateLabel(labels[i]) : ""}
            </text>
          );
        })}
        {compare && <path d={path(prev)} fill="none" stroke="var(--color-text-muted)" strokeWidth="1.3" strokeDasharray="4 4" opacity="0.7" />}
        <path d={`${path(cur)} L${X(n - 1)} ${pt + ih} L${X(0)} ${pt + ih}Z`} fill="var(--color-live)" opacity="0.14" />
        <path d={path(cur)} fill="none" stroke="var(--color-live)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(n - 1)} cy={Y(cur[n - 1])} r="3.5" fill="var(--color-live)" />
        {hover >= 0 && (
          <g>
            <line x1={X(hover)} x2={X(hover)} y1={pt} y2={pt + ih} stroke="var(--color-text-muted)" opacity="0.5" />
            {compare && <circle cx={X(hover)} cy={Y(prev[hover])} r="3" fill="var(--color-surface)" stroke="var(--color-text-muted)" strokeWidth="1.5" />}
            <circle cx={X(hover)} cy={Y(cur[hover])} r="4.5" fill="var(--color-surface)" stroke="var(--color-live)" strokeWidth="2.2" />
          </g>
        )}
      </svg>
      {hover >= 0 && (
        <div
          className="pointer-events-none absolute top-1 w-44 rounded-lg border border-border bg-surface p-2.5 text-xs shadow-lg"
          style={{ left: X(hover) > width * 0.6 ? X(hover) - 188 : X(hover) + 12 }}
        >
          <p className="text-text-muted">
            {labels[hover] ? (bucket > 1 ? `3 days to ${dateLabel(labels[hover])}` : dateLabel(labels[hover], true)) : ""}
          </p>
          <p className="mt-1 flex justify-between gap-2">
            <span>This period</span>
            <span className="font-semibold">{metric.money ? money(cur[hover]) : count(cur[hover])}</span>
          </p>
          {compare && (
            <>
              <p className="flex justify-between gap-2 text-text-muted">
                <span>Previous</span>
                <span>{metric.money ? money(prev[hover]) : count(prev[hover])}</span>
              </p>
              {d !== null && (
                <p className={`mt-1 font-medium ${d >= 0 ? "text-live" : "text-danger"}`}>
                  {d >= 0 ? "▲" : "▼"} {Math.abs(d).toFixed(0)}%
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Donut({ sources }) {
  const total = sources.reduce((t, s) => t + s.clicks, 0);
  const r = 38;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="mt-3 flex items-center gap-4">
      <div className="relative shrink-0">
        <svg width="96" height="96" viewBox="0 0 100 100" className="-rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="13" stroke="var(--color-surface-muted)" />
          {total > 0 &&
            sources.map((s) => {
              const share = s.clicks / total;
              const el = (
                <circle
                  key={s.channel}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  strokeWidth="13"
                  stroke={(SOURCES[s.channel] || SOURCES.buy_now).color}
                  strokeDasharray={`${Math.max(0, share * c - 1.5)} ${c}`}
                  strokeDashoffset={-acc * c}
                />
              );
              acc += share;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center leading-tight">
          <div>
            <p className="text-sm font-semibold">{count(total)}</p>
            <p className="text-[10px] text-text-muted">clicks</p>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
        {total === 0 ? (
          <p className="text-text-muted">No shopper clicks in this period yet.</p>
        ) : (
          sources.map((s) => (
            <div key={s.channel} className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-sm" style={{ background: (SOURCES[s.channel] || SOURCES.buy_now).color }} />
              <span className="min-w-0 flex-1 break-words text-text-muted">{(SOURCES[s.channel] || { label: s.channel }).label}</span>
              <span className="shrink-0">{Math.round((s.clicks / total) * 100)}%</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// Visits per day, last 13 weeks: a column per week, a row per weekday
function Heatmap({ heatmap }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...heatmap.map((h) => h.visitors));
  const firstDow = heatmap.length ? dayOf(heatmap[0].day).getDay() : 0;
  const weeks = Math.ceil((heatmap.length + firstDow) / 7);
  const total = heatmap.reduce((t, h) => t + h.visitors, 0);
  const byDow = [0, 0, 0, 0, 0, 0, 0];
  heatmap.forEach((h) => (byDow[dayOf(h.day).getDay()] += h.visitors));
  const busiest = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][byDow.indexOf(Math.max(...byDow))];
  const best = heatmap.reduce((b, h) => (h.visitors > (b?.visitors ?? -1) ? h : b), null);
  return (
    <div className="mt-3">
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gridTemplateRows: "repeat(7, minmax(0, 1fr))", gridAutoFlow: "column" }}>
        {Array.from({ length: firstDow }, (_, i) => (
          <span key={`pad${i}`} />
        ))}
        {heatmap.map((h) => {
          const k = h.visitors / max;
          return (
            <span
              key={h.day}
              title={`${h.visitors} visitors · ${dateLabel(h.day, true)}`}
              onPointerEnter={() => setHover(h)}
              onPointerLeave={() => setHover(null)}
              className="aspect-square rounded-[3px]"
              style={{ background: h.visitors ? "var(--color-live)" : "var(--color-surface-muted)", opacity: h.visitors ? 0.18 + Math.pow(k, 0.6) * 0.82 : 1 }}
            />
          );
        })}
      </div>
      <p className="mt-2 text-xs text-text-muted">
        {hover ? (
          <>
            <span className="font-semibold text-text">{count(hover.visitors)}</span> visitors · {dateLabel(hover.day, true)}
          </>
        ) : (
          <>
            <span className="font-semibold text-text">{count(total)}</span> visitors in 13 weeks · busiest on {busiest}
            {best?.visitors ? ` · best day ${count(best.visitors)}` : ""}
          </>
        )}
      </p>
    </div>
  );
}

// Clicks, sales and revenue for each place buyers came from. Counted like
// the Revenue number above, so the total matches it.
function SalesBySource({ rows }) {
  const total = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  const revenue = total("revenue");
  const cell = "py-2.5 pl-3 text-right align-top tabular-nums";
  if (!rows.length) return <p className="mt-3 text-xs text-text-muted">No clicks or sales in this period yet.</p>;
  return (
    <table className="mt-3 w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-border text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          <th scope="col" className="pb-2 text-left font-semibold">Source</th>
          {["Clicks", "Sales", "Revenue"].map((h) => (
            <th key={h} scope="col" className="pb-2 pl-3 text-right font-semibold sm:w-28">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const source = SOURCES[r.channel] || { label: r.channel, color: "var(--color-text-muted)" };
          return (
            <tr key={r.channel} className="border-b border-border/60">
              <th scope="row" className="py-2.5 text-left font-medium">
                <span className="flex items-start gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-sm" style={{ background: source.color }} aria-hidden="true" />
                  <span className="min-w-0 break-words leading-snug">
                    {source.label}
                    {r.assisted > 0 && <span className="block text-xs font-normal text-text-muted">+{count(r.assisted)} assisted</span>}
                  </span>
                </span>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${revenue ? (r.revenue / revenue) * 100 : 0}%`, background: source.color }} />
                </span>
              </th>
              <td className={`${cell} ${r.clicks ? "" : "text-text-muted"}`}>{r.clicks === null ? "–" : count(r.clicks)}</td>
              <td className={`${cell} ${r.sales ? "" : "text-text-muted"}`}>{count(r.sales)}</td>
              <td className={`${cell} ${r.revenue ? "font-semibold" : "text-text-muted"}`}>{money(r.revenue)}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <th scope="row" className="pt-2.5 text-left font-semibold">Total</th>
          {[count(total("clicks")), count(total("sales")), money(revenue)].map((v, i) => (
            <td key={i} className="pl-3 pt-2.5 text-right tabular-nums">{v}</td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

// A product photo, or a plain tile when there's none or the link broke
// (Shopify drops files once a listing is deleted)
function Thumb({ src }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-surface-muted text-text-muted">
        <LuImage size={15} aria-hidden="true" />
      </span>
    );
  }
  return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-10 w-10 shrink-0 rounded-lg border border-border bg-white object-contain" />;
}

// A table number: zero reads as a quiet dash; accent ones show in gold
function Num({ v, accent = false }) {
  return (
    <td className={`py-2.5 pl-2 text-right tabular-nums ${!v ? "text-text-muted/50" : accent ? "font-semibold text-live" : ""}`}>
      {v ? count(v) : "–"}
    </td>
  );
}

// children: shown under the chart, beside the activity (the Customers card)
export default function MerchantOverview({ sample, children }) {
  const [range, setRange] = useState(30);
  const [metricId, setMetricId] = useState("views");
  const [compare, setCompare] = useState(true);
  const [focus, setFocus] = useState(null); // { id, name }
  const [fetched, setData] = useState(null);
  const [error, setError] = useState("");
  const sampleData = useMemo(() => (sample ? sample(range) : null), [sample, range]);
  const data = sampleData || fetched;
  // In the landing page preview this isn't the page's own heading
  const Heading = usePreviewMode() ? "p" : "h1";

  useEffect(() => {
    if (sample) return undefined;
    let active = true;
    const params = new URLSearchParams({ range: String(range) });
    if (focus) params.set("product", focus.id);
    api
      .get(`/analytics/overview?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setData(res.data.data);
        setError("");
      })
      .catch(() => active && setError("The dashboard didn't load. Refresh to try again."));
    return () => {
      active = false;
    };
  }, [range, focus, sample]);

  const metric = METRICS.find((m) => m.id === metricId);
  const days = data?.days || [];
  const totals = (k, offset) => days.slice(days.length - range * (offset + 1), days.length - range * offset).reduce((t, d) => t + d[k], 0);
  const loading = !data || data.range !== range || (data.product || null) !== (focus?.id || null);

  return (
    <div className={loading && data ? "opacity-60 transition-opacity" : "transition-opacity"}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <Heading className="font-display text-2xl font-semibold">Dashboard</Heading>
          <p className="mt-1 break-words text-sm text-text-muted">{focus ? focus.name : "Here's how your store is performing."}</p>
        </div>
        {focus && (
          <button
            type="button"
            onClick={() => setFocus(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-text-muted"
          >
            <LuX size={13} aria-hidden="true" /> Show all products
          </button>
        )}
        <div className="flex rounded-lg border border-border bg-surface-muted p-0.5" role="radiogroup" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${range === r ? "bg-surface text-text shadow-sm" : "text-text-muted hover:text-text"}`}
            >
              {r}D
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mb-4 text-sm text-danger">{error}</p>}

      {/* The numbers: tap one to chart it */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {METRICS.map((m) => {
          const cur = totals(m.id, 0);
          const prev = totals(m.id, 1);
          const on = m.id === metricId;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => setMetricId(m.id)}
              className={`rounded-xl border bg-surface p-4 text-left transition-colors ${on ? "border-live ring-2 ring-live/30" : "border-border hover:border-text-muted"}`}
            >
              <p className="text-xs text-text-muted">{focus && m.productLabel ? m.productLabel : m.label}</p>
              <p className="mt-1 text-2xl font-bold tracking-tight">{data ? (m.money ? money(cur) : count(cur)) : "…"}</p>
              {data && <Delta cur={cur} prev={prev} />}
            </button>
          );
        })}
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel className={children ? "" : "flex-1"}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="mr-auto min-w-0">
                <h2 className="text-sm font-semibold">{metric.label} over time</h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  {range > 30 ? "3-day steps" : "Daily"}
                  {compare ? " · dashed: the previous period" : ""}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-text-muted">
                <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} className="accent-[var(--color-live)]" />
                Previous period
              </label>
            </div>
            {days.length ? <Chart days={days} range={range} metric={metric} compare={compare} /> : <div className="h-[230px]" />}
          </Panel>
          {children}
        </div>
        <RecentActivity activity={data?.activity} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Funnel" sub={`Shoppers, last ${range} days`}>
          {data && (
            <div className="mt-3 flex flex-col gap-3">
              {[
                ["Tracking a shoe", data.funnel.tracking],
                ["Got an alert", data.funnel.alerted],
                ["Clicked through", data.funnel.clicked],
                ["Bought", data.funnel.bought],
              ].map(([label, v], i, all) => (
                <div key={label}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-text-muted">{label}</span>
                    <span className="font-semibold">
                      {count(v)}
                      {i > 0 && all[i - 1][1] > 0 && (
                        <span className="ml-1.5 font-normal text-text-muted">{Math.round((v / all[i - 1][1]) * 100)}%</span>
                      )}
                    </span>
                  </div>
                  <div className="h-4 overflow-hidden rounded-md bg-surface-muted">
                    <div
                      className="h-full rounded-md bg-live transition-[width] duration-500"
                      style={{ width: `${all[0][1] ? Math.max(v ? 3 : 0, (v / all[0][1]) * 100) : 0}%`, opacity: 1 - i * 0.18 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Where clicks come from" sub="Shopper clicks by channel">
          {data && <Donut sources={data.sources} />}
        </Panel>
        <Panel title="Shopper activity" sub="Store visitors per day, last 13 weeks">
          {data && <Heatmap heatmap={data.heatmap} />}
        </Panel>
      </div>

      {data?.sales_by_source && (
        <Panel className="mb-4" title="Sales by source" sub="Where buyers came from. Bars show each one's share of revenue, after refunds.">
          <SalesBySource rows={data.sales_by_source} />
          {data.sales_by_source.some((r) => r.assisted > 0) && (
            <p className="mt-3 text-xs text-text-muted">Assisted: they bought another size, or added another item to the same order. Not counted in sales or revenue.</p>
          )}
        </Panel>
      )}

      <Panel title="Top products" sub="Most viewed in this period. Tap one to see the dashboard for it.">
        {data && !data.products.length && <p className="mt-3 text-xs text-text-muted">No product views in this period yet.</p>}
        {data && data.products.length > 0 && (
          <div data-scroll-fade className="-mx-2 mt-3 overflow-x-auto px-2">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  <th className="pb-2 pr-3 text-left font-semibold">Product</th>
                  {["Views", "Clicks", "Waiting", "Sold"].map((h) => (
                    <th key={h} className="w-16 pb-2 pl-2 text-right font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.products.map((p) => {
                  const on = focus?.id === p.shopify_product_id;
                  return (
                    <tr
                      key={p.shopify_product_id}
                      onClick={() => setFocus(on ? null : { id: p.shopify_product_id, name: p.name })}
                      aria-selected={on}
                      className={`group cursor-pointer border-b border-border/60 transition-colors last:border-0 ${on ? "bg-live/10" : "hover:bg-surface-muted/60"}`}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-3">
                          <Thumb src={p.image_url} />
                          <span className={`min-w-0 break-words leading-snug ${on ? "font-semibold text-live" : "font-medium"}`}>{p.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pl-2 text-right font-semibold tabular-nums">{count(p.views)}</td>
                      <Num v={p.clicks} />
                      <Num v={p.waiting} accent />
                      <Num v={p.sold} accent />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-text-muted">
          See every product shoppers want in <Link to="/sourcing" className="underline underline-offset-2">Sourcing</Link>, and every sale in{" "}
          <Link to="/purchases" className="underline underline-offset-2">Purchases</Link>.
        </p>
      </Panel>
    </div>
  );
}

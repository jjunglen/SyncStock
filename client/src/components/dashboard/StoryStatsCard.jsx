import { LuInstagram } from "react-icons/lu";
import { sign } from "../../lib/currency.js";

// Instagram stories (analytics.controller.js getStoryStats): taps on each
// story's short link and the purchases they led to, last 30 days. Shown
// once stories are on, or there's anything to show.
const money = (n) =>
  `${sign()}${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n) => Number(n || 0).toLocaleString();

export default function StoryStatsCard({ stories }) {
  if (!stories || !(stories.stories_on || stories.clicks > 0)) return null;
  return (
    
      <div className="mb-8 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-semibold">
              <LuInstagram size={16} aria-hidden="true" /> Instagram stories
            </h3>
            <p className="mt-0.5 text-xs text-text-muted">Taps on your story links in the last 30 days, and the purchases they led to</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Link taps", count(stories.clicks)],
            ["Purchases", count(stories.purchases)],
            ["Revenue", money(stories.revenue)],
            ["Conversion", stories.clicks ? `${(stories.conversion_rate * 100).toFixed(stories.conversion_rate < 0.1 ? 1 : 0)}%` : "–"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-text/[0.04] px-3 py-2.5">
              <p className="text-xs text-text-muted">{label}</p>
              <p className="mt-0.5 text-lg font-bold">{value}</p>
            </div>
          ))}
        </div>
        {stories.top?.length > 0 ? (
          <ul className="mt-4 divide-y divide-border text-sm">
            {stories.top.map((p) => (
              <li key={p.name} className="flex items-start justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{p.name}</span>
                <span className="shrink-0 text-xs text-text-muted">
                  {count(p.clicks)} {p.clicks === 1 ? "tap" : "taps"} · {count(p.purchases)} sold
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-xs text-text-muted">
            No taps yet. Use the links from your stories email on each story's link sticker; they look like api.syncstock.io/s/Ab3dE9.
          </p>
        )}
        <p className="mt-3 text-[11px] text-text-muted">
          Conversion is purchases ÷ link taps. Story views stay in Instagram (see your story's insights there).
        </p>
      </div>
  );
}

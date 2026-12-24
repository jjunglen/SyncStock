import MerchantSidebar from "../dashboard/MerchantSidebar.jsx";
import MerchantOverview from "../dashboard/MerchantOverview.jsx";
import StoryStatsCard from "../dashboard/StoryStatsCard.jsx";
import { PreviewMode } from "../../lib/previewMode.js";

// The landing page hero's picture of the merchant dashboard: the real
// sidebar and dashboard (components/dashboard: MerchantOverview and the
// story card, as in MerchantDashboard.jsx), drawn with sample data so it
// always matches the product. Sample data only — a real store's numbers
// would expose its customers and revenue. It can't be clicked (inert)
// and fetches nothing.

const PREVIEW_STORE = { name: "Your Store", plan: "starter", subdomain: null };

const DAY = 24 * 60 * 60 * 1000;
const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000).toISOString();
const isoDay = (offset) => new Date(Date.now() - offset * DAY).toISOString().slice(0, 10);

// The same made-up numbers on every visit: a steady wave with busier
// weekends and a slow climb, so "vs previous" reads as growth
const wave = (i, salt) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const sampleDay = (offset) => {
  const date = new Date(Date.now() - offset * DAY);
  const weekend = [0, 5, 6].includes(date.getDay()) ? 1.35 : 1;
  const growth = 1 + (180 - offset) / 260;
  const visitors = Math.round((70 + wave(offset, 1) * 40) * weekend * growth);
  const views = Math.round(visitors * (2.6 + wave(offset, 2)));
  const alerts = Math.round((18 + wave(offset, 3) * 30) * growth);
  const clicks = Math.round(alerts * (0.35 + wave(offset, 4) * 0.2) + visitors * 0.08);
  const sales = wave(offset, 5) < 0.55 ? 1 + Math.floor(wave(offset, 6) * 3) : 0;
  return { day: isoDay(offset), visitors, views, alerts, clicks, sales, revenue: sales * (180 + Math.round(wave(offset, 7) * 140)) };
};

const PRODUCTS = [
  { shopify_product_id: "1", name: "Jordan 4 Retro Bred Reimagined", image_url: null, views: 1840, clicks: 212, waiting: 48, sold: 9 },
  { shopify_product_id: "2", name: "Nike Dunk Low Retro White Black Panda", image_url: null, views: 1322, clicks: 164, waiting: 36, sold: 14 },
  { shopify_product_id: "3", name: "Jordan 1 Retro High OG Chicago Lost and Found", image_url: null, views: 1105, clicks: 131, waiting: 22, sold: 6 },
  { shopify_product_id: "4", name: "New Balance 550 White Green", image_url: null, views: 764, clicks: 72, waiting: 27, sold: 4 },
];

const ACTIVITY = [
  { kind: "sale", label: "Jordan 1 Retro High OG Chicago", amount: 385, at: minutesAgo(12) },
  { kind: "click", channel: "email", label: "Jordan 4 Retro Bred Reimagined", at: minutesAgo(26) },
  { kind: "shopper", channel: "shopify_banner", at: minutesAgo(41) },
  { kind: "click", channel: "story", label: "Nike Dunk Low Panda", at: minutesAgo(73) },
  { kind: "sale", label: "adidas Yeezy Boost 350 V2 Onyx", amount: 240, at: minutesAgo(130) },
  { kind: "click", channel: "cart", label: "New Balance 550 White Green", at: minutesAgo(190) },
  { kind: "shopper", channel: "instore", at: minutesAgo(260) },
];

// MerchantOverview's data (GET /api/analytics/overview) for a range
const sample = (range) => {
  const scale = range / 30;
  const days = [];
  for (let offset = range * 2 - 1; offset >= 0; offset--) days.push(sampleDay(offset));
  const heatmap = [];
  for (let offset = 90; offset >= 0; offset--) heatmap.push({ day: isoDay(offset), visitors: sampleDay(offset).visitors });
  const sources = [
    { channel: "email", clicks: Math.round(540 * scale) },
    { channel: "story", clicks: Math.round(486 * scale) },
    { channel: "buy_now", clicks: Math.round(210 * scale) },
    { channel: "cart", clicks: Math.round(160 * scale) },
  ];
  // Each day's sales go to one source, so the panel adds up to Revenue
  const sold = [0, 1, 0, 2, 1, 0, 3];
  const salesBySource = sources
    .map((s, n) => {
      const mine = days.slice(range).filter((d, i) => sold[i % sold.length] === n);
      const sum = (key) => mine.reduce((t, d) => t + d[key], 0);
      return { ...s, sales: sum("sales"), assisted: 0, revenue: sum("revenue") };
    })
    .sort((a, b) => b.revenue - a.revenue);
  return {
    range,
    product: null,
    days,
    funnel: {
      tracking: Math.round(1284 * Math.min(1, 0.6 + scale * 0.4)),
      alerted: Math.round(612 * scale),
      clicked: Math.round(241 * scale),
      bought: Math.round(58 * scale),
    },
    sources,
    sales_by_source: salesBySource,
    heatmap,
    products: PRODUCTS.map((p) => ({
      ...p,
      views: Math.round(p.views * scale),
      clicks: Math.round(p.clicks * scale),
      sold: Math.max(1, Math.round(p.sold * scale)),
    })),
    activity: ACTIVITY,
  };
};

// The story card's numbers are the 30-day story row above
const story = sample(30).sales_by_source.find((s) => s.channel === "story");
const STORIES = {
  stories_on: true,
  clicks: story.clicks,
  purchases: story.sales,
  revenue: story.revenue,
  conversion_rate: story.sales / story.clicks,
  top: [],
};

// fill: the whole screen, no fade — for App Store screenshots
export default function DashboardPreview({ fill = false }) {
  return (
    <PreviewMode.Provider value={true}>
    <div
      role="img"
      aria-label="Preview of the SyncStock merchant dashboard with sample data"
      inert
      className={`relative flex w-full overflow-hidden text-left text-text bg-bg select-none ${
        fill ? "h-screen" : "max-h-[560px] md:max-h-[880px]"
      }`}
    >
      {/* The numbers are made up — say so (Shopify: only factual info) */}
      <span className="absolute bottom-3 right-3 z-20 rounded-full border border-border bg-surface/90 px-2.5 py-1 text-[11px] font-medium text-text-muted">
        Sample data
      </span>
      {/* Fades out the cut-off bottom edge */}
      {!fill && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-linear-to-t from-bg to-transparent" />
      )}
      <MerchantSidebar preview={PREVIEW_STORE} />
      <div className="flex-1 min-w-0 p-4 md:p-6">
        <MerchantOverview sample={sample} />
        <div className="mt-4">
          <StoryStatsCard stories={STORIES} />
        </div>
      </div>
    </div>
    </PreviewMode.Provider>
  );
}

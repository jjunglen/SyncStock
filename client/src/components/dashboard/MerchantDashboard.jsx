import { useState, useEffect } from "react";
import { Link as RouterLink } from "react-router-dom";
import { usePreviewMode } from "../../lib/previewMode.js";

// A link, except inside the landing page preview (plain text there)
function Link({ to, children, ...props }) {
  const preview = usePreviewMode();
  if (preview) return <span className={props.className}>{children}</span>;
  return (
    <RouterLink to={to} {...props}>
      {children}
    </RouterLink>
  );
}
import {
  LuTrendingUp,
  LuUsers,
  LuPackage,
  LuBellRing,
  LuShoppingBag,
  LuChevronRight,
  LuEye,
  LuFootprints,
} from "react-icons/lu";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import ThemeSetupBanner from "./ThemeSetupBanner.jsx";
import PlanUsageCard from "./PlanUsageCard.jsx";
import WelcomeSupportCard from "./WelcomeSupportCard.jsx";
import StoryStatsCard from "./StoryStatsCard.jsx";
import MerchantOverview from "./MerchantOverview.jsx";
import CustomersCard from "./CustomersCard.jsx";
import api from "../../lib/api.js";
import { purchaseBadges, BADGE_CLASSES, netAmount, isRefunded } from "../../lib/purchaseLabels.js";
import { sign } from "../../lib/currency.js";

// `to`: the page with the details behind that number
// Shoppers at each step; each step only counts shoppers from the one
// before (analytics.controller.js getFunnel), so the bars always narrow
const FUNNEL_STAGES = [
  { key: "tracking", label: "Tracking an item", to: "/customers" },
  { key: "notified", label: "Got a restock alert" },
  { key: "clicked", label: "Tapped Buy now" },
  { key: "purchased", label: "Bought it", to: "/purchases" },
];

// 12480 → "$12,480.00"; 1284 → "1,284"
const money = (n) =>
  `${sign()}${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n) => Number(n || 0).toLocaleString();

// Shared look for rows that open another page
const ROW_LINK =
  "flex items-center justify-between gap-3 py-2 px-2 -mx-2 rounded-lg border-b border-border last:border-0 hover:bg-text/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

// The merchant dashboard: the overview (MerchantOverview.jsx: views over
// time, the numbers vs the previous period, funnel, click sources,
// activity, top products) and Instagram story results. DashboardBody below
// is the older layout, kept for the landing page's sample preview.
export default function MerchantDashboard() {
  // Instagram story links: taps and the purchases they led to (30 days)
  const [stories, setStories] = useState(null);

  useEffect(() => {
    api
      .get("/analytics/stories")
      .then((res) => setStories(res.data.data))
      .catch((err) => console.error("Failed to load story stats:", err));
  }, []);

  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
      <MerchantSidebar />

      <div className="flex-1 min-w-0 p-4 sm:p-6 overflow-auto">
        <WelcomeSupportCard />
        <ThemeSetupBanner />
        <PlanUsageCard />
        <MerchantOverview>
          <CustomersCard />
        </MerchantOverview>
        <div className="mt-4">
          <StoryStatsCard stories={stories} />
        </div>
      </div>
    </div>
  );
}

// Everything right of the sidebar. The landing page's preview
// (marketing/DashboardPreview.jsx) draws this same view with sample data.
export function DashboardBody({
  sourcing,
  loadingSourcing,
  recentPurchases,
  loadingPurchases,
  revenue,
  funnel,
  customerCount,
  fromWebsite,
  // The preview passes a sample count; normally it's the demand list
  productsTracked,
  // [{ shopify_product_id, product_name, image_url, viewers, in_stock }];
  // null while loading. Left out entirely (landing preview), the panel hides.
  mostViewed,
  // Instagram story taps and purchases (getStoryStats); left out, it hides
  stories,
}) {
  // In the landing page preview this isn't the page's own heading
  const Heading = usePreviewMode() ? "p" : "h1";
  // Bars are sized against the biggest number. The stages aren't
  // subsets of each other (one alert can be clicked many times), so
  // sizing them against active alerts ran past 100%.
  // Bars are a share of the first step (shoppers tracking)
  const funnelBaseline = funnel?.tracking || 0;
  const funnelPercent = (value) =>
    funnelBaseline > 0 ? Math.round((value / funnelBaseline) * 100) : 0;

  return (
    <>
      <div className="flex items-center justify-between mb-8">
        <div>
          <Heading className="font-display text-2xl font-semibold">Dashboard</Heading>
          <p className="text-text-muted text-sm mt-1">
            Here's how your store is performing.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <StatCard
          icon={LuTrendingUp}
          label="Revenue attributed"
          value={revenue ? money(revenue.total_revenue) : "…"}
          to="/purchases"
          hint={
            revenue?.assisted_count > 0
              ? `+${money(revenue.assisted_revenue)} assisted · net of refunds`
              : "See purchases · net of refunds"
          }
        />
        <StatCard
          icon={LuUsers}
          label="Active customers"
          value={customerCount === null ? "…" : count(customerCount)}
          to="/customers"
          hint={
            [
              fromWebsite?.website_clicks &&
                `${count(fromWebsite.from_website)} joined from your website (${count(fromWebsite.website_clicks)} clicks)`,
              fromWebsite?.in_store > 0 && `${count(fromWebsite.in_store)} in store`,
            ]
              .filter(Boolean)
              .join(" · ") || "See customers"
          }
        />
        <StatCard
          icon={LuBellRing}
          label="Notifications sent"
          value={funnel ? count(funnel.notifications_sent ?? funnel.notified) : "…"}
          onClick={() =>
            document.getElementById("funnel")?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
          hint="See the funnel"
        />
        <StatCard
          icon={LuPackage}
          label="Products tracked"
          value={loadingSourcing ? "…" : count(productsTracked ?? sourcing.length)}
          to="/sourcing"
          hint="See sourcing"
        />
      </div>

      <StoryStatsCard stories={stories} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 rounded-xl border border-border bg-surface p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold">What to source next</h3>
              <span className="text-xs text-text-muted">By active customer demand</span>
            </div>
            <Link to="/sourcing" className="text-xs text-text-muted hover:text-text transition-colors">
              View all →
            </Link>
          </div>
          {loadingSourcing ? (
            <p className="text-sm text-text-muted">Loading...</p>
          ) : sourcing.length === 0 ? (
            <p className="text-sm text-text-muted">No active alerts yet.</p>
          ) : (
            <div className="space-y-1">
              {sourcing.slice(0, 8).map((item) => (
                <Link
                  to="/sourcing"
                  key={`${item.product_key}-${item.size}`}
                  className={ROW_LINK}
                >
                  <div>
                    <p className="text-sm font-medium">{item.product_name}</p>
                    <p className="text-xs text-text-muted">{item.size}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {item.currently_in_stock ? (
                      <span className="text-xs bg-live/10 text-live px-2 py-0.5 rounded-full">
                        In stock
                      </span>
                    ) : (
                      <span className="text-xs bg-warn/10 text-warn px-2 py-0.5 rounded-full">
                        Not in stock
                      </span>
                    )}
                    <span className="text-sm font-semibold">
                      {item.demand_count} waiting
                    </span>
                    <LuChevronRight size={14} className="text-text-muted" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div id="funnel" className="rounded-xl border border-border bg-surface p-6 scroll-mt-6">
          <h3 className="font-semibold">Notification funnel</h3>
          <p className="text-xs text-text-muted mt-0.5 mb-4">Shoppers at each step, from setting an alert to buying.</p>
          {!funnel ? (
            <p className="text-sm text-text-muted">Loading...</p>
          ) : funnelBaseline === 0 ? (
            <p className="text-sm text-text-muted">
              Nothing yet — this fills in once customers start tracking
              shoes.
            </p>
          ) : (
            <div className="space-y-4">
              {FUNNEL_STAGES.map((stage) => (
                <div key={stage.key}>
                  <div className="flex justify-between items-center mb-1.5">
                    {stage.to ? (
                      <Link to={stage.to} className="text-sm text-text-muted hover:text-text underline-offset-4 hover:underline">
                        {stage.label}
                      </Link>
                    ) : (
                      <span className="text-sm text-text-muted">{stage.label}</span>
                    )}
                    <span className="text-sm font-medium">
                      {count(funnel[stage.key])}
                      {stage.key !== "tracking" && (
                        <span className="ml-1.5 text-xs font-normal text-text-muted">
                          {funnelPercent(funnel[stage.key])}%
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full bg-surface-muted rounded-full h-1.5">
                    <div
                      className="bg-primary h-1.5 rounded-full transition-all"
                      style={{
                        width: `${funnelPercent(funnel[stage.key])}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {mostViewed !== undefined && (
      <div className="rounded-xl border border-border bg-surface p-6 mb-6">
        <div className="flex items-center gap-2">
          <LuEye size={16} className="text-text-muted" />
          <h3 className="font-semibold">Most viewed this week</h3>
        </div>
        <p className="text-xs text-text-muted mt-0.5 mb-4">
          How many shoppers opened each product (any size) in the last 7 days. Only you see this.
        </p>
        {mostViewed === null ? (
          <p className="text-sm text-text-muted">Loading...</p>
        ) : mostViewed.length === 0 ? (
          <p className="text-sm text-text-muted">No views yet — this fills in as shoppers browse your store.</p>
        ) : (
          <div className="space-y-1">
            {mostViewed.map((p) => (
              <div
                key={p.shopify_product_id}
                className="flex items-center justify-between gap-3 py-2 border-b border-border last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 shrink-0 rounded-lg bg-white flex items-center justify-center overflow-hidden">
                    {p.image_url ? (
                      <img src={p.image_url} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                    ) : (
                      <LuFootprints size={16} className="text-neutral-300" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-sm font-medium break-words">{p.product_name}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {/* Viewed but nothing to buy — worth restocking */}
                  {!p.in_stock && (
                    <span className="text-xs bg-warn/10 text-warn px-2 py-0.5 rounded-full">Sold out</span>
                  )}
                  <span className="text-sm font-semibold">
                    {count(p.viewers)} {p.viewers === 1 ? "shopper" : "shoppers"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <LuShoppingBag size={16} className="text-text-muted" />
            <h3 className="font-semibold">Recent purchases</h3>
          </div>
          <Link
            to="/purchases"
            className="text-xs text-text-muted hover:text-text transition-colors"
          >
            View all →
          </Link>
        </div>

        {loadingPurchases ? (
          <p className="text-sm text-text-muted">Loading...</p>
        ) : recentPurchases.length === 0 ? (
          <p className="text-sm text-text-muted">No purchases yet.</p>
        ) : (
          <div className="space-y-1">
            {recentPurchases.map((p) => (
              <Link
                to="/purchases"
                key={p.id}
                className={`${ROW_LINK} max-sm:flex-col max-sm:items-stretch max-sm:gap-1.5`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.product_name}</p>
                  <p className="text-xs text-text-muted">
                    {p.size} · {new Date(p.purchased_at).toLocaleDateString()}
                  </p>
                </div>
                {/* Phones: badges and price wrap on their own line under the name */}
                <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:flex-nowrap sm:gap-3">
                  {/* Where the buyer came from, refunds, assisted (lib/purchaseLabels.js) */}
                  {purchaseBadges(p).map((b) => (
                    <span key={b.label} className={`whitespace-nowrap text-xs px-2 py-0.5 rounded-full ${BADGE_CLASSES[b.tone]}`}>
                      {b.label}
                    </span>
                  ))}
                  <span className="ml-auto whitespace-nowrap text-sm font-semibold sm:ml-0">
                    {isRefunded(p) && (
                      <span className="mr-1.5 text-xs font-normal text-text-muted line-through">{money(p.price_paid)}</span>
                    )}
                    {money(netAmount(p))}
                  </span>
                  <LuChevronRight size={14} className="text-text-muted" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

// A headline number that opens its details: a page (`to`) or an action
// on this page (`onClick`). The arrow and hint show it's clickable.
function StatCard({ icon: Icon, label, value, to, onClick, hint }) {
  const body = (
    <>
      <div className="flex items-start justify-between">
        <div className="p-2 bg-primary/10 rounded-lg w-fit mb-3">
          <Icon size={18} className="text-text" />
        </div>
        <LuChevronRight
          size={16}
          className="text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text"
          aria-hidden="true"
        />
      </div>
      <h3 className="text-sm text-text-muted mb-1">{label}</h3>
      <p className="text-xl font-bold">{value}</p>
      {hint && <p className="mt-2 text-xs text-text-muted group-hover:text-text transition-colors">{hint}</p>}
    </>
  );
  const className =
    "group block w-full text-left p-5 rounded-xl border border-border bg-surface transition-colors hover:border-text/25 hover:bg-text/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
  return to ? (
    <Link to={to} data-pulse className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  LuArrowRight,
  LuBellRing,
  LuMail,
  LuSmartphone,
  LuRuler,
  LuTrendingDown,
  LuSearch,
  LuLayers,
  LuChevronDown,
  LuCheck,
} from "react-icons/lu";
import Button from "../components/ui/Button.jsx";
import Glow from "../components/ui/Glow.jsx";
import SignalDot from "../components/ui/SignalDot.jsx";
import Section from "../components/marketing/Section.jsx";
import StoreHeader from "../components/store/StoreHeader.jsx";
import StoreFooter from "../components/store/StoreFooter.jsx";
import api from "../lib/api.js";
import ProductTile from "../components/store/ProductTile.jsx";
import { categoryLabel } from "../lib/categories.js";
import { getSubdomain } from "../lib/getSubdomain.js";
import { getStoreInfo, readCachedStoreInfo } from "../lib/storeInfo.js";
import { useSignedIn, signedInHint, isMerchantSession } from "../lib/useSignedIn.js";
import { ProductSkeletonGrid } from "../components/store/ProductSkeleton.jsx";
import { price as inCurrency } from "../lib/currency.js";

// Shopper-facing page on a store's subdomain. Same visual language as
// the merchant landing (pages/Landing.jsx); every product shown is the
// store's real, in-stock inventory.

const FAQS = [
  {
    q: "Is it free?",
    a: "Yes, always free for shoppers. The store pays for SyncStock, not you.",
  },
  {
    q: "Do I need an account?",
    a: "No to browse what's in stock. Only to save your sizes and alerts, so we know where to reach you.",
  },
  {
    q: "How fast will I hear about a restock?",
    a: "Within a few minutes of it going live. We wait until the store finishes listing a drop, so you get one message with everything in your size, not ten.",
  },
  {
    q: "How do I stop alerts?",
    a: "Turn any channel off in your profile, or delete an alert.",
  },
];

const formatPrice = (price) =>
  price ? inCurrency(parseFloat(price).toFixed(0)) : "";

// The hero's "live notification" — built from a real in-stock item.
// Only the channels shoppers can turn on today (texts are coming soon).
function NotificationCard({ item, storeName }) {
  const channels = [
    { label: "Email sent", icon: LuMail },
    { label: "Push sent", icon: LuSmartphone },
  ];
  return (
    <div className="w-full max-w-md text-left rounded-xl border border-border bg-bg p-5">
      <div className="flex items-center gap-2 mb-4">
        <span className="w-2 h-2 rounded-full bg-live animate-pulse" />
        <span className="text-xs text-text-muted">
          Live notification · {storeName}
        </span>
      </div>
      <div className="flex gap-4">
        <div className="w-20 h-20 shrink-0 rounded-lg bg-white overflow-hidden">
          {item?.image_url && (
            <img
              src={item.image_url}
              alt=""
              className="w-full h-full object-contain p-1.5"
            />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-text-muted mb-1">Back in your size</p>
          <p className="text-sm font-semibold leading-snug line-clamp-2">
            {item?.product_name || "Your next pair"}
          </p>
          <p className="text-xs text-text-muted mt-1">
            {[item?.size && `Size ${item.size}`, formatPrice(item?.price)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {channels.map(({ label, icon: Icon }) => (
          <span
            key={label}
            className="inline-flex items-center gap-1.5 rounded-full bg-live/10 text-live text-[11px] font-medium px-2.5 py-1"
          >
            <Icon size={12} aria-hidden="true" /> {label}
          </span>
        ))}
      </div>
    </div>
  );
}

// Each product links to its own public page (components/store/ProductTile.jsx)
const InventoryTile = ProductTile;

// Signed-in shoppers skip the sales pitch: their home is the dashboard
// (what's in their sizes, their alerts, search). Visitors who signed in
// last time see a plain loading screen while that's checked, not the
// pitch flashing first.
export default function StoreLanding() {
  const signedInAnyone = useSignedIn();
  // A merchant looking at their own store's home page sees what shoppers see
  const signedIn = signedInAnyone && isMerchantSession() ? false : signedInAnyone;
  const navigate = useNavigate();
  const [hinted] = useState(signedInHint);
  useEffect(() => {
    if (signedIn) navigate("/store/dashboard", { replace: true });
  }, [signedIn, navigate]);
  if (signedIn || (signedIn === null && hinted)) {
    return (
      <div className="min-h-screen bg-bg text-text">
        <StoreHeader />
        <div className="mx-auto max-w-6xl px-4 pt-28">
          <ProductSkeletonGrid count={8} className="grid grid-cols-2 md:grid-cols-4 gap-4" />
        </div>
      </div>
    );
  }
  return <StorePitch signedIn={signedIn} />;
}

function StorePitch({ signedIn }) {
  // Last visit's store info first, so the name and logo don't flash
  const [store, setStore] = useState(readCachedStoreInfo);
  const [inventory, setInventory] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingInventory, setLoadingInventory] = useState(true);
  // The store's name fills the headline; until it arrives the headline
  // waits (hidden, holding its space) rather than flashing "This store"
  const [storeLoaded, setStoreLoaded] = useState(() => !!store);

  useEffect(() => {
    getStoreInfo()
      .then(setStore)
      .catch(() => {})
      .finally(() => setStoreLoaded(true));
    api
      .get("/inventory/categories")
      .then((res) => setCategories(res.data.data || []))
      .catch(() => {});
    api
      .get("/inventory?limit=16")
      .then((res) => setInventory(res.data.data || []))
      .catch(() => {})
      .finally(() => setLoadingInventory(false));
  }, []);

  const storeName = store?.name || "This store";
  const carried = categories
    .map((c) => categoryLabel(c.key, c.name))
    .filter(Boolean);
  // For search engines: who this store is (an online store with its
  // name, address and logo) and its website. Product pages carry their
  // own Product data, with this store as the seller.
  const subdomain = getSubdomain() || (import.meta.env.DEV && import.meta.env.VITE_DEV_STORE);
  const site = subdomain ? `https://${subdomain}.syncstock.io` : null;
  const storeSchema =
    store?.name && site
      ? [
          {
            "@context": "https://schema.org",
            "@type": "OnlineStore",
            "@id": `${site}/#store`,
            name: store.name,
            url: `${site}/`,
            ...(store.logo_url && { logo: store.logo_url, image: store.logo_url }),
            description: `${carried.length ? `${carried.join(", ")} in stock at ${store.name}` : `Shop ${store.name}`}. Save your sizes and get an alert the moment what you want is back.`,
          },
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: store.name,
            url: `${site}/`,
            publisher: { "@id": `${site}/#store` },
          },
        ]
      : null;
  const featured = inventory.find((i) => i.size) || inventory[0];
  const strip = inventory.slice(0, 12);
  const recent = inventory.slice(0, 8);

  const features = [
    {
      title: "Size alerts for anything in stock",
      description: `Turn on size alerts and hear about any new arrival in your size at ${storeName} — not just the ones you're tracking.`,
      icon: LuRuler,
    },
    {
      title: "Price-drop alerts",
      description: "Get notified when something you're tracking gets cheaper.",
      icon: LuTrendingDown,
    },
    {
      title: "Search what's in stock",
      description: "Browse and search the whole store by name, SKU, or size.",
      icon: LuSearch,
    },
    {
      title: carried.length > 1 ? carried.join(" · ") : "Every drop, one place",
      description:
        carried.length > 1
          ? "Switch between categories and filter by the sizes that fit you."
          : "Your saved sizes filter everything down to what actually fits.",
      icon: LuLayers,
    },
  ];

  return (
    <div className="relative min-h-screen bg-bg text-text">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0">
        <div className="layout-lines mx-auto h-full max-w-6xl" />
      </div>

      <StoreHeader storeName={store?.name} />
      {storeSchema?.map((item) => (
        <script
          key={item["@type"]}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(item).replace(/</g, "\\u003c") }}
        />
      ))}

      <main className="relative">
        {/* Hero */}
        <section className="fade-bottom line-b overflow-hidden px-4 pb-0">
          <div className="max-w-6xl mx-auto flex flex-col items-center gap-6 sm:gap-10 pt-28 sm:pt-36 text-center">
            <span className="animate-appear inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-text-muted">
              <SignalDot tone="live" size="sm" /> Real-time restock alerts
            </span>
            <h1 className={`${storeLoaded ? "animate-appear" : "invisible"} font-display relative z-10 max-w-4xl bg-linear-to-r from-text to-text-muted bg-clip-text text-4xl leading-tight font-semibold text-balance text-transparent sm:text-6xl sm:leading-tight`}>
              Never miss your size at {storeName}
            </h1>
            <p className="animate-appear opacity-0 [animation-delay:100ms] relative z-10 max-w-2xl text-base sm:text-xl font-medium text-text-muted text-balance">
              Save your sizes, pick what you want, and we'll tell you the
              moment it's back — by email or push.
            </p>
            <div className="animate-appear opacity-0 [animation-delay:300ms] relative z-10 flex flex-wrap justify-center gap-3">
              <Button to="/store/signup" variant="primary" size="lg">
                  Create your alerts
                </Button>
              <Button to="/browse" variant="secondary" size="lg">
                  Browse inventory
                </Button>
            </div>

            <div className="relative w-full pt-8 sm:pt-12 pb-16 sm:pb-24">
              <div className={`${storeLoaded ? "animate-appear" : "invisible"} opacity-0 [animation-delay:700ms] relative z-10 mx-auto flex w-fit max-w-full rounded-2xl bg-border/50 p-2`}>
                <NotificationCard item={featured} storeName={storeName} />
              </div>
              <Glow
                variant="top"
                className="animate-appear-zoom opacity-0 [animation-delay:1000ms]"
              />
            </div>
          </div>
        </section>

        {/* Live inventory strip */}
        {strip.length > 0 && (
          <section className="line-b py-10">
            <p className="text-xs text-text-muted uppercase tracking-widest text-center mb-6">
              Live inventory
            </p>
            {/* Contained to the dashed guide lines; tiles blur and fade out
                under the bands at each edge */}
            <div className="fade-x relative mx-auto max-w-6xl overflow-hidden">
              <div className="flex w-max animate-marquee gap-4">
                {[...strip, ...strip].map((item, i) => (
                  <InventoryTile
                    key={`${item.id}-${i}`}
                    item={item}
                    className="w-40 sm:w-48 shrink-0"
                    swipe={false}
                  />
                ))}
              </div>
              <div aria-hidden="true" className="edge-blur edge-blur-left" />
              <div aria-hidden="true" className="edge-blur edge-blur-right" />
            </div>
          </section>
        )}

        {/* How it works */}
        <Section id="how-it-works">
          <div className="max-w-6xl mx-auto flex flex-col items-center gap-10 sm:gap-16">
            <div className="text-center">
              <p className="text-xs text-text-muted uppercase tracking-widest mb-4">
                How it works
              </p>
              <h2 className="font-display max-w-2xl text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
                Everything you need to never miss a drop
              </h2>
            </div>

            <div className="grid w-full grid-cols-1 gap-3 md:grid-cols-3">
              <div className="md:col-span-2 md:row-span-2 flex flex-col justify-between gap-6 rounded-xl border border-border bg-linear-to-b from-card to-card-end p-6">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-text/5 border border-border flex items-center justify-center mb-4">
                    <LuBellRing size={20} aria-hidden="true" />
                  </div>
                  <h3 className="text-lg md:text-2xl font-semibold mb-2">
                    Instant alerts when your size drops
                  </h3>
                  <p className="text-sm md:text-base text-text-muted leading-relaxed">
                    The moment something you're tracking hits {storeName}'s
                    inventory in your size, you hear about it — before anyone
                    else has a chance to buy.
                  </p>
                </div>
                <ul className="flex flex-col gap-2 text-sm">
                  {["Email", "Push notification", "In-app inbox", "Text message (coming soon)"].map((c) => (
                    <li key={c} className="flex items-center gap-2 text-text-muted">
                      <LuCheck size={16} className="text-live shrink-0" aria-hidden="true" /> {c}
                    </li>
                  ))}
                </ul>
              </div>
              {features.map(({ title, description, icon: Icon }) => (
                <div
                  key={title}
                  className="rounded-xl border border-border bg-linear-to-b from-card to-card-end p-5"
                >
                  <div className="w-9 h-9 rounded-lg bg-text/5 border border-border flex items-center justify-center mb-3">
                    <Icon size={18} aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold mb-1">{title}</h3>
                  <p className="text-sm text-text-muted">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* Recent drops — real inventory */}
        <Section>
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-10">
              <p className="text-xs text-text-muted uppercase tracking-widest mb-4">
                Recent drops
              </p>
              <h2 className="font-display text-3xl font-semibold sm:text-4xl">
                What's in {storeName} right now
              </h2>
            </div>
            {loadingInventory ? (
              <ProductSkeletonGrid count={8} className="grid grid-cols-2 md:grid-cols-4 gap-4" />
            ) : recent.length === 0 ? (
              <p className="text-sm text-text-muted text-center">
                Nothing in stock yet — sign up and we'll tell you when it lands.
              </p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {recent.map((item) => (
                  <InventoryTile key={item.id} item={item} signedIn={signedIn} />
                ))}
              </div>
            )}
            <div className="mt-8 text-center">
              <Link
                to="/browse"
                className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
              >
                Browse everything <LuArrowRight size={14} />
              </Link>
            </div>
          </div>
        </Section>

        {/* FAQ */}
        <Section>
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-8">
            <h2 className="font-display text-center text-3xl font-semibold sm:text-4xl">
              Questions and answers
            </h2>
            <div className="w-full max-w-3xl divide-y divide-border border-y border-border">
              {FAQS.map(({ q, a }) => (
                <details key={q} className="group py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-left font-medium [&::-webkit-details-marker]:hidden">
                    {q}
                    <LuChevronDown
                      size={18}
                      aria-hidden="true"
                      className="shrink-0 text-text-muted transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="pb-4 text-text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        {/* CTA */}
        <section className="group relative overflow-hidden px-4 py-24">
          <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center gap-6 text-center">
            <h2 className="font-display text-3xl sm:text-5xl font-semibold">
              Ready to stop missing drops?
            </h2>
            <p className="text-text-muted">
              Join {storeName} and never miss your size again.
            </p>
            <Button to="/store/signup" variant="primary" size="lg">
                Get started free
              </Button>
          </div>
          <div className="absolute inset-0 opacity-80 transition-all duration-500 ease-in-out group-hover:-translate-y-8 group-hover:opacity-100">
            <Glow variant="bottom" />
          </div>
        </section>
      </main>

      <StoreFooter storeName={storeName} />
    </div>
  );
}

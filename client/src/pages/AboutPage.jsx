import { LuArrowRight, LuArrowUpRight, LuStore, LuChartColumn, LuSmartphone } from "react-icons/lu";
import MarketingHeader from "../components/marketing/MarketingHeader.jsx";
import Footer from "../components/marketing/Footer.jsx";
import Section from "../components/marketing/Section.jsx";
import Button from "../components/ui/Button.jsx";
import Glow from "../components/ui/Glow.jsx";

// About SyncStock (syncstock.io/about): how it started on a sneaker shop's
// floor, what it stands for, and the team. The same story-first idea as
// John Paul's portfolio (jape.syncstock.io), told from SyncStock's side.
// Pre-built for crawlers too (scripts/prerender.mjs), so no fetching here.

// How we got here, oldest first
const TIMELINE = [
  {
    when: "2019",
    title: "On the shop floor",
    text: "John Paul starts at The Laboratory DTX in Dallas, a busy sneaker consignment store. Shoppers keep asking to be told when a pair comes back in their size.",
  },
  {
    when: "The first version",
    title: "Lab Sync",
    text: "He builds a restock-alert tool for the store itself, synced to its Shopify inventory. Shoppers pick their sizes and hear the moment a pair is back.",
  },
  {
    when: "Fall 2026",
    title: "SyncStock",
    text: "Lab Sync grows into SyncStock: a branded shopper site for every store, alerts by email and push, and a dashboard that shows which alerts became sales.",
  },
  {
    when: "November 2026",
    title: "On the Shopify App Store",
    text: "SyncStock is approved on the Shopify App Store as a sales channel and opens to every sneaker, streetwear and trading card store.",
  },
];

// What we hold ourselves to
const VALUES = [
  {
    icon: LuStore,
    title: "Built on the shop floor",
    text: "Every feature starts with something a real store or shopper asked for. We test it at our own counter before it ships to yours.",
  },
  {
    icon: LuChartColumn,
    title: "Proof, not guesses",
    text: "A sale only counts when we can show an alert led to it. Your dashboard tells you what's working, and what isn't, plainly.",
  },
  {
    icon: LuSmartphone,
    title: "Simple for shoppers",
    text: "Save your sizes once, pick what you want, and get one clear message when it's back. No noise, no spam.",
  },
];

const TEAM = [
  {
    name: "John Paul Junglen",
    role: "Founder · Design and engineering",
    photo: { webp: "/portfolio/headshot.webp", jpg: "/portfolio/headshot.jpg" },
    alt: "John Paul Junglen, SyncStock's founder, smiling in a dark suit and tie",
    bio: "Seven years running the floor at The Laboratory DTX. He designed every screen of SyncStock and built it end to end, from the database to the Shopify App Store.",
    link: { href: "https://jape.syncstock.io", label: "See his portfolio" },
  },
];

export default function AboutPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-bg text-text">
      <MarketingHeader />
      <main id="main">
        {/* Intro */}
        <section className="relative overflow-hidden px-4 pt-32 pb-16 sm:pt-40 sm:pb-24 line-b">
          <div className="relative z-10 mx-auto max-w-3xl text-center">
            <p className="animate-appear text-xs font-medium uppercase tracking-wider text-text-muted">About SyncStock</p>
            <h1 className="animate-appear mt-4 bg-linear-to-r from-text to-text-muted bg-clip-text font-display text-4xl leading-tight font-semibold text-balance text-transparent sm:text-6xl sm:leading-tight">
              Built by a sneaker shop, for sneaker shops
            </h1>
            <p className="animate-appear mt-5 text-base font-medium text-text-muted opacity-0 [animation-delay:100ms] sm:text-xl text-balance">
              SyncStock didn't start in an office. It started at a store counter in Dallas, with shoppers asking the same question every day: "Can you tell
              me when this comes back in my size?"
            </p>
          </div>
          <Glow variant="center" className="opacity-50" />
        </section>

        {/* The story, as a timeline */}
        <Section id="story">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-wider text-live">Our story</p>
              <h2 className="mt-3 font-display text-3xl font-semibold sm:text-5xl text-balance">From a store's problem to an app for every store</h2>
            </div>
            <ol className="relative mt-12 space-y-10 border-l border-border pl-8 sm:pl-10">
              {TIMELINE.map((t, i) => (
                <li key={t.title} className="relative">
                  <span
                    className="absolute top-0.5 -left-[2.6rem] grid h-7 w-7 place-items-center rounded-full border border-live/50 bg-bg text-xs font-semibold text-live tabular-nums sm:-left-[3.1rem]"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <p className="text-xs font-medium uppercase tracking-wider text-text-muted">{t.when}</p>
                  <h3 className="mt-1 font-display text-xl font-semibold sm:text-2xl">{t.title}</h3>
                  <p className="mt-2 max-w-2xl text-base text-text-muted sm:text-lg text-pretty">{t.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </Section>

        {/* What we stand for */}
        <Section id="values">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-medium uppercase tracking-wider text-live">What we stand for</p>
              <h2 className="mt-3 font-display text-3xl font-semibold sm:text-5xl text-balance">Three things we won't compromise on</h2>
            </div>
            <ul className="mt-12 grid gap-4 md:grid-cols-3">
              {VALUES.map((v) => (
                <li key={v.title} className="rounded-2xl border border-border bg-surface p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-live/10 text-live">
                    <v.icon size={20} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{v.title}</h3>
                  <p className="mt-2 text-sm text-text-muted text-pretty">{v.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* The team */}
        <Section id="team">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-wider text-live">The team</p>
              <h2 className="mt-3 font-display text-3xl font-semibold sm:text-5xl text-balance">The people behind SyncStock</h2>
              <p className="mt-4 text-base text-text-muted sm:text-lg">Small on purpose, close to the stores we build for.</p>
            </div>
            <div className="mt-12 grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              {TEAM.map((m) => (
                <article key={m.name} className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-6 sm:flex-row sm:items-center">
                  <picture className="shrink-0">
                    <source srcSet={m.photo.webp} type="image/webp" />
                    <img
                      src={m.photo.jpg}
                      alt={m.alt}
                      width="640"
                      height="640"
                      loading="lazy"
                      decoding="async"
                      className="h-28 w-28 rounded-2xl border border-border object-cover sm:h-32 sm:w-32"
                    />
                  </picture>
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold">{m.name}</h3>
                    <p className="text-sm text-live">{m.role}</p>
                    <p className="mt-2 text-sm text-text-muted text-pretty">{m.bio}</p>
                    <a
                      href={m.link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-text underline-offset-4 hover:underline"
                    >
                      {m.link.label} <LuArrowUpRight size={14} aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </div>
                </article>
              ))}
              <article className="flex flex-col justify-center rounded-2xl border border-dashed border-border p-6">
                <p className="text-xs font-medium uppercase tracking-wider text-text-muted">Our first store</p>
                <h3 className="mt-2 text-lg font-semibold">The Laboratory DTX</h3>
                <p className="mt-2 text-sm text-text-muted text-pretty">
                  The Dallas sneaker shop where SyncStock was born and is still tested every day. Every feature runs here first.
                </p>
              </article>
            </div>
          </div>
        </Section>

        {/* Next step */}
        <Section id="join">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="font-display text-3xl font-semibold sm:text-5xl text-balance">Bring SyncStock to your store</h2>
            <p className="mt-4 text-base text-text-muted sm:text-lg text-balance">
              Connect your Shopify store in minutes and turn your next restock into sales. Questions first? We read every email at hello@syncstock.io.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button to="/onboarding" variant="primary" size="lg">
                <span className="flex items-center gap-2">
                  Install on Shopify <LuArrowRight size={16} aria-hidden="true" />
                </span>
              </Button>
              <Button href="mailto:hello@syncstock.io" variant="secondary" size="lg">
                Email us
              </Button>
            </div>
          </div>
        </Section>
      </main>
      <Footer />
    </div>
  );
}

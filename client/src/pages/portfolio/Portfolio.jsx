import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Route, Routes, useParams, useLocation } from "react-router-dom";
import { LuArrowRight, LuArrowLeft, LuArrowUp, LuDownload, LuMail, LuExternalLink, LuX } from "react-icons/lu";
import Button from "../../components/ui/Button.jsx";
import Glow from "../../components/ui/Glow.jsx";
import ScrollReveal from "../../components/ui/ScrollReveal.jsx";
import DashboardPreview from "../../components/marketing/DashboardPreview.jsx";
import ShopperPreviewSection from "../../components/marketing/ShopperPreviewSection.jsx";
import MockAlertDemo from "../../components/marketing/MockAlertDemo.jsx";
import { ME, CHAPTERS, FLOOR, STACK, SCREENS, CASES, NEXT } from "./content.js";

// John Paul Junglen's portfolio: jape.syncstock.io (App.jsx renders it for
// that host), and /portfolio while developing. A walk through four
// chapters, built from SyncStock's own components (the dashboard preview,
// the shopper preview, the alert demo) with sample data, plus screenshots,
// wireframes and the review walkthrough video. Words: content.js.
//   base: "" on jape.syncstock.io, "/portfolio" in development

// Search and link previews: title, description, Open Graph, Twitter and a
// schema.org Person, set for each page and put back on the way out
function useMeta({ title, description, path = "" }) {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;
    const url = `${ME.url}${path}`;
    const tags = [
      ["name", "description", description],
      ["property", "og:type", "profile"],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:url", url],
      ["property", "og:image", `${ME.url}${ME.photo.jpg}`],
      ["name", "twitter:card", "summary"],
      ["name", "twitter:title", title],
      ["name", "twitter:description", description],
    ];
    const added = tags.map(([attr, key, value]) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      const before = el ? el.getAttribute("content") : null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", value);
      return { el, before };
    });
    let canonical = document.head.querySelector('link[rel="canonical"]');
    const prevCanonical = canonical?.getAttribute("href") ?? null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Person",
      name: ME.name,
      jobTitle: ME.title,
      url: ME.url,
      image: `${ME.url}${ME.photo.jpg}`,
      email: `mailto:${ME.email}`,
      address: { "@type": "PostalAddress", addressLocality: "Dallas", addressRegion: "TX", addressCountry: "US" },
      alumniOf: "University of Oklahoma",
      sameAs: [ME.site],
    });
    document.head.appendChild(ld);
    return () => {
      document.title = prevTitle;
      added.forEach(({ el, before }) => (before === null ? el.remove() : el.setAttribute("content", before)));
      if (prevCanonical === null) canonical.remove();
      else canonical.href = prevCanonical;
      ld.remove();
    };
  }, [title, description, path]);
}

function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-text"
    >
      Skip to content
    </a>
  );
}

function Header({ base }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link to={base || "/"} className="mr-auto flex items-center gap-2.5 font-display text-base font-semibold">
          <picture>
            <source srcSet={ME.photo.webp} type="image/webp" />
            <img src={ME.photo.jpg} alt="" width="28" height="28" className="h-7 w-7 rounded-full object-cover" />
          </picture>
          {ME.name}
        </Link>
        <nav aria-label="Chapters" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted sm:gap-x-5">
          {CHAPTERS.map((c) => (
            <Link key={c.id} to={`${base || ""}/#${c.id}`} className="rounded hover:text-text focus-visible:text-text">
              <span className="hidden sm:inline">{c.label}</span>
              <span className="sm:hidden">{c.short}</span>
            </Link>
          ))}
          <a href={ME.resume} target="_blank" rel="noopener noreferrer" className="font-medium text-text hover:text-live">
            Resume
          </a>
        </nav>
      </div>
    </header>
  );
}

// "01 · The shop floor" over a section title
function ChapterTitle({ id, title, sub }) {
  const c = CHAPTERS.find((x) => x.id === id);
  return (
    <div className="mb-8 max-w-2xl">
      <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-live">
        <span className="rounded-full border border-live/40 px-2 py-0.5 tabular-nums">{c.n}</span>
        {c.label}
      </p>
      <h2 id={`${id}-title`} className="mt-3 font-display text-2xl font-semibold sm:text-4xl text-balance">
        {title}
      </h2>
      {sub && <p className="mt-3 text-base text-text-muted text-pretty sm:text-lg">{sub}</p>}
    </div>
  );
}

// A screenshot opened full size, with what I designed in it. Keyboard:
// focus moves to Close, Tab stays inside, Escape closes, and focus goes
// back to the screen that opened it.
function Lightbox({ screen, onClose }) {
  const panel = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector("button")?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll("button, a[href]")];
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [onClose]);
  return createPortal(
    <div
      className="pop-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-8"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lightbox-title"
        aria-describedby="lightbox-note"
        className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h3 id="lightbox-title" className="font-semibold">
              {screen.title}
            </h3>
            <p id="lightbox-note" className="mt-0.5 text-sm text-text-muted">
              {screen.note}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-text-muted hover:bg-surface-muted hover:text-text">
            <LuX size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 overflow-auto bg-bg p-2">
          <img src={screen.src} alt={screen.alt} width={screen.width} height={screen.height} decoding="async" className="mx-auto h-auto w-full rounded-lg" />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Home({ base }) {
  const [open, setOpen] = useState(null);
  const { hash } = useLocation();
  useMeta({ title: `${ME.name} · ${ME.title}`, description: ME.description });

  // Header links to chapters (#floor, #work, #process, #about)
  useEffect(() => {
    if (!hash) return undefined;
    const el = document.getElementById(hash.slice(1));
    if (!el) return undefined;
    const t = setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }, 50);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <main id="main" tabIndex={-1} className="outline-none">
      {/* Banner: who I am, with my photo */}
      <section aria-labelledby="hero-title" className="relative overflow-hidden border-b border-border px-4">
        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 pt-14 pb-16 sm:pt-20 sm:pb-24 md:grid-cols-[minmax(0,1fr)_auto] md:gap-14">
          <div className="order-2 md:order-1">
            <p className="animate-appear inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-live motion-safe:animate-pulse" aria-hidden="true" /> {ME.location} · open to product design roles
            </p>
            <h1
              id="hero-title"
              className="animate-appear mt-6 bg-linear-to-r from-text to-text-muted bg-clip-text font-display text-3xl leading-tight font-semibold text-balance text-transparent sm:text-5xl sm:leading-tight"
            >
              {ME.role}
            </h1>
            <p className="animate-appear mt-5 max-w-2xl text-base font-medium text-text-muted opacity-0 [animation-delay:100ms] sm:text-lg text-pretty">
              {ME.intro}
            </p>
            <div className="animate-appear mt-8 flex flex-wrap gap-3 opacity-0 [animation-delay:250ms]">
              <Button href="#floor" variant="primary" size="lg">
                <span className="flex items-center gap-2">
                  Start the story <LuArrowRight size={16} aria-hidden="true" />
                </span>
              </Button>
              <Button href={`mailto:${ME.email}`} variant="secondary" size="lg">
                <span className="flex items-center gap-2">
                  <LuMail size={16} aria-hidden="true" /> Say hello
                </span>
              </Button>
              <Button href={ME.resume} variant="secondary" size="lg">
                <span className="flex items-center gap-2">
                  <LuDownload size={16} aria-hidden="true" /> Resume (PDF)
                </span>
              </Button>
            </div>
          </div>
          <div className="animate-appear order-1 mx-auto md:order-2">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full bg-live/20 blur-2xl" aria-hidden="true" />
              <picture>
                <source srcSet={ME.photo.webp} type="image/webp" />
                <img
                  src={ME.photo.jpg}
                  alt={ME.photo.alt}
                  width="640"
                  height="640"
                  fetchPriority="high"
                  className="relative h-44 w-44 rounded-full border border-border object-cover ring-4 ring-live/30 sm:h-56 sm:w-56 md:h-72 md:w-72"
                />
              </picture>
            </div>
          </div>
        </div>
        <Glow variant="center" className="opacity-50" />
      </section>

      {/* Chapter 1: the shop floor */}
      <section id="floor" aria-labelledby="floor-title" className="scroll-mt-16 border-b border-border px-4 py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <ChapterTitle id="floor" title={FLOOR.title} />
            <div className="space-y-4 text-base text-text-muted sm:text-lg">
              {FLOOR.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>
          <dl className="grid content-center gap-3">
            {FLOOR.facts.map(([value, label]) => (
              <div key={label} className="rounded-2xl border border-border bg-surface p-5">
                <dt className="sr-only">{label}</dt>
                <dd className="font-display text-3xl font-semibold text-live">{value}</dd>
                <dd className="mt-1 text-sm text-text-muted">{label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Chapter 2: SyncStock, the full application */}
      <section id="work" aria-labelledby="work-title" className="scroll-mt-16 border-b border-border px-4 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <ChapterTitle
            id="work"
            title="So I designed and built SyncStock"
            sub="A restock-alert platform and Shopify sales channel for sneaker and streetwear stores. I designed every screen and built it end to end, from the database to Shopify's App Store review. Here's the whole thing."
          />
          <ul className="mb-5 flex flex-wrap gap-2" aria-label="What it involved">
            {STACK.map((s) => (
              <li key={s} className="rounded-full border border-border px-3 py-1 text-xs text-text-muted">
                {s}
              </li>
            ))}
            <li>
              <a
                href={ME.site}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-live/40 px-3 py-1 text-xs font-medium text-live hover:bg-live/10"
              >
                Visit syncstock.io <LuExternalLink size={12} aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          </ul>

          <ScrollReveal>
            <figure className="overflow-hidden rounded-2xl border border-border bg-surface">
              <video
                className="block aspect-video w-full bg-black"
                src="/portfolio/syncstock-walkthrough.mp4"
                poster="/portfolio/walkthrough-poster.jpg"
                width="1280"
                height="720"
                controls
                preload="none"
                playsInline
                aria-label="SyncStock walkthrough video, 8 minutes"
              />
              <figcaption className="border-t border-border px-4 py-3 text-sm text-text-muted">
                Press play for the full tour I recorded for Shopify's app review: installing it, the Shopify admin app, publishing products, the shopper site
                and alerts (8 min).
              </figcaption>
            </figure>
          </ScrollReveal>

          <div className="mt-16">
            <h3 className="font-display text-xl font-semibold sm:text-2xl">The merchant dashboard, live</h3>
            <p className="mt-1 max-w-2xl text-sm text-text-muted sm:text-base">
              This isn't a screenshot. It's SyncStock's own dashboard component running right here, with sample data in place of a real store's.
            </p>
            <div className="mt-5 rounded-2xl bg-border/50 p-1.5 sm:p-2">
              <div className="overflow-hidden rounded-[1.1rem] border border-border shadow-2xl">
                <DashboardPreview />
              </div>
            </div>
          </div>

          <div className="mt-16">
            <h3 className="font-display text-xl font-semibold sm:text-2xl">Every part of the app</h3>
            <p className="mt-1 text-sm text-text-muted sm:text-base">Tap any screen to see it full size, with a note on what I designed.</p>
            <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SCREENS.map((s) => (
                <li key={s.src}>
                  <button
                    type="button"
                    onClick={() => setOpen(s)}
                    aria-label={`Open ${s.title} full size`}
                    className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-text-muted"
                  >
                    <img
                      src={s.src}
                      alt={s.alt}
                      width={s.width}
                      height={s.height}
                      loading="lazy"
                      decoding="async"
                      className="aspect-video h-auto w-full object-cover object-top transition-transform motion-safe:group-hover:scale-[1.02]"
                    />
                    <span className="block p-3">
                      <span className="block text-sm font-semibold">{s.title}</span>
                      <span className="mt-0.5 block text-xs text-text-muted">{s.note}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* SyncStock's real shopper components, then the alert demo */}
      <ShopperPreviewSection />
      <section aria-labelledby="try-title" className="border-b border-border px-4 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-wider text-live">Your turn</p>
            <h2 id="try-title" className="mt-3 font-display text-2xl font-semibold sm:text-4xl text-balance">
              Try an alert yourself
            </h2>
            <p className="mt-3 text-base text-text-muted sm:text-lg">
              Set an alert, simulate a restock, and see whether it would reach you. This runs SyncStock's real matching rules in your browser. Nothing is
              saved or sent.
            </p>
          </div>
          <MockAlertDemo kind="sneakers" />
        </div>
      </section>

      {/* Chapter 3: how I design */}
      <section id="process" aria-labelledby="process-title" className="scroll-mt-16 border-b border-border px-4 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <ChapterTitle
            id="process"
            title="How I design: listen, sketch, measure, ship"
            sub="Every feature starts with a real problem and a set of wireframes I review with the store before any code. Here are three recent ones, start to finish."
          />
          <ol className="flex flex-col gap-4">
            {CASES.map((c, i) => (
              <li key={c.slug}>
                <Link
                  to={`${base}/work/${c.slug}`}
                  className="group flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-text-muted sm:flex-row sm:items-center"
                >
                  <img
                    src={c.image}
                    alt={c.alt}
                    width={c.width}
                    height={c.height}
                    loading="lazy"
                    decoding="async"
                    className="aspect-video h-auto w-full shrink-0 rounded-lg border border-border object-cover object-top sm:w-64"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-text-muted">
                      Case study {i + 1} · {c.short}
                    </span>
                    <span className="mt-1 block font-display text-lg font-semibold text-balance">{c.title}</span>
                    <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-live">
                      Read the story <LuArrowRight size={14} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Chapter 4: what's next */}
      <section id="about" aria-labelledby="about-title" className="scroll-mt-16 px-4 py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-[auto_minmax(0,1fr)]">
          <picture className="mx-auto md:mx-0">
            <source srcSet={ME.photo.webp} type="image/webp" />
            <img
              src={ME.photo.jpg}
              alt={ME.photo.alt}
              width="640"
              height="640"
              loading="lazy"
              decoding="async"
              className="h-40 w-40 rounded-3xl border border-border object-cover sm:h-52 sm:w-52"
            />
          </picture>
          <div>
            <ChapterTitle id="about" title={NEXT.title} />
            <div className="space-y-4 text-base text-text-muted sm:text-lg">
              {NEXT.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
              <p className="text-text">Thanks for taking the walk with me. I'd love to hear from you.</p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button href={`mailto:${ME.email}`} variant="primary">
                <span className="flex items-center gap-2">
                  <LuMail size={16} aria-hidden="true" /> {ME.email}
                </span>
              </Button>
              <Button href={ME.resume} variant="secondary">
                <span className="flex items-center gap-2">
                  <LuDownload size={16} aria-hidden="true" /> Download resume
                </span>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {open && <Lightbox screen={open} onClose={() => setOpen(null)} />}
    </main>
  );
}

function CaseStudy({ base }) {
  const { slug } = useParams();
  const i = CASES.findIndex((c) => c.slug === slug);
  const c = CASES[i];
  useMeta({
    title: c ? `${c.title} · ${ME.name}` : `${ME.name} · ${ME.title}`,
    description: c ? c.problem : ME.description,
    path: c ? `/work/${c.slug}` : "",
  });
  // A block body: newer browsers return a Promise from scrollTo, which
  // React would take as the effect's cleanup and crash on
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);
  if (!c) {
    return (
      <main id="main" className="mx-auto max-w-3xl px-4 py-24">
        <p className="text-text-muted">That case study doesn't exist.</p>
        <Link to={base || "/"} className="mt-4 inline-block underline">
          Back to the start
        </Link>
      </main>
    );
  }
  const prev = CASES[(i - 1 + CASES.length) % CASES.length];
  const next = CASES[(i + 1) % CASES.length];
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-12 outline-none sm:py-20">
      <nav aria-label="Breadcrumb">
        <Link to={`${base || ""}/#process`} className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text">
          <LuArrowLeft size={15} aria-hidden="true" /> Back to how I design
        </Link>
      </nav>
      <article>
        <p className="mt-6 text-xs font-medium uppercase tracking-wider text-live">
          Case study {i + 1} of {CASES.length} · {c.short}
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold sm:text-5xl text-balance">{c.title}</h1>
        <ul className="mt-4 flex flex-wrap gap-2 text-xs text-text-muted" aria-label="About this project">
          {["Role: design and build", c.date, "Shipped"].map((t) => (
            <li key={t} className="rounded-full border border-border px-3 py-1">
              {t}
            </li>
          ))}
        </ul>

        <h2 className="mt-12 text-xs font-medium uppercase tracking-wider text-live">Where it started</h2>
        <p className="mt-3 text-lg text-text text-pretty">{c.problem}</p>
        <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {c.stats.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-surface p-4">
              <dt className="text-xs text-text-muted">{label}</dt>
              <dd className="mt-1 font-display text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-12 text-xs font-medium uppercase tracking-wider text-live">What I sketched</h2>
        <p className="mt-3 text-text-muted">{c.wireframeNote}</p>
        <figure className="mt-4">
          <img src={c.image} alt={c.alt} width={c.width} height={c.height} decoding="async" className="h-auto w-full rounded-2xl border border-border" />
          <figcaption className="mt-2 text-xs text-text-muted">The actual wireframes, before any code.</figcaption>
        </figure>

        <h2 className="mt-12 text-xs font-medium uppercase tracking-wider text-live">The decisions I made</h2>
        <ul className="mt-3 space-y-3">
          {c.decisions.map((d) => (
            <li key={d} className="flex gap-3 text-text">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-live" aria-hidden="true" />
              <span className="text-pretty">{d}</span>
            </li>
          ))}
        </ul>

        <h2 className="mt-12 text-xs font-medium uppercase tracking-wider text-live">How it turned out</h2>
        <p className="mt-3 text-lg text-text text-pretty">{c.result}</p>
      </article>

      <nav aria-label="More case studies" className="mt-16 grid gap-3 border-t border-border pt-6 sm:grid-cols-2">
        <Link to={`${base}/work/${prev.slug}`} className="rounded-xl border border-border p-4 hover:border-text-muted">
          <span className="block text-xs text-text-muted">← Previous story</span>
          <span className="mt-1 block text-sm font-medium text-balance">{prev.title}</span>
        </Link>
        <Link to={`${base}/work/${next.slug}`} className="rounded-xl border border-border p-4 hover:border-text-muted sm:text-right">
          <span className="block text-xs text-text-muted">Next story →</span>
          <span className="mt-1 block text-sm font-medium text-balance">{next.title}</span>
        </Link>
      </nav>
    </main>
  );
}

// Appears after scrolling a screen down
function BackToTopButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > window.innerHeight);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
      aria-label="Back to top"
      className="fixed right-4 bottom-4 z-40 grid h-11 w-11 place-items-center rounded-full border border-border bg-surface/90 text-text shadow-lg backdrop-blur hover:border-text-muted"
    >
      <LuArrowUp size={18} aria-hidden="true" />
    </button>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border px-4 py-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 text-sm text-text-muted">
        <span>
          © {new Date().getFullYear()} {ME.name} · {ME.location}
        </span>
        <span className="flex flex-wrap gap-4">
          <a href={`mailto:${ME.email}`} className="hover:text-text">
            {ME.email}
          </a>
          <a href={ME.site} target="_blank" rel="noopener noreferrer" className="hover:text-text">
            syncstock.io<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </span>
      </div>
    </footer>
  );
}

export default function Portfolio({ base = "" }) {
  return (
    <div className="min-h-screen overflow-x-clip bg-bg text-text">
      <SkipLink />
      <Header base={base} />
      <Routes>
        <Route path="/" element={<Home base={base} />} />
        <Route path="/work/:slug" element={<CaseStudy base={base} />} />
        <Route path="*" element={<Home base={base} />} />
      </Routes>
      <Footer />
      <BackToTopButton />
    </div>
  );
}

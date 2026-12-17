import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuPlus, LuSlidersHorizontal, LuX } from "react-icons/lu";
import { inApp } from "../../lib/inApp.js";

// The shopper dashboard's tabs, Filters and "Track a new item", kept in
// reach on long lists. Shown once the shopper has scrolled a screen down
// (the same moment as Back to top: components/ui/BackToTop.jsx):
//   desktop (lg+): a bar under the header, tabs on the left, Filters and
//                  Track on the right
//   phones and tablets: a dock along the bottom, icon over label
// Filters opens a panel with the page's own filter controls (children): a
// sheet from the bottom on phones, a centered box on wider screens.
//   tabs: [{ key, label, short, icon }]; active: the tab on screen
//   onTab(key); filters: whether this tab has filters; activeCount: how
//   many are on (a badge); trackTo: where Track goes (none hides it);
//   onClear: clears every filter (a Clear button beside Show results; none
//   hides it)
export default function FloatingDock({ tabs, active, onTab, filters = false, activeCount = 0, trackTo, onClear, children }) {
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const check = () => setShown(window.scrollY > window.innerHeight);
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // In the phone app the dock is the app's tab bar, so it always shows
  const visible = shown || open || inApp();
  const hiddenProps = { tabIndex: visible ? 0 : -1 };
  const badge = activeCount > 0 && (
    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-live px-1.5 text-[11px] font-semibold text-bg">
      {activeCount}
    </span>
  );

  return (
    <>
      {/* Desktop: a bar under the header */}
      <div
        aria-hidden={!visible}
        className={`fixed inset-x-0 top-16 z-30 hidden border-b border-border bg-bg/90 shadow-[0_1px_1px_rgb(0_0_0/0.12),0_4px_8px_rgb(0_0_0/0.12),0_12px_24px_rgb(0_0_0/0.18)] backdrop-blur transition-all duration-200 lg:block ${
          visible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
        }`}
      >
        <nav aria-label="Dashboard" className="mx-auto flex h-14 max-w-6xl items-center gap-1.5 px-10">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              {...hiddenProps}
              onClick={() => onTab(t.key)}
              aria-current={active === t.key ? "page" : undefined}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                active === t.key ? "bg-surface-muted text-text" : "text-text-muted hover:bg-text/5 hover:text-text"
              }`}
            >
              <t.icon size={16} aria-hidden="true" />
              {t.label}
            </button>
          ))}
          <span className="flex-1" />
          {filters && (
            <button
              type="button"
              {...hiddenProps}
              onClick={() => setOpen(true)}
              aria-label={activeCount ? `Filters, ${activeCount} on` : "Filters"}
              className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-muted"
            >
              <LuSlidersHorizontal size={16} aria-hidden="true" />
              Filters
              {badge}
            </button>
          )}
          {trackTo && (
            <Link
              to={trackTo}
              {...hiddenProps}
              className="btn-primary flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium"
            >
              <LuPlus size={16} aria-hidden="true" /> Track a new item
            </Link>
          )}
        </nav>
      </div>

      {/* Phones and tablets: a dock along the bottom */}
      <nav
        aria-label="Dashboard"
        aria-hidden={!visible}
        className={`fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-1 rounded-2xl border border-border bg-surface/95 p-1.5 shadow-[0_1px_1px_rgb(0_0_0/0.15),0_4px_8px_rgb(0_0_0/0.15),0_16px_32px_rgb(0_0_0/0.22),0_32px_64px_rgb(0_0_0/0.18)] backdrop-blur transition-all duration-200 lg:hidden ${
          visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            {...hiddenProps}
            onClick={() => onTab(t.key)}
            aria-current={active === t.key ? "page" : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[0.9625rem] py-1.5 text-[11px] font-medium transition-colors ${
              active === t.key ? "bg-surface-muted text-text" : "text-text-muted"
            }`}
          >
            <t.icon size={18} aria-hidden="true" />
            <span className="max-w-full truncate px-1">{t.short || t.label}</span>
          </button>
        ))}
        {filters && (
          <button
            type="button"
            {...hiddenProps}
            onClick={() => setOpen(true)}
            aria-label={activeCount ? `Filters, ${activeCount} on` : "Filters"}
            className="relative flex size-11 shrink-0 items-center justify-center rounded-[0.9625rem] border border-border text-text"
          >
            <LuSlidersHorizontal size={18} aria-hidden="true" />
            {activeCount > 0 && <span className="absolute -top-1.5 -right-1.5">{badge}</span>}
          </button>
        )}
        {trackTo && (
          <Link
            to={trackTo}
            {...hiddenProps}
            aria-label="Track a new item"
            className="btn-primary flex size-11 shrink-0 items-center justify-center rounded-[0.9625rem]"
          >
            <LuPlus size={20} aria-hidden="true" />
          </Link>
        )}
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="pop-backdrop absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="pop-panel relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-border bg-surface sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <LuSlidersHorizontal size={16} aria-hidden="true" /> Filters
              </p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close filters" className="text-text-muted hover:text-text">
                <LuX size={20} />
              </button>
            </div>
            {/* Each control takes the full width of the panel */}
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5 [&>*]:w-full [&>*]:min-w-0 [&>*]:flex-none">
              {children}
            </div>
            <div className="flex gap-3 border-t border-border p-4">
              {onClear && (
                <button
                  type="button"
                  onClick={onClear}
                  className="flex flex-none items-center gap-1.5 rounded-xl border border-border px-4 py-3 text-sm font-medium text-text transition-colors hover:bg-text/10"
                >
                  <LuX size={14} aria-hidden="true" /> Clear filters
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="btn-primary flex-1 rounded-xl py-3 text-sm font-semibold">
                Show results
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

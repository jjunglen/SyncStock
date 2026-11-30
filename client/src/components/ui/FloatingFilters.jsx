import { useEffect, useState } from "react";
import { LuSlidersHorizontal, LuX } from "react-icons/lu";

// A round "Filters" button in the bottom-left corner, shown once the
// shopper has scrolled a screen down (the same moment as Back to top,
// bottom right: components/ui/BackToTop.jsx), so the filters stay in reach
// on long lists. It opens a panel with the page's own filter controls
// (children): a sheet from the bottom on phones, a centered box on wider
// screens. activeCount: how many filters are on (a mint badge).
export default function FloatingFilters({ children, activeCount = 0, enabled = true }) {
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

  if (!enabled) return null;
  const visible = shown || open;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={activeCount ? `Filters, ${activeCount} on` : "Filters"}
        title="Filters"
        tabIndex={visible ? 0 : -1}
        aria-hidden={!visible}
        className={`fixed left-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex h-12 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-medium text-text shadow-lg transition-all duration-200 hover:bg-surface-muted sm:left-6 sm:bottom-6 ${
          visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <LuSlidersHorizontal size={18} aria-hidden="true" />
        Filters
        {activeCount > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-text">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="animate-appear relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-border bg-surface sm:max-w-md sm:rounded-2xl">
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
            <div className="border-t border-border p-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-text transition hover:brightness-105"
              >
                Show results
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useEffect, useRef } from "react";
import { LuInfo, LuTriangleAlert } from "react-icons/lu";

// The one layout for merchant setup, steps 1 to 5 (ConnectShopify,
// OnboardingSteps, TurnOnButton). A phone gets the whole screen; from a
// tablet up it's a card in the middle. Everything inside keeps to one
// spacing scale (8, 16, 24, 32) and one corner (rounded-field).
export const TOTAL_STEPS = 5;

// Shared by every control in setup, so heights and corners always match
export const fieldClass =
  "h-12 w-full rounded-field border border-border bg-surface-muted/60 px-4 text-base text-text placeholder:text-text-muted/70 transition-colors hover:border-text/20 focus:border-text/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-sm";
export const actionClass = "h-12! rounded-field! text-base! font-semibold! sm:text-sm!";

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-2 block text-xs text-text-muted">{hint}</span>}
    </label>
  );
}

export function Notice({ tone = "info", children }) {
  const problem = tone === "error";
  const Icon = problem ? LuTriangleAlert : LuInfo;
  return (
    <p
      role={problem ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-field px-4 py-3 text-sm ${problem ? "bg-danger/10 text-danger" : "bg-text/5 text-text"}`}
    >
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

// step: 1 to 5. name: the store's. title and text head the step; `actions`
// are its buttons. under a site header, pass `header`.
export default function SetupShell({ step, name, title, text, header, notice, actions, children }) {
  // A new step reads out its heading, and the keyboard carries on from there
  const heading = useRef(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  return (
    <main className={`flex min-h-screen flex-col bg-bg text-text sm:items-center sm:justify-center sm:px-6 ${header ? "pt-16 sm:py-24" : "sm:py-12"}`}>
      {header}
      <div className="w-full px-5 py-6 sm:max-w-[28rem] sm:rounded-[1.75rem] sm:border sm:border-border sm:bg-surface sm:p-8 sm:shadow-xl">
        <div className="flex items-baseline justify-between gap-4 text-xs text-text-muted">
          <span className="min-w-0 break-words">{name || "Getting started"}</span>
          <span className="shrink-0">Step {step} of {TOTAL_STEPS}</span>
        </div>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${i < step ? "bg-primary" : "bg-text/10"}`} />
          ))}
        </div>

        <div key={step} className="setup-step mt-8">
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight focus:outline-none">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">{text}</p>
          {children && <div className="mt-6">{children}</div>}
        </div>

        {notice && <div className="mt-6">{notice}</div>}
        <div className="mt-8">{actions}</div>
      </div>
    </main>
  );
}

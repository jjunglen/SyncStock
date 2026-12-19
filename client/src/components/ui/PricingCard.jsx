// Pricing card building blocks: a frosted frame, a raised header (plan,
// price, button) and a feature list. Adapted from a shadcn-style
// component to this site's colors and plain JSX. Used by
// components/marketing/PlanCard.jsx.

const join = (...classes) => classes.filter(Boolean).join(" ");

export function Card({ className, ...props }) {
  return (
    <div
      className={join(
        "relative w-full max-w-sm rounded-xl border border-border bg-surface/60 p-1.5 text-left shadow-xl backdrop-blur-xl",
        className,
      )}
      {...props}
    />
  );
}

export function Header({ className, children, glassEffect = true, ...props }) {
  return (
    <div className={join("relative mb-4 rounded-xl border border-border bg-surface-muted/60 p-4", className)} {...props}>
      {glassEffect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-48 max-h-full rounded-[inherit] bg-linear-to-b from-white/7 via-white/3 via-40% to-transparent"
        />
      )}
      <div className="relative flex h-full flex-col">{children}</div>
    </div>
  );
}

export function Plan({ className, ...props }) {
  return <div className={join("mb-8 flex items-center justify-between gap-3", className)} {...props} />;
}

export function PlanName({ className, ...props }) {
  return (
    <div className={join("flex items-center gap-2 text-sm font-medium text-text-muted [&_svg]:size-4", className)} {...props} />
  );
}

export function Badge({ className, ...props }) {
  return (
    <span className={join("rounded-full border border-text/20 px-2 py-0.5 text-xs text-text/80", className)} {...props} />
  );
}

export function Price({ className, ...props }) {
  return <div className={join("mb-3 flex items-end gap-1", className)} {...props} />;
}

export function MainPrice({ className, ...props }) {
  return <span className={join("text-4xl font-extrabold tracking-tight", className)} {...props} />;
}

export function Period({ className, ...props }) {
  return <span className={join("pb-1 text-sm text-text/80", className)} {...props} />;
}

// A crossed-out earlier price
export function OriginalPrice({ className, ...props }) {
  return <s className={join("ml-auto mr-1 text-lg text-text-muted", className)} {...props} />;
}

export function Description({ className, ...props }) {
  return <p className={join("text-xs text-text-muted", className)} {...props} />;
}

export function Body({ className, ...props }) {
  return <div className={join("space-y-6 p-3", className)} {...props} />;
}

export function List({ className, ...props }) {
  return <ul className={join("space-y-3", className)} {...props} />;
}

export function ListItem({ icon, className, children, ...props }) {
  return (
    <li className={join("flex items-start gap-3 text-sm text-text-muted", className)} {...props}>
      {icon && <span className="mt-0.5 shrink-0 [&_svg]:size-4">{icon}</span>}
      <span>{children}</span>
    </li>
  );
}

export function Separator({ className, children, ...props }) {
  return (
    <div className={join("flex items-center gap-3 text-sm text-text-muted", className)} {...props}>
      <span className="h-px flex-1 bg-text-muted/40" />
      <span className="shrink-0">{children}</span>
      <span className="h-px flex-1 bg-text-muted/40" />
    </div>
  );
}

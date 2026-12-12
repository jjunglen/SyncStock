// Crossfade two icons with blur (App.css .swap-icon): `on` shows `onIcon`,
// otherwise `offIcon`. Both stay in place, so the button never jumps.
export default function SwapIcon({ on, onIcon, offIcon, className = "" }) {
  return (
    <span className={`swap-icon ${className}`} aria-hidden="true">
      <span data-on={String(!on)} className="flex">{offIcon}</span>
      <span data-on={String(!!on)} className="flex">{onIcon}</span>
    </span>
  );
}

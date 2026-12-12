import { useState } from "react";
import { Link } from "react-router-dom";
import { LuBellPlus, LuBellRing } from "react-icons/lu";
import SwapIcon from "../ui/SwapIcon.jsx";
import usePulse from "../../lib/usePulse.js";
import { showToast } from "../../lib/toast.js";
import { hasSizeChoice, quickTrack, trackedMessage, trackSignupPath, useTracked } from "../../lib/quickTrack.js";
import TrackSizesModal from "./TrackSizesModal.jsx";

// The bell on a product card: opens the size picker (TrackSizesModal),
// or for an item with no sizes tracks it in one tap (lib/quickTrack.js).
// Green once any size is tracked; tapping it again adds more sizes.
// Signed out, it goes to sign-up and the dashboard opens the picker
// afterwards (?track=).
// Sits in the card's price row (variant "row": a quiet icon button) and
// keeps its taps, so they never open the product too.

const stop = (e) => {
  e.preventDefault();
  e.stopPropagation();
};

export default function TrackButton({ item, signedIn, className = "", variant = "photo" }) {
  const isTracked = useTracked(signedIn);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  // Doherty threshold: a one-tap track shows as done the moment it's
  // tapped (the bell rings while the server catches up; undone if it fails)
  const tracked = isTracked(item) || busy;
  const pulse = usePulse(tracked);

  const row = variant === "row";
  const base = row
    ? `tap-target inline-flex size-8 items-center justify-center rounded-lg border border-transparent transition-colors ${className}`
    : `inline-flex h-9 w-9 items-center justify-center rounded-full border shadow-sm transition-colors ${className}`;
  const idle = row
    ? "text-text-muted hover:bg-text/5 hover:text-text"
    : "border-black/10 bg-white/90 text-neutral-800 hover:bg-white";
  const label = tracked ? `Tracking ${item.product_name}` : `Track ${item.product_name}`;

  if (signedIn === false) {
    return (
      <Link
        to={trackSignupPath(item)}
        onClick={(e) => e.stopPropagation()}
        rel="nofollow"
        aria-label={label}
        title="Track this"
        className={`${base} ${idle}`}
      >
        <LuBellPlus size={16} aria-hidden="true" />
      </Link>
    );
  }

  const handleClick = async (e) => {
    stop(e);
    if (busy || !signedIn) return;
    if (hasSizeChoice(item)) {
      setPicking(true);
      return;
    }
    if (tracked) {
      showToast({ message: "You're already tracking this", link: { to: "/store/dashboard?tab=alerts", label: "Your alerts" } });
      return;
    }
    setBusy(true);
    try {
      const result = await quickTrack(item);
      showToast({ message: trackedMessage(result), link: { to: "/store/dashboard?tab=alerts", label: "Your alerts" } });
    } catch (err) {
      showToast({ tone: "error", message: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      aria-pressed={tracked}
      title={tracked ? "Tracking" : "Track this"}
      className={`${base} ${pulse} ${
        tracked ? (row ? "text-live hover:bg-text/5" : "track-on") : idle
      }`}
    >
      <SwapIcon on={tracked} onIcon={<LuBellRing size={16} />} offIcon={<LuBellPlus size={16} />} />
    </button>
    {picking && <TrackSizesModal item={item} onClose={() => setPicking(false)} />}
    </>
  );
}

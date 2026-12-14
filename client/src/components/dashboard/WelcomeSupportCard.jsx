import { useState } from "react";
import { LuLifeBuoy, LuX, LuExternalLink } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import { useMyStore } from "../../lib/myStore.js";
import { WALKTHROUGH_URL } from "../../lib/support.js";

// Top of the dashboard for a new store's first 30 days: a person to ask,
// and a walkthrough call. "Dismiss" hides it on this device for good.
const DAYS = 30;
const dismissKey = (id) => `syncstock_welcome_support_${id}`;

const isDismissed = (id) => {
  try {
    return localStorage.getItem(dismissKey(id)) === "1";
  } catch {
    return false;
  }
};

// Signed up within the last DAYS days
const isNewStore = (createdAt) => (Date.now() - new Date(createdAt).getTime()) / 86400000 <= DAYS;

export default function WelcomeSupportCard() {
  const store = useMyStore();
  const [hidden, setHidden] = useState(false);
  if (!store?.created_at || hidden || isDismissed(store.id)) return null;
  if (!isNewStore(store.created_at)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissKey(store.id), "1");
    } catch {
      // Storage blocked: hidden until the page reloads
    }
    setHidden(true);
  };

  return (
    <section
      aria-labelledby="welcome-support-title"
      className="animate-appear relative mb-4 rounded-xl border border-primary/30 bg-primary/5 p-5 sm:p-6"
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="absolute right-3 top-3 rounded-lg p-1.5 text-text-muted transition-colors hover:bg-text/5 hover:text-text"
      >
        <LuX size={16} aria-hidden="true" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <div className="shrink-0 rounded-lg bg-primary/10 p-2">
          <LuLifeBuoy size={18} className="text-text" aria-hidden="true" />
        </div>
        <div>
          <h2 id="welcome-support-title" className="font-semibold">
            Welcome to SyncStock — we're here to help
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Questions while you get set up? A real person replies, usually within a day. Or book a 30-minute
            walkthrough and we'll set it up together.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 sm:pl-11">
        <Button to="/help" variant="primary" size="sm">
          Ask a question
        </Button>
        {WALKTHROUGH_URL ? (
          <Button href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer" variant="secondary" size="sm" suffix={<LuExternalLink size={13} aria-hidden="true" />}>
            Book a walkthrough
          </Button>
        ) : (
          <Button to="/help?topic=walkthrough" variant="secondary" size="sm">
            Book a walkthrough
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={dismiss}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}

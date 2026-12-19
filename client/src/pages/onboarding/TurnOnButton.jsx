import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuBellRing, LuCircleCheck, LuExternalLink } from "react-icons/lu";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import BlackHoleBackground from "../../components/ui/BlackHoleBackground.jsx";
import { useThemeSetup, allowThemeAccess, openThemeEditor } from "../../lib/themeSetup.js";
import { IN_SHOPIFY_ADMIN } from "../../lib/shopifyAdmin.js";

// Merchant setup, step 5 (the last): the floating "Restock alerts" button
// on the store's theme. Shopify sends merchants here once their plan is
// approved (billingCallback, store.controller.js). Shopify only lets the
// merchant switch an app's button on, so this opens the theme editor with
// it ready and they click Save. The store is already live by now, so it
// can be skipped; the dashboard keeps a notice until the button is on.

const DONE_PATH = IN_SHOPIFY_ADMIN ? "/channel" : "/dashboard";
// How often to look again while this page is on screen (it also looks as
// soon as they come back from the theme editor's tab)
const CHECK_MS = 12 * 1000;

export default function TurnOnButton() {
  const navigate = useNavigate();
  const data = useThemeSetup(CHECK_MS);
  const [opened, setOpened] = useState(false);

  const status = data?.status;
  const on = !!status?.button_on;
  const needsAccess = !!status && !status.access;
  const link = data?.links?.button;
  const done = () => navigate(DONE_PATH, { replace: true });

  const open = () => {
    setOpened(true);
    openThemeEditor(link);
  };

  return (
    <div className="min-h-screen bg-bg text-text relative overflow-hidden flex items-center justify-center px-4 py-8">
      <div className="absolute inset-0 opacity-40 pointer-events-none">
        <BlackHoleBackground />
      </div>

      <div className="relative z-10 w-full max-w-sm space-y-4 rounded-xl border border-border bg-surface p-6">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-text-muted text-xs">
            <span>{on ? "All set" : "Last step"}</span>
            <span>Step 5 of 5</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: on ? "100%" : "90%" }}
            />
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 py-4 text-center" aria-live="polite">
          <div className={`flex size-14 items-center justify-center rounded-full ${on ? "bg-live/10" : "bg-primary/10"}`}>
            {on ? <LuCircleCheck size={26} className="text-live" /> : <LuBellRing size={26} className="text-text" />}
          </div>
          <div>
            <h1 className="font-semibold">{on ? "Your button is live" : "Turn on your Restock alerts button"}</h1>
            <p className="mt-1 text-text-muted text-sm">
              {on
                ? "Shoppers on your store can now sign up for restock alerts."
                : "This is how shoppers on your store find SyncStock. Without it, most will never see it."}
            </p>
          </div>

          {!on && !needsAccess && (
            <ol className="w-full space-y-2.5 rounded-xl border border-border bg-surface-muted p-4 mt-2 text-left text-sm">
              {[
                "Open your theme editor. The button is already switched on there.",
                "Click Save in the top right corner.",
                "Come back to this tab. We'll check it for you.",
              ].map((text, i) => (
                <li key={text} className="flex items-start gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-text/10 text-xs font-semibold">
                    {i + 1}
                  </span>
                  <span className="text-text-muted">{text}</span>
                </li>
              ))}
            </ol>
          )}

          {needsAccess && (
            <p className="text-text-muted text-sm">
              First, let SyncStock read your theme so we can check the button. We can&apos;t change anything in it.
            </p>
          )}

          {opened && !on && (
            <p className="flex items-center gap-2 text-xs text-text-muted">
              <Spinner size={14} /> Waiting for you to click Save in Shopify
            </p>
          )}
        </div>

        {on ? (
          <Button className="w-full" variant="primary" onClick={done}>
            Go to your dashboard
          </Button>
        ) : (
          <div className="space-y-2">
            {needsAccess ? (
              <Button className="w-full" variant="primary" onClick={allowThemeAccess}>
                Allow in Shopify
              </Button>
            ) : (
              <Button className="w-full" variant="primary" disabled={!link} onClick={open}>
                <span className="flex items-center justify-center gap-1.5">
                  {opened ? "Open theme editor again" : "Open theme editor"} <LuExternalLink size={14} aria-hidden="true" />
                </span>
              </Button>
            )}
            <button
              type="button"
              onClick={done}
              className="block w-full py-2 text-xs text-text-muted underline hover:text-text"
            >
              I&apos;ll do this later
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

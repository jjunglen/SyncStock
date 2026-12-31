import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LuCircleCheck, LuExternalLink } from "react-icons/lu";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import SetupShell, { Notice, TOTAL_STEPS, actionClass } from "./SetupShell.jsx";
import { useThemeSetup, allowThemeAccess, openThemeEditor } from "../../lib/themeSetup.js";
import { IN_SHOPIFY_ADMIN } from "../../lib/shopifyAdmin.js";
import { PLAN } from "../../lib/plan.js";

// Merchant setup, step 5 (the last): the floating "Restock alerts" button
// on the store's theme. Shopify sends merchants here after its plan approval
// page, approved or not (billingCallback, onboarding.controller.js). Shopify only lets the
// merchant switch an app's button on, so this opens the theme editor with
// it ready and they click Save. The store is already live by now, so it
// can be skipped; the dashboard keeps a notice until the button is on.

const DONE_PATH = IN_SHOPIFY_ADMIN ? "/channel" : "/dashboard";
// ?billing=: they picked the paid plan and it isn't on
const BILLING_NOTES = {
  declined: `${PLAN.name} wasn't approved in Shopify, so your store is live on Free. You can upgrade any time from your dashboard.`,
  error: `Your store is live on Free. We couldn't confirm ${PLAN.name} with Shopify yet. If you approved it, it will switch on by itself.`,
};
// How often to look again while this page is on screen (it also looks as
// soon as they come back from the theme editor's tab)
const CHECK_MS = 12 * 1000;

export default function TurnOnButton() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const billingNote = BILLING_NOTES[params.get("billing")];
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
    <SetupShell
      step={TOTAL_STEPS}
      name={on ? "All set" : "Last step"}
      title={on ? "Your button is live" : "Turn on your Restock alerts button"}
      text={
        on
          ? "Shoppers on your store can now sign up for restock alerts."
          : "This is how shoppers on your store find SyncStock. Without it, most will never see it."
      }
      actions={
        on ? (
          <Button className={actionClass} variant="primary" fullWidth onClick={done}>
            Go to your dashboard
          </Button>
        ) : (
          <div className="space-y-2">
            {needsAccess ? (
              <Button className={actionClass} variant="primary" fullWidth onClick={allowThemeAccess}>
                Allow in Shopify
              </Button>
            ) : (
              <Button className={actionClass} variant="primary" fullWidth disabled={!link} onClick={open} suffix={<LuExternalLink size={16} aria-hidden="true" />}>
                {opened ? "Open theme editor again" : "Open theme editor"}
              </Button>
            )}
            <Button className={`${actionClass} text-text-muted! hover:text-text!`} variant="ghost" fullWidth onClick={done}>
              I&apos;ll do this later
            </Button>
          </div>
        )
      }
    >
      {billingNote && (
        <div className="mb-6">
          <Notice>{billingNote}</Notice>
        </div>
      )}
      <div aria-live="polite">
        {on && <LuCircleCheck size={40} className="text-live" aria-hidden="true" />}

        {!on && !needsAccess && (
          <ol className="space-y-4 text-sm leading-relaxed">
            {[
              "Open your theme editor. The button is already switched on there.",
              "Click Save in the top right corner.",
              "Come back to this tab. We'll check it for you.",
            ].map((line, i) => (
              <li key={line} className="flex gap-4">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-text/10 text-xs font-semibold" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="min-w-0">{line}</span>
              </li>
            ))}
          </ol>
        )}

        {needsAccess && (
          <p className="text-sm leading-relaxed">
            First, let SyncStock read your theme so we can check the button. We can&apos;t change anything in it.
          </p>
        )}

        {opened && !on && (
          <p className="mt-6 flex items-center gap-2 text-sm text-text-muted">
            <Spinner size={14} /> Waiting for you to click Save in Shopify
          </p>
        )}
      </div>
    </SetupShell>
  );
}

import { useState } from "react";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import SetupShell, { Notice, actionClass } from "./SetupShell.jsx";
import { connectProblem, SUPPORT_EMAIL } from "../../lib/connectProblem.js";

// Setup can't go on: Shopify won't connect this store to SyncStock, or
// SyncStock can't show its prices (channel.service.js on the server). Says
// why and what to do, instead of putting an empty site live.
export default function ConnectProblem({ problem, step, name, busy, onRetry, onBack }) {
  const { title, text, steps } = connectProblem(problem);
  // Checked again and it's the same: say so, or the button seems dead
  const [tried, setTried] = useState(false);

  return (
    <SetupShell
      step={step}
      name={name}
      title={title}
      text={text}
      notice={tried && !busy && <Notice tone="error">We checked again, and it&apos;s still the same.</Notice>}
      actions={
        <>
          <div className="flex gap-3">
            {onBack && (
              <Button className={`${actionClass} px-6!`} variant="secondary" disabled={busy} onClick={onBack}>
                Back
              </Button>
            )}
            <Button
              className={`${actionClass} flex-1`}
              variant="primary"
              disabled={busy}
              onClick={() => {
                setTried(true);
                onRetry();
              }}
            >
              {busy ? <Spinner size={18} /> : onBack ? "Try again" : "Check again"}
            </Button>
          </div>
          <p className="mt-6 text-center text-sm text-text-muted">
            Need help?{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-text underline underline-offset-2">Email us</a>
          </p>
        </>
      }
    >
      {steps && (
        <ol className="space-y-4 text-sm leading-relaxed">
          {steps.map((line, i) => (
            <li key={line} className="flex gap-4">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-text/10 text-xs font-semibold" aria-hidden="true">
                {i + 1}
              </span>
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ol>
      )}
    </SetupShell>
  );
}

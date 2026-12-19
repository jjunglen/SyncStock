import { useEffect, useState } from "react";
import { LuMail } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import api from "../../lib/api.js";
import { PLAN } from "../../lib/plan.js";
import { IN_SHOPIFY_ADMIN, openInWholeWindow } from "../../lib/shopifyAdmin.js";

// The Free plan's meter on the dashboard: alert emails used this month,
// what wasn't sent, and the way to Starter. Other plans have no limit, so
// nothing shows (GET /store/usage, server planUsage.service.js).
export default function PlanUsageCard() {
  const [usage, setUsage] = useState(null);
  const [busy, setBusy] = useState(false);
  // Shopify sends merchants back here if they didn't approve the upgrade
  const [error, setError] = useState(() => {
    const billing = new URLSearchParams(window.location.search).get("billing");
    if (billing === "declined") return "The upgrade wasn't approved in Shopify, so you're still on the Free plan.";
    if (billing === "error") return "We couldn't confirm the upgrade with Shopify. Try again.";
    return "";
  });

  useEffect(() => {
    api
      .get("/store/usage")
      .then((res) => setUsage(res.data.data))
      .catch(() => {});
  }, []);

  if (!usage?.limit) return null;

  const { used, limit, held } = usage;
  const left = limit - used;
  const full = left <= 0;
  const low = !full && used >= limit * 0.8;
  const resets = new Date(usage.resets_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

  const upgrade = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api.post("/store/upgrade");
      const url = res.data.data.confirmation_url;
      // Shopify's approval page can't open inside the admin's frame
      if (IN_SHOPIFY_ADMIN) openInWholeWindow(url);
      else window.location.assign(url);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't start the upgrade. Try again.");
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="plan-usage-title"
      className={`mb-4 rounded-xl border bg-surface p-5 ${full ? "border-danger/40" : "border-border"}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <LuMail size={16} className="text-text-muted" aria-hidden="true" />
            <h2 id="plan-usage-title" className="text-sm font-semibold">
              Alert emails
            </h2>
            <span className="text-xs text-text-muted">Free plan</span>
          </div>
          <div
            role="progressbar"
            aria-labelledby="plan-usage-title"
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={used}
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className={`h-full rounded-full ${full ? "bg-danger" : low ? "bg-warn" : "bg-primary"}`}
              style={{ width: `${(used / limit) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-text-muted">
            <span className="font-medium text-text tabular-nums">
              {used} of {limit}
            </span>{" "}
            {full ? `used. Emails are paused until ${resets}; in-app and push alerts still go out.` : `used · resets ${resets}`}
          </p>
          {held > 0 && (
            <p className="mt-1 text-sm">
              {held.toLocaleString()} alert {held === 1 ? "email wasn't" : "emails weren't"} sent this month.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
        <div className="shrink-0 sm:text-right">
          <Button variant={full || low ? "primary" : "secondary"} size="sm" loading={busy} onClick={upgrade}>
            Get unlimited emails
          </Button>
          <p className="mt-1.5 text-xs text-text-muted">
            {PLAN.name}, ${PLAN.price}/month{usage.trial_days ? `, ${usage.trial_days} days free` : ""}
          </p>
        </div>
      </div>
    </section>
  );
}

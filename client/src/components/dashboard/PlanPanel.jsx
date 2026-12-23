import { useEffect, useState } from "react";
import { LuCheck, LuCreditCard } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import Switch from "../ui/Switch.jsx";
import api from "../../lib/api.js";
import { myStoreChanged } from "../../lib/myStore.js";
import { IN_SHOPIFY_ADMIN, openInWholeWindow } from "../../lib/shopifyAdmin.js";

const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const date = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

// Shopify sends merchants back here with ?billing= after its approval page
const AFTER = {
  active: { ok: true, text: "Your new plan is on." },
  declined: { text: "The change wasn't approved in Shopify, so your plan is the same." },
  error: { text: "We couldn't confirm the change with Shopify. Try again." },
};

function Meter({ label, used, limit, note }) {
  const full = used >= limit;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-text-muted">{used.toLocaleString()} of {limit.toLocaleString()}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
        <div className={`h-full rounded-full ${full ? "bg-danger" : used >= limit * 0.8 ? "bg-warn" : "bg-primary"}`} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
      {note && <p className="mt-2 text-xs text-text-muted">{note}</p>}
    </div>
  );
}

// "Unlimited emails · 200 texts a month · the phone app"
const includes = (plan, textsOn) =>
  [
    plan.email_limit ? `${plan.email_limit} alert emails a month` : "Unlimited alert emails",
    plan.texts > 0 && `${plan.texts.toLocaleString()} texts a month${textsOn ? "" : " (coming soon)"}`,
    plan.app && "the phone app",
  ]
    .filter(Boolean)
    .join(", ");

// The merchant's plan: what they have, what they've used this month, and
// changing it. Paid plans are approved on Shopify's own page; nothing
// changes until they do. GET /store/plans, POST /store/plan-change.
export default function PlanPanel() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(null); // { plan, app_addon, extra_cap }
  const [sure, setSure] = useState(false); // moving to Free, asked first
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(() => AFTER[new URLSearchParams(window.location.search).get("billing")] || null);

  const load = () =>
    api
      .get("/store/plans")
      .then((res) => {
        const { plan, app_addon, extra_cap } = res.data.data.current;
        setData(res.data.data);
        setPick({ plan, app_addon, extra_cap });
      })
      .catch(() => setFailed(true));
  useEffect(() => {
    load();
  }, []);

  if (failed) {
    return (
      <section className="mb-6 rounded-xl border border-border bg-surface p-6">
        <h3 className="font-semibold">Plan</h3>
        <p className="mt-2 text-sm text-text-muted">We couldn&apos;t load your plan. Refresh the page to try again.</p>
      </section>
    );
  }
  if (!data) return null;

  const { current, plans, usage, extra_text: extra } = data;
  const chosen = plans.find((p) => p.key === pick.plan);
  const same = ["plan", "app_addon", "extra_cap"].every((k) => pick[k] === current[k]);
  const price = chosen ? chosen.price + (pick.app_addon ? chosen.app_addon_price || 0 : 0) : 0;
  const choose = (plan) => {
    setSure(false);
    setNotice(null);
    setPick(plan === current.plan ? { plan, app_addon: current.app_addon, extra_cap: current.extra_cap } : { plan, app_addon: false, extra_cap: 0 });
  };

  const change = async () => {
    if (pick.plan === "free" && !sure) {
      setSure(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post("/store/plan-change", pick);
      const url = res.data.data.confirmation_url;
      if (url) {
        // Shopify's approval page can't open inside the admin's frame
        if (IN_SHOPIFY_ADMIN) openInWholeWindow(url);
        else window.location.assign(url);
        return;
      }
      await load();
      myStoreChanged();
      setOpen(false);
      setSure(false);
      setNotice({ ok: true, text: "You're on the Free plan now." });
    } catch (err) {
      setNotice({ text: err.response?.data?.message || "Couldn't change your plan. Try again." });
    }
    setBusy(false);
  };

  const { texts, emails } = usage;
  const extras = [texts.extra_used > 0 && `${texts.extra_used} extra sent this month`, texts.extra_left > 0 && `${texts.extra_left} extra left, already paid for`].filter(Boolean).join(". ");

  return (
    <section aria-labelledby="plan-title" className="mb-6 rounded-xl border border-border bg-surface p-6">
      <div className="mb-4 flex items-center gap-2">
        <LuCreditCard size={16} className="text-text-muted" aria-hidden="true" />
        <h3 id="plan-title" className="font-semibold">Plan</h3>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-lg font-semibold">{current.name}{current.app_addon && " with the app"}</p>
          <p className="text-sm text-text-muted">
            {current.billing_status === "frozen" ? "Paused: Shopify couldn't take the payment" : current.price ? `${money(current.price)} a month, on your Shopify bill` : "No charge"}
          </p>
        </div>
        {data.can_change && !open && <Button variant="secondary" onClick={() => { setOpen(true); setNotice(null); }}>Change plan</Button>}
      </div>

      {(emails.limit || (data.texts_on && texts.limit > 0)) && (
        <div className="mt-6 space-y-5">
          {emails.limit && <Meter label="Alert emails this month" used={emails.used} limit={emails.limit} note={`Starts over ${date(emails.resets_at)}`} />}
          {data.texts_on && texts.limit > 0 && <Meter label="Texts this month" used={texts.used} limit={texts.limit} note={extras || "Starts over on the 1st"} />}
        </div>
      )}

      {notice && !open && <p role="status" className={`mt-4 text-sm ${notice.ok ? "text-live" : "text-danger"}`}>{notice.text}</p>}

      {open && (
        <div className="mt-6 border-t border-border pt-6">
          <fieldset className="space-y-3">
            <legend className="mb-3 text-sm font-medium">Choose a plan</legend>
            {plans.map((p) => {
              const on = pick.plan === p.key;
              const locked = !p.for_sale && p.key !== current.plan;
              return (
                <label
                  key={p.key}
                  className={`relative flex gap-4 rounded-field border p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary/40 ${
                    locked ? "cursor-not-allowed border-border opacity-60" : on ? "cursor-pointer border-primary bg-text/5" : "cursor-pointer border-border hover:border-text/25"
                  }`}
                >
                  <input type="radio" name="plan" value={p.key} checked={on} disabled={locked || busy} onChange={() => choose(p.key)} className="sr-only" />
                  <span aria-hidden="true" className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary bg-primary text-primary-text" : "border-text/30"}`}>
                    {on && <LuCheck size={12} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{p.name}</span>
                      <span className="shrink-0 text-sm text-text-muted">
                        <span className="text-base font-semibold text-text">{money(p.price)}</span>/month
                      </span>
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-text-muted">{includes(p, data.texts_on)}</span>
                    {(p.key === current.plan || locked) && <span className="mt-2 inline-block rounded-full bg-text/5 px-2 py-0.5 text-xs text-text-muted">{locked ? "Coming soon" : "Your plan now"}</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>

          {chosen?.app_addon_price && (
            <div className="mt-4 flex items-center justify-between gap-4 rounded-field bg-surface-muted/60 p-4">
              <span className="min-w-0 text-sm">
                <span className="font-medium">Add the phone app</span>
                <span className="block text-text-muted">New shoppers can find your store in it. {money(chosen.app_addon_price)} a month more.</span>
                {!data.app_for_sale && <span className="mt-2 inline-block rounded-full bg-text/5 px-2 py-0.5 text-xs text-text-muted">Coming soon</span>}
              </span>
              <Switch label="Add the phone app" checked={pick.app_addon} disabled={busy || !data.app_for_sale} onChange={(app_addon) => setPick({ ...pick, app_addon })} />
            </div>
          )}

          {chosen?.extra_texts && data.texts_on && (
            <label className="mt-4 block rounded-field bg-surface-muted/60 p-4 text-sm">
              <span className="font-medium">When your {chosen.texts.toLocaleString()} texts run out</span>
              <span className="mt-1 block text-text-muted">Extra texts are {Math.round(extra.price * 100)}¢ each, bought {extra.block} at a time. You set the most you&apos;ll spend.</span>
              <select value={pick.extra_cap} disabled={busy} onChange={(e) => setPick({ ...pick, extra_cap: Number(e.target.value) })} className="mt-3 h-11 w-full rounded-field border border-border bg-surface px-3 text-base text-text focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm">
                {extra.caps.map((cap) => (
                  <option key={cap} value={cap}>{cap ? `Up to ${money(cap)} a month (${Math.round(cap / extra.price).toLocaleString()} more texts)` : "Stop texting until next month"}</option>
                ))}
              </select>
            </label>
          )}

          {sure && (
            <p role="alert" className="mt-4 text-sm leading-relaxed">
              Move to Free now? You&apos;ll have {plans[0].email_limit} alert emails a month and no texts or weekly reminders. {current.name} ends right away, and Shopify credits the days you haven&apos;t used.
            </p>
          )}
          {notice && <p role="alert" className="mt-4 text-sm text-danger">{notice.text}</p>}

          <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
            <Button loading={busy} disabled={same} variant={sure ? "danger" : "primary"} onClick={change}>
              {pick.plan === "free" ? "Move to Free" : same ? "Continue to Shopify" : `Continue to Shopify, ${money(price)}/month`}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setOpen(false); choose(current.plan); }}>
              Keep my plan
            </Button>
          </div>
          {pick.plan !== "free" && !same && (
            <p className="mt-3 text-xs leading-relaxed text-text-muted">
              You approve it on Shopify&apos;s page. {data.trial_days ? `Your first ${data.trial_days} days are free. ` : ""}Nothing changes until you do.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

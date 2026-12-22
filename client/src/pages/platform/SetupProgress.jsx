import { LuCheck, LuTriangleAlert } from "react-icons/lu";

// The platform admin's "Still setting up": where each merchant left off,
// what stopped them, and everything they did (server
// utils/setupProgress.js writes the words).

const day = (d) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const moment = (d) =>
  new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const ago = (d) => {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days < 1 ? "in the last day" : days === 1 ? "1 day ago" : `${days} days ago`;
};

function Step({ step, current }) {
  return (
    <li className="flex min-w-0 items-start gap-3">
      <span
        className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs ${
          step.done ? "border-transparent bg-text/10 text-text" : current ? "border-live text-live" : "border-border text-text-muted"
        }`}
      >
        {step.done ? <LuCheck size={13} aria-hidden="true" /> : <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      </span>
      <span className="min-w-0 text-sm leading-6">
        <span className={step.done || current ? "font-medium" : "text-text-muted"}>{step.label}</span>
        <span className={`block text-xs ${current && !step.done ? "text-live" : "text-text-muted"}`}>
          {step.done ? (step.at ? day(step.at) : "Done") : current ? "Stopped here" : "Not yet"}
        </span>
      </span>
    </li>
  );
}

function SetupCard({ store }) {
  const { setup } = store;
  return (
    <li className="p-5 sm:p-6 border-b border-border last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="min-w-0 break-words text-lg font-semibold">{store.name}</h3>
        <p className="text-xs text-text-muted">Last seen {ago(setup.last_seen_at)}</p>
      </div>
      <a
        href={`https://${store.shopify_domain}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block break-all py-1 text-sm underline-offset-2 text-text-muted underline hover:text-text"
      >
        {store.shopify_domain}
      </a>

      <p className="mt-3 text-sm leading-relaxed">{setup.stopped}</p>
      {setup.problem && (
        <p className="mt-4 flex items-start gap-3 rounded-field bg-danger/10 px-4 py-3 text-sm text-danger">
          <LuTriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            They got an error{setup.problem.times > 1 ? ` ${setup.problem.times} times` : ""}: {setup.problem.message}
          </span>
        </p>
      )}

      <ol className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4" aria-label={`${store.name}'s setup steps`}>
        {setup.steps.map((step) => (
          <Step key={step.key} step={step} current={step.key === setup.step} />
        ))}
      </ol>

      <details className="mt-4 -mb-2">
        <summary className="w-fit cursor-pointer py-3 text-sm text-text-muted hover:text-text">
          Everything they did ({setup.history.length})
        </summary>
        <ol className="mb-3 mt-2 space-y-4 border-l border-border pl-5">
          {setup.history.map((item, i) => (
            <li key={i} className="text-sm">
              <span className={`break-words ${item.ok ? "" : "text-danger"}`}>
                {item.text}
                {item.times > 1 && ` (${item.times} times)`}
              </span>
              <span className="block text-xs text-text-muted">{moment(item.at)}</span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

export default function SetupProgress({ stores }) {
  return (
    <>
      <h2 id="setup" className="font-semibold scroll-mt-32">Still setting up</h2>
      <p className="mb-3 text-xs text-text-muted">Where each merchant left off.</p>
      <ul className="mb-10 rounded-xl border border-border bg-surface">
        {stores.map((store) => (
          <SetupCard key={store.id} store={store} />
        ))}
      </ul>
    </>
  );
}

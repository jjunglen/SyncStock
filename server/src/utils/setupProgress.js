// Where a merchant left off in setup, in plain words, for the platform
// admin (GET /api/platform/overview). Built from what the store's own record
// says, plus its setup events; stores from before events were kept still get
// their steps.
const STEPS = ["account", "subdomain", "plan"];
const LABELS = { installed: "Installed", account: "Login", subdomain: "Site address", plan: "Plan" };
const FORM = { account: "login", subdomain: "site address", plan: "plan" };

const APPROVAL = {
  pending: "Chose the paid plan and was sent to Shopify to approve it, but hasn't.",
  declined: "Chose the paid plan, then didn't approve it in Shopify.",
  expired: "Chose the paid plan, but didn't approve it in Shopify before it expired.",
  cancelled: "Chose the paid plan, but it was cancelled in Shopify.",
  frozen: "Chose the paid plan, but Shopify couldn't charge them.",
};

const words = ({ event, ok, detail }) => {
  const problem = detail || "Something went wrong";
  switch (event) {
    case "installed": return "Installed SyncStock";
    case "reinstalled": return "Installed SyncStock again";
    case "uninstalled": return "Uninstalled SyncStock";
    case "opened_app": return "Opened SyncStock in Shopify";
    case "opened_setup": return `Opened setup at the ${FORM[detail] || "first"} step`;
    case "account": return ok ? "Created a login" : `Tried to create a login. They saw: ${problem}`;
    case "subdomain": return ok ? "Chose a site address" : `Tried to choose a site address. They saw: ${problem}`;
    case "plan": return ok ? "Chose the Free plan" : `Tried to choose a plan. They saw: ${problem}`;
    case "plan_approval": return "Chose the paid plan and was sent to Shopify to approve it";
    case "blocked": return `Couldn't go on. They saw: ${problem}`;
    case "plan_stopped": return `Didn't get the paid plan approved in Shopify${detail ? ` (${detail})` : ""}`;
    default: return event;
  }
};

const time = (d) => new Date(d).getTime();

// store: { onboarding_step, billing_status, created_at }; ownerAt: when the
// owner's login was made, or null; events: newest first
const setupProgress = (store, ownerAt, events = []) => {
  const step = STEPS.includes(store.onboarding_step) ? store.onboarding_step : "account";
  const at = STEPS.indexOf(step);
  const worked = (event) => events.find((e) => e.event === event && e.ok);
  const when = { installed: store.created_at, account: ownerAt || null, subdomain: worked("subdomain")?.created_at || null, plan: null };

  // The last thing that went wrong on the step they're on
  // ("blocked": this store can't be connected, whatever step it's on —
  // unless they've opened setup since without being stopped)
  const lastOpened = events.find((e) => e.event === "opened_setup");
  const stillBlocked = (e) => e.event === "blocked" && (!lastOpened || time(e.updated_at) >= time(lastOpened.updated_at));
  const failed = events.find((e) => (e.event === step || stillBlocked(e)) && !e.ok);
  const opened = events.filter((e) => e.event === "opened_setup" && e.detail === step).reduce((n, e) => n + e.times, 0);

  let stopped;
  if (step === "plan" && APPROVAL[store.billing_status]) stopped = APPROVAL[store.billing_status];
  else if (step === "plan") stopped = "Has a login and a site address, but hasn't chosen a plan.";
  else if (step === "subdomain") stopped = "Has a login, but hasn't chosen a site address.";
  else stopped = opened
    ? `Opened the login form${opened > 1 ? ` ${opened} times` : ""}, but hasn't created a login.`
    : "Installed SyncStock, but hasn't created a login.";

  const history = events.map((e) => ({ text: words(e), ok: e.ok, times: e.times, at: e.updated_at }));
  // From before events were kept
  if (ownerAt && !worked("account")) history.push({ text: words({ event: "account", ok: true }), ok: true, times: 1, at: ownerAt });
  if (!worked("installed")) history.push({ text: words({ event: "installed" }), ok: true, times: 1, at: store.created_at });
  history.sort((a, b) => time(b.at) - time(a.at));

  return {
    step,
    steps: ["installed", ...STEPS].map((key, i) => ({ key, label: LABELS[key], done: i <= at, at: when[key] })),
    stopped,
    problem: failed ? { message: failed.detail || "Something went wrong", times: failed.times, at: failed.updated_at } : null,
    last_seen_at: history[0].at,
    history: history.slice(0, 30),
  };
};

module.exports = { setupProgress };

import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FcGoogle } from "react-icons/fc";
import {
  LuCheck,
  LuTriangleAlert,
  LuEye,
  LuEyeOff,
} from "react-icons/lu";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import SwapIcon from "../../components/ui/SwapIcon.jsx";
import ConnectProblem from "./ConnectProblem.jsx";
import SetupShell, { Field, Notice, fieldClass, actionClass } from "./SetupShell.jsx";
import api from "../../lib/api.js";
import { PLAN, PLANS } from "../../lib/plan.js";
import { IN_SHOPIFY_ADMIN, openInWholeWindow, startShopifyInstall } from "../../lib/shopifyAdmin.js";

// Merchant setup, after connecting Shopify (step 1):
//   2. Create account → verify email (/email-verification)
//   3. Choose subdomain
//   4. Plan: live right away on Free; Starter starts once approved in Shopify
//   5. Restock alerts button on their theme (TurnOnButton.jsx)
// Progress is saved on the store (onboarding_step), so a merchant can
// leave and come back: logging in resumes at the saved step.

const RESERVED_SUBDOMAINS = ["www", "api", "app", "admin", "mail", "syncstock", "store"];
const isValidSubdomainFormat = (value) => {
  if (!value || value.length < 3 || value.length > 30) return false;
  if (!/^[a-z0-9-]+$/.test(value)) return false;
  if (value.startsWith("-") || value.endsWith("-")) return false;
  if (RESERVED_SUBDOMAINS.includes(value)) return false;
  return true;
};

const STEPS = ["account", "subdomain", "plan"]; // in order
// Where finished setup goes: the channel page inside the Shopify admin
// (its account section — App Store 5.7.10), else the dashboard
const DONE_PATH = IN_SHOPIFY_ADMIN ? "/channel" : "/dashboard";
// ?google_error= values the server sends back (google.auth.controller.js)
const GOOGLE_ERRORS = {
  google_cancelled: "Google sign-in was cancelled. Try again, or use your email.",
  google_failed: "Google sign-in didn't work. Try again, or use your email.",
};
const GLOBAL_STEP_OFFSET = 2; // "Connect Shopify" was step 1

export default function OnboardingSteps() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [current, setCurrent] = useState(0);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [loadError, setLoadError] = useState("");
  const [storeName, setStoreName] = useState("");
  // Shopify sends merchants back here if they declined billing, or it failed
  const [error, setError] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const billing = params.get("billing");
    if (billing === "declined") return "Billing wasn't approved in Shopify. Finish again to approve it and go live.";
    if (billing === "approved") return "Your plan is approved. One thing is left: connecting your store. Finish below, and you won't be charged twice.";
    if (billing === "error") return "We couldn't confirm billing with Shopify. Try again.";
    return GOOGLE_ERRORS[params.get("google_error")] || "";
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [plan, setPlan] = useState("free");
  // Why the store can't go live yet: { code, message } (ConnectProblem.jsx)
  const [problem, setProblem] = useState(null);
  const [checks, setChecks] = useState(0); // times they checked again

  const [subdomain, setSubdomain] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Find out where this merchant is. The setup link from the Shopify
  // connect step identifies the store before an account exists (sent as
  // X-Onboarding-Token by lib/api.js); after that, their login does.
  useEffect(() => {
    const token = searchParams.get("onboarding_token");
    if (token) {
      try {
        sessionStorage.setItem("onboarding_token", token);
      } catch {
        // storage blocked (e.g. inside the Shopify admin): not needed there
      }
    }

    // Back from Google, inside the Shopify admin: this creates their login
    const google = IN_SHOPIFY_ADMIN && searchParams.get("google");
    const finishGoogle = async () => {
      if (!google) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      try {
        await api.post("/auth/google/setup/finish", { token: google });
      } catch (err) {
        setError(err.response?.data?.message || GOOGLE_ERRORS.google_failed);
      }
    };

    finishGoogle()
      .then(() => api.get("/store/onboarding"))
      .then((res) => {
        const { step, logged_in, store_name, subdomain: saved, problem: found, paid_plan } = res.data.data;
        if (step === "complete") {
          navigate(DONE_PATH, { replace: true });
          return;
        }
        // Past the account step, only the logged-in owner can continue
        if (step !== "account" && !logged_in) {
          navigate(`/login?redirect=${encodeURIComponent("/onboarding/setup")}`, { replace: true });
          return;
        }
        setStoreName(store_name || "");
        setSubdomain(saved || "");
        setCurrent(Math.max(0, STEPS.indexOf(step)));
        setProblem(found || null);
        if (paid_plan) setPlan(paid_plan);
        setIsSubmitting(false);
        setStatus("ready");
      })
      .catch((err) => {
        // Open in the Shopify admin before SyncStock was approved on the
        // shop: Shopify's approval screen first
        if (err.response?.data?.code === "SHOPIFY_NOT_INSTALLED" && startShopifyInstall()) return;
        setLoadError(
          err.response?.data?.message || "We couldn't load your setup. Try again.",
        );
        setStatus("error");
      });
  }, [searchParams, navigate, checks]);

  const goTo = useCallback((index) => {
    setError("");
    setCurrent(index);
  }, []);

  const failWith = (err) =>
    setError(err.response?.data?.message || "Something went wrong. Please try again.");

  // Google doesn't open inside the Shopify admin's frame, so it takes the
  // whole window and comes back here
  const continueWithGoogle = async () => {
    setError("");
    setIsSubmitting(true);
    try {
      const res = await api.post("/auth/google/setup");
      openInWholeWindow(res.data.data.url);
    } catch (err) {
      failWith(err);
      setIsSubmitting(false);
    }
  };

  const handleNext = async () => {
    setError("");
    const step = STEPS[current];

    if (step === "account") {
      if (!fullName.trim() || !email.trim() || !password) {
        setError("Fill in your name, email, and password.");
        return;
      }
      setIsSubmitting(true);
      try {
        const res = await api.post("/auth/signup", { email, password, full_name: fullName });
        try {
          sessionStorage.removeItem("onboarding_token");
        } catch {
          // storage blocked: nothing saved to remove
        }
        // Inside the Shopify admin, Shopify already signs them in, so setup
        // carries on; the verification email still goes out for later
        if (res.data.data?.needs_verification && !IN_SHOPIFY_ADMIN) {
          const params = new URLSearchParams({ type: "merchant", email: res.data.data.email });
          navigate(`/email-verification?${params.toString()}`);
          return;
        }
        goTo(1); // already-verified account: straight on
      } catch (err) {
        failWith(err);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === "subdomain") {
      if (!isValidSubdomainFormat(subdomain)) {
        setError("3-30 characters, lowercase letters, numbers, and hyphens only.");
        return;
      }
      setIsSubmitting(true);
      try {
        await api.put("/store/subdomain", { subdomain });
        goTo(2);
      } catch (err) {
        failWith(err);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === "plan") {
      setIsSubmitting(true);
      try {
        const res = await api.put("/store/plan", { plan });
        const approvalUrl = res.data.data?.confirmation_url;
        // The store is live on Free now. Starter is approved in Shopify,
        // which sends them on to the button step either way
        if (approvalUrl) {
          // Inside the Shopify admin, Shopify's approval page takes the
          // whole window (it can't open inside the app's frame)
          if (IN_SHOPIFY_ADMIN) openInWholeWindow(approvalUrl);
          else window.location.assign(approvalUrl);
          return;
        }
        navigate("/onboarding/button", { replace: true });
      } catch (err) {
        // Shopify wouldn't connect the store: its own page, with the fix
        const { code, message } = err.response?.data || {};
        if (code) setProblem({ code, message });
        else failWith(err);
        setIsSubmitting(false);
      }
    }
  };

  // The currency is checked on loading setup; the rest by finishing again
  const tryAgain = () => {
    if (problem.code !== "CURRENCY") return handleNext();
    setIsSubmitting(true);
    setChecks((n) => n + 1);
  };

  if (status !== "ready") {
    return (
      <div className="min-h-screen bg-bg text-text flex items-center justify-center px-4">
        {status === "loading" ? (
          <Spinner size={24} />
        ) : (
          <div className="w-full max-w-[28rem] space-y-6 rounded-[1.75rem] border border-border bg-surface p-6 text-center sm:p-8">
            <LuTriangleAlert size={24} className="mx-auto text-danger" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-text-muted">{loadError}</p>
            {/* Inside the Shopify admin, reloading is the only fix (no login) */}
            {IN_SHOPIFY_ADMIN ? (
              <Button variant="primary" className="w-full" onClick={() => window.location.reload()}>
                Try again
              </Button>
            ) : (
            <div className="flex gap-2">
              <Button to="/login?redirect=%2Fonboarding%2Fsetup" variant="primary" className="flex-1 w-full">Log in</Button>
              <Button to="/onboarding" variant="secondary" className="flex-1 w-full">Connect Shopify</Button>
            </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (problem) {
    return (
      <ConnectProblem
        problem={problem}
        step={GLOBAL_STEP_OFFSET + current}
        name={storeName}
        busy={isSubmitting}
        onRetry={tryAgain}
        onBack={problem.code === "CURRENCY" ? null : () => setProblem(null)}
      />
    );
  }

  const step = STEPS[current];
  const heads = {
    account: ["Create your login", "Your store is connected. A login saves your progress."],
    subdomain: ["Choose your site address", "This is where shoppers browse your stock and set alerts."],
    plan: ["Choose your plan", "You can upgrade any time from your dashboard."],
  };
  const validAddress = isValidSubdomainFormat(subdomain);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!isSubmitting) handleNext();
      }}
    >
      <SetupShell
        step={GLOBAL_STEP_OFFSET + current}
        name={storeName}
        title={heads[step][0]}
        text={heads[step][1]}
        notice={error && <Notice tone="error">{error}</Notice>}
        actions={
          <div className="flex gap-3">
            {/* Back only from the plan: the login is already made */}
            {step === "plan" && (
              <Button className={`${actionClass} px-6!`} variant="secondary" disabled={isSubmitting} onClick={() => goTo(1)}>
                Back
              </Button>
            )}
            <Button type="submit" className={`${actionClass} flex-1`} variant="primary" disabled={isSubmitting}>
              {isSubmitting ? <Spinner size={18} /> : step !== "plan" ? "Continue" : plan === "free" ? "Start free" : "Continue to Shopify"}
            </Button>
          </div>
        }
      >
        {step === "account" && (
          <div className="space-y-4">
            {IN_SHOPIFY_ADMIN && (
              <>
                <Button className={actionClass} variant="secondary" fullWidth disabled={isSubmitting} onClick={continueWithGoogle} prefix={<FcGoogle size={18} aria-hidden="true" />}>
                  Continue with Google
                </Button>
                <div className="flex items-center gap-4 py-1 text-xs text-text-muted">
                  <span className="h-px flex-1 bg-border" /> or use your email <span className="h-px flex-1 bg-border" />
                </div>
              </>
            )}
            <Field label="Full name">
              <input type="text" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={fieldClass} />
            </Field>
            <Field label="Email">
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
            </Field>
            {/* One password field: the eye lets them check it */}
            <div className="relative">
              <Field label="Password">
                <input type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldClass} pr-12`} />
              </Field>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute bottom-0 right-0 flex size-12 items-center justify-center rounded-field text-text-muted transition-colors hover:text-text"
              >
                <SwapIcon on={showPassword} onIcon={<LuEyeOff size={18} />} offIcon={<LuEye size={18} />} />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              By continuing you agree to the{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-text">Terms</a>{" "}
              and{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-text">Privacy Policy</a>.
            </p>
          </div>
        )}

        {step === "subdomain" && (
          <Field
            label="Site address"
            hint={
              validAddress ? (
                <span className="flex items-center gap-1.5 text-live">
                  <LuCheck size={14} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-all">{subdomain}.syncstock.io</span>
                </span>
              ) : (
                "3 to 30 letters, numbers or hyphens."
              )
            }
          >
            <span className="flex h-12 items-center rounded-field border border-border bg-surface-muted/60 px-4 transition-colors hover:border-text/20 focus-within:border-text/40 focus-within:ring-2 focus-within:ring-primary/30">
              <input
                type="text"
                value={subdomain}
                onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                placeholder="yourstore"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck="false"
                className="h-full min-w-0 flex-1 bg-transparent text-base text-text placeholder:text-text-muted/70 focus:outline-none sm:text-sm"
              />
              <span className="shrink-0 pl-2 text-base text-text-muted sm:text-sm">.syncstock.io</span>
            </span>
          </Field>
        )}

        {step === "plan" && (
          <>
            <fieldset className="space-y-3">
              <legend className="sr-only">Plan</legend>
              {PLANS.filter((p) => !p.soon).map((p) => {
                const picked = plan === p.key;
                return (
                  <label
                    key={p.key}
                    className={`relative flex cursor-pointer gap-4 rounded-field border p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary/40 ${
                      picked ? "border-primary bg-text/5" : "border-border hover:border-text/25"
                    }`}
                  >
                    <input type="radio" name="plan" value={p.key} checked={picked} onChange={() => setPlan(p.key)} className="sr-only" />
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        picked ? "border-primary bg-primary text-primary-text" : "border-text/30"
                      }`}
                    >
                      {picked && <LuCheck size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{p.name}</span>
                        <span className="shrink-0 text-sm text-text-muted">
                          <span className="text-base font-semibold text-text">${p.price}</span>/month
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-text-muted">
                        {p.key === "free"
                          ? `${p.emailLimit} alert emails a month. No card needed.`
                          : `${p.key === "starter" ? "Unlimited alert emails" : p.features.slice(0, 3).join(", ")}. ${PLAN.trialDays}-day free trial for new subscribers, then billed on your Shopify invoice.`}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <p className="mt-4 text-xs leading-relaxed text-text-muted" aria-live="polite">
              {plan === "free"
                ? "Unlimited shoppers, push and in-app alerts on every plan."
                : `Your store goes live on Free right away. ${PLANS.find((p) => p.key === plan)?.name} starts when you approve it on the next page, in Shopify.`}
            </p>
          </>
        )}
      </SetupShell>
    </form>
  );
}

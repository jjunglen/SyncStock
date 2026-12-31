import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../../lib/api.js";
import RememberMe from "./RememberMe.jsx";
import { AuthError, AuthTabs, EmailField, PasswordField, ResetRequest, SubmitButton } from "./AuthParts.jsx";
import { savedRememberMe, saveRememberMe } from "../../lib/rememberMe.js";
import { safeRedirect } from "../../lib/safeRedirect.js";
import useAuthForm, { checkEmail, checkPassword } from "../../lib/useAuthForm.js";

const EMAIL_KEY = "syncstock_email";
const check = (field, value) => (field === "email" ? checkEmail(value) : checkPassword(value));

// The merchants' sign-in page (/login, /signup). Shoppers sign in on their
// store's own page (pages/store/CustomerAuthForm.jsx).
export default function AuthForm({ initialMode = "login" }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [remember, setRemember] = useState(savedRememberMe);

  const form = useAuthForm({
    initialMode,
    initial: { email: "", password: "" },
    emailKey: EMAIL_KEY,
    check,
    fields: () => ["email", "password"],
    send: async (_mode, { email, password }) => {
      const res = await api.post("/auth/merchant/login", { email, password, remember });
      saveRememberMe(remember);
      localStorage.setItem(EMAIL_KEY, email);
      const { platform_admin, onboarding_step } = res.data.data || {};
      // SyncStock's own admin login; setup not finished yet → pick up where
      // they left off; else the dashboard
      const next = platform_admin
        ? "/platform"
        : onboarding_step && onboarding_step !== "complete"
          ? "/onboarding/setup"
          : safeRedirect(searchParams.get("redirect"), "/dashboard");
      // replace: the login page leaves history, so Back from the dashboard
      // doesn't land on a login form that looks like being signed out
      navigate(next, { replace: true });
    },
  });
  const { authMode, setAuthMode } = form;

  // Already signed in as a merchant (e.g. Back from an older login): go
  // on to the dashboard instead of showing the form
  useEffect(() => {
    if (authMode !== "login") return;
    let active = true;
    api
      .get("/auth/me")
      .then((res) => {
        if (active && res.data.data?.is_merchant) {
          navigate(safeRedirect(searchParams.get("redirect"), "/dashboard"), { replace: true });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authMode, navigate, searchParams]);

  if (authMode === "reset") return <ResetRequest form={form} onBack={() => setAuthMode("login")} />;

  return (
    <div className="p-6 max-w-sm mx-auto">
      <AuthError form={form} />

      <div className="text-center mb-6">
        <h1 className="text-xl font-semibold mb-1">
          {authMode === "login" ? "Welcome back" : "Connect POS"}
        </h1>
        <p className="text-text-muted text-sm">
          {authMode === "login"
            ? "Sign in to manage your alerts"
            : "Creating an account starts with linking your store"}
        </p>
      </div>

      <AuthTabs mode={authMode} onChange={setAuthMode} />

      {authMode === "signup" ? (
        <button
          type="button"
          onClick={() => navigate("/onboarding")}
          className="w-full bg-primary text-primary-text font-medium py-3 px-6 rounded-xl hover:opacity-90 transition-all"
        >
          Install on Shopify
        </button>
      ) : (
        <form onSubmit={form.handleSubmit} className="space-y-4">
          <EmailField form={form} />
          <PasswordField form={form} />
          <div className="flex items-center justify-between gap-4">
            <RememberMe checked={remember} onChange={setRemember} />
            <button
              type="button"
              onClick={() => setAuthMode("reset")}
              className="text-sm text-text-muted hover:text-text transition-colors"
            >
              Forgot password?
            </button>
          </div>
          <SubmitButton form={form}>Sign in</SubmitButton>
        </form>
      )}
    </div>
  );
}

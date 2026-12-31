import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LuUser, LuTriangleAlert } from "react-icons/lu";
import { FcGoogle } from "react-icons/fc";
import api from "../../lib/api.js";
import { AuthError, AuthField, AuthTabs, EmailField, PasswordField, ResetRequest, SubmitButton } from "../../components/auth/AuthParts.jsx";
import { getSubdomain } from "../../lib/getSubdomain.js";
import { safeRedirect } from "../../lib/safeRedirect.js";
import RememberMe from "../../components/auth/RememberMe.jsx";
import { savedRememberMe, saveRememberMe } from "../../lib/rememberMe.js";
import {
  getLastLoginMethod,
  setLastLoginMethod,
} from "../../lib/lastLoginMethod.js";
import useAuthForm, { checkEmail, checkPassword } from "../../lib/useAuthForm.js";

const EMAIL_KEY = "syncstock_customer_email";

// ?error= values the server sends back after a failed Google sign-in
const LOGIN_ERRORS = {
  google_cancelled: "Google sign-in was cancelled. Try again or use your email.",
  google_failed: "Google sign-in didn't work. Try again or use your email.",
  invalid_store: "We couldn't find this store. Check the link and try again.",
};

function LastUsedBadge() {
  return (
    <span className="absolute -top-2 right-3 px-2 py-0.5 rounded-full bg-blue-300 text-[10px] font-medium text-blue-950">
      Last used
    </span>
  );
}

const calculatePasswordStrength = (password) => {
  const requirements = {
    length: password.length >= 8,
    number: /\d/.test(password),
    symbol: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password),
  };
  const score = Object.values(requirements).filter(Boolean).length;
  const feedback = [];
  if (!requirements.length) feedback.push("At least 8 characters");
  if (!requirements.number) feedback.push("One number");
  if (!requirements.symbol) feedback.push("One special character");
  return { score, feedback };
};

function PasswordStrengthIndicator({ password }) {
  const strength = calculatePasswordStrength(password);
  if (!password) return null;
  const strengthColor =
    strength.score <= 1
      ? "bg-danger"
      : strength.score === 2
        ? "bg-warn"
        : "bg-live";
  const strengthText =
    strength.score <= 1 ? "Weak" : strength.score === 2 ? "Fair" : "Good";
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex items-center gap-2">
        <div className="flex-1 bg-surface-muted rounded-full h-1.5 overflow-hidden">
          <div
            className={`h-full ${strengthColor} rounded-full transition-all`}
            style={{ width: `${(strength.score / 3) * 100}%` }}
          />
        </div>
        <span className="text-xs text-text-muted min-w-[40px]">
          {strengthText}
        </span>
      </div>
      {strength.feedback.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {strength.feedback.map((item) => (
            <span
              key={item}
              className="text-xs text-warn flex items-center gap-1"
            >
              <LuTriangleAlert size={11} /> {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const SIGNUP_FIELDS = ["fullName", "email", "password", "confirmPassword", "agreeToTerms"];
const check = (field, value, formData, mode) => {
  if (field === "email") return checkEmail(value);
  if (field === "password") return checkPassword(value);
  if (mode !== "signup") return "";
  if (field === "fullName") return value.trim() ? "" : "Name is required";
  if (field === "confirmPassword") return value === formData.password ? "" : "Passwords do not match";
  if (field === "agreeToTerms") return value ? "" : "You must agree to the terms";
  return "";
};

// The shoppers' sign-in page on a store's site (/store/login, /store/signup).
// Merchants sign in at components/auth/AuthForm.jsx.
export default function CustomerAuthForm({ initialMode = "login" }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [lastLoginMethod] = useState(getLastLoginMethod);
  const [remember, setRemember] = useState(savedRememberMe);
  const redirectTo = safeRedirect(searchParams.get("redirect"), null);
  // Scanned the store's in-store QR sign (GET /api/store/qr/:subdomain)
  const inStore = searchParams.get("from") === "instore";

  // Already signed in (scanned the in-store sign, or pressed Back to an
  // older login page): go straight on instead of showing the form
  useEffect(() => {
    let active = true;
    api
      .get("/auth/me")
      .then(() => {
        if (active) navigate(redirectTo || (inStore ? "/store/dashboard?tab=browse" : "/store/dashboard"), { replace: true });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [inStore, navigate, redirectTo]);

  const loginError = LOGIN_ERRORS[searchParams.get("error")];
  const form = useAuthForm({
    initialMode,
    initial: { fullName: "", email: "", password: "", confirmPassword: "", agreeToTerms: false },
    initialErrors: loginError ? { general: loginError } : {},
    emailKey: EMAIL_KEY,
    check,
    fields: (mode) => (mode === "signup" ? SIGNUP_FIELDS : ["email", "password"]),
    send: async (mode, { email, password, fullName }) => {
      if (mode === "login") {
        await api.post("/auth/login", { email, password, remember });
        saveRememberMe(remember);
        localStorage.setItem(EMAIL_KEY, email);
        setLastLoginMethod("password");
        // replace: Back from the dashboard skips the login form
        navigate(redirectTo || "/store/dashboard", { replace: true });
        return;
      }
      const res = await api
        .post("/auth/signup", {
          email,
          password,
          full_name: fullName,
          redirect: redirectTo, // where the verification link sends them
        })
        .catch((err) => {
          // They have one already: over to logging in, with the email kept
          if (err.response?.data?.code === "ACCOUNT_EXISTS") {
            localStorage.setItem(EMAIL_KEY, email);
            switchMode("login");
          }
          throw err; // shown above the form
        });
      setLastLoginMethod("password");
      // New accounts verify their email first; the link then continues
      // to picking sizes and on to where they were headed
      if (res.data.data?.needs_verification) {
        const params = new URLSearchParams({ email: res.data.data.email });
        if (redirectTo) params.set("redirect", redirectTo);
        navigate(`/email-verification?${params.toString()}`);
        return;
      }
      navigate(`/onboarding/size${redirectTo ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`);
    },
  });
  const { authMode, formData, errors, handleChange } = form;

  const switchMode = (mode) => {
    form.setAuthMode(mode);
    form.setFormData((prev) => ({ ...prev, email: "", password: "", confirmPassword: "" }));
    form.setErrors({});
    form.setTouched({});
  };

  // Full-page redirect through Google — the API can't see this app's
  // store header here, so the store and return path ride in the URL
  const handleGoogleSignIn = () => {
    const store =
      getSubdomain() ||
      (import.meta.env.DEV ? import.meta.env.VITE_DEV_STORE : null);
    const params = new URLSearchParams();
    if (store) params.set("store", store);
    if (redirectTo) params.set("redirect", redirectTo);
    // The box only shows when logging in; a new account is remembered
    if (authMode === "login") {
      saveRememberMe(remember);
      if (!remember) params.set("remember", "0");
    }
    setLastLoginMethod("google");
    // replace: the login page leaves history, so Back after signing in
    // doesn't return to it
    window.location.replace(`${api.defaults.baseURL}/auth/google?${params.toString()}`);
  };

  if (authMode === "reset") return <ResetRequest form={form} onBack={() => switchMode("login")} />;

  return (
    <div className="p-6 max-w-sm mx-auto">
      <AuthError form={form} redirect={redirectTo} />

      <div className="text-center mb-6">
        <h1 className="text-xl font-semibold mb-1">
          {authMode === "login"
            ? "Welcome back"
            : inStore
              ? "Welcome in. See every pair in your size."
              : "Create your account"}
        </h1>
        <p className="text-text-muted text-sm">
          {authMode === "login"
            ? "Sign in to manage your alerts"
            : inStore
              ? "Make a free account to browse the store and get an alert when your size restocks."
              : "Start tracking restocks in seconds"}
        </p>
      </div>

      <AuthTabs mode={authMode} onChange={switchMode} />

      <div className="relative mb-6">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          className="w-full bg-surface-muted border border-border text-text font-medium py-3 px-6 rounded-xl hover:bg-white/5 transition-all flex items-center justify-center gap-2"
        >
          <FcGoogle size={18} />
          Continue with Google
        </button>
        {authMode === "login" && lastLoginMethod === "google" && (
          <LastUsedBadge />
        )}
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="flex-1 h-px bg-border" />
        <span className="text-xs text-text-muted">or use email</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <form onSubmit={form.handleSubmit} className="space-y-4">
        {authMode === "signup" && <AuthField form={form} field="fullName" icon={LuUser} label="Full name" />}
        <EmailField form={form} />
        <PasswordField form={form} below={authMode === "signup" && <PasswordStrengthIndicator password={formData.password} />} />
        {authMode === "signup" && <PasswordField form={form} field="confirmPassword" label="Confirm password" />}

        {authMode === "login" ? (
          <div className="flex items-center justify-between gap-4">
            <RememberMe checked={remember} onChange={setRemember} />
            <button
              type="button"
              onClick={() => switchMode("reset")}
              className="text-sm text-text-muted hover:text-text transition-colors"
            >
              Forgot password?
            </button>
          </div>
        ) : (
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.agreeToTerms}
              onChange={(e) => handleChange("agreeToTerms", e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-border bg-surface-muted"
            />
            <span className="text-sm text-text-muted">
              I agree to the{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-text hover:underline">
                Terms
              </a>{" "}
              and{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-text hover:underline">
                Privacy Policy
              </a>
            </span>
          </label>
        )}
        {errors.agreeToTerms && (
          <p className="text-danger text-xs">{errors.agreeToTerms}</p>
        )}

        <div className="relative">
          <SubmitButton form={form}>{authMode === "login" ? "Sign in" : "Create account"}</SubmitButton>
          {authMode === "login" && lastLoginMethod === "password" && (
            <LastUsedBadge />
          )}
        </div>
      </form>

      <div className="text-center mt-6">
        <p className="text-text-muted text-sm">
          {authMode === "login"
            ? "Don't have an account? "
            : "Already have an account? "}
          <button
            type="button"
            onClick={() =>
              switchMode(authMode === "login" ? "signup" : "login")
            }
            className="text-text font-medium hover:underline"
          >
            {authMode === "login" ? "Sign up" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}

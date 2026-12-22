import { useState, useCallback, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  LuMail,
  LuLock,
  LuUser,
  LuEye,
  LuEyeOff,
  LuTriangleAlert,
  LuKeyRound,
} from "react-icons/lu";
import { FcGoogle } from "react-icons/fc";
import api from "../../lib/api.js";
import Spinner from "../../components/ui/Spinner.jsx";
import UnverifiedNotice from "../../components/auth/UnverifiedNotice.jsx";
import { getSubdomain } from "../../lib/getSubdomain.js";
import { safeRedirect } from "../../lib/safeRedirect.js";
import RememberMe from "../../components/auth/RememberMe.jsx";
import { savedRememberMe, saveRememberMe } from "../../lib/rememberMe.js";
import {
  getLastLoginMethod,
  setLastLoginMethod,
} from "../../lib/lastLoginMethod.js";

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

export default function CustomerAuthForm({ initialMode = "login" }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [authMode, setAuthMode] = useState(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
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

  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    agreeToTerms: false,
  });
  const [errors, setErrors] = useState(() => {
    const message = LOGIN_ERRORS[searchParams.get("error")];
    return message ? { general: message } : {};
  });
  const [touched, setTouched] = useState({});

  useEffect(() => {
    const savedEmail = localStorage.getItem("syncstock_customer_email");
    if (savedEmail && authMode === "login") {
      setFormData((prev) => ({ ...prev, email: savedEmail }));
    }
  }, [authMode]);

  const validateField = useCallback(
    (field, value) => {
      switch (field) {
        case "fullName":
          if (authMode === "signup" && !value.trim()) return "Name is required";
          return "";
        case "email":
          if (!value.trim()) return "Email is required";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
            return "Enter a valid email address";
          return "";
        case "password":
          if (!value) return "Password is required";
          if (value.length < 8) return "Password must be at least 8 characters";
          return "";
        case "confirmPassword":
          if (authMode === "signup" && value !== formData.password)
            return "Passwords do not match";
          return "";
        case "agreeToTerms":
          if (authMode === "signup" && !value)
            return "You must agree to the terms";
          return "";
        default:
          return "";
      }
    },
    [authMode, formData.password],
  );

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) {
      setErrors((prev) => ({
        ...prev,
        [field]: validateField(field, value) || undefined,
      }));
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({
      ...prev,
      [field]: validateField(field, formData[field]) || undefined,
    }));
  };

  const validateForm = () => {
    const fields =
      authMode === "signup"
        ? ["fullName", "email", "password", "confirmPassword", "agreeToTerms"]
        : ["email", "password"];
    const newErrors = {};
    fields.forEach((f) => {
      const err = validateField(f, formData[f]);
      if (err) newErrors[f] = err;
    });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const switchMode = (mode) => {
    setAuthMode(mode);
    setFormData((prev) => ({ ...prev, email:"", password: "", confirmPassword: "" }));
    setErrors({});
    setTouched({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSuccessMessage("");
    setErrors((prev) => ({ ...prev, general: undefined }));

    if (authMode === "reset") {
      if (!formData.email.trim()) {
        setErrors({ email: "Email is required" });
        return;
      }
      setIsLoading(true);
      try {
        await api.post("/auth/forgot-password", { email: formData.email });
        setSuccessMessage(
          "If that email is registered, a reset link has been sent.",
        );
      } catch {
        setErrors({ general: "Something went wrong. Please try again." });
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (!validateForm()) return;

    setIsLoading(true);
    try {
      if (authMode === "login") {
        await api.post("/auth/login", {
          email: formData.email,
          password: formData.password,
          remember,
        });
        saveRememberMe(remember);
        localStorage.setItem("syncstock_customer_email", formData.email);
        setLastLoginMethod("password");
      } else {
        const res = await api.post("/auth/signup", {
          email: formData.email,
          password: formData.password,
          full_name: formData.fullName,
          redirect: redirectTo, // where the verification link sends them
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
        navigate(
          `/onboarding/size${redirectTo ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`,
        );
        return;
      }
      // replace: Back from the dashboard skips the login form
      navigate(redirectTo || "/store/dashboard", { replace: true });
    } catch (err) {
      const message =
        err.response?.data?.message ||
        "Something went wrong. Please try again.";
      setErrors({ general: message, unverified: err.response?.data?.code === "EMAIL_NOT_VERIFIED" });
    } finally {
      setIsLoading(false);
    }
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

  const inputClass = (field) =>
    `w-full pl-11 pr-4 py-3 bg-surface-muted border rounded-xl placeholder:text-text-muted text-text focus:outline-none focus:ring-2 focus:ring-white/10 transition-all ${
      errors[field] ? "border-danger" : "border-border"
    }`;

  if (authMode === "reset") {
    return (
      <div className="p-6 max-w-sm mx-auto">
        <div className="text-center mb-6">
          <LuKeyRound size={40} className="text-text mx-auto mb-3" />
          <h1 className="text-xl font-semibold mb-1">Password recovery</h1>
          <p className="text-text-muted text-sm">
            Enter your email and we'll send you a reset link.
          </p>
        </div>
        {successMessage && (
          <div className="mb-4 p-3 bg-live/10 border border-live/30 rounded-xl text-sm text-live">
            {successMessage}
          </div>
        )}
        {errors.general && (
          <div className="mb-4 p-3 bg-danger/10 border border-danger/30 rounded-xl text-sm text-danger flex items-center gap-2">
            <LuTriangleAlert size={14} /> {errors.general}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <LuMail
              className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
              size={18}
            />
            <input
              type="email"
              placeholder="Email address" aria-label="Email address"
              value={formData.email}
              onChange={(e) => handleChange("email", e.target.value)}
              className={inputClass("email")}
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-primary text-primary-text font-medium py-3 px-6 rounded-xl hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {isLoading ? <Spinner size={18} /> : "Send reset link"}
          </button>
          <div className="text-center">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="text-sm text-text-muted hover:text-text transition-colors"
            >
              Back to login
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-sm mx-auto">
      {errors.general && errors.unverified ? (
        <UnverifiedNotice email={formData.email} message={errors.general} redirect={redirectTo} />
      ) : errors.general ? (
        <div className="mb-4 p-3 bg-danger/10 border border-danger/30 rounded-xl text-sm text-danger flex items-center gap-2">
          <LuTriangleAlert size={14} /> {errors.general}
        </div>
      ) : null}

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

      {/* Login / Sign up: 6px around and between the tabs; the tab corner is
          the box corner (1.4rem) minus that 6px, so the curves run parallel */}
      <div className="flex gap-1.5 bg-surface-muted rounded-xl p-1.5 mb-6">
        <button
          type="button"
          onClick={() => switchMode("login")}
          className={`flex-1 py-2 rounded-[1.025rem] text-sm font-medium transition-all ${authMode === "login" ? "bg-surface text-text" : "text-text-muted hover:text-text"}`}
        >
          Login
        </button>
        <button
          type="button"
          onClick={() => switchMode("signup")}
          className={`flex-1 py-2 rounded-[1.025rem] text-sm font-medium transition-all ${authMode === "signup" ? "bg-surface text-text" : "text-text-muted hover:text-text"}`}
        >
          Sign up
        </button>
      </div>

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

      <form onSubmit={handleSubmit} className="space-y-4">
        {authMode === "signup" && (
          <div>
          <div className="relative">
            <LuUser
              className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
              size={18}
            />
            <input
              type="text"
              placeholder="Full name" aria-label="Full name"
              value={formData.fullName}
              onChange={(e) => handleChange("fullName", e.target.value)}
              onBlur={() => handleBlur("fullName")}
              className={inputClass("fullName")}
            />
          </div>
            {errors.fullName && (
              <p className="text-danger text-xs mt-1">{errors.fullName}</p>
            )}
          </div>
        )}

        <div>
        <div className="relative">
          <LuMail
            className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
            size={18}
          />
          <input
            type="email"
            placeholder="Email address" aria-label="Email address"
            value={formData.email}
            onChange={(e) => handleChange("email", e.target.value)}
            onBlur={() => handleBlur("email")}
            className={inputClass("email")}
          />
        </div>
          {errors.email && (
            <p className="text-danger text-xs mt-1">{errors.email}</p>
          )}
        </div>

        <div>
          <div className="relative">
            <LuLock
              className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
              size={18}
            />
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password" aria-label="Password"
              value={formData.password}
              onChange={(e) => handleChange("password", e.target.value)}
              onBlur={() => handleBlur("password")}
              className={`${inputClass("password")} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2.5 rounded-lg text-text-muted hover:text-text"
            >
              {showPassword ? <LuEyeOff size={18} /> : <LuEye size={18} />}
            </button>
          </div>
          {errors.password && (
            <p className="text-danger text-xs mt-1">{errors.password}</p>
          )}
          {authMode === "signup" && (
            <PasswordStrengthIndicator password={formData.password} />
          )}
        </div>

        {authMode === "signup" && (
          <div>
            <div className="relative">
              <LuLock
                className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
                size={18}
              />
              <input
                type={showConfirmPassword ? "text" : "password"}
                placeholder="Confirm password" aria-label="Confirm password"
                value={formData.confirmPassword}
                onChange={(e) =>
                  handleChange("confirmPassword", e.target.value)
                }
                onBlur={() => handleBlur("confirmPassword")}
                className={`${inputClass("confirmPassword")} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2.5 rounded-lg text-text-muted hover:text-text"
              >
                {showConfirmPassword ? (
                  <LuEyeOff size={18} />
                ) : (
                  <LuEye size={18} />
                )}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-danger text-xs mt-1">
                {errors.confirmPassword}
              </p>
            )}
          </div>
        )}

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
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-primary text-primary-text font-medium py-3 px-6 rounded-xl hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <Spinner size={18} />
            ) : authMode === "login" ? (
              "Sign in"
            ) : (
              "Create account"
            )}
          </button>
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

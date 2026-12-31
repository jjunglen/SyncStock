import { LuMail, LuLock, LuEye, LuEyeOff, LuTriangleAlert, LuKeyRound } from "react-icons/lu";
import Spinner from "../ui/Spinner.jsx";
import UnverifiedNotice from "./UnverifiedNotice.jsx";

// The pieces of the sign-in forms. `form` is what useAuthForm (lib) returns.

// One field with its icon and, under it, what's wrong with it
//   quiet — no message and no check on leaving it (the reset screen)
//   after — a button inside the field; below — anything under it
export function AuthField({ form, field, icon: Icon, label, type = "text", quiet = false, inputClass = "", after, below }) {
  const { formData, errors, handleChange, handleBlur } = form;
  const input = (
    <div className="relative">
      <Icon className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
      <input
        type={type}
        placeholder={label}
        aria-label={label}
        value={formData[field]}
        onChange={(e) => handleChange(field, e.target.value)}
        onBlur={quiet ? undefined : () => handleBlur(field)}
        className={`w-full pl-11 pr-4 py-3 bg-surface-muted border rounded-xl placeholder:text-text-muted text-text focus:outline-none focus:ring-2 focus:ring-white/10 transition-all ${
          errors[field] ? "border-danger" : "border-border"
        } ${inputClass}`}
      />
      {after}
    </div>
  );
  if (quiet) return input;
  return (
    <div>
      {input}
      {errors[field] && <p className="text-danger text-xs mt-1">{errors[field]}</p>}
      {below}
    </div>
  );
}

export const EmailField = (props) => <AuthField field="email" icon={LuMail} label="Email address" type="email" {...props} />;

// With the eye that shows what was typed
export function PasswordField({ field = "password", label = "Password", ...props }) {
  const shown = !!props.form.shown[field];
  return (
    <AuthField
      field={field}
      icon={LuLock}
      label={label}
      type={shown ? "text" : "password"}
      inputClass="pr-12"
      after={
        <button
          type="button"
          onClick={() => props.form.toggleShown(field)}
          aria-label={shown ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2.5 rounded-lg text-text-muted hover:text-text"
        >
          {shown ? <LuEyeOff size={18} /> : <LuEye size={18} />}
        </button>
      }
      {...props}
    />
  );
}

export function SubmitButton({ form, children }) {
  return (
    <button
      type="submit"
      disabled={form.isLoading}
      className="w-full bg-primary text-primary-text font-medium py-3 px-6 rounded-xl hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
    >
      {form.isLoading ? <Spinner size={18} /> : children}
    </button>
  );
}

function ErrorBox({ children }) {
  return (
    <div className="mb-4 p-3 bg-danger/10 border border-danger/30 rounded-xl text-sm text-danger flex items-center gap-2">
      <LuTriangleAlert size={14} /> {children}
    </div>
  );
}

// What went wrong; for an unverified email, with "send it again"
export function AuthError({ form, redirect }) {
  const { errors, formData } = form;
  if (!errors.general) return null;
  return errors.unverified ? (
    <UnverifiedNotice email={formData.email} message={errors.general} redirect={redirect} />
  ) : (
    <ErrorBox>{errors.general}</ErrorBox>
  );
}

// Login / Sign up: 6px around and between the tabs; the tab corner is the
// box corner (1.4rem) minus that 6px, so the curves run parallel
export function AuthTabs({ mode, onChange }) {
  return (
    <div className="flex gap-1.5 bg-surface-muted rounded-xl p-1.5 mb-6">
      {[["login", "Login"], ["signup", "Sign up"]].map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`flex-1 py-2 rounded-[1.025rem] text-sm font-medium transition-all ${mode === key ? "bg-surface text-text" : "text-text-muted hover:text-text"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// "Forgot password?": asks for the email and sends the link
export function ResetRequest({ form, onBack }) {
  return (
    <div className="p-6 max-w-sm mx-auto">
      <div className="text-center mb-6">
        <LuKeyRound size={40} className="text-text mx-auto mb-3" />
        <h1 className="text-xl font-semibold mb-1">Password recovery</h1>
        <p className="text-text-muted text-sm">Enter your email and we'll send you a reset link.</p>
      </div>
      {form.successMessage && (
        <div className="mb-4 p-3 bg-live/10 border border-live/30 rounded-xl text-sm text-live">{form.successMessage}</div>
      )}
      {form.errors.general && <ErrorBox>{form.errors.general}</ErrorBox>}
      <form onSubmit={form.handleSubmit} className="space-y-4">
        <EmailField form={form} quiet />
        <SubmitButton form={form}>Send reset link</SubmitButton>
        <div className="text-center">
          <button type="button" onClick={onBack} className="text-sm text-text-muted hover:text-text transition-colors">
            Back to login
          </button>
        </div>
      </form>
    </div>
  );
}

import { useState, useEffect } from "react";
import { LuUser, LuCircleCheck, LuPhone, LuBadgeCheck } from "react-icons/lu";
import DashboardNavbar from "../../components/layout/DashboardNavbar.jsx";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import SizeSelector from "../onboarding/SizeSelector.jsx";
import api from "../../lib/api.js";
import BetaBadge from "../../components/ui/BetaBadge.jsx";
import { useStoreInfo } from "../../lib/storeInfo.js";
import DeleteAccount from "../../components/auth/DeleteAccount.jsx";
import LogoutEverywhere from "../../components/auth/LogoutEverywhere.jsx";
import CardPrefsPicker from "../../components/dashboard/CardPrefsPicker.jsx";
import SizeAlertPicks from "../../components/dashboard/SizeAlertPicks.jsx";
import { EMPTY_CARD_PREFS, savedCardPrefs } from "../../lib/alertOptions.js";

function Toggle({ checked, onChange, label, description }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-text">{label}</p>
        {description && (
          <p className="text-xs text-text-muted">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${checked ? "bg-primary" : "bg-surface-muted"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-bg transition-transform ${checked ? "translate-x-4" : "translate-x-0"}`}
        />
      </button>
    </div>
  );
}

export default function CustomerProfile() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [sizes, setSizes] = useState([]);
  // Trading card preferences — shown when the store sells cards
  const [cardPrefs, setCardPrefs] = useState(EMPTY_CARD_PREFS);
  const [sellsCards, setSellsCards] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyInapp, setNotifyInapp] = useState(true);
  const [notifySizeAlerts, setNotifySizeAlerts] = useState(false);
  // Only what I pick: shoe lines, or null for everything in their sizes
  const [sizePicks, setSizePicks] = useState(null);
  const [notifySms, setNotifySms] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  const store = useStoreInfo();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [phoneStep, setPhoneStep] = useState("idle"); // "idle" | "codeSent"
  const [phoneSubmitting, setPhoneSubmitting] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [phoneMessage, setPhoneMessage] = useState("");
  const [notifyReminders, setNotifyReminders] = useState(true);
  // Agreeing to texts: always starts unchecked (a carrier rule)
  const [smsConsent, setSmsConsent] = useState(false);

  useEffect(() => {
    api
      .get("/users/profile")
      .then((res) => {
        const data = res.data.data;
        setFullName(data.full_name || "");
        setEmail(data.email || "");
        setSizes(data.sizes || []);
        setCardPrefs(savedCardPrefs(data) || EMPTY_CARD_PREFS);
        setNotifyEmail(data.notify_email ?? true);
        setNotifyInapp(data.notify_inapp ?? true);
        setNotifySizeAlerts(data.notify_size_alerts ?? false);
        setSizePicks(Array.isArray(data.size_alert_picks) ? data.size_alert_picks : null);
        setNotifySms(data.notify_sms ?? true);
        setNotifyReminders(data.notify_reminders ?? true);
        setPhoneNumber(data.phone_number || "");
        setPhoneVerified(data.phone_verified || false);
        setPhoneInput(data.phone_number || "");
      })
      .catch(() => setError("Failed to load profile"))
      .finally(() => setLoading(false));
    api
      .get("/inventory/categories")
      .then((res) => setSellsCards((res.data.data || []).some((c) => c.key === "trading_cards")))
      .catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (notifySizeAlerts && Array.isArray(sizePicks) && !sizePicks.length) {
      setError("Pick at least one shoe line for New arrivals in my size, or choose Everything");
      return;
    }
    setSaving(true);
    setError("");
    setSavedMessage("");
    try {
      await api.put("/users/profile", {
        full_name: fullName,
        email,
        sizes,
        ...(sellsCards && { card_prefs: cardPrefs }),
        notify_email: notifyEmail,
        notify_inapp: notifyInapp,
        notify_size_alerts: notifySizeAlerts,
        // An empty list (switched off part way) means everything
        size_alert_picks: sizePicks?.length ? sizePicks : null,
        notify_sms: notifySms,
        notify_reminders: notifyReminders,
      });
      setSavedMessage("Saved");
      setTimeout(() => setSavedMessage(""), 2000);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save changes");
    } finally {
      setSaving(false);
    }
  };

  const handleSendCode = async () => {
    setPhoneSubmitting(true);
    setPhoneError("");
    setPhoneMessage("");
    try {
      const res = await api.post("/phone/send-code", { phone_number: phoneInput, sms_consent: smsConsent });
      // Server returns the number in +1XXXXXXXXXX form
      setPhoneInput(res.data.phone_number || phoneInput);
      setPhoneStep("codeSent");
      setPhoneMessage("Code sent — check your texts");
    } catch (err) {
      setPhoneError(err.response?.data?.message || "Failed to send code");
    } finally {
      setPhoneSubmitting(false);
    }
  };

  const handleVerifyCode = async () => {
    setPhoneSubmitting(true);
    setPhoneError("");
    try {
      await api.post("/phone/verify", { code: codeInput, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setPhoneVerified(true);
      setPhoneNumber(phoneInput);
      setNotifySms(true);
      setPhoneStep("idle");
      setCodeInput("");
      setPhoneMessage("");
    } catch (err) {
      setPhoneError(err.response?.data?.message || "Invalid or expired code");
    } finally {
      setPhoneSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-text">
        <DashboardNavbar />
        <div className="pt-24 flex justify-center">
          <Spinner size={20} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-text">
      <DashboardNavbar />

      <div className="pt-24 px-4 max-w-lg mx-auto pb-16">
        <div className="flex items-center gap-3 mb-8">
          <div className="p-2 bg-primary/10 rounded-lg">
            <LuUser size={18} className="text-text" />
          </div>
          <h1 className="font-display text-2xl font-semibold">Profile</h1>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          <div className="rounded-xl border border-border bg-surface p-6 space-y-4">
            <div>
              <label className="text-xs text-text-muted block mb-1.5">
                Full name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-surface-muted border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-text/10"
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-surface-muted border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-text/10"
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-6">
            <p className="text-sm font-semibold mb-1">Your sizes</p>
            <p className="text-xs text-text-muted mb-4">
              Used to show what's in stock for you
            </p>
            <SizeSelector selected={sizes} onChange={setSizes} />
          </div>

          {sellsCards && (
            <div className="rounded-xl border border-border bg-surface p-6">
              <p className="text-sm font-semibold mb-1 flex items-center gap-2">Trading cards <BetaBadge size="xs" /></p>
              <p className="text-xs text-text-muted mb-4">
                What you collect. Your In stock cards and new card alerts start with these.
              </p>
              <CardPrefsPicker value={cardPrefs} onChange={setCardPrefs} mode="profile" />
            </div>
          )}

          <div className="rounded-xl border border-border bg-surface p-6 divide-y divide-border">
            <p className="text-sm font-semibold pb-2">Notifications</p>
            <Toggle
              checked={notifyEmail}
              onChange={setNotifyEmail}
              label="Email"
              description="Get notified by email when a shoe drops"
            />
            <Toggle
              checked={notifyInapp}
              onChange={setNotifyInapp}
              label="In-app"
              description="Show notifications in your alerts inbox"
            />
            <Toggle
              checked={notifySizeAlerts}
              onChange={setNotifySizeAlerts}
              label="New arrivals in my size"
              description="Get an alert when any new pair is listed in your saved sizes, even shoes you aren't tracking"
            />
            {notifySizeAlerts && <SizeAlertPicks picks={sizePicks} onChange={setSizePicks} sizes={sizes} />}
            {store?.reminder_emails && notifyEmail && (
              <Toggle
                checked={notifyReminders}
                onChange={setNotifyReminders}
                label="Weekly reminder"
                description="One email a week at most: things you missed that are still in stock, and new ones you might like"
              />
            )}
            {phoneVerified && store?.sms_available && (
              <Toggle
                checked={notifySms}
                onChange={setNotifySms}
                label="Text messages"
                description={`Text ${phoneNumber} when my alerts hit`}
              />
            )}
          </div>

          {error && <p className="text-danger text-xs">{error}</p>}

          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Spinner size={16} /> : "Save changes"}
            </Button>
            {savedMessage && (
              <span className="text-xs text-live flex items-center gap-1">
                <LuCircleCheck size={13} /> {savedMessage}
              </span>
            )}
          </div>
        </form>

        {/* Text alerts are off until the Twilio number is approved */}
        {store && !store.sms_available ? (
          <div className="rounded-xl border border-border bg-surface p-6 mt-6">
            <div className="flex items-center gap-2 mb-1">
              <LuPhone size={16} className="text-text-muted" />
              <p className="text-sm font-semibold">Text alerts</p>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-text/5 text-text-muted">
                Coming soon
              </span>
            </div>
            <p className="text-xs text-text-muted">
              You'll soon be able to get restock alerts by text. For now we'll email you and show them in your inbox.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface p-6 mt-6">
            <div className="flex items-center gap-2 mb-1">
              <LuPhone size={16} className="text-text-muted" />
              <p className="text-sm font-semibold">Text alerts</p>
            </div>
            <p className="text-xs text-text-muted mb-4">
              Optional. Add your mobile number to get a text when your alerts hit.
            </p>

            {phoneVerified ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-live">
                  <LuBadgeCheck size={16} />
                  {phoneNumber} — verified
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneVerified(false);
                    setPhoneInput("");
                    setSmsConsent(false);
                  }}
                  className="text-xs text-text-muted hover:text-text underline"
                >
                  Change number
                </button>
              </div>
            ) : phoneStep === "codeSent" ? (
              <div className="space-y-3">
                <p className="text-xs text-text-muted">
                  Enter the 6-digit code sent to {phoneInput}
                </p>
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="123456"
                  className="w-full bg-surface-muted border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-text/10"
                />
                {phoneError && (
                  <p className="text-danger text-xs">{phoneError}</p>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={phoneSubmitting}
                    onClick={handleVerifyCode}
                  >
                    {phoneSubmitting ? <Spinner size={16} /> : "Verify"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setPhoneStep("idle")}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="tel"
                  autoComplete="tel"
                  aria-label="Mobile number"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+1 555 123 4567"
                  className="w-full bg-surface-muted border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-text/10"
                />
                {phoneError && (
                  <p className="text-danger text-xs">{phoneError}</p>
                )}
                {phoneMessage && (
                  <p className="text-live text-xs">{phoneMessage}</p>
                )}
                {/* Consent wording Twilio checks at opt-in (toll-free
                    verification). Links sit outside the label so tapping
                    one doesn't tick the box. */}
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smsConsent}
                    onChange={(e) => setSmsConsent(e.target.checked)}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <span className="text-xs text-text-muted">
                    I agree to receive recurring automated texts from SyncStock
                    about restocks, new arrivals and price drops at the stores
                    I follow. Message frequency varies. Message and data rates
                    may apply. Reply HELP for help or STOP to opt out.
                  </span>
                </label>
                <p className="text-xs text-text-muted">
                  Not required to buy anything. Read our{" "}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-text">
                    Terms of Service
                  </a>{" "}
                  and{" "}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-text">
                    Privacy Policy
                  </a>
                  .
                </p>
                <Button
                  type="button"
                  variant="primary"
                  disabled={phoneSubmitting || !phoneInput || !smsConsent}
                  onClick={handleSendCode}
                >
                  {phoneSubmitting ? (
                    <Spinner size={16} />
                  ) : (
                    "Send verification code"
                  )}
                </Button>
              </div>
            )}
          </div>
        )}

        <LogoutEverywhere />
        <DeleteAccount />
      </div>
    </div>
  );
}

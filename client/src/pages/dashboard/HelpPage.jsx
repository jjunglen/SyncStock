import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LuLifeBuoy, LuCircleCheck, LuMail, LuChevronDown, LuCalendarClock, LuExternalLink } from "react-icons/lu";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import Button from "../../components/ui/Button.jsx";
import Spinner from "../../components/ui/Spinner.jsx";
import api from "../../lib/api.js";
import { SUPPORT_EMAIL, WALKTHROUGH_URL } from "../../lib/support.js";

// Same keys as the server (support.controller.js TOPICS). With a booking
// page, walkthroughs are booked there (the card above the form), so the
// form doesn't offer them.
const TOPICS = [
  ...(WALKTHROUGH_URL ? [] : [["walkthrough", "Book a walkthrough"]]),
  ["setup", "Getting set up"],
  ["alerts", "Alerts and notifications"],
  ["inventory", "Shopify sync and inventory"],
  ["billing", "Billing and plans"],
  ["bug", "Something isn't working"],
  ["idea", "Feature idea"],
  ["other", "Something else"],
];

const FIELD =
  "w-full bg-surface-muted border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/30";

// Quick answers to what merchants ask most, before they write in
const FAQ = [
  {
    q: "What do the “Assisted” labels on Purchases mean?",
    a: (
      <>
        <strong>Assisted · other size</strong>: the shopper clicked an alert and bought a different size or condition
        of that shoe. <strong>Assisted · same order</strong>: another item the shopper added to the same SyncStock
        checkout. Both came from an alert, just not the exact item it was for.
      </>
    ),
  },
  {
    q: "Where do I change my logo, branding or in-store sign?",
    a: (
      <>
        In{" "}
        <Link to="/settings" className="underline underline-offset-2 hover:text-text">
          Store settings
        </Link>
        . Sizes for “Other” products are in{" "}
        <Link to="/size-settings" className="underline underline-offset-2 hover:text-text">
          Size settings
        </Link>
        .
      </>
    ),
  },
];

// The page they were on before Help, to give the team context
const cameFrom = () => {
  try {
    const ref = new URL(document.referrer);
    return ref.origin === window.location.origin ? ref.pathname : undefined;
  } catch {
    return undefined;
  }
};

export default function HelpPage() {
  // ?topic=walkthrough (the dashboard's welcome card) picks the topic
  const [params] = useSearchParams();
  const [topic, setTopic] = useState(() => (TOPICS.some(([k]) => k === params.get("topic")) ? params.get("topic") : ""));
  const [times, setTimes] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState(null);

  const walkthrough = topic === "walkthrough";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!topic) return setError("Pick a topic");
    if (walkthrough && !times.trim()) return setError("Add a few days and times that suit you");
    if (!walkthrough && message.trim().length < 10) return setError("Tell us a little more (at least 10 characters)");
    setSending(true);
    try {
      const res = await api.post("/store/support", {
        topic,
        subject,
        message,
        times: walkthrough ? times : undefined,
        page: cameFrom(),
      });
      setSentTo(res.data.data?.email || "your email");
    } catch (err) {
      setError(err.response?.data?.message || `Couldn't send. Please email ${SUPPORT_EMAIL} instead.`);
    } finally {
      setSending(false);
    }
  };

  const startOver = () => {
    setTopic("");
    setSubject("");
    setMessage("");
    setTimes("");
    setSentTo(null);
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
      <MerchantSidebar />

      <div className="flex-1 p-4 sm:p-6 overflow-auto max-w-2xl">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2 bg-primary/10 rounded-lg">
            <LuLifeBuoy size={18} className="text-text" />
          </div>
          <h1 className="font-display text-2xl font-semibold">Help</h1>
        </div>
        <p className="text-text-muted text-sm mb-8">
          Questions, problems or ideas — send them here and we'll reply by email, usually within a day.
        </p>

        {/* A 30-minute call to get set up. With a booking page they pick a
            time there; without one, the form below asks for times. */}
        <div className="rounded-xl border border-border bg-surface p-5 sm:p-6 mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-primary/10 rounded-lg shrink-0">
              <LuCalendarClock size={18} className="text-text" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-semibold">Book a walkthrough</h2>
              <p className="text-sm text-text-muted">
                A 30-minute Zoom call to set up your store and answer questions.
              </p>
            </div>
          </div>
          {WALKTHROUGH_URL ? (
            <Button href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer" variant="secondary" className="shrink-0" suffix={<LuExternalLink size={14} aria-hidden="true" />}>
              Pick a time
            </Button>
          ) : (
            <Button
              variant="secondary"
              className="shrink-0"
              onClick={() => {
                setTopic("walkthrough");
                document.getElementById("support-times-anchor")?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            >
              Request a time
            </Button>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 sm:p-6 mb-6">
          {sentTo ? (
            <div className="py-6 text-center">
              <LuCircleCheck size={28} className="mx-auto text-live mb-3" aria-hidden="true" />
              <h2 className="font-semibold mb-1">Request sent</h2>
              <p className="text-sm text-text-muted mb-5">
                {walkthrough ? "We'll email a time and a call link to " : "We'll reply to "}
                <span className="text-text break-all">{sentTo}</span>.
              </p>
              <Button variant="secondary" onClick={startOver}>
                Send another
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="font-semibold">Send a request</h2>
              <div>
                <label htmlFor="support-topic" className="text-xs text-text-muted block mb-1.5">
                  What's it about?
                </label>
                <div className="relative">
                  <select
                    id="support-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className={`${FIELD} appearance-none pr-10`}
                    required
                  >
                    <option value="" disabled>
                      Choose a topic
                    </option>
                    {TOPICS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <LuChevronDown
                    size={16}
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted"
                    aria-hidden="true"
                  />
                </div>
              </div>
              <span id="support-times-anchor" />
              {walkthrough && (
                <div>
                  <label htmlFor="support-times" className="text-xs text-text-muted block mb-1.5">
                    Days and times that suit you
                  </label>
                  <input
                    id="support-times"
                    type="text"
                    value={times}
                    onChange={(e) => setTimes(e.target.value)}
                    maxLength={300}
                    placeholder="Weekdays after 2pm Central"
                    className={FIELD}
                    autoFocus
                  />
                </div>
              )}
              <div>
                <label htmlFor="support-subject" className="text-xs text-text-muted block mb-1.5">
                  Subject <span className="opacity-70">(optional)</span>
                </label>
                <input
                  id="support-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Alerts didn't send for a restock"
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor="support-message" className="text-xs text-text-muted block mb-1.5">
                  {walkthrough ? (
                    <>
                      Anything you'd like to cover? <span className="opacity-70">(optional)</span>
                    </>
                  ) : (
                    "Message"
                  )}
                </label>
                <textarea
                  id="support-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={6}
                  maxLength={5000}
                  placeholder="What happened, and what you expected. Shoe names, sizes or order numbers help."
                  className={`${FIELD} resize-y min-h-32`}
                  required={!walkthrough}
                />
              </div>

              {error && (
                <p className="text-danger text-xs" role="alert">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button type="submit" variant="primary" disabled={sending}>
                  {sending ? <Spinner size={16} /> : walkthrough ? "Request walkthrough" : "Send request"}
                </Button>
                <span className="text-xs text-text-muted">We'll reply to your account email.</span>
              </div>
            </form>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 sm:p-6 mb-6">
          <h2 className="font-semibold mb-3">Quick answers</h2>
          <div className="divide-y divide-border">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group py-3 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  {q}
                  <LuChevronDown
                    size={16}
                    className="mt-0.5 shrink-0 text-text-muted transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 text-sm text-text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>

        <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <LuMail size={15} aria-hidden="true" />
          Prefer email? Write to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-text underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
        </p>
      </div>
    </div>
  );
}

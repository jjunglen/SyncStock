import { useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight } from "react-icons/lu";
import MarketingHeader from "../components/marketing/MarketingHeader.jsx";
import Footer from "../components/marketing/Footer.jsx";
import Button from "../components/ui/Button.jsx";
import Spinner from "../components/ui/Spinner.jsx";
import api from "../lib/api.js";
import { SUPPORT_EMAIL, WALKTHROUGH_URL } from "../lib/support.js";

// syncstock.io/support — for store owners deciding on SyncStock, merchants
// who aren't signed in, and anyone else. Sent to the team by email
// (POST /api/contact); replying answers them. Signed-in merchants have
// Help in their dashboard (pages/dashboard/HelpPage.jsx), which adds
// their store's details.

// Same keys as the server (support.controller.js CONTACT_TOPICS)
const TOPICS = [
  { key: "question", label: "A question before signing up", hint: "How it works, pricing, whether it fits your store" },
  { key: "walkthrough", label: "A walkthrough", hint: "30 minutes on Zoom, using your own store" },
  { key: "store", label: "Help with my store", hint: "You already use SyncStock" },
  { key: "billing", label: "Billing", hint: "Your plan, trial or a charge" },
  { key: "other", label: "Something else", hint: "Partnerships, press, anything" },
];

const FIELD =
  "w-full rounded-xl border border-border bg-surface px-4 py-3 text-[15px] text-text placeholder:text-text-muted/60 transition-colors hover:border-text/20 focus:border-text/40 focus:outline-none";
const LABEL = "mb-2 block text-sm font-medium";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Step({ n, title, children }) {
  return (
    <fieldset className="border-t border-border pt-6">
      <legend className="float-left mb-5 flex w-full items-baseline gap-3">
        <span className="text-sm font-medium text-text-muted tabular-nums">{n}</span>
        <span className="font-display text-lg font-semibold">{title}</span>
      </legend>
      <div className="clear-left">{children}</div>
    </fieldset>
  );
}

export default function SupportPage() {
  const [topic, setTopic] = useState("");
  const [form, setForm] = useState({ name: "", email: "", store: "", times: "", message: "", website: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const walkthrough = topic === "walkthrough";
  // A walkthrough is booked on the calendar page, not through the form
  const booking = walkthrough && Boolean(WALKTHROUGH_URL);
  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!topic) return setError("Choose what you need help with");
    if (!form.name.trim()) return setError("Add your name");
    if (!EMAIL_RE.test(form.email.trim())) return setError("Enter a valid email so we can reply");
    if (walkthrough && !form.times.trim()) return setError("Add a few days and times that suit you");
    if (!walkthrough && form.message.trim().length < 10) return setError("Tell us a little more (at least 10 characters)");
    setSending(true);
    setError("");
    try {
      await api.post("/contact", { ...form, topic, times: walkthrough ? form.times : undefined });
      setSent(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.response?.data?.message || `Couldn't send. Email ${SUPPORT_EMAIL} instead.`);
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setTopic("");
    setForm({ name: "", email: "", store: "", times: "", message: "", website: "" });
    setSent(false);
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-bg text-text">
      <MarketingHeader />
      <main id="main" className="px-4 pt-28 pb-20 sm:pt-36 sm:pb-28">
        <div className="mx-auto max-w-5xl">
          <header className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-wider text-live">Support</p>
            <h1 className="mt-3 font-display text-4xl font-semibold leading-tight sm:text-5xl">Ask us anything</h1>
            <p className="mt-4 text-base text-text-muted sm:text-lg">
              SyncStock is a small team in Dallas. Your message goes straight to the people who build it — no ticket
              queue, no bots.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <picture className="shrink-0">
                <source srcSet="/portfolio/headshot.webp" type="image/webp" />
                <img
                  src="/portfolio/headshot.jpg"
                  alt=""
                  width="44"
                  height="44"
                  className="h-11 w-11 rounded-full border border-border object-cover"
                />
              </picture>
              <p className="text-sm leading-snug">
                <span className="font-medium">John Paul Junglen</span>, founder
                <span className="block text-text-muted">Usually replies within a day</span>
              </p>
            </div>
          </header>

          <div className="mt-14 grid gap-14 md:grid-cols-[minmax(0,1fr)_17rem] md:gap-16">
            {sent ? (
              <div className="border-t border-border pt-8" role="status">
                <p className="font-display text-2xl font-semibold">Thanks, {form.name.trim().split(" ")[0]}.</p>
                <p className="mt-3 max-w-lg text-text-muted">
                  {walkthrough
                    ? "We'll email you a time and a video call link at "
                    : "Your message is on its way. We'll reply to "}
                  <span className="break-all text-text">{form.email.trim()}</span>
                  {walkthrough ? "." : ", usually within a day."}
                </p>
                <Button variant="secondary" className="mt-6" onClick={reset}>
                  Send another message
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="space-y-10">
                <Step n="1" title="What do you need?">
                  <div role="radiogroup" aria-label="What do you need?" className="grid gap-2">
                    {TOPICS.map((t) => {
                      const on = topic === t.key;
                      return (
                        <label
                          key={t.key}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3.5 transition-colors ${
                            on ? "border-text/40 bg-text/[0.04]" : "border-border hover:border-text/20"
                          }`}
                        >
                          <input
                            type="radio"
                            name="topic"
                            value={t.key}
                            checked={on}
                            onChange={() => {
                              setTopic(t.key);
                              setError("");
                            }}
                            className="peer sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 ${
                              on ? "border-text" : "border-text/30"
                            }`}
                          >
                            <span className={`size-2 rounded-full bg-text transition-transform ${on ? "scale-100" : "scale-0"}`} />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[15px] font-medium">{t.label}</span>
                            <span className="block text-sm text-text-muted">{t.hint}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {topic === "store" && (
                    <p className="mt-3 text-sm text-text-muted">
                      Faster:{" "}
                      <Link to="/help" className="text-text underline underline-offset-4">
                        sign in and use Help
                      </Link>{" "}
                      in your dashboard — it sends your store's details with your message.
                    </p>
                  )}
                </Step>

                {/* With a booking page, a walkthrough is booked there:
                    Calendly asks for their name and email itself */}
                {booking && (
                  <div className="border-t border-border pt-6">
                    <p className="font-display text-lg font-semibold">Pick a time that suits you</p>
                    <p className="mt-2 max-w-lg text-text-muted">
                      Choose a slot on our calendar. You'll get a confirmation email with the Zoom link, and it lands on
                      our calendar right away.
                    </p>
                    <Button
                      href={WALKTHROUGH_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="primary"
                      size="lg"
                      className="mt-5"
                      suffix={<LuArrowUpRight size={16} aria-hidden="true" />}
                    >
                      Pick a time
                    </Button>
                  </div>
                )}

                {!booking && (
                <>

                <Step n="2" title="About you">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="support-name" className={LABEL}>Name</label>
                      <input id="support-name" value={form.name} onChange={set("name")} maxLength={120} autoComplete="name" className={FIELD} />
                    </div>
                    <div>
                      <label htmlFor="support-email" className={LABEL}>Email</label>
                      <input
                        id="support-email"
                        type="email"
                        inputMode="email"
                        value={form.email}
                        onChange={set("email")}
                        maxLength={200}
                        autoComplete="email"
                        placeholder="you@yourstore.com"
                        className={FIELD}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="support-store" className={LABEL}>
                        Store name or website <span className="font-normal text-text-muted">— optional</span>
                      </label>
                      <input id="support-store" value={form.store} onChange={set("store")} maxLength={200} autoComplete="organization" className={FIELD} />
                    </div>
                  </div>
                </Step>

                <Step n="3" title={walkthrough ? "When works for you?" : "Your message"}>
                  <div className="space-y-5">
                    {walkthrough && (
                      <div>
                        <label htmlFor="support-times" className={LABEL}>Days and times that suit you</label>
                        <input
                          id="support-times"
                          value={form.times}
                          onChange={set("times")}
                          maxLength={300}
                          placeholder="Weekdays after 2pm Central"
                          className={FIELD}
                        />
                      </div>
                    )}
                    <div>
                      <label htmlFor="support-message" className={LABEL}>
                        {walkthrough ? (
                          <>
                            Anything you'd like to cover? <span className="font-normal text-text-muted">— optional</span>
                          </>
                        ) : (
                          "How can we help?"
                        )}
                      </label>
                      <textarea
                        id="support-message"
                        value={form.message}
                        onChange={set("message")}
                        rows={5}
                        maxLength={5000}
                        className={`${FIELD} min-h-32 resize-y`}
                      />
                    </div>
                  </div>
                </Step>

                {/* Hidden from people; bots fill it in and nothing is sent */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label htmlFor="support-website">Website</label>
                  <input id="support-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-6">
                  <Button type="submit" variant="primary" size="lg" disabled={sending}>
                    {sending ? <Spinner size={16} /> : walkthrough ? "Request a walkthrough" : "Send message"}
                  </Button>
                  {error ? (
                    <p className="text-sm text-danger" role="alert">
                      {error}
                    </p>
                  ) : (
                    <p className="text-sm text-text-muted">We'll reply by email.</p>
                  )}
                </div>
                </>
                )}
              </form>
            )}

            <aside aria-label="Other ways to reach us" className="md:pt-6">
              <h2 className="text-xs font-medium uppercase tracking-wider text-text-muted">Other ways to reach us</h2>
              <dl className="mt-4 divide-y divide-border border-y border-border text-sm">
                <div className="py-4">
                  <dt className="font-medium">Email</dt>
                  <dd className="mt-1">
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="text-text-muted underline underline-offset-4 hover:text-text">
                      {SUPPORT_EMAIL}
                    </a>
                  </dd>
                </div>
                {WALKTHROUGH_URL && (
                  <div className="py-4">
                    <dt className="font-medium">Book a walkthrough</dt>
                    <dd className="mt-1">
                      <a
                        href={WALKTHROUGH_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-text-muted underline underline-offset-4 hover:text-text"
                      >
                        Pick a time <LuArrowUpRight size={13} aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                )}
                <div className="py-4">
                  <dt className="font-medium">Already a SyncStock store?</dt>
                  <dd className="mt-1 text-text-muted">
                    <Link to="/help" className="underline underline-offset-4 hover:text-text">
                      Sign in and use Help
                    </Link>{" "}
                    — it includes your store's details, so we can answer faster.
                  </dd>
                </div>
                <div className="py-4">
                  <dt className="font-medium">Shopping for a pair?</dt>
                  <dd className="mt-1 text-text-muted">
                    Orders, sizes and returns are handled by each store. Reach out to the store you bought from.
                  </dd>
                </div>
              </dl>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

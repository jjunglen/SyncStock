import Section from "./Section.jsx";
import { PLAN } from "../../lib/plan.js";

// Adapted from Launch UI's stats row (MIT — see LAUNCH_UI_LICENSE.md).
// Product facts, not usage claims — keep them matching the code:
// one batched message per drop (digest.service.js), CLICK_WINDOW_DAYS
// (attribution.service.js), the email/push/in-app channels (texts coming
// soon — SMS_ENABLED), and lib/plan.js.
const STATS = [
  { label: "a whole drop in", value: "1", suffix: "alert", description: "sent once your listing finishes, with final photos" },
  { label: "reach shoppers on", value: "3", suffix: "channels", description: "email, push, and in-app, all included" },
  { label: "sales counted within", value: "7", suffix: "days", description: "of a shopper clicking an alert, only when they check out" },
  { label: "start for", value: "$0", suffix: "/mo", description: `or $${PLAN.price} a month for unlimited emails` },
];

export default function StatsSection() {
  return (
    <Section>
      <div className="mx-auto max-w-5xl grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-4 sm:gap-12">
        {/* Phones: each stat centered in its column; from sm up, left-aligned */}
        {STATS.map((s) => (
          <div key={s.label} className="flex flex-col items-center gap-3 text-center sm:items-start sm:text-left">
            <p className="text-sm font-semibold text-text-muted">{s.label}</p>
            <div className="flex items-baseline gap-2">
              <span className="font-display bg-linear-to-r from-text to-text-muted bg-clip-text text-4xl font-medium text-transparent sm:text-5xl md:text-6xl">
                {s.value}
              </span>
              <span className="text-xl font-semibold text-live">{s.suffix}</span>
            </div>
            <p className="text-sm font-semibold text-text-muted text-pretty">
              {s.description}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}

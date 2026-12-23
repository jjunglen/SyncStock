import MarketingHeader from "../components/marketing/MarketingHeader.jsx";
import Footer from "../components/marketing/Footer.jsx";
import BlackHoleBackground from "../components/ui/BlackHoleBackground.jsx";
import PlanCards from "../components/marketing/PlanCard.jsx";
import FAQSection from "../components/marketing/FAQSection.jsx";
import { PLAN, FREE_PLAN } from "../lib/plan.js";

// Billing questions (the home page has the product ones)
const PRICING_FAQS = [
  {
    q: "Is the Free plan really free?",
    a: `Yes. There's no charge and no time limit. Your whole catalog syncs, any number of shoppers can sign up, and you get ${FREE_PLAN.emailLimit} alert emails a month.`,
  },
  {
    q: `What happens after ${FREE_PLAN.emailLimit} emails?`,
    a: `Alert emails pause until the 1st of the next month. Shoppers still get push and in-app alerts, and your dashboard shows how many emails weren't sent. ${PLAN.name} has no email limit, and your first ${PLAN.trialDays} days on it are free.`,
  },
  {
    q: "How am I billed?",
    a: `Free has no bill. ${PLAN.name} is $${PLAN.price} a month through Shopify, on the same bill as your other apps. There's no separate card to add and no contract.`,
  },
  {
    q: "Is there a limit on products or shoppers?",
    a: `No, on any plan. Your full catalog syncs, including what you listed before installing, and you don't pay more as more shoppers sign up.`,
  },
  {
    q: "Do my shoppers pay anything?",
    a: "No. Shoppers sign up free on your store's SyncStock page, save their sizes and get alerts by email, push and in-app at no cost.",
  },
  {
    q: "How do I cancel?",
    a: "Move to Free from your Account page, or uninstall SyncStock from your Shopify admin. Billing stops either way, and nothing else needs to be cancelled.",
  },
];

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <MarketingHeader />

      <main className="relative overflow-hidden">
        {/* The galaxy fills only the pricing area, so it stays centered
            behind the card (on the whole page, the questions below pushed
            its center down past the card) */}
        <section className="relative">
        <div className="absolute inset-0 opacity-50 pointer-events-none">
          <BlackHoleBackground />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 pt-32 pb-20 text-center">
          <h1 className="font-display text-3xl font-semibold mb-2">
            Simple, transparent pricing
          </h1>
          <p className="text-text-muted mb-10">
            Start free. Upgrade when your shoppers want more.
          </p>

          <h2 className="sr-only">Plans</h2>
          <PlanCards to="/signup" />
        </div>
        </section>
        <div className="relative z-10">
          <FAQSection items={PRICING_FAQS} title="Pricing questions" />
        </div>
      </main>

      <Footer />
    </div>
  );
}

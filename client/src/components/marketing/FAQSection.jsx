import { LuChevronDown } from "react-icons/lu";
import Section from "./Section.jsx";

// Adapted from Launch UI's FAQ (MIT — see LAUNCH_UI_LICENSE.md); native
// <details> instead of a Radix accordion, so no extra dependencies
const FAQS = [
  {
    q: "How does SyncStock connect to my store?",
    a: "You approve the SyncStock app in Shopify. Your whole catalog syncs right away, and new listings, stock changes, and price changes keep flowing in on their own.",
  },
  {
    q: "What do my shoppers see?",
    a: "Your own storefront on a SyncStock subdomain with your store's name. Shoppers sign up with email or Google, pick their sizes, browse what's in stock, and set alerts on anything sold out.",
  },
  {
    q: "How do shoppers get notified?",
    a: "By email, push notification, and their in-app inbox — whichever they turn on (text messages are coming soon). Alerts wait until your drop finishes listing (usually a few minutes), then go out together, so shoppers get the whole drop in one message with the final photos. Every link goes straight to the item.",
  },
  {
    q: "Does it work for more than sneakers?",
    a: "Yes. Products sort into sneakers, clothing & accessories and trading cards from your Shopify product types, and shoppers only see the categories you carry. Cards follow collectors' standards: raw condition, grading company and grade, or factory sealed.",
  },
  {
    q: "How do I know it's working?",
    a: "Your dashboard shows revenue attributed to alerts, how many shoppers were notified and clicked, recent purchases, and which products have the most shoppers waiting.",
  },
  {
    q: "Do you send text messages?",
    a: "Text alerts are coming soon. Every paid plan will include a set number each month: 200 on Starter, 500 on Pro and 1,500 on Scale. Until then, alerts go out by email, push, and in-app.",
  },
];

// items: other questions ([{ q, a }]), e.g. the pricing page's
export default function FAQSection({ items = FAQS, title = "Questions and answers" }) {
  return (
    <Section>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-8">
        <h2 className="font-display text-center text-3xl font-semibold sm:text-5xl">
          {title}
        </h2>
        <div className="w-full max-w-3xl divide-y divide-border border-y border-border">
          {items.map(({ q, a }) => (
            <details key={q} className="group py-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-left font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <LuChevronDown
                  size={18}
                  aria-hidden="true"
                  className="shrink-0 text-text-muted transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="max-w-2xl pb-4 text-text-muted text-balance">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

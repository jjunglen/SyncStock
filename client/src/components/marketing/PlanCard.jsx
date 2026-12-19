import { LuCircleCheck, LuClock, LuSprout, LuStore } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import * as PricingCard from "../ui/PricingCard.jsx";
import { PLAN, FREE_PLAN } from "../../lib/plan.js";

// One SyncStock plan. Everything it says comes from lib/plan.js.
function PlanCard({ plan, badge, note, icon: Icon, cta, to, variant = "primary" }) {
  return (
    <PricingCard.Card className="md:row-span-2 md:grid md:grid-rows-subgrid">
      <PricingCard.Header>
        <PricingCard.Plan>
          <PricingCard.PlanName>
            <Icon aria-hidden="true" />
            <h3>{plan.name}</h3>
          </PricingCard.PlanName>
          <PricingCard.Badge>{badge}</PricingCard.Badge>
        </PricingCard.Plan>
        <PricingCard.Price>
          <PricingCard.MainPrice>${plan.price}</PricingCard.MainPrice>
          <PricingCard.Period>/month</PricingCard.Period>
        </PricingCard.Price>
        <PricingCard.Description className="mb-4">
          {plan.info}. {note}
        </PricingCard.Description>
        <Button to={to} variant={variant} className="mt-auto w-full">
          {cta}
        </Button>
      </PricingCard.Header>
      <PricingCard.Body>
        <PricingCard.List>
          {plan.features.map((feature) => (
            <PricingCard.ListItem key={feature} icon={<LuCircleCheck className="text-live" aria-hidden="true" />}>
              {feature}
            </PricingCard.ListItem>
          ))}
        </PricingCard.List>
        {plan.comingSoon && (
          <>
            <PricingCard.Separator>Coming soon</PricingCard.Separator>
            <PricingCard.List>
              {plan.comingSoon.map((feature) => (
                <PricingCard.ListItem key={feature} icon={<LuClock aria-hidden="true" />}>
                  {feature}
                </PricingCard.ListItem>
              ))}
            </PricingCard.List>
          </>
        )}
      </PricingCard.Body>
    </PricingCard.Card>
  );
}

// Free and Starter side by side (stacked on phones), on the home page and
// /pricing. The cards share their two rows (header, features), so buttons
// and lists line up even when one card's text wraps.
export default function PlanCards({ to }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl justify-items-center gap-6 md:grid-cols-2 md:gap-y-0">
      <PlanCard
        plan={FREE_PLAN}
        badge="No card needed"
        note="Stay on it as long as you like."
        icon={LuSprout}
        cta="Start free"
        to={to}
      />
      <PlanCard
        plan={PLAN}
        badge={`${PLAN.trialDays}-day free trial`}
        note="Billed through Shopify."
        icon={LuStore}
        cta="Get Starter"
        to={to}
        variant="secondary"
      />
    </div>
  );
}

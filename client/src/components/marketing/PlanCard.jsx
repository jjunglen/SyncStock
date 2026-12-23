import { LuCircleCheck, LuClock, LuRocket, LuSmartphone, LuSprout, LuStore } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import * as PricingCard from "../ui/PricingCard.jsx";
import { PLAN, FREE_PLAN, PRO_PLAN, SCALE_PLAN } from "../../lib/plan.js";

// On Pro and Scale, until the app is out
const APP_BADGE = PRO_PLAN.soon ? "App coming soon" : "App included";

// One SyncStock plan. Everything it says comes from lib/plan.js.
function PlanCard({ plan, badge, note, icon: Icon, cta, to, variant = "primary", className = "" }) {
  return (
    <PricingCard.Card className={`md:row-span-2 md:grid md:grid-rows-subgrid ${className}`}>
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
        {plan.soon ? (
          <Button disabled className="mt-auto w-full">Coming soon</Button>
        ) : (
          <Button to={to} variant={variant} className="mt-auto w-full">
            {cta}
          </Button>
        )}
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
        {plan.addOn && (
          <div className="mt-6 rounded-lg border border-border bg-surface-muted/60 p-4 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="font-medium">{plan.addOn.name}</span>
              <span className="text-text-muted">+${plan.addOn.price}/month</span>
            </div>
            <p className="mt-1 text-text-muted">{plan.addOn.info}.</p>
            {plan.addOn.soon && <PricingCard.Badge className="mt-3 inline-block">App coming soon</PricingCard.Badge>}
          </div>
        )}
      </PricingCard.Body>
    </PricingCard.Card>
  );
}

// Every plan: stacked on phones, two by two on tablets, all four in a row
// on computers. On the home page and /pricing. Cards side by side share
// their two rows (header, features), so buttons and lists line up even
// when one card's text wraps.
export default function PlanCards({ to }) {
  return (
    <div className="mx-auto grid w-full max-w-sm justify-items-center gap-6 md:max-w-3xl md:grid-cols-2 md:gap-y-0 xl:max-w-6xl xl:grid-cols-4 xl:gap-x-4">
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
      {/* The second row on tablets: its own space above, since the shared
          rows have no gap */}
      <PlanCard plan={PRO_PLAN} badge={APP_BADGE} note="Billed through Shopify." icon={LuSmartphone} cta="Get Pro" to={to} variant="secondary" className="md:mt-6 xl:mt-0" />
      <PlanCard plan={SCALE_PLAN} badge={APP_BADGE} note="Billed through Shopify." icon={LuRocket} cta="Get Scale" to={to} variant="secondary" className="md:mt-6 xl:mt-0" />
    </div>
  );
}

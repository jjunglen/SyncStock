import Section from "./Section.jsx";
import PlanCards from "./PlanCard.jsx";

// Heading adapted from Launch UI's pricing column (MIT — see LAUNCH_UI_LICENSE.md)
export default function PricingSection() {
  return (
    <Section id="pricing">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-12">
        <div className="flex flex-col items-center gap-4 px-4 text-center sm:gap-8">
          <h2 className="font-display text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
            Start free. Upgrade when it&apos;s working.
          </h2>
          <p className="max-w-xl text-base font-medium text-text-muted sm:text-xl">
            No card needed, and no limit on shoppers.
          </p>
        </div>

        <PlanCards to="/onboarding" />
      </div>
    </Section>
  );
}

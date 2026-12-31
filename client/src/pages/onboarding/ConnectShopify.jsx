import { Link } from "react-router-dom";
import { LuExternalLink } from "react-icons/lu";
import Button from "../../components/ui/Button.jsx";
import MarketingHeader from "../../components/marketing/MarketingHeader.jsx";
import SetupShell, { Notice, actionClass } from "./SetupShell.jsx";

// Step 1 of merchant setup. SyncStock is installed from the Shopify App
// Store — Shopify's rules don't allow asking merchants to type their
// store's address. After they approve it in Shopify, the install comes
// back to /onboarding/setup (shopifyInstall.controller.js handleShopifyCallback).
// Merchants are also sent here when an install didn't finish (?error=…).
const APP_STORE_URL =
  import.meta.env.VITE_SHOPIFY_APP_STORE_URL || "https://apps.shopify.com/search?q=syncstock";

const ERRORS = {
  beta: "SyncStock is in private beta. Email hello@syncstock.io to get your store on the list.",
  connect_failed: "Connecting your store didn't finish. Install SyncStock from Shopify again to retry.",
};

export default function ConnectShopify() {
  const error = ERRORS[new URLSearchParams(window.location.search).get("error")] || "";

  return (
    <SetupShell
      step={1}
      header={<MarketingHeader />}
      title="Install SyncStock from Shopify"
      text="Add SyncStock to your store from the Shopify App Store. Once you approve it in Shopify, you'll come right back here to finish setup."
      notice={error && <Notice tone="error">{error}</Notice>}
      actions={
        <>
          <Button href={APP_STORE_URL} className={actionClass} variant="primary" fullWidth suffix={<LuExternalLink size={16} aria-hidden="true" />}>
            Find SyncStock on Shopify
          </Button>
          <p className="mt-6 text-center text-sm text-text-muted">
            Already set up?{" "}
            <Link to="/login" className="text-text underline underline-offset-2">Log in</Link>
            {" · "}
            <Link to="/pricing" className="text-text underline underline-offset-2">See pricing</Link>
          </p>
        </>
      }
    />
  );
}

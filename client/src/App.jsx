import { useEffect, lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation, useNavigationType } from "react-router-dom";
import { IN_SHOPIFY_ADMIN } from "./lib/shopifyAdmin.js";
import Landing from "./pages/Landing.jsx";
import AuthForm from "./components/auth/AuthForm.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import MarketingHeader from "./components/marketing/MarketingHeader.jsx";
import StoreLanding from "./pages/StoreLanding.jsx";
import StoreHeader from "./components/store/StoreHeader.jsx";
import Toaster from "./components/ui/Toaster.jsx";
import { applyStoreApp } from "./lib/appManifest.js";
import StoreAuthLayout from "./components/store/StoreAuthLayout.jsx";
import { getSubdomain, isPortfolioHost } from "./lib/getSubdomain.js";
import Seo from "./components/Seo.jsx";
import { getStoreInfo, readCachedStoreInfo } from "./lib/storeInfo.js";
import { useAppUpdate } from "./lib/appUpdate.js";
import { isLookPage, newLook } from "./look/gate.js";
import { native, toApp } from "./lib/native.js";
import { safeRedirect } from "./lib/safeRedirect.js";

// Pages load when opened, so the landing pages download fast
const ChannelHome = lazy(() => import("./pages/shopify/ChannelHome.jsx"));
const PricingPage = lazy(() => import("./pages/Pricing.jsx"));
const ConnectShopify = lazy(() => import("./pages/onboarding/ConnectShopify.jsx"));
const OnboardingSteps = lazy(() => import("./pages/onboarding/OnboardingSteps.jsx"));
const TurnOnButton = lazy(() => import("./pages/onboarding/TurnOnButton.jsx"));
const EmailVerification = lazy(() => import("./pages/EmailVerification.jsx"));
const ResetPassword = lazy(() => import("./pages/ResetPassword.jsx"));
const MerchantDashboard = lazy(() => import("./components/dashboard/MerchantDashboard.jsx"));
const SourcingPage = lazy(() => import("./components/dashboard/SourcingPage.jsx"));
const StoriesPage = lazy(() => import("./pages/dashboard/StoriesPage.jsx"));
const PurchasesPage = lazy(() => import("./pages/dashboard/PurchasesPage.jsx"));
const AccountSettings = lazy(() => import("./pages/dashboard/AccountSettings.jsx"));
const CustomersPage = lazy(() => import("./pages/dashboard/CustomersPage.jsx"));
const HelpPage = lazy(() => import("./pages/dashboard/HelpPage.jsx"));
const SupportPage = lazy(() => import("./pages/SupportPage.jsx"));
const StoreSettings = lazy(() => import("./pages/dashboard/StoreSettings.jsx"));
const SizeSettings = lazy(() => import("./pages/dashboard/SizeSettings.jsx"));
const InStoreSignPage = lazy(() => import("./pages/dashboard/InStoreSignPage.jsx"));
const StorePricingPage = lazy(() => import("./pages/dashboard/StorePricingPage.jsx"));
const BuyRequestsPage = lazy(() => import("./pages/dashboard/BuyRequestsPage.jsx"));
const SellPage = lazy(() => import("./pages/dashboard/SellPage.jsx"));
const PlatformAdmin = lazy(() => import("./pages/platform/PlatformAdmin.jsx"));
const CustomerDashboard = lazy(() => import("./pages/dashboard/CustomerDashboard.jsx"));
const TrackShoe = lazy(() => import("./pages/dashboard/TrackShoe.jsx"));
const CustomerProfile = lazy(() => import("./pages/dashboard/CustomerProfile.jsx"));
const CustomerAuthForm = lazy(() => import("./pages/store/CustomerAuthForm.jsx"));
const SelectSizes = lazy(() => import("./pages/onboarding/SelectSizes.jsx"));
const Privacy = lazy(() => import("./pages/legal/Privacy.jsx"));
const Terms = lazy(() => import("./pages/legal/Terms.jsx"));
const Cookies = lazy(() => import("./pages/legal/Cookies.jsx"));
const NotFound = lazy(() => import("./pages/NotFound.jsx"));
const StoresPage = lazy(() => import("./pages/StoresPage.jsx"));
const AboutPage = lazy(() => import("./pages/AboutPage.jsx"));
const StoreBrowse = lazy(() => import("./pages/store/StoreBrowse.jsx"));
const StoreProduct = lazy(() => import("./pages/store/StoreProduct.jsx"));
const StoreComingSoon = lazy(() => import("./pages/store/StoreComingSoon.jsx"));
const UseCasePage = lazy(() => import("./pages/UseCasePage.jsx"));
// The new look of a store's shopper site (look/gate.js says which stores)
const Look = lazy(() => import("./look/Look.jsx"));
// Dev only: App Store screenshot compositions (never in the live build)
const AppStoreShots = import.meta.env.DEV ? lazy(() => import("./pages/dev/AppStoreShots.jsx")) : null;
// John Paul's portfolio: the whole site on jape.syncstock.io, and
// /portfolio while developing
const Portfolio = lazy(() => import("./pages/portfolio/Portfolio.jsx"));

// "Skip to content": the first thing a keyboard user tabs to, straight
// past the header to the page's main content
function SkipLink() {
  return (
    <a
      href="#main"
      className="skip-link"
      onClick={(e) => {
        const main = document.querySelector("main");
        if (!main) return;
        e.preventDefault();
        main.setAttribute("tabindex", "-1");
        main.focus();
        main.scrollIntoView();
      }}
    >
      Skip to content
    </a>
  );
}

// In the phone app, signing in is the app's own screen (Apple, Google and
// email; Google doesn't allow its sign-in inside another app's page)
function SignInInApp({ mode }) {
  const { search } = useLocation();
  useEffect(() => {
    toApp({ signin: mode, store: getSubdomain() || "", to: safeRedirect(new URLSearchParams(search).get("redirect"), "/store/dashboard") });
  }, [mode, search]);
  return null;
}

function App() {
  const subdomain = getSubdomain();
  // jape.syncstock.io: John Paul's portfolio instead of the app
  const portfolioHost = isPortfolioHost();
  const { pathname, hash } = useLocation();
  // A store's shopper site (locally: the dev store)
  const onStoreSite = !!subdomain || (import.meta.env.DEV && !!import.meta.env.VITE_DEV_STORE);

  // A new page starts at the top (links like /#features scroll to their
  // section instead); the back button keeps the browser's own position
  // After a deploy, the next page opened loads the new version
  useAppUpdate();

  const navType = useNavigationType();
  // Drawn by the new look, which does its own scrolling
  const look = newLook() && !portfolioHost && isLookPage(pathname);
  useEffect(() => {
    if (navType === "POP" || look) return;
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    // A link to a section (/#features, /#how-it-works): scroll to it once
    // the page has drawn it (pages load on demand, so keep looking briefly)
    let tries = 0;
    const timer = setInterval(() => {
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target || ++tries > 30) {
        clearInterval(timer);
        target?.scrollIntoView({ block: "start" });
      }
    }, 100);
    return () => clearInterval(timer);
  }, [pathname, hash, navType, look]);

  // On the shopper site (a store subdomain, or locally the /store pages),
  // Add to Home Screen installs the store's app (its name and logo).
  // Every store uses SyncStock's colors (no per-store brand color).
  const storePages =
    !!subdomain || (import.meta.env.DEV && !!import.meta.env.VITE_DEV_STORE && pathname.startsWith("/store"));

  useEffect(() => {
    if (!storePages) return;
    const cached = readCachedStoreInfo();
    if (cached) applyStoreApp(cached);
    getStoreInfo().then(applyStoreApp).catch(() => {});
  }, [storePages]);

  // On a store's site, fetch the pages shoppers open next while the
  // browser is idle, so tapping Browse, a product or the dashboard doesn't
  // show a blank screen while that page downloads
  useEffect(() => {
    if (!onStoreSite || newLook()) return;
    const preload = () => {
      import("./pages/store/StoreBrowse.jsx");
      import("./pages/store/StoreProduct.jsx");
      import("./pages/dashboard/CustomerDashboard.jsx");
    };
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const handle = idle(preload);
    return () => cancel(handle);
  }, [onStoreSite]);

  return (
    <>
    <SkipLink />
    {!portfolioHost && <Seo />}
    {/* Pages load on demand; while one does, a page-colored screen (with
        the store's header on a store's site, so it never goes blank) */}
    <Suspense fallback={<div className="min-h-screen bg-bg">{onStoreSite && !look && <StoreHeader />}</div>}>
    {portfolioHost ? (
      <Routes>
        <Route path="/*" element={<Portfolio />} />
      </Routes>
    ) : look ? (
      <Look />
    ) : (
    <Routes>
      {/* Opening the app in the Shopify admin starts at the channel page */}
      <Route
        path="/"
        element={IN_SHOPIFY_ADMIN ? <Navigate to="/channel" replace /> : subdomain ? <StoreLanding /> : <Landing />}
      />
      {/* The sales channel page — only inside the Shopify admin */}
      <Route path="/channel" element={IN_SHOPIFY_ADMIN ? <ChannelHome /> : <Navigate to="/dashboard" replace />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/cookies" element={<Cookies />} />
      {/* Joined stores, and the "Built for" pages (lib/useCases.js) */}
      <Route path="/stores" element={<StoresPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/support" element={<SupportPage />} />
      <Route path="/for/:kind" element={<UseCasePage />} />
      <Route path="/login" element={
        <div className="min-h-screen bg-bg">
          <MarketingHeader />
          <main className="pt-16"><AuthForm initialMode="login" /></main>
        </div>
      } />
      <Route path="/signup" element={
        <div className="min-h-screen bg-bg">
          <MarketingHeader />
          <main className="pt-16"><AuthForm initialMode="signup" /></main>
        </div>
      } />
      <Route path="/onboarding" element={<ConnectShopify />} />
      <Route path="/onboarding/setup" element={<OnboardingSteps />} />
      <Route path="/onboarding/button" element={<ProtectedRoute requireMerchant><TurnOnButton /></ProtectedRoute>} />
      {/* Old setup path — links sent before the new flow still work */}
      <Route path="/onboarding/subdomain" element={<OnboardingSteps />} />
      <Route path="/email-verification" element={<EmailVerification />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/store" element={<StoreLanding />} />
      {/* A store's public catalog and product pages — no account needed */}
      <Route path="/browse" element={onStoreSite ? <StoreBrowse /> : <NotFound />} />
      <Route path="/p/:slug" element={onStoreSite ? <StoreProduct /> : <NotFound />} />
      {/* Trying alerts out: the new look draws it (look/preview.jsx) */}
      <Route path="/preview" element={onStoreSite ? <Navigate to="/" replace /> : <NotFound />} />
      {/* The store's Coming soon page (when the merchant turned it on) */}
      <Route path="/coming-soon" element={onStoreSite ? <StoreComingSoon /> : <NotFound />} />
      <Route path="/dashboard" element={<ProtectedRoute requireMerchant><MerchantDashboard /></ProtectedRoute>} />
      <Route path="/sourcing" element={<ProtectedRoute requireMerchant><SourcingPage /></ProtectedRoute>} />
      <Route path="/purchases" element={<ProtectedRoute requireMerchant><PurchasesPage /></ProtectedRoute>} />
      <Route path="/stories" element={<ProtectedRoute requireMerchant><StoriesPage /></ProtectedRoute>} />
      <Route path="/account" element={<ProtectedRoute requireMerchant><AccountSettings /></ProtectedRoute>} />
      <Route path="/customers" element={<ProtectedRoute requireMerchant><CustomersPage /></ProtectedRoute>} />
      <Route path="/help" element={<ProtectedRoute requireMerchant><HelpPage /></ProtectedRoute>} />
      <Route path="/prices" element={<ProtectedRoute requireMerchant><StorePricingPage /></ProtectedRoute>} />
      {/* Old link: Price check is now the Pricing page's StockX tab */}
      <Route path="/price-check" element={<Navigate to="/prices?tab=stockx" replace />} />
      <Route path="/buy-requests" element={<ProtectedRoute requireMerchant><BuyRequestsPage /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute requireMerchant><StoreSettings /></ProtectedRoute>} />
      <Route path="/size-settings" element={<ProtectedRoute requireMerchant><SizeSettings /></ProtectedRoute>} />
      <Route path="/settings/sign" element={<ProtectedRoute requireMerchant><InStoreSignPage /></ProtectedRoute>} />
      <Route path="/platform" element={<ProtectedRoute><PlatformAdmin /></ProtectedRoute>} />
      <Route path="/store/dashboard" element={<ProtectedRoute loginPath="/store/login"><CustomerDashboard /></ProtectedRoute>} />
      <Route path="/store/track" element={<ProtectedRoute loginPath="/store/login"><TrackShoe /></ProtectedRoute>} />
      <Route path="/store/sell" element={<ProtectedRoute loginPath="/store/login"><SellPage /></ProtectedRoute>} />
      <Route path="/store/profile" element={<ProtectedRoute loginPath="/store/login"><CustomerProfile /></ProtectedRoute>} />
      <Route path="/onboarding/size" element={<ProtectedRoute loginPath="/store/login"><SelectSizes /></ProtectedRoute>} />
      <Route path="/store/login" element={native() ? <SignInInApp mode="login" /> : <StoreAuthLayout><CustomerAuthForm initialMode="login" /></StoreAuthLayout>} />
      <Route path="/store/signup" element={native() ? <SignInInApp mode="signup" /> : <StoreAuthLayout><CustomerAuthForm initialMode="signup" /></StoreAuthLayout>} />
      {/* Any other address: "Page not found" (not indexed); inside the
          Shopify admin, the app's start page (Shopify can open admin paths
          the app doesn't have) */}
      {AppStoreShots && <Route path="/dev/app-store" element={<AppStoreShots />} />}
      {import.meta.env.DEV && <Route path="/portfolio/*" element={<Portfolio base="/portfolio" />} />}
      <Route path="*" element={IN_SHOPIFY_ADMIN ? <Navigate to="/channel" replace /> : <NotFound />} />
    </Routes>
    )}
    </Suspense>
    <Toaster />
    </>
  );
}

export default App;
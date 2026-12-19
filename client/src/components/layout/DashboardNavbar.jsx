import { useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  LuBell,
  LuLayoutDashboard,
  LuSearch,
  LuUser,
  LuPlus,
  LuLogOut,
  LuSun,
  LuMoon,
  LuShoppingBag,
  LuHandCoins,
  LuMenu,
  LuStore,
  LuClock,
} from "react-icons/lu";
import StoreBrandMark from "../store/StoreBrandMark.jsx";
import Drawer, { DrawerSection, DrawerLink, DrawerButton } from "../ui/Drawer.jsx";
import BetaBadge from "../ui/BetaBadge.jsx";
import NotificationBell from "./NotificationBell.jsx";
import CartDrawer from "../dashboard/CartDrawer.jsx";
import Button from "../ui/Button.jsx";
import ShinyButton from "../ui/ShinyButton.jsx";
import api from "../../lib/api.js";
import { useTheme } from "../../lib/theme.js";
import { useCart } from "../../lib/cart.js";
import { storeHomePath } from "../../lib/storeLinks.js";
import { useStoreInfo } from "../../lib/storeInfo.js";
import { appAwareUrl } from "../../lib/inApp.js";
import { getSubdomain } from "../../lib/getSubdomain.js";
import { newLook } from "../../look/gate.js";

// The sweep on the Sell button: the brand gold, and a lighter tint for
// the hover glow
const SWEEP = "#fdba72";
const SWEEP_SOFT = "#fed7aa";

// The new look draws its own header around these pages (look/Look.jsx)
export default function DashboardNavbar() {
  return newLook() ? null : <Navbar />;
}

function Navbar() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const store = useStoreInfo();
  // Phones and tablets: the menu drawer (components/ui/Drawer.jsx)
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  // The other stores this shopper joined, for "Switch store" (shown only
  // with 2 or more); loaded the first time the menu opens
  const [myStores, setMyStores] = useState(null);
  useEffect(() => {
    if (!menuOpen || myStores) return;
    api
      .get("/auth/my-stores")
      .then((res) => setMyStores(res.data.data || []))
      .catch(() => setMyStores([]));
  }, [menuOpen, myStores]);
  const here = getSubdomain();
  const otherStores = myStores && myStores.length > 1 ? myStores.filter((s) => s.subdomain !== here) : [];
  const storeName = store?.name || "";
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  // ?cart=open opens the cart; ?cart=checkout (back from sign-up, or
  // "Check out" on a product) also starts checkout on the store's site
  const [cartParam] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("cart");
    if (value) {
      // Once only — not again on refresh or coming back from Shopify
      params.delete("cart");
      const rest = params.toString();
      window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
    }
    return value;
  });
  const [cartOpen, setCartOpen] = useState(cartParam === "open" || cartParam === "checkout");
  const cartItems = useCart();

  // ?cart=open arriving while already on the page (the "View cart" link
  // in the Added to your cart toast): open the cart as the new address
  // renders, then drop the flag so the page's own params (tab, filters)
  // stay as they were
  const [seenSearch, setSeenSearch] = useState(search);
  if (search !== seenSearch) {
    setSeenSearch(search);
    if (new URLSearchParams(search).get("cart") === "open") setCartOpen(true);
  }
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("cart") !== "open") return;
    params.delete("cart");
    const rest = params.toString();
    navigate(`${pathname}${rest ? `?${rest}` : ""}`, { replace: true });
  }, [search, pathname, navigate]);
  const { theme, toggleTheme } = useTheme();

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (err) {
      console.error("Logout failed:", err);
    } finally {
      navigate(storeHomePath());
    }
  };

  // Which menu row is the page on screen (the dashboard's tabs are ?tab=)
  const tab = pathname === "/store/dashboard" ? new URLSearchParams(search).get("tab") || "instock" : null;
  const menuItems = [
    { label: "In stock in your sizes", icon: LuLayoutDashboard, to: "/store/dashboard?tab=instock", active: tab === "instock" },
    { label: "Browse", icon: LuSearch, to: "/store/dashboard?tab=browse", active: tab === "browse" },
    ...(store?.coming_soon
      ? [{ label: "Coming soon", icon: LuClock, to: "/store/dashboard?tab=coming", active: tab === "coming" }]
      : []),
    { label: "Your alerts", icon: LuBell, to: "/store/dashboard?tab=alerts", active: tab === "alerts" },
    { label: "Track an item", icon: LuPlus, to: "/store/track", active: pathname === "/store/track" },
    ...(store?.sell_enabled
      ? [{ label: "Sell your items", icon: LuHandCoins, to: "/store/sell", active: pathname === "/store/sell", beta: true }]
      : []),
    { label: "Profile and sizes", icon: LuUser, to: "/store/profile", active: pathname === "/store/profile" },
  ];

  return (
    <>
      <header className="fixed top-0 left-0 w-full z-40 bg-bg/90 backdrop-blur border-b border-border">
        <div className="max-w-6xl mx-auto px-4 md:px-10 h-16 flex items-center justify-between">
          <Link to="/store/dashboard" className="flex items-center gap-2">
            <StoreBrandMark name={storeName || "Store"} logoUrl={store?.logo_url} />
          </Link>

          <div className="flex items-center gap-1.5 md:gap-3">
            {store?.sell_enabled && (
              <ShinyButton
                label="Sell your items"
                badge="Beta"
                onClick={() => navigate("/store/sell")}
                accentColor={SWEEP}
                accentSoftColor={SWEEP_SOFT}
                fillColor="var(--color-shiny-fill)"
                insetColor="var(--color-shiny-edge)"
                labelColor="var(--color-shiny-label)"
                badgeColor="var(--color-shiny-badge)"
                badgeTextColor="var(--color-shiny-badge-text)"
                padding="0.5rem 1rem"
                fontSize="0.8125rem"
                className="hidden md:inline-flex mr-1"
              />
            )}
            <button
              onClick={toggleTheme}
              className="hidden lg:block p-2 rounded-lg text-text-muted hover:text-text hover:bg-text/5 transition-colors"
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            >
              {theme === "light" ? <LuMoon size={18} /> : <LuSun size={18} />}
            </button>
            <NotificationBell />
            <button
              onClick={() => setCartOpen(true)}
              className={`relative p-2 rounded-lg transition-colors ${
                cartItems.length > 0 ? "cart-glow" : "text-text-muted hover:text-text hover:bg-text/5"
              }`}
              aria-label={`Cart, ${cartItems.length} item${cartItems.length === 1 ? "" : "s"}`}
            >
              <LuShoppingBag size={18} />
              {cartItems.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-text text-[10px] font-semibold leading-4 text-center">
                  {cartItems.length}
                </span>
              )}
            </button>
            <button
              onClick={() => navigate("/store/profile")}
              className="hidden lg:flex p-2 rounded-lg text-text-muted hover:text-text hover:bg-text/5 transition-colors"
              aria-label="Profile and sizes"
            >
              <LuUser size={18} />
            </button>
            <button
              onClick={() => setShowLogoutConfirm(true)}
              className="hidden lg:block text-sm text-text-muted hover:text-text transition-colors"
            >
              Sign out
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className="lg:hidden -mr-2 p-2.5 rounded-lg text-text hover:bg-text/5 transition-colors"
            >
              <LuMenu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} storeName={storeName} autoCheckout={cartParam === "checkout"} />

      <Drawer open={menuOpen} onClose={closeMenu} title={storeName || "Menu"}>
        <DrawerSection>
          {menuItems.map((item) => (
            <DrawerLink key={item.to} to={item.to} icon={item.icon} active={item.active} onClick={closeMenu}>
              {item.label}
              {item.beta && <BetaBadge size="xs" className="ml-2 align-middle" />}
            </DrawerLink>
          ))}
        </DrawerSection>
        {otherStores.length > 0 && (
          <DrawerSection title="Switch store">
            {otherStores.map((s) => (
              <DrawerLink key={s.subdomain} href={appAwareUrl(s.url)} icon={LuStore} onClick={closeMenu}>
                {s.name}
              </DrawerLink>
            ))}
          </DrawerSection>
        )}
        <DrawerSection title="More">
          <DrawerLink to={storeHomePath()} icon={LuStore} onClick={closeMenu}>
            {storeName ? `${storeName} home page` : "Store home page"}
          </DrawerLink>
          <DrawerButton icon={theme === "light" ? LuMoon : LuSun} onClick={toggleTheme}>
            {theme === "light" ? "Dark mode" : "Light mode"}
          </DrawerButton>
          <DrawerButton
            icon={LuLogOut}
            onClick={() => {
              closeMenu();
              setShowLogoutConfirm(true);
            }}
          >
            Sign out
          </DrawerButton>
        </DrawerSection>
      </Drawer>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div
            className="pop-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowLogoutConfirm(false)}
          />
          <div className="pop-panel relative bg-surface border border-border rounded-2xl w-full max-w-sm p-6 z-10">
            <h3 className="text-base font-semibold mb-2">Sign out?</h3>
            <p className="text-sm text-text-muted mb-6">
              You'll need to log back in to see your alerts and account.
            </p>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                fullWidth
                onClick={() => setShowLogoutConfirm(false)}
              >
                Cancel
              </Button>
              <Button variant="danger" fullWidth onClick={handleLogout}>
                Sign out
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

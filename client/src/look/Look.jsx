import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { LuArrowUp, LuBanknote, LuBell, LuChevronDown, LuHouse, LuLayoutGrid, LuMenu, LuMoon, LuSearch, LuShoppingBag, LuSun, LuUser } from "react-icons/lu";
import "@fontsource-variable/archivo/wdth.css";
import ProtectedRoute from "../components/ProtectedRoute.jsx";
import { useCart } from "../lib/cart.js";
import { openSavedCart, useSavedCart } from "../lib/savedCart.js";
import { useStoreInfo } from "../lib/storeInfo.js";
import { native } from "../lib/native.js";
import { useTheme } from "../lib/theme.js";
import { isMerchantSession, useSignedIn } from "../lib/useSignedIn.js";
import { ALERTS, HOME, screenFor, shoePath } from "./address.js";
import { checkOut, COUNTING, loadStock, readPlace, savePlace, setTapped, usePlace, useShopper, useStock, useWantedSoon } from "./data.js";
import { RemoveSheet, Sheet, ShareSheet } from "./parts.jsx";
import { isWearStore } from "./engine.js";
import { LookContext } from "./shared.js";
import { BrandsSheet, DropsSheet, EverySizeSheet, FilterSheet, Home, List, Search, Shop } from "./lists.jsx";
import { AlertSheet, Shoe } from "./shoe.jsx";
import { AlertedSheet, Alerts, AppPushSheet, ClearInboxSheet } from "./alerts.jsx";
import { CardsSheet, EditAlertSheet, Footer, Front, HowSheet, InstallSheet, LogoutSheet, MeSheet, MenuSheet, NotifySheet, SizesSheet, StoresSheet, TryIt, You } from "./account.jsx";
import "./look.css";

// The new look of a store's shopper site (gate.js says who sees it). One
// page that stays put: the address picks the screen, a pair opens over the
// list it came from, and going back lands exactly where they were.

// These keep their own pages, drawn inside the new frame
const SellPage = lazy(() => import("../pages/dashboard/SellPage.jsx"));
const TrackShoe = lazy(() => import("../pages/dashboard/TrackShoe.jsx"));
const CustomerProfile = lazy(() => import("../pages/dashboard/CustomerProfile.jsx"));

const NO_SIZES = [];
// Alerts opens for everyone: finding something to watch comes before an account
const NEEDS_LOGIN = ["home", "you", "sell", "track"];
// Coming back within a day opens where they left off
const KEEP_MS = 24 * 60 * 60 * 1000;
// The app comes back to whichever screen they closed it on; the website to
// where they were shopping
const PLACES = ["home", "shop", "list", "search"];
const APP_PLACES = [...PLACES, "alerts", "you"];

// Where each address was scrolled to, and how many cards it had drawn
const spots = new Map();

// Links from emails, push and the current site: ?item=, ?tab=, ?cart=, ?track=
const oldLink = (location) => {
  if (location.pathname !== HOME) return null;
  const p = new URLSearchParams(location.search);
  if (p.has("item")) return { item: p.get("item"), alert: p.has("alert") || p.get("from") === "alert", alertId: p.get("alert") };
  if (p.has("track")) return { item: p.get("track") };
  if (p.has("cart")) return { cart: p.get("cart") };
  if (p.get("tab") === "browse") {
    p.delete("tab");
    return { to: `/browse${p.size ? `?${p}` : ""}` };
  }
  if (p.get("tab") === "coming") return { to: "/coming-soon" };
  return null;
};

export default function Look() {
  const location = useLocation();
  const how = useNavigationType();
  const navigate = useNavigate();
  const stock = useStock();
  const signedIn = useSignedIn();
  const shopper = useShopper(!!signedIn);
  const store = useStoreInfo();
  const { theme, toggleTheme } = useTheme();
  const cart = useCart();
  useSavedCart(COUNTING && !!signedIn && !!store?.followup_emails, cart);
  const [kind, setKind] = usePlace("kind", "shoe");
  const [dial, setDials] = usePlace("dial", {});
  const [women, setWomen] = usePlace("women", false);
  const [two, setTwo] = usePlace("two", window.innerWidth >= 700);
  const [sheet, setSheet] = useState(null);
  const [badLogo, setBadLogo] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // ---- Which list is showing, and whether a pair is open over it
  const isShoe = location.pathname.startsWith("/p/");
  const bg = isShoe ? location.state?.bg : null;
  const view = useMemo(() => {
    const { pathname, search } = bg || location;
    return { pathname, search };
  }, [bg, location]);
  const path = view.pathname + view.search;
  const screen = screenFor(view);

  // A new page starts fresh; changing a filter keeps the list in place
  const [shown, setShown] = useState({ path, screen, key: 0, count: 0 });
  if (shown.path !== path) {
    const same = how === "REPLACE" && shown.screen === screen;
    setShown({ path, screen, key: same ? shown.key : shown.key + 1, count: how === "POP" || location.state?.resume ? spots.get(path)?.count || 0 : 0, same });
  }

  // Shoes or clothing: sizes lead. Anything else goes by its aisles, and
  // sizes saved at another store mean nothing. Before the stock is here,
  // the store's own categories say.
  const wear = useMemo(
    () => (stock.status === "ok" ? isWearStore(stock.items) : !store || (store.enabled_categories || []).some((c) => c === "sneakers" || c === "clothing")),
    [stock.status, stock.items, store],
  );
  // Sells sneakers: release dates mean something here
  const shoes = wear && (!store || (store.enabled_categories || []).includes("sneakers"));
  const mySizes = (wear && shopper.profile?.sizes) || NO_SIZES;
  const isMine = useCallback((i) => mySizes.includes(i.size), [mySizes]);
  const ready = stock.status === "ok";
  useWantedSoon(ready);

  // ---- Scrolling: top for a new page, the same spot coming back
  const count = useRef(0);
  const onCount = useCallback((n) => {
    count.current = n;
  }, []);
  useEffect(() => {
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = before;
    };
  }, []);
  const resume = !!location.state?.resume;
  const placed = useRef("");
  const done = useRef(null);
  useLayoutEffect(() => {
    // Only when the list itself changed: a pair opening over it doesn't count
    if (!ready || done.current === shown) return;
    done.current = shown;
    const id = `${shown.key}`;
    if (placed.current === id) {
      // A filter changed while scrolled down: start at the list's first row
      const bar = document.querySelector(".k-split");
      const top = bar ? bar.getBoundingClientRect().top : 1;
      const search = document.querySelector(".k-findbar")?.offsetHeight || 0; // stays on screen over it
      if (shown.same && top < 0) window.scrollTo(0, window.scrollY + top - 80 - search);
      return;
    }
    const first = placed.current === "";
    placed.current = id;
    const last = readPlace().last;
    const spot = spots.get(path) || (first && last?.path === path ? last : null);
    window.scrollTo(0, (how === "POP" || resume) && spot ? spot.y : 0);
  }, [shown, ready, path, how, resume]);

  // Remember the place as they go, for Back and for next time
  const shoeOpen = isShoe ? location.pathname + location.search : null;
  useEffect(() => {
    let timer = 0;
    const save = () => {
      timer = 0;
      if (!ready || document.documentElement.classList.contains("k-locked")) return;
      spots.set(path, { y: window.scrollY, count: count.current });
      if ((native() ? APP_PLACES : PLACES).includes(screen)) savePlace({ last: { path, y: window.scrollY, count: count.current, at: Date.now() } });
    };
    const later = () => {
      timer ||= setTimeout(save, 200);
    };
    save();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", later);
      window.removeEventListener("pagehide", save);
    };
  }, [path, screen, ready, shoeOpen]);

  // The pair open over it is part of the place: closing the app on a shoe
  // comes back to that shoe, with the list still behind it
  const reopen = location.state?.shoe;
  useEffect(() => {
    if (screen !== "front" && !reopen) savePlace({ shoe: shoeOpen ? { path: shoeOpen, at: Date.now() } : null });
  }, [shoeOpen, screen, reopen]);
  useEffect(() => {
    if (!reopen || !ready) return;
    // Off this page's history first, or Back would open the pair again
    navigate(path, { replace: true, state: { resume: true } });
    navigate(reopen, { state: { bg: view, opened: true } });
  }, [reopen, ready, navigate, path, view]);

  // ---- Getting around
  const go = useCallback(
    (to, { replace = false, list = false } = {}) => {
      if (!list) setSheet(null);
      navigate(to, { replace });
    },
    [navigate],
  );
  const openShoe = useCallback(
    (item, card) => {
      const photo = card?.querySelector(".k-tile")?.getBoundingClientRect();
      setTapped(photo?.width ? photo : null);
      setSheet(null);
      navigate(shoePath(item), { state: { bg: view, opened: true } });
    },
    [navigate, view],
  );
  const closeShoe = () => {
    if (location.state?.opened) navigate(-1);
    else navigate(bg ? bg.pathname + bg.search : "/browse", { replace: true });
  };

  // ---- Old links, once there's stock to find the pair in
  const old = signedIn ? oldLink(location) : null;
  const oldKey = old ? location.key + location.search : null;
  const handled = useRef(null);
  useEffect(() => {
    if (!oldKey || !ready || handled.current === oldKey) return;
    handled.current = oldKey;
    const link = oldLink(location);
    if (link.to) navigate(link.to, { replace: true });
    else if (link.item) {
      const item = stock.byId.get(link.item);
      if (item) navigate(`${shoePath(item)}${link.alertId ? `&alert=${encodeURIComponent(link.alertId)}` : link.alert ? "&from=alert" : ""}`, { replace: true, state: { bg: { pathname: HOME, search: "" } } });
      else {
        navigate(HOME, { replace: true });
        queueMicrotask(() => setSheet({ type: "gone" }));
      }
    } else if (link.cart) {
      navigate(HOME, { replace: true });
      if (link.cart === "checkout" && cart.length) checkOut(cart, true, navigate).then((note) => note && setSheet({ type: "menu" }));
      else if (link.cart === "open" && !cart.length) openSavedCart().then(() => setSheet({ type: "menu" }));
      else queueMicrotask(() => setSheet({ type: "menu" }));
    }
  }, [oldKey, ready, location, navigate, stock.byId, cart]);

  // ---- Opening the store's front door: signed in, straight to where they
  // left off today, or Home. The app does it without an account too, for the
  // screens that don't need one.
  if (screen === "front" && !isMerchantSession() && (signedIn || native())) {
    const fresh = (spot) => (how === "POP" && spot && now - spot.at < KEEP_MS ? spot : null);
    const open = (spot) => signedIn || !NEEDS_LOGIN.includes(screenFor(new URL(spot.path, window.location.origin)));
    const kept = fresh(readPlace().last);
    const last = kept && open(kept) ? kept : null;
    const shoe = fresh(readPlace().shoe)?.path;
    if (last) spots.set(last.path, { y: last.y, count: last.count });
    // Not known yet if they're signed in: only what we're sure of
    if (signedIn || last || (shoe && signedIn === false)) return <Navigate to={last?.path || (signedIn ? HOME : "/browse")} replace state={{ resume: true, shoe }} />;
  }

  const storeName = store?.name || "";
  const look = {
    ...stock, ...shopper, signedIn: !!signedIn, signedOut: signedIn === false, storeName, wear, shoes, now, kind, setKind, dial, setDial: (k, z) => setDials({ ...dial, [k]: z }),
    women, setWomen, two, setTwo, mySizes, isMine, go, navigate, openShoe, openSheet: setSheet, cartCount: cart.length,
    theme, toggleTheme, startCount: shown.count, onCount,
  };

  const body = () => {
    if (screen === "sell" || screen === "track" || (screen === "you" && new URLSearchParams(view.search).has("all"))) {
      const Page = screen === "sell" ? SellPage : screen === "track" ? TrackShoe : CustomerProfile;
      return <div className="k-embed"><Suspense fallback={<Loading />}><Page /></Suspense></div>;
    }
    if (screen === "you") return <You />;
    if (screen === "alerts") return <Alerts view={view} />;
    if (stock.status === "loading") return <Loading cards />;
    if (stock.status === "error") {
      return (
        <div className="k-empty">
          <p>We couldn't load the store just now.</p>
          <button type="button" className="k-go" onClick={() => loadStock().catch(() => {})}>Try again</button>
        </div>
      );
    }
    if (screen === "shoe") return <Shoe view={view} onClose={closeShoe} />;
    if (screen === "front") return <Front />;
    if (screen === "preview") return <TryIt />;
    if (screen === "shop") return <Shop />;
    if (screen === "list") return <List view={view} />;
    if (screen === "search") return <Search view={view} />;
    return <Home />;
  };
  const gated = NEEDS_LOGIN.includes(screen) && signedIn !== true;

  const unread = shopper.inbox?.some((n) => !n.read);
  const homeTo = signedIn ? HOME : "/";
  const tabs = [
    ["Home", LuHouse, homeTo, ["home", "front", "preview"]],
    ["Shop", LuLayoutGrid, "/browse", ["shop", "list", "shoe"]],
    ["Search", LuSearch, "/browse?q=", ["search"]],
    ["Alerts", LuBell, ALERTS, ["alerts", "track"]],
    ...(store?.sell_enabled ? [["Sell", LuBanknote, "/store/sell", ["sell"]]] : []),
    ["Profile", LuUser, "/store/profile", ["you"]],
  ];
  // Tapping the tab you're on goes to its top
  const tab = (e, to) => {
    if (to === path) {
      e.preventDefault();
      toTop();
    }
  };
  const face = (
    <>
      {store?.logo_url && badLogo !== store.logo_url ? <img src={store.logo_url} alt="" onError={() => setBadLogo(store.logo_url)} /> : <span className="k-letter">{storeName.replace(/^the /i, "")[0]}</span>}
      <span>{storeName}</span>
    </>
  );
  // In the app the name switches stores (Home has its own tab). On the web
  // it goes home: a store's site is about that store only.
  const brand = native() ? (
    <button type="button" className="k-brand k-brand-pick" aria-haspopup="dialog" aria-label={`${storeName}, switch store`} onClick={() => setSheet({ type: "stores" })}>{face}<LuChevronDown aria-hidden="true" /></button>
  ) : (
    <Link to={homeTo} className="k-brand" aria-label={`${storeName} home`}>{face}</Link>
  );
  const cartButton = (
    <button type="button" className="k-tool" data-tap="hop" aria-haspopup="dialog" aria-label={`Cart, ${cart.length} ${cart.length === 1 ? "item" : "items"}`} onClick={() => setSheet({ type: "menu" })}>
      <LuShoppingBag />{cart.length > 0 && <em>{cart.length}</em>}
    </button>
  );
  const close = () => setSheet(null);

  return (
    <LookContext.Provider value={look}>
      <div className="k-root">
        <div className="k-page">
          <nav className="k-nav" aria-label="Main">
            {brand}
            {tabs.map(([label, Icon, to, on]) => (
              <Link key={label} to={to} data-tap={label === "Alerts" ? "bell" : undefined} className={`k-tab ${label === "Sell" ? "k-tab-sell" : ""}`} aria-current={on.includes(screen) ? "page" : undefined} onClick={(e) => tab(e, to)}>
                <Icon aria-hidden="true" />{label}
                {label === "Alerts" && unread && screen !== "alerts" && <i className="k-news"><span className="sr-only">New</span></i>}
              </Link>
            ))}
            <span className="k-tools">
              <button type="button" className="k-tool" aria-label={theme === "dark" ? "Light mode" : "Dark mode"} onClick={toggleTheme}>{theme === "dark" ? <LuSun /> : <LuMoon />}</button>
              {cartButton}
              {signedIn ? <button type="button" className="k-tool k-words" onClick={() => setSheet({ type: "logout" })}>Log out</button> : signedIn === false && <Link className="k-tool k-words" to="/store/login">Log in</Link>}
            </span>
          </nav>
          <header className="k-top">
            {brand}
            <span>
              {cartButton}
              <button type="button" className="k-tool" aria-haspopup="dialog" aria-label="Menu" onClick={() => setSheet({ type: "menu" })}><LuMenu /></button>
            </span>
          </header>
          <main id="main" className={`k-main k-is-${screen}`} key={shown.key}>
            {gated ? <ProtectedRoute loginPath="/store/login">{body()}</ProtectedRoute> : body()}
          </main>
          <Footer />
          <ToTop />
        </div>

        {isShoe && bg && ready && <Shoe view={location} over onClose={closeShoe} />}

        {sheet?.type === "menu" && <MenuSheet onClose={close} />}
        {sheet?.type === "share" && <ShareSheet item={sheet.item} onClose={close} />}
        {sheet?.type === "uncart" && <RemoveSheet item={sheet.item} onClose={close} />}
        {sheet?.type === "drops" && <DropsSheet when={sheet.when} onClose={close} />}
        {sheet?.type === "everysize" && <EverySizeSheet title={sheet.title} stops={sheet.stops} value={sheet.value} onClose={close} />}
        {sheet?.type === "brands" && <BrandsSheet onClose={close} />}
        {sheet?.type === "filter" && <FilterSheet view={view} q={sheet.q} onClose={close} />}
        {sheet?.type === "alert" && <AlertSheet target={sheet.target} preset={sheet.preset} onClose={close} />}
        {sheet?.type === "clearinbox" && <ClearInboxSheet onClose={close} />}
        {sheet?.type === "cards" && <CardsSheet onClose={close} />}
        {sheet?.type === "alerted" && <AlertedSheet what={sheet.what} onClose={close} />}
        {sheet?.type === "apppush" && <AppPushSheet what={sheet.what} onClose={close} />}
        {sheet?.type === "editalert" && <EditAlertSheet id={sheet.id} onClose={close} />}
        {sheet?.type === "sizes" && <SizesSheet category={sheet.category} onClose={close} />}
        {sheet?.type === "notify" && <NotifySheet onClose={close} />}
        {sheet?.type === "me" && <MeSheet onClose={close} />}
        {sheet?.type === "stores" && <StoresSheet onClose={close} />}
        {sheet?.type === "how" && <HowSheet onClose={close} />}
        {sheet?.type === "install" && <InstallSheet onClose={close} />}
        {sheet?.type === "logout" && <LogoutSheet onClose={close} />}
        {sheet?.type === "gone" && (
          <Sheet title="That one just sold" onClose={close} foot={<button type="button" className="k-go" onClick={close}>See what's in stock</button>}>
            <p className="k-mute k-inset">Your alert stays on, so you'll hear first if it comes back.</p>
          </Sheet>
        )}
      </div>
    </LookContext.Provider>
  );
}

// Jump most of the way, then glide the last stretch: gliding through a
// whole long list would load every photo in it
const toTop = () => {
  const near = window.innerHeight * 1.5;
  if (window.scrollY > near) window.scrollTo(0, near);
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }));
};

function ToTop() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => setOn(window.scrollY > window.innerHeight);
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return <button type="button" className={`k-totop ${on ? "k-on" : ""}`} aria-label="Back to top" tabIndex={on ? 0 : -1} onClick={toTop}><LuArrowUp /></button>;
}

function Loading({ cards = false }) {
  return (
    <div role="status" aria-label="Loading">
      {cards ? <div className="k-grid k-ghosts">{Array.from({ length: 8 }, (_, i) => <span key={i} />)}</div> : <p className="k-mute k-inset">Loading</p>}
    </div>
  );
}

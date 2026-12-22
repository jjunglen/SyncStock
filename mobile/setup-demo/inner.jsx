import "./polaris.js";
import { boot, db } from "../prototype/demo.js";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import "../../client/src/App.css";
import App from "../../client/src/App.jsx";
import Toaster from "../../client/src/components/ui/Toaster.jsx";
import Look from "../../client/src/look/Look.jsx";
import { isLookPage } from "../../client/src/look/gate.js";
import { installTapPulse } from "../../client/src/lib/tapPulse.js";
import { installScrollFade } from "../../client/src/lib/scrollFade.js";
import { shop } from "./merchant.js";
import { Approve, Charge, Editor, Listing, Publishing } from "./shopify.jsx";
import "./inner.css";

// The demo's page: SyncStock's real screens, with an example page of
// Shopify's over them when setup goes to Shopify.
const tell = (type, more) => window.parent.postMessage({ from: "syncstock", type, db, ...more }, "*");
// Another part of the demo (the merchant's side or the shopper's) loads the page again
const leave = (next) => tell("go", { next });

// Everything that would open another page or tab
let openUrl = () => {};
window.open = (url) => (openUrl(String(url)), null);
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented) return;
  e.preventDefault();
  openUrl(a.getAttribute("href"));
});

function Demo() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [over, setOver] = useState(boot.over || "");
  const [note, setNote] = useState("");

  useEffect(() => {
    openUrl = (url) => {
      if (/themes\/current\/editor/.test(url)) return setOver(/open=section/.test(url) ? "section" : "button");
      if (/charges\/approve/.test(url)) return setOver(/setup=1/.test(url) ? "charge" : "upgrade");
      if (/with=publications/.test(url)) return setOver("publishing");
      if (/\/google$/.test(url)) {
        Object.assign(shop, { owner: { full_name: "Sam Sample", email: "sam@example.com" }, step: "subdomain" });
        return leave({ path: "/onboarding/setup" });
      }
      if (/\.syncstock\.io/.test(url)) return leave({ store: "corner-kicks", path: "/" });
      if (/^\/settings\/sign/.test(url)) return navigate(url);
      setNote(/^shopify:/.test(url) ? "In the real app, this opens your products in Shopify." : "In the real app, this opens another page.");
    };
  });
  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(""), 4000);
    return () => clearTimeout(timer);
  }, [note]);
  // The outline beside the page follows along
  useEffect(() => {
    const say = () => tell("at", { path: pathname, over, step: shop.step, store: boot.store || "" });
    say();
    window.addEventListener("demo-saved", say);
    return () => window.removeEventListener("demo-saved", say);
  });

  // Back from Shopify: SyncStock looks again by itself, as on the real site
  const back = () => {
    setOver("");
    setTimeout(() => document.dispatchEvent(new Event("visibilitychange")), 50);
  };
  const plan = (approved, setup) => {
    if (approved) shop.plan = "starter";
    if (setup) {
      setOver("");
      navigate(`/onboarding/button${approved ? "" : "?billing=declined"}`, { replace: true });
    } else leave({ path: "/dashboard" });
  };

  const missing = /^\/(prices|buy-requests)$/.test(pathname);
  return (
    <>
      {boot.store ? (isLookPage(pathname) ? <><Look /><Toaster /></> : <Elsewhere text="Signing in isn't part of this demo." to="/" />) : missing ? <Elsewhere text="This page isn't part of the setup demo." to="/dashboard" /> : <App key={search.includes("fresh") ? search : "app"} />}
      {over === "listing" && <Listing go={setOver} />}
      {over === "approve" && <Approve go={setOver} done={() => setOver("")} />}
      {(over === "charge" || over === "upgrade") && <Charge approve={() => plan(true, over === "charge")} decline={() => plan(false, over === "charge")} />}
      {over === "publishing" && <Publishing allow={() => { shop.allowed = true; leave({ path: "/channel" }); }} cancel={() => { shop.publish = "off"; leave({ path: "/channel" }); }} />}
      {(over === "button" || over === "section") && <Editor section={over === "section"} save={() => { shop[over] = true; back(); }} cancel={back} />}
      {note && <p className="x-toast" role="status">{note}</p>}
    </>
  );
}

function Elsewhere({ text, to }) {
  const navigate = useNavigate();
  return (
    <main className="x-else">
      <p>{text}</p>
      <button className="x-main" onClick={() => navigate(to)}>Go back</button>
    </main>
  );
}

// "Fill it in for me" beside the page, and a tapped notification
window.addEventListener("message", ({ data }) => {
  if (data?.type === "fill") {
    const put = (el, value) => {
      if (!el) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    put(document.querySelector("input[autocomplete=name]"), "Sam Sample");
    put(document.querySelector("input[autocomplete=email]"), "sam@example.com");
    put(document.querySelector("input[autocomplete=new-password]"), "sample-only");
    put(document.querySelector("input[placeholder=yourstore]"), "corner-kicks");
  }
  if (data?.type === "open") leave({ store: "corner-kicks", path: new URL(data.url).pathname + new URL(data.url).search });
});

if (boot.store) installTapPulse();
installScrollFade();
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={[boot.path || "/channel"]}><Demo /></MemoryRouter>);
tell("shown", { store: boot.store || "" });

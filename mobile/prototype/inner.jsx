import "./capacitor.js";
import { boot } from "./demo.js";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useEffect } from "react";
import "../../client/src/App.css";
import Look from "../../client/src/look/Look.jsx";
import { isLookPage } from "../../client/src/look/gate.js";
import Toaster from "../../client/src/components/ui/Toaster.jsx";
import { safeRedirect } from "../../client/src/lib/safeRedirect.js";
import { openLink, setupNative, toApp } from "../../client/src/lib/native.js";
import { installTapPulse } from "../../client/src/lib/tapPulse.js";
import { installScrollFade } from "../../client/src/lib/scrollFade.js";
import Shell from "../src/App.jsx";
import "../src/shell.css";
import "./inner.css";

// One page of the app: either its own screens or one store's site, exactly
// the code that ships, on a pretend phone. Moving between them loads the
// page again, like the real one.
window.addEventListener("message", ({ data }) => {
  if (data?.type === "open") (boot.store ? openLink : boot.onLink)?.(data.url);
});

function Store() {
  const { pathname, search } = useLocation();
  const ask = /^\/store\/(login|signup)$/.exec(pathname);
  // client/src/App.jsx does this in the app
  useEffect(() => {
    if (ask) toApp({ signin: ask[1], store: boot.store, to: safeRedirect(new URLSearchParams(search).get("redirect"), "/store/dashboard") });
  });
  return isLookPage(pathname) ? <Look /> : null;
}

const root = createRoot(document.getElementById("root"));
if (boot.store) {
  setupNative();
  installTapPulse();
  installScrollFade();
  root.render(<MemoryRouter initialEntries={[boot.path || "/"]}><Store /><Toaster /></MemoryRouter>);
} else {
  root.render(<Shell />);
}
window.parent.postMessage({ from: "syncstock", type: "shown", store: boot.store || "" }, "*");

// "Pulse to confirm" on every button: a tap gives the button a quick pop
// and a soft ring (App.css .tap-pulse), so every press shows it landed,
// including Sign out, menu items and icon buttons. One listener for the
// whole site (main.jsx). Links styled as buttons opt in with data-pulse
// (Button.jsx links, the merchant dashboard's stat cards). Disabled buttons don't pulse, and anything inside
// [data-no-pulse] opts out.
import { tapFelt } from "./native.js";

const BUTTONS = "button, a[data-pulse], [role='button'], [role='menuitem'], [role='tab'], [role='option'], input[type='submit'], input[type='button'], summary";

// In the phone app, the ones that change something are felt too
const FELT = ".k-go, .k-buy, .k-act, .k-switch";

export function installTapPulse() {
  if (typeof document === "undefined") return;
  document.addEventListener("click", (e) => e.target instanceof Element && e.target.closest(FELT) && tapFelt(), true);
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target instanceof Element && e.target.closest(BUTTONS);
      if (!el || el.disabled || el.getAttribute("aria-disabled") === "true" || el.closest("[data-no-pulse]")) return;
      el.classList.remove("tap-pulse");
      void el.offsetWidth; // restart it on a quick second tap
      el.classList.add("tap-pulse");
      clearTimeout(el._tapPulse);
      el._tapPulse = setTimeout(() => el.classList.remove("tap-pulse"), 650);
    },
    true,
  );
}

// The keyboard goes away the ways people expect in the phone app: Done
// above it, a tap on an empty spot, or scrolling. The app hides the Done bar
// unless it's asked for, and a page inside an app doesn't do the rest.
//   keyboard — the app's Keyboard plugin
const TYPING = "input:not([type=checkbox], [type=radio], [type=range]), textarea";
const TAPS = "input, textarea, select, button, a, label, summary, [role=button], [role=option], [contenteditable]";
const DRAG = 24; // px: less than this is a tap that moved a little

export const installEasyKeyboard = (keyboard) => {
  Promise.resolve(keyboard?.setAccessoryBarVisible?.({ isVisible: true })).catch(() => {});
  const close = () => document.activeElement?.matches?.(TYPING) && document.activeElement.blur();
  // Not on a button: closing the keyboard moves the page, and the tap would
  // miss it
  document.addEventListener("click", (e) => !e.target.closest?.(TAPS) && close());
  let from = null;
  document.addEventListener("touchstart", (e) => (from = e.target.closest?.(TYPING) ? null : e.touches[0].clientY), { passive: true });
  document.addEventListener(
    "touchmove",
    (e) => {
      if (from === null || Math.abs(e.touches[0].clientY - from) < DRAG) return;
      from = null;
      close();
    },
    { passive: true },
  );
};

// Return on a field with another after it goes there, not to "send"
export const nextField = (e) => {
  if (e.key !== "Enter" || !e.target.matches(TYPING)) return;
  const fields = [...e.currentTarget.querySelectorAll(TYPING)];
  const next = fields[fields.indexOf(e.target) + 1];
  if (!next) return;
  e.preventDefault();
  next.focus();
};

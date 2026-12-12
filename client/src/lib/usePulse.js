import { useEffect, useRef, useState } from "react";

// "Pulse to confirm": returns "pulse-confirm" (App.css) for one run when
// `on` turns true — after an alert is set, an item goes in the cart, a
// link is copied. Not on the first render, so things already done don't
// pulse when the page opens.
export default function usePulse(on) {
  const [pulsing, setPulsing] = useState(false);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current) {
      setPulsing(true);
      const t = setTimeout(() => setPulsing(false), 650);
      was.current = on;
      return () => clearTimeout(t);
    }
    was.current = on;
  }, [on]);
  return pulsing ? "pulse-confirm" : "";
}

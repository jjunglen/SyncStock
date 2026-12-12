import usePulse from "../../lib/usePulse.js";

// Wraps a button so it pulses once when `on` turns true (lib/usePulse.js)
export default function Pulse({ on, className = "", children }) {
  const pulse = usePulse(on);
  return <div className={`rounded-xl ${pulse} ${className}`}>{children}</div>;
}

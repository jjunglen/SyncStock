import { useQrCode } from "../lib/qrCode.js";

// This site's address for a phone camera. Its own file: the QR maker only
// downloads when a computer shows one.
export default function AppQr() {
  const src = useQrCode(`${window.location.origin}/`);
  return src ? <img src={src} alt="QR code that opens this site on your phone" /> : null;
}

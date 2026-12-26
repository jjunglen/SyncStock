import App from "./App.jsx";
import { useCurrency } from "./lib/currency.js";

// Prices everywhere follow the store's currency: if it isn't the one this
// browser had, the site is drawn again (lib/currency.js)
export default function InCurrency() {
  return <App key={useCurrency()} />;
}

import MerchantSidebar from "./MerchantSidebar.jsx";
import Spinner from "../ui/Spinner.jsx";

// The frame of every merchant page: the menu on the side (on top on
// phones) and the page beside it.
//   className — how wide the page gets ("max-w-2xl")
//   loading   — a spinner instead of the page
export default function MerchantPage({ className = "", loading = false, children }) {
  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
      <MerchantSidebar />
      {loading ? (
        <div className="flex-1 p-4 sm:p-6"><Spinner size={20} /></div>
      ) : (
        <div className={`flex-1 p-4 sm:p-6 overflow-auto ${className}`}>{children}</div>
      )}
    </div>
  );
}

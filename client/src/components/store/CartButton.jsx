import { LuCheck, LuShoppingBag } from "react-icons/lu";
import { useCart, addToCart, MAX_CART_ITEMS } from "../../lib/cart.js";
import { showToast } from "../../lib/toast.js";

// Add to cart from a card, without opening the product: the shopper's
// cart (lib/cart.js), checked out together from the header's cart.
//   variant "icon":   a solid "Add to cart" button for a card's price row
//                     (Browse inventory, In stock), first in the row — white
//                     on dark, black on light, so it stands apart from the
//                     mint condition tags;
//                     "In cart" with a check in a mint outline once it's in.
//                     iconOnlyOnPhones: just the icon on phone-width
//                     screens (2-across cards, where the words don't fit);
//                     compact: smaller text (4-across cards)
//   variant "button": a full-width button (Your alerts, when the alert's
//                     item is in stock)
// Its taps stay on the button, so they never open the product too.
export default function CartButton({ item, variant = "icon", iconOnlyOnPhones = false, compact = false }) {
  const cart = useCart();
  const inCart = cart.some((i) => i.id === item.id);
  const full = !inCart && cart.length >= MAX_CART_ITEMS;

  const add = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (inCart) {
      showToast({ message: "It's already in your cart", link: { to: "/store/dashboard?cart=open", label: "View cart" } });
      return;
    }
    if (full) {
      showToast({ tone: "error", message: `Your cart is full (${MAX_CART_ITEMS} items). Check out or remove something first.` });
      return;
    }
    addToCart(item);
    showToast({ message: "Added to your cart", link: { to: "/store/dashboard?cart=open", label: "View cart" } });
  };

  const label = inCart ? `${item.product_name} is in your cart` : `Add ${item.product_name} to your cart`;

  if (variant === "button") {
    return (
      <button
        type="button"
        onClick={add}
        aria-label={label}
        className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
          inCart ? "border border-live/40 text-live" : "bg-primary text-primary-text hover:brightness-105"
        }`}
      >
        {inCart ? <LuCheck size={16} aria-hidden="true" /> : <LuShoppingBag size={16} aria-hidden="true" />}
        {inCart ? "In your cart" : "Add to cart"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={add}
      aria-label={label}
      title={inCart ? "In your cart" : "Add to cart"}
      className={`mr-1 inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 font-semibold transition ${compact ? "text-xs" : "text-sm"} ${
        iconOnlyOnPhones ? "max-sm:w-7 max-sm:px-0" : ""
      } ${inCart ? "text-live ring-1 ring-live/50 ring-inset" : "bg-text text-bg shadow-sm hover:opacity-90"}`}
    >
      {inCart ? <LuCheck size={16} aria-hidden="true" /> : <LuShoppingBag size={16} aria-hidden="true" />}
      <span className={iconOnlyOnPhones ? "max-sm:hidden" : ""}>{inCart ? "In cart" : "Add to cart"}</span>
    </button>
  );
}

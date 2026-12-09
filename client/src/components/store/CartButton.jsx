import { useLocation } from "react-router-dom";
import { LuCheck, LuShoppingBag } from "react-icons/lu";
import { useCart, addToCart, removeFromCart, MAX_CART_ITEMS } from "../../lib/cart.js";
import { showToast } from "../../lib/toast.js";

// Add to cart from a card, without opening the product: the shopper's
// cart (lib/cart.js), checked out together from the header's cart.
//   variant "icon":   the template's main button, "Add to cart", for a card's price row
//                     (Browse inventory, In stock), first in the row — with
//                     a glow and a bright edge (App.css .cart-cta), so it
//                     reads as a button next to the flat condition tag;
//                     "In cart" with a check in a brand outline once it's in.
//                     iconOnlyOnPhones: just the icon on phone-width
//                     screens (2-across cards, where the words don't fit);
//                     compact: smaller text (4-across cards)
//   variant "square": just the bag, in a square, beside a card's Buy now
//                     (ProductCard.jsx); compact: a little smaller
//   variant "button": a full-width button (Your alerts, when the alert's
//                     item is in stock)
// Its taps stay on the button, so they never open the product too.
// "View cart" in the toast: this same page (its tab and filters kept) with
// ?cart=open, which the header (DashboardNavbar) answers by opening the cart
const viewCartLink = ({ pathname, search }) => {
  const params = new URLSearchParams(search);
  params.set("cart", "open");
  return { to: `${pathname}?${params}`, label: "View cart" };
};

export default function CartButton({ item, variant = "icon", iconOnlyOnPhones = false, compact = false }) {
  const cart = useCart();
  const location = useLocation();
  const inCart = cart.some((i) => i.id === item.id);
  const full = !inCart && cart.length >= MAX_CART_ITEMS;

  const add = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Tapped again once it's in: offer to take it back out (a button in
    // the toast, so a stray second tap never removes it on its own)
    if (inCart) {
      showToast({
        message: "It's in your cart. Remove it?",
        action: {
          label: "Remove",
          onClick: () => {
            removeFromCart(item.id);
            showToast({ message: "Removed from your cart" });
          },
        },
      });
      return;
    }
    if (full) {
      showToast({ tone: "error", message: `Your cart is full (${MAX_CART_ITEMS} items). Check out or remove something first.` });
      return;
    }
    addToCart(item);
    showToast({ message: "Added to your cart", link: viewCartLink(location) });
  };

  const label = inCart ? `${item.product_name} is in your cart` : `Add ${item.product_name} to your cart`;

  // A square bag button beside a card's Buy now (ProductCard.jsx); a
  // check in a brand outline once it's in the cart
  if (variant === "square") {
    return (
      <button
        type="button"
        onClick={add}
        aria-label={label}
        title={inCart ? "In your cart (tap to remove)" : "Add to cart"}
        className={`inline-flex shrink-0 items-center justify-center transition rounded-[calc(1.4rem-12px)] ${compact ? "size-8" : "size-9"} ${
          inCart ? "text-live ring-1 ring-live/50 ring-inset" : "cart-cta"
        }`}
      >
        {inCart ? <LuCheck size={16} aria-hidden="true" /> : <LuShoppingBag size={16} aria-hidden="true" />}
      </button>
    );
  }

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
      title={inCart ? "In your cart (tap to remove)" : "Add to cart"}
      className={`mr-1.5 inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-bold transition ${compact ? "h-8 rounded-lg px-2.5 text-xs" : "h-9 rounded-xl px-3.5 text-sm"} ${
        iconOnlyOnPhones ? "max-sm:w-7 max-sm:px-0" : ""
      } ${inCart ? "text-live ring-1 ring-live/50 ring-inset" : "cart-cta"}`}
    >
      {inCart ? <LuCheck size={16} aria-hidden="true" /> : <LuShoppingBag size={16} aria-hidden="true" />}
      <span className={iconOnlyOnPhones ? "max-sm:hidden" : ""}>{inCart ? "In cart" : "Add to cart"}</span>
    </button>
  );
}

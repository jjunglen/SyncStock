import { useState, useEffect } from "react";
import {
  LuX,
  LuExternalLink,
  LuBell,
  LuShoppingBag,
  LuCheck,
  LuEye,
} from "react-icons/lu";
import Button from "../ui/Button.jsx";
import { DealCompare } from "./DealChip.jsx";
import Spinner from "../ui/Spinner.jsx";
import api, { API_URL } from "../../lib/api.js";
import { useCart, addToCart, MAX_CART_ITEMS } from "../../lib/cart.js";
import OtherSizes from "./OtherSizes.jsx";
import LinePickButton from "./LinePickButton.jsx";
import CardPhotos from "./CardPhotos.jsx";
import { itemConditionLabel } from "../../lib/alertOptions.js";
import { countProductClick } from "../../lib/productClick.js";
import Pulse from "../ui/Pulse.jsx";
import SwapIcon from "../ui/SwapIcon.jsx";
import { price } from "../../lib/currency.js";


// fromAlert: opened from an alert (email, push or the bell). The top says
// why they're here, Buy now credits the alert, and if it sold out again
// before they got here it says their alert is still on.
// alertId: that alert, for the store's sales report
export default function ProductModal({ item, onClose, onAlertCreated, alerts, onOpenItem, fromAlert = false, alertId = null }) {
  const [isSubmittingAlert, setIsSubmittingAlert] = useState(false);
  const [alertSet, setAlertSet] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const cartItems = useCart();
  const inCart = cartItems.some((i) => i.id === item.id);
  const cartFull = cartItems.length >= MAX_CART_ITEMS;

  // No repeats, so a thumbnail and its photo in the swiper line up
  const images = [...new Set((item.image_urls?.length ? item.image_urls : [item.image_url]).filter(Boolean))];

  // Count this shopper's look (the merchant's "Most viewed" panel); the
  // answer is how many other shoppers looked at it in the last 7 days
  const [viewers, setViewers] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .post(`/inventory/${item.id}/view`)
      .then((res) => active && setViewers(res.data?.data?.viewers || 0))
      .catch(() => {});
    countProductClick(item.shopify_product_id, "popup");
    return () => {
      active = false;
    };
  }, [item.id, item.shopify_product_id]);

  useEffect(() => {
    const handleEsc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  const isInStock = item.available > 0;
  // Worth showing from 2 other shoppers up
  const showViewers = viewers >= 2;
  // Already tracking this exact size (so a sold-out item needs no new alert)
  const sameName = (a) => String(a.product_name || "").trim().toLowerCase() === String(item.product_name || "").trim().toLowerCase();
  const alreadyTracking = (alerts || []).some((a) => sameName(a) && (a.size || null) === (item.size || null));

  // Buy now pulses on the tap (the checkout opens in another tab)
  const [buyTapped, setBuyTapped] = useState(false);
  const handleBuyNow = () => {
    setBuyTapped(true);
    setTimeout(() => setBuyTapped(false), 700);
    const params = new URLSearchParams({ inventory_id: item.id });
    if (alertId) params.set("alert_id", alertId);
    window.open(
      `${API_URL}/redirect?${params.toString()}`,
      "_blank",
    );
  };

  const handleSetAlert = async () => {
    setIsSubmittingAlert(true);
    try {
      await api.post("/alerts", {
        product_name: item.product_name,
        category: item.category,
        size: item.size,
        sku: item.sku || null,
        image_url: item.image_urls?.[0] || item.image_url || null,
        notify_email: true,
        notify_inapp: true,
      });
      setAlertSet(true);
      onAlertCreated?.();
    } catch (err) {
      console.error("Failed to create alert:", err);
    } finally {
      setIsSubmittingAlert(false);
    }
  };

  const condition = itemConditionLabel(item);

  // Phones: one column, photo on top, with a 12px gap to the screen's
  // edges. Computers: like the product's own
  // page — the photo (swipeable, thumbnails below) on the left, and the
  // brand, name, price, buttons and details on the right.
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-4">
      <div
        className="pop-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="pop-panel relative bg-surface border border-border rounded-2xl w-full md:max-w-4xl max-h-[calc(100dvh-1.5rem)] md:max-h-[92vh] flex flex-col z-10 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <p className="text-sm font-medium text-text truncate pr-4">
            {item.product_name}
          </p>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-text-muted hover:text-text shrink-0"
          >
            <LuX size={22} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          {fromAlert && (
            <div className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium ${isInStock ? "bg-live/10 text-live" : "bg-text/5 text-text-muted"}`}>
              <LuBell size={15} aria-hidden="true" />
              {isInStock
                ? alertId
                  ? `Back in stock${item.size ? ` in size ${item.size}` : ""}. Grab it before it's gone.`
                  : `New in your size${item.size ? ` (${item.size})` : ""}`
                : "This one sold out again before you got here"}
            </div>
          )}

          <div className="md:grid md:grid-cols-2 md:gap-8 md:p-6">
            {/* Photos: square like the stores' photos (on phones capped so
                the buttons stay in view); swipe, or arrows on hover.
                Phones: a white band with a true square in the middle, at
                most 45% of the screen tall. (A square box with a
                max-height isn't square on iPhone Safari: the photos came
                out cropped at the sides.) */}
            <div>
              <div className="bg-white md:bg-transparent">
              <div style={{ viewTransitionName: "product-photo" }} className="relative mx-auto aspect-square w-full max-w-[45vh] overflow-hidden bg-white md:max-w-none md:rounded-2xl md:border md:border-border">
                <CardPhotos
                  item={{ ...item, image_urls: images }}
                  imgClassName="p-2"
                  emptyClassName="bg-surface-muted"
                  large
                  fullSize
                  index={imageIndex}
                  onIndexChange={setImageIndex}
                />
              </div>
              </div>
              {images.length > 1 && (
                <div data-scroll-fade className="mt-3 hidden gap-2 overflow-x-auto md:flex">
                  {images.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setImageIndex(i)}
                      aria-label={`Photo ${i + 1}`}
                      aria-pressed={imageIndex === i}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-white ${imageIndex === i ? "border-text" : "border-border"}`}
                    >
                      <img src={src} alt={`${item.product_name}, photo ${i + 1}`} loading="lazy" className="h-full w-full object-contain p-0.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 md:p-0">
              {item.brand && (
                <p className="text-xs font-medium uppercase tracking-wider text-text-muted">{item.brand}</p>
              )}
              <h2 className="mt-1 font-display text-xl md:text-2xl font-semibold text-text text-balance">
                {item.product_name}
              </h2>
              <p className="mt-3 text-2xl font-semibold text-text">
                {price(parseFloat(item.price).toFixed(0))}
              </p>
              {(condition || item.sku) && (
                <p className="mt-1 text-sm text-text-muted">
                  {[condition, item.sku && `SKU: ${item.sku}`].filter(Boolean).join(" · ")}
                </p>
              )}

              <div className="mt-4 mb-5 flex gap-2 flex-wrap">
                {item.size && (
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full border border-border bg-surface-muted text-text">
                    Size {item.size}
                  </span>
                )}
                {showViewers && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-text/5 text-text-muted">
                    <LuEye size={12} aria-hidden="true" />
                    {viewers} people viewed this this week
                  </span>
                )}
                {!isInStock && (
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-warn/10 text-warn">
                    Not in stock
                  </span>
                )}
              </div>

              <DealCompare item={item} />

              {isInStock ? (
                <>
                  <div className="flex flex-col gap-3">
                    <Pulse on={buyTapped}>
                    <Button variant="primary" fullWidth onClick={handleBuyNow}>
                      <span className="flex items-center justify-center gap-2">
                        Buy now <LuExternalLink size={16} />
                      </span>
                    </Button>
                    </Pulse>
                    <Pulse on={inCart}>
                    <Button
                      variant="secondary"
                      fullWidth
                      disabled={inCart || cartFull}
                      onClick={() => addToCart(item)}
                    >
                      <span className="flex items-center justify-center gap-2">
                        <SwapIcon on={inCart} onIcon={<LuCheck size={16} />} offIcon={<LuShoppingBag size={16} />} />
                        {inCart ? "In your cart" : "Add to cart"}
                      </span>
                    </Button>
                    </Pulse>
                  </div>
                  <p className="text-xs text-text-muted mt-3">
                    {cartFull && !inCart
                      ? `Your cart is full (${MAX_CART_ITEMS} items). Check out or remove something first.`
                      : "Buy this now, or add it to your cart to check out with other items"}
                  </p>
                </>
              ) : alertSet || alreadyTracking ? (
                <div className="py-2">
                  <p className="text-sm text-live font-medium">
                    {alertSet ? "Alert set — we'll notify you when it's back" : "Your alert is still on — we'll tell you the next time it's back"}
                  </p>
                </div>
              ) : (
                <Button
                  variant="primary"
                  fullWidth
                  disabled={isSubmittingAlert}
                  onClick={handleSetAlert}
                >
                  <span className="flex items-center justify-center gap-2">
                    {isSubmittingAlert ? (
                      <Spinner size={18} />
                    ) : (
                      <>
                        <LuBell size={16} /> Set alert for this size
                      </>
                    )}
                  </span>
                </Button>
              )}

              <LinePickButton item={item} />

              {/* The product's description from Shopify (condition notes,
                  what's included) — plain text, before they buy */}
              {item.description && (
                <div className="mt-6 border-t border-border pt-5">
                  <p className="text-sm font-medium text-text mb-2">Details</p>
                  <p className="text-sm text-text-muted leading-relaxed whitespace-pre-line break-words">
                    {item.description}
                  </p>
                </div>
              )}

              <OtherSizes
                item={item}
                alerts={alerts}
                onOpenItem={onOpenItem}
                onAlertCreated={onAlertCreated}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { LuShare2, LuLink, LuMessageCircle, LuMail, LuCheck } from "react-icons/lu";
import { FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { productPath, formatPrice } from "../../lib/productPath.js";
import { getSubdomain } from "../../lib/getSubdomain.js";
import { showToast } from "../../lib/toast.js";
import { useStoreInfo } from "../../lib/storeInfo.js";
import SwapIcon from "../ui/SwapIcon.jsx";

// Share a product with a friend. On a phone it opens the phone's own share
// sheet (Messages, Instagram, Snapchat…); on a computer, a small menu:
// Copy link, Text, WhatsApp, X, Email. The link is the product's page on
// this store's site, tagged ?ref=share. Link previews (photo, name, price)
// come from the server (/api/seo/preview, client/vercel.json).
// variant "row": a quiet icon in a card's price row (keeps its taps, so
// they never open the product). variant "full": a button on the product page.

const stop = (e) => {
  e.preventDefault();
  e.stopPropagation();
};

export const shareUrl = (item) =>
  `https://${getSubdomain() || "www"}.syncstock.io${productPath(item)}?ref=share`;

const canPhoneShare = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.share === "function" &&
  typeof window !== "undefined" &&
  window.matchMedia?.("(pointer: coarse)").matches;

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers: a hidden text box
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "absolute";
    box.style.left = "-9999px";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand?.("copy");
    box.remove();
    return !!ok;
  }
};

export default function ShareButton({ item, variant = "row", className = "" }) {
  const storeName = useStoreInfo()?.name;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrap = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !wrap.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!item?.shopify_product_id) return null;

  const url = shareUrl(item);
  const price = formatPrice(item.price);
  const title = `${item.product_name}${price ? ` · ${price}` : ""}`;
  const text = `${item.product_name}${storeName ? ` at ${storeName}` : ""}`;
  const message = `${text} ${url}`;

  const handleClick = async (e) => {
    stop(e);
    if (canPhoneShare()) {
      try {
        await navigator.share({ title, text, url });
      } catch {
        // They closed the sheet: nothing to do
      }
      return;
    }
    setCopied(false);
    setOpen((o) => !o);
  };

  const copy = async (e) => {
    stop(e);
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setOpen(false), 900);
    } else {
      showToast({ tone: "error", message: "Couldn't copy the link" });
    }
  };

  const options = [
    { label: "Text", icon: LuMessageCircle, href: `sms:?&body=${encodeURIComponent(message)}` },
    { label: "WhatsApp", icon: FaWhatsapp, href: `https://wa.me/?text=${encodeURIComponent(message)}` },
    {
      label: "X",
      icon: FaXTwitter,
      href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
    },
    {
      label: "Email",
      icon: LuMail,
      href: `mailto:?subject=${encodeURIComponent(item.product_name)}&body=${encodeURIComponent(message)}`,
    },
  ];

  const row = variant === "row";
  const label = `Share ${item.product_name}`;

  return (
    <div ref={wrap} className={`relative ${row ? "inline-flex" : "w-full"}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={handleClick}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Share"
        className={
          row
            ? `tap-target inline-flex size-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-text/5 hover:text-text ${className}`
            : `flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium transition-colors hover:border-text/40 ${className}`
        }
      >
        <LuShare2 size={16} aria-hidden="true" />
        {!row && "Share"}
      </button>
      {open && (
        <div
          role="menu"
          className={`pop-menu absolute z-30 mt-1 w-48 rounded-xl border border-border bg-card p-1 shadow-lg ${
            row ? "bottom-full right-0 mb-1 origin-bottom-right" : "left-0 top-full origin-top-left"
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={copy}
            className="flex w-full items-center gap-2.5 rounded-[calc(1.4rem-0.25rem)] px-3 py-2 text-left text-sm hover:bg-text/5"
          >
            <SwapIcon on={copied} onIcon={<LuCheck size={16} className="text-green-600" />} offIcon={<LuLink size={16} />} />
            {copied ? "Link copied" : "Copy link"}
          </button>
          {options.map(({ label: name, icon: Icon, href }) => (
            <a
              key={name}
              role="menuitem"
              href={href}
              target={href.startsWith("http") ? "_blank" : undefined}
              rel="noopener noreferrer nofollow"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-[calc(1.4rem-0.25rem)] px-3 py-2 text-sm hover:bg-text/5"
            >
              <Icon size={16} aria-hidden="true" />
              {name}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

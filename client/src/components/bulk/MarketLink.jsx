import { LuExternalLink } from "react-icons/lu";

// Bulk offers: the post's SKU and what the shoe goes for on StockX (its
// lowest ask in the post's size), linking to the shoe's StockX page.
// Clicks stay on the link (cards open a pop-out when tapped).
const money = (n) => `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function MarketLink({ post, className = "" }) {
  if (!post.style_code && !post.stockx_url) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted ${className}`}>
      {post.style_code && <span>SKU {post.style_code}</span>}
      {post.stockx_url && (
        <a
          href={post.stockx_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 font-medium text-text underline decoration-border underline-offset-2 hover:decoration-text"
        >
          {post.market_price != null ? `StockX: ${money(post.market_price)}${post.size ? ` in size ${post.size}` : ""}` : "See it on StockX"}
          <LuExternalLink size={11} aria-hidden="true" />
        </a>
      )}
    </p>
  );
}

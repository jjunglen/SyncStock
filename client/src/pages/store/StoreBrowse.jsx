import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LuChevronDown, LuBellRing } from "react-icons/lu";
import SearchSuggest from "../../components/store/SearchSuggest.jsx";
import StoreHeader from "../../components/store/StoreHeader.jsx";
import StoreFooter from "../../components/store/StoreFooter.jsx";
import { getStoreCategories, categoryPath } from "../../lib/storeLinks.js";
import { searchAlertPath, canAlertSearch } from "../../lib/searchAlert.js";
import { cardFilterOptions } from "../../lib/cardFilter.js";
import ProductTile from "../../components/store/ProductTile.jsx";
import { ProductSkeletonGrid } from "../../components/store/ProductSkeleton.jsx";
import SizeFilter from "../../components/dashboard/SizeFilter.jsx";
import BetaBadge from "../../components/ui/BetaBadge.jsx";
import Button from "../../components/ui/Button.jsx";
import api from "../../lib/api.js";
import { useStoreInfo } from "../../lib/storeInfo.js";
import { useSignedIn } from "../../lib/useSignedIn.js";
import { SIZES_BY_CATEGORY, BETA_CATEGORIES, categoryLabel } from "../../lib/categories.js";
import LoadMore from "../../components/ui/LoadMore.jsx";
import useInfiniteList from "../../lib/useInfiniteList.js";
import BackToTop from "../../components/ui/BackToTop.jsx";
import NumberFlow from "@number-flow/react";
import { ContainerToggle } from "../../components/ui/AnimatedToggleLayout.jsx";

// The store's public catalog (/browse): everything in stock, no account
// needed. Every filter lives in the address (?category=&q=&size=), so
// searches can be shared. Products load a batch at a time as the shopper
// scrolls; "Load more" is also a real ?page= link, so search engines can
// still reach every product.
// Only the plain /browse is indexed (components/Seo.jsx).

const PAGE_SIZE = 24;

const PRICE_RANGES = [
  { key: "", label: "Any price" },
  { key: "0-100", label: "Under $100", max: 100 },
  { key: "100-200", label: "$100 – $200", min: 100, max: 200 },
  { key: "200-300", label: "$200 – $300", min: 200, max: 300 },
  { key: "300-500", label: "$300 – $500", min: 300, max: 500 },
  { key: "500-", label: "$500+", min: 500 },
];

const PRICE_SORTS = [
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];
// With a search, the default is best match first (the server's order),
// and Newest is a choice; without one, the default is newest
const sortOptions = (searching) =>
  searching
    ? [{ value: "", label: "Sort: Best match" }, { value: "newest", label: "Newest" }, ...PRICE_SORTS]
    : [{ value: "", label: "Sort: Newest" }, ...PRICE_SORTS];

const selectClass =
  "w-full appearance-none text-sm border border-border bg-surface text-text-muted pl-4 pr-9 py-2.5 rounded-xl focus:outline-none cursor-pointer";

function FilterSelect({ label, value, onChange, options }) {
  return (
    <div className="relative flex-1 min-w-[8.5rem] sm:flex-none sm:min-w-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={`${selectClass} ${value ? "text-text border-text/30" : ""}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <LuChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={14} />
    </div>
  );
}

export default function StoreBrowse() {
  const [params, setParams] = useSearchParams();
  const store = useStoreInfo();
  const signedIn = useSignedIn();

  const [categories, setCategories] = useState(null);
  const [brands, setBrands] = useState([]);

  const q = params.get("q") || "";
  const sizeKey = params.get("size") || "";
  const brand = params.get("brand") || "";
  const price = params.get("price") || "";
  const condition = params.get("condition") || "";
  const sort = params.get("sort") || "";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);
  const asked = params.get("category");
  const category =
    categories && (categories.some((c) => c.key === asked) ? asked : categories[0]?.key || null);

  const [query, setQuery] = useState(q);
  // Back/forward: the box follows the address
  const [shownQ, setShownQ] = useState(q);
  if (q !== shownQ) {
    setShownQ(q);
    setQuery(q);
  }

  // Changes one or more filters; any filter change goes back to page 1
  const update = (changes, { replace = false } = {}) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace });
  };

  useEffect(() => {
    getStoreCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  // Typing updates the address after a short pause
  useEffect(() => {
    if (query === q) return;
    const timeout = setTimeout(() => update({ q: query.trim() }, { replace: true }), 350);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    if (!category) return;
    api
      .get(`/inventory/brands?category=${encodeURIComponent(category)}`)
      .then((res) => setBrands(res.data.data || []))
      .catch(() => setBrands([]));
  }, [category]);

  const list = useInfiniteList(
    (n) => {
      const search = new URLSearchParams({ category: category || "", page: String(n), limit: String(PAGE_SIZE) });
      if (q) search.set("q", q);
      if (sizeKey) search.set("size", sizeKey);
      if (brand) search.set("brand", brand);
      // Trading cards have their own kinds (sealed, raw, graded): ?card=
      // ("other" has no Condition filter: an old ?condition= is ignored)
      if (condition && category !== "other") search.set(category === "trading_cards" ? "card" : "condition", condition);
      if (sort) search.set("sort", sort);
      const range = PRICE_RANGES.find((r) => r.key === price);
      if (range?.min != null) search.set("min_price", String(range.min));
      if (range?.max != null) search.set("max_price", String(range.max));
        return `/inventory/search?${search.toString()}`;
    },
    { enabled: !!category, startPage: page },
  );

  // Still loading: categories, or the first batch for this search
  const loading = categories === null || list.loading;
  const items = list.items;
  const meta = list.meta;
  // The total for this category, kept while a new filter loads (the list
  // clears its answer meanwhile), so the numbers roll straight from old to
  // new (NumberFlow) instead of blanking or jumping
  const [lastTotal, setLastTotal] = useState({ category: null, total: null });
  if (meta && category && (lastTotal.category !== category || lastTotal.total !== meta.total)) {
    setLastTotal({ category, total: meta.total });
  }
  const total = lastTotal.category === category ? lastTotal.total : null;

  const storeName = store?.name || "this store";
  const sizes = SIZES_BY_CATEGORY[category] || [];
  const selectedSizes = sizeKey ? sizeKey.split(",") : [];
  const filtersActive = !!(q || sizeKey || brand || condition || price);
  // Condition: only where the category has both brand new and pre-owned,
  // never for "other" (its items are mostly "either", which counts as both:
  // the filter showed the same list); trading cards choose between the
  // kinds the store has (lib/cardFilter.js)
  const categoryInfo = categories?.find((c) => c.key === category);
  const conditions = categoryInfo?.conditions;
  const conditionChoices = category === "trading_cards"
    ? cardFilterOptions(categoryInfo?.card_kinds)
    : category !== "other" && conditions?.brand_new > 0 && conditions.pre_owned > 0
      ? [
          { value: "", label: "Any condition" },
          { value: "brand_new", label: "Brand new" },
          { value: "pre_owned", label: "Pre-owned" },
        ]
      : null;

  const brandChoices =
    brand && !brands.some((b) => b.brand === brand) ? [{ brand, count: 0 }, ...brands] : brands;

  const pageLink = (n) => {
    const next = new URLSearchParams(params);
    if (n > 1) next.set("page", String(n));
    else next.delete("page");
    const s = next.toString();
    return `/browse${s ? `?${s}` : ""}`;
  };
  const categoryLink = (key) => categoryPath(key, categories);

  return (
    <div className="min-h-screen bg-bg text-text">
      <StoreHeader storeName={store?.name} />
      <BackToTop />

      <main className="pt-24 px-4 md:px-10 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold">
              {/* A category's own page names it (matches its search title) */}
              {category && categories?.length > 1 && category !== categories[0].key
                ? `${categoryLabel(category, categories.find((c) => c.key === category)?.name)} at ${storeName}`
                : `Shop ${storeName}`}
            </h1>
            <p className="mt-2 text-sm text-text-muted">
              {total != null ? (
                <>
                  <NumberFlow value={total} /> in stock right now
                </>
              ) : (
                "Everything in stock right now"
              )}
            </p>
          </div>
          {signedIn === false && (
            <Button to="/store/signup" variant="secondary" size="sm">
                <span className="flex items-center justify-center gap-2"><LuBellRing size={14} /> Get alerts in your size</span>
              </Button>
          )}
        </div>

        {/* Categories: real links, so each one can be shared and crawled.
            6px around and between the tabs; a tab's corner is the bar's
            (1.4rem) minus its 1px border and that 6px, so the curves match */}
        {categories?.length > 1 && (
          <nav aria-label="Categories" data-scroll-fade className="flex gap-1.5 p-1.5 mb-5 border border-text/15 rounded-xl bg-surface-muted w-fit max-w-full overflow-x-auto">
            {categories.map((c) => (
              <Link
                key={c.key}
                to={categoryLink(c.key)}
                aria-current={category === c.key ? "page" : undefined}
                className={`flex items-center gap-1.5 whitespace-nowrap text-sm px-3.5 py-2 rounded-[0.9625rem] transition-colors ${
                  category === c.key ? "bg-primary text-primary-text font-semibold shadow-sm" : "text-text hover:bg-text/10"
                }`}
              >
                {categoryLabel(c.key, c.name)}
                {BETA_CATEGORIES.includes(c.key) && <BetaBadge size="xs" />}
                {/* The category on screen follows the filters; the others show
                    all they hold (a category link starts without filters) */}
                <span className={`text-xs tabular-nums ${category === c.key ? "text-primary-text/70" : "text-text-muted"}`}>
                  <NumberFlow value={category === c.key && total != null ? total : c.count} />
                </span>
              </Link>
            ))}
            {store?.coming_soon && (
              <Link to="/coming-soon" className="whitespace-nowrap text-sm px-3.5 py-2 rounded-[0.9625rem] text-text hover:bg-text/10 transition-colors">
                Coming soon
              </Link>
            )}
          </nav>
        )}
        {categories?.length === 1 && store?.coming_soon && (
          <p className="mb-5 text-sm">
            <Link to="/coming-soon" className="text-text underline">See what&apos;s coming soon</Link>
          </p>
        )}

        <div className="flex items-center gap-3 mb-6 flex-wrap">
          <SearchSuggest
            value={query}
            onChange={setQuery}
            category={category}
            placeholder={`Search ${storeName}`}
            // The box empties from the address (like Back), so its delayed
            // update can't land afterwards and drop the brand
            onPickBrand={(picked) => update({ q: "", brand: picked })}
          />
          {sizes.length > 0 && (
            <div className="flex-1 min-w-[8.5rem] sm:flex-none sm:min-w-0">
              <SizeFilter value={selectedSizes} onChange={(list) => update({ size: list.join(",") })} sizes={sizes} />
            </div>
          )}
          <FilterSelect
            label="Brand"
            value={brand}
            onChange={(v) => update({ brand: v })}
            options={[
              { value: "", label: "All brands" },
              ...brandChoices.map((b) => ({ value: b.brand, label: b.count ? `${b.brand} (${b.count})` : b.brand })),
            ]}
          />
          {conditionChoices && (
            <FilterSelect
              label="Condition"
              value={condition}
              onChange={(v) => update({ condition: v })}
              options={conditionChoices}
            />
          )}
          <FilterSelect
            label="Price"
            value={price}
            onChange={(v) => update({ price: v })}
            options={PRICE_RANGES.map((r) => ({ value: r.key, label: r.label }))}
          />
          <FilterSelect
            label="Sort"
            value={!q && sort === "newest" ? "" : sort}
            onChange={(v) => update({ sort: v })}
            options={sortOptions(!!q)}
          />
          {filtersActive && (
            <button
              onClick={() => {
                setQuery("");
                update({ q: "", size: "", brand: "", condition: "", price: "" });
              }}
              className="text-sm text-text-muted hover:text-text underline whitespace-nowrap"
            >
              Clear filters
            </button>
          )}
        </div>

        {!loading && meta?.match === "close" && q && (
          <p className="text-sm text-text-muted mb-4">
            No exact matches for <span className="text-text">“{q}”</span>. Showing close matches.
            {canAlertSearch(q, category) && signedIn !== null && (
              <>
                {" "}
                <Link to={searchAlertPath(q, category, signedIn)} rel="nofollow" className="text-text underline">
                  Get an alert when “{q}” is in
                </Link>
              </>
            )}
          </p>
        )}

        {loading ? (
          <ProductSkeletonGrid count={8} />
        ) : items.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-sm text-text-muted mb-4">
              {q ? (
                <>
                  Nothing in stock matches <span className="text-text">“{q}”</span> right now.
                </>
              ) : filtersActive ? (
                "Nothing in stock matches that right now."
              ) : (
                "Nothing in stock right now."
              )}
            </p>
            {/* A search that found nothing becomes an alert for it */}
            {canAlertSearch(q, category) ? (
              <Button to={searchAlertPath(q, category, signedIn)} rel="nofollow" variant="primary">
                <span className="flex items-center justify-center gap-2">
                  <LuBellRing size={16} /> Alert me when “{q}” is in
                </span>
              </Button>
            ) : (
              <Button to="/store/signup" variant="primary">Get an alert when it lands</Button>
            )}
            {filtersActive && (
              <p className="mt-4 text-sm">
                <button
                  onClick={() => {
                    setQuery("");
                    update({ q: "", size: "", brand: "", condition: "", price: "" });
                  }}
                  className="text-text-muted hover:text-text underline"
                >
                  Clear search and filters
                </button>
              </p>
            )}
          </div>
        ) : (
          <>
            {page > 1 && (
              <p className="mb-4 text-sm">
                <Link to={pageLink(1)} rel="prev" className="text-text-muted hover:text-text underline">
                  Back to the newest
                </Link>
              </p>
            )}
            {/* List view / 2 column / 4 column (computers), the same toggle
                and the same remembered pick as the shopper dashboard */}
            <ContainerToggle>
              {items.map((item) => (
                <ProductTile key={item.id} item={item} signedIn={signedIn} />
              ))}
            </ContainerToggle>

            {list.hasMore && <LoadMore onMore={list.loadMore} loading={list.loadingMore} to={pageLink(list.page + 1)} />}
          </>
        )}

        {signedIn === false && (
          <div className="mt-14 rounded-2xl border border-border bg-surface p-6 sm:p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">Not in your size?</h2>
            <p className="mt-2 text-sm text-text-muted max-w-md mx-auto">
              Save your sizes and we'll tell you the moment something you want is back at {storeName}. Free, and takes 30 seconds.
            </p>
            <Button to="/store/signup" variant="primary" className="mt-5">Get restock alerts</Button>
          </div>
        )}
      </main>
      <div className="mt-20">
        <StoreFooter storeName={store?.name} />
      </div>
    </div>
  );
}

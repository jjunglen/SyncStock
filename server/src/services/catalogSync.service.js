const { Op } = require("sequelize");
const { Inventory } = require("../models/index.js");
const { categorizeProduct, normalizeSize } = require("../utils/categorize.js");
const { departmentFields, withSaved } = require("../utils/departments.js");
const { detectBrand } = require("../utils/brand.js");
const { readVariant } = require("../utils/variantDetails.js");
const { otherSizeSettings } = require("../utils/otherSizes.js");
const { shopifyGraphql } = require("../utils/shopifyGraphql.js");
const { descriptionFromHtml } = require("../utils/productDescription.js");
const { isChannelStore, publishedProductIds } = require("./channel.service.js");

// Loads a store's whole Shopify catalog into SyncStock's inventory.
// Used when a store connects, and nightly as a safety net for product
// webhooks Shopify failed to deliver (it stops retrying after 48 hours).
//
// removeMissing: pairs in SyncStock but no longer in Shopify (sold and
// deleted, e.g. by Copyt, while a delete webhook was missed) are taken
// off sale. Only done after reading EVERY page successfully — a partial
// read must never mark the rest of the catalog as gone.
// It doesn't send restock alerts for anything it finds; those come from
// the webhooks as things happen.
// Products per page, kept small so each query stays under Shopify's
// per-query cost limit (each product brings up to 50 variants)
const PAGE_SIZE = 15;
const MAX_PAGES = 1000;

const VARIANT_FIELDS = "legacyResourceId title sku price inventoryQuantity selectedOptions { name value }";

const PRODUCTS_QUERY = `
  query ($cursor: String) {
    products(first: ${PAGE_SIZE}, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id legacyResourceId title handle vendor productType tags isGiftCard descriptionHtml publishedAt
        media(first: 10) { nodes { ... on MediaImage { image { url } } } }
        variants(first: 50) {
          pageInfo { hasNextPage endCursor }
          nodes { ${VARIANT_FIELDS} }
        }
      }
    }
  }
`;

// The rest of a product's variants, for products with more than 50
const MORE_VARIANTS_QUERY = `
  query ($id: ID!, $cursor: String) {
    product(id: $id) {
      variants(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { ${VARIANT_FIELDS} }
      }
    }
  }
`;

// Each product's category in Shopify's standard list, and the collections
// it's in, read on their own so the big query above stays under its cost
// limit. If Shopify refuses, the categories saved before are used.
const CATEGORIES_QUERY = `
  query ($cursor: String) {
    products(first: 50, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { legacyResourceId category { fullName } collections(first: 5) { nodes { title } } }
    }
  }
`;
const shopifyCategories = async (store) => {
  const found = new Map(); // product id → { category, collection_titles }
  try {
    let cursor = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { products } = await shopifyGraphql(store, CATEGORIES_QUERY, { cursor });
      for (const p of products.nodes) {
        found.set(String(p.legacyResourceId), {
          category: p.category ? { full_name: p.category.fullName } : null,
          collection_titles: (p.collections?.nodes || []).map((c) => c.title),
        });
      }
      if (!products.pageInfo.hasNextPage) break;
      cursor = products.pageInfo.endCursor;
    }
  } catch (error) {
    console.error(`Catalog sync for ${store.shopify_domain}: couldn't read Shopify's categories, using the saved ones:`, error.message);
    const rows = await Inventory.findAll({
      where: { store_id: store.id, attributes: { [Op.ne]: null } },
      attributes: ["shopify_product_id", "attributes"],
      raw: true,
    });
    for (const r of rows) {
      if (!found.has(r.shopify_product_id)) found.set(r.shopify_product_id, withSaved({}, r.attributes));
    }
  }
  return found;
};

const allVariants = async (store, product) => {
  const variants = [...product.variants.nodes];
  let pageInfo = product.variants.pageInfo;
  while (pageInfo.hasNextPage) {
    const data = await shopifyGraphql(store, MORE_VARIANTS_QUERY, { id: product.id, cursor: pageInfo.endCursor });
    const page = data.product?.variants;
    if (!page) break;
    variants.push(...page.nodes);
    pageInfo = page.pageInfo;
  }
  return variants;
};

// GraphQL product → the same shape Shopify's product webhooks send, which
// the rest of SyncStock (categorize, parseVariantTitle) works with
const toProductPayload = (product, variants) => {
  const images = product.media.nodes.map((m) => m.image?.url).filter(Boolean);
  return {
    id: product.legacyResourceId,
    title: product.title,
    handle: product.handle,
    vendor: product.vendor,
    product_type: product.productType,
    tags: product.tags,
    gift_card: product.isGiftCard,
    body_html: product.descriptionHtml,
    published_at: product.publishedAt,
    images: images.map((src) => ({ src })),
    variants: variants.map((v) => ({
      id: v.legacyResourceId,
      title: v.title,
      sku: v.sku,
      price: v.price,
      inventory_quantity: v.inventoryQuantity,
      option_values: v.selectedOptions || [],
    })),
  };
};

// The currency the store's prices are in (it can change until the store's
// first sale). If Shopify doesn't say, the one saved before stays.
const refreshCurrency = async (store) => {
  try {
    const currency = (await shopifyGraphql(store, `{ shop { currencyCode } }`)).shop?.currencyCode;
    if (currency && currency !== store.currency) await store.update({ currency });
  } catch (error) {
    console.error(`Catalog sync for ${store.shopify_domain}: couldn't read the store's currency:`, error.message);
  }
};

const syncCatalog = async (store, { removeMissing = false } = {}) => {
  const shop = store.shopify_domain;
  await refreshCurrency(store);
  const seen = new Set();
  let cursor = null;
  let hasNextPage = true;
  let products = 0;
  let pages = 0;
  let complete = true;

  // Sales-channel stores (public app): "published" means published to
  // SyncStock, read from Shopify up front. If that can't be read (e.g. the
  // channel permission isn't approved yet), published flags are left as
  // they are rather than guessed.
  let channelPublished = null;
  if (isChannelStore(store)) {
    try {
      channelPublished = await publishedProductIds(store);
    } catch (error) {
      console.error(`Catalog sync for ${shop}: couldn't read what's published to SyncStock — published flags unchanged:`, error.message);
    }
  }
  const publishedFields = (product) =>
    !isChannelStore(store)
      ? { published: !!product.published_at }
      : channelPublished
        ? { published: channelPublished.has(String(product.id)) }
        : {};

  const categories = await shopifyCategories(store);

  while (hasNextPage) {
    if (pages >= MAX_PAGES) {
      complete = false;
      console.warn(`Catalog sync hit the ${MAX_PAGES}-page cap for ${shop} — may be incomplete`);
      break;
    }
    let page;
    try {
      page = (await shopifyGraphql(store, PRODUCTS_QUERY, { cursor })).products;
    } catch (error) {
      complete = false;
      console.error(`Catalog sync for ${shop} stopped: ${error.message}`);
      break;
    }

    const pageProducts = [];
    for (const node of page.nodes) {
      pageProducts.push(toProductPayload(node, await allVariants(store, node)));
    }

    for (const product of pageProducts) {
      Object.assign(product, categories.get(String(product.id)));
      const category = categorizeProduct(product);
      if (!category) continue; // gift cards aren't listed
      const attributes = departmentFields(product, category);
      for (const variant of product.variants || []) {
        const { size, condition, boxCondition, card } = readVariant(product, variant, category, otherSizeSettings(store).option_names);
        seen.add(String(variant.id));
        await Inventory.upsert({
          store_id: store.id,
          shopify_product_id: String(product.id),
          shopify_variant_id: String(variant.id),
          category,
          product_name: product.title,
          brand: detectBrand(product.title, product.vendor, store.name),
          sku: variant.sku || null,
          size: normalizeSize(size, category),
          condition,
          box_status: boxCondition,
          attributes,
          ...card,
          price: parseFloat(variant.price) || null,
          available: variant.inventory_quantity || 0,
          shopify_url: `${store.storefront_url}/products/${product.handle}`,
          image_url: product.images?.[0]?.src || null,
          image_urls: (product.images || []).map((img) => img.src),
          ...publishedFields(product),
          online_store: !!product.published_at,
          description: descriptionFromHtml(product.body_html),
          last_synced_at: new Date(),
        });
      }
    }

    products += pageProducts.length;
    pages++;
    hasNextPage = page.pageInfo.hasNextPage;
    cursor = page.pageInfo.endCursor;
  }

  let removed = 0;
  if (removeMissing && complete && seen.size > 0) {
    [removed] = await Inventory.update(
      { available: 0, last_synced_at: new Date() },
      {
        where: {
          store_id: store.id,
          available: { [Op.gt]: 0 },
          shopify_variant_id: { [Op.notIn]: [...seen] },
        },
      },
    );
  }

  return { products, variants: seen.size, removed, complete };
};

// Nightly (server.js): every live store, one at a time
const syncAllCatalogs = async (stores) => {
  for (const store of stores) {
    try {
      const result = await syncCatalog(store, { removeMissing: true });
      console.log(
        `Nightly catalog sync ${store.subdomain}: ${result.products} products, ${result.variants} variants, ` +
          `${result.removed} taken off sale${result.complete ? "" : " (incomplete — nothing removed)"}`,
      );
      // Automatic publishing (sales-channel stores that turned it on):
      // catches anything a webhook missed
      if (isChannelStore(store)) {
        const fixed = await require("./autoPublish.service.js").reconcileStore(store);
        if (fixed.published || fixed.unpublished) {
          console.log(`Auto-publish ${store.subdomain} (${fixed.mode}): ${fixed.published} published, ${fixed.unpublished} unpublished`);
        }
      }
    } catch (error) {
      console.error(`Nightly catalog sync failed for ${store.subdomain}:`, error.message);
    }
  }
};

module.exports = { syncCatalog, syncAllCatalogs };

const { categorizeProduct, normalizeSize } = require("./categorize.js");
const { departmentFields } = require("./departments.js");
const { detectBrand } = require("./brand.js");
const { descriptionFromHtml } = require("./productDescription.js");
const { otherSizeSettings } = require("./otherSizes.js");
const { readVariant } = require("./variantDetails.js");

// A Shopify product (in the shape its webhooks send) → what SyncStock saves
// for it, one inventory row per size: [{ variant, row }]. Null for gift
// cards, which aren't listed. The new-product and update webhooks
// (webhook.controller.js) and the catalog sync (catalogSync.service.js) all
// save products through here, so a new column is added in one place.
//
// Each of them adds what it alone knows: `available`, `published`,
// `online_store`, and an update's `compare_at_price`.
const productRows = (store, product) => {
  const category = categorizeProduct(product);
  if (!category) return null;
  const attributes = departmentFields(product, category);
  const optionNames = otherSizeSettings(store).option_names;

  return (product.variants || []).map((variant) => {
    const { size, condition, boxCondition, card } = readVariant(product, variant, category, optionNames);
    return {
      variant,
      row: {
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
        shopify_url: `${store.storefront_url}/products/${product.handle}`,
        image_url: product.images?.[0]?.src || null,
        image_urls: (product.images || []).map((img) => img.src),
        description: descriptionFromHtml(product.body_html),
        last_synced_at: new Date(),
      },
    };
  });
};

module.exports = { productRows };

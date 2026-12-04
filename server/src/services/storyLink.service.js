const crypto = require("crypto");
const { StoryLink } = require("../models/index.js");

// Short links for Instagram stories: api.syncstock.io/s/Ab3dE9 (about 30
// characters, well inside Instagram's link sticker), one per product per
// store, so a product keeps its link across stories. The tap is handled
// by controllers/storyLink.controller.js.

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/l/I
const CODE_LENGTH = 6;

const newCode = () => {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
};

const shortUrl = (code) => `${String(process.env.BACKEND_URL || "").replace(/\/$/, "")}/s/${code}`;

// The story link for a product (made the first time). Falls back to the
// product's own page if it can't be made, so a story never lacks a link.
//   item: { product_id, name, url }
const storyLinkFor = async (store, item) => {
  if (!item?.product_id || !item.url || !process.env.BACKEND_URL) return item?.url || null;
  try {
    const existing = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
    if (existing) {
      // The product's page moved (handle changed): follow it
      if (existing.url !== item.url) await existing.update({ url: item.url });
      return shortUrl(existing.code);
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const link = await StoryLink.create({
          code: newCode(),
          store_id: store.id,
          shopify_product_id: String(item.product_id),
          product_name: item.name || null,
          url: item.url,
        });
        return shortUrl(link.code);
      } catch (error) {
        if (error.name !== "SequelizeUniqueConstraintError") throw error;
        // Made at the same moment by another request: use that one
        const made = await StoryLink.findOne({ where: { store_id: store.id, shopify_product_id: String(item.product_id) } });
        if (made) return shortUrl(made.code);
        // Otherwise the code was taken: try another
      }
    }
  } catch (error) {
    console.error("Story link error:", error.message);
  }
  return item.url;
};

// The same for a list of story items, each with its url swapped
const withStoryLinks = async (store, items) => {
  const out = [];
  for (const item of items) out.push({ ...item, url: await storyLinkFor(store, item) });
  return out;
};

module.exports = { storyLinkFor, withStoryLinks };

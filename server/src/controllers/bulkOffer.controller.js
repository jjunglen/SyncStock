const crypto = require("crypto");
const { Op } = require("sequelize");
const { sequelize, BulkListing, BulkPhoto, BulkOffer, User, Account } = require("../models/index.js");
const photos = require("../services/sellPhotos.service.js");
const emails = require("../services/bulkEmails.service.js");
const { refreshMarket, refreshStale, stockxUrl } = require("../services/bulkMarket.service.js");

// Bulk offers (only stores with bulk_offers_enabled: the Laboratory). The
// store posts a pair by hand (a title and two photos); its invited bulk
// buyers (users.bulk_buyer) send blind offers. No closing time: a post
// stays open until the store accepts one offer or removes it.
//
// What a buyer sees: open posts with their own offer, and posts where
// their offer was accepted (with the amount). Never anyone else's offer,
// and never a post that went to someone else or was removed.
// Anyone else (not a bulk buyer) gets "not found", as if it didn't exist.

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const isId = (id) => /^[0-9a-f-]{36}$/i.test(String(id || ""));
const MAX_TITLE = 200;
const MAX_AMOUNT = 1000000;
const CONDITIONS = ["new", "used"];
const BOXES = ["original", "damaged", "none"];
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const photoList = (listing) =>
  [...(listing.photos || [])]
    .sort((a, b) => a.slot - b.slot)
    .map((p) => ({ id: p.id, slot: p.slot, url: `/bulk/photos/${p.id}` }));

// Deletes a listing's photo files and rows (some slots, or all)
const deletePhotos = async (listing, slots) => {
  const rows = (listing.photos || []).filter((p) => !slots || slots.includes(p.slot));
  if (!rows.length) return;
  await photos.remove(rows.map((p) => p.storage_path));
  await BulkPhoto.destroy({ where: { id: rows.map((p) => p.id) } });
};

// ---------------------------------------------------------------------
// Buyer side: the store from the site's subdomain + a signed-in shopper

// The shopper's membership, if they're one of this store's bulk buyers
const buyerAt = async (req) => {
  if (!req.store?.bulk_offers_enabled) return null;
  const membership = await User.findOne({ where: { account_id: req.account.id, store_id: req.store.id } });
  return membership?.bulk_buyer ? membership : null;
};

const notFound = (res) => fail(res, 404, "Not found");

// GET /api/bulk/me — whether to show the Offers tab
const me = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: { bulk_buyer: !!(await buyerAt(req)) } });
  } catch (error) {
    console.error("Bulk me error:", error.message);
    return res.status(200).json({ success: true, data: { bulk_buyer: false } });
  }
};

// The pair's details, the same for the store and its buyers: size,
// condition, box, its SKU and what it goes for on StockX (with a link)
const details = (listing) => ({
  size: listing.size,
  condition: listing.condition,
  box: listing.box,
  style_code: listing.style_code,
  stockx_product_id: listing.stockx_product_id,
  stockx_url_key: listing.stockx_url_key,
  stockx_url: stockxUrl(listing.stockx_url_key),
  market_price: listing.market_price != null ? Number(listing.market_price) : null,
  market_checked_at: listing.market_checked_at,
});

// Buyers only see posts with every detail filled in (older posts can be
// missing the size or the StockX match until the store adds them)
const complete = (listing) => !!(listing.size && listing.stockx_product_id);

const forBuyer = (listing, offer) => ({
  id: listing.id,
  title: listing.title,
  ...details(listing),
  photos: photoList(listing),
  posted_at: listing.posted_at,
  // open | won
  status: listing.status === "sold" ? "won" : "open",
  my_offer: offer ? Number(offer.amount) : null,
  my_offer_at: offer ? offer.updated_at : null,
  sold_at: listing.status === "sold" ? listing.sold_at : null,
});

// GET /api/bulk/listings — open posts (with the buyer's own offer) and the
// posts they won
const listForBuyer = async (req, res) => {
  try {
    const buyer = await buyerAt(req);
    if (!buyer) return notFound(res);
    const [open, mine] = await Promise.all([
      // Posts missing their size or StockX match wait until the store
      // fills them in
      BulkListing.findAll({
        where: {
          store_id: req.store.id,
          status: "open",
          size: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] },
          stockx_product_id: { [Op.ne]: null },
        },
        include: [{ model: BulkPhoto, as: "photos" }],
        order: [["posted_at", "DESC"]],
        limit: 200,
      }),
      BulkOffer.findAll({ where: { store_id: req.store.id, user_id: buyer.id } }),
    ]);
    const offerFor = new Map(mine.map((o) => [o.listing_id, o]));
    const wonIds = mine.filter((o) => o.status === "accepted").map((o) => o.listing_id);
    const won = wonIds.length
      ? await BulkListing.findAll({
          where: { id: wonIds, store_id: req.store.id, status: "sold" },
          include: [{ model: BulkPhoto, as: "photos" }],
          order: [["sold_at", "DESC"]],
        })
      : [];
    // Old StockX prices update in the background
    refreshStale(open);
    return res.status(200).json({
      success: true,
      data: {
        open: open.map((l) => forBuyer(l, offerFor.get(l.id))),
        won: won.map((l) => forBuyer(l, offerFor.get(l.id))),
      },
    });
  } catch (error) {
    console.error("Bulk list error:", error.message);
    return fail(res, 500, "Couldn't load offers");
  }
};

// Numbers only: digits, optionally a decimal point and up to 2 cents
const AMOUNT = /^\d+(\.\d{1,2})?$/;
const cleanAmount = (raw) => {
  const text = String(raw ?? "").trim();
  if (!AMOUNT.test(text)) return { error: "Enter your bid in numbers only" };
  const n = Number(text);
  if (!(n > 0)) return { error: "Enter a bid above $0" };
  if (n > MAX_AMOUNT) return { error: "That offer is too large" };
  return { amount: Math.round(n * 100) / 100 };
};

// Offers need a real login, never one from an alert-email link
const fullLogin = (req, res) => {
  if (req.sessionVia !== "email-link") return true;
  fail(res, 403, "Log in with your password or Google to send offers.", { code: "FULL_LOGIN_REQUIRED" });
  return false;
};

// PUT /api/bulk/listings/:id/offer { amount } — send or change an offer
const placeOffer = async (req, res) => {
  try {
    if (!fullLogin(req, res)) return;
    const buyer = await buyerAt(req);
    if (!buyer || !isId(req.params.id)) return notFound(res);
    const { amount, error } = cleanAmount(req.body?.amount);
    if (error) return fail(res, 400, error);
    const offer = await sequelize.transaction(async (transaction) => {
      // Locked so an offer can't slip in while the store accepts another
      const listing = await BulkListing.findOne({
        where: { id: req.params.id, store_id: req.store.id },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!listing || listing.status !== "open" || !complete(listing)) return null;
      const existing = await BulkOffer.findOne({ where: { listing_id: listing.id, user_id: buyer.id }, transaction });
      if (existing) return existing.update({ amount }, { transaction });
      return BulkOffer.create({ listing_id: listing.id, store_id: req.store.id, user_id: buyer.id, amount }, { transaction });
    });
    if (!offer) return fail(res, 404, "This post is no longer taking offers");
    return res.status(200).json({ success: true, data: { my_offer: Number(offer.amount), my_offer_at: offer.updated_at } });
  } catch (error) {
    console.error("Bulk offer error:", error.message);
    return fail(res, 500, "Couldn't send your offer. Try again.");
  }
};

// DELETE /api/bulk/listings/:id/offer — take an offer back (open posts only)
const withdrawOffer = async (req, res) => {
  try {
    if (!fullLogin(req, res)) return;
    const buyer = await buyerAt(req);
    if (!buyer || !isId(req.params.id)) return notFound(res);
    const removed = await sequelize.transaction(async (transaction) => {
      const listing = await BulkListing.findOne({
        where: { id: req.params.id, store_id: req.store.id },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!listing || listing.status !== "open") return false;
      await BulkOffer.destroy({ where: { listing_id: listing.id, user_id: buyer.id }, transaction });
      return true;
    });
    if (!removed) return fail(res, 404, "This post is no longer taking offers");
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Bulk withdraw error:", error.message);
    return fail(res, 500, "Couldn't take back your offer");
  }
};

// GET /api/bulk/photos/:id — the store's admins always; a bulk buyer while
// the post is open, or after it was sold to them
const viewPhoto = async (req, res) => {
  try {
    if (!isId(req.params.id)) return notFound(res);
    const photo = await BulkPhoto.findByPk(req.params.id, { include: [{ model: BulkListing }] });
    const listing = photo?.BulkListing;
    if (!listing) return notFound(res);
    const viewer = await User.findOne({ where: { account_id: req.account.id, store_id: photo.store_id } });
    let allowed = viewer?.role === "admin";
    if (!allowed && viewer?.bulk_buyer) {
      if (listing.status === "open") allowed = true;
      else if (listing.status === "sold" && listing.accepted_offer_id) {
        const won = await BulkOffer.findOne({ where: { id: listing.accepted_offer_id, user_id: viewer.id } });
        allowed = !!won;
      }
    }
    if (!allowed) return notFound(res);
    const data = await photos.download(photo.storage_path);
    res.set("Content-Type", photo.mime);
    res.set("Cache-Control", "private, max-age=3600");
    res.set("X-Content-Type-Options", "nosniff");
    return res.status(200).send(data);
  } catch (error) {
    console.error("Bulk photo view error:", error.message);
    return notFound(res);
  }
};

// ---------------------------------------------------------------------
// Store side: the store's admins (only stores with bulk offers on)

const requireBulkStore = (req, res, next) =>
  req.store?.bulk_offers_enabled ? next() : fail(res, 404, "Bulk offers aren't available for this store");

const buyerName = (user) => user?.Account?.full_name || user?.Account?.email || "Removed buyer";

const forStore = (listing, buyerCount) => {
  const offers = [...(listing.offers || [])]
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .map((o) => ({
      id: o.id,
      amount: Number(o.amount),
      status: o.status,
      // active: false once the store took them off its bulk buyers
      buyer: { id: o.user_id, name: buyerName(o.User), email: o.User?.Account?.email || null, active: !!o.User?.bulk_buyer },
      updated_at: o.updated_at,
    }));
  return {
    id: listing.id,
    title: listing.title,
    ...details(listing),
    status: listing.status,
    photos: photoList(listing),
    posted_at: listing.posted_at,
    sold_at: listing.sold_at,
    created_at: listing.created_at,
    accepted_offer_id: listing.accepted_offer_id,
    offers,
    buyer_count: buyerCount,
  };
};

const withEverything = {
  include: [
    { model: BulkPhoto, as: "photos" },
    { model: BulkOffer, as: "offers", include: [{ model: User, include: [{ model: Account, attributes: ["email", "full_name"] }] }] },
  ],
};

const storeListing = (req, id) =>
  isId(id) ? BulkListing.findOne({ where: { id, store_id: req.store.id }, ...withEverything }) : null;

const buyerCount = (store) => User.count({ where: { store_id: store.id, bulk_buyer: true } });

// GET /api/bulk/store/listings — drafts, open posts and sold posts
const listForStore = async (req, res) => {
  try {
    const [rows, count] = await Promise.all([
      BulkListing.findAll({
        where: { store_id: req.store.id, status: { [Op.ne]: "removed" } },
        ...withEverything,
        order: [["created_at", "DESC"]],
        limit: 300,
      }),
      buyerCount(req.store),
    ]);
    return res.status(200).json({ success: true, data: rows.map((l) => forStore(l, count)) });
  } catch (error) {
    console.error("Bulk store list error:", error.message);
    return fail(res, 500, "Couldn't load your posts");
  }
};

const cleanTitle = (raw) => {
  const title = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!title) return { error: "Add a title" };
  if (title.length > MAX_TITLE) return { error: `Titles can be up to ${MAX_TITLE} characters` };
  return { title };
};

// Title, size, condition and box from a request, all required; a field
// left out keeps what the post has (current)
const cleanPost = (body = {}, current = {}) => {
  // The shoe must be picked from StockX: its name, SKU, product and page
  const productId = String(body.stockx_product_id ?? current.stockx_product_id ?? "").trim();
  const urlKey = String(body.stockx_url_key ?? current.stockx_url_key ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(productId) || !/^[a-z0-9-]{1,200}$/i.test(urlKey)) {
    return { error: "Pick the shoe from the StockX search" };
  }
  const styleCode = String(body.style_code ?? current.style_code ?? "").trim().slice(0, 40) || null;
  const { title, error } = cleanTitle(body.title ?? current.title);
  if (error) return { error };
  const size = String(body.size ?? current.size ?? "").replace(/\s+/g, " ").trim();
  if (!size) return { error: "Add the size" };
  if (size.length > 40) return { error: "Sizes can be up to 40 characters" };
  const condition = body.condition ?? current.condition;
  if (!CONDITIONS.includes(condition)) return { error: "Choose brand new or pre-owned" };
  const box = body.box ?? current.box;
  if (!BOXES.includes(box)) return { error: "Choose the box condition" };
  return { post: { title, size, condition, box, style_code: styleCode, stockx_product_id: productId, stockx_url_key: urlKey } };
};

// POST /api/bulk/store/listings { title, size, condition, box } — a new
// draft (photos next)
const createListing = async (req, res) => {
  try {
    const { post, error } = cleanPost(req.body);
    if (error) return fail(res, 400, error);
    const listing = await BulkListing.create({ store_id: req.store.id, ...post, status: "draft" });
    await refreshMarket(listing);
    const fresh = await storeListing(req, listing.id);
    return res.status(201).json({ success: true, data: forStore(fresh, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk create error:", error.message);
    return fail(res, 500, "Couldn't save that post");
  }
};

// PUT /api/bulk/store/listings/:id { title, size, condition, box } —
// change a draft or open post
const updateListing = async (req, res) => {
  try {
    const listing = await storeListing(req, req.params.id);
    if (!listing || !["draft", "open"].includes(listing.status)) return fail(res, 404, "Post not found");
    const { post, error } = cleanPost(req.body, listing);
    if (error) return fail(res, 400, error);
    const priceChanged = post.stockx_product_id !== listing.stockx_product_id || post.size !== listing.size;
    await listing.update(post);
    if (priceChanged) await refreshMarket(listing);
    return res.status(200).json({ success: true, data: forStore(listing, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk update error:", error.message);
    return fail(res, 500, "Couldn't save that post");
  }
};

// POST /api/bulk/store/listings/:id/photos/:slot — photo 1 or 2 (the raw
// image as the body); replaces what was in that slot
const uploadPhoto = async (req, res) => {
  try {
    if (!photos.isConfigured()) return fail(res, 503, "Photo uploads aren't set up yet. Try again later.");
    const slot = Number(req.params.slot);
    if (![1, 2].includes(slot)) return fail(res, 400, "Photo slot must be 1 or 2");
    const listing = await storeListing(req, req.params.id);
    if (!listing || !["draft", "open"].includes(listing.status)) return fail(res, 404, "Post not found");
    const data = req.body;
    if (!Buffer.isBuffer(data) || !data.length) return fail(res, 400, "Choose a photo");
    if (data.length > photos.MAX_PHOTO_BYTES) return fail(res, 400, "That photo is too large. Try again.");
    const mime = photos.photoType(data);
    if (!mime) return fail(res, 400, "Photos must be JPG, PNG or WebP");
    const path = `bulk/${req.store.id}/${listing.id}/${crypto.randomUUID()}.${EXT[mime]}`;
    await photos.upload(path, data, mime);
    await deletePhotos(listing, [slot]);
    await BulkPhoto.create({ listing_id: listing.id, store_id: req.store.id, slot, storage_path: path, mime, bytes: data.length });
    const fresh = await storeListing(req, listing.id);
    return res.status(201).json({ success: true, data: forStore(fresh, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk photo error:", error.message);
    return fail(res, 500, "Couldn't upload that photo. Try again.");
  }
};

// DELETE /api/bulk/store/listings/:id/photos/:slot — delete a draft's
// photo. If it was the main photo (1), photo 2 becomes the main one. An
// open post keeps both photos (they can only be replaced).
const deletePhoto = async (req, res) => {
  try {
    const slot = Number(req.params.slot);
    if (![1, 2].includes(slot)) return fail(res, 400, "Photo slot must be 1 or 2");
    const listing = await storeListing(req, req.params.id);
    if (!listing || !["draft", "open"].includes(listing.status)) return fail(res, 404, "Post not found");
    if (listing.status === "open") return fail(res, 400, "A posted pair keeps both photos. Tap one to replace it.");
    await deletePhotos(listing, [slot]);
    if (slot === 1) await BulkPhoto.update({ slot: 1 }, { where: { listing_id: listing.id, slot: 2 } });
    const fresh = await storeListing(req, listing.id);
    return res.status(200).json({ success: true, data: forStore(fresh, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk photo delete error:", error.message);
    return fail(res, 500, "Couldn't delete that photo");
  }
};

// POST /api/bulk/store/listings/:id/post — a draft goes live to the buyers
const postListing = async (req, res) => {
  try {
    const listing = await storeListing(req, req.params.id);
    if (!listing || listing.status !== "draft") return fail(res, 404, "Post not found");
    if (listing.photos.length < 2) return fail(res, 400, "Add both photos first");
    const { error } = cleanPost({}, listing);
    if (error) return fail(res, 400, `${error} first`);
    await listing.update({ status: "open", posted_at: new Date() });
    return res.status(200).json({ success: true, data: forStore(listing, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk post error:", error.message);
    return fail(res, 500, "Couldn't post that");
  }
};

// POST /api/bulk/store/listings/:id/accept { offer_id } — the store takes
// one offer; the post is sold and only that buyer still sees it
const acceptOffer = async (req, res) => {
  try {
    if (!isId(req.params.id) || !isId(req.body?.offer_id)) return fail(res, 404, "Offer not found");
    const accepted = await sequelize.transaction(async (transaction) => {
      const listing = await BulkListing.findOne({
        where: { id: req.params.id, store_id: req.store.id },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!listing || listing.status !== "open") return null;
      const offer = await BulkOffer.findOne({ where: { id: req.body.offer_id, listing_id: listing.id }, transaction });
      if (!offer) return null;
      await offer.update({ status: "accepted" }, { transaction });
      await listing.update({ status: "sold", accepted_offer_id: offer.id, sold_at: new Date() }, { transaction });
      return offer;
    });
    if (!accepted) return fail(res, 404, "That offer can't be accepted anymore");
    const fresh = await storeListing(req, req.params.id);
    const winner = fresh.offers.find((o) => o.id === accepted.id);
    if (winner?.User?.Account) emails.offerAccepted(req.store, winner.User.Account, fresh, Number(accepted.amount));
    return res.status(200).json({ success: true, data: forStore(fresh, await buyerCount(req.store)) });
  } catch (error) {
    console.error("Bulk accept error:", error.message);
    return fail(res, 500, "Couldn't accept that offer");
  }
};

// POST /api/bulk/store/listings/:id/remove — take a draft or open post
// down (sold elsewhere); its photos and offers are deleted
const removeListing = async (req, res) => {
  try {
    const listing = await storeListing(req, req.params.id);
    if (!listing || !["draft", "open"].includes(listing.status)) return fail(res, 404, "Post not found");
    await deletePhotos(listing);
    if (listing.status === "draft") {
      await listing.destroy();
    } else {
      await BulkOffer.destroy({ where: { listing_id: listing.id } });
      await listing.update({ status: "removed" });
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Bulk remove error:", error.message);
    return fail(res, 500, "Couldn't remove that post");
  }
};

// GET /api/bulk/store/buyers — the store's bulk buyers
const listBuyers = async (req, res) => {
  try {
    const rows = await User.findAll({
      where: { store_id: req.store.id, bulk_buyer: true },
      include: [{ model: Account, attributes: ["email", "full_name"] }],
      order: [["updated_at", "ASC"]],
    });
    return res.status(200).json({
      success: true,
      data: rows.map((u) => ({ id: u.id, name: u.Account?.full_name || null, email: u.Account?.email || null })),
    });
  } catch (error) {
    console.error("Bulk buyers error:", error.message);
    return fail(res, 500, "Couldn't load your buyers");
  }
};

// POST /api/bulk/store/buyers { email } — make a shopper a bulk buyer.
// They must have an account at this store already.
const addBuyer = async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Enter their email");
    const membership = await User.findOne({
      where: { store_id: req.store.id },
      include: [{ model: Account, attributes: ["email", "full_name"], where: { email: { [Op.iLike]: email } }, required: true }],
    });
    if (!membership) return fail(res, 404, "No one with that email has joined your store yet. Have them sign up on your store site first.");
    if (membership.role === "admin") return fail(res, 400, "That's an admin of your store");
    await membership.update({ bulk_buyer: true });
    return res.status(200).json({
      success: true,
      data: { id: membership.id, name: membership.Account.full_name || null, email: membership.Account.email },
    });
  } catch (error) {
    console.error("Bulk add buyer error:", error.message);
    return fail(res, 500, "Couldn't add that buyer");
  }
};

// DELETE /api/bulk/store/buyers/:id — no longer a bulk buyer (they lose
// access right away; their past offers stay on the store's posts)
const removeBuyer = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, "Buyer not found");
    const [count] = await User.update({ bulk_buyer: false }, { where: { id: req.params.id, store_id: req.store.id } });
    if (!count) return fail(res, 404, "Buyer not found");
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Bulk remove buyer error:", error.message);
    return fail(res, 500, "Couldn't remove that buyer");
  }
};

module.exports = {
  me,
  listForBuyer,
  placeOffer,
  withdrawOffer,
  viewPhoto,
  requireBulkStore,
  listForStore,
  createListing,
  updateListing,
  uploadPhoto,
  deletePhoto,
  postListing,
  acceptOffer,
  removeListing,
  listBuyers,
  addBuyer,
  removeBuyer,
};

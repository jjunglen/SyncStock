const { Op } = require("sequelize");
const { enabledCategories } = require("../utils/storeSettings.js");
const { shopperVisible } = require("./channel.service.js");

// What shoppers can see and buy at a store, as an inventory query: visible
// to shoppers (sales-channel stores: published to SyncStock only), in
// stock, with a photo, in a category the store shows.
//   category — a category condition of its own (categoryFold.service.js
//   categoryWhere); left out, every category the store shows
// The cart and the reminder emails have their own, slightly different
// rules (cart.controller.js, followup.service.js, reminderEmail.service.js).
const inStock = (store, category = { [Op.in]: enabledCategories(store) }) => ({
  store_id: store.id,
  ...shopperVisible(store),
  available: { [Op.gt]: 0 },
  image_url: { [Op.ne]: null },
  category,
});

module.exports = { inStock };

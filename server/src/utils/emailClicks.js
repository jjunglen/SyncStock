const { literal } = require("sequelize");
const { AlertEmail, ReminderEmail } = require("../models/index.js");

// A shopper tapped a link in one of our emails. id: the AlertEmail or
// ReminderEmail it was in (utils/emailLink.js); only one of them has it.
// Never holds up the page they're opening.
const countEmailClick = (id) => {
  const click = { clicks: literal("clicks + 1"), first_clicked_at: literal("COALESCE(first_clicked_at, NOW())") };
  for (const model of [AlertEmail, ReminderEmail]) {
    model.update(click, { where: { id } }).catch((err) => console.error("Email click record error:", err.message));
  }
};

module.exports = { countEmailClick };

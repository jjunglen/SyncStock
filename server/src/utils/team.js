const { Account } = require("../models/index.js");

// SyncStock's own accounts: they test the stores all day, so opening a
// product, carts, Buy now and link taps aren't counted for them. Signed
// out they look like anyone else and do count.
const TEAM_EMAILS = ["jpjunglen@syncstock.io", "thelabdtx@gmail.com"];

const isTeam = (account) => TEAM_EMAILS.includes((account?.email || "").trim().toLowerCase());

// The same from an account id (an email link says who without a login)
const isTeamId = async (id) => !!id && isTeam(await Account.findByPk(id, { attributes: ["id", "email"] }));

module.exports = { isTeam, isTeamId };

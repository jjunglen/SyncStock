const { Account, User, NotifyPace } = require("../models/index.js");
const { PACES, isZone } = require("../utils/notifyPace.js");
const {
  CATALOG,
  catalogLine,
  childrenOf,
  brandMembers,
  nameMatches,
  matchesAnyPick,
  lineFor,
  specificLineFor,
  cleanPicks,
  searchHits,
  lineSearchHits,
  correctQuery,
  words,
} = require("../utils/shoeLines.js");
const { storeLines } = require("../services/shoeLines.service.js");
const { recordSearch } = require("../services/searchLog.service.js");
const { cleanCardPrefs } = require("../utils/cardDetails.js");
const { isValidEmail } = require("../utils/validate.js");
const { ownsStore, leaveStore, deleteWholeAccount } = require("../services/storeData.service.js");
const { endSession, clearSessionCookies } = require("../utils/session.js");

const OWNER_NOTE = "This login owns a store, so it can't be deleted here. Uninstall SyncStock in Shopify first, or email hello@syncstock.io and we'll help.";

const resolveMembership = async (req, res) => {
  if (!req.account || !req.store) {
    res.status(401).json({ success: false, message: "Not logged in" });
    return null;
  }
  const membership = await User.findOne({
    where: { account_id: req.account.id, store_id: req.store.id },
  });
  if (!membership) {
    res
      .status(403)
      .json({ success: false, message: "Not a member of this store" });
    return null;
  }
  return membership;
};

// "How often" for new arrivals, and the time zone their browser reported
const paceOf = async (userId) => {
  const row = await NotifyPace.findByPk(userId, { attributes: ["pace", "timezone"] });
  return { notify_pace: row?.pace || "hourly", timezone: row?.timezone || null };
};

const getProfile = async (req, res) => {
  try {
    const membership = await resolveMembership(req, res);
    if (!membership) return;
    return res.status(200).json({
      success: true,
      data: {
        id: req.account.id,
        email: req.account.email,
        full_name: req.account.full_name,
        avatar_url: req.account.avatar_url,
        sizes: req.account.sizes,
        card_prefs: req.account.card_prefs || {},
        phone_number: req.account.phone_number,
        phone_verified: req.account.phone_verified,
        notify_email: membership.notify_email,
        notify_inapp: membership.notify_inapp,
        notify_size_alerts: membership.notify_size_alerts,
        size_alert_picks: membership.size_alert_picks || null,
        notify_sms: membership.notify_sms,
        notify_reminders: membership.notify_reminders,
        ...(await paceOf(membership.id)),
        role: membership.role,
      },
    });
  } catch (error) {
    console.error("Get profile error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch profile" });
  }
};

const updateProfile = async (req, res) => {
  try {
    const membership = await resolveMembership(req, res);
    if (!membership) return;

    const {
      full_name,
      email,
      sizes,
      notify_email,
      notify_inapp,
      notify_size_alerts,
      notify_sms,
      notify_reminders,
      notify_pace,
      timezone,
    } = req.body;

    if (notify_pace !== undefined && !PACES.includes(notify_pace)) {
      return res.status(400).json({ success: false, message: "Pick how often from the list" });
    }

    if (email && email !== req.account.email) {
      // Changing the login email needs a full login, not an alert-email link
      if (req.sessionVia === "email-link") {
        return res.status(403).json({
          success: false,
          code: "FULL_LOGIN_REQUIRED",
          message: "For your security, log out and log back in with your password or Google to change your email.",
        });
      }
      if (!isValidEmail(email)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid email address" });
      }
      const existing = await Account.findOne({ where: { email } });
      if (existing) {
        return res
          .status(400)
          .json({ success: false, message: "Email is already in use" });
      }
    }

    // Trading card preferences (Your sizes); null clears them
    let cardPrefs = req.account.card_prefs;
    if ("card_prefs" in req.body) {
      if (req.body.card_prefs === null) cardPrefs = {};
      else {
        const { prefs, error } = cleanCardPrefs(req.body.card_prefs);
        if (error) return res.status(400).json({ success: false, message: error });
        cardPrefs = prefs;
      }
    }

    // Only what I pick (a list of shoe lines), or null for everything
    let picks = membership.size_alert_picks;
    if ("size_alert_picks" in req.body) {
      const cleaned = cleanPicks(req.body.size_alert_picks);
      if (cleaned.error) return res.status(400).json({ success: false, message: cleaned.error });
      picks = cleaned.picks;
    }

    if (sizes && !Array.isArray(sizes)) {
      return res
        .status(400)
        .json({ success: false, message: "Sizes must be an array" });
    }

    await req.account.update({
      full_name: full_name ?? req.account.full_name,
      email: email ?? req.account.email,
      sizes: sizes ?? req.account.sizes,
      card_prefs: cardPrefs,
    });

    await membership.update({
      notify_email: notify_email ?? membership.notify_email,
      notify_inapp: notify_inapp ?? membership.notify_inapp,
      notify_size_alerts: notify_size_alerts ?? membership.notify_size_alerts,
      size_alert_picks: picks,
      notify_sms: notify_sms ?? membership.notify_sms,
      notify_reminders: notify_reminders ?? membership.notify_reminders,
    });
    // An odd time zone is left out, not refused: they didn't type it
    const pace = { ...(notify_pace && { pace: notify_pace }), ...(isZone(timezone) && { timezone }) };
    if (Object.keys(pace).length) {
      await NotifyPace.findOrCreate({ where: { user_id: membership.id } });
      await NotifyPace.update(pace, { where: { user_id: membership.id } });
    }

    return res.status(200).json({
      success: true,
      data: {
        id: req.account.id,
        email: req.account.email,
        full_name: req.account.full_name,
        sizes: req.account.sizes,
        card_prefs: req.account.card_prefs || {},
        notify_email: membership.notify_email,
        notify_inapp: membership.notify_inapp,
        notify_size_alerts: membership.notify_size_alerts,
        size_alert_picks: membership.size_alert_picks || null,
        notify_reminders: membership.notify_reminders,
        ...(await paceOf(membership.id)),
      },
      message: "Profile updated successfully",
    });
  } catch (error) {
    console.error("Update profile error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update profile" });
  }
};

// Words that mark a version, not a different shoe (women's, kids, a
// promo pair): ignored when looking for related versions
const VERSION_WORDS = new Set(["women", "womens", "wmns", "s", "w", "gs", "ps", "td", "kids", "men", "mens", "promo", "sample"]);

// Only what I pick: the shoe lines this store carries
// (services/shoeLines.service.js), each with how many pairs are in stock
// in the shopper's sizes right now.
// Lines count what's in stock and what the store sold before (its sales
// CSVs): sold, last_sold.
//   no q → { lines: top lines with their models, more: mined lines }
//   q    → { families, lines, shoes, typed }: for a broad search
//          ("jordan", "aj") the line with every model it has, carried
//          here or not (Jordan 1–23); other lines found (typos and other
//          spellings too); matching shoes with their line; and what they
//          typed when no line answers it
const suggestPicks = async (req, res) => {
  try {
    const membership = await resolveMembership(req, res);
    if (!membership) return;
    const q = String(req.query.q || "").replace(/\s+/g, " ").trim().slice(0, 40);
    const { items, catalog, mined, soldNames, vocab } = await storeLines(req.store.id);
    const sizes = new Set(req.account.sizes || []);
    const counted = (l) => ({
      name: l.name,
      in_store: l.idx.length,
      in_sizes: l.idx.filter((i) => sizes.has(items[i].size)).length,
      sold: l.sold || 0,
      last_sold: l.last_sold || null,
    });
    const bySizes = (a, b) => b.in_sizes - a.in_sizes || b.in_store - a.in_store || b.sold - a.sold;

    if (q.length < 2) {
      const lines = catalog
        .filter((l) => !l.parent && !l.brand && l.idx.length)
        .map((l) => ({ ...counted(l), models: catalog.filter((c) => c.parent === l.name && c.idx.length).map(counted).sort(bySizes) }))
        .sort(bySizes)
        .slice(0, 12);
      const more = mined.filter((m) => m.idx.length).map(counted).sort(bySizes);
      return res.status(200).json({ success: true, data: { lines, more } });
    }

    // Typos: when what they typed finds no line, search as the store
    // spells it ("orden" → Jordan, "jordan 111" → Jordan 11) and say so
    const correction = correctQuery(q, vocab);
    const here = new Map(catalog.map((l) => [l.name, l]));
    const countOf = (name) => (here.has(name) ? counted(here.get(name)) : { name, in_store: 0, in_sizes: 0, sold: 0, last_sold: null });
    const modelOrder = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
    // A line's models (Jordan 1–23, in order), or a brand's lines (Nike:
    // Dunk, Kobe…, the store's best first)
    const findLines = (qq) => {
      const fams = CATALOG.filter((l) => (childrenOf(l.name).length || l.members) && lineSearchHits(qq, l))
        .slice(0, 2)
        .map((l) => ({
          ...countOf(l.name),
          brand: !!l.members,
          models: l.members
            ? brandMembers(l.name).map((m) => countOf(m.name)).sort(bySizes)
            : childrenOf(l.name).map((c) => countOf(c.name)).sort(modelOrder),
        }));
      const inFamily = new Set(fams.flatMap((f) => [f.name, ...f.models.map((m) => m.name)]));
      // Lines: the store's first, then catalog lines it hasn't any of yet
      const found = catalog
        .filter((l) => lineSearchHits(qq, catalogLine(l.name)))
        .map(counted)
        .concat(mined.filter((l) => searchHits(qq, l.name)).map(counted))
        .sort(bySizes);
      for (const l of CATALOG) {
        if (found.length >= 12) break;
        if (!found.some((f) => f.name === l.name) && lineSearchHits(qq, l)) found.push({ name: l.name, in_store: 0, in_sizes: 0 });
      }
      return { families: fams, lines: found.filter((l) => !inFamily.has(l.name)).slice(0, 6) };
    };
    let { families, lines } = findLines(q);
    // The search actually used (corrected when that finds more)
    let sq = q;
    let correctedTo = null;
    if (!families.length && !lines.length && correction.changed) {
      const fixed = findLines(correction.text);
      ({ families, lines } = fixed);
      sq = correction.text;
      correctedTo = correction.text;
    }

    // Shoes: one row per product (its sizes together), yours first
    const shoes = new Map();
    items.forEach((item) => {
      if (!searchHits(sq, item.product_name)) return;
      const key = item.product_name.toLowerCase();
      if (!shoes.has(key)) {
        const line = specificLineFor(item.product_name)?.name || mined.find((m) => nameMatches(item.product_name, m.name))?.name || null;
        shoes.set(key, { name: item.product_name, line, sizes: [], yours: false });
      }
      const shoe = shoes.get(key);
      shoe.sizes.push(item.size);
      if (sizes.has(item.size)) shoe.yours = true;
    });
    // shoes=1: the Shoes search inside a family ("jordan 1 chicago"), more rows
    const shoeMax = req.query.shoes ? 12 : 4;
    let shoeList = [...shoes.values()].sort((a, b) => b.yours - a.yours).slice(0, shoeMax);
    // Few in stock: shoes it sold before, newest sale first
    if (shoeList.length < shoeMax) {
      const past = soldNames
        .filter((n) => !shoes.has(n.name.toLowerCase()) && searchHits(sq, n.name))
        .sort((a, b) => String(b.last).localeCompare(String(a.last)))
        .slice(0, shoeMax - shoeList.length)
        .map((n) => ({
          name: n.name,
          line: specificLineFor(n.name)?.name || mined.find((m) => nameMatches(n.name, m.name))?.name || null,
          sizes: [],
          yours: false,
          sold: n.sold,
          last_sold: n.last,
        }));
      shoeList = shoeList.concat(past);
    }

    // Related versions: the same shoe named a word differently, like the
    // women's "Travis Scott Olive (Women's)" for "… Medium Olive"
    const core = (name) => new Set(words(name).filter((w) => !VERSION_WORDS.has(w) && !/^(19|20)\d\d$/.test(w)));
    const sources = shoeList.slice(0, 4).map((x) => core(x.name));
    const listed = new Set(shoeList.map((x) => x.name.toLowerCase()));
    const near = (name) => {
      const c = core(name);
      return sources.some((src) => {
        let diff = 0;
        for (const w of c) if (!src.has(w)) diff++;
        for (const w of src) if (!c.has(w)) diff++;
        return diff === 1;
      });
    };
    const related = [];
    const seenRelated = new Set();
    for (const n of [...items.map((i) => ({ name: i.product_name, inStock: true })), ...soldNames]) {
      const key = n.name.toLowerCase();
      if (related.length >= 4 || listed.has(key) || seenRelated.has(key) || !near(n.name)) continue;
      seenRelated.add(key);
      related.push({
        name: n.name,
        line: specificLineFor(n.name)?.name || null,
        sizes: [],
        yours: false,
        related: true,
      });
    }
    shoeList = shoeList.concat(related);

    // What they typed (spelled right), only when no line answers it (a
    // typo of a line, like "jorden 4", shows the line instead)
    let typed = null;
    const typedPick = cleanPicks([correction.text]).picks?.[0];
    if (!lines.length && !families.length && typedPick) {
      const pick = typedPick;
      const idx = [];
      items.forEach((item, i) => nameMatches(item.product_name, pick) && idx.push(i));
      let sold = 0;
      let last = null;
      for (const n of soldNames) {
        if (!nameMatches(n.name, pick)) continue;
        sold += n.sold;
        if (n.last && (!last || n.last > last)) last = n.last;
      }
      typed = counted({ name: pick, idx, sold, last_sold: last });
    }

    const results = families.length + lines.length + shoeList.length;
    recordSearch(req, { q, results, match: families.length || lines.length ? "exact" : null, source: "picks" });
    return res.status(200).json({ success: true, data: { families, lines, shoes: shoeList, typed, corrected_to: correctedTo, corrected_others: correctedTo ? correction.others : [] } });
  } catch (error) {
    console.error("Suggest picks error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't load shoe lines" });
  }
};

// The product pop-out's "Every Kobe in my size": the line this shoe is
// from, and whether their size alerts already cover it
//   { line, covered, everything }
const pickLineForProduct = async (req, res) => {
  try {
    const membership = await resolveMembership(req, res);
    if (!membership) return;
    const product = String(req.query.product || "").slice(0, 300);
    const line = lineFor(product);
    const picks = Array.isArray(membership.size_alert_picks) ? membership.size_alert_picks : null;
    const on = !!membership.notify_size_alerts;
    return res.status(200).json({
      success: true,
      data: {
        line,
        everything: on && !picks,
        covered: on && (!picks || matchesAnyPick(product, picks)),
      },
    });
  } catch (error) {
    console.error("Pick line error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't check that shoe" });
  }
};

// DELETE /api/users/profile — leaves this store only
const deleteAccount = async (req, res) => {
  try {
    const membership = await resolveMembership(req, res);
    if (!membership) return;
    if (membership.role === "admin") return res.status(409).json({ success: false, code: "OWNS_STORE", message: OWNER_NOTE });
    await leaveStore(membership);
    await endSession(req, res);
    return res.status(200).json({
      success: true,
      message: "Your account has been removed from this store",
    });
  } catch (error) {
    console.error("Delete account error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete account" });
  }
};

// DELETE /api/users/account { confirm: true } — the whole account, at every
// store. Needs a full login (not one from an alert email's link).
const deleteEverything = async (req, res) => {
  try {
    if (req.body?.confirm !== true) return res.status(400).json({ success: false, message: "Confirm that you want to delete your account" });
    if (await ownsStore(req.account.id)) return res.status(409).json({ success: false, code: "OWNS_STORE", message: OWNER_NOTE });
    await deleteWholeAccount(req.account);
    clearSessionCookies(res);
    console.log("Account deleted by its owner");
    return res.status(200).json({ success: true, message: "Your account is deleted" });
  } catch (error) {
    console.error("Delete whole account error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't delete your account. Try again, or email hello@syncstock.io and we'll do it for you." });
  }
};

module.exports = { getProfile, updateProfile, deleteAccount, deleteEverything, suggestPicks, pickLineForProduct };

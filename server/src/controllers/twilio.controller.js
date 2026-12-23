const crypto = require("crypto");
const twilio = require("twilio");
const { Account, User, NotifyPace } = require("../models/index.js");
const { sendVerificationCode, sendWelcomeText, HELP_TEXT } = require("../services/sms.service.js");
const { usMobile } = require("../utils/textRules.js");
const { isZone } = require("../utils/notifyPace.js");

const sendPhoneVerification = async (req, res) => {
  try {
    const phone_number = usMobile(req.body.phone_number);
    if (!phone_number) {
      return res.status(400).json({
        success: false,
        message: "Enter a US mobile number, like (972) 555-0123",
      });
    }

    if (req.body.sms_consent !== true) {
      return res.status(400).json({
        success: false,
        message: "Check the box to agree to texts first",
      });
    }

    const code = crypto.randomInt(100000, 999999).toString();
    const expires = new Date(Date.now() + 10 * 60 * 1000);

    // Put back if the code can't be sent: a typo mustn't cost them the
    // number that already works
    const { phone_number: oldNumber, phone_verified: wasVerified } = req.account;
    await req.account.update({
      phone_number,
      phone_verified: false,
      phone_verification_code: code,
      phone_verification_expires: expires,
    });

    try {
      await sendVerificationCode(phone_number, code);
    } catch (err) {
      console.error("Send verification SMS error:", err.message);
      await req.account.update({
        phone_number: oldNumber,
        phone_verified: wasVerified,
        phone_verification_code: null,
        phone_verification_expires: null,
      });
      // 21610: they replied STOP to our number before
      const message =
        err.code === 21610
          ? "This number opted out of our texts. Text START to our number, then try again."
          : "We couldn't text that number. Check it's a mobile number and try again.";
      return res.status(502).json({ success: false, message });
    }

    return res
      .status(200)
      .json({ success: true, message: "Verification code sent", phone_number });
  } catch (error) {
    console.error("Send phone verification error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to send verification code" });
  }
};

const verifyPhone = async (req, res) => {
  try {
    const code = String(req.body.code || "").trim();

    if (
      !req.account.phone_verification_code ||
      req.account.phone_verification_code !== code ||
      req.account.phone_verification_expires < new Date()
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired code" });
    }

    await req.account.update({
      phone_verified: true,
      phone_verification_code: null,
      phone_verification_expires: null,
    });
    // Where they are, so no text arrives in the middle of their night
    if (req.store && isZone(req.body.timezone)) {
      const membership = await User.findOne({ where: { account_id: req.account.id, store_id: req.store.id } });
      if (membership) {
        await NotifyPace.findOrCreate({ where: { user_id: membership.id } });
        await NotifyPace.update({ timezone: req.body.timezone }, { where: { user_id: membership.id } });
      }
    }

    await sendWelcomeText({ phoneNumber: req.account.phone_number, store: req.store }).catch((err) =>
      console.error("Send welcome text error:", err.message),
    );

    return res
      .status(200)
      .json({ success: true, message: "Phone number verified" });
  } catch (error) {
    console.error("Verify phone error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Verification failed" });
  }
};

// POST /api/phone/inbound — Twilio sends us every reply to our number.
// STOP and START already work without this (carriers and Twilio enforce
// them on toll-free numbers); here the shopper's own switch is kept in
// step, and HELP gets the reply we registered.
const STOP = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"];
const START = ["START", "UNSTOP"];
const inboundText = async (req, res) => {
  const reply = new twilio.twiml.MessagingResponse();
  const signed =
    process.env.TWILIO_AUTH_TOKEN &&
    twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN, req.headers["x-twilio-signature"] || "", `${process.env.BACKEND_URL}/api/phone/inbound`, req.body || {});
  if (!signed) return res.status(403).end();
  try {
    const word = String(req.body.Body || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
    if (STOP.includes(word) || START.includes(word)) {
      const accounts = await Account.findAll({ where: { phone_number: String(req.body.From || ""), phone_verified: true }, attributes: ["id"] });
      const where = { account_id: accounts.map((a) => a.id) };
      if (STOP.includes(word)) await User.update({ notify_sms: false }, { where });
      // Back on everywhere, unless they'd only turned some stores off
      else if (!(await User.count({ where: { ...where, notify_sms: true } }))) await User.update({ notify_sms: true }, { where });
    }
    // OptOutType means Twilio has answered this one itself
    if (["HELP", "INFO"].includes(word) && !req.body.OptOutType) reply.message(HELP_TEXT);
  } catch (error) {
    console.error("Incoming text error:", error.message);
  }
  return res.status(200).type("text/xml").send(reply.toString());
};

module.exports = { sendPhoneVerification, verifyPhone, inboundText };

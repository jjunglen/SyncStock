const bcrypt = require("bcryptjs");
const { Account, User, Store, AlertClick, Inventory } = require("../models/index.js");
const { isBot } = require("../utils/visitor.js");
const { countEmailClick } = require("../utils/emailClicks.js");
const {
    signEmailVerifyToken,
    verifyEmailVerifyToken,
    verifyEmailLoginToken,
} = require("../utils/jwt.js");
const crypto = require("crypto");
const { signupSource } = require("../utils/signupSource.js");
const { isValidPassword } = require("../utils/validate.js");
const { isPlatformAdmin } = require("../middleware/platformAdmin.middleware.js");
const { isTeamId } = require("../utils/team.js");
const {
    sendPasswordResetEmail,
    sendVerificationEmail,
} = require("../services/email.service.js");
const { storeBaseUrl, safeRedirectPath } = require("../utils/storeUrl.js");

const NOT_VERIFIED = {
    success: false,
    code: "EMAIL_NOT_VERIFIED",
    message: "You need to verify your email using the link sent to your email.",
};

// Email/password accounts must verify before logging in (Google sign-ins
// are verified by Google)
const needsVerification = (account) => !!account.password && !account.email_verified;

const sendVerificationLink = async (account, { store = null, merchant = false, redirect = null } = {}) => {
    const token = signEmailVerifyToken(account.id, {
        storeId: store?.id || null,
        merchant,
        redirect: safeRedirectPath(redirect),
    });
    const verifyUrl = `${process.env.BACKEND_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
    await sendVerificationEmail({ store, account, verifyUrl, merchant });
};

// The merchant setting up this store: its owner (admin) while setup isn't
// finished. Decided by who the account is, not the current setup step —
// the first signup already moves setup on, so a retry (e.g. after the
// verification email failed) is still the merchant (Perch Scan report).
const isMerchantOf = (membership, store) =>
    !!membership && !!store && membership.role === "admin" && store.onboarding_step !== "complete";

const {
  startSession,
  endSession,
  findSessionAccount,
  issuedBeforeCutoff,
  shopifyStore,
} = require("../utils/session.js");
const { shopifySession } = require("../utils/shopifySession.js");

const ensureMembership = async (account, store, source = null) => {
  let membership = await User.findOne({
    where: { account_id: account.id, store_id: store.id },
  });

  if (!membership) {
    const existingMemberCount = await User.count({ where: { store_id: store.id } });
    const isFirstDuringOnboarding = existingMemberCount === 0 && store.status === "pending";

    membership = await User.create({
        account_id: account.id,
        store_id: store.id,
        role: isFirstDuringOnboarding ? "admin" : "user",
        signup_source: isFirstDuringOnboarding ? null : source,

    });

    // The store's owner now exists; onboarding moves on to the subdomain
    // (the store goes live at the last step, not here)
    if (isFirstDuringOnboarding && store.onboarding_step === "account") {
        await store.update({ onboarding_step: "subdomain" });
    }

  }

  return membership;
};


const signup = async (req, res) => {
     try {
        const { email, password, full_name } = req.body;

        // Validation

        if (!req.store) {
            return res.status(400).json({ success: false, message: "Store not resolved"});

        }

        if (!email || !password) {
            return res.status(400).json({ success: false, message: "Email and password required" });

        }

        let account = await Account.findOne({ where: {email} } );

        if (account) {
            // Already exists globally - this is really a login, not a new signup
            if (!account.password) {
                return res.status(400).json({
                    success: false,
                    message: "You already have an account with this email. Continue with the Google or Apple button you signed up with.",

                })
            }

            const validPassword = await bcrypt.compare(password, account.password);
            if (!validPassword) {
                return res.status(401).json({
                    success: false,
                    code: "ACCOUNT_EXISTS",
                    message: "You already have an account with this email. Log in with your password, or reset it if you forgot it.",
                })
            }
        } else {
            const hashPassword = await bcrypt.hash(password, 10);
            account = await Account.create({
                email,
                password: hashPassword,
                full_name: full_name || null,
                email_verified: false,
            });
        }

        const membership = await ensureMembership(account, req.store, signupSource(req));
        const merchant = isMerchantOf(membership, req.store);

        // Unverified (new, or signed up before and never verified): send the
        // link instead of logging in. /email-verification comes next.
        if (needsVerification(account)) {
            await sendVerificationLink(account, {
                store: req.store,
                merchant,
                redirect: req.body.redirect,
            });
            return res.status(200).json({
                success: true,
                data: { needs_verification: true, email: account.email, merchant },
            });
        }

        await startSession(res, account, { req, storeId: req.store?.id });

        return res.status(200).json({ success: true, data: { id: account.id, email: account.email, full_name: account.full_name}});

     } catch(error) {
        console.error("Signup error:", error.message);
        return res.status(500).json({ success: false, message: "Signup failed"})
     }
};

const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: "Email and password are required" });
        }

        const account = await Account.findOne({ where: { email} })

        if (!account || !account.password) {
            return res.status(401).json({ success: false, message: "Invalid email or password"});
        }

        const validPassword = await bcrypt.compare(password, account.password);
        if (!validPassword) {
            return res.status(401).json({ success: false, message: "Invalid email or password"})
        }
        if (needsVerification(account)) return res.status(403).json(NOT_VERIFIED);

        if (req.store) {
          await ensureMembership(account, req.store, signupSource(req));
        }

        // "Remember me" (on unless unticked). Good at this store only (and
        // any the account owns): session.js
        await startSession(res, account, { remember: req.body.remember !== false, req, storeId: req.store?.id });

        return res.status(200).json({ success: true, data: { id: account.id, email: account.email, full_name: account.full_name } });

    } catch(error) {
        console.error("Login error:", error.message);
        return res.status(500).json({ success: false, message: "Login failed"});
    }
}


// Merchant login (syncstock.io/login). Accounts are shared across
// stores, so a customer's email/password is valid here too — only
// accounts that own a store (admin membership) get a session.
const merchantLogin = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: "Email and password are required" });
        }

        const account = await Account.findOne({ where: { email } });
        const validPassword =
            account?.password && (await bcrypt.compare(password, account.password));
        if (!validPassword) {
            return res.status(401).json({ success: false, message: "Invalid email or password" });
        }

        const adminMembership = await User.findOne({
            where: { account_id: account.id, role: "admin" },
            include: [{ model: Store, attributes: ["onboarding_step"] }],
        });
        // SyncStock's own admin login (owns no store) — goes to /platform
        const remember = req.body.remember !== false; // "Remember me"
        if (!adminMembership && isPlatformAdmin(account)) {
            await startSession(res, account, { remember, req });
            return res.status(200).json({
                success: true,
                data: { id: account.id, email: account.email, full_name: account.full_name, platform_admin: true },
            });
        }
        if (!adminMembership) {
            return res.status(403).json({
                success: false,
                message: "This isn't a merchant account. Shoppers sign in on their store's page.",
            });
        }
        if (needsVerification(account)) return res.status(403).json(NOT_VERIFIED);

        // Good at the stores this merchant owns (session.js)
        await startSession(res, account, { remember, req });

        return res.status(200).json({
            success: true,
            data: {
                id: account.id,
                email: account.email,
                full_name: account.full_name,
                // Not "complete" -> the client resumes onboarding
                onboarding_step: adminMembership.Store?.onboarding_step || "complete",
            },
        });

    } catch (error) {
        console.error("Merchant login error:", error.message);
        return res.status(500).json({ success: false, message: "Login failed" });
    }
};

// The pair an email link opens (/store/dashboard?item=<inventory id>),
// recorded as an "email" click for the shopper who tapped it
const ITEM_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recordEmailItemClick = async (store, link, path) => {
  const params = new URL(path, "https://x").searchParams;
  const itemId = params.get("item");
  if (!itemId || !ITEM_ID_RE.test(itemId)) return;
  const alertId = ITEM_ID_RE.test(params.get("alert") || "") ? params.get("alert") : null;
  const item = await Inventory.findOne({ where: { id: itemId, store_id: store.id } });
  if (!item || (await isTeamId(link.id))) return;
  const membership = await User.findOne({ where: { account_id: link.id, store_id: store.id }, attributes: ["id"] });
  await AlertClick.create({
    store_id: store.id,
    user_id: membership?.id || null,
    alert_id: alertId,
    inventory_id: item.id,
    shopify_variant_id: item.shopify_variant_id,
    channel: "email",
    product_name: item.product_name,
    sku: item.sku || null,
    size: item.size || null,
    clicked_at: new Date(),
  });
};

// GET /api/auth/verify-email?token=... — the link in the verification
// email. Marks the email verified, logs them in, and sends them on:
// merchants back into onboarding, shoppers to their store (sizes first).
// GET /api/auth/email-link?t=…&to=/store/dashboard?item=…
// A link from an alert email: logs that shopper in on this device, then
// opens the page. Shoppers only — never an account that owns a store. A bad
// or expired link still opens the page, which asks them to log in.
// Reaching the email also proves they own the address, so it counts as
// verifying it.
const emailLinkLogin = async (req, res) => {
  try {
    const link = verifyEmailLoginToken(req.query.t);
    const shopperTap = !!link?.eid && !isBot(req);
    // Count the click for its email (any link in it, first one sets the
    // time). Email security scanners that open links are skipped where
    // they say they're bots. counted=1: Buy now already counted it on its
    // way here (a pair that sold again, redirect.controller.js).
    if (shopperTap && req.query.counted !== "1") {
      countEmailClick(link.eid);
    }
    const store = link ? await Store.findByPk(link.store_id) : null;
    const path = safeRedirectPath(req.query.to) || "/store/dashboard";
    // A tap on one pair in the email (its row, "View it", "View in
    // SyncStock") is a shopper click on that pair, like Buy now: it shows
    // in the merchant's Recent activity and click counts (channel
    // "email"). Before, only Buy now was recorded, so most email clicks
    // never reached the dashboard.
    if (shopperTap && store) {
      recordEmailItemClick(store, link, path).catch((err) => console.error("Email item click error:", err.message));
    }
    if (!link || !store) {
      return res.redirect(store ? `${storeBaseUrl(store)}${path}` : process.env.FRONTEND_URL);
    }
    const destination = `${storeBaseUrl(store)}${path}`;

    // Already logged in as this shopper here — keep that (fuller) login
    const { account: current } = await findSessionAccount(req, Account, { storeId: store.id });
    if (current?.id === link.id) return res.redirect(destination);

    const found = await Account.findByPk(link.id);
    // Links sent before a password reset / "log out everywhere" are dead
    const account = found && !issuedBeforeCutoff(link, found) ? found : null;
    const membership = account
      ? await User.findOne({ where: { account_id: account.id, store_id: store.id } })
      : null;
    // A login covers the whole account, so anyone who owns a store (at
    // any store, not just this one) must log in normally — a forwarded
    // shopping email must never open a merchant dashboard
    const ownsAStore = account
      ? await User.count({ where: { account_id: account.id, role: "admin" } })
      : 0;
    if (!membership || ownsAStore) return res.redirect(destination);

    if (!account.email_verified) await account.update({ email_verified: true });
    await startSession(res, account, { via: "email-link", req, storeId: store.id });
    return res.redirect(destination);
  } catch (error) {
    console.error("Email link login error:", error.message);
    return res.redirect(process.env.FRONTEND_URL);
  }
};

const verifyEmail = async (req, res) => {
    const frontend = process.env.FRONTEND_URL || "http://localhost:5173";
    const claims = verifyEmailVerifyToken(req.query.token);
    const account = claims ? await Account.findByPk(claims.id).catch(() => null) : null;
    const store = claims?.store_id ? await Store.findByPk(claims.store_id).catch(() => null) : null;

    if (!account) {
        const base = store && !claims?.merchant ? storeBaseUrl(store) : frontend;
        return res.redirect(`${base}/email-verification?status=invalid`);
    }

    try {
        if (!account.email_verified) await account.update({ email_verified: true });
        await startSession(res, account, { req, storeId: store?.id || null });

        // The store's owner while setup is unfinished goes back to setup,
        // whichever link they got — never to the shopper size picker
        const ownsUnfinishedStore =
            store &&
            store.onboarding_step !== "complete" &&
            isMerchantOf(await User.findOne({ where: { account_id: account.id, store_id: store.id } }), store);
        if (claims.merchant || !store || ownsUnfinishedStore) {
            return res.redirect(`${frontend}/onboarding/setup`);
        }
        const next = safeRedirectPath(claims.redirect) || "/store/dashboard";
        const needsSizes = !account.sizes || account.sizes.length === 0;
        const destination = needsSizes
            ? `/onboarding/size?redirect=${encodeURIComponent(next)}`
            : next;
        return res.redirect(`${storeBaseUrl(store)}${destination}`);
    } catch (error) {
        console.error("Verify email error:", error.message);
        return res.redirect(`${frontend}/email-verification?status=error`);
    }
};

// POST /api/auth/resend-verification { email, redirect? } — always the
// same answer, so it can't be used to check which emails have accounts
const resendVerification = async (req, res) => {
    try {
        const email = String(req.body.email || "").trim();
        const account = email ? await Account.findOne({ where: { email } }) : null;
        if (account && needsVerification(account)) {
            const adminMembership = await User.findOne({
                where: { account_id: account.id, role: "admin" },
                include: [{ model: Store, attributes: ["id", "onboarding_step"] }],
            });
            const merchant = !!adminMembership && adminMembership.Store?.onboarding_step !== "complete";
            await sendVerificationLink(account, {
                store: merchant ? adminMembership.Store : req.store || null,
                merchant,
                redirect: req.body.redirect,
            });
        }
    } catch (error) {
        console.error("Resend verification error:", error.message);
    }
    return res.status(200).json({
        success: true,
        message: "If that account needs verifying, a new link is on its way.",
    });
};

// POST /api/auth/logout-everywhere — logs this account out on every other
// device (and kills any alert-email sign-in links), keeping this one
const logoutEverywhere = async (req, res) => {
  try {
    await req.account.update({ sessions_valid_after: new Date() });
    // This device gets a fresh login, issued at the cutoff so it still counts
    await startSession(res, req.account, { req });
    return res.status(200).json({ success: true, message: "Logged out of all other devices" });
  } catch (error) {
    console.error("Logout everywhere error:", error.message);
    return res.status(500).json({ success: false, message: "Couldn't log out other devices" });
  }
};

// Logs out of this store only (session.js endSession); on the main site,
// out of everything in this browser
const logout = async (req, res) => {
    await endSession(req, res);

    return res.status(200).json({ success: true, message: "Successfully logged out"});

};

const getMe = async (req, res) => {
    try {
        if (!req.account) {
            return res
                .status(401)
                .json({ success: false, message: "Not logged in" });
        }

        // Owns at least one store — decides access to merchant pages.
        // Inside the Shopify admin, it's the shop being viewed.
        const shopify = shopifySession(req);
        const shopifyStoreId = shopify ? (await shopifyStore(shopify.shop))?.id : null;
        const adminMembership = await User.findOne({
            where: { account_id: req.account.id, role: "admin", ...(shopifyStoreId && { store_id: shopifyStoreId }) },
            include: [{ model: Store, attributes: ["onboarding_step"] }],
        });
        const isMerchant = !!adminMembership;

        let membership = null;
        if (req.store) {
            membership = await User.findOne({
                where: { account_id: req.account.id, store_id: req.store.id },
            });
        }

        return res.status(200).json({
            success: true,
            data: {
                id: req.account.id,
                email: req.account.email,
                full_name: req.account.full_name,
                avatar_url: req.account.avatar_url,
                sizes: req.account.sizes,
                card_prefs: req.account.card_prefs || {},
                is_merchant: isMerchant,
                merchant_onboarding_step: adminMembership?.Store?.onboarding_step || null,
                membership: membership
                ? {
                    role: membership.role,
                    notify_email: membership.notify_email,
                    notify_inapp: membership.notify_inapp,
                    notify_size_alerts: membership.notify_size_alerts,
                    }
                : null,
            },
        });

    } catch (error) {
        console.error("Get me error:", error.message);
        return res.status(500).json({ success: false, message: "Failed to fetch account"});

    }
};

const forgotPassword = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ success: false, message: "Email is required"});

        }

        const account = await Account.findOne({ where: { email} });

        const genericResponse = {
            success: true,
            message: "If that email is registered, a reset link has been sent.",

        }

        if (!account) {
            return res.status(200).json(genericResponse);

        }

        if (!account.password) {
            // Google-only account - no password to reset
            await sendPasswordResetEmail({
                store: req.store,
                account,
                googleOnly: true,

            }).catch((error) => console.error("Password reset email error:", error.message))

            return res.status(200).json(genericResponse);

        }

        const token = crypto.randomBytes(32).toString("hex");
        const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
        
        await account.update({ reset_token: token, reset_token_expires: expires });

        // Back to the site they asked from: their store's site for
        // shoppers, syncstock.io for merchants
        const base = req.store ? storeBaseUrl(req.store) : process.env.FRONTEND_URL;
        const resetUrl = `${base}/reset-password?token=${token}`;

        await sendPasswordResetEmail({
            store: req.store,
            account,
            resetUrl,
        }).catch((error) => console.error("Password reset email error:", error.message));

        return res.status(200).json(genericResponse);


    } catch(error) {
        console.error("Password reset error:", error.message);
        return res.status(500).json({ success: false, message: "Something went wrong"});

    }
}

const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
        return res
            .status(400)
            .json({
            success: false,
            message: "Token and new password are required",
            });

    }
    if (!isValidPassword(password)) {
        return res.status(400).json({
            success: false,
            message: "Password must be at least 8 characters with a number and a symbol",
        });
    }

    const account = await Account.findOne({ where: { reset_token: token } });
    
    if (
      !account ||
      !account.reset_token_expires ||
      account.reset_token_expires < new Date()
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired token" });
    }
    const hashPassword = await bcrypt.hash(password, 10);
    await account.update({
      password: hashPassword,
      reset_token: null,
      reset_token_expires: null,
      // Anyone logged in with the old password is logged out
      sessions_valid_after: new Date(),
    });
    return res
      .status(200)
      .json({ success: true, message: "Password reset successfully" });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Something went wrong" });
  }
};

module.exports = {
    logoutEverywhere,
    emailLinkLogin,
  signup,
  login,
  merchantLogin,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  ensureMembership, // used by the Google sign-in callback
  verifyEmail,
  resendVerification,
};
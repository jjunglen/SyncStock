const { sequelize, Account, Store } = require("../models/index.js");
const { storeBaseUrl, safeRedirectPath } = require("../utils/storeUrl.js");
const { ensureMembership } = require("./auth.controller.js");
const { signupSource } = require("../utils/signupSource.js");
const { startSession } = require("../utils/session.js");

// Which store this login started from and the page to return to
// afterwards — both carried through Google's OAuth roundtrip in state
const readState = (req) => {
    try {
        const state = JSON.parse(req.query.state || "{}");
        return {
            storeId: state.store_id || null,
            redirectPath: safeRedirectPath(state.redirect),
            remember: state.remember !== false, // "Remember me"
        };
    } catch (error) {
        return { storeId: null, redirectPath: null, remember: true };
    }
};

// Sends the user back to the store's customer login with an error to
// show, keeping ?redirect= so a retry still lands on the right page
const redirectToLogin = async (req, res, error) => {
    const { storeId, redirectPath } = readState(req);
    const store = storeId ? await Store.findByPk(storeId).catch(() => null) : null;
    const params = new URLSearchParams({ error });
    if (redirectPath) params.set("redirect", redirectPath);
    return res.redirect(`${storeBaseUrl(store)}/store/login?${params.toString()}`);
};

const googleCallback = async (req, res) => {
    try {
        const { id, emails, displayName, photos } = req.user;
        const email = emails[0].value;
        const avatarUrl = photos?.[0]?.value || null;

        const { storeId, redirectPath, remember } = readState(req);

        const store = storeId ? await Store.findByPk(storeId) : null;
        if (!store) {
            return redirectToLogin(req, res, "invalid_store");
        }

        // Any capitalization — Google sends emails lowercase, but accounts
        // can be stored as typed (e.g. imported from LabSync)
        let account = await Account.findOne({
            where: sequelize.where(sequelize.fn("lower", sequelize.col("email")), email.toLowerCase()),
        });
        // Imported Google accounts carry a placeholder id ("labsync:…")
        // until their first Google sign-in here
        const placeholderId = account?.auth_id?.startsWith("labsync:");

        if (!account) {
            account = await Account.create({
                email,
                full_name: displayName,
                avatar_url: avatarUrl,
                auth_id: id,
                email_verified: true,
            });
        } else if (!account.email_verified) {
            // Google has confirmed this email — counts as verifying it
            await account.update({
                email_verified: true,
                auth_id: placeholderId ? id : account.auth_id || id,
                avatar_url: account.avatar_url || avatarUrl,
            });
        } else if (!account.auth_id || placeholderId) {
          // Existing email/password account signing in with Google for
            await account.update({
                auth_id: id,
                avatar_url: account.avatar_url || avatarUrl,
            });
        }
        
        await ensureMembership(account, store, signupSource(req));

        await startSession(res, account, { remember, req, storeId: store.id });

        // New customers pick their sizes first, then continue on to
        // wherever they were headed
        const needsSizes = !account.sizes || account.sizes.length === 0;
        const destination = needsSizes
            ? `/onboarding/size${redirectPath ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`
            : redirectPath || "/store/dashboard";

        // Redirect back to the SAME store's subdomain, not a generic page
        return res.redirect(`${storeBaseUrl(store)}${destination}`);

    } catch (error) {
        console.error("Google callback error:", error.message);
        return redirectToLogin(req, res, "google_failed");
    }
}

module.exports = { googleCallback, redirectToLogin };

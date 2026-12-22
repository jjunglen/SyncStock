const { Store } = require("../models/index.js");
const { accountForGoogle } = require("../services/googleAccount.service.js");
const { logSetup } = require("../services/setupLog.service.js");
const { shopifySession } = require("../utils/shopifySession.js");
const { publicAppEmbedded, adminAppUrl } = require("../utils/shopifyApps.js");
const { signOnboardingToken, verifyOnboardingToken, signGoogleSetupToken, verifyGoogleSetupToken } = require("../utils/jwt.js");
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

const googlePerson = ({ id, emails, displayName, photos }) => ({
    id,
    email: emails[0].value,
    name: displayName,
    avatar: photos?.[0]?.value || null,
});

// ---- A merchant creating their login with Google during setup, inside the
// Shopify admin. Google won't open in the admin's frame, so it takes the
// whole window and comes back:
//   1. googleSetupLink — setup asks for the address to open
//   2. googleSetupCallback — back from Google. Nothing is linked yet: they're
//      sent into their Shopify admin with a short-lived note of who Google
//      says they are.
//   3. finishGoogleSetup — setup, open in that admin, hands the note in.
// Step 3 needs the shop's own Shopify session, so a link sent to somebody
// else can never make THEIR account the owner of the sender's store.
const readSetupState = (req) => {
    try {
        return JSON.parse(req.query.state || "{}").setup || null;
    } catch {
        return null;
    }
};
const isSetup = (req) => !!readSetupState(req);

// Still waiting for a login, and set up inside the Shopify admin
const needsLogin = (store) =>
    !!store && store.onboarding_step === "account" && store.shopify_app === "public" && !store.uninstalled_at;

// POST /api/auth/google/setup (resolveOnboardingStore)
const googleSetupLink = async (req, res) => {
    if (!shopifySession(req) || !publicAppEmbedded() || !needsLogin(req.store)) {
        return res.status(400).json({ success: false, message: "Use your email and a password instead" });
    }
    const token = encodeURIComponent(signOnboardingToken(req.store.id));
    return res.status(200).json({
        success: true,
        data: { url: `${process.env.BACKEND_URL}/api/auth/google/setup?t=${token}` },
    });
};

const setupStore = async (req) => {
    const { valid, storeId } = verifyOnboardingToken(readSetupState(req));
    return valid ? Store.findByPk(storeId) : null;
};

const googleSetupCallback = async (req, res) => {
    const store = await setupStore(req);
    if (!store) return res.redirect(process.env.FRONTEND_URL);
    const note = needsLogin(store) ? `?google=${encodeURIComponent(signGoogleSetupToken(store.id, googlePerson(req.user)))}` : "";
    return res.redirect(adminAppUrl(store.shopify_domain, `/onboarding/setup${note}`));
};

const GOOGLE_PROBLEMS = {
    google_cancelled: "Google sign-in was cancelled",
    google_failed: "Google sign-in didn't work",
};
const googleSetupFailed = async (req, res, error) => {
    const store = await setupStore(req).catch(() => null);
    if (!store) return res.redirect(process.env.FRONTEND_URL);
    logSetup(store, "account", { ok: false, detail: GOOGLE_PROBLEMS[error] });
    return res.redirect(adminAppUrl(store.shopify_domain, `/onboarding/setup?google_error=${error}`));
};

// POST /api/auth/google/setup/finish { token } (resolveOnboardingStore)
const finishGoogleSetup = async (req, res) => {
    try {
        const note = verifyGoogleSetupToken(req.body.token);
        if (!shopifySession(req) || !note || note.store_id !== req.store.id) {
            return res.status(400).json({ success: false, message: "Google sign-in ran out of time. Try again." });
        }
        // Already done (this page opened twice)
        if (!needsLogin(req.store)) return res.status(200).json({ success: true, data: { step: req.store.onboarding_step } });
        await ensureMembership(await accountForGoogle(note.google), req.store);
        return res.status(200).json({ success: true, data: { step: req.store.onboarding_step } });
    } catch (error) {
        console.error("Google setup error:", error.message);
        return res.status(500).json({ success: false, message: "Google sign-in didn't work. Try again, or use your email." });
    }
};

// Sends the user back to the store's customer login with an error to
// show, keeping ?redirect= so a retry still lands on the right page
const redirectToLogin = async (req, res, error) => {
    if (isSetup(req)) return googleSetupFailed(req, res, error);
    const { storeId, redirectPath } = readState(req);
    const store = storeId ? await Store.findByPk(storeId).catch(() => null) : null;
    const params = new URLSearchParams({ error });
    if (redirectPath) params.set("redirect", redirectPath);
    return res.redirect(`${storeBaseUrl(store)}/store/login?${params.toString()}`);
};

const googleCallback = async (req, res) => {
    try {
        if (isSetup(req)) return await googleSetupCallback(req, res);

        const { storeId, redirectPath, remember } = readState(req);

        const store = storeId ? await Store.findByPk(storeId) : null;
        if (!store) {
            return redirectToLogin(req, res, "invalid_store");
        }

        const account = await accountForGoogle(googlePerson(req.user));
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

module.exports = { googleCallback, redirectToLogin, googleSetupLink, finishGoogleSetup };

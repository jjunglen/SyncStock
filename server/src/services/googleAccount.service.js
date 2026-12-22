const { sequelize, Account } = require("../models/index.js");

// The SyncStock account for someone Google has just signed in
// ({ id, email, name, avatar }): theirs if they have one, else a new one
const accountForGoogle = async ({ id, email, name, avatar = null }) => {
    // Any capitalization — Google sends emails lowercase, but accounts
    // can be stored as typed (e.g. imported from LabSync)
    const account = await Account.findOne({
        where: sequelize.where(sequelize.fn("lower", sequelize.col("email")), email.toLowerCase()),
    });
    if (!account) {
        return Account.create({ email, full_name: name, avatar_url: avatar, auth_id: id, email_verified: true });
    }

    // Imported Google accounts carry a placeholder id ("labsync:…")
    // until their first Google sign-in here
    const placeholderId = account.auth_id?.startsWith("labsync:");
    if (!account.email_verified) {
        // Google has confirmed this email — counts as verifying it
        await account.update({
            email_verified: true,
            auth_id: placeholderId ? id : account.auth_id || id,
            avatar_url: account.avatar_url || avatar,
        });
    } else if (!account.auth_id || placeholderId) {
        // Existing email/password account signing in with Google
        await account.update({ auth_id: id, avatar_url: account.avatar_url || avatar });
    }
    return account;
};

module.exports = { accountForGoogle };

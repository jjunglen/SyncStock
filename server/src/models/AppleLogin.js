const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database.js");

// Apple's refresh token for a shopper who signed in with Apple in the phone
// app, encrypted. Its only use: ending the sign-in at Apple when they delete
// their account, which Apple requires (services/appleLogin.service.js).
const AppleLogin = sequelize.define(
  "AppleLogin",
  {
    account_id: { type: DataTypes.UUID, primaryKey: true },
    refresh_token: { type: DataTypes.TEXT, allowNull: false },
  },
  { tableName: "apple_logins", underscored: true, timestamps: true, createdAt: "created_at", updatedAt: "updated_at" },
);

module.exports = AppleLogin;

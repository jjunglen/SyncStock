const { Sequelize } = require("sequelize");
require("dotenv").config();

// Create new sequelize instance using the DATABASEURL
const sequelize = new Sequelize(process.env.DATABASE_URL, {
  dialect: "postgres",
  dialectOptions: {
    ssl: {
      // supabase requires ssl
      require: true,
      rejectUnauthorized: false,
    },
    // Keeps idle connections from being silently dropped on the way
    // to Supabase
    keepAlive: true,
  },
  // Opening a connection takes up to a second or more, so the live server
  // always keeps some open (a shopper after a quiet spell used to wait for
  // a new one). Five: opening the app asks for about that much at once. Extra ones close when idle. Elsewhere none are kept, so
  // scripts can finish. A query that hits a dropped connection is retried
  // on a fresh one instead of failing (which used to look like "logged out")
  pool: {
    max: 10,
    min: process.env.NODE_ENV === "production" ? 5 : 0,
    idle: 10000,
    acquire: 30000,
    evict: 10000,
  },
  retry: {
    max: 3,
    match: [
      /ConnectionError/,
      /SequelizeConnection/,
      /Connection terminated/,
      /ECONNRESET/,
      /ETIMEDOUT/,
      /EPIPE/,
    ],
  },
  logging: false,
});

// Checks quiet connections every 10 seconds, so the network doesn't drop
// them and a dead one is noticed (the system's default is 2 hours)
sequelize.addHook("afterConnect", (connection) => {
  connection?.connection?.stream?.setKeepAlive?.(true, 10000);
});

// connection testing
const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log("Supabase PostgreSQL connect successfully");
  } catch (error) {
    console.error("Database failed connection:", error.message);
    process.exit(1);
  }
};

module.exports = { sequelize, connectDB };
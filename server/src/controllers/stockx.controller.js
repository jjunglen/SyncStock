const { searchStockX } = require("../services/stockx.service.js");
const { withStorePhotos } = require("../services/stockxImages.service.js");
const { lookFor } = require("../services/shoeFinder.service.js");
const { noStockx } = require("../middleware/inApp.middleware.js");
const fetch = require("node-fetch");

const getAuthUrl = (req, res) => {
  const params = new URLSearchParams({
    client_id: process.env.STOCKX_CLIENT_ID,
    redirect_uri: `${process.env.BACKEND_URL}/api/stockx/callback`,
    response_type: "code",
    scope: "offline_access",
    audience: "gateway.stockx.com",
  });

  res.redirect(`https://accounts.stockx.com/authorize?${params.toString()}`);
};

const handleOAuthCallback = async (req, res) => {
  const { code } = req.query;

  if (!code) {
    return res.status(400).send("<h2>Error - missing code from StockX</h2>");
  }

  try {
    const response = await fetch("https://accounts.stockx.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: process.env.STOCKX_CLIENT_ID,
        client_secret: process.env.STOCKX_CLIENT_SECRET,
        code,
        redirect_uri: `${process.env.BACKEND_URL}/api/stockx/callback`,
      }),
    });

    const data = await response.json();

    if (data.refresh_token) {
      res.send(`
        <html>
        <body style="font-family: monospace; padding: 40px; background: #0a0a0a; color: white;">
          <h2 style="color: #2dd4bf;">StockX OAuth Success</h2>
          <p>Copy this refresh token and add it to your env vars as <strong>STOCKX_REFRESH_TOKEN</strong>:</p>
          <div style="background: #111; border: 1px solid #27272a; padding: 16px; border-radius: 8px; margin: 16px 0; word-break: break-all;">
            ${data.refresh_token}
          </div>
        </body>
        </html>
      `);
    } else {
      res.send(`
        <html>
        <body style="font-family: monospace; padding: 40px; background: #0a0a0a; color: white;">
          <h2 style="color: #ef4444;">StockX OAuth Failed</h2>
          <pre style="background: #111; padding: 16px; border-radius: 8px;">${JSON.stringify(data, null, 2)}</pre>
        </body>
        </html>
      `);
    }
  } catch (error) {
    console.error("StockX OAuth callback error:", error.message);
    res.status(500).send("<h2>Server error — check the server logs</h2>");
  }
};

// The app's answer: shoes this store has had and our photo catalog, in the
// shape the sell form and the alerts page read StockX's in
const TYPES = { sneakers: "sneakers", clothing: "apparel", trading_cards: "trading cards" };
const ownShoes = async (store, q) =>
  store
    ? (await lookFor(store, q, { noStockx: true })).items.map((i) => ({
        productId: `own-${i.sku || i.name}`,
        title: i.name,
        brand: i.brand,
        styleId: i.sku || null,
        productType: TYPES[i.category] || i.category,
        image_url: i.image,
      }))
    : [];

const STOCKX_VARS = ["STOCKX_CLIENT_ID", "STOCKX_CLIENT_SECRET", "STOCKX_API_KEY", "STOCKX_REFRESH_TOKEN"];

const searchCatalog = async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();

    if (q.length < 2 || q.length > 80) {
      return res
        .status(400)
        .json({ success: false, message: "Search for 2 to 80 characters" });
    }
    if (noStockx(req)) return res.status(200).json({ success: true, data: await ownShoes(req.store, q) });
    if (STOCKX_VARS.some((name) => !process.env[name])) {
      return res
        .status(503)
        .json({ success: false, message: "StockX search isn't set up yet" });
    }

    // StockX photos are shared by every store; the store's own photos
    // only fill gaps for its own shoppers
    const results = await withStorePhotos(await searchStockX(q), req.store);

    return res.status(200).json({ success: true, data: results });
  } catch (error) {
    console.error("Stockx search error:", error.message);
    return res.status(500).json({ success: false, message: "Search failed" });
  }
};

module.exports = { searchCatalog, handleOAuthCallback, getAuthUrl };

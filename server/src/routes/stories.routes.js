const express = require("express");
const router = express.Router();
const { Store } = require("../models/index.js");
const { verifyStoriesToken } = require("../utils/jwt.js");
const { publicLimiter } = require("../middleware/rateLimit.middleware.js");
const { escapeHtml } = require("../services/emailLayout.js");
const {
  findNewArrivals,
  findBatch,
  renderAll,
  storyImage,
  storyThumb,
  buildZip,
  fileName,
} = require("../services/stories.service.js");

// The links in the daily Instagram stories email (stories.service.js), and
// the batches picked on the merchant's Stories page (link.product_ids).
// The token names the store and the time window; the stories are
// re-made from the current catalog, so sold-out items drop off.
router.use(publicLimiter);

// The page's list is kept for its pictures and zip: each picture used to
// look the whole list up again, and a pair selling in between moved the
// numbers. Opening the page always makes a fresh list.
const LIST_MS = 15 * 60 * 1000;
const LISTS_MAX = 50;
const lists = new Map(); // token → { at, found: Promise<{ store, items } | null> }

const findList = async (link) => {
  const store = await Store.findByPk(link.store_id);
  if (!store) return null;
  if (link.product_ids) return { store, picked: true, items: await findBatch(store, link.product_ids) };
  return { store, items: await findNewArrivals(store, new Date(link.from), new Date(link.to)) };
};

const load = async (req, res, { fresh = false } = {}) => {
  const { token } = req.params;
  const link = verifyStoriesToken(token);
  let kept = lists.get(token);
  if (link && (fresh || !kept || Date.now() - kept.at > LIST_MS)) {
    kept = { at: Date.now(), found: findList(link) };
    lists.delete(token);
    if (lists.size >= LISTS_MAX) lists.delete(lists.keys().next().value);
    lists.set(token, kept);
    // A failed lookup isn't kept
    kept.found.catch(() => lists.get(token) === kept && lists.delete(token));
  }
  const found = link ? await kept.found : null;
  if (!found) {
    res.status(404).type("text").send("This link has expired. Stories links last 7 days.");
    return null;
  }
  return found;
};

// GET /api/stories/:token/zip
router.get("/:token/zip", async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    const images = await renderAll(found.store, found.items);
    const zip = await buildZip(found.items, images);
    res.set("Content-Type", "application/zip");
    res.set("Content-Disposition", 'attachment; filename="instagram-stories.zip"');
    return res.send(zip);
  } catch (error) {
    console.error("Stories zip error:", error.message);
    return res.status(500).type("text").send("Couldn't make the zip. Try again in a minute.");
  }
});

// GET /api/stories/:token/:n.jpg — one story, by its number in the list.
// ?small=1: the little copy the page shows
router.get("/:token/:n.jpg", async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    const item = found.items[Number(req.params.n) - 1];
    if (!item) return res.status(404).type("text").send("Not found");
    const full = await storyImage(found.store, item);
    const jpg = req.query.small ? await storyThumb(full) : full;
    res.set("Content-Type", "image/jpeg");
    res.set("Cache-Control", "private, max-age=3600");
    return res.send(jpg);
  } catch (error) {
    console.error("Story image error:", error.message);
    return res.status(500).type("text").send("Couldn't make this story");
  }
});

// GET /api/stories/:token — the posting page, one story at a time. On an
// iPhone the pictures are saved to Photos once, then each story copies its
// link and opens Instagram's story camera (instagram://story-camera),
// which skips Instagram's Reel/Post/Story/Message screen; that screen
// stayed open over this page after posting. Coming back, the page asks
// "Did you post it?" and moves on. Instagram doesn't document that
// address, so the phone's share menu stays as another way (and the only
// one on Android). The merchant pastes the link into a link sticker
// (Instagram doesn't let other apps add one).
router.get("/:token", async (req, res) => {
  try {
    const found = await load(req, res, { fresh: true });
    if (!found) return;
    const { store, items, picked } = found;
    const what = picked ? "" : "new arrival ";
    // Starts on the pictures now, so "Save all" has less to wait for
    renderAll(store, items).catch(() => {});
    const base = `${process.env.BACKEND_URL}/api/stories/${encodeURIComponent(req.params.token)}`;
    const cards = items
      .map((item, i) => {
        const n = i + 1;
        const details = [item.size, item.price].filter(Boolean).join(" · ");
        return `
        <li data-id="${escapeHtml(item.product_id)}" data-n="${n}" data-file="${escapeHtml(fileName(item, i))}" data-link="${escapeHtml(item.url)}" data-name="${escapeHtml(item.name)}" data-details="${escapeHtml(details)}">
          <img src="${base}/${n}.jpg?small=1" alt="" width="84" height="149" loading="lazy" />
          <div class="info">
            <b>${escapeHtml(item.name)}</b>
            <span>${escapeHtml(details)}</span>
            <p class="done" hidden>✓ Posted <button type="button" class="undo">Undo</button></p>
            <div class="row">
              <button type="button" class="pick" aria-label="Post ${escapeHtml(item.name)}">Post this one</button>
              <button type="button" class="copy" aria-label="Copy the link for ${escapeHtml(item.name)}">Copy link</button>
            </div>
          </div>
        </li>`;
      })
      .join("");

    res.set("Content-Type", "text/html; charset=utf-8");
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>${picked ? "Your stories" : "New arrival stories"} · ${escapeHtml(store.name)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0a0a0a; color: #fafafa; font: 15px/1.5 -apple-system, system-ui, sans-serif; }
  main { max-width: 960px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  p { color: #a1a1a1; margin: 0 0 16px; }
  button, .actions a { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; font: inherit; font-weight: 600; min-height: 44px; padding: 10px 16px; border-radius: 10px; border: 1px solid #333; background: #161616; color: #fafafa; text-decoration: none; cursor: pointer; }
  button:focus-visible, a:focus-visible { outline: 2px solid #fdba74; outline-offset: 2px; }
  button:disabled { opacity: .55; cursor: default; }
  ol.steps { margin: 0 0 20px; padding: 16px 16px 16px 36px; border: 1px solid #262626; border-radius: 12px; background: #111; }
  .steps li { margin: 2px 0; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: 12px; }
  .list li { display: flex; gap: 14px; padding: 12px; border: 1px solid #262626; border-radius: 12px; background: #111; }
  .list img { flex: none; width: 84px; height: 149px; object-fit: cover; border-radius: 8px; background: #161616; }
  .info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
  .info b { line-height: 1.35; }
  .info span { color: #a1a1a1; font-size: 14px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 10px; }
  .row button { padding: 10px 14px; font-size: 14px; }
  .main { background: #fafafa; color: #0a0a0a; border-color: #fafafa; }
  .back { display: inline-flex; align-items: center; min-height: 44px; color: #a1a1a1; }
  h2 { font-size: 17px; margin: 0 0 4px; }
  .box { border: 1px solid #262626; border-radius: 16px; background: #111; padding: 16px; margin: 0 0 16px; }
  .box p { font-size: 14px; }
  .now { max-width: 460px; margin: 0 auto 28px; text-align: center; }
  .now h2 { text-wrap: balance; overflow-wrap: anywhere; }
  .now > button, .ask button { width: 100%; margin-top: 10px; min-height: 50px; }
  .now img { display: block; width: min(58%, 210px); aspect-ratio: 9 / 16; object-fit: cover; margin: 0 auto 14px; border-radius: 12px; background: #161616; }
  .now p { margin: 0 0 8px; }
  .bars { display: flex; gap: 3px; margin: 12px 0 16px; }
  .bars i { flex: 1; min-width: 1px; height: 4px; border-radius: 2px; background: #333; }
  .bars .d { background: #fdba74; }
  .ask { border: 1px solid #262626; border-radius: 16px; background: #0a0a0a; padding: 16px; margin-top: 12px; }
  .is-now { outline: 2px solid #fdba74; }
  [hidden] { display: none !important; }
  .done { margin: 4px 0 0; color: #4ade80; font-weight: 600; }
  .undo { min-height: 0; padding: 8px; border: 0; background: none; color: #a1a1a1; font-weight: 400; text-decoration: underline; }
  .is-done img { opacity: .5; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  #status:empty { display: none; }
  .now #how { margin: 14px 0 0; }
  #status { font-size: 14px; margin-top: 10px; color: #a1a1a1; }
  #toast { position: fixed; left: 16px; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); max-width: 420px; margin: 0 auto; padding: 12px 16px; border-radius: 12px; background: #14532d; color: #fff; text-align: center; font-weight: 600; }
</style>
</head>
<body>
<main>
  <a class="back" href="${escapeHtml(String(process.env.FRONTEND_URL || "").replace(/\/$/, ""))}/stories">← Back to Stories</a>
  <h1>${items.length} ${what}${items.length === 1 ? "story" : "stories"}</h1>
  <p id="count">${escapeHtml(store.name)}</p>
  ${
    items.length
      ? `<section class="box" id="save-box">
    <h2 id="save-title">Save the pictures first</h2>
    <p id="save-text">Instagram opens on your Photos, so save them all once.</p>
    <div class="actions">
      <button type="button" id="save-all">Save all to Photos</button>
      <a href="${base}/zip">Download zip</a>
    </div>
    <div id="status" role="status"></div>
  </section>
  <section class="box now" id="now" aria-live="polite">
    <h2 id="now-title"></h2>
    <div class="bars" id="bars" aria-hidden="true"></div>
    <div id="now-item">
      <img id="now-img" alt="" />
      <h2 id="now-name"></h2>
      <p id="now-details"></p>
    </div>
    <button type="button" class="main" id="go"></button>
    <button type="button" id="other"></button>
    <button type="button" id="skip">Skip this one</button>
    <div class="ask" id="ask" hidden>
      <h2>Did you post it?</h2>
      <button type="button" class="main" id="yes">Yes, next story</button>
      <button type="button" id="no">Not yet</button>
    </div>
    <p id="how"></p>
  </section>
  <h2>All stories</h2>
  <ul class="list">${cards}</ul>`
      : `<p>These items have all sold out.</p>`
  }
</main>
<div id="toast" role="status" hidden></div>
<script>
  const base = ${JSON.stringify(base)};
  const $ = (id) => document.getElementById(id);
  const rows = [...document.querySelectorAll(".list li")];
  let toastTimer;
  const toast = (text) => {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 4000);
  };

  // An iPad says it's a Mac, but has a touch screen
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const canShare = (() => {
    try { return !!navigator.canShare && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }); }
    catch { return false; }
  })();
  // How the main button posts: Instagram's story camera on an iPhone, the
  // share menu on other phones, a download on a computer
  const way = isApple ? "camera" : canShare && navigator.maxTouchPoints > 0 ? "share" : "download";

  // What's been posted, remembered on this phone. A picked batch keeps its
  // own list: the merchant may be posting an item again on purpose.
  const KEY = "syncstock-posted" + ${JSON.stringify(picked ? `-${req.params.token.slice(-12).replace(/[^\w-]/g, "")}` : "")};
  let posted = new Set();
  try { posted = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch {}
  const isPosted = (row) => posted.has(row.dataset.id);

  // The story on screen. One posted earlier only shows when it's picked.
  let at = Math.max(rows.findIndex((row) => !isPosted(row)), 0);
  let asking = false;
  let allDone = rows.length > 0 && rows.every(isPosted);
  // Instagram can push this page out of memory: come back to the same question
  const ASK = "syncstock-asking";
  try {
    const was = rows.findIndex((row) => row.dataset.id === sessionStorage.getItem(ASK));
    if (was >= 0) { at = was; asking = true; allDone = false; }
  } catch {}
  const setAsking = (is) => {
    asking = is;
    try { is ? sessionStorage.setItem(ASK, rows[at].dataset.id) : sessionStorage.removeItem(ASK); } catch {}
  };

  const show = () => {
    if (!rows.length) return;
    const done = rows.filter(isPosted).length;
    rows.forEach((row, i) => {
      const is = isPosted(row);
      row.classList.toggle("is-done", is);
      row.classList.toggle("is-now", i === at && !allDone);
      row.querySelector(".done").hidden = !is;
      row.querySelector(".pick").textContent = is ? "Post again" : "Post this one";
    });
    $("count").textContent = done ? done + " posted, " + (rows.length - done) + " left" : ${JSON.stringify(store.name).replace(/</g, "\\u003c")};
    $("bars").innerHTML = rows.map((row) => '<i class="' + (isPosted(row) ? "d" : "") + '"></i>').join("");
    $("now-item").hidden = $("how").hidden = allDone;
    $("ask").hidden = allDone || !asking;
    $("go").hidden = $("skip").hidden = allDone || asking;
    $("other").hidden = allDone || asking || way !== "camera" || !canShare;
    if (allDone) return ($("now-title").textContent = "All done");
    const row = rows[at];
    $("now-title").textContent = "Story " + (at + 1) + " of " + rows.length;
    const src = base + "/" + row.dataset.n + ".jpg?small=1";
    if ($("now-img").getAttribute("src") !== src) $("now-img").src = src;
    $("now-name").textContent = row.dataset.name;
    $("now-details").textContent = row.dataset.details;
    getFile(row).catch(() => {}); // the share menu needs it in hand
  };
  const mark = (row, is) => {
    posted.delete(row.dataset.id);
    if (is) posted.add(row.dataset.id);
    try { localStorage.setItem(KEY, JSON.stringify([...posted].slice(-500))); } catch {}
  };
  // On to the next one not posted, going round to any skipped earlier
  const next = () => {
    setAsking(false);
    const order = rows.map((_, k) => (at + 1 + k) % rows.length);
    const to = order.find((k) => !isPosted(rows[k]));
    allDone = to === undefined;
    if (!allDone) at = to;
    show();
  };

  // The full pictures are fetched ahead: the share menu only opens
  // straight from a tap, with no wait in between
  const files = new Map(); // row → File, once it's here
  const getting = new Map();
  const getFile = (row) => {
    if (!getting.has(row)) {
      getting.set(row, fetch(base + "/" + row.dataset.n + ".jpg")
        .then((r) => { if (!r.ok) throw new Error("picture " + r.status); return r.blob(); })
        .then((blob) => { const f = new File([blob], row.dataset.file, { type: "image/jpeg" }); files.set(row, f); return f; })
        .catch((e) => { getting.delete(row); throw e; }));
    }
    return getting.get(row);
  };

  // Resolves true when the link is on the clipboard
  const copyLink = (row) => {
    try { return navigator.clipboard.writeText(row.dataset.link).then(() => true, () => false); }
    catch { return Promise.resolve(false); }
  };

  const openCamera = async () => {
    const row = rows[at];
    // The copy starts inside the tap, or the phone refuses it
    const copied = await Promise.race([copyLink(row), new Promise((r) => setTimeout(() => r(false), 800))]);
    toast(copied ? "Link copied. Paste it into a Link sticker." : "Link not copied. Use Copy link in the list below.");
    setAsking(true);
    show();
    location.href = "instagram://story-camera";
  };

  const share = async () => {
    const row = rows[at];
    const file = files.get(row);
    if (!file) {
      toast("Getting it ready…");
      return getFile(row).then(() => toast("Ready. Tap again."), () => toast("Couldn't get this picture. Try again."));
    }
    // Both start inside the tap, or the phone refuses them
    const copying = copyLink(row);
    const sharing = navigator.share({ files: [file] });
    copying.then((ok) => toast(ok ? "Link copied. Paste it into a Link sticker." : "Link not copied. Use Copy link in the list below."));
    try {
      await sharing;
      setAsking(true);
      show();
    } catch (e) {
      if (!e || e.name !== "AbortError") toast("Couldn't open the share menu. Try again.");
    }
  };

  const download = async () => {
    const row = rows[at];
    const copying = copyLink(row);
    const file = await getFile(row).catch(() => null);
    if (!file) return toast("Couldn't get this picture. Try again.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast((await copying) ? "Downloaded, and the link is copied" : "Downloaded. Use Copy link in the list below.");
    setAsking(true);
    show();
  };

  if (rows.length) {
    $("go").textContent = { camera: "Copy link and open Instagram", share: "Copy link and share", download: "Download and copy link" }[way];
    $("other").textContent = "Use the share menu instead";
    $("how").textContent = {
      camera: "In Instagram: pick the picture, add a Link sticker, paste, and post. Then tap the small arrow at the top left to come back.",
      share: "Pick Instagram, then Story. Add a Link sticker, paste, and post.",
      download: "Add the picture to your Instagram story, then a Link sticker, and paste. It's easier on your phone.",
    }[way];
    if (way !== "camera") {
      $("save-title").textContent = way === "share" ? "Save them all" : "Download them all";
      $("save-text").textContent = way === "share" ? "A backup, if posting from here doesn't work." : "Every picture at once, with a list of the links.";
      if (way === "download") $("save-all").hidden = true;
    }
    $("go").addEventListener("click", { camera: openCamera, share, download }[way]);
    $("other").addEventListener("click", share);
    $("skip").addEventListener("click", () => {
      const left = rows.filter((row) => !isPosted(row)).length;
      if (left <= 1) return toast("This is the last one");
      next();
    });
    $("yes").addEventListener("click", () => { mark(rows[at], true); next(); });
    $("no").addEventListener("click", () => { setAsking(false); show(); });
    rows.forEach((row, i) => {
      row.querySelector(".pick").addEventListener("click", () => {
        at = i;
        allDone = false;
        setAsking(false);
        show();
        $("now").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      row.querySelector(".undo").addEventListener("click", () => {
        mark(row, false);
        if (allDone) { allDone = false; at = i; }
        show();
      });
      row.querySelector(".copy").addEventListener("click", async () => {
        if (await copyLink(row)) toast("Link copied");
        else window.prompt("Copy this link", row.dataset.link);
      });
    });
    show();

    const status = $("status");
    $("save-all").addEventListener("click", async () => {
      // The first tap may only get them ready (see getFile)
      if (files.size < rows.length) status.textContent = "Getting " + rows.length + " stories ready…";
      try {
        const all = [];
        for (let i = 0; i < rows.length; i += 4) all.push(...(await Promise.all(rows.slice(i, i + 4).map(getFile))));
        if (navigator.canShare && navigator.canShare({ files: all })) {
          status.textContent = "Choose \\"Save Images\\".";
          await navigator.share({ files: all });
        } else {
          status.textContent = "This browser can't save them all at once, so the zip is downloading instead.";
          location.href = base + "/zip";
        }
      } catch (e) {
        if (e && e.name === "NotAllowedError") status.textContent = "Ready. Tap Save all to Photos again.";
        else status.textContent = e && e.name === "AbortError" ? "" : "Couldn't save them all. Try Download zip.";
      }
    });
  }
</script>
</body>
</html>`);
  } catch (error) {
    console.error("Stories page error:", error.message);
    return res.status(500).type("text").send("Couldn't load these stories. Try again in a minute.");
  }
});

module.exports = router;

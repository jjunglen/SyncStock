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

// GET /api/stories/:token — the posting page. "Post this one" copies the
// item's link and opens the phone's share menu with its picture; the
// merchant picks Instagram and pastes the link into a link sticker
// (Instagram doesn't let other apps add one). Also saves them all.
//
// Instagram leaves its Reel/Post/Story/Message menu open over this page.
// It isn't ours to close, but the phone puts it away when the page under it
// reloads: so on the way back from Instagram the page reloads itself, marks
// the story posted and shows the next one.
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
        <li data-id="${escapeHtml(item.product_id)}" data-n="${n}" data-file="${escapeHtml(fileName(item, i))}" data-link="${escapeHtml(item.url)}">
          <img src="${base}/${n}.jpg?small=1" alt="" width="84" height="149" loading="lazy" />
          <div class="info">
            <b>${escapeHtml(item.name)}</b>
            <span>${escapeHtml(details)}</span>
            <p class="done" hidden>✓ Posted <button type="button" class="undo">Undo</button></p>
            <div class="row">
              <button type="button" class="post" aria-label="Post ${escapeHtml(item.name)}">Post this one</button>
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
  .back { display: inline-flex; align-items: center; min-height: 44px; color: #a1a1a1; }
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
  .post { background: #fafafa; color: #0a0a0a; border-color: #fafafa; }
  .done { margin: 4px 0 0; color: #4ade80; font-weight: 600; }
  .undo { min-height: 0; padding: 8px; border: 0; background: none; color: #a1a1a1; font-weight: 400; text-decoration: underline; }
  .is-done img { opacity: .5; }
  .is-done .post { background: #161616; color: #fafafa; border-color: #333; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  #status { min-height: 1.5em; font-size: 14px; margin: 8px 0 20px; color: #a1a1a1; }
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
      ? `<ol class="steps">
    <li>Tap <b>Post this one</b>. The item's link is copied for you.</li>
    <li>Pick <b>Instagram</b>, then Story.</li>
    <li>Add a <b>Link</b> sticker, paste, and post.</li>
    <li>Tap <b>◀ Safari</b> at the top left to come back for the next one.</li>
  </ol>
  <div class="actions">
    <button type="button" id="save-all">Save all to Photos</button>
    <a href="${base}/zip">Download zip</a>
  </div>
  <div id="status" role="status">A backup, if posting from here doesn't work.</div>
  <ul class="list">${cards}</ul>`
      : `<p>These items have all sold out.</p>`
  }
</main>
<div id="toast" role="status" hidden></div>
<script>
  const base = ${JSON.stringify(base)};
  const status = document.getElementById("status");
  const rows = [...document.querySelectorAll(".list li")];
  const toastEl = document.getElementById("toast");
  let toastTimer;
  const toast = (text) => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), 4000);
  };

  // What's been posted, remembered on this phone. A picked batch keeps its
  // own list: the merchant may be posting an item again on purpose.
  const KEY = "syncstock-posted" + ${JSON.stringify(picked ? `-${req.params.token.slice(-12).replace(/[^\w-]/g, "")}` : "")};
  let posted = new Set();
  try { posted = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch {}
  const show = () => {
    let done = 0;
    rows.forEach((row) => {
      const is = posted.has(row.dataset.id);
      if (is) done++;
      row.classList.toggle("is-done", is);
      row.querySelector(".done").hidden = !is;
      const post = row.querySelector(".post");
      if (!post.disabled) post.textContent = is ? "Post again" : canShare ? "Post this one" : "Download and copy link";
    });
    if (done) document.getElementById("count").textContent = done + " posted, " + (rows.length - done) + " left";
    else document.getElementById("count").textContent = ${JSON.stringify(store.name).replace(/</g, "\\u003c")};
  };
  const mark = (row, is) => {
    posted.delete(row.dataset.id);
    if (is) posted.add(row.dataset.id);
    try { localStorage.setItem(KEY, JSON.stringify([...posted].slice(-500))); } catch {}
    show();
  };

  // The story being posted, kept through the reload on the way back
  const SHARING = "syncstock-sharing";
  const sharing = {
    get: () => { try { return sessionStorage.getItem(SHARING); } catch { return null; } },
    set: (id) => { try { id ? sessionStorage.setItem(SHARING, id) : sessionStorage.removeItem(SHARING); } catch {} },
  };
  // Away long enough to have posted, with the menu still open: reload
  const AWAY_MS = 4000;
  let leftAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leftAt = Date.now();
    else if (leftAt && sharing.get() && Date.now() - leftAt >= AWAY_MS) location.reload();
  });

  const canShare = (() => {
    try { return !!navigator.canShare && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }); }
    catch { return false; }
  })();

  // The full pictures are fetched as their rows come near the screen: the
  // share menu only opens straight from a tap, with no wait in between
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
  const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { seen.unobserve(e.target); getFile(e.target).catch(() => {}); }
  }), { rootMargin: "300px" });
  rows.forEach((row) => seen.observe(row));

  // Resolves true when the link is on the clipboard
  const copyLink = (row) => {
    try { return navigator.clipboard.writeText(row.dataset.link).then(() => true, () => false); }
    catch { return Promise.resolve(false); }
  };

  const post = async (row) => {
    const button = row.querySelector(".post");
    const file = files.get(row);
    if (!file) {
      button.disabled = true;
      button.textContent = "Getting it ready…";
      let ok = true;
      await getFile(row).catch(() => (ok = false));
      button.disabled = false;
      show();
      return toast(ok ? "Ready. Tap again to post." : "Couldn't get this picture. Try again.");
    }
    // Both start inside the tap, or the phone refuses them
    const copying = copyLink(row);
    if (!canShare) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return toast((await copying) ? "Downloaded, and the link is copied" : "Downloaded. Use Copy link for the link.");
    }
    const shared = navigator.share({ files: [file] });
    sharing.set(row.dataset.id);
    copying.then((ok) => toast(ok ? "Link copied. Paste it into a Link sticker." : "Link not copied. Use Copy link."));
    try {
      await shared;
      sharing.set(null);
      mark(row, true);
    } catch (e) {
      sharing.set(null);
      if (!e || e.name !== "AbortError") toast("Couldn't open the share menu. Try again.");
    }
  };

  rows.forEach((row) => {
    row.querySelector(".post").addEventListener("click", () => post(row));
    row.querySelector(".undo").addEventListener("click", () => mark(row, false));
    row.querySelector(".copy").addEventListener("click", async () => {
      if (await copyLink(row)) toast("Link copied");
      else window.prompt("Copy this link", row.dataset.link);
    });
  });
  // Back from Instagram: that one's posted (Undo is right there), and the
  // next one is on screen
  const back = rows.findIndex((row) => row.dataset.id === sharing.get());
  sharing.set(null);
  if (back >= 0) {
    mark(rows[back], true);
    toast("Marked as posted");
    const next = [...rows.slice(back + 1), ...rows.slice(0, back)].find((row) => !posted.has(row.dataset.id));
    history.scrollRestoration = "manual";
    (next || rows[back]).scrollIntoView({ block: "center" });
  }
  show();
  // On a computer there's no share menu to Instagram
  const steps = document.querySelectorAll(".steps li");
  if (steps.length && !/iPhone|iPad|Macintosh/.test(navigator.userAgent)) steps[3].textContent = "Come back here for the next one.";
  if (!canShare && steps.length) {
    steps[0].innerHTML = "Tap <b>Download and copy link</b>, or open this page on your phone to post straight from here.";
    steps[1].innerHTML = "Add the picture to your <b>Instagram</b> story.";
    steps[3].remove();
  }

  const saveAll = document.getElementById("save-all");
  if (saveAll) saveAll.addEventListener("click", async () => {
    // The first tap may only get them ready (see above)
    const ready = files.size === rows.length;
    if (!ready) status.textContent = "Getting " + rows.length + " stories ready…";
    try {
      const all = [];
      for (let i = 0; i < rows.length; i += 4) all.push(...(await Promise.all(rows.slice(i, i + 4).map(getFile))));
      if (navigator.canShare && navigator.canShare({ files: all })) {
        await navigator.share({ files: all });
        status.textContent = "Choose \\"Save Images\\" to put them in Photos.";
      } else {
        status.textContent = "This browser can't save them all at once, so the zip is downloading instead.";
        location.href = base + "/zip";
      }
    } catch (e) {
      if (e && e.name === "NotAllowedError") status.textContent = "Ready. Tap Save all to Photos again.";
      else status.textContent = e && e.name === "AbortError" ? "" : "Couldn't save them all. Try Download zip.";
    }
  });
</script>
</body>
</html>`);
  } catch (error) {
    console.error("Stories page error:", error.message);
    return res.status(500).type("text").send("Couldn't load these stories. Try again in a minute.");
  }
});

module.exports = router;

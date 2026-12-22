// What the iPhone itself would show: permission boxes, the camera, Apple's
// sign-in, the checkout page. Made up for the prototype.
const el = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (html, cls) =>
  new Promise((done) => {
    const box = el(`<div class="p-over ${cls}" role="dialog" aria-modal="true">${html}</div>`);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b) return;
      box.classList.add("p-out");
      setTimeout(() => box.remove(), 220);
      done(b.dataset.v);
    });
    document.body.append(box);
    box.querySelector("[data-v]")?.focus({ preventScroll: true });
  });

export const allow = (title, text) => show(`<div class="p-box"><b>${safe(title)}</b><p>${safe(text)}</p><div><button data-v="">Don't Allow</button><button data-v="1"><b>Allow</b></button></div></div>`, "p-center").then(Boolean);
export const signIn = (who) => show(`<div class="p-sheet"><i class="p-grab"></i><h2>${who === "apple" ? "Sign in with Apple" : "Sign in with Google"}</h2><p>${who === "apple" ? "Your iPhone shows Face ID here. You can hide your email." : "Google's own sign-in shows here."}</p><button class="p-main" data-v="1">Continue as Sam Sample</button><button data-v="">Cancel</button></div>`, "p-low").then(Boolean);
export const camera = () => show(`<div class="p-cam"><button class="p-x" data-v="">Cancel</button><p>Point at the store's QR code</p><span class="p-frame"></span><button class="p-main" data-v="https://corner-kicks.syncstock.io/">Pretend to scan Corner Kicks</button><button data-v="https://example.com/menu">Pretend to scan something else</button></div>`, "p-full");
export const page = (url) => {
  const u = new URL(url);
  const pay = /\/(checkout|cart|redirect)/.test(u.pathname);
  return show(`<div class="p-web"><header><button data-v="">Done</button><span>${safe(u.host)}</span></header><main><h2>${pay ? "The store's own checkout" : "SyncStock's page"}</h2><p>${pay ? "In the app, the store's Shopify checkout opens here. Done takes them back to exactly where they were." : `${safe(u.pathname)} opens here. Done goes back to the app.`}</p></main></div>`, "p-full p-up");
};
export const share = (text) => show(`<div class="p-sheet"><i class="p-grab"></i><h2>Share</h2><p>${safe(text)}</p><p>The iPhone's own share sheet shows here: Messages, Instagram, AirDrop.</p><button data-v="">Close</button></div>`, "p-low");

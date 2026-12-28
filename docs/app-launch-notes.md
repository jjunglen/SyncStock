# Changes to carry into the app launch

What changed on the shopper site, so the app, its App Store page and its
screenshots all match. The app opens this same site, so these arrive in it on
their own; the last section is what still needs doing by hand.

Live since 2026-12-20.

## What shoppers will notice

### Filters
- Every count rolls up or down as filters change: the total, the quick picks,
  sizes, brands, condition, models, hot deals and the "Show" button.

### Search inside a list
- Shop's lists (everything in stock, a brand, a category, hot deals) have their
  own search bar. It keeps the category and filters, and only looks through that list.

### Alerts is now where you find what isn't here
- A header at the top with one search bar: "Never miss your pair" (shoe and
  clothing stores) or "Never miss a restock" (everyone else).
- Tabs: **Find a pair**, **New for you**, **Upcoming** (stores that sell sneakers),
  **Watching**. On phones the first two read Find and New. It opens on New
  for you when something is unread.
- Find a pair shows popular here (the store's own best sellers it has none of),
  then sold out.
- Open to everyone. Setting an alert asks for an account.

- **Upcoming**: **Just released** (the last 30 days), then the next two months by month, from StockX, each one tap from an
  alert. A pair with no photo yet shows its date. The tab is hidden
  until `STOCKX_RELEASES=on` is set on the server.
- Each section has its own shape: **Next drop** (one big card), **Coming up** (a
  timeline by month), **Just released** and **Popular here** (rows to swipe),
  **Sold out** (a grid), **More to watch for** (StockX, on gray). New for you is
  grouped by day, and Watching starts with **Ready to buy**.
- An alert set from StockX also matches by style code, so it goes off even when
  a store words the name its own way.

### Closing a pop-up
- It shrinks back into the card, row or button it came from, on the site and on
  the app's own screens. Side menus slide back out. Off for people who turned
  motion down.

### Getting an alert, from anywhere
- **Home**, nothing new in a size: "Alert me for size 16", with what's still in
  stock under it.
- **A product's page**: "Not your size?" with every size. Sizes in stock open
  that pair, the rest get an alert. One line on phones, open on bigger screens.
- **A sold-out option** (a bed in King): "Tell me when it's back".
- **Search**: what's in stock first, then "Not here yet".
- **Shop**: one line, "Can't find your pair?"
- The first alert on a device offers the app. A computer shows a QR code.
  After that, a short note.

### A phone that doesn't blow up
- A pair they set an alert for: right away. More within the hour update that same
  notification without a sound.
- Anything else new in their size: once an hour at most per store, 3 sounds a day
  across every store, nothing from 10pm to 8am (their own time), then a morning
  summary. Emails follow the same timing.
- "How often" under Profile, Notifications: Right away, Hourly (the default), Once a day.
- Someone with the app gets it there, not on the website too.

### Back from the earlier design
- **Good deal** badge, next to Hot deal: a price at the market or a little under,
  never above it. Hot deal still means 10% or more under.
- Buy now from an alert records which alert led to the sale.
- Push can be turned off for a device, not only on (Profile, Notifications).
- **Clear all** notifications, after asking.
- Search engines: the store's details on its front page, and item names are real
  links.
- Trading cards: filters for sealed, raw and graded (by company), the grade on
  each card, raw or graded alerts with a lowest grade, and "You collect" under Profile.

### Account, links and safety
- **Delete my account**, or just leave one store, under Profile, Account. Apple
  requires this in the app.
- A texted or posted link to a store shows the store's own name and logo.
- Sign-up limits count per person, so a line of customers on one store's wifi
  can all sign up.

### Every type of store
- Stores that don't sell shoes or clothing shop by category (Kitchen, Lighting)
  with photos, instead of by size. No shoe wording.
- A product with several options is one card: "3 options", "Choose".
- The new design is on for every store. `?look=old` shows the earlier one.

## What each tab is for
| Tab | Job |
|---|---|
| Home | What's new in your size |
| Shop | Buy now: hot deals, everything in stock |
| Search | Look for anything |
| Alerts | Get what isn't here yet |
| Profile | Sizes, notifications, account |

## Still to check on the live site
- [ ] Look at it on a real iPhone (Safari), light and dark.
- [ ] Review where each product photo and market price comes from.
- [ ] Product photos: Shopify deletes them once a pair is removed. Keep our own
      copies, so sold-out pairs still have a photo.
- [ ] Check the top hot deal: some market prices look too high.

## The iPhone app (`mobile/`)
Built 2026-12-22, not in the App Store yet. Steps and phone checks: `mobile/README.md`.
Store text: `mobile/store/listing.md`.
- Its own screens: find, scan or type in a store, sign in, sizes, your stores, offline.
- Inside a store it's the live site, with the phone's notifications, share sheet
  and haptics. Checkout opens over the app; Done goes back to the same pair.
- Opening it: the logo turns into a window onto the page and grows to fill the
  screen (`mobile/public/reveal.js`). App only; the website never runs it.
- The first alert asks to turn on notifications.
- The store's name at the top (and "Your stores" in Profile and the menu) switches
  stores, finds a new one or scans a code. App only. The website's footer and "Add to your
  home screen" don't show in the app.

## Before the app launches
- [x] Run `node src/scripts/migrateNotifyPace.js` in `server/` before deploying. Done 2026-12-22.
- [x] `apple_logins` table added to the live database (2026-12-22).
- [ ] New App Store screenshots: Home, Alerts (Find a pair), a product page with
      "Not your size?", Shop with Hot deals.
- [ ] Lead the store listing with alerts: your size, one-off pairs, the store's
      own brand.
- [ ] "Add the app" opens the Home Screen steps today. Point it, and the QR code,
      at the App Store once the app is approved.
- [x] Push permission: asked right after the first alert is set.

## Plans with the app
- [ ] Railway: PLANS_FOR_SALE=app,pro (add scale when a store needs it).
- [ ] client/src/lib/plan.js: take `soon` off Pro and the app add-on, and "(coming soon)" off the app line.
- [ ] App Store listing on Shopify: add the new prices.
- **Other currencies:** a store's prices show in its own Shopify currency ("COP 100,000"); US dollar stores look the same as before. Part of the shared screens, so the app gets it with its next build.
- **Taps and photos:** a tap fills a button with orange from the finger, and icons glow and move; every photo after the first shows whole. Store pages have it as soon as it's live; the app's own screens (and the centered loading screen) need a new build.

## Not built yet
- **Dropping soon** is finished but held back, on the `coming-soon` branch: dated
  cards at the top of Find a pair, from the store's Coming soon list (Store
  settings). Release it by merging that branch. A page for drops that aren't in a
  store's Shopify still needs building, with a new database table.
- From the earlier design, not brought back: an alert bell on each card, one-tap
  install on Android.
- Alerts for a whole category ("Anything new in Lighting").

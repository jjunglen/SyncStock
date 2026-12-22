# Changes to carry into the app launch

What changed on the shopper site, so the app, its App Store page and its
screenshots all match. The app opens this same site, so these arrive in it on
their own; the last section is what still needs doing by hand.

Live since 2026-12-20.

## What shoppers will notice

### Filters
- Every count rolls up or down as filters change: the total, the quick picks,
  sizes, brands, condition, models, hot deals and the "Show" button.

### Alerts is now where you find what isn't here
- A header at the top with one search bar: "Never miss your pair" (shoe and
  clothing stores) or "Never miss a restock" (everyone else).
- Three tabs: **Find a pair**, **New for you**, **Watching**. It opens on New
  for you when something is unread.
- Find a pair shows popular here (the store's own best sellers it has none of),
  then sold out.
- Open to everyone. Setting an alert asks for an account.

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

### Back from the earlier design
- **Good deal** badge, next to Hot deal: a price at the market or a little under,
  never above it. Hot deal still means 10% or more under.
- Buy now from an alert records which alert led to the sale.
- Push can be turned off for a device, not only on (Alert settings).
- **Clear all** notifications, after asking.
- Search engines: the store's details on its front page, and item names are real
  links.
- Trading cards: filters for sealed, raw and graded (by company), the grade on
  each card, raw or graded alerts with a lowest grade, and "You collect" under Profile.

### Account, links and safety
- **Delete my account**, or just leave one store, at the bottom of Profile. Apple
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

## Before the app launches
- [ ] New App Store screenshots: Home, Alerts (Find a pair), a product page with
      "Not your size?", Shop with Hot deals.
- [ ] Lead the store listing with alerts: your size, one-off pairs, the store's
      own brand.
- [ ] "Add the app" opens the Home Screen steps today. Point it, and the QR code,
      at the App Store once the app is approved.
- [ ] Push permission: ask right after the first alert is set.

## Not built yet
- **Dropping soon** is finished but held back, on the `coming-soon` branch: dated
  cards at the top of Find a pair, from the store's Coming soon list (Store
  settings). Release it by merging that branch. A page for drops that aren't in a
  store's Shopify still needs building, with a new database table.
- From the earlier design, not brought back: an alert bell on each card, one-tap
  install on Android.
- Alerts for a whole category ("Anything new in Lighting").

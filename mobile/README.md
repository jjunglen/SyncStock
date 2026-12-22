# The SyncStock iPhone app

The app has its own screens for finding a store, signing in, sizes and
switching stores (`src/`). A store then opens as its live site inside the app,
so changes to the shopper site reach the app without a new version. Changes in
this folder do need one.

| Where | What |
|---|---|
| `src/App.jsx` | What shows when, and moving between stores |
| `src/screens.jsx`, `shell.css` | The screens. Colors and buttons come from `client/src/look/look.css` |
| `src/phone.js` | Everything asked of the phone |
| `../client/src/lib/native.js` | The store site's side: push, share, checkout, links |
| `../server/src/controllers/app.controller.js` | Sign-in and opening stores |
| `prototype/` | The same code on a pretend phone, with sample data |

```
npm run dev         the app's screens in a browser
npm test            store links
npm run prototype   builds docs/app-prototypes/app.html (needs prototype/data, not in the repo)
npm run ios         puts the built screens in the Xcode project (Mac only)
```

It can only be built on a Mac, so GitHub does it:
`.github/workflows/iphone-app.yml`.

## Once the D-U-N-S number is here

1. **Apple Developer**: enroll as an organization ($99 a year). Then note the
   Team ID (Membership details).
2. **Identifiers**: add the App ID `io.syncstock.app` with Push Notifications,
   Sign in with Apple and Associated Domains.
3. **Keys**: one key with Sign in with Apple and Push Notifications. The file
   downloads once; keep it safe.
4. **App Store Connect**: create the app. Users and Access → Integrations: a
   key with the Admin role, which signing needs.
5. **Firebase** (free): a project with an iOS app for `io.syncstock.app`.
   Download `GoogleService-Info.plist`, and upload the key from step 3 under
   Cloud Messaging.
6. **Google sign-in**: an iOS and a web client ID in Google Cloud.
7. Run `node scripts/set-ids.mjs --team …` and
   `--google-ios … --google-web …`, then commit.
8. **GitHub secrets**: `APPLE_TEAM_ID`, `APP_STORE_KEY` (the .p8 file's text),
   `APP_STORE_KEY_ID`, `APP_STORE_ISSUER_ID`, `FIREBASE_IOS_PLIST` (the file's
   text).
9. **Railway**: `APPLE_BUNDLE_ID=io.syncstock.app`, `APPLE_TEAM_ID`,
   `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `FIREBASE_SERVICE_ACCOUNT`,
   `GOOGLE_APP_CLIENT_IDS`.
10. GitHub → Actions → iPhone app → Run workflow, with TestFlight ticked.
11. Try it from TestFlight on a real iPhone (list below), then send it for
    review with `store/listing.md`.

## Try on a real iPhone before review

- [ ] Sign in with Apple, with Google, and with email.
- [ ] Scan a store's code, and one that isn't a store's.
- [ ] Set an alert, allow notifications, get one, tap it: the right pair opens.
- [ ] Buy now, then Done: back on the same pair.
- [ ] Close the app fully and open it: the same store and place.
- [ ] Airplane mode: it says so, and Try again works after.
- [ ] A store link in Messages opens the app.
- [ ] Swipe from the left edge goes back.
- [ ] Log out. Delete account: it leaves Settings → Apple ID → Sign in with Apple.
- [ ] Light and dark, and an iPad both ways up.

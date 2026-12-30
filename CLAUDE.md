# LDC Inventory

Equipment inventory app for LDC volunteers and Kingdom Halls. It stores everything on the
device it runs on (laptop, iPad or phone). There is no server, no account and no sync: devices
pass changes to each other as CSV files, and "Email CSV" hands the file to the device's share
sheet or mail app. LDC bins carry printed QR labels that the app scans (see "Two tiers");
items themselves have no barcodes.

- Repo: `getsumactright/ldc-inventory` (public). This folder is the git root.
- Live: https://getsumactright.github.io/ldc-inventory/
- Deploy: every push to `main` runs `.github/workflows/pages.yml`, which publishes `app/` to
  GitHub Pages. There is nothing else to deploy.

## Never commit real data

The repo is public.

- `Cedar Ravine Inventory List.xlsx` holds the real inventory and has plaintext passwords in
  cells B3 and D3. It is git-ignored (`*.xlsx`). Never commit it, quote those cells, or copy
  its rows into the repo.
- `app/sample/Sample Inventory List.csv` is made-up data on purpose. Do not replace it with the
  real list.
- `design/` (superseded August mockups) is git-ignored too.
- The Stitch screenshots in `.stitch/designs/` show the real hall name and item names. The owner
  chose to publish them; they contain no serial numbers, address or passwords.

## Phone apps (Capacitor, 2026-12-14)

The same `app/` files also ship as iPhone and Android apps, wrapped with Capacitor 9
(`capacitor.config.json`, `ios/`, `android/`). App id `com.wecanbuildthat.ldcinventory`, name
"LDC Inventory", Apple team K5R9MRG5LS. The owner chose private distribution: an unlisted App
Store app for iPhones (TestFlight meanwhile) and Google Play closed testing for Android.

- After any change in `app/`, run `npx cap sync` so both projects get the new files.
- iOS uses Swift Package Manager (no CocoaPods). Build: open `ios/App/App.xcodeproj` in Xcode,
  or `xcodebuild -project ios/App/App.xcodeproj -scheme App`.
- Android needs Android Studio (JDK and SDK); none is installed on this Mac yet.
- In the apps (`native` in `js/ui.js`), CSV files and bin labels go out through the phone's
  share sheet (`@capacitor/share` + `@capacitor/filesystem`); labels become letter-size PNGs
  because a phone app cannot use the browser's print. QR codes always carry the public site's
  address (`SITE`), so labels printed anywhere match.
- `app/privacy.html` is the privacy policy page the App Store listing links to.
- Icons are generated from `assets/icon-only.png` with `npx @capacitor/assets generate`.
- TestFlight: App Store Connect app record created by the owner 2026-12-14; first upload
  **1.0 (2612141857)** the same day; then **1.0 (2612280459)** on 2026-12-28 UTC (item photo on the
  Add item form, compact photo row with full-screen view, Make / Model # / Serial # labels); then
  **1.0 (2612280519)** the same day (Add item beside the search box on the take-out list); then **1.0 (2612301539)** on 2026-12-30 (backup ZIP and restore). Each upload needs a higher build number (a UTC stamp,
  `date -u +%y%m%d%H%M`). After `npx cap sync ios`:
  `xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath <dir>/LDC-<build>.xcarchive CURRENT_PROJECT_VERSION=<build> -allowProvisioningUpdates archive`,
  then `xcodebuild -exportArchive -archivePath <that archive> -exportOptionsPlist ios/ExportOptions-TestFlight.plist -exportPath <dir> -allowProvisioningUpdates`
  (this uploads; needs Xcode signed in to the team).

## Two tiers: Project inventory and LDC inventory (2026-12-14)

The app always opens on `#/start`, which asks which side to work in (the client's rule: never
skip it, except that a scanned bin link opens its bin).

- **Project inventory** is a Kingdom Hall's own equipment: a `halls` record with `kind: 'hall'`
  (older records have no `kind` and count as halls). A device can keep several; `#/halls`
  picks one, and is skipped when there is only one.
- **LDC inventory** is the team's own tools: one `halls` record with `kind: 'ldc'` and code
  `LDC`, so its item numbers are `LDC-0001`. Set it up once and share it to other devices by
  CSV, so every device has the same bin ids; two separately set-up LDC sides do not merge.
- LDC storage is `rooms` records: `kind: 'place'` (a Connex) holds `kind: 'bin'` records
  (`parentId`, `tag` like `BIN-014`). Items sit in a bin or directly in a place.
- An LDC thing taken out to a Kingdom Hall project carries `toHallId` on its movement; that
  hall's home shows how many LDC things are there (`ldcAt`).
- Custom details: `extra` on items and bins, `[[label, value], …]`, JSON in one CSV column.
- Bin labels (`#/labels/…`) print a QR code of the bin's URL (`…#/bin/<id>`). Scanning happens
  in the app (`#/scan`): `BarcodeDetector` where the browser has it, else `js/vendor/jsQR.js`,
  loaded only on that screen. On iPhone, scanning a label with the Camera app opens Safari,
  which cannot see the installed app's data, so volunteers must use Scan inside the app.
- The `projects` store (a job you check everything came back from) is shown as "Jobs" to avoid
  clashing with "Project inventory". Code names are unchanged.
- Each side exports its own CSV, because exports cover the open workspace only.

## Layout

```
app/                  the whole app, plain HTML/CSS/ES modules, no build step; two vendored QR libraries in js/vendor/
  index.html          shell; loads styles.css and js/ui.js
  js/db.js            IndexedDB wrapper (database "ldc-inventory")
  js/csv.js           CSV reader and writer
  js/model.js         data, status logic, CSV export/import, spreadsheet import
  js/backup.js        backup ZIP (CSV + photos/ + report.html + backup.json): writer, reader, restore
  js/ui.js            hash router and every screen
  sw.js               service worker (network first, cache fallback) for offline use
  sample/             made-up sample list used by the setup screen
.stitch/DESIGN.md     design brief, colour tokens, Stitch screen IDs
.stitch/designs/      the eleven screen designs the app was built from
```

## Run it

From the umbrella folder (`Claude Projects/`), the preview server is named `ldc-inventory`
(port 4173) in the umbrella's `.claude/launch.json`. That is the file the preview launcher
reads; a `launch.json` inside this folder is ignored. By hand:

```bash
python3 -m http.server 4173 --directory app
```

There are no automated tests. Check changes in the browser preview at phone width (375) and
laptop width (1100 and up, where Assets becomes a list with a detail panel).

## How the data works

- Five linked tables: halls, rooms, assets, projects, movements. Plus `shares` (send/receive
  history) and `meta`.
- **Movements are append-only.** Nothing edits or deletes one. To correct a mistake, log
  another movement. Keep it that way: the log is the point of the app.
- An item's status is never stored. `assetState()` works it out from its movements (out,
  back, move), and `projectStats()` answers "did everything come back?" the same way.
- Every record written on this device gets an increasing `seq`. "Changes since last send"
  exports records whose `seq` is above the last sent one. Imported records get `seq` 0 so
  they are not counted as unsent.
- Reference photos stay on the device and are not part of the CSV. They can be added on the Add/Edit item
  form or the item's page (a thumbnail row; tapping the thumbnail opens a full-screen view).
- **Backups** (`#/backup`, More > Back up; on Home for volunteers when a PIN is set and locked): one
  ZIP per workspace with the "Everything" CSV, `photos/<item number>.jpg`, a printable `report.html`
  and `backup.json` (maps item ids to photo files). It goes out through the share sheet (Save to
  Files > OneDrive) or downloads on a laptop. The coordinator collects them in one shared OneDrive
  folder. Restore (coordinator only) previews first, adds the list like a CSV import, and gives
  photos only to items that have none on the device. The screen is not PIN-gated so volunteers
  can back up; its restore section is hidden while locked.

## CSV exchange format

One file carries every record type. The first column, `record`, is `hall`, `room`, `asset`,
`project` or `movement`; the header is `HEADER` in `js/model.js`. Devices in the field hold
files in this format, so add columns at the end and never rename or remove one.

Import (`analyzeImport` then `applyImport`) always previews before saving: new movements are
added, ones already present are skipped by `id`, other records are updated only when the
incoming `updated` time is newer.

A CSV whose first header cell is not `record` is treated as a spreadsheet list for first-run
setup: a row with only its first cell filled starts a new room, and any item whose location
is not the hall starts as "out".

## Keep it simple for volunteers

The owner asked for an interface a non-technical person cannot get lost in (2026-11-13). Hold to it:

- Home is one question, "What are you doing?", with two big buttons (taking out, bringing
  back) plus "See everything". Do not add more choices to it.
- Taking out, bringing back and moving are step-by-step flows (`VIEWS.log`): one question per
  screen, Back and Next, a Done screen at the end. "Bring back" offers "Everything that is
  out" first so the common case is two taps.
- On a phone there is no tab bar; every other screen has a single "Home" link. Projects,
  History, Send or receive, Add an item and hall setup live behind "More".
- Say "things", not "assets" or "units", in volunteer-facing copy.
- **Coordinator PIN** (optional, 4 digits, set at setup or under More). With one set, the routes
  in `GATED` in `js/ui.js` show the keypad until unlocked; volunteers keep take out, bring back,
  See everything and "Send my changes". It is stored salted and hashed in `meta.pin` on the
  device, is not part of the CSV, auto-locks after 10 minutes, and can be removed by typing the
  hall name. It is a convenience lock, not security. Put any new coordinator screen in `GATED`.
  One exception: "Add item" beside the search box on the take-out list (`#/item/new?ret=log`) opens without
  the PIN, so volunteers can add a missing thing while taking it out; the new item comes back ticked.

## Conventions

- Asset IDs are `LDC-<hall code>-<4 digits>`, e.g. `LDC-CDR-0042`. This format is a
  placeholder; LDC may have its own convention.
- UI copy is plain and short. There is no online mode, so never add "offline" badges or sync
  wording. Bins belong to the LDC side only; do not add bin, zone or tray labels to Project
  inventory. Status is always a word plus an icon, never colour alone.
- Tap targets are at least 48px. Colours and radii are the CSS variables at the top of
  `app/styles.css`; they match `.stitch/DESIGN.md`.
- All paths in `app/` are relative, because the site is served from `/ldc-inventory/`.
- When adding or renaming a file in `app/`, update the `SHELL` list in `app/sw.js`.

## Known gaps

- Not yet tested on a real iPhone or iPad: installing to the home screen, Email CSV through
  the share sheet, photo capture, and offline use.
- Where a browser cannot share files, Email CSV saves the file and opens a blank email for
  the user to attach it to.
- No way to delete an item or a hall.
- Automatic upload of backups to the coordinator's OneDrive is not built yet (planned: an outbox
  that uploads on Wi-Fi through a small relay on the owner's Cloudflare account, so volunteers
  sign in to nothing; the OneDrive is a personal Microsoft account).

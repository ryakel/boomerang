# Private notes

A part of the Notebook that opens only on the iPhone, behind Face ID. It holds **grids**: four named quadrants of cards. This page is the spec; the invariants are in `CLAUDE.md`.

Status: all four pieces are built and on `dev`: the server (BOOM-66), the screens (BOOM-68), the phone's half (BOOM-69) and the export screen (BOOM-70). The Swift has not been compiled or run on a phone yet. The Notebook row appears only on an app build that carries the phone's half, so each app needs one rebuild.

## The principle

Somewhere safe to put things. Nothing in this feature asks for a card to be worked on, moved, finished or looked at again. There are no counts, no progress, no reminders and no AI.

## What the owner settled (D025)

1. **A lock, not encryption.** Text is stored plain on the owner's own server. End-to-end encryption is a later question.
2. **iPhone only.** The web app has no entry point and never calls these routes.
3. **Passcode fallback is allowed.** Whoever can unlock the phone can unlock private notes.
4. **No AI.** Quokka has no tool for it, and nothing here is ever sent to a model.
5. **The grid is a template; protection is a choice made at creation.** Private grids come first. Ordinary grids and a template picker are the next step.
6. **An export**, ordered by the grid's order field, for printing or sharing.
7. **Delete is delete.** One confirmation, no recycle bin, no undo.

## A grid

- Four quadrants with fixed ids (`q1`–`q4`) and renameable names. The built-in names are neutral on purpose (the repo is public); rename them on the phone.
- Each quadrant can be **hidden until tapped**. `q4` starts that way. A hidden quadrant can still be added to and moved into. A label filter never opens one.
- One quadrant is the default for a general add (`q2` to start).
- A per-grid **label** set (id, name, a colour name from a fixed list).
- An optional **order field** with its own label. It is free text ("7", "7–9", "around 10"); cards sort by the first number in it, and a card with no number sorts last.

## A card

| Field | Rule |
|---|---|
| Title | The only required field. One line, 200 characters. |
| Description | Optional, short. |
| Notes | Optional. One free-text box, up to 50,000 characters. |
| Labels | Any of the grid's labels. |
| Order text | Optional, when the grid's order field is on. |

## The lock

There are two secrets and neither is the login.

- **The key** (`bpk_…`) is minted once, at setup. The phone keeps it in its own Keychain item that only Face ID or the passcode releases: app-only, this device only, not shared with the widget, the watch or the share extension. The server stores a sha256 of it in `private_meta`.
- **The pass** (`bpp_…`) is what an unlock trades the key for. It lives in the server process's memory and nowhere else. There is one at a time. It ends after 15 idle minutes, after 8 hours whatever happens, when the phone says lock, and on every server restart or deploy.

The key passes through the web layer's memory briefly at setup and at each unlock, on its way between the Keychain and the server. It is never stored there, and the pass is held in memory only.

**Setup** (`POST /api/private/enroll`):
- On a server with a password, setup wants the password. It is checked without creating a session. Giving the password again later mints a new key and retires the old one; that is the way back in on a new phone, and it means the password is the root of this lock.
- On a server with no password, the first phone to set up wins. Replacing its key needs the current key. If the phone is gone, set `PRIVATE_NOTES_ALLOW_REENROLL=1`, restart, set up again, and remove it.
- Setup is limited to five attempts a minute. The notes themselves are untouched by a new key.

## Routes

All under `/api/private`. The ordinary auth gate stands in front of every one of them; they are not open paths. Every response carries `Cache-Control: no-store`.

| Route | Needs the pass | What it does |
|---|---|---|
| `GET /status` | no | `{ enrolled, password_required }` and nothing else |
| `POST /enroll` | no | Password (or current key) in, new key out |
| `POST /unlock` | no | Key in, pass out |
| `POST /lock` | no | Ends the pass. Needs no proof: all it can do is lock |
| `GET /notes`, `POST /notes` | yes | List and create grids |
| `GET /notes/:id?open=q4` | yes | A grid and its cards. Cards of a hidden quadrant are left out unless it is named in `open`. Lists never carry a card's notes, only `has_notes` |
| `PATCH /notes/:id`, `DELETE /notes/:id` | yes | Rename, change the config, delete the grid and its cards |
| `GET /notes/:id/export?quadrants=q3&include_notes=1` | yes | The page to print: only the quadrants named, notes only when asked |
| `POST /notes/:id/cards` | yes | Add a card |
| `GET /cards/:id`, `PATCH /cards/:id`, `DELETE /cards/:id` | yes | Read one card in full, edit it, delete it |

The pass travels in `x-private-pass`. Without it, every data route answers `423 {"error":"locked"}`, whatever other credential the request carries. A wrong password or key is `403`.

These routes never answer `401` themselves. The app's fetch layer reads a 401 as "the device token expired" and spends a refresh-token rotation retrying it.

`x-private-then-lock: 1` on a data request ends the pass once that request has been answered. The phone uses it to save and lock in one request on its way to the background, where a second request might never be sent.

## Where it lives

- Tables `private_meta`, `private_notes`, `private_cards` (migration 065). They are outside `app_data`, so the dev reseed can't empty them and the whole-blob sync can't carry them.
- `server/privateStore.js` is the only file that names those tables. `server/privateAccess.js` holds the key and pass. `server/privateRoutes.js` is the only importer of both, and `server/server.js` makes one call, `mountPrivateNotes`. `server/privateModel.js` is pure and is shared with the browser.
- `db.js` exports `privateSqlHandle()` and otherwise never mentions the tables.
- Writes flush to disk before the reply, so "Saved" on the phone means saved. They run with `secure_delete` on, so a deleted or overwritten card's text is zeroed in the database file rather than left in its free pages.
- These routes never bump the sync version, never broadcast, never write the activity log, and never log a title, a body, a key or a pass.

`scripts/privateNotes.test.mjs` pins all of this: the rules, the key and pass, every route against a real database behind the real gate, and a boundary test that fails the build if another module names the tables, imports the store, or calls `/api/private` from outside `src/private/`.

## The screens

Everything is in `src/private/`, the only client code that calls `/api/private`. The Notebook's row (`PrivateNotesRow.jsx`) is the one way in; it loads the rest only when tapped, and renders nothing on the web or on an app build without the native piece.

- **`privateClient.js`** holds the pass, unsent edits and the open screen's address (ids only) in module memory. Nothing private is written to `localStorage`, `sessionStorage`, IndexedDB or a cache; `store.js` is never imported.
- **Four states:** checking, setup, locked, open. Only `open` fetches or shows anything, and it unmounts the moment a lock happens.
- **Locking.** The app going to the background locks (`visibilitychange`, `pagehide`, and the shell's own `privateLock` event). So do the Lock button, leaving the section, and the server answering `423`. The Face ID sheet itself does not lock.
- **Late replies.** Every lock bumps a generation counter and aborts requests in flight. A reply from an older generation is thrown away before any screen sees it.
- **Saving.** Edits debounce and merge per card. A failed save shows "Not saved", stays in memory and is retried every few seconds and after the next unlock. Going to the background sends the unsent edit with the old pass and `x-private-then-lock`.
- **A reply must be a JSON object.** `readReply()` treats anything that isn't one as "couldn't reach the server", so a web page answered with a 200 is never counted as a save. That used to happen whenever the server was unreachable, because the app's request layer retried against its own bundle; BOOM-71 stopped that at the source, and this check stays as the second guard.
- **A hidden quadrant** is only ever asked for by its own list screen. The grid never requests it, so a label filter has nothing of it to show, and leaving the list lets go of it.
- **Sheets** render beside the scroller inside the fixed root, never inside the scroller (the BOOM-48 trap).

`scripts/privateNotesBrowser.test.mjs` (`npm run test:private:browser`) drives all of it in Chromium against the real routes with a stand-in for the Keychain and Face ID. `PRIVATE_SHOTS=<dir>` also writes a screenshot of each screen in light and dark.

## Export (BOOM-70)

Reached from the grid's menu. It takes part of a grid out of the app through the iOS print sheet, which can print or share a file.

- **What goes in** is ticked per quadrant. Only the third is ticked to start with. A quadrant that isn't ticked is never requested, the closed one included.
- **The long notes** stay behind unless "Include the notes on each card" is on.
- **The preview** is the export route's reply for the current choice. The page itself is built from a fresh reply at the moment of printing.
- **The warning** ("This copy leaves the lock") is shown before the first export after each unlock. It is not remembered on the phone, like everything else here. The same sentence stays on the screen as fine print.
- **The page** is built by `src/private/exportHtml.js`, which is pure. Everything a card holds is escaped, and the page has no script, link or image. Cards sort by the order field.
- **The job name** handed to iOS is always "Notes". A print queue and a saved file show it, so it says nothing about the content.

## The phone's half (BOOM-69)

The screens call these on the `BoomerangNative` plugin (`ios/App/App/BoomerangNative.swift`). An app build from before they existed rejects `privateStatus`, and the Notebook row stays hidden.

| Call | What it does |
|---|---|
| `privateStatus()` | `{ available: true, hasKey, passcodeSet }`. Never prompts: it asks the Keychain for attributes only, with interaction refused |
| `privateStoreKey({ key })` | Saves the key in its own Keychain item. Refuses anything that isn't a `bpk_` key |
| `privateReadKey({ reason })` | Face ID or the passcode, then `{ key }`. Rejects with `cancelled` or `no_key` |
| `privateSetActive({ active })` | Whether a private screen is showing, so the shell knows when to cover the app |
| `privatePrint({ html, jobName })` | Opens the iOS print sheet for the export |
| event `privateLock` | Sent when the app enters the background |

**The Keychain item.** Service `boomerang.private`, account `key`. It is protected by `SecAccessControl` with `.userPresence` and `kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`, so:

- every read of the value needs Face ID or the passcode;
- it never leaves this phone, in a backup or through iCloud Keychain;
- removing the phone's passcode deletes it, and setup then asks for the password again.

It names no access group, so it lands in the app's own group. The widget, the watch and the share extension share `BoomKeychain`'s App Group and cannot read it. The Dev app and the production app are separate apps with separate keys.

**Setup checks the passcode first.** A phone with no passcode cannot keep the key. Setup asks `passcodeSet` before the server mints anything, because on a server with no password the first key wins and a key no phone holds would lock everyone out.

**Lock and cover.** The app uses the scene lifecycle, so the plugin listens for `UIApplication` notifications instead of app-delegate callbacks.

| Moment | What the shell does |
|---|---|
| The app goes inactive (Control Center, a banner, the app switcher, the Face ID sheet) while a private screen shows | Puts an opaque cover with a lock over the window. Nothing locks |
| The app comes back without having left | Lifts the cover at once |
| The app enters the background | Sends `privateLock`, keeps the cover, closes the print sheet if it is up, and puts the keyboard away (it is a window of its own, above the cover) |
| The app comes back from the background | Sends `privateLock` again if the screens have not locked yet. Lifts the cover only after they say they locked (`privateSetActive(false)`), or after two seconds |

The shell remembers that a lock is owed from the moment it sends `privateLock` until the screens answer. It is that flag, not "a private screen is showing", that decides whether to send the lock again: a quick Face ID on the way back can reopen the screens before the app is fully active, and that fresh unlock must not be locked.

The two-second limit is the one path where the cover lifts without a lock having been confirmed. It exists so a web view that never answers cannot leave the whole app covered.

The cover outlasts the return on purpose. A web view can be suspended before it draws the locked screen, and lifting the cover the moment the app is active would show the card for a frame.

**Not checked anywhere but on a phone:** this code cannot be compiled outside Xcode. `scripts/privateNotes.test.mjs` pins the Keychain flags, the absence of an access group, the method list against what the screens call, and the Face ID usage string. The browser suite's stand-in phone refuses what the Swift refuses.

## What the lock does not cover

- Anyone with the phone's passcode, or the server's password, can get in.
- The text is readable in the database file and in the daily whole-database backups. Backups are kept seven days, so a deleted card lingers there up to seven days.
- Private notes need the server, so they need the VPN. Nothing is kept on the phone.
- There is no activity-log trail, so there is no recovery from a mistaken delete.
- A screenshot, a copied line, a printed or shared export, and the keyboard's own learning are all outside the lock.

## Build order

1. Server (this page, BOOM-66).
2. The screens, over the air (BOOM-68). The Notebook row stays hidden unless the native shell reports the capability.
3. The native piece in one rebuild (BOOM-69): the Keychain key, lock on background, the app-switcher cover, print, and the Face ID usage string.
4. The export screen, over the air (BOOM-70).

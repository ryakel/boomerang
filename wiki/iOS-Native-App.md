# iOS Native App (Capacitor)

> **AlarmKit experiment (2026-11-14):** `claude/alarmkit-probe` adds a disposable
> Dev-only sound test, not a pickup scheduler. See the [Mac handoff and unrun
> device matrix](AlarmKit-Probe.md). The new code requires SDK/iOS 26.1+; prefer
> Xcode 27 for the owner's iOS 27 phone. The main app minimum remains iOS 16.
> `sh scripts/ios-alarm-probe-check.sh` performs unsigned simulator compilation
> and packaging checks without installing, launching or scheduling. Neither
> native compilation nor physical sound/snooze has been verified in the cloud.

> **2026-11-15 (BOOM-38):** the Dev build no longer pins its packaged UI. The
> `BOOMERANG_ALARM_PROBE` marker still enables the alarm features, but the
> forced packaged base path and the `bundledOnly` lifecycle are gone, because
> the dev server's web bundle carries the alarm code since #1031. Both apps now
> take web updates over the air; only native changes need a rebuild. The
> paragraph below is history.

The Dev alarm experiment now keeps its bundled UI: `BOOMERANG_ALARM_PROBE`
selects packaged assets before WebView load and injects a marker for a
bundled-only updater lifecycle. Retained server bundles are reset to builtin
through the updater's public API; no app data is cleared. No server OTA check or
resume listener is installed in this experiment. Ordinary App builds retain
their existing updates. This prevents the deployed dev UI from hiding an
unmerged native-test UI; the [handoff](AlarmKit-Probe.md) requires App build,
updater bundle identity and controls to remain stable across launch/resume.

Boomerang's native iOS app wraps the existing React/Vite web app in a
[Capacitor](https://capacitorjs.com/) shell and adds native iOS surfaces — a
**Share Extension** (create a task from a shared Message/email/page), **App
Intents** (Siri / Shortcuts / Action button), and a Home Screen presence — while
keeping a single codebase.

**Model: bundled assets + OTA updates (2026-07-21).** The app ships the Vite
build (`dist/`) inside the binary and talks to your server's API over the
network. It does **not** load the UI live from the server, so the PWA's offline
behavior (mutation queue + cached shell) is preserved. The API base URL + token
are configured **at runtime** — never baked into the bundle.

On top of that, the shell now **live-updates its web bundle from your server**:
on boot and app foreground it compares `GET /api/bundle/manifest` (the server's
`APP_VERSION`) against the running bundle and, when newer, downloads
`/api/bundle/download` (a zip of the server's own `dist`, produced by the
Docker build) and swaps to it via `@capgo/capacitor-updater` (manual mode —
no Capgo cloud involvement; auto-rollback if a swapped bundle fails to boot).
Result: pushing to `dev`/`main` updates the matching app on next launch —
**Xcode rebuilds are only needed for native-side changes** (plugins,
entitlements, Swift, Info.plist). Because each install updates from whatever
server it's pointed at, one binary works for any self-hosted instance — the
reason this model was chosen over a study-style `server.url` live WebView,
whose `WKAppBoundDomains` requirement bakes the server domain in at build
time.

⚠️ Getting the updater plugin itself into the binary takes one final ordinary
rebuild: `npm install && npx cap sync ios` + build both schemes.

**Connectivity: Tailscale.** The server stays private (LAN/VPN only). Put the
server on your tailnet and run Tailscale on the iPhone; the app reaches the
tailnet hostname from anywhere with no public exposure. The `API_TOKEN` gates
every request.

**⚠️ iCloud Private Relay breaks Siri/Shortcuts/Share (2026-07-16, verified
on-device).** The hostname only resolves through Tailscale's DNS, and iOS
routes DNS for *background/system-initiated* requests — the App Intent run
from Siri/Shortcuts, the Share Extension — through Apple's Private Relay DNS
proxy, which bypasses the tunnel's resolver entirely. Symptom: the intent
fails with **"A server with the specified hostname could not be found"** while
Safari and the app itself reach the same hostname fine on the same phone at
the same moment (foreground app traffic resolves on-host through the tunnel).
Confirmed culprit: **Settings → Apple ID → iCloud → Private Relay** (the
per-network **Limit IP Address Tracking** toggle triggers the same path).
Fixes, either works:
- Turn Private Relay off (or Limit IP Address Tracking off for your networks).
- **Durable:** add a *public* A record for the hostname pointing at the
  server's Tailscale `100.x` IP. Every resolver (including Apple's proxy) then
  returns the right answer; routing still requires the tunnel, and `100.x` is
  unreachable off-tailnet, so nothing is exposed. This survives iOS updates
  and lets Private Relay stay on.

This is a resolver-selection issue in iOS, not fixable from app code — the
intent just calls `URLSession` and iOS picks the DNS path per context.

**Off-tailnet no longer white-screens (2026-07-21).** The shell used to show
a blank screen whenever the server was unreachable — not an asset/caching
failure (the bundle loads from the binary fine) but the boot auth probe in
`src/App.jsx`: a fetch to an unreachable `100.x` host hangs 60+ seconds
instead of rejecting, and the gate rendered `null` the whole time. The probe
now times out at 4s (failing open to the cached UI), skips probing entirely
when offline, and renders a brand-mark splash while pending. Same hang class
as the App Intent's 10s URLSession timeout above.

---

## The standard rebuild (start here every time)

`ios-rebuild.sh`, `ios-deploy.sh`, and the alarm probe check default to standard
`/Applications/Xcode.app`, using the shared `scripts/ios-xcode-env.sh`. They
print its path/version and set `DEVELOPER_DIR` only for the script and its child
processes. An inherited beta override or the Mac's global beta selection does
not change that default; a missing standard install is an error. Set
`BOOMERANG_XCODE_APP` explicitly for another installation. Rebuild opens that
same Xcode app directly. No global `xcode-select` setting is changed.

```bash
git checkout main && git pull
npm run ios:prod    # scheme "App"     → Boomerang      (point it at tasks.kfam.in)
npm run ios:dev     # scheme "App Dev" → Boomerang Dev  (point it at tasks-dev.kfam.in)
```

Phone plugged in and unlocked. Each one-liner runs `npm install` → web build →
`cap sync` → `xcodebuild` → install + launch, and **refuses to install** if the
built bundle id doesn't match the scheme (so a scheme mixup can never overwrite
the wrong app).

**Which branch do I build from?** The branch picks the *code*; the scheme picks
the *app flavor*. These are independent:

- **Default: build BOTH apps from `main`.** Boomerang Dev exists so you can
  test against the dev *server and its data* — it does not require the dev
  *branch*. After a promotion, `main` and `dev` are content-identical anyway.
- Build from the **`dev` branch** only when something landed on dev that hasn't
  been promoted yet and you want it on the phone before it ships to prod.

**Am I on the latest build?** Settings → General → **App build** shows
`git describe` of the commit you built from. Compare against the repo:

```bash
git fetch origin --tags
git describe --tags origin/main   # what a fresh main build will stamp (e.g. v2.24.3)
git describe --tags origin/dev    # what a fresh dev build will stamp
```

A clean tag (`v2.24.3`) means the tip is exactly the tagged release;
`v2.24.3-1-g<sha>` means one commit past it — the trailing hash is the commit
that's actually in your binary. The **Server version** row on the same screen
shows what the container is running (client and server versions differ by
design in the native shell — the bundled client never matches the Docker
`APP_VERSION`, which is why the version-mismatch reload is disabled there).

**First build of a new capability** (a new App Group, push entitlement, new
extension target): run it once interactively in Xcode (⌘R) so automatic signing
registers it with Apple — after that the one-liners work headlessly again.

---

## Prerequisites

- A **Mac with Xcode 26+** (Capacitor 8's floor; current betas work). No
  CocoaPods needed — Capacitor 8's iOS template uses Swift Package Manager.
  An **Apple Developer Program** membership (a free Apple ID also works for
  personal sideloads; builds expire after 7 days).
- **Auth enabled on the server** (`AUTH_PASSWORD_HASH` + `API_TOKEN` — see
  `wiki/Security-Notes.md` → Authentication). The app authenticates with
  `API_TOKEN`.
- **Tailscale** on both the server and the iPhone (or another always-reachable
  HTTPS route to the server).

---

## Phase 1 — scaffold (DONE — merged to `dev`)

The scaffold + connection plumbing is in the repo and ready; it is **inert in
production** until a device is configured (below). Already in place:
- `@capacitor/core`, `@capacitor/ios` (deps) + `@capacitor/cli` (dev) in
  `package.json` — **Capacitor 8** (bumped from 6 on 2026-07-15; the v8 iOS
  template is SPM-based, no CocoaPods). `typescript` 5.x is a devDep — the
  Capacitor CLI needs it to parse `capacitor.config.ts`, and TypeScript ≥6
  breaks the CLI's config loader, so don't float it to latest.
- `capacitor.config.ts` (bundled model: `webDir: 'dist'`, no `server.url`).
- `src/apiConfig.js` — runtime connection config + a fetch/EventSource shim that
  prefixes relative `/api` URLs with the configured base and attaches the token.
  **Inert on the web** (nothing configured → installs nothing).
- Server accepts the token via `?api_token=` for the SSE stream (EventSource
  can't set headers); the `Authorization: Bearer` / `x-api-token` header is
  preferred for everything else.
- `npm run build:mobile` = `vite build && cap sync ios`.

### Generate the iOS project (on the Mac)

```sh
npm install
npm run build                 # produce dist/
npx cap add ios               # creates ios/ (SPM-based project, no CocoaPods)
npx cap sync ios              # copies dist/ + plugins into the iOS project
npx cap open ios              # opens Xcode
```

In Xcode: select the **App** target → Signing & Capabilities → pick your Team,
set a unique **Bundle Identifier** (matches `appId` in `capacitor.config.ts`;
change both to your own reverse-DNS id). Run on a simulator first, then your
device.

### Configure the connection (first run)

On first launch in the native shell the app shows the **Connection screen**
(`src/components/ConnectionSetup.jsx`): enter the server URL, paste the
`API_TOKEN`, hit **Test & save**. It verifies `/api/health` (base URL) and
`/api/auth/status` with the token before saving, then reloads into the app.
Change it later via **Settings → Data → Change server…**, from the login
screen's "Change server or API token…" link, or with `?connect=1` on the web
build.

After the reload the shim points all `/api` calls (and the SSE sync stream) at
your server with the token attached. Confirm tasks load + sync works.

> Re-run `npm run build:mobile` after any web change to re-bundle + sync into the
> iOS project.

Fallback: the same two values can still be set manually from Safari Web
Inspector (Develop → your device → the app's WebView console) —
`localStorage.boom_api_base` / `localStorage.boom_api_token` + reload. The
WebView is explicitly marked inspectable via `webContentsDebuggingEnabled:
true` in `capacitor.config.ts`; if Safari says "No Inspectable Applications",
bring the app to the foreground and relaunch Safari with the simulator already
running.

---

## Phase 1.5 — in-app Connection screen (DONE 2026-07-15)

First-run setup screen (server URL + API token, stored via `setApiConfig()` in
`src/apiConfig.js`) — no Web-Inspector step. The interceptor reads config at
startup, so the app reloads the WebView after saving. Note the login screen is
a dead end in the native shell (cross-origin fetches can't carry the session
cookie, so password login only works on the web) — the API token is the native
credential, which is why the login screen links back to the Connection screen.

## Phase 2 — Share Extension (the headline feature)

A native Swift **Share Extension** target so "share a Message/email/page →
**Add to Boomerang**" creates a task. It reads the shared text and POSTs to
`POST /api/intake` with the `API_TOKEN`. Token + base URL are shared with the
main app via an **App Group** (so they're entered once). Source + Xcode wiring
will be added in that PR.

### The "Add to" row WAS below the fold, and that was never a bug (2026-07-29)

Historic — the rewrite below removed the cause. Kept for the diagnostic lesson,
which cost an evening and is easy to repeat.

`SLComposeServiceViewController` rendered `configurationItems()` in a table
**below** the text view, and focused the text view on appear. So the keyboard
came up immediately and pushed the "Add to" row out of sight — **you had to
scroll the sheet down to see it.** Reminders and Things still behave that way;
there is no clean API to suppress the initial focus.

This burned a full evening on 2026-07-29. The report was "the share sheet didn't
show my lists", which was *literally true* — the row itself was invisible — but
it was read as "I tapped the row and only saw Task", which sent the
investigation into signed entitlements, App Group parity across all four build
configurations, keychain access groups, ATS posture and the orphan filter. All
healthy. Verified working afterwards, by scrolling: `Add to → Task` → tap → Task
plus all three live lists. Nothing was ever broken.

**Before diagnosing an empty or missing destination picker, confirm the row was
actually on screen.** And note this is a *layout* answer, not a data one — no
amount of checking the fetch would ever have found it.

**FIXED 2026-07-29 — by leaving the template, not working around it.**
Not-a-bug is not the same as shipped: a feature you have to remember a
workaround for is not discoverable, and nobody remembers "scroll the share
sheet" three months later (owner).

The first plan was to auto-scroll — walk the view hierarchy in `viewDidAppear`
for the enclosing `UIScrollView` and bring the row into view. **Rejected, and
correctly:** it works around a constraint we were free to drop. The row is only
below the fold because we chose Apple's template, and that template offers no
ordering hook and no reposition API, so no amount of cleverness moves it — the
layout is simply not ours to arrange.

`ShareViewController` is now a plain `UIViewController` owning its own layout:
header (Cancel / title / Add), then the **destination row directly beneath it,
above the text**, then the text view and the shared-URL preview. Nothing to
scroll, nothing to discover. The keyboard still focuses the text on appear — the
row is above it, so it no longer matters — and the card lifts clear of the
keyboard via `keyboardWillChangeFrame`.

What the template gave us, and what replaced it:

| Template | Now |
|---|---|
| `contentText` | a `UITextView` with a placeholder label |
| `isContentValid()` | `refreshValidity()` from `textViewDidChange` |
| standard chrome | a card with an explicit header stack |
| config-items table | one destination button, whole row tappable |

Folded in while there: the two near-identical POST paths (`/api/intake` and
`/api/lists/:id/items`) collapsed into one `send(path:…)`. The copies had already
drifted — only one trimmed a trailing slash — and nothing was gained by having
two. Both now carry the 10s timeout.

**The whole row is the tap target**, not just the label: a real `UIButton` with a
non-interactive stack on top. Same mistake settings PR6 had to fix, and evidently
an easy one to make twice.

**Unverified.** No Mac and no Swift toolchain in this environment, so it is
written and reviewed but never compiled. Reviewed against the compiler's
known-fragile spots: `NSError` has no two-argument initialiser in Swift, and
`UITextView.text` is `String!` so it is unwrapped through `currentText`
everywhere rather than trusted. Expect to fix something on the first build.

## Phase 3 — App Intents

Swift **App Intents** exposing "Add Boomerang task" to Siri, the Shortcuts app,
Spotlight, the Action button, and Back Tap.

### ⚠️ Voice is gated behind a prompt that tapping never reveals (2026-07-29)

App Shortcuts show up in the **Shortcuts app and run correctly when tapped**
long before Siri will match any of their phrases **by voice**. iOS gates voice
invocation behind a one-time, per-app prompt — *"Turn on 'Boomerang' shortcuts
with Siri?"* — and until it is accepted every spoken phrase falls through to
Apple's own apps. "Add milk to the grocery list" answers with Reminders'
*"I didn't find a 'Grocery' list. Do you want to create one?"*, which reads
exactly like a phrase-matching or registration bug in our code.

It is not. Nothing in the app can detect or trigger this; only the user can
accept it.

Things that look like the cause and are not:

- **Settings → Siri → Apps → Boomerang.** Its three switches — Learn from this
  App, Show on Home Screen, Suggest App — are about suggestions and learning.
  There is **no "Use with Ask Siri" toggle**, so finding all three already on
  proves nothing about voice.
- **Credentials, App Group, keychain, entitlements, tailnet reachability.** A
  *tapped* shortcut returning "Caught it" is a real HTTP 2xx against a gated
  route, which proves the whole chain end to end. If tapping works, stop
  looking at the plumbing.
- **The `\(.applicationName)` rule.** Real, but a separate constraint. Even the
  correct phrasing does nothing while the prompt is unanswered.

A fresh install appears to reset this, and dev builds reinstall on every
deploy — so expect to meet it again rather than treating a recurrence as a
regression.

The diagnosis that actually works: **has the prompt been accepted?** Ask before
inspecting anything else. On 2026-07-29 this cost an evening spent verifying
signed entitlements, App Group parity, keychain access groups, ATS posture and
the orphan filter, all of which were healthy the whole time.

**Upgraded to the real voice-capture path (2026-07-19):** the intent now POSTs
to **`/api/capture`** with `source: "siri"` (instead of `/api/intake`) — so
native captures carry `capture_source` provenance and get the server-side
long-dictation handling (first 500 chars → title, FULL text preserved in
notes; nothing silently truncated). Two reliability fixes shipped with it, both
in `BoomerangIntents.swift`:

- **10s request timeout** — an unreachable tailnet host used to hang Siri for
  the 60s URLSession default before erroring.
- **Offline queue-and-sync (`CaptureQueue`)** — a capture must never be lost.
  On network failure (or a 429) the capture is stored in the App Group
  (`boom_capture_queue`, capped at 50, oldest dropped) and Siri says "saved on
  this device — it'll sync next time." The queue drains oldest-first on the
  next intent run (before the new capture, preserving spoken order) and on
  every app foreground (`sceneDidBecomeActive` in `SceneDelegate.swift`).
  Items are removed only AFTER a successful send — a crash mid-flush re-sends
  (duplicate task, annoying) rather than losing a capture (trust-destroying);
  the same tradeoff means a rare concurrent flush (app opening at the exact
  moment a Siri capture runs) could double-send. A 400 response drops the item
  (permanently bad content must not wedge the queue); 401/403/5xx keep it and
  stop the flush.

Siri phrase constraint (unchanged, platform-level): a free-form String can't
appear in the spoken trigger, so "Add order PETG to Boomerang" in ONE
utterance is impossible — Siri asks "What's the task?" as a follow-up. The
phrase list covers "Add a task to Boomerang", "Boomerang capture", etc. The
HTTP-Shortcut recipe (`wiki/Capture-Shortcut.md`) remains as the fallback and
the reference for the raw endpoint contract.

**Expansion (2026-07-26) — the real action set.** Four new intents join the
capture intent, all authenticated via BoomerangKit (`BoomerangAPI` — device
access token first, legacy fallback, 10s timeouts, never refreshes the pair):

- **`BoomerangTaskEntity`** — the first DYNAMIC entity. Siri resolves "which
  task?" against `GET /api/intents/tasks` (`intentTaskRows` in
  `server/taskModel.js`): title substring search, exact-ids resolution, and a
  suggestion list; actionable states only (committed → boomeranged → open →
  shelved, done/archived never match), capped at 12. Because the entity is
  resolvable, task titles CAN appear in spoken phrases ("Mark ⟨task⟩ done in
  Boomerang") — the free-text constraint above only applies to plain Strings.
- **Complete** — `POST /api/tasks/:id/complete`; idempotent ("was already
  done") and relays server refusals verbatim.
- **Commit** — `POST /api/tasks/:id/commit`; the three-task ceiling 409
  message is read aloud as-is ("Three tasks are already committed…").
- **Snooze** — `POST /api/tasks/:id/shelve` with `snooze_until`; optional
  date parameter, defaulting to tomorrow 05:00 local (lands before rollover +
  digest, so the task is simply back in tomorrow's pool).
- **Today** — reads `GET /api/today`; read-only summary of the committed
  three (with first steps), gently-returned count, and pool size. Works from
  CarPlay/HomePod.

Server errors and unreachable-tailnet failures all resolve to spoken dialogs
(no silent failures); the capture intent keeps its offline queue — the verb
intents deliberately do NOT queue (acting on a stale task state later is
worse than asking again).

## Phase 4 (DONE 2026-07-15 — 4a pipeline + 4b full coverage)

**4a — the pipeline:** `apnsNotifications.js` (server, zero new deps: Node
`http2` + `crypto`, ES256 JWT) + `src/nativePush.js` (client: permission →
APNs register → `POST /api/apns/register`; banner-tap handler routes the
payload `url` into `applyDeepLink()`). Env-only config:
`APNS_KEY_P8` / `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_TOPIC` (default
`ryakel.boomerang.app`; the dev server sets `ryakel.boomerang.app.dev`) /
`APNS_ENV` (`sandbox` default = Xcode sideloads; `production` for
TestFlight/App Store builds). One `.p8` key serves both apps — keys are
team-scoped; the topic selects the app.

**4b — full coverage (how it works):** APNs is a **second delivery leg of the
Push channel**, not a separate engine. `sendPush()` in `pushNotifications.js`
is the single choke point every push notification funnels through — crisis,
escalation, high-priority, overdue, stale, nudges, size-based, pile-up, habit
pace, routine suggestions, the daily digest, package events, Quokka
plan-ready, and the test button. It now sends native APNs first, web push
second, with arbitration:

- Native lands on ≥1 device → **Apple** web-push endpoints (Safari /
  Home-Screen PWA) are skipped, so one phone never gets the same banner
  twice. Desktop Chrome/Firefox endpoints always receive.
- Native sends 0 (unconfigured, no devices, bad key) → full web push runs.
  Native can only reduce duplication, never drop a notification.
- `settings.push_web_alongside_native` (default off; appears in Settings →
  Notifications → Channels once a device is registered) keeps Apple web-push
  endpoints firing — for a PWA on a *different* Apple device (iPad/Mac).

APNs rides the **Push** master toggle, the per-type `push_notif_*` matrix,
and the `push_` throttle keys — no parallel settings. Deep links carry the
same `?task=` URLs, so notification engagement analytics work unchanged.
To go native-only on the phone: register the device (Settings → Notifications
→ Native iOS (APNs) → Enable on this device), then turn the Pushover master
off when you're satisfied.

## Phase 5 — BoomerangKit shared Swift package (2026-07-26)

`ios/App/BoomerangKit/` — a local SPM package (same mechanism as `CapApp-SPM`)
linked by **both** the App and ShareExtension targets, and by any future
extension or watch target. It deliberately has **no Capacitor dependency** so
extension targets can link it bare; the WebView bridge stays in
`App/BoomerangNative.swift`.

What it owns:
- **`BoomerangShared`** — App Group resolution (still via the Info.plist
  `BoomerangAppGroup` key ← `BOOMERANG_APP_GROUP` build setting, never
  hardcoded) + the non-secret base URL in App Group defaults.
- **`BoomKeychain` / `SharedCredentials`** — the shared **Keychain** store
  (access group = the App Group id) for the legacy `API_TOKEN` (auto-migrated
  out of the plaintext App Group defaults on first read) and the auth-Phase-A
  device token pair (mirrored from the WebView). `bestToken` = fresh device
  access token, else legacy token. **Native code never refreshes the pair** —
  see the invariant in `wiki/Auth-Device-Tokens.md`.
- **`AppAttestClient`** — the Phase B native half (challenge → generateKey →
  attestKey → POST `/attest`), runnable from Settings → Data → Devices &
  security → App Attest. `server_pending` (501) is today's expected good
  outcome; details in `wiki/Auth-Device-Tokens.md`.

The WebView additionally gained a **recovery path**: on boot with no config
(localStorage evicted), it restores base/token/device-pair from native storage
before falling back to the Connection screen (`restoreNativeCredentials()`).

**Rebuild note:** this is a native-side change — it needs one ordinary rebuild
of both schemes (`npm run ios:prod` / `ios:dev`). Xcode resolves the local
package automatically; no new capability, so no interactive ⌘R needed. On
first run after the rebuild, the legacy token silently migrates from App Group
defaults into the Keychain.

## Phase 6 — Apple Watch app (2026-07-26)

`ios/App/BoomerangWatch/` — a single-target watchOS app (watchOS 10+, no
separate WatchKit extension) embedded in the iPhone app's bundle, so it
installs with the phone app and needs no separate distribution. One screen:
**today's commitments**, each with its first step and a Done button, plus the
gently-returned count and pool size.

**⚠️ The watch never speaks HTTP — the phone proxies every request.** This is
the central design decision, and it follows from the tailnet: there is no
Tailscale client for watchOS, and traffic the watch tunnels through the paired
iPhone does not carry the phone's VPN routes, so a watch app calling
`tasks.kfam.in` directly could not reach the `100.x` address. Instead the watch
sends a small message over **WatchConnectivity**, the phone calls the API via
BoomerangKit, and replies. Consequences:

- **No credentials on the watch, ever.** App Groups and Keychains are
  per-device, so a direct-HTTP watch app would have needed its own copy of a
  token shipped over the air. This design has nothing to steal.
- The watch works only with the phone in range. That's the normal companion
  tradeoff; the UI says "Phone not reachable" plainly instead of spinning.
- Mutations reply with a **fresh `/api/today` payload**, so the watch redraws
  from server truth rather than guessing locally.

Pieces: `Shared/WatchProtocol.swift` (the message contract — ONE file compiled
into *both* targets so the two sides can't drift), `App/WatchBridge.swift`
(phone-side `WCSessionDelegate`), and the watch's `WatchStore` / `TodayView`.
`SceneDelegate` pushes a snapshot as the application context on foreground so a
wrist-raise has real content immediately. The watch caches the last payload in
its own `UserDefaults` (task titles only) and labels it "showing last synced"
until a fresh fetch lands.

**Activate `WCSession` in `AppDelegate.didFinishLaunchingWithOptions`, never in
`SceneDelegate`.** When the watch calls `sendMessage`, iOS launches the phone
app in the **background** to answer it — and a background launch connects no UI
scene, so `scene(_:willConnectTo:)` never runs. Activation lived there
originally, which meant the phone-side session was inactive for exactly the
launches that existed to serve the watch. The message had nowhere to land and
came back as `WCError.deliveryFailed`, rendered on the wrist as:

> Payload could not be delivered.

The tell that it is this and not a range/pairing problem: `WatchStore.send()`
guards on `session.isReachable` first and would otherwise say "Phone not
reachable". Reachable-but-undeliverable means the phone was there and not
listening. The other tell is that it works fine while the phone app is open in
the foreground — which is the one condition under which the whole proxy design
is pointless.

`didFinishLaunchingWithOptions` runs on every launch, background included.
`WatchBridge.activate()` is idempotent so overlapping launch paths are safe, and
`sessionDidDeactivate` clears the flag before re-activating so watch switching
still re-registers the delegate.

### ✅ RESOLVED 2026-08-01 (opened 2026-07-26): the watch couldn't reach the phone

**➜ 2026-07-30: a prime suspect found by code audit, fix shipped, awaiting
on-device verification.** Every data-bearing reply the phone ever sent embedded
the raw `/api/today` JSON — and `todayPayload()` in `server/taskModel.js` emits
`timer: null` **unconditionally**, plus per-task nulls (`first_step`,
`intention_*`, `due_date`, `size`, `energy`, `impact`). `JSONSerialization`
turns JSON `null` into `NSNull`, and a WatchConnectivity dictionary may contain
**only property-list types — `NSNull` is not one**. Nothing sanitized it. So
**100% of today/complete/commit replies were invalid**, which matches "every
request fails" with no dependence on foreground/background, launch, pairing or
signing — the very avenues the original investigation exhausted and found
healthy (they were). The string-only replies (not-configured, server-refusal,
unknown-op) were the only valid ones this bridge could produce.

The same defect poisoned the wrist-raise fallback: `pushTodaySnapshot()`'s
`updateApplicationContext` call was wrapped in `try?`, so the identical
rejection was swallowed silently there.

**Shipped (unverified — no Mac here):** `plistSafe()` in `WatchBridge.swift`
recursively drops `NSNull` at the single choke point (`fetchToday()`), which
covers both reply sites and the context push. Behavior-preserving: the watch
reads every affected field with `as?` optionals, and an absent key decodes the
same as a null one. The `try?` is now a logged `do/catch`, breadcrumb `NSLog`s
cover activation state / pairing / message receipt (a background launch used to
leave literally no trace), and `WatchStore.send()` now drops a pre-activation
send quietly instead of racing `onAppear` against activation.

**The discriminating test, before anything else on-device** (cheaper than the
ladder below, and run it BEFORE any reboot — a reboot destroys the evidence):
make the phone reply with a **string-only** dictionary by turning the VPN off
on the phone, then tap Refresh on the watch.
- Watch shows *"Can't reach the server — check the VPN on your phone."* → the
  transport works end to end; the payload was the whole problem; this fix is
  the fix.
- Watch still shows *"Payload could not be delivered."* → the transport itself
  is broken and the launch/pairing ladder below is the right path after all.

**Honest caveat:** whether iOS surfaces an invalid *reply* dictionary to the
sender as `deliveryFailed` specifically (vs `payloadUnsupportedTypes`, or an
`NSInvalidArgumentException` killing the background-launched phone process —
which the watch would then also see as `deliveryFailed`) is not provable from
this repo. If it was the exception path, the phone's **Analytics Data** will
hold crash logs from 2026-07-26 — worth one look while testing.

**Status: CONFIRMED FIXED on device, both directions.**

- **VPN on** → the wrist rendered real server data (`23 in the pool`). That number
  can only come from a successful `/api/today` fetch delivered over
  WatchConnectivity — the exact round trip that failed for a week.
- **VPN off** → the wrist rendered *"Can't reach the server — check the VPN on
  your phone."*, the literal string from `handle()`'s catch block. For it to
  arrive, iOS launched the phone in the background, the message was received,
  the catch built a reply and WC delivered it.

The second case is the one that matters diagnostically: a **string-only** reply
always worked, a reply containing `NSNull` never did. That is the theory, proved.
It also kept the previous `23 in the pool` visible beneath the error rather than
blanking — failed stayed distinguishable from empty on the one surface where
that matters most.

**Everything the original investigation checked was healthy the whole time** —
launch, pairing, signing, entitlements, App Groups, `WKCompanionAppBundleIdentifier`.
That is why none of it ever helped. The error read like a transport failure, so
nobody looked at the payload; the one thing never examined was the only thing
wrong.

**Remaining, and NOT a bug:** the wrist now says *"Nothing committed yet — pick
up to three on your phone."* It is correct and it is unactionable, because
`committed_on` has no writer in the web app (see Phase 3 / the digest notes).
The watch is working and pointing straight at the pick-three gap. Both flavors' watch apps install,
launch and render on an Apple Watch Ultra 3 (watchOS 26.5). Every request from
the watch fails with **"Payload could not be delivered."** — `WCError`
`deliveryFailed`, surfaced verbatim by `WatchStore.send()`'s error handler. The
activation fix above (`30600ce`) did **not** resolve it.

**Verified correct, do not re-investigate:**

- `Shared/WatchProtocol.swift` is compiled into *both* targets (two `PBXBuildFile`
  entries, one file reference) — the message contract cannot have drifted.
- `WatchBridge.swift` is in the App target's Sources phase.
- Phone side implements `session(_:didReceiveMessage:replyHandler:)`, and every
  path through `handle()` returns a dictionary, so the reply handler always fires.
- The watch's `WKCompanionAppBundleIdentifier` resolves to the right flavor
  (`ryakel.boomerang.app` / `…app.dev`), confirmed in the built bundles.
- The failure is **not** range or pairing: `send()` guards on
  `session.isReachable` first and would say "Phone not reachable" instead.
  Reachable-but-undeliverable means the phone was there and not listening.

**The decisive unanswered question** — it splits the problem in half and every
next step depends on which way it goes:

> With the Boomerang phone app open in the **foreground**, does Refresh on the
> watch work?
>
> - **Works** → the phone side is sound and this really is specific to the
>   background launch, meaning the `AppDelegate` activation is either not in the
>   running binary or is insufficient on its own.
> - **Fails** → the background-launch theory is wrong entirely and the fault is
>   elsewhere. Do not keep building on it.

**Unrun checks, in order:**

1. Is iOS launching the app at all? Force-quit Boomerang, tap Refresh, then
   `xcrun devicectl device info processes --device <iphone-udid> | grep -i boomerang`.
   Absent = iOS is not launching it, which points at companion pairing rather
   than session activation.
2. Is it crashing on background launch? Phone → Settings → Privacy & Security →
   Analytics & Improvements → Analytics Data, look for `Boomerang` entries. A
   crash during background launch fails delivery exactly like this and no session
   code will fix it.
3. Wedged WatchConnectivity pairing state. This watch went through many
   install/uninstall cycles in one day, which is known to wedge it. Rebooting
   both devices is a legitimate reset here, not a shrug — but only after 1 and 2,
   because it destroys the evidence.

**Method note, earned twice in this session.** Two confident theories — "the
paired watch isn't a registered development device" and "the profile must list
watchOS in `Platform`" — were each argued from a plausible mechanism, never
tested against reality, and both were wrong; the second was baked into a doctor
check that then misdirected weeks of work. Measure before asserting, and when a
single cheap observation would split the hypothesis space, get that observation
first.

**Icons** live in `BoomerangWatch/Assets.xcassets` as `AppIcon` / `AppIcon-Dev`
(the dev configs select the latter, mirroring the phone app), generated from the
phone artwork. Two traps, both hit on 2026-07-26:

1. An icon set declared with **no `filename`** builds green and silently ships
   the grey placeholder crosshair — and on watchOS a missing icon is also a
   plausible cause of "App could not be installed at this time" (unlike iOS,
   which tolerates it). A passing build proves nothing here; look on-device.
2. The Xcode-15+ **single `1024x1024` "universal / platform: watchos" entry did
   NOT produce an icon** on Xcode 26 / watchOS 26.5 — still the placeholder
   after a clean rebuild. The set now provides **every size explicitly**
   (`idiom: watch` with `role`/`subtype`: notificationCenter 24/27.5/33,
   companionSettings 29@2x+29@3x, appLauncher 40/44/46/50/51/54, quickLook
   86/98/108/117/129, plus `watch-marketing` 1024), so nothing depends on Xcode
   generating sizes.

3. **`GENERATE_INFOPLIST_FILE = NO`** on this target, so nothing injected
   `CFBundleIconName` for us. Asset-catalog icons are looked up *by name* at
   runtime; with no name in the bundle plist there is nothing to look up and the
   result is — again — the placeholder. The plist now carries
   `CFBundleIconName = $(ASSETCATALOG_COMPILER_APPICON_NAME)`, which resolves
   per-flavor from the one file. (Ruling this out earlier by "the phone app has
   no `CFBundleIconName` either and its icon works" was wrong reasoning: the
   phone target gets the key merged in from actool's generated plist, which only
   helps a target whose asset catalog actually recompiled.)
4. Edits *inside* an `.appiconset` have repeatedly failed to invalidate Xcode's
   asset-catalog task — a rebuild reuses the old `Assets.car` and no
   `CompileAssetCatalog` line appears in the log at all. `scripts/ios-deploy.sh`
   now deletes the previous watch product before building, so the outputs are
   missing and actool is forced to run.

watchOS app icons must also be **opaque** — the Dev source PNG carries an alpha
channel, so it is flattened onto its own plate colour rather than copied across.

### The watch must be in the signing profile

Separate failure, same symptom, and the one that actually blocked installing:
automatic signing gave `BoomerangWatch.app` the **iOS wildcard** profile —

```
CodeSign .../Debug-watchos/BoomerangWatch.app
    Provisioning Profile: "iOS Team Provisioning Profile: *"    (1 devices)
```

The phone app got its own real profile, so `xcodebuild` succeeded,
`ValidateEmbeddedBinary` passed, the phone installed fine, and only the watch
refused, with a bare "App could not be installed at this time".

> **Retracted:** this section used to say the defect was that the profile's
> `Platform` is `[iOS, xrOS, visionOS]` with **no watchOS**. That is not a
> defect — a watch app embedded in an iOS companion is provisioned as part of
> the iOS app family, and that array is correct for it. The real defect is the
> `(1 devices)`: the wildcard covered only the phone. Once the watch was
> registered and the profile carried 2 devices, the **same bundle with the same
> `Platform` array installed on the wrist**. See "What actually gates a watch
> install" below.

Xcode falls back to that wildcard whenever it cannot issue a watchOS profile,
which is the case until the paired Watch is a **registered development device**.
That much was right. The conclusion drawn from it — "fix is on the Mac, not in
the repo" — was wrong, and cost several rounds of Mac-side errands that changed
nothing. Developer Mode was already on and the watch was already registered in
the portal. The repo was what kept the registration from happening; see the
stale-cache trap below.

Read the profile straight out of any built bundle:

```
security cms -D -i <bundle>/embedded.mobileprovision | plutil -p - | grep -A 4 Platform
```

The doctor does this automatically now.

**A watch that `devicectl` can see is not a registered device.** `xcrun devicectl
list devices` showing `available (paired)` only means Developer Mode is on and
the Mac can talk to it. Building the `Watch` / `Watch Dev` scheme against the
watch is what makes Xcode *request* a watchOS profile for it — but that request
fails unless the device is already registered:

```
error: Device "Ryan's Apple Watch" isn't registered in your developer account.
       The device must be registered in order to be included in a provisioning
       profile. (in target 'BoomerangWatch' from project 'App')
```

**`-allowProvisioningUpdates` does not register unknown devices.** It renews
profiles and mints certificates; it will not add a device, and it fails with the
message above instead. Register the UDID by hand at
[developer.apple.com/account/resources/devices/list](https://developer.apple.com/account/resources/devices/list)
under platform **watchOS** — a separate device class from iOS, so a watch filed
under iOS does not count. The giveaway that this was outstanding: the wildcard
profile reported **1 devices**, the phone.

Developer Mode on the wrist is necessary and not sufficient. Those are two
independent facts, they fail identically, and conflating them cost this
investigation several rounds.

### What actually gates a watch install

**Device coverage, not platform.** watchOS refuses a development-signed app
whose embedded profile does not list that watch in `ProvisionedDevices`. That
is the whole rule, and it is what the doctor now checks. Read it straight out
of any bundle:

```
security cms -D -i <bundle>/embedded.mobileprovision \
  | plutil -extract ProvisionedDevices json -o - -
```

The transition, same project, same Platform array, nothing else changed:

```
before registration:  iOS Team Provisioning Profile: *                        (1 devices)
after  registration:  iOS Team Provisioning Profile: ...dev.watchkitapp       (2 devices)
```

and the "after" bundle installed:

```
$ xcrun devicectl device install app --device 00008310-... \
    ios/build/Build/Products/Debug-Dev-iphoneos/App.app/Watch/BoomerangWatch.app
App installed:
• bundleID: ryakel.boomerang.app.dev.watchkitapp
```

(A first attempt returned `Failed to allocate RSD device
(com.apple.mobiledevice error -402653181)` — a transient tunnel error, not a
signing problem. Retry before investigating it.)

**The doctor's old `platform WRONG` check was a fabrication** and is the reason
this took as long as it did. It asserted watchOS had to appear in the profile's
`Platform`, was never once tested against a real install, failed every build for
weeks, and sent several rounds of work at satisfying a condition that did not
exist. Every other check in that script came from a real observed failure. This
one came from a guess. When adding a check, verify the thing it asserts actually
breaks an install first.

**`ios-deploy.sh` handles the whole watch side itself** — there is no separate
command to remember. Each run: builds the watch app (it is already a target
dependency), checks the bundle, and if the check fails while a physical watch is
visible, registers the watch, rebuilds once so the phone app embeds the
re-signed watch app, re-checks, and finally installs the watch app on the watch
directly. Registration is harmless when it was not the problem — it only builds
a target that was going to build anyway. The watch install is best-effort:
failing it never fails the run, since the phone app is already on by then and a
watch-side refusal is not a build problem.

`npm run ios:watch-register [config]` remains as a standalone escape hatch, and
`scripts/find-watch.sh` holds the device-selection rules so `ios-deploy.sh` and
`watch-register.sh` cannot drift apart on which watch they mean.

### `devicectl list devices` lies about Developer Mode

This is the root cause of everything above, and it took every other theory being
disproven by measurement before it turned up. The two commands disagree about
the same watch, at the same moment:

```
$ xcrun devicectl list devices          # cached record
watchOS  physical  disabled   Ryan's Apple Watch  30B4B8C9-...

$ xcrun devicectl device info details --device 30B4B8C9-...   # live query
• Developer Mode Status: Enabled (1)
```

`find-watch.sh` filtered on the cached `deviceProperties.developerModeStatus`,
so it returned an empty string. Everything downstream is guarded by
`[ -n "$WATCH_ID" ]`, so the register-and-rebuild branch silently never ran, the
watch was never used as a build destination, it never registered with the
account, no watchOS profile was ever issued, and signing stayed on the iOS
wildcard permanently. A green build, a passing `ValidateEmbeddedBinary`, and a
watch that refuses to install — all from one stale boolean.

**Never gate anything on the listing's copy of device state.** Enumerate with
`list devices`, confirm with a live `device info details` per candidate. Reject
only on an explicit live `Disabled`; a watch that gives no answer (asleep, off
the network) is returned anyway so the caller fails with a real error from
xcodebuild instead of vanishing.

**Two ids per device, and they are not interchangeable.** devicectl reports
`identifier` (a GUID, `30B4B8C9-…`) and `hardwareProperties.udid` (the real one,
`00008310-001605683C40E01E`). devicectl accepts either; `xcodebuild -destination
"id=…"` matches **only the UDID**, and `watch-register.sh` passes this script's
output straight to xcodebuild. An earlier comment in `find-watch.sh` claimed
watch UDIDs are plain UUIDs and the iPhone finder's hardware-UDID shape "does
not transfer" — a real Apple Watch Ultra 3 reports the same `00008310-…` shape
as the iPhone.

And the UDID is **not in the listing** for a watch — `list devices` populates
`hardwareProperties.udid` for the iPhone but leaves it empty for the watch,
which is exactly what makes "just read it from the JSON like the iPhone finder
does" look correct and fail silently. It appears only in the live response:

```
$ xcrun devicectl device info details --device 30B4B8C9-...
    • UDID: 00008310-001605683C40E01E
```

So `identifier` is the *query key* and the UDID is the *answer*: enumerate with
the listing, query live, return what the live response says.

Also worth knowing when reading profiles by hand: Xcode 16+ moved them out of
`~/Library/MobileDevice/Provisioning Profiles`. Prefer reading
`embedded.mobileprovision` out of the built bundle, which is what the doctor
does and what is actually signed.

The two watch schemes exist for exactly this reason — without a scheme whose
buildable is `BoomerangWatch.app`, nothing in the project can target the watch
as a destination, so the device can never register and automatic signing is
stuck on the iOS wildcard forever.

### Measure the bundle, not the build log

Every one of the traps above ends in BUILD SUCCEEDED and collapses into one of
two on-wrist symptoms — placeholder crosshair, or "App could not be installed at
this time" — which is why several fixes were shipped off log-reading and
screenshots and every one of them was wrong.
`npm run ios:watch-doctor [config]` (`scripts/watch-icon-doctor.sh`) inspects
the built bundle instead: bundle id, companion id, the embedded provisioning
profile's **name, platform list and device count**, `CFBundleIconName`,
`Assets.car` presence and size, and — via `assetutil --info` — whether the named
icon is genuinely compiled in. It checks both the standalone watch product and
the copy embedded at `App.app/Watch/`, since the embed phase will happily ship a
stale standalone product. `ios-deploy.sh` runs it after each build and warns
loudly (non-fatally — the phone app is still worth installing) when the watch
app has no usable icon.

Note for future artwork work: watchOS masks app icons to a **circle**, so
anything near the corners is clipped. The prod glyph clears the inscribed
circle; the Dev badge's full-width banner does not, and its ends are cut.

**Rebuild note:** this adds a NEW target, so the first build is the one case
where the one-liners may not be enough — see "First build of a new capability"
above. `buildImplicitDependencies` is on in both schemes, so `npm run ios:prod`
/ `ios:dev` build and embed the watch app automatically; if automatic signing
balks at the new `…watchkitapp` bundle id, run once interactively in Xcode
(⌘R) to register it, then the one-liners work headlessly again. The watch app
appears in the Watch app on the phone under Available Apps.

---

## Phase 7 — context awareness (📋 REQUESTED 2026-07-29)

**Two independent features.** They arrived in the same conversation and got
conflated once already; keep them apart. They share almost nothing — different
triggers, different data, different failure modes, and only one of them needs
location at all.

| | 7a — Arrival reminders | 7b — Away window |
|---|---|---|
| Question | "what should I do now that I'm here?" | "am I able to do home tasks at all this week?" |
| Trigger | crossing a geofence | a calendar event |
| Needs geolocation | **yes, unavoidably** | **no** |
| Needs a `places` table | yes | no |
| Platform | iOS-only | works everywhere |
| Acts | fires a local notification | proposes a vacation window |

The only thing they genuinely share is a definition of *home* — 7a as a region
to monitor, 7b as a point to measure "far from" against. Worth defining once.

---

### 7a — Arrival-triggered task reminders (needs geolocation)

**The ask.** "I have a task I need to do first thing when I get home. When I get
home, the app should detect that and notify me." The pattern exists in Reminders
and Things.

**Geolocation is genuinely required here** and there is no substitute. A calendar
cannot tell you that you just walked in the door. This is the case that justifies
the Always permission.

**Only the native shell can do this.** There is no usable web equivalent — the
PWA cannot monitor regions in the background. So this is an iOS-only capability
in a product whose feature set has otherwise stayed platform-neutral, and it
needs **Always** location authorization, which is the heaviest permission the app
would ask for. Worth being deliberate about: it is a real privacy ask for a
convenience feature.

### The constraint that shapes the whole design

iOS caps an app at **20 monitored regions**. Attaching a geofence per *task*
hits that wall immediately and then needs a prioritisation scheme nobody can
reason about — "why didn't it remind me?" becomes unanswerable.

So don't geofence tasks. **Geofence places.** A small `places` table (Home,
Work, the hardware store) with lat/lon/radius; tasks reference a place. You then
monitor ~5 regions regardless of how many tasks exist, and on entry the app asks
"what's waiting at this place?" That collapses the cap problem entirely and
matches how the request is actually phrased — "when I get home", not "when I get
to this one specific coordinate for this one task".

It also makes the common edit sane: move house once, not across forty tasks.

### Decisions to settle before code

- **Arrival is not an event, it is a routine.** You get home most days, often
  several times. A naive fire-on-entry means the same nudge every single
  evening until the task is done — which is precisely the alert fatigue the
  2026-07-24 Great Alert Deletion existed to end. Needs at minimum
  once-per-arrival-per-day, and probably "only when the task is actually live"
  (due, committed, or explicitly flagged for that place).
- **This is a LOCAL notification, not a server send.** iOS fires it on-device
  via `UNLocationNotificationTrigger` or the region-enter delegate — it never
  touches `pushNotifications.js`, so `notifsMuzzled` and the digest pipeline do
  not apply. That is a genuine architectural exception to "every send goes
  through the stack" and should be called out rather than discovered later.
  The *spirit* of the one-digest rule still binds: this has to earn its ping.
- **Quiet hours still apply**, and the app has to enforce them itself, because
  the OS won't.
- **Who owns the geofence set?** The server holds the truth; the phone syncs
  down the active regions. A task completed on the laptop must stop firing on
  the phone, which means the sync is part of the feature, not an afterthought.
- **Precise vs coarse.** iOS lets the user grant reduced accuracy. Home-sized
  geofences need precise location; the feature has to degrade honestly rather
  than silently never firing.

### Where it touches what exists

There is currently **no places concept anywhere** — the only coordinates in the
system are `weather_latitude` / `weather_longitude`, a single pair in settings.
So this is greenfield: new table, new native code, new permission flow, and a
new sync path. Not a small feature.

Nearest existing relatives are the `inside` / `outside` context tags and
`energy: 'errand'`, which already express "where does this happen" in a coarse,
manual way. Worth deciding whether places supersede or complement those before
building both.

---

### 7b — Away window / extending vacation mode (no geolocation)

**The ask, in the owner's framing.** "I already have a vacation rule. The issue
is remembering to set it. If I travel for a couple of days before I've
remembered, I've created an obligation where I have to go back and fix a bunch
of dates because I wasn't engaged to go poke at the app."

**The real problem is the cleanup, not the toggle** — and that reframing kills
the obvious feature.

#### What `vacation_mode` actually does today (measured, not assumed)

**It freezes the streak. That is all.** `server/db.js:1332` is its only
consumer; `src/store.js:917` mirrors it client-side. It does not suppress a
single notification and it never touches a due date.

`rolloverPlan()` in `server/taskModel.js` doesn't touch `due_date` either — it
un-commits committed tasks and increments `boomerang_count`. Nothing anywhere in
the system moves a due date automatically.

**So auto-setting vacation mode would not have prevented the date cleanup.**
The stated pain is unaddressed by anything currently shipped, and the feature
that looks like the fix isn't one. Building geofence-driven auto-enable first
would have solved a problem the owner does not have.

#### What actually removes the obligation

The valuable half is **retroactive repair over a window**, not detection:

> You were away Tue–Fri. 12 tasks came due in that window and are now overdue.
> Move them to this week?

One action instead of date surgery. And critically, it works *after the fact* —
which is the only kind of help that lands, because by definition the user wasn't
engaged with the app during the window.

**`vacation_mode` already has the window.** `vacation_started` and
`vacation_end` exist; they just only feed the streak calculation. Teaching that
existing window to (a) suppress while active and (b) offer bulk repair on exit
is the smallest change that solves the stated problem — and it can be set
**retroactively**, which is exactly the case that hurts.

#### Detect the window from the CALENDAR, not from location (owner, 2026-07-29)

> "What if instead of using geolocation for this specific part, we just use a
> calendar integration? I'm going to have them on my calendar that I'm going to
> be traveling, and you have AI — so it seems logical you could say, hey, you're
> in Wisconsin this week, probably can't be doing the tasks at home."

This is better than geofencing on every axis that matters, and it should be the
plan of record.

**It is ahead of time, which geofencing structurally cannot be.** A geofence
fires when you are *already gone* — by then the tasks have already come due and
the obligation the owner is trying to avoid has already been created. A calendar
event is known days in advance, so the window can be proposed **before
departure** and the mess never happens. Detection-on-arrival was always solving
the problem too late.

**It is stated intent, not inference.** "Wisconsin, Mar 3–7" is the owner
saying so. A geofence guesses from coordinates, which is what made the false-away
failure mode so dangerous. Provenance is clean by construction.

**It works when the phone doesn't** — dead battery, location denied, reduced
accuracy, a region event iOS never delivered. None of those matter here.

**It is nearly all existing parts.** `GET /api/gcal/events` already lists events
in a time range; OAuth with auto-refresh is done; the AI gateway is in place with
direct precedent for reading calendar data (`inferEventTime()`);
`weather_latitude` / `weather_longitude` already give a home reference to measure
"far from" against; and `vacation_mode` already carries the window. Compare with
the geofence path: new table, new native code, an Always permission, the
20-region cap, and iOS-only.

Design notes:

- **Pre-filter before spending a token.** Do not run AI over every event. Cheap
  structural filter first — multi-day or all-day events, carrying a location,
  within the next N days — then classify only those. "Lunch with Ben in Madison"
  must never trip this; a one-hour event is not travel.
- **Suggest, never act.** In the morning digest: *"You're in Wisconsin Tue–Fri.
  6 home tasks come due then — shift them to Saturday?"* One tap. It rides the
  existing digest rather than minting a notification, per the one-digest rule.
- **Provenance still binds.** If it moves dates, stamp the original and the
  reason on the task, same as everywhere else.

**Scope note, because this was conflated once already.** Geolocation is
unnecessary *for 7b specifically* — calendar covers planned absence, which is
nearly all of it, and retroactive repair covers the unplanned rest more cheaply
and with no permission at all. That says nothing about **7a**, which still wants
geofencing and has no alternative: a calendar cannot tell you that you just got
home. The two features are independent and 7a is not deprioritised by this.

If an automatic *location* trigger for 7b is ever revisited on top of the
calendar, the hazards below are what it has to answer for.

#### The failure that matters

**A false "away" silences your life, and silence is unfalsifiable.** If
detection misfires — phone off, Always authorization downgraded to When In Use,
reduced accuracy granted, a region event simply not delivered (which iOS does) —
the app goes quiet about everything home-shaped, and from the inside that is
**indistinguishable from having nothing due**. You would not notice for days.

This is the same failure shape as `last_sync_error` and the share-sheet list
fetch: an absent signal must never be silently rendered as a negative state.
Whatever ships, the digest has to *say* "12 home tasks suppressed — you're
away", never just show a short list. A suppression you can't see is a bug that
looks like a quiet week.

The inverse matters too: **exit and entry are not equally reliable.** If
returning home fails to clear the state, you stay muted at home, which is the
same catastrophe with a different trigger.

#### Never auto-change due dates for this

Suppression is reversible and leaves the data untouched. Rewriting due dates is
destructive: it mutates recorded intent on a *guess about your location*, and
per the data-durability invariant the original is gone unless provenance is
stamped at the moment of the change. A misfire that silently rewrites forty
dates is not recoverable by turning the feature off.

If bulk deferral is wanted, it belongs as an **explicit action on return** —
"you were away 6 days; move 12 overdue home tasks to this week?" — where a human
confirms once and the change is attributable. Location proposes; it never
disposes.

#### Extend the existing mode; never wire geofences to suppression

The mode already exists, so the rule is simply that location *proposes* the
window and never acts on it directly:

- `vacation_mode` stays visible, manually settable and clearable, and settable
  **for a past window**. A failed geofence then degrades to "set it yourself
  afterwards" — which is the existing workflow, only cheaper.
- It already generalises beyond location: travel, a sick day, a hospital stay
  all want the same treatment with no coordinate anywhere near them.
- The web app keeps working, since the mode isn't iOS-only even though one of
  its triggers would be.

Automatic entry should **suggest, not act**: "Looks like you're away — start
vacation mode?" One confirmation converts a risky inference into a cheap,
attributable decision. For an ADHD tool this matters more than usual — the
product only works if it is trusted, and an app that silently reshuffles your
commitments based on a guess spends that trust faster than it earns it.

#### Scale, which the naive version gets wrong

A home-radius geofence reports "not at home" the moment you leave for milk.
That is not *away*. Distinguishing "out for an hour" from "out of state for a
week" needs distance **and** duration thresholds, and those are exactly the
knobs that will be wrong for the first several months. Another argument for
suggest-then-confirm over silent action.

#### What it must not break

- `isNotifiable()` remains the single opt-in gate. Away mode is a *further*
  suppression on top, never a second parallel gate.
- The escalation ladder must pause rather than continue accruing while
  suppressed, or you come home to a fully escalated backlog for tasks you had
  no way to do.
- Crisis-class notifications must ignore the mode entirely.

## Notes

- **No Dockerfile / server-build impact.** `apiConfig.js` ships in the Vite
  bundle; `capacitor.config.ts` + `ios/` are dev/Mac-only. The server's runtime
  `COPY` list is unchanged. The web/PWA build is byte-for-byte unaffected (the
  interceptor is inert with no config).
- **`ios/` is committed to the repo** (since 2026-07-15). It carries two
  iOS-26/27-SDK fixes Capacitor 8's stock template lacks: the **UIScene
  lifecycle migration (TN3187)** — `SceneDelegate.swift` + the
  `UIApplicationSceneManifest` in `Info.plist` — without which the SDK refuses
  to launch the app (`EXC_BREAKPOINT` at startup), and
  **`BoomerangViewController.swift`** (the storyboard's root VC) which zeroes
  the auto-populated `obscuredContentInsets` so the layout viewport isn't
  shrunk by the safe areas (the app's CSS owns that via `env()`, same as the
  PWA). Do NOT regenerate with `npx cap add ios` — that resurrects the broken
  template; `npx cap sync ios` is the normal refresh path. Build output and synced assets (`public/`,
  `capacitor.config.json`, Pods/build/DerivedData/xcuserdata) stay gitignored.
  Signing (Team + bundle id) is per-Mac state in the pbxproj — set it once in
  Xcode after the first pull.
- **Token handling.** The `API_TOKEN` lives in `localStorage` (and, in Phase 2,
  an App Group / Keychain) on the device — not in the repo or the app bundle.
  Rotate it by re-running `scripts/auth-setup.js` and updating the device.

## Configurable alarm rules — Dev trial

[Alarm Rules](Alarm-Rules.md) extends AlarmKit through a separate explicitly
registered BoomerangAlarmRules bridge. Shared widget metadata supports configured
titles; the ordinary App native service stays disabled. Rule configuration is
source-linked and server-durable; explicit reviewed arming owns UUIDs on one phone.
Launch/resume performs read/cancel/outbox sync only, never automatic scheduling.
The same standard-Xcode check script builds both schemes. Dev installation still
uses npm run ios:dev; no audible test is initiated by build/install or the agent.

## Today widget (BOOM-61, 2026-11-24)

These widgets sit in the existing WidgetKit extension (`ios/App/AlarmProbeWidget/`), next to the alarm Live Activity. Its display name is now "Boomerang".
- **Families.** `TodayWidget.swift` defines kind `BoomerangToday` for small, medium, Lock Screen rectangular, circular and inline.
- **Data.** The app writes `widget-today.json` into the App Group through `BoomerangNative.setWidgetSnapshot`. The snapshot is built by `src/widgetSnapshot.js` and written by `src/widgetSync.js`: debounced on every task change and immediately when the app goes to the background. The widget reads only that file: no network, no tokens.
- **Timeline.** It runs now plus the next three midnights, so the list moves to a new day without the app.
- **Tap.** Opens `<scheme>://?open=today`, and the app switches to Today.
- **Signing.** The extension now has an entitlements file (`AlarmProbeWidget.entitlements`) with the App Group, plus `BOOMERANG_APP_GROUP` and `BOOMERANG_URL_SCHEME` build settings per configuration. The first build after this may need one interactive Xcode build to register the App Group on the extension's App ID, as `ios-deploy.sh` warns.
- **Adding it.** Long-press the Lock Screen → Customize → Lock Screen → add Boomerang "Today". For the Home Screen: long-press → Edit → Add Widget → Boomerang.

**Fresh data only (2026-12-06).** `src/widgetSync.js` writes only after a server hydrate since the app last came to the foreground, and stops writing once it goes to the background. A background launch, from an arrival check or the watch, boots from cached tasks and once stamped them with today's date. The widget now always prints its age, re-reads the file hourly, and says "Open to refresh" when the data is from an earlier day. Settings → Data → Today widget shows the last write and error, with **Update widget now**.

**Signing gotcha.** "Failed to load provisioned devices" in Xcode → Settings → Apple Accounts, or "No Accounts" from `xcodebuild`, was Apple's `PLA Update available`. Accept the updated Program License Agreement at developer.apple.com/account (the Account Holder may have to), then press Try Again.

**The widget refreshes itself (BOOM-64, 2026-12-13).**
- **What it fetches:** `TodayWidget.swift` calls `GET /api/widget/today` on every timeline refresh, every 30 minutes, though iOS may stretch that to fit its budget. It sends `x-widget-token` from the shared Keychain (`widget_token`), using the server base in App Group defaults (`boom_api_base`).
- **Failure:** offline, Tailscale down or no token yet, it shows the last file.
- **The token:** the app mints it once after a fresh hydrate (`POST /api/widget/token`, normal auth) and stores it via `BoomerangNative.setWidgetToken`.
- **What the token can do:** read that one route. Minting again invalidates the previous one. The device token pair is never involved.

## Private notes: the phone's half (BOOM-69, 2026-12-16)

Native: needs a rebuild. Everything is in `BoomerangNative.swift`; the full contract and the lock and cover rules are in [Private Notes](Private-Notes.md).

- The key lives in a Keychain item of its own (service `boomerang.private`), behind `.userPresence`, this device only, and only while a passcode is set. It is deliberately **not** in `BoomKeychain`, which every extension can read.
- The plugin's `load()` registers for `UIApplication` background and active notifications. This is the first lifecycle work in the plugin; app-delegate callbacks are not used because of the scene lifecycle.
- `Info.plist` carries `NSFaceIDUsageDescription`.
- What to check on the phone after the rebuild: the Notebook shows a Private notes row; setup asks for the Boomerang password once; Face ID opens it; the app switcher shows a lock instead of a card; coming back from the Home Screen asks for Face ID and returns to the same card; pulling down Control Center does not lock.

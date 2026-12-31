# Work status and authorization

## Release authority (2026-12-30)

The owner granted Relay standing permission to promote verified releases
after project checks, backup and rollback checks pass. The grant includes
the supporting release policy PRs. Keep the fresh release branch, merge
commit, protected staging branch and production readback. Hold new advisory
findings and changes outside the reviewed path for investigation.

## A new home screen (2026-12-28)

**Built (BOOM-82, [The home screen](Home-Screen.md)):** the phone app opens on one card at a time, with everything else one tap out. Approved from a drawing: the owner turned down a restyle as "same walls and a new coat of paint" and said of the restructure "Nah that looks better. Use the actual logos and stuff though". On `dev`; a production release needs its own approval.

**Verified:** 815 tests; the home and board browser suites in the real shell with every stylesheet loaded; the built app against a local server in light and dark. **Not verified:** on an iPhone.

**Fixed after the owner's first try (BOOM-83, 2026-12-29):** cards now leave in one movement and follow the finger, and the Throw sheet wears the new look. On `dev`.

**The rest of the app in the new look (BOOM-84, 2026-12-29):** every phone screen, sheet, editor, Settings page and dialog, and the desktop layout. One top bar and one bottom line everywhere; the tab bar and the More screen are gone. Checked by opening and photographing 140 phone surfaces in light and dark and 17 desktop ones. On `dev`. **Not verified:** on an iPhone. **Not approved:** a production release.

**Desktop matches the phone (BOOM-85, 2026-12-29):** the owner: "Use phone branding for desktop. Put old theme behind a settings toggle." Desktop opens on the home screen, its sidebar is the phone's list of places, and the Projects and Flight log pages carry those names everywhere. The older theme is a switch in Settings → General, off unless turned on. On `dev`. **Not verified:** on an iPhone.

**One header per screen (BOOM-86, 2026-12-30):** the owner sent a photo of Settings stacking two back controls and two titles. Settings, Lists and Quokka now have one of each.

**In production since v2.72.0:** the home screen, the new look, the desktop change and the header fix.

**Checklists ask "did you remember?" (BOOM-89, 2026-12-30):** the owner's first look at production found the home screen walking a daily checklist step by step. On the home screen a checklist is now one question with a one-tap answer, and an earlier day's list does not come back. In production since v2.73.0. No loop was changed. **Open, the owner's to decide:** whether an unanswered list closes itself at the end of its day, and whether the same change reaches the board, the loop's page, the widget and the watch.

**Not built yet:** a page per thing with its own conversation, the bottom line understanding a sentence.

## New direction: one front door (2026-12-27)

The rethink is done and recorded: [Product Context](Product-Context.md) → "Direction from 2026-12-27", and D026. The owner said "Yes write it up and start on the board".

**Built:** the board's first piece (BOOM-79, [The board](Board.md)). It is the first tab in every app since BOOM-81; the dev-only gate was removed after the owner asked "Why are you protecting an app I'm basically not using?" (2026-12-27). In production since v2.71.0. Not checked on an iPhone with real data yet. Open guesses from the drawing: tab names and section labels.

**Also fixed (BOOM-80):** "waiting N days" no longer resets when a waiting task is edited. The server had never been saving when a wait began. In production since v2.71.0.

**Not approved yet:** the assistant working in the background, its messages, the new loops, the real reminder lists, and the other feeds. Each gets its own ticket and a conversation first.

**Parked work this likely replaces:** the one-tap catch-up card (BOOM-75).

**A tap that came back (BOOM-92, 2026-12-30):** the owner answered a checklist in production and the card returned. Three ways a server copy could overwrite an unsent change were reproduced and closed (see Version History). In production since v2.73.1. Which of the three hit his phone is not proven.

**Shipping emails become packages without asking (BOOM-94, 2026-12-30):** the owner's example was a retailer's notice the scan never read, because Gmail files those under Updates. Shipping notices now get their own tracking-number pass and a number the rules are sure of is added with no review. In production since v2.74.0. Not verified against his mailbox.

**Widget tasks the home screen didn't show (BOOM-96, 2026-12-31):** the owner's widget named three loop tasks and the home screen said nothing needed him. A loop marked done for a task that was still open made the app hide the task while the widget counted it, and the hidden task stopped the loop making its next one. One shared rule now decides it, the spawn pass closes such a task instead of hiding it, and a test fails if the widget counts anything the home screen does not show (see Version History). In production since v2.74.1. Verified in the built app against a local server, not against his data: which path left his three tasks open is unknown. If his widget and home screen still disagree afterwards, the next step is reading those tasks and their loops from his data.

## Production release v2.74.1 (2026-12-31)

Release #1141 was promoted by Relay under its standing permission (Release authority, 2026-12-30), minutes after the fix merged to `dev`. The owner, asked separately whether to release it, also said "Yes". It carries the widget and home screen fix (BOOM-96) and the dev build's dependency advisory check. Web and server change; no database migration and no iOS change.

**Verified:** the production run finished with the image delivered and the deploy verified on v2.74.1; relink #1142 keeps `dev..main` at 0. **Not verified:** that the owner's widget and home screen now agree on his phone. His data cannot be read from here, and which path left his three tasks open is unknown; BOOM-96 stays open for that.

## Production release v2.74.0 (2026-12-30)

The owner said "Run it to prod" to release #1136, after being told what the change does and that it had not been checked against his mailbox. It ships one change: a shipping email's tracking number becomes a tracked package without a review tap, and shipping notices under Gmail's Updates tab are read for tracking numbers (BOOM-94). Server change in the email scan; no database migration and no iOS change.

**Verified:** the release check passed; the production run finished with the image delivered and the deploy verified on v2.74.0; relink #1137 keeps `dev..main` at 0. **Not verified:** that the owner's example email was picked up. That depends on which mailbox production is connected to and on auto-scan being on, and can only be seen on his side.

## Production release v2.73.1 (2026-12-30)

The owner said "Run it to prod" to release #1132, after being told what the fix covers and that the Dev deploy had failed at its delivery step. It ships one change: a tap is no longer overwritten by a server copy that arrives right behind it, and a write that failed in transit is retried on its own (BOOM-92). Interface only: no server, database or iOS change.

**Verified:** the release check passed; the production run finished with the image delivered and the deploy verified on v2.73.1; relink #1133 keeps `dev..main` at 0. **Not verified:** on an iPhone or against the owner's own data. **Open:** the Dev deploy for the same change (run on 2026-12-30) timed out twice connecting to the dev release endpoint, so the Dev app was not updated by it; production's delivery went through.

## Production release v2.73.0 (2026-12-30)

The owner said "Run it to prod" to release #1128, after asking what the new checklist card does. It ships the home screen's "Did you remember?" checklist card with its one-tap answer and Undo (BOOM-89) and a cleared build-tool advisory (BOOM-90). Interface only: no server, database or iOS change, and no loop, schedule or alarm was changed.

**Verified:** the release check passed; the production run finished with the image delivered and the deploy verified on v2.73.0; relink #1129 keeps `dev..main` at 0. **Not verified:** on an iPhone or against the owner's own lists. **Still the owner's to decide:** whether an unanswered list closes itself at the end of its day, and whether the board, the loop's page, the widget and the watch change the same way. BOOM-89 stays open for his read.

## Production release v2.72.0 (2026-12-30)

The owner said "Run it to prod" to release #1123. It ships the new home screen (BOOM-82, BOOM-83), the new look on every surface (BOOM-84), desktop opening on the home screen with the phone's names and the older theme behind a switch (BOOM-85), one header per screen in Settings, Lists and Quokka (BOOM-86) and a cleared dependency advisory (BOOM-87). Interface only: no server, database or iOS change. It built, deployed and verified on the first run (run 52664850921); relink #1124 keeps `dev..main` at 0.

**Not yet checked on a phone:** the home screen and the new look against the owner's real data. BOOM-82 to BOOM-86 stay open for his read on them.

## Production release v2.71.0 (2026-12-27)

The owner said "Merge it" to release #1115. It ships the board as the main screen (BOOM-79, BOOM-81), the waiting-clock fix with migration 066 (BOOM-80) and the direction write-up (BOOM-78). It deployed and reported v2.71.0 on the first check (run 52200039961). Relink #1116 keeps `dev..main` at 0. Web only, so no iOS rebuild.

**Not yet checked on a phone:** the board against the owner's real data. BOOM-79 stays open for his read on it.

## Production release v2.70.0 (2026-12-26)

The owner said "Fix the stuck phone copy and push it all the way through". Release #1108 ships the sync fix (BOOM-76, #1107) and the login gate fix already on `dev` (BOOM-74, #1105), plus build-delivery changes. It deployed and reported v2.70.0 on the first check (run 51991672493). Relink #1109 keeps `dev..main` at 0. Web only, no rebuild.

**Not yet checked on a phone:** that the first screen after launch shows today's tasks. BOOM-76 stays open until then.

**Next:** the owner is starting a rethink of what Boomerang is for. Nothing from it is approved to build. The one-tap catch-up card (BOOM-75) is parked and may not survive it.

## Production release v2.69.0 (2026-12-17)

The owner said "Run it to prod". Release #1097 ships private notes (BOOM-66, 67, 68, 69, 70) and the "Can't reach your server" message (BOOM-71). The release PR's first build failed at the smoke test: a fixed 2-second wait lost the race with 65 migrations. #1098 (BOOM-72) replaced the wait, and the release then deployed and passed the health check on the first attempt (run 49966947261). Relink #1099 keeps `dev..main` at 0.

Private notes are live on the production server but show only on an app build that carries the phone's half, so the production app needs a rebuild. Each app has its own key, so the production app also needs its own setup. **Released without a phone test:** when the release was cut the owner had not yet confirmed the Dev build, and the Swift had never been compiled.

## Private notes: in production, waiting for the owner's rebuilds (2026-12-17)

The owner approved the v1 design, the mock-ups and the build plan ("Yep go"); D025 records it. On `dev` under D017: the server (BOOM-66), the screens (BOOM-68), the phone's half (BOOM-69) and the export screen (BOOM-70). All four planned pieces are built, and v2.69.0 put them in production.

The Notebook row appears only on an app build that carries BOOM-69, so each app needs one rebuild. Then he tests with made-up cards.

Verified here: the node suite and a browser suite against the real routes. **Not verified:** the Swift has never been compiled, since there is no Xcode here. His compile check (`sh scripts/ios-alarm-probe-check.sh`) is the first real test of it. Also unverified: Face ID itself, the app-switcher cover, the iOS print sheet, and how iOS treats a save sent as the app goes to the background.

## Production release v2.68.1 (2026-12-13)

The owner said "Yes push them to prod". Release #1088 ships the dependency security fixes (BOOM-65, #1087): `npm audit` goes from 30 advisories (3 critical) to 0. It deployed and passed the health check on the first attempt (run 49116078524). Relink #1089 keeps `dev..main` at 0. Capacitor 8.7.1, which fixes the critical iOS proxy-path advisory, arrives with the next production iOS rebuild.

## Production release v2.68.0 (2026-12-13)

The owner said "Yes". Release #1085 ships the widget's self-refresh (BOOM-64): the server's `GET /api/widget/today`, the read-only widget token, and the Docker image's `src/` copy. It deployed and passed the health check on the first attempt (run 49112824563). Relink #1086 keeps `dev..main` at 0. The widget's background fetch arrives with the production iOS rebuild and one app open, which mints the widget token.

## Production release v2.67.2 (2026-12-07)

The owner asked for it: "I need this in prod". Release #1081 ships the widget's fresh-data gate and the Settings → Data → Today widget row (BOOM-63). The first deploy attempt failed because the runner never joined the tailnet (Portainer was unreachable; the image was already in GHCR). One re-run of the job deployed and passed the health check. Relink #1082 keeps `dev..main` at 0. The widget's age line needs the production rebuild.

## Production release v2.67.1 (2026-12-05)

The owner said "Yes to prod". Release #1077 adds turning a loop's alarm off from its task and per alarm in Settings (BOOM-62). It deployed and passed the health check (run 47534743500), and relink #1078 keeps `dev..main` at 0. Web-only, no rebuild.

## Production release v2.67.0 (2026-11-24)

Release #1073 deployed and passed the health check (run 45397510415): alarm rules are served in production, and the Today widget's web half is live. Relink #1074 keeps `dev..main` at 0. The native half (production alarm code, the widget) arrives when the owner runs the compile check and rebuilds the production app.

## Alarms in production and a Today widget (2026-11-24)

The owner asked for both: prod equal to dev, and a widget because he forgets to open the app (D024: BOOM-60, BOOM-61). Built on `dev`. The release to `main` follows the owner's explicit ask. He then rebuilds the production app; the first build may need one interactive Xcode build for the widget's App Group.

## Production release v2.66.0 (2026-11-23)

The owner said "Go" on release #1069, and it deployed and passed the health check (run 45224619165). It includes the weekly review, calendar blocks, the end of calendar push and the loop mode sheets. Alarm and arrival code ships but stays off outside dev (D015). Turning that on in prod is an open question to the owner: it needs a server change, a web change and a production iOS rebuild. Relink #1070 keeps `dev..main` at 0.

## Week, blocks and a big release (2026-11-23)

Built on `dev` (D023): the Friday weekly review with week priorities (BOOM-59), calendar blocks (BOOM-57), and retiring the calendar push (BOOM-58). The owner asked to "get this into dev and make one massive push to prod". The release PR goes to `main` only after the dev deploy is checked and he gives the go-ahead. Since v2.65.0 the release also carries the alarm fixes (BOOM-53..56), which stay off outside dev. Alarm fixes since 2026-11-21 are confirmed on the phone: re-arm after Turn off works (BOOM-56 closed).

## Production release v2.65.0 (2026-11-21)

Keep on Today is in production. So is the alarm interface code, which stays off outside dev (D015). Deploys now run on Ubuntu 26 with Tailscale action v4. D021 has the detail.

## Keep on Today in dev (BOOM-52), location trigger next (2026-11-21)

Keep on Today is built: quick add, both editors, the quick editor chip, the Tasks row sheet, and Quokka. The location trigger is the next build (D020). It needs native code and an iOS rebuild, and the owner chose to do Keep on Today first.


The owner approved the mockup ("Ok. Let's try it in dev").
- A loop's page gets an Alarm card. Today gets "Alarm today". Settings → Alarms becomes an overview, and the raw form is gone.
- Decisions: renewal is offered, never automatic; the done button doesn't complete the loop; the form leaves Settings.
- Still Dev-only: D015 holds, and enabling in production needs separate approval.
- Owner device evidence so far: the sound test rang with the phone locked. No alarm armed from the new card has been tested on the phone yet. That's next, and it's web-only, so no rebuild beyond the one BOOM-38 already needed.


Everything in the Kept 2.0 table below is in production. The owner asked for
it ("it's time to start moving this all to production"), and promoted the CI
fix separately ("yes, promote it once it's merged"). D019 has the detail.

- Release #1043 built v2.64.1, but the image never deployed. GitHub's new
  `ubuntu-latest` (Ubuntu 26) image broke the Tailscale step, so the runner
  never reached Portainer.
- #1045 pinned both build workflows to `ubuntu-24.04`. #1046 promoted that
  fix. A manual run on `main` (workflow 44911059431) joined the tailnet, sent
  the webhook, and the health check confirmed the server is on v2.64.2.
- #1044 and #1047 relinked `dev` with `main` after each release.
- Follow-up (BOOM-50): the build workflows went back to `ubuntu-latest` (Ubuntu 26) once `tailscale/github-action@v4.4.0` was proven to connect there. v2 needed `sudo -E`, which Ubuntu 26's sudo-rs ignores.
- The production iOS app needs no rebuild. The Dev app needs one rebuild for
  BOOM-38.

## Kept 2.0 beyond Today (2026-11-15)

Claude took over from Codex on 2026-11-15. The Kept 2.0 redesign had reached
only the Today screen; everything else still ran on points, rallies and red
overdue rows. Owner decisions are in D016. Tracked in It's a Plan:

| Ticket | Work | State |
|---|---|---|
| BOOM-33 | Remove points and rally app-wide; Analytics counts completions; classic Today gated off | Merged to `dev` (#1034); in production (v2.64.2) |
| BOOM-34 | Carry the Kept 2.0 type (Fraunces/DM Sans variable) to every mobile surface | Merged to `dev` (#1035); in production |
| BOOM-37 | Tasks list on Kept 2.0 rules: Worth doing next, quiet Slipped card, grouped cards | Merged to `dev` (#1036); in production |
| BOOM-38 | Dev iPhone build takes web updates again (only native changes need a rebuild) | Merged to `dev`; in production. The Dev app needs one rebuild to pick it up |
| BOOM-35 | Loops grouped by mode (Reminder / Checklist / Practice / Autopilot); no trails or counts; marking a day closes the cycle's task | Merged to `dev` (#1038, audit fixes #1039); in production |
| BOOM-36 | Today shows every chosen Google calendar (picker in Settings; timed in Coming up, all-day at the top, a week ahead) | Merged to `dev` (#1041); in production |
| BOOM-41–45 | Analytics Loops tab last-done only; delete a loop; Not now synced across devices; desktop rail Due today; loop GCal series persisted and owned by the loop | Merged to `dev` (#1040); in production |
| BOOM-46 | Remove the daily goal, catch counter and achievements ("game dressed up") | Merged to `dev`; in production |
| BOOM-40 | Loop editor uses the loop page's mode names; Autopilot can be made there. Plus fixes from a full audit of everything shipped 2026-11-15/16 (loops, Tasks list, points leftovers, iOS type, Dev OTA) | Merged to `dev` (#1039); in production |

Desktop is deferred by the owner. BOOM-32 (Kept 2.0 Today) is closed; its
open Loops question moved to BOOM-35.

**Standing authority (owner, 2026-11-15):** "you are always permitted to run
the runs to push the app in dev." Merging PRs into `dev`, and the automatic
`boomerang-dev` deploy that follows, need no per-PR approval. Not covered:
promoting to `main`/production and rebuilding or installing the iOS app; for
those, tell the owner when one is needed and wait for their go-ahead (D017).

**iOS note:** both apps take web changes over the air from their server. The
Dev build pinned its packaged UI during the alarm experiment; BOOM-38 removed
that, which itself needs one rebuild. After that, only native changes need a
rebuild, and the owner is told to rebuild only then.

## Alarm rules: code in production, feature Dev-only (2026-11-15)

Release #1032 put the alarm-rule code on `main`, and production workflow
43725385116 deployed and verified it. Arming stays Dev-only by the owner's
choice (D015): the API returns 403 off dev and the client requires the Dev
native build. Enabling it in production needs a physical-device test matrix
and separate approval. The section below is the pre-release snapshot.

### Pre-release snapshot: configurable task/routine alarm rules

The owner requested accumulated dev changes promoted to production, then the next
batch built in dev. Release #1029 deployed v2.62.0 and #1030 reconciled ancestry.
The active batch adds reusable source-linked alarm configuration, not a hard-coded
pickup feature. Owner-approved controls and pickup configuration are in D014 and
[Alarm Rules](Alarm-Rules.md). No schedule has been created/armed by the agent.

Implementation is in isolated branch claude/pickup-alarm-trial. The native
status-only simulator check, 29 alarm tests, browser suites, lint and both CLI
native builds pass; physical alarm-rule flows remain unrun. Original local
Watch/SPM edits and untracked files remain in the original checkout. Dev-only UI,
API and native gate protect the trial; no next-batch production deployment is
included. Native physical-device behavior still requires owner-led evaluation.

Previous batch: #1028 merged/staging passed at dev-5175d22. Phone source 5138c77
was installed as v2.61.1-20-g5138c77; readiness, resumed controls and probe device
results are recorded in [AlarmKit Probe](AlarmKit-Probe.md). Current PR/evidence
will supersede that installation only when a newer native build is actually installed.

## Product experience context

The owner requested conversation/recommendations before new implementation,
then authorized a walkthrough of ordinary-day and Wednesday pickup, missed alerts,
repeated snoozing and "Leaving now." [Draft](School-Pickup-Experience.md).
One coordinated pickup responsibility is accepted direction. The owner supplied
2:00 PM departure on other pickup days, 1:30 PM on Wednesdays, normally Silent,
and iOS 27. Alert delivery/persistence, any Watch specifics and a separate pickup
confirmation remain open. AlarmKit is the recommended candidate to evaluate; its
OS requirement is met. The subsequent authorization above permits the isolated
native experiment; the full pickup feature is still a design draft. No external
calendar/messaging action or deployment is authorized by that product discussion.


## Delivered: execution reliability E1–E5 (2026-11-14)

The owner's [standing authorization](https://github.com/ryakel/boomerang/issues/1018#issuecomment-6869543997)
covered implementation, tested incremental dev merges and automatic staging.
All five implementation increments are merged into `dev`:

| Increment | Integrated PR | Scope/evidence |
|---|---|---|
| E1 | [#1022](https://github.com/ryakel/boomerang/pull/1022) | [Approval identity and durable evidence](Execution-Records-E1.md) |
| E2 | [#1023](https://github.com/ryakel/boomerang/pull/1023) | [Supported local Undo and stale edits](Local-Undo-E2.md) |
| E3 | [#1024](https://github.com/ryakel/boomerang/pull/1024) | [Stop/recovery, held queues, cursors](Stop-Recovery-E3.md) |
| E4 | [#1025](https://github.com/ryakel/boomerang/pull/1025) | [External evidence and supported Undo](External-Recovery-E4.md) |
| E5 | [#1026](https://github.com/ryakel/boomerang/pull/1026) | [Explicit capture authority](Explicit-Capture-E5.md) |

Final implementation tip: `347e0e23062cb90cb66c2062e6745531d7f2be3d`.
[PR CI 43547693062](https://github.com/ryakel/boomerang/actions/runs/43547693062)
succeeded, including Node 22 tests, build, smoke and PR Docker image.
[Combined dev/staging run 43547847983](https://github.com/ryakel/boomerang/actions/runs/43547847983):
**succeeded**. Image publish and Portainer redeploy succeeded (HTTP 204);
the health/version check confirmed `dev-347e0e2` on its first attempt. This is
workflow evidence, not an independent live-user-data exercise.

Final local evidence: **754/754 across 43 offline test files**, **92/92 targeted
execution tests**, authenticated Chromium mobile/desktop recovery and capture,
including lost responses, UI retry identity, Undo and unsafe-Undo refusal. Build
passes; lint 0 errors / 13 existing warnings. Required audit: 31 existing findings
(2 critical, 11 high, 15 moderate, 3 low); dependencies unchanged. No user data,
live integration or paid model was used in this evaluation.

At that historical delivery checkpoint, production main remained e9563d0;
subsequent approved production release #1029 deployed v2.62.0.
Claude defaults, provider migration and original P2–P5/paid benchmarks remain
outside this delivery. The bounded E1–E5 implementation authority is consumed;
new implementation scope requires a new user direction. Product discussion and
read-only investigation can continue normally.

Supported-operation/privacy/durability limits are part of delivery: this is not
universal Undo or exactly-once remote execution. Initial revisions lost with a
provider acknowledgement may prevent Undo; Trello cleanup has no conditional
DELETE; inverse/history content remains in existing plaintext DB/backups with no
invented pruning policy. See the [plan tracker](Execution-Reliability-Plan.md).

Earlier workflow history is preserved in issue #1018: E2/E3 staging succeeded;
E4 post-merge run 43545954819 timed out in a 500-event disk test before deployment.
E5 increased only that test's budget, retaining its assertions. Latest evidence
above supersedes earlier implementation/review-pending labels below.

## Historical handoff snapshot

As of 2026-11-13; checked against dev `fbae46df6f528c3cf5504326746debdf66b47e37`
and issue [#1018](https://github.com/ryakel/boomerang/issues/1018). Refresh from
current code, user instructions and issue comments before continuing. This
snapshot complements the [decision log](Decision-Log.md), not a standing approval.

| Work | State | Authority / evidence |
|---|---|---|
| Architecture audit and evaluation design | Completed | [Investigation report](https://github.com/ryakel/boomerang/issues/1018#issuecomment-6842489957). Findings distinguish implementation from plans. |
| P1 synthetic fixtures, isolation and reproducibility | Completed and merged into dev | [Approval](https://github.com/ryakel/boomerang/issues/1018#issuecomment-6842559084), [PR #1019](https://github.com/ryakel/boomerang/pull/1019), [test evidence](https://github.com/ryakel/boomerang/issues/1018#issuecomment-6842854543). No runtime files/seams changed. |
| P1 merge's staging deployment | Previously approved for this merge only; workflow succeeded | [Recorded approval/merge](https://github.com/ryakel/boomerang/issues/1018#issuecomment-6843294678), [run 43361763071](https://github.com/ryakel/boomerang/actions/runs/43361763071). Production main unchanged. |
| Workspace product/decision documentation | Current documentation-only proposal | Product-owner handoff; file organization remains proposed. No merge or deployment included. |
| Additional isolated tests/reproduction | Within P1's authorized boundary if needed | Current 19 cases cover the requested baseline; do not invent more work merely to “resume” a completed phase. Record a concrete gap before extending tests. |
| Execution reliability E1 | Merged into dev | Owner requested merge/move on; #1022 integrated at e7246da, staging workflow 43476293571 succeeded. [Evidence](Execution-Records-E1.md). |
| Execution reliability E2 | Authorized; implementation prepared for review | Next increment under the owner's “Merge it and move on.” [Scope/evidence](Local-Undo-E2.md). No E2 merge or deployment authority. |
| P2–P5 / agent extraction, new provider adapter, paid benchmark, rollout | Not authorized | P1 review limits; preserve current Claude defaults. Existing utility OpenAI support is not authorization to switch models or migrate Quokka. |

## Engineering evidence and limits

- P1: 19 characterization cases; adjacent suites: 131 tests. PR CI passed on
  Node 22; local P1 runs passed on Node 24. Green `REPRO` checks mean current
  risky behavior was reproduced, not repaired.
- Handoff recheck on merged dev: all 19 P1 cases passed again on Node 24.22.1;
  no tests or runtime code were changed in the documentation proposal.
- Reproduced: concurrent duplicate commit, uncertain external retry, stale
  staged writes/rollback, abort during commit, partial/failed compensation,
  irreversible delete, restart/session loss and event rollover. Sequential
  retry after a completed commit did not duplicate its event.
- Harness uses disposable synthetic DBs, fake integrations/notification sinks
  and verified network fences. It is component-level evidence, not a full
  browser/HTTP/model-loop or live-service evaluation. Disk checks follow an
  explicit flush; they do not establish crash-window durability.
- Existing docs can overstate behavior: Quokka notes describe “atomic” execution,
  while P1 proves partial external effects; Architecture.md includes legacy
  data-flow/test descriptions. Inspect actual tools, `commitPlan`,
  `useAdviser.js` and package scripts before making current technical claims.
- P1 audit recorded 31 existing dependency vulnerabilities, including two
  critical; dependencies/lockfile were unchanged. Counts are dated evidence,
  not a current audit or authorization to update dependencies.
- The handoff's fresh audit reports 32 (2 critical, 11 high, 16 moderate,
  3 low) against the same unchanged lockfile. Advisory counts can change
  independently of repository changes; no remediation is included here.

## Next action

Review the E2 implementation PR. It adds supported local Undo and stale-edit
guards; full Stop recovery and external Undo are still separate. The text below
is the historical handoff snapshot; current authority is E2 as recorded above.

Review this handoff's documentation proposal; the merged P1 suite was rechecked.
There is no remaining P1 implementation to restart. Review the risk register
and discuss a bounded reliability increment next; obtain authority for runtime
changes before implementing it. Audience is settled: owner's daily use first,
with future expansion possible (D005). Capture authority, Stop, irreversible
actions, completion evidence and restart guarantees are open product questions
in the decision log. They do not block isolated testing or product discussion.

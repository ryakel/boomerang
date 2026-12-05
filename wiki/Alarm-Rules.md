# Configurable task/routine alarms — dev trial

Status: implementation for the next dev batch, following production v2.62.0.
No live alarm rules have been created or armed by the agent. Native behavior
beyond compilation still requires owner-led device evaluation.

## Product and authority

The owner requested production promotion and then the next batch in dev, chose
active alarms, and corrected the implementation direction to reusable alarm
support around tasks/routines rather than hard-coded pickup behavior. Controls:
editable snooze; Stop silences its cue; a separate configurable acknowledgment
cancels the date's remaining cues without completing the source. No messaging.

Pickup is configuration, not a code path: Wednesday at 13:30, other dates on
demand at 14:00, America/Chicago; early cue five minutes before, then target;
five-minute Snooze; “Leaving now” acknowledgment. The target wins if an early
Snooze would cross it. After target, native Snooze can re-alert after five minutes.
No unrequested automatic post-target escalation. These values are not seeded,
armed or compiled into application policy. They can be entered in the editor.

## Configuration and review

**Interface (BOOM-51, 2026-11-21).** An alarm is set on the loop it belongs to, not in Settings.
- **Loop page:** an **Alarm** card (`src/kept/AlarmCard.jsx`) has a row for each of these:
  - when it rings (a time per weekday);
  - the first warning;
  - snooze;
  - the done button's text;
  - one-off changes.
- **The card also shows:** a preview of the next three, and Arm / Re-arm / Turn off.
- **When-it-rings sheet:** day chips, a time per day, and one-off dates (skip, or ring at a time).
- **Today:** `src/kept/TodayAlarm.jsx` shows today's armed alarm with its done button, then a "done at" line. It also mentions an arming that's about to run out.
- **Settings → Notifications → Alarms:** now an overview of what this phone holds, plus Cancel all. The raw rule form is gone.
- **Where the rules live:** state, the arming window, renewal and summaries are pure, in `src/alarmRuleModel.js`, pinned by `scripts/alarmRuleModel.test.mjs`. `scripts/alarmRulesBrowser.test.mjs` drives the card, Today and the overview against the real routes and a fake native daemon that behaves like the Swift readback.
- **Not covered yet:** alarms on one-off tasks. The server still supports them, but the task editor doesn't have the card yet.

**One arming is the next 16 occurrences.** The phone holds at most 16, and arming sends it the whole plan, cancelling anything left out. So `applyAlarmRulePlan` sends the next 16 across every rule this phone owns, in time order, never the full 28-day plan. Before this, a five-day-a-week rule (20 in 28 days) was refused outright. The card says how far an arming reaches.

**Telling "armed" from "changes waiting".** The phone's readback has keys, targets and states, but no lead or snooze. So:
- the card compares the armed targets with the plan, only up to the last armed date, because a window that slides forward is a renewal, not a change;
- it also compares the revision this phone last armed (`boom_alarm_armed_revisions`). That's a UI hint only; losing it just falls back to comparing times.

**Renewal is offered, never done.** Within five days of the last armed date, with more of the plan left, the card and Today ask for a re-arm.

**Rule fields, unchanged since the trial:** weekly clocks; dated overrides, including skip dates; IANA timezone (defaults to the phone's); early-cue minutes; snooze minutes; acknowledgment label. Dates override weekly entries. There is no calendar write, new task creation, automatic message or provider call.

Saving persists configuration but never adds an alarm. Disabling a rule or
holding an inactive/conflicting source can cancel existing owned alarms. Arming
requires a separate explicit button and a fresh, unchanged server preview.
The trial plans 28 calendar days and accepts at most 16 occurrences (32 cues).
Schedules do not automatically renew: the preview says through which date the
phone is covered. Existing accepted cues that disappear from iOS are not recreated.
Cancelled dates also stay retired on this phone; automatic rearming is excluded.

A source with an ordinary reminder remains held to avoid duplicate local or
Reminders-mirror bells. Clear its ordinary reminder deliberately before arming.
Known task completion/routine pause or enabling an ordinary reminder cancels
owned rule alarms during the existing task/routine refresh. Confirmed server-side
source deletion/inactivity and disabled rules are reconciled on launch/resume.
Routine completion/skips suppress only their dates, preserving future weeks.
Offline phones cannot learn changes made on another device; cached alarms remain
until they reconnect or the owner cancels them locally.

## Persistence and ownership

Migration 063 stores rules/receipts in `alarm_rule_state`, outside whole-blob
settings sync and dev reseeding. Dedicated authenticated dev-only endpoints
validate the model, enforce revision checks and bind each rule to one native
phone identity. Another phone cannot edit/arm it. There is no takeover operation.

The phone keeps an atomic JSON ledger in Application Support, protected until
first unlock. Namespace-derived UUIDs belong only to this subsystem, separate
from the disposable probe and external Clock alarms. Owned IDs are persisted
before scheduling, and every schedule/cancel reads daemon state back. Lost
responses/interrupted writes remain uncertain and are never blindly replayed.
Native operations serialize across awaits. Alarm changes while owned alarms are
ringing/snoozed are refused until the owner acknowledges or cancels them.

An acknowledgment is saved locally before cancellation, with an outbox that
survives reopening/offline use. Server sync is idempotent and preserves the
original label/time. Local success and pending server sync remain distinct in
UI. It records the owner's declaration, not evidence of real-world departure,
arrival or pickup. Only today's occurrence can be acknowledged in its timezone.
No automatic retention pruning was introduced.

Early Snooze uses an owned App Intent. It stops the early cue and reschedules it
only if the requested snooze ends before the independently scheduled target.
Otherwise it leaves the target in place. Target Snooze uses AlarmKit countdown.
The widget uses the configured title without giving Stop completion semantics.

## Verification and limits

Pure calendar tests cover configurable clocks, weekly/on-demand/skip precedence,
fixed timezone/DST and expired/acknowledged occurrences. Store/API tests cover CAS,
phone binding, source uniqueness/holding, idempotent acknowledgment, production
rejection, migration, reseed survival and database reopening. Browser checks drive
the real editor/client with real Capacitor proxies and a fake native daemon at
320/960px: save without arm, explicit arm, acknowledgment sync and no rearm on load.
Native App Dev/App simulator builds and widget packaging are checked separately.

These tests do not prove native App Intent execution, offline file durability
through device restart, countdown delivery, source-cancellation timing or physical
sound. Focus-on/offline/restart and detailed Watch routing from the probe matrix
remain unverified. The Xcode bridge opened after owner approval, but its GUI build reported stale
package products. Normal CLI builds passed. CLI simulator cold launches verified
actual getStatus registration, stable persisted identity across two launches,
notDetermined permission, empty cue/receipt ledgers and builtin-ready, without
calling permission or scheduling methods. This is a native status-only pass. Owner initiates audible tests. Existing Clock alarms
remain the comparison until the real trial is evaluated.

### Verification checkpoint

29/29 alarm policy/bridge/lifecycle tests pass, including migration/reseed/reopen
persistence and routine completion/skip dates. Both browser suites pass at
320/960px with source completion cancellation and stale preview rejection.
Lint: 0 errors/13 existing warnings. Audit: 31 existing findings (2 critical,
11 high, 15 moderate, 3 low), unchanged dependency versions. App Dev and App
CLI builds and widget packaging pass. Native status-only cold launches preserve
identity without prompting or creating cues. Physical arming/snooze/acknowledgment
remains unrun; no new production deployment is part of this batch.

### Owner device check, 2026-11-21

Before BOOM-51, the owner ran the Settings sound test on the Dev phone: "The alarm went off with sound while the phone was locked."

Not reported this time: Snooze re-alert, Stop, Cancel-before-fire, and Silent switch position. The 2026-11-14 probe results in [AlarmKit Probe](AlarmKit-Probe.md) still cover those.

No rule alarm, meaning one armed from the new card, has been tested on the phone yet.

## Arriving as done (BOOM-53, 2026-11-21)

A rule can carry an optional **arrival** place: `{ enabled, latitude, longitude, radius (150 m default, 50–1000), label }`, validated in `server/alarmSchedule.js`. The owner's decisions are in D020.

- **Saving the place.** "Use where I am now" (`currentLocation`, which needs While Using) or an address (`geocode`, CLGeocoder on the phone). Map picking is a future option. Saving with arrival on asks for Always.
- **Arming.** `applyAlarmRulePlan` sends `places` for the armed rules whose arrival is on. The phone stores them (`AlarmRulesDisk.places`) and monitors a circular region per place, only while that rule has a cue still to come or one within the hour after its target (`syncRegions`).
- **Switching off.** Turning arrival off doesn't wait for a re-arm. Every sync tells the phone to `dropPlaces` for rules whose arrival is off, and that never touches a cue.
- **On entry.** `ArrivalMonitor` is a single `CLLocationManager`, created in `AppDelegate` so iOS can relaunch the app for a region entry. It hands the event to `AlarmRulesService.arrive`, which:
  - picks the rule's target cue nearest now, within **±1 hour** (`ArrivalMonitor.window`, mirrored by `ARRIVAL_WINDOW_MINUTES`), counting at most once per occurrence;
  - writes a durable `ArrivalReceipt` first;
  - cancels the occurrence's remaining cues, the same as the done button;
  - posts a quiet notification: a banner, no sound.
- **Sync.** `syncAlarmRuleState` records the day on the server (the existing `/ack`). Then it calls the app's arrival handler, which marks the loop day done through `handleMarkLoopDay`, the same stamp-and-close path as the loop calendar. Only then does it mark the arrival synced. If loops haven't loaded yet, the handler throws, so the arrival stays pending and nothing is lost.
- **No server call from native code.** It stays within CLAUDE.md's native credential rules.
- **Storage compatibility.** `places` and `arrivals` are optional fields on the phone's alarm file. A file from before BOOM-53 lacks them, and a required field would fail to decode and mark the whole store unreadable.
- **Checked in this environment:**
  - `scripts/alarmRules.test.mjs` covers arrival validation and storage;
  - `scripts/alarmRuleModel.test.mjs` covers arrival wording on Today, the window and the arrival row's states;
  - `scripts/alarmArrivalBrowser.test.mjs` drives the card, arming, an arrival, the sync and switching off, against the real routes and a fake phone written to mirror the Swift.
- **Not checked here:** the Swift has not been compiled in this environment (there's no Xcode). It needs the owner's Dev build and a real arrival.

## Armed alarms update on save (BOOM-55, 2026-11-21)

D022 records the decision. The first arming is a deliberate tap. After that, `AlarmCard`'s save re-arms when the rule was already armed (status armed or changes waiting), is still enabled, isn't held, and alarm permission is granted.

The re-arm goes through `applyAlarmRulePlan`, so the stale-plan check, the 16-occurrence cap and the place hand-off are unchanged. The card then says "Updated on this phone."

Turning a rule off never re-arms; the sync cancels it. A failed re-arm leaves the card on "Changes waiting", with the error and a Re-arm button.


## Arming schedules cancelled days again (BOOM-56, 2026-11-21)

On the Dev phone, Turn off → Turn on → Arm did nothing. The card stayed on "Not armed yet" with no error.

**Cause.** The native apply skipped any cue its ledger had marked cancelled. The skip existed to keep a stopped alarm from coming back. But Turn off cancels every upcoming day of the rule, so the next arming skipped all of them. The same skip hit:
- a day dropped and added back (the likely cause of the earlier stuck "Changes waiting");
- days the 16-slot window let go of and later took back;
- an accepted cue that iOS no longer lists.

**The rule now.** A deliberate arming (Arm, Re-arm, or a save re-arm on an armed rule) schedules every plan entry that isn't already live and unchanged. A re-created cue gets a fresh id.

**What still never comes back:**
- an alarm you stopped: the plan holds only times still ahead, and an early cue whose time has passed is skipped;
- a day with a done-button receipt;
- a day with an arrival not yet synced to the server, which lives in its own store on the phone.

Launch and resume still never schedule anything.

**Why the tests missed it.** The browser fixture re-scheduled cancelled cues, which the Swift never did. Both alarm browser suites now share `scripts/alarmNativeFixture.mjs`, which mirrors the Swift apply. `ALARM_NATIVE_RULES=before-boom-56` replays the old skip and fails at Turn off → Turn on → Arm. A change to the Swift apply must change that file in the same commit.

`useAlarmRules.run` also used to clear a failed re-read when the operation itself had succeeded. The card then showed stale state with no hint. The re-read's error now shows.

**Saying why.** When the card reads "Changes waiting", a line under the badge (`changesWhyText`, from `alarmCardStatus().why`) names what differs. For each missing day it gives the phone's own state:
- `cancelled`;
- `not-listed` (accepted but iOS no longer lists it);
- `uncertain`;
- `absent`;
- `marked done` (a receipt or an arrival on the phone).

A day that still reads cancelled right after an arming means the phone didn't schedule it.

**Errors stay put.** `useAlarmRules` keeps a re-read error (cleared by the next good read) apart from an action's error (kept until the next action). They used to share one slot. The `boom-alarms-changed` event each action sends made the same card re-read and wipe its own error within a second, so a refused Re-arm only flashed.

## When iOS refuses an alarm (BOOM-56, 2026-11-22)

On the owner's phone, Re-arm failed with "com.apple.AlarmKit.Alarm error 0". AlarmKit documents one error, `maximumLimitReached`, and Apple's DTS FAQ says there is "no set number as a limit". The device decides based on its state. The browser tests can't model this, so the phone handles it itself:

- **Retry once.** A refused schedule is retried after one second, because a re-arm cancels a cue right before replacing it and that slot may not be free yet.
- **No permanent block.** A schedule that still fails marks its cue cancelled, so the next arming schedules it again. It used to stay "uncertain", which refused every later arming until Turn off. An unconfirmed cue that iOS doesn't list is now scheduled again: its id was persisted first and iOS doesn't hold it, so it can't duplicate an alarm.
- **Reclaim.** Each arming cancels any scheduled alarm iOS holds for this app that no live ledger cue owns. The probe's fixed id is never touched. Such strays count against the limit and nothing else would cancel them.
- **Say the number.** The refusal names how many alarms iOS holds for the app, and Settings → Alarms shows `systemAlarms` from the readback. Arming sends up to 16 occurrences, and each can carry a warning cue, so a full plan is up to 32 alarms.

Open question: if 32 is over this phone's limit, the plan cap should count alarms (warnings included), not occurrences. Decide once the count is known.

**Update, same day: it wasn't the limit.** The new message read "It holds 1 for this app".

The warning cue's presentation carried a `Countdown` while its configuration had `countdownDuration: nil`. AlarmKit refuses that combination with error 0, which other developers report as well. Every arming scheduled the first target and then failed on its warning.

The warning is now built with `AlarmPresentation(alert:)`. Any future alarm shape must match presentation to configuration: a countdown screen only when `countdownDuration` is set.

The retry, the reclaim and the count stay. Error 0 is still also the limit error.

## In production (BOOM-60, 2026-11-24)

D024 supersedes D015. Every App configuration compiles the alarm code, and the server serves `/api/alarm-rules` unless `ALARM_RULES_ENABLED=0`. User-facing copy no longer says "Boomerang Dev". The production app has its own phone identity, store and server, so its alarms are set up fresh.

## Turning one off from anywhere (BOOM-62, 2026-12-05)

An alarm belongs to a loop, but you meet it through the task the loop puts on Today. The task editor's **Alarm** chip, shown on a loop task with a rule, opens that loop's Alarm card in a sheet. Settings → Alarms has a per-alarm Turn off / Turn on for rules this phone owns.

Both call `setAlarmRuleEnabled()` in `src/alarmRules.js`: the card's CAS save, then `refreshAlarmRuleState()`, which cancels the cues of a rule that is now off. Turning one on never arms it; arming stays a tap on the card.

# Features

## Core Concept

Every task always comes back. Dismissal is never free — every "not now" requires a "then when."

| Today | Tasks | Loops |
|---|---|---|
| ![Kept mobile Today view](images/kept-mobile-today.png) | ![Kept mobile Tasks view](images/kept-mobile-tasks.png) | ![Kept mobile Loops view](images/kept-mobile-loops.png) |

*The Kept mobile IA: Today, Tasks and Loops. (Screenshots predate Kept 2.0; Loops is now grouped by mode, see Routines.)*

## Themes

Two families, each with a Light/Dark/System mode, picked in Settings → General:

| Family | Look |
|---|---|
| **Standard** | The calm hairline UI — heritage v2 look: single accent, generous whitespace, hairline-separated lists over stacked cards |
| **Kept** | Boomerang's own design language (see `wiki/Kept-Design-Language.md`) — warm Smoke/Linen canvases, ember-orange hero accent + gold feather accents, arcs-not-grids data viz (Flight Trail, Month Dots, Day Arc), Fraunces display serif. **The default for new installs**, on both mobile and desktop. |

Mode is a separate Light/Dark/System segmented control — System tracks the OS `prefers-color-scheme` live (an automatic sunset dark-mode switch repaints the app without a reload) rather than freezing to whatever the OS said at first launch.

The Terminal theme (GitHub-style monospace, `> command` modal titles, ASCII flourishes) and the Wallaby theme (loggd.life-inspired navy heatmap dashboard) both shipped and were later fully removed — any device with an old stored `terminal*`/`wallaby*` theme value silently upgrades to a Kept equivalent on next load.

**7-day strip (Standard theme):** Shows activity intensity per day (soft dots) with today's exact `count/goal` inline above the task list. Opt-in via Settings → General → Home screen; `week_strip_always_open` keeps it permanently visible. Kept has its own equivalent visualizations (Day Arc, Flight Trail) built into its Today view rather than this strip.

## Today (Kept 2.0)

The Kept Today screen answers three questions in one screen: what genuinely needs you, what's worth doing next, and what's coming up. Each section appears only when it has something to say.

- **Needs attention** is small on purpose: critical tasks, things due today or picked for today, a reminder that just went off, or something due yesterday that you'd marked as mattering. Overdue alone doesn't qualify, and neither does a snooze ending.
- **Keep on Today** puts a task on Today that isn't due today, as a deliberate choice. It shows under Needs attention as "On Today until done" and stays there day after day until you finish it, untick it, or its due date arrives. Once it's due it shows as due, and past its date it has slipped like any other task.
  - **Where to set it:**
    - quick add: the **pin** at the top, left of Task / Reminder / Note (Task mode only, and dimmed when the day is already Today). It survives **More options**;
    - the quick editor: a **Keep on Today** chip;
    - the full editor and Add form: a checkbox;
    - the Tasks list's row sheet: **Keep on Today** / **Take off Today**.
  - Quokka can set it too.
  - It's the same flag projects use for their pinned arcs.
- **Worth doing next**: one pick, only with a reason about time (picked for today, or due in the next few days) and only if it fits before your next busy calendar event. Importance alone isn't a reason. **Open task** opens it and changes nothing; **Not now** sets it aside for the day, on every device (it syncs). Never shown in the evening.
- **Your calendar** (2026-11-17): Today reads every Google calendar the connection can see, except the ones you untick in Settings → Integrations → Google Calendar → **Show on Today** (a calendar added later shows up on its own). Timed events sit in Coming up with their calendar's name; all-day events, multi-day ones included, are a quiet line under the date. Nothing on the calendar becomes a task here. Events look a week ahead, so Later this week has them too.
- **Coming up** in the day; in the evening (by 8 PM, earlier with an evening checklist or early quiet hours) the screen reorders to **Tonight** and **Tomorrow**, with evening checklists and unfinished loops near the top. When nothing nearer is on screen, **Later this week** shows the next few dated things (tasks, reminders, calendar events, all-day ones included).
- **To look over**: everything that slipped past its date, and anything you've been waiting on for a week, sits behind one quiet row. Not late, just undecided.
- **Last night** and Gmail/Notion **suggestions** are single compact rows. No task ever shows in two places.

**The home screen (2026-12-28).** The app opens on one card: the thing that most needs you, with the rest stacked behind it and a line that says how many there are. **Done** finishes it; **Not now** sets it aside on this phone until tomorrow without changing the task; a swipe right or left does the same. A project's card shows its ready step inside the whole plan. A daily checklist's card asks **Did you remember?**, lists what is still open with no count, and **Yes, all of it** answers it in one tap; yesterday's lists do not come back the next morning (BOOM-89). Under the card is what is moving without you, and **Everything** shows all of it by whose move it is. The line at the bottom opens **Go to** (Tasks, Loops, Lists, Notebook, Projects, Packages, Quokka, Flight log, Activity, Board, More, Settings) and the Throw sheet. Details: [The home screen](Home-Screen.md).

**The board (2026-12-27).** The first tab is **Board** instead of Today. Each thing sits under whose move it is: **Your move**, **Ready for you to review**, **Waiting on someone else** and **Suggested**. A project shows its one next step with a **Plan** button for the rest. **Old Today screen** at the bottom brings Today back. See `wiki/Board.md`.

The Day Arc, catches and loop trails left Today. Points and rally later left the whole app (2026-11-15). The classic Today screen is switched off for now. Design notes, the rules and what the data can't yet tell: `wiki/Today-Kept2.md`.

## Settings

Reached from Go to → Settings. It opens on an **index of six categories, each showing what it's set to** — `General · System`, `Tasks · Due +7d · Stale 7d`, `Integrations · Notion · Trello · GCal`, `Notifications · Push · Pushover`. Tap one to go to its page; anything long enough to deserve it has its own sub-page underneath (Impact dates, Custom instructions, Devices, Server logs, the notification groups, and one page per integration). Each page has one header: its own name as the title, and one way back that goes up a level (the corner arrow on a phone; a small control above the title on desktop, where the corner closes).

- **Nothing collapses.** Every value on a page is visible without tapping. Pages are kept short by navigation instead — this replaced a surface with seven different collapse implementations, all folded by default, where you had to open everything to learn anything.
- **Descriptions fold behind a small ⓘ** next to the label, so an explanation is there when you want it and out of the way when you don't. Tapping ⓘ never changes the setting.
- **A setting that depends on another dims rather than disappears**, so the relationship stays visible.
- **The danger zone is the only framed box in the whole surface** — that's what makes the frame mean something. It's always last, never collapsed, and its "no undo" warning stays on screen.
- Sort order in Lists and the settings you pick are per-device where they're just a view preference.

## Task Management

- **Quick add** — type and hit Enter from the bottom bar to instantly create a task
- **Full add modal** — title, notes, due date, labels, T-shirt size, and Notion link
- **Edit tasks** — full edit modal with all fields, including the ability to convert a one-off task into a routine
- **Backdate completion** — "Completed on" date picker appears in the edit modal whenever a task is marked done. Did the task yesterday but forgot to tick it off? Open the task, hit Done, pick the date you actually finished. The completion counts on the right calendar day, and routine-spawned tasks also sync the parent routine's `completed_history` so cadence stays aligned.
- **Swipe gestures** — iMessage-style swipe actions on task cards. Swipe right-to-left to reveal Edit and Done buttons. Swipe left-to-right to delete. Clean SVG icons (pencil, checkmark, trash) instead of text labels.
- **Delete tasks** — delete any task via swipe gesture or from the expanded card actions
- **Expanded actions** — tap a task to expand it and reveal Done, Snooze, Extend, Edit, Backlog, and Delete buttons
- **Statuses** — not started, doing, waiting, done (plus backlog and project as separate concepts). Change status directly from the expanded task card.
- **Checklists** — add checklist items to any task, including while creating it (the full new-task form — the Throw sheet's *More options* on the phone — has a Checklist section, and a Polish-suggested checklist can be added right there). Toggle items directly from the expanded card without opening the edit modal. Progress shown as "2/5 items".
- **Comments** — append timestamped notes/comments to tasks from the edit modal. Useful for tracking updates on longer-running tasks.
- **Due dates** — with overdue detection and visual indicators (days overdue, due today, due tomorrow, etc.)
- **Default due dates** — configurable number of days from now (default: 7), applied automatically to new tasks. Set to 0 to disable.
- **Extend due dates** — quick presets (+1 day, +1 week, +2 weeks) or pick a custom date via the extend modal
- **Labels** — custom labels with a 10-color picker, drag-to-reorder in Settings. On mobile, labels appear as a compact dropdown selector; on desktop, they show as a horizontal pill bar. In task modals, labels use a dropdown picker with colored removable pills showing selected labels.
- **T-shirt sizing** — XS, S, M, L, XL effort estimates. Set manually or auto-inferred by AI during polish. Displayed as a pill on each task card.

## Tasks (Kept)

The **Tasks** tab's **Upcoming** list, in its default due-date order, follows the same rules as Today (2026-11-15):

- **Worth doing next** at the top: the same pick as Today's card, with **Open task** / **Not now**. Not now on either screen hides it on both, on every device, and the picked task doesn't repeat further down.
- **Today**: due today, picked for today, kept on Today (until its date arrives), and open loop instances.
- **This week**: due in the next 7 days, with the weekday on the left.
- **Slipped past their dates**: anything past its date, quietly, with no red and no "Nd overdue". It reads "was due Sat, Nov 7", with one-tap **Tomorrow**, **Next week** or **Let it go** (cancels it; an **Undo** stays on the card). Tap the task for any other date. Three show; the rest sit behind "Show N more".
- **Later**: due more than a week out.
- **Started**: things you've marked as doing that have no date.
- **Anytime**: everything undated. Five show; the rest sit behind "Show N more".
- **Waiting on someone**: how long, and "maybe check in" after a week.

Only tasks tagged critical get red, in their own card at the top. Rows show at most two tags and no impact dots. The other sort orders (impact, newest, oldest, A–Z) and the Snoozed, Backlog and Done tabs keep their plain list.

## Task Sections (classic light/dark layout)

In the classic light/dark layout, tasks are organized into sections on the main screen:

- **Stale** — tasks untouched for longer than the staleness threshold (default: 2 days)
- **Up Next** — active tasks (not started + doing) that are not stale or snoozed
- **Waiting** — tasks marked as blocked/waiting on someone
- **Snoozed** — tasks with a future snooze date, showing when they'll return
- **Backlog** — someday/maybe tasks in a collapsible section at the bottom. Move tasks to backlog to keep them out of your active list without losing them.
- **Pinned projects** — projects you've pinned to today appear at the top of the main list as expanded cards with progress meta and a Log Session button. Each session counts toward the day's total. Pin from the Projects modal or the project's edit modal.
- **Projects** — long-term work lives here. Accessible via the Spaces tab in the bottom bar (mobile) or its v2 sheet (desktop). Silent by default — no nagging, no stale/overdue pressure. Pin a project to today to surface it on the main list. Add child tasks under a project so completions also count toward project progress. Opt projects into nagging per-project (`Allow nags without a due date`) or just set a due date and the normal escalation rules apply.

## Task Count Display

The header shows a task count with configurable display modes:

- **Open only** — just the count of non-snoozed open tasks
- **Active** — non-snoozed open tasks as a fraction of total open + backlog tasks
- **All** — non-snoozed open tasks as a fraction of total open + done tasks

## AI Features (requires Anthropic API key)

All AI features use Claude via a server-side proxy — the model id is centralized in `aiModels.js` (`SONNET_MODEL`/`HAIKU_MODEL`) so an upgrade is one edit instead of hunting down every call site. They are fully disabled if no API key is configured — the rest of the app works normally without them.

- **What Now** — a guided flow that asks how much time you have (5-10 min, 30 min, a couple hours) and your energy level (running on fumes, moderate, I've got it), then recommends 1-3 tasks with reasons. Enforces hard rules matching task size to available time and energy. When fewer than 3 picks are available, shows a "Feeling ambitious?" stretch suggestion one size up. You can mark tasks done directly from the suggestions.
- **Polish** — takes messy brain-dump notes and turns them into clear, actionable bullet points. Also cleans up the task title if it's vague. Automatically triggers date inference and size inference on the polished content.
- **Research** — from the edit modal, click Research to ask a question about the task. Claude generates practical research notes (steps, options, pros/cons) that append to the task's existing notes. Useful for tasks where you need to figure out *how* before you can start.
- **Date inference** — extracts due dates from natural language in task titles and notes ("do this by Friday", "end of month", etc.). Runs automatically after polishing if no due date is set.
- **Size inference** — estimates task effort as a T-shirt size (XS through XL) based on the task description. Runs automatically after polishing, on quick-add (title only), and on full add when no size is manually set.
- **Auto size button** — in the Add and Edit task modals, a ✨ Auto button lets you manually trigger AI size inference at any time. Re-evaluates based on the current title and notes.
- **Scan schedule** — turn a picture of a schedule into tasks. Tap the scan icon next to *Throw it* (or *Scan a schedule instead* in the full New task form), then take a photo, choose an image or choose a PDF: a class timetable, a shift rota, a screenshot of another calendar, the letter the school sent. Claude reads it and lists every entry with its day, time and place. Untick what you don't want, fix any title in place, optionally turn on *Remind me at each start time*, and tap *Add N tasks* — each becomes a task due that day, with the time and location in its notes. A grid that only names weekdays is read as the coming week; anything already past shows up unticked. Nothing is created until you tap Add. The file is sent to Anthropic to be read (it isn't processed on the phone) and isn't kept.
- **Reframe** — when a task has been snoozed past the reframe threshold (default: 3 times), the next snooze attempt opens a reframe modal instead. You describe what's blocking you, and the AI breaks the stuck task into 1-3 actionable replacement tasks.
- **Smart nudges** — when browser notifications are enabled and custom instructions are set, notification nudge messages are AI-generated to match your communication style. Falls back to built-in messages when AI is unavailable.
- **AI custom instructions** — a text field in Settings that shapes all AI output across every feature. Can be imported from or exported to a `.md` or `.txt` file.
- **Quokka (AI Adviser)** — free-form natural-language control over the entire app. Tap the sparkle ✨ icon in the header and say what you want: *"I've rescheduled my FAA exam to May 12, adjust my study tasks and calendar"*, *"move my lawn-care tasks to next weekend, bad weather coming"*, *"clean up anything that's been sitting over 30 days"*. Quokka has 50 tools covering every capability (tasks, routines, Google Calendar, Notion, Trello, Gmail, packages, weather, settings). Narrow explicit local captures such as “add task: buy milk” or “save note: …” save immediately with a durable receipt and supported Undo. Model-proposed changes, scheduling and external actions require a reviewed plan. Stop opens Continue/Modify/Undo recovery; partial and uncertain outcomes remain visible. Recovery is operation-specific and never promises universal rollback. See the [execution reliability scope](Execution-Reliability-Plan.md). Named after the perpetually-smiling Australian marsupial.
  - **Multiple chats.** Each topic lives in its own chat. Tap the `+` icon to start a new one; the History icon opens the full chat list where you can switch, star, archive, or delete any of them.
  - **Archive.** A chat you haven't touched in 30 days moves itself into the **Archive** section at the bottom of the chat list — it isn't deleted, and it keeps every message. Open one and it comes straight back to the live list with a fresh 30 days, ready to carry on. You can file a chat by hand with the archive button whenever you're done with it, and bring it back the same way. Search covers the archive too, and opens the section automatically when your query matches something inside it. Starring a chat stops the clock entirely so it stays in the main list; unstarring gives you a 7-day grace with a banner before it files itself. The only way a conversation actually goes away is you deleting it.
  - **Check my integrations.** Say *"check my integrations"* (or "are my connections working?", "test my Notion key") and Quokka runs a live one-pass health check across everything you've connected — Anthropic, Notion, Trello, Google Calendar, Gmail, package tracking, weather, email, web push, Pushover, and the knowledge base — then reports each one as connected, degraded, needs attention, or not set up. The checks are real (they actually reach each service) but free and silent: no test emails, no test push notifications, no wasted API credits. Notion is reported as two separate lines — the MCP connection and the REST integration token — because they're independent, so after you rotate your Notion key you can confirm the token itself works without it being masked by the MCP connection.

## Energy/Capacity Tagging

AI-inferred energy tagging on every task — no manual fields to fill in.

### Energy Types

| Type | Icon | Meaning | Examples |
|---|---|---|---|
| `desk` | 💻 | Focused computer/paperwork | Update resume, pay bills, debug code |
| `people` | 👥 | Social interaction | Lunch with coworker, team standup |
| `errand` | 🏃 | Going somewhere physically | Pick up prescription, grocery run |
| `confrontation` | ⚡ | Emotionally difficult interaction | Call insurance to dispute, give feedback |
| `creative` | 🎨 | Open-ended thinking/making | Design logo, write blog post |
| `physical` | 💪 | Bodily effort | Clean garage, mow lawn |

### Energy Levels (1-3)

| Level | Display | Meaning |
|---|---|---|
| 1 | ⚡ | Low drain — easy, routine |
| 2 | ⚡⚡ | Medium drain — requires focus |
| 3 | ⚡⚡⚡ | High drain — significant willpower |

- **Auto-inferred** — `inferSize()` returns size, energy type, energy level, impact, and matching tags in a single API call. New tasks are automatically tagged with any of your existing labels that clearly apply (it won't invent new labels, won't touch the quiet-hours `wake-me` label or the `critical` label, and never removes a tag you set by hand)
- **Tap-to-cycle** — on task cards, tap the type emoji to cycle types, tap the bolts to cycle intensity
- **Nagging boost** — confrontation/errand tasks get nagged ~30-56% more frequently via `applyAvoidanceBoost()`
- **What Now filter** — capacity step asks "What can you do right now?" with energy type options

## Critical (the "critical" tag)

Tag a task with the critical label (default `critical`, configurable in Settings → Notifications → Critical mode) and it goes on the loudest path in the app — built for "the washing machine is broken" moments. Full design doc: `Crisis-Tag-And-Impact-Ranking.md` (planned under the working name "crisis"; the user-facing term is **Critical**).

- **Relentless nags** — its own per-task ping on every enabled channel (web push / email / Pushover, riding the High-priority channel toggles) every 2 hours by default (`notif_freq_crisis`, fractional hours ok), regardless of due date — an undated critical task still nags. Ignoring it never backs the cadence off (critical is exempt from adaptive throttling).
- **Pushover Emergency** — priority 1 immediately; once the task is overdue or has sat critical untouched for 24h, priority 2 Emergency (repeats every 30s for up to an hour until acknowledged). Acting on the task — or removing the critical tag — cancels the alarm.
- **Quiet hours** — critical stays silent overnight by default; the edit modal's Critical checkbox offers an inline "Also wake me for this" that adds the `wake-me` label for true 2am-worthy fires.
- **Auto triage checklist** — on being marked critical, AI drafts 3–5 stop-the-bleeding-first steps (the first doable in under 5 minutes) into a "Triage" checklist. Your own checklist items are never touched. Toggle: `crisis_auto_breakdown`.
- **Pinned 🚨 Critical section** — top of Today and Tasks (Kept), red-bordered rows showing how long it's been critical and the next first move. What Now hard-prefers critical tasks; the Next-up toast and morning digest lead with them.
- **"Still critical?"** — after 7 days (configurable, 0 = never) one gentle check-in asks you to keep or demote to high priority. It never demotes on its own.
- **Never auto-applied** — AI tagging is forbidden from adding the critical label; only you (or an explicit ask to Quokka: "make it critical") can declare one.

## Impact Ranking

Every task carries an AI-inferred **impact** (1–3) alongside size and energy — who and what it actually matters to: ●●● affects people you're responsible to / money / health / unblocks things; ●● meaningful motion on your own commitments; ● self-only. Shown as colored dots on task rows; tap to cycle, or set it (or return it to auto) in the edit modal. Custom instructions shape inference ("anything my wife asked for is impact 3").

Live boosts stack on top at ranking time:
- **Closing weather window** — outdoor tasks rank higher when today/tomorrow is a good day before a multi-day bad stretch.
- **Impact dates** — Settings → Tasks lets you list events (Christmas, a visit, a trip) with a date, lead time, and a label; tasks sharing the label climb as the date approaches. Quokka can manage the list.
- **Due proximity** and a mild stale decay.

Where it shows up: Today/Anytime ordering, an "Impact" sort in Tasks, What Now preferences ("who it matters for" appears in the reason), the Next-up suggestion, a "🎯 Big rock today" line in the morning digest, a "That one mattered." completion toast for impact-3 catches, and a "By impact" breakdown in Analytics.

## DIY-or-Hire Reality Check

For the "I'm admittedly not handy but my pride disagrees" problem. Any repair/construction-shaped task (fix, install, replace, leak, drywall, appliance…) automatically gets one blunt AI verdict: **🛠 Hire it out** or **👍 DIY-able** — and the verdict starts at hire-out; DIY has to earn it (swap-a-filter easy, near-zero risk of making it worse; anything touching water, gas, electrical, roof, or structure is an automatic hire).

- **Shown on the task** — a 🛠 "hire it out" chip on rows, and a Reality check banner in the edit modal with the one-sentence reason and a first move ("Call 2 plumbers for quotes").
- **Nags push the call, not the repair** — once a task is verdict-hire, its reminders, the quick-win nudge ("Make the call"), the morning digest, and critical-mode pings all frame the next step as hiring, with the first move inline.
- **Critical synergy** — a repair-shaped critical task's auto-triage defaults to stop-the-bleeding + warranty + quotes, not DIY repair steps.
- **You can overrule it** — "I'm doing it myself anyway" in the edit modal flips the verdict (eyes open) and returns the reminders to normal. Quokka also honors and can flip verdicts ("fine, I'll hire out the deck").
- **Toggle:** Settings → Tasks → DIY reality check (on by default).

## Snooze System

Context-aware preset options that show the exact date and time (e.g., "Tomorrow · Mon Apr 6 9 AM"). Options adapt to the current day of week — "This Weekend" only appears Mon–Thu, "Tonight" disappears after 7 PM, and duplicate days are automatically removed. A "Pick a date..." button opens a custom date/time picker for full control. High-priority tasks get shorter intervals (2 Hours, Tonight, Tomorrow, Day After). Each snooze increments a counter. After hitting the reframe threshold (configurable, default: 3), snoozing triggers the Reframe flow instead.

**Later — set aside.** A "Later — set aside (no resurface)" option at the bottom of the snooze list parks a task indefinitely. The task stays in the Snoozed section but never auto-resurfaces, and notifications skip it entirely. Use it for "I don't want to think about this right now and I don't know when I will." Bring it back manually by opening Snooze on the task and tapping "↺ Bring back now" at the top.

## Task Model Extensions (API layer — UI arrives with the digest reshape + watch app)

The task schema and API now support implementation intentions (`intention_when`/`intention_where` — "after I pour coffee", "at my desk"), shrink-it first steps (`first_step`, capped at 140 characters so it stays genuinely small), stored locations for future point-of-performance reminders, and a **pick-three commitment model**: commit up to three tasks per day (`POST /api/tasks/:id/commit`), and any commitment the day rolls past simply *comes back around* — returned to the pool overnight with no red badges, no "days late" anywhere. Shelving ("park this, no timer, no guilt") and letting go ("release it" — kept for history, never framed as failure) are first-class actions. `GET /api/today` serves the whole pick-three picture in one round trip, shaped for a small screen. No visible UI yet — this is the foundation step; existing screens are unchanged.

## Reminders

A **due date is a day**; a **reminder is a moment**. Any task can carry one, and a task with a reminder time actually rings — from a local notification on the phone (no server, no VPN, no network needed) and, if the Apple Reminders integration is on, as a mirrored reminder in Apple's app.

**Three ways to set one:**

- **Throw sheet → Reminder** — the sheet's mode toggle is **Task · Reminder · Note**. Pick *Reminder* and the row under the title becomes a date-and-time picker (pre-filled with the next half hour) instead of the day chips. This is the fast path: capture and reminder in one gesture, no second trip through an editor.
- **New task modal → Remind** — the full add form has the same field, so a reminder can be part of a task from the moment it exists.
- **Any existing task** — open it and use the **Remind** chip (quick editor) or the Remind field (full editor).

**A reminder with no due date is today.** Today reads the reminder time as the day when there's no due date, so a task thrown with just a time shows up where you'd expect without also having to pick "Today".

**Reminders** in the More menu is a **lens**, not a container — it lists every task carrying a time, grouped by *Passed* (the moment came and went and the task is still open), *Later today*, and *Upcoming*. Nothing lives only here; the same tasks sit in Today and Tasks alongside everything else. **New reminder** at the top opens the add form pre-armed, and the ✕ on a row clears the time while keeping the task.

**Loops can ring too.** A recurring loop set to remind (Loop editor → *Remind*) schedules one repeating alarm on the phone rather than one per occurrence — which is what makes an offline stretch survivable: a daily loop costs a single slot no matter how far out it runs.

### Turning a reminder into a loop

Both editors can convert a task into a loop — the quick editor's **Repeats** chip (pick a cadence, tap *Make it a loop*) and the full editor's **Make recurring**. Either way it converts in place from what's already on screen: title, notes, tags and the reminder all come along, no retyping.

When the task carries a reminder, the loop **absorbs** it if the loop's first cycle already covers that moment — the loop takes the reminder's time of day as its trigger and rings at it every cycle from then on. If the reminder falls *outside* the first cycle (most often: it's sooner than the loop's first spawn), it stays a standalone one-off and you get that one, then the loop takes over. A reminder whose time has already passed is absorbed and cleared, since there's nothing left to fire.

You're told which of those is about to happen **before** you convert — a quiet line under the cadence picker that updates as you change the cadence. Rule lives in `src/loopAbsorb.js`, pinned by `scripts/loopAbsorb.test.mjs`.

One knock-on worth knowing: absorbing sets the loop's **trigger time**, and a loop with a trigger time surfaces its task *at* that time rather than first thing in the morning. For a reminder-shaped loop that's the point — "interrupt me at 10:43" shouldn't also clutter breakfast — but it does mean the task won't be sitting in Today before then.

## Notes

A place to leave a thought without creating a task. Notes have **no task semantics** — no due date, no status, no points, no nagging, and they never count toward pile-up warnings or analytics.

- **Capture** — the Throw sheet (center Throw button on mobile, ⌘K on desktop) has a **Task | Note** toggle: flip to Note, type, "Leave it." Or open the Notes surface and use its composer. Or tell Quokka ("note to self: the pool key is in the junk drawer").
- **Pin to Today** — a pinned note shows as a gold sticky strip at the top of Today, like a note on the fridge. Tap it to open Notes; the X unpins (the note itself is kept). Unpinned notes live only in the Notes page.
- **Notes surface** — More → Notebook (mobile) or the sidebar (desktop): edit inline, pin/unpin, delete. Since 2026-07-19 the Notebook also hosts Growth areas as a second section.
- **Make it a task** — if a note turns out to be something you actually need to do, promote it: the first line becomes the task title, the rest becomes the task's notes, and the note is removed. The new task gets normal auto size/energy/tag inference.
- **Quokka** — `list_notes` / `create_note` / `update_note` / `delete_note`; distinct from the Notion-backed Knowledge Base (notes are quick local jots, knowledge is durable reference).

## Private notes (iPhone only)

A part of the Notebook that opens only on the iPhone, behind Face ID. Spec: [Private Notes](Private-Notes.md).

- **A grid of four quadrants** holding cards. Each card has a title, a short description, a notes box and labels. The quadrant names, the labels and an optional order field are yours to name.
- **One quadrant can be kept closed.** It never shows on the grid or under a label filter, and it closes again when you leave.
- **It locks** when the app leaves the screen, when you leave the section, and from the Lock button on every screen. Face ID brings back the screen you were on.
- **It saves as you type** and says "Saved" or "Not saved". An edit that couldn't be sent is kept and sent later.
- **Export** (the grid's menu) prints or shares the quadrants you tick, sorted by the order field. The notes on each card stay out unless you include them. A copy that leaves is outside the lock, and the screen says so.
- **Nothing else in Boomerang can see it:** not Quokka, the digest, the widget, the watch, search, sync or the activity log.
- First use asks for the Boomerang password once. The phone needs a passcode.

## Lists (shared, synced with Trello)

A **list** is a set of items that stays in sync, both ways, with a checklist on a Trello card — built for the household grocery list that lives on someone else's card. The point is never opening Trello again: whatever they change there shows up here, and whatever you change here shows up there, within about a minute.

Lists have **no task semantics** — no due date, energy, impact, size or rollover. They never appear in the task list, count toward pile-up warnings, or feed analytics.

- **Lists surface** — More → Lists (mobile) or the sidebar (desktop). Each list shows how many items are left and when it last synced.
- **Add by typing** — one field, commas or new lines. "milk, eggs, bread" adds three items; a pasted shopping list adds all of it.
- **Tick things off** as you shop. The tap target is deliberately generous — this gets used one-handed while walking. Ticked items drop to a "Got" section with a **Clear** button for the tidy-up afterwards.
- **Link it to Trello** from the list's own settings — either **paste the card's link** (`https://trello.com/c/…`) or browse board → list → card → checklist. Both are in-app; no card IDs to hunt down. Pasting is the one that works for a card on someone else's board that they just shared with you, since browsing only sees boards you're a member of. Unlinking only stops syncing — nothing is removed from the Trello card.
- **Or link a whole card — and get every checklist on it.** *Link a Trello card or column* on the Lists screen. Link the **card** and each checklist on it becomes its own list; link the **column** and that happens for every card in it. The payoff is that it keeps up on its own: a checklist she adds to the card — or a whole new store card, at column scope — turns up here by itself. Picking one checklist by hand can never do that, so an addition on her side used to be invisible.
- **Lists are grouped by the card they came from.** A card holding several checklists (say *2026 Groceries* with Grocery, Target and HyVee) gets a heading with its Trello column beside it; a card with just one checklist is shown as a plain row, so the simple case looks exactly as it always did.
- **If a checklist disappears from Trello**, its list moves to a **No longer on Trello** group and says so — nothing is deleted, and the items are all still there. You decide whether to relink it or bin it.
- **Unlinking a card or column keeps every list it made**, items and all. It only stops the automatic discovery.
- **Drag items into the order you shop in.** Grab the handle on an item and drop it where you want; a "Move to the end" target appears while you drag. This is the one control here that **changes the order on Trello too**, so she sees the same sequence you do. Only the still-to-get items are draggable — reordering the Got pile isn't worth the tap. If the reorder can't reach Trello, the list says so rather than pretending it worked.
- **Order the lists how you like** — a Manual / Name / Recent control appears once you have more than one list. **Recent** ranks by when anything in a list last changed, including items pulled in from Trello, so the list she just added to floats to the top. **Manual** lets you drag lists into your own order by the handle on the left; the handle is the only draggable part, so a normal tap still opens the list. Sorting is per-device and, apart from a drag, writes nothing — changing the sort never touches Trello.
- **Add by voice** — "add milk, eggs and bread to the grocery list" is one Siri request. It resolves the list by name and **asks when the name is ambiguous** rather than guessing — "2026 groceries" names a card holding three checklists, so it asks which. Set a **Voice default** on the Lists screen and you can drop the list name entirely. Unlike task capture there's no offline queue: a list item is only useful in the shop, and a silent replay hours later would re-add things already bought — so it tells you it couldn't send.
- **Share into a list** — the iOS share sheet's "Add to" row lets you send the thing you're sharing to a list instead of your task list. It **asks every time** and has no remembered default, because a share that silently files somewhere you didn't look is worse than one extra tap.
- **Quokka** — `lists_index`, `list_read`, `list_add_items`, `list_check_items`, `list_remove_items`, `list_clear_checked`. Shaped for speaking out loud: "add milk, eggs and bread to the grocery list" is one request, everything is by name, and an ambiguous match asks instead of guessing.
- **Conflicts are handled properly.** If they rename an item while you tick it off, both changes survive — those are different fields, not a fight. If you genuinely both change the same thing, your version wins and the list says so. Nothing is ever deleted from Trello except by you deleting it here.

## Projects

`status: 'project'` tasks. Silent by default — no notifications, no stale pressure. Pin a project to today to surface it on the main list with a dedicated card.

- **Log session** — tap to record "I worked on this for a chunk." Counts toward the day's total and writes an activity-log entry. Capped at 10 sessions per project before you have to complete a child task or the project itself to log more.
- **Add child step** — break a project into smaller tasks. Children show up under the pinned project on the main list (or stay backstage if you toggle "Show in main list" off).
- **Allow nags without a due date** — off by default. Turn on for gentle stale/nudge notifications. Set a `due_date` and full escalation runs regardless.
- **Drill-down** — the Projects modal lets you tap into any project to see its children (active + done + backlog).

## Routines (Recurring Tasks)

**The Loops screen (Kept 2.0, 2026-11-16).** Loops are grouped by what they ask of you today, and nothing keeps score: no trails, no "caught N of M", no lifetime counts, no red badges.

- **Due today**: reminder loops whose task is on Today; tick it here or there. A loop done today stays, ticked.
- **Checklists**: stacks, with their items as chips and today's progress ("1 of 3 done").
- **Practice**: habit loops, with their target ("aiming for 3 a week · 1 so far") and **+ Log today**.
- **Coming up**: the next reminder loops, soonest first.
- **On autopilot**: things you already do. Boomerang won't ask, remind or count misses.
- Two quiet rows at the bottom: **N days not recorded** (loops with days to look at) and **N resting** (paused or ended), each opening to the loops behind it.

**How it comes back.** Each loop's page shows its mode: **Reminder** (a task shows up when due; a slipped cycle just waits), **Checklist** (a set of items at a time of day), **Practice** (no task; log it when you do it) or **Autopilot**. The first three follow from how the loop is built; Autopilot is a switch on the page for a plain loop. The loop editor uses the same words (Reminder, or Checklist once a loop has stack items / Practice / Autopilot), so a loop can also be made or unmade Autopilot there; Autopilot isn't offered while a loop has stack items. At the bottom, **Delete loop** (asks first; tasks it already made stay). Under the mode: Schedule, Last done, Next, the away offer, a collapsed list of days not recorded, the editable calendar ("Tap a day to fix the record. Nothing here counts against you."), Pause/Resume and Mark done today. Tapping **Checklist** or **Practice** opens a small sheet right there: the checklist's items, or how many times a week or month to aim for. Going back to **Reminder** from a checklist asks before removing its items. **Marking a day done closes that cycle's open task too** (every item, for a checklist), so Today and Tasks agree with the loop, and taking the day back off reopens it rather than letting a duplicate appear. Switching a loop to Autopilot turns off its phone alarm and cancels its open task (cancelled, not deleted). A practice loop counts days marked on its calendar as well as days logged with + Log today.

Recurring tasks with configurable cadence:

- **Frequencies**: daily, weekly, monthly, quarterly, annually, or custom (every N days)
- **Trigger time**: optional "At time" clock time on a routine (e.g. 8:00 PM). Spawned tasks stay hidden — and stay silent (no nags) — until that time of day, then surface. Set it for chores that only make sense at a certain hour ("start dishwasher" after 8pm). Leave blank for any time. Shown on the card next to the cadence (`daily · 8pm`).
- **Follow-up steps at clock times**: each follow-up step in a sequence can be set to fire at an absolute clock time ("At time") instead of a relative delay — including "next day" for tomorrow-morning steps. Example: start dishwasher at 8pm → pour kiddo milk at 9pm → empty dishwasher at 6am the next morning.
- **Stacks (one routine, several tasks)**: add 2+ **items** to a routine and each cycle it drops them as separate, independent task cards — an "Evening" stack at 8pm spawns *start dishwasher*, *take out trash*, and *refill milk* all at once. Tick them off in any order; clearing the **whole** set completes that cycle. The day's cards appear grouped under the stack's name with a progress count (e.g. `2/3`). (This is different from follow-ups, which are a dependent chain where one step unlocks the next.) Add items in the routine's edit screen, or ask Quokka ("make an evening stack at 8pm with start dishwasher, trash, and milk").
- **End date**: optional end date to auto-stop a routine (e.g., "study daily until exam day"). After the end date, no new tasks are spawned. Displayed on routine cards as "ends Mon DD".
- **Management**: routines live in their own screen, accessible from the tag bar. Active and paused routines are shown separately.
- **Auto-spawning**: when a routine is due, a task instance is automatically created in the main task list. Completing the instance logs the completion on the routine and schedules the next occurrence.
- **Push a loop out**: "Skip cycle" on a loop moves its next due date on by one cycle and leaves your history alone — it no longer counts as having done it, so your totals stay honest. Tap it twice and it moves two cycles. Actually doing the loop clears the deferral.
- **A trip is a choice, not a backlog**: cycles that fell while you were away appear on the loop's page under **While you were away** — already protected — offering to *push the loop out* a cycle or *pick it up as normal*, plus a per-day "Did it" for anything you actually managed before leaving.
- **A trip doesn't break them**: a cycle whose due day fell on a day you were away is paused, not missed — it doesn't show up as something to fix. It matches the away days one for one: a weekly loop that came due mid-trip is excused even though its week ran on past your return, and a monthly loop isn't written off just because you were away for a few days somewhere in the month.
- **Closes when you finish its task**: completing a loop's task — from the loop's own check OR from the main task list — marks the loop done for that day. Loops with days the app never recorded (a task got finished but the loop never recorded it, or a cycle with no record) are listed under the quiet **N days not recorded** row on Loops. On the loop's page, open **N days not recorded** to see the exact days — each labeled "finished, not recorded" or "no record" — and fix them one at a time: **Mark done** credits the cycle, **Skip** acknowledges it and moves on without crediting. **Skip all N with no record** clears them at once — it asks first, and it never marks anything done (crediting a day you didn't do stays a deliberate, per-day act). For loops that won't close because a finished task was never recorded, ask Quokka ("close the loops that won't clear") — it previews exactly which loops + days it'll stamp before applying.
- **Log a day the app never recorded, however far back**: the loop's month calendar is editable — step back as many months as you like and **tap a day to log it**, tap a logged day to take it off again; a date field under the calendar does the same thing if you'd rather type it. This is the way in when the "not recorded" list has nothing to offer you: a stack whose cycle only half-ticked, a habit loop (which has no single cycle to close), or simply a day older than the dozen cycles that list looks back over — "we did the bedtime routine on Friday, it's Monday and I can't get back to fix it". Days before the loop existed and days in the future aren't loggable, and marking a day done clears any earlier Skip of it.
- **Quick actions on a loop's page**: **Add a task now** (run it now without waiting for the schedule) and **Skip this cycle**, for reminder and checklist loops. Add a task now reads "Already on your list" when an instance is already waiting for you.
- **Fixed schedule (no drift)**: due dates follow a fixed grid — completing early or late never shifts the series. "Every Monday" stays Monday, "the 18th" stays the 18th, no matter when you actually check it off. A missed cycle shows up as a single overdue task, not a pile.
- **Editable "Last done" date**: in a routine's edit screen you can set when it was last completed. This drives the next due date — handy for fixing a loop that keeps coming back because its history is wrong or missing. (Quokka can do it too: "mark the furnace filter as last done March 29.")
- **Intelligent schedule anchor**: the "On" picker adapts to the cadence. Weekly → pick a weekday. Monthly / quarterly / annually → pick **a day of the month** ("the 18th"), **an ordinal weekday** ("1st Monday", "2nd Tuesday", "last Friday"), or leave it on the day the routine was created. The chosen anchor — not the creation date — drives the schedule.
- **Pause/resume**: routines can be paused without deleting them
- **Skip this cycle**: on the loop's page, advances the schedule without spawning a task. For when you're on vacation, sick, or the lawn doesn't need mowing this week.
- **Convert from task**: any one-off task can be converted to a routine via the Edit modal. The original task stays active and is linked to the new routine as its first instance — completing it later logs the completion on the routine, and future instances are spawned by cadence.
- **Notion integration**: find or create a Notion page from the routine add/edit form. Linked pages appear on routine cards and are inherited by spawned task instances.
- **Auto-roll** *(shipped — spec in `wiki/Activity-Prompts.md`)*: flag a routine `auto_roll` so missed days bump the existing task's due date instead of stacking duplicates. Use case: medication you can't double up on. When the cadence fires and a non-terminal instance already exists, its `due_date` is set to today (and any past `snoozed_until` is cleared) instead of spawning a new task. Toggle lives at the bottom of the routine form.
- **Habit mode** *(shipped — spec in `wiki/Activity-Prompts.md`)*: set `spawn_mode: 'habit'` on a routine and it switches from cadence-driven spawning to target-frequency tracking — e.g., `2× / week` or `5× / month`. No automatic task creation; instead the routine card shows period progress (`1/2 this week`), with a "+ Log it" button that creates and completes a task in one tap. Behind-pace push notifications fire mid-period (past the 30% elapsed mark) with inline Log it / Not today action buttons — push priority-0 only, never Pushover, because habits are encouragement, not alarms.
- **Historic suggestions** *(shipped — spec in `wiki/Activity-Prompts.md`)*: a weekly server scan (Sunday 3am local) over 12 months of completed-task history detects recurring patterns (daily / weekly / monthly / quarterly / annually) and surfaces them in a Suggestions inbox accessible from the SystemMenu (⚙ icon in the header). Each suggestion can be accepted (creates a routine with cadence-aware defaults — daily/weekly → auto-roll, longer → plain auto), snoozed for 14 days, or permanently dismissed. Optional AI clustering pass merges near-duplicates ("mow lawn" / "mow the grass") when an Anthropic key is configured. A weekly `routine_suggestion` push / email summarizes pending suggestions; Quokka can list / dismiss / snooze via natural language.
- **Tag suggestions** *(2026-06-13)*: a weekly scan (Sunday 4am local) reads your recent task titles and proposes **new tags** for recurring themes you don't already have a label for — durable life-areas like "finances", "home", or "health" rather than one-off task names. They appear at the top of the same Suggestions inbox: each shows the proposed tag, why, and a couple of example tasks. **Add tag** creates the label; from then on new tasks auto-tag with it. **Dismiss** hides it. You can also trigger the scan manually with "Run scan now".

## Notion Integration

- **MCP connection (recommended)** — one-click connect to Notion's hosted MCP server. No Notion integration app to register, no per-page sharing, full user-scoped workspace access. On connect, every read-only Notion MCP tool is auto-registered into Quokka so it can use the native Notion tool surface directly.
- **Stage 1 public-integration OAuth (fallback)** — one-click connect if you've set `NOTION_OAUTH_CLIENT_ID` + `NOTION_OAUTH_CLIENT_SECRET` env vars and registered a Notion Public integration yourself. Heavier setup; use MCP unless you specifically need this path.
- **Legacy integration token (fallback)** — the older `NOTION_INTEGRATION_TOKEN` / per-page Connection model is still supported. Used by the background sync code until Stage 3 of the MCP migration lands.
- **Database queries from Quokka** — `notion_query_database` tool returns rows with flattened properties (title, number, select, multi_select, status, date, checkbox, url, etc.), so you can ask Quokka things like "find unfinished filament in the inventory where color is black".
- **Search and link** — search existing Notion pages from the Add or Edit task modal and link them to tasks
- **AI-suggested linking** — when searching, AI evaluates whether any found pages are a good match or if a new page should be created
- **Create pages** — AI generates structured Notion page content with full metadata (due date, size, energy, priority, status), checklists as to_do blocks, and file attachment uploads via Notion's 3-step file upload API
- **Parent page** — new pages are created under a configurable parent page ID, or under the first accessible page if none is set
- **Connection indicators** — linked tasks show an "N" badge next to the title. Tap to open the Notion page directly.
- **Ongoing sync** — linked tasks automatically sync changes (title, notes, checklists) to Notion with a 5-second debounce. Title updates go via Notion properties API; content sync deletes old blocks and appends new ones (full replacement). Failed syncs are queued for offline replay.
- **Pull sync** — child pages of a configured parent page are discovered, analyzed by AI, and converted to tasks. Supports deduplication (exact title match + AI confidence scoring).
- **Database sync** — paste a Notion database ID or URL in Settings to sync database rows as tasks. Rows are Notion pages, so dedup and linking work the same as page sync.
- **Routine auto-detection** — when AI analyzes a Notion page and detects recurring patterns (e.g., "change filter every 3 months"), a suggestion banner appears offering to create a routine with the inferred cadence. Dismiss permanently with "x".
- **Routine support** — routines can also be linked to Notion pages

## Knowledge Base (Notion-backed)

A personal reference store Quokka can search — where things are kept, decisions you've made, how-tos, people. You tell Quokka in plain language ("remember the construction paper is in the closet under the stairs"), and it sticks.

### Setup

1. Connect Notion (MCP recommended) and pick a parent page in Settings → Integrations → Notion (same one used for task sync — Boomerang creates the knowledge database underneath it).
2. Click **Set up Knowledge Base**. Boomerang auto-creates a Notion database with the right property schema (Name / Type / Tags / Related tasks / Confidence). Done.

### What gets stored

Each item is a Notion page with:
- **Name** — short searchable title ("Construction paper", "Cat food brand")
- **Type** — Location, How-to, Decision, or Person
- **Tags** — freeform, multi-select
- **Related tasks** — comma-separated Boomerang task IDs the item references
- **Confidence** — Certain or Fuzzy (Quokka sets Fuzzy when you express uncertainty)
- **Body** — full content as Notion blocks

### How Quokka uses it

- **Search-first.** When you ask "what brand of cat food do I buy?", Quokka searches the cached index by keyword and answers immediately. Body is fetched from Notion only if needed.
- **Dedup before create.** When you ask Quokka to remember something, it searches first. If a close match exists, it asks whether to append/update vs create new — duplicates are avoided unless you confirm.
- **Auto-write.** Adding a new item runs inline during the chat (no plan-confirm). Edits and deletes go through the standard plan-and-apply flow with rollback.
- **Link to tasks.** Quokka can attach a knowledge item to a task ("link the 'thermostat schedule' note to my furnace-filter task"). Edit-modal chip section shows linked items; tap to unlink.

### Where to find it

- **Quokka** (primary) — natural language asks/tells
- **⋯ menu → Knowledge** — opens Quokka pre-loaded with "What's in my knowledge base?"
- **Edit task modal** — Linked knowledge chip section, with a search picker
- **Settings → Integrations → Notion → Knowledge Base** — Sync now + Open in Notion

### Sync cadence

Background refresh runs every 5 minutes against the Notion database, so deletions and edits made directly in Notion propagate locally without manual action. If you just added something in Notion and need Quokka to see it immediately, tap **Sync now** in Settings or say "refresh the knowledge index" to Quokka.

## Connections (Edit Modal)

The Edit Task modal has a combined **Connections** section showing both Notion and Trello integration buttons. When a task is linked to an integration, the button turns into a green badge showing the connection status with "Open" (to view in the external app) and "×" (to unlink) actions. This replaces separate integration sections with a unified UI.

## Trello Integration (requires Trello API key + token)

Bidirectional sync between Boomerang tasks and Trello cards with AI-powered list mapping and automatic deduplication.

### Setup

The Trello admin page shows an "API Key" and a "Secret" — **the Secret is NOT what you need.** The Trello REST API uses a Key + Token pair. The token is generated separately by authorizing your app.

#### Step-by-step

1. Go to https://trello.com/power-ups/admin
2. Create a new Power-Up (or select an existing one) to get your **API Key**
3. Generate a **Token** — on the same page, look for the link that says "Token" or "generate a Token". This opens an authorization page where you grant Boomerang read/write access. If you don't see the link, visit this URL directly (replace `YOUR_API_KEY` with your actual key):
   ```
   https://trello.com/1/authorize?expiration=never&name=Boomerang&scope=read,write&response_type=token&key=YOUR_API_KEY
   ```
4. Copy the long token string shown after you click **Allow**

#### In Boomerang (UI)

1. Go to **Settings → Integrations → Trello**
2. Paste your **API Key** and **Token** (labeled "Secret" in the UI), then click **Connect**
3. Select a **Board** from the dropdown
4. Select a **List** within that board — this is where new cards will be created

#### Via environment variables (Docker/Portainer)

Set these two env vars in your container:

```
TRELLO_API_KEY=your_api_key
TRELLO_SECRET=the_token_you_generated_above
```

> **Note:** Despite the env var name `TRELLO_SECRET`, the value should be the **token** you generated in step 3 above, NOT the "Secret" shown on the Trello admin page. Those are different things.

### Bidirectional Sync

Trello lists map to Boomerang statuses:

| Trello List | Boomerang Status |
|-------------|-----------------|
| To Do | not_started |
| In Progress | doing |
| On Hold | waiting |
| Done | done |

The mapping is **AI-inferred** — when you first connect a board, Claude analyzes your list names and automatically maps them to Boomerang statuses. You can re-infer the mapping at any time from Settings. Backlog and Projects are Boomerang-only concepts with no Trello equivalent.

#### How sync works

- **On app open**: Boomerang pulls cards from all mapped Trello lists, updates statuses on already-linked tasks, and uses AI deduplication (0.85 confidence threshold) to auto-link new Trello cards to matching Boomerang tasks
- **On visibility change**: Sync runs again when you switch back to the app
- **Manual sync**: Hit "Sync Now" in Settings → Integrations → Trello to force a sync
- **Status push**: When you change a task's status in Boomerang, the linked Trello card is automatically moved to the corresponding list

### How to use it

Once connected and a board/list is selected:

- **Push a task to Trello** — Open any task (tap to expand), then tap **Edit**. In the Connections section, tap **Push to Trello**. This creates a card on the appropriate list with the task title as the card name and notes as the description.
- **Connection indicators** — Linked tasks show N (Notion) and T (Trello) badges next to the title. Tap a badge to open the linked page/card directly.
- **View linked card** — In the Edit modal, connected integrations show as green badges with an "Open" link and an unlink button.
- **Unlink** — Tap the × on a connection badge to disconnect the task from the Trello card (doesn't delete the card).
- **Pull from Trello** — Cards created directly in Trello are automatically pulled and matched to existing tasks or created as new tasks on sync.

### Features

- **Push to Trello** — from the Edit modal's Connections section, push any task to Trello. Creates a card with native Trello checklists (not dumped in notes) and uploads file attachments.
- **Ongoing sync** — linked tasks automatically sync changes to Trello with a 5-second per-task debounce. Syncs title, notes, due date, and checklists (creates new, updates modified items, deletes removed). Pre-existing linked tasks without Trello IDs get hydrated by matching checklist names on first sync.
- **Linked cards** — once pushed, the Trello connection shows as a green badge with a direct link to open the card in Trello, and an unlink button.
- **Pull from Trello** — the `useTrelloSync` hook pulls cards from all mapped lists, updates linked task statuses, and uses AI to deduplicate new cards against existing tasks.
- **Status sync** — changing a task's status in Boomerang automatically moves the linked Trello card to the matching list.
- **AI deduplication** — when new Trello cards are found, Claude compares them to existing tasks and auto-links matches above the confidence threshold. Only truly new cards create new tasks.
- **Offline queue** — failed Trello/Notion syncs are queued in localStorage (200 cap) and replayed on reconnect.
- **Board/list selection** — configure which board and default list to sync with in Settings. Change anytime.
- **Multi-list sync** — select multiple Trello lists to pull from via checkboxes in Settings. All checked lists are synced in parallel.
- **Sync Now button** — manual sync trigger in Settings with last-sync timestamp display.
- **List mapping display** — view and re-infer the AI-generated list mapping in Settings.

## Google Calendar Integration (requires Google OAuth credentials)

Bidirectional sync between Boomerang tasks and Google Calendar events with AI-inferred time slots and OAuth 2.0 authentication. Works with any Google account (Gmail, Workspace, etc.).

### Setup

#### Step-by-step (Google Cloud Console)

1. Go to https://console.cloud.google.com/apis/credentials
2. Create a project (or select an existing one)
3. Enable the **Google Calendar API** (APIs & Services → Library → search "Calendar")
4. Create **OAuth 2.0 Client ID** credentials (type: Web application)
5. Add `http://localhost:3001/api/gcal/callback` as an authorized redirect URI (adjust port/host if needed)
6. Copy the **Client ID** and **Client Secret**

#### In Boomerang (UI)

1. Go to **Settings → Integrations → Google Calendar**
2. Paste your **Client ID** and **Client Secret**, then click **Connect**
3. Complete the Google consent screen in the popup window
4. Select which **Calendar** to sync with from the dropdown
5. Enable **Sync tasks to Google Calendar** and configure sync options

#### Via environment variables (Docker/Portainer)

```
GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_client_secret
```

### Features

- **Blocks** — give a task one block of focus time on your calendar. Open the task, then **Block**: choose 30, 60 or 90 minutes and a free slot Boomerang finds on today's calendar (or tomorrow's), or pick any date and time. Moving a block moves that one event, and removing it deletes only that event. Finishing the task leaves the block there as a record. Today shows a block in the day's schedule as that task's focus time. This is the only way Boomerang adds anything to your calendar: tasks with due dates are no longer pushed there automatically.
- **Today widget (iPhone)** — a Lock Screen or Home Screen widget shows how many things are on Today and the first few, plus the week's priorities when Today is clear. Tap it to open Today. If you haven't opened the app since an earlier day, it works out today's list from the dates it knows and says when it last updated.
- **Weekly review** — on Friday, Today offers fifteen minutes. The offer stays through the weekend; there's no notification and nothing counts it.
  - **Clear the inbox:** Keep or Dismiss each suggestion.
  - **Look ahead:** see what's due next week.
  - **Pick:** choose two or three priorities, never more than three.
  - **All week:** the priorities sit at the top of Today, each with its block.
  - **Not this week** hides the offer for that weekend. On other days you can change the week's priorities from Today.
- **Recurring events** — pull sync collapses recurring instances into a single task per series. (Loops no longer create recurring calendar events: automatic push was retired in favour of blocks.)
- **Event rules** — *"when an event like this shows up, make me this task."* Different from pull sync: the task is work the event **implies** rather than the event itself. A flight on the calendar creates *"update the flight budget spreadsheet"* due the day after — the flight stays an event. Match on title, location, description, attendees, organizer, or all-day-vs-timed, with contains / doesn't contain / is exactly / matches regex — conditions in the same box are **or** (any one is enough) and every box has to match, so *(N5274S or N12345) and at Hap's* is one rule — and build the task title and notes from the event (`{{event.title}}`, `{{event.date}}`, `{{event.location}}`, and regex captures as `{{match.1}}`, so a rule matching a tail number can title its task "Log 5274S hours"). Due dates are an offset in days from the event, before or after. **Test** shows what a rule would do before you save it — how many of the next 30 days' events match and what each would create. Saving a rule never backfills: events already on your calendar are noted and left alone, and an "Apply to N existing" button appears if you want them after all. Optionally suppress the triggering event's own import so you get the follow-up task and not both, and optionally restrict a rule to **events that haven't started yet** — useful because the calendar still hands Boomerang an event that's under way, so without it a flight you add to the calendar after the fact creates its follow-up task as though it were coming up. (Left off by default: *"log the flight hours"* is a rule you want firing on flights that already happened.) And when the work is the same work every time, **reuse the one task instead of adding another**: a repeat rolls the existing task's due date to the soonest event it covers and notes which one, leaving your title, notes and progress alone — so a weekly flight gives you one budget task that keeps moving, not four identical cards. Finish it and the next event starts a fresh one. Settings → Integrations → Google Calendar → Event rules.
- **Pull sync** — calendar events can be pulled as Boomerang tasks via "Sync Now" (only visible when pull sync is enabled) or automatically on app open. Events already pushed by Boomerang are filtered out. Recurring event instances are collapsed (one task per series).
- **Bulk cleanup** — "Remove Boomerang events" in Settings deletes every event Boomerang made, blocks included.
- **AI-timed events** — Claude suggests time slots (desk tasks → morning, errands → midday, people tasks → afternoon) and durations based on task size (XS=15min to XL=4h). Falls back to configurable defaults.
- **Per-task duration override** — set a custom duration (in minutes) on any task via EditTaskModal. Overrides AI/size-based defaults. Shown when a due date is set.
- **Event buffer** — optional 15-minute buffer on either side of calendar events, ensuring breathing room around meetings. Toggle in Settings → GCal.
- **All-day mode** — optionally create all-day events instead of timed events (toggle in settings).
- **Configurable sync scope** — choose which task statuses sync (not_started, doing, waiting, open). Only tasks with due dates are synced.
- **Auto-cleanup** — completing or deleting a task removes the calendar event (configurable).
- **AI deduplication** — pull sync uses exact title match + AI fuzzy matching (0.85 confidence threshold) to avoid duplicating existing tasks.
- **Offline queue** — failed GCal operations are queued alongside Trello/Notion operations (200 cap) and replayed on reconnect.
- **Calendar picker** — choose which Google Calendar to sync with from your calendar list.
- **OAuth 2.0** — secure server-side token management with automatic refresh. Tokens are stored in the database, never exposed to the browser.

## Gmail Integration (requires Google Cloud project with Gmail API)

AI-powered email scanning that automatically finds tasks and package tracking numbers in your inbox.

- **OAuth connection** — uses the same Google OAuth credentials as Google Calendar. Just enable the Gmail API in your Cloud project.
- **AI email analysis** — Claude analyzes your inbox emails to find actionable tasks (appointments, deadlines, documents to submit) and package tracking numbers from shipping confirmations. The classifier defaults to "skip" — when in doubt, it doesn't create anything.
- **Junk pre-filter** — verification codes, MFA / OTP, sign-in alerts, password resets, "verify your email" prompts, suspicious-activity notices, and auto-replies / bounces are rejected via a cheap subject/sender regex before they ever reach the AI. Saves tokens AND prevents tracking-number regex from misfiring on auth codes.
- **Pending review** — imported tasks appear with a yellow border and envelope badge. Expand a card to "Keep" (approve) or "Dismiss" it. No task is added without your review.
- **Packages are just added** — a shipping email with a tracking number Boomerang can be sure of becomes a tracked package with no tap, named after the shop that sent it. Sure means the email reads like a shipping notice and the number passes its carrier's own check, or the carrier is named right beside it. A number it can't be sure of still waits in review.
- **Configurable scan window** — defaults to 7 days back, adjustable in Settings.
- **Auto-scan** — optional 5-minute polling for new emails when enabled.
- **Manual scan** — "Scan Now" button in Settings for on-demand scanning.
- **Smart filtering** — tasks come only from the primary inbox; promotions, social, updates and forums are skipped. Shipping notices are the exception: Gmail files them under Updates, so those tabs are read for tracking numbers only, with no AI and no tasks.
- **Deduplication** — tracks processed message IDs to avoid creating duplicates on re-scan.
- **Package detection** — recognized carriers: USPS, UPS, FedEx, Amazon, DHL, OnTrac, LaserShip.

## Package Tracking (requires 17track API key)

Track packages from any carrier with automatic status updates, notifications, and delivery detection. Accessed via the Package icon in the header bar.

- **Add tracking** — enter a tracking number and optional label. Carrier is auto-detected from the number format (USPS, UPS, FedEx, DHL, Amazon, OnTrac, LaserShip). Duplicate tracking numbers are rejected.
- **Immediate tracking** — on add, the server registers with 17track and polls immediately so the card shows real status from the start.
- **Status-colored cards** — pending (gray), in transit (blue), out for delivery (teal), delivered (green), exception (red), expired (dim gray). Carrier logos displayed on each card.
- **Carrier links** — every card has a "Track on [Carrier]" link that opens the carrier's website with the tracking number pre-filled. Works even without an API key.
- **Detail modal** — tap a card to see the full tracking timeline with events, locations, and timestamps. ETA shown in the status banner.
- **Rename** — expand a card and hit Rename to change its title any time after creation (clearing the label falls back to showing the tracking number).
- **Sorting** — sort by status (default, grouped by Issues/Active/Delivered), delivery date (flat by ETA), or carrier (grouped by carrier name).
- **Batch refresh** — refresh-all button in the header polls all active packages in one batched API call. Pull-to-refresh triggers the same batch refresh.
- **Auto-refresh on open** — app loads cached data instantly, then silently refreshes all packages from 17track in the background. Cards update automatically via SSE.
- **Adaptive polling** — server-side polling adjusts frequency based on status: 15 min for out-for-delivery, 30 min for pending, 1-4 hours for in-transit, hourly for exceptions. Batched requests (up to 40 per API call) to stay within free tier limits.
- **Animated swipe actions** — swipe left on a card to reveal Refresh and Delete buttons (same smooth finger-tracking animation as task cards).
- **Signature required** — detected from tracking events. Shows a prominent badge on the card and auto-creates a high-priority errand task for full nagging escalation. Task auto-completes when the package is delivered.
- **Notifications** — delivery, exception, out-for-delivery, and signature-required notifications. Respects quiet hours.
- **Auto-cleanup** — delivered packages are automatically removed after a configurable retention period (default: 3 days).
- **Duplicate detection** — client-side live check while typing (shows warning with existing label), server-side 409 guard. Yellow "Duplicate" badge on existing duplicate cards.
- **API quota handling** — when the daily API limit is reached, a yellow banner appears with the reset time. Carrier links remain functional as a manual fallback.
- **Graceful degradation** — without an API key, the feature works as a manual tracking notebook with carrier detection and carrier website links.
- **Shortened status** — verbose carrier messages shortened on cards ("Label created, package pending"). Full text shown in detail modal.

## Weather Awareness (free, no API key)

Uses [Open-Meteo](https://open-meteo.com) to suggest the right tasks for the weather and nag about rough conditions coming up. Configured in Settings → Integrations → Weather.

- **Manual location** — search by city, zip, or address; the geocoder returns candidates and you pick one. No browser geolocation prompt.
- **30-minute refresh** — server pulls a 7-day forecast every 30 min and caches it so clients read instantly.
- **Weather-aware "What Now?"** — when suggesting tasks, the AI is told today's conditions + tomorrow + weekend outlook, and is instructed to prefer outdoor tasks on nice days before bad weather, and indoor tasks during rough stretches.
- **Forecast badges on cards** — tasks with a due date inside the 7-day window show a small weather icon + high temp next to the due-date meta. Tooltip shows condition label + precipitation probability.
- **"Best days" recommendation on the expanded card** — tapping an outdoor-leaning task card (physical or errand energy, or title keywords like "mow", "paint the deck", "wash car") to quick-expand it shows a "Best days: …" line above the notes (with a sun icon) listing up to 3 days within the forecast that are best for outdoor work, scored on condition, precip, wind, and temperature comfort. Rendered live from the cached forecast, never written into the notes field.
- **7-day forecast widget in the edit modal** — opening an outdoor task's full edit modal shows the 7-day forecast (compact 3-on-top / 4-below centered layout with condition icon, high/low, and wind per day; task's due date highlighted) above the Notes field. Reacts to in-modal energy/title changes.
- **Tag-based visibility override (per-task)** — tag any task with `outside` to force the weather to show, or `inside` to collapse it into a drawer. The "🌤 Weather" disclosure button is shown for drawer-mode tasks; click to expand. Useful when the auto-detect gets it wrong (e.g. an indoor garden task with `physical` energy). No system-wide toggle — control is per-task only.
- **Per-card hide (persisted)** — every visible weather line has a small X button; click to collapse weather on just that task. The EditTaskModal has a matching "Hide weather on this card" checkbox. Once hidden, the drawer includes a "Show weather on this card" button to reverse it. Hide flag is stored on the task and syncs across devices.
- **Weather alerts** (push + email) — three event types, de-duped per event so the same weekend-rain warning never fires twice:
  - Rare nice day — today's clear and bad weather is coming within 3 days ("Sunshine today, rain Sat–Sun — good day to mow")
  - Rough weekend — any upcoming weekend day is rainy/snowy ("Miserable weekend — lean into indoor tasks")
  - Nice stretch — 2+ clear days coming after bad weather ("Thu–Sat looking clear, plan outdoor errands")
- **No daily cap** — multiple distinct weather events in a day can all notify.
- **Morning digest** — push and email digests include a weather summary line when configured.
- **Respects quiet hours** — weather alerts are silenced during your DND window like other notifications.

## Notifications (reshaped 2026-07-24 — one calm morning digest)

The alert flood is gone. Boomerang sends **one morning digest push** (your three commitments — with implementation-intention phrasing when set — a gentle line for tasks that came back around, snoozes returning today, and Monday pool health), plus a deliberately short list of rare, high-value pings:

- **Critical tag** — the one loud thing: per-task pings every ~2h, Pushover Emergency once past due or 24h in critical.
- **Escalation ladder nudges** — tactic-aware follow-ups at each rung's cadence.
- **Per-task "Remind me"** — one gentle line per day for tasks you explicitly opted in.
- **Event pings** — package delivered/exception/signature, Quokka plan-ready.

Everything else (stale warnings, generic due-date pokes, size/pile-up warnings, habit pace, weather alerts) folds into the digest or is simply gone. Re-sending the digest replaces the previous banner instead of stacking. Digest time is configurable (default 7:00 AM, your timezone); if the server was down at digest time it sends on recovery before noon, otherwise skips the day.

### Notification Center (in-app)

The bell in the header opens an in-app notification center listing everything that's gone out (nags, package updates, weather alerts, Quokka plan pings), grouped by day. Tap a row to jump to its task; tap **Mark all read** to clear the unread state. **Read state now sticks** — it's saved server-side, so closing and reopening the center (or switching devices) keeps what you've read marked read, and task-less notifications (weather, pile-up) can be marked read too. (Previously "read" was only remembered for the current screen and reset on reopen.)

### Browser Push Notifications

Browser push notifications with configurable options:

- **Frequency**: 15 minutes, 30 minutes, 1 hour, or 2 hours
- **Types** (individually toggleable):
  - Overdue tasks — tasks past their due date
  - Stale tasks — tasks untouched beyond the staleness threshold
  - General nudges — motivational messages (AI-generated when custom instructions are set, otherwise from a built-in list of ADHD-friendly messages)
  - Stale task percentage warning — notification when the percentage of stale tasks exceeds a configurable threshold
  - Size-based reminders — advance reminders based on task size: XL tasks 3 days before due, L tasks 2 days before, M tasks 1 day before
  - AI small-task nudge — suggests a specific XS or S task by name in the notification, encouraging you to knock out a quick win

### Pushover Notifications

Reliable iOS notifications for the cases where Safari web push isn't enough. Pushover has a dedicated iOS app with full APNs entitlements, so messages are delivered immediately even when iOS would throttle web push, and priority-2 (Emergency) messages bypass Do Not Disturb / silent mode and repeat every 30 seconds for up to one hour.

- **Setup** — create account at [pushover.net](https://pushover.net), buy the iOS Pushover app ($5 one-time), copy User Key, create an Application named "Boomerang" and copy the API Token, paste both in Settings → Pushover. No DNS or webhook setup required.
- **Priority levels** map to Boomerang's existing escalation tiers:
  - **0 (normal)** — nudges, stale, size-based, pile-up, high-priority Stage 1 (before due). Honors quiet hours.
  - **1 (high)** — generic overdue, high-priority Stage 2 (on due day). Bypasses quiet hours, plays an alert sound (`pushover` ringtone).
  - **2 (Emergency)** — high-priority Stage 3 (overdue), avoidance + Stage 3. Bypasses Do Not Disturb / silent mode, repeats every 30 seconds for up to 1 hour, uses the `persistent` ringtone.
- **Receipt cancellation** — when an Emergency alarm is ringing, resolving the task in any way (complete, snooze forward, due-date forward, delete, reframe) cancels the retry loop server-side so the alarm stops as soon as you act.
- **Per-type toggles** — high priority, overdue, stale, nudges, size-based, pile-up, package delivered, package exceptions
- **Test buttons** in Settings:
  - **Test Pushover** — sends a priority-0 hello message to validate credentials
  - **Test Emergency** — sends a real priority-2 alarm with 90-second auto-cancel, so you can validate the alarm rings on iOS without waiting an hour for it to expire on its own
- **iOS branding caveat** — notifications appear under the Pushover app on iOS, not as native Boomerang notifications. The title is prefixed with `[BOOMERANG]`. You can upload Boomerang's icon as the application icon in the Pushover dashboard so each message shows the Boomerang icon next to the body.
- **Optional env fallback** — `PUSHOVER_DEFAULT_APP_TOKEN` lets you skip the App Token field for self-hosted instances; User Key is always per-user
- **Graceful no-op** — if either credential is missing, Pushover is silently inert. Web push and email continue working unchanged.
- **Failure isolation** — Pushover failures (network errors, API outages) do not break web push or email delivery for the same notification event

### Email Notifications

Server-side email notifications that work even when the app isn't open. Requires SMTP configuration via environment variables.

- **SMTP configuration** — `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` env vars
- **Recipient** — set via Settings UI (`email_address`) or `NOTIFICATION_EMAIL` env var
- **Gracefully tolerant** — if SMTP is not configured, the system is completely inert (no errors, no broken UI)
- **Per-type toggles** — independently enable/disable email for each notification type:
  - High priority tasks, overdue tasks, stale tasks, general nudges, size-based reminders, pile-up warnings
  - Package tracking: delivered, exceptions
- **AI nudge messages** — email nudges use Claude AI to generate contextual, motivating one-liners specific to the task being nudged. Falls back to static messages when no API key is configured.
- **Batch mode** — when enabled, all triggered notifications are combined into a single email with sections instead of sending individual emails. Toggle in Settings → Email Notifications.
- **Same notification logic** — uses identical frequencies, quiet hours, and avoidance boost as push notifications
- **Dark-themed HTML emails** — styled to match the app aesthetic
- **Test email** — send a test email from Settings to verify SMTP configuration
- **Server-side throttling** — throttle timestamps stored in SQLite (not localStorage), persists across restarts

## Morning Digest

Scheduled daily summary notification via email and/or push at a configurable time (default 7:00 AM).

- **Content** — open task count, overdue count, stale count, due-today count
- **Channels** — email and push toggles independent of each other
- **Time picker** — set your preferred digest time in Settings → Notifications
- **Throttled** — fires once per 23 hours (won't re-fire the next minute)
- **Conditional** — only fires if there are open tasks

## Markdown Import

Bulk import tasks from markdown text or files. Accessible from the Data tab inside Settings (open Settings via the ⚙ icon in the header).

- **Supported formats** — checkboxes (`- [ ] task`), bullet lists (`- task`, `* task`), numbered lists (`1. task`)
- **Sections** — `## Headings` become group labels in the preview
- **Smart filtering** — completed checkboxes (`- [x]`) and plain paragraphs are skipped
- **Preview flow** — paste or upload → preview parsed tasks → select/deselect → import
- **File upload** — accepts `.md`, `.txt`, `.markdown` files

## Sorting

Tasks can be sorted via a dropdown in the header. Available sort options:

- **Age** — oldest tasks first (default)
- **Due date** — earliest due date first
- **Size** — smallest effort first
- **Name** — alphabetical by title

## Offline Mutation Queue

When the server is unreachable, mutations (task updates, creates, deletes) are queued in localStorage (`boom_mutation_queue`, 200 cap) and replayed sequentially on reconnect. The queue folds to one entry per task or loop before it replays, a delete always beats the edits queued after it, and anything older than an hour is discarded rather than replayed from a stale copy. The header wordmark turns amber while changes are pending; the activity log lists the count and can discard them.

## High Priority Tasks

Tasks can be marked as high priority via a toggle in the Edit modal. High priority tasks get 3-stage notification escalation:
- **Before due** — notified 24 hours before due date (configurable)
- **On due date** — every hour (configurable)
- **Overdue** — every 30 minutes (configurable)

## Header Layout & Navigation

Navigation is split by theme family (`isKept` in `AppV2.jsx`) and by mobile vs. desktop. Which one a given install sees depends on Settings → General → Theme.

**Standard theme, mobile:**
- Header: sparkle (Quokka) + Packages icon always visible in the top-right; a ⚙ icon opens the **SystemMenu** popover (Settings, Analytics, Done, Suggestions, Activity log)
- **BottomTabs**: Today | New | What now | Spaces — New short-taps to an inline quick-add, long-presses to the full Add Task modal; Spaces opens the **SpacesHub** (Projects / Routines / Knowledge picker)
- Click outside or Escape dismisses any open popover/sheet

**Kept theme, mobile:**
- Top bar on every screen: the Boomerang wordmark (tap for Home), Quokka, and the bell.
- One bottom line on every screen (BOOM-84): **Go to**, "Tell Boomerang anything" and the coral **Throw** button. There is no tab bar and no More screen. Go to holds Home, Tasks, Loops, Lists, Notebook, Projects, Packages, Reminders, Flight log, Activity, Board and Settings.
- One look everywhere: a neutral canvas, white cards, the Geist typeface, black primary buttons, grey secondary ones, and coral as the single accent. Sheets float clear of the screen edges.
- Naming is metaphor-flavored where it fits ("Caught it.", "↩ returns Tue") and plain everywhere else (Loops = routines, Projects, Flight log = the completion history)

**Desktop (both themes, ≥769px):** bottom nav is hidden; navigation lives in a persistent sidebar (Kept) or side drawer + header icons (Standard).

## Desktop UI

![Kept desktop Tasks in Board view](images/kept-desktop-tasks-board.png)

*Desktop command center: sidebar, Tasks in Board view mode, and the Today rail.*

**Standard theme:**
- **Kanban board** — 6-column board (Doing, Up Next, Waiting, Snoozed, Backlog, Projects) with drag-and-drop between columns
- **Hover states** — task cards reveal action buttons on hover
- **Side drawer** — EditTaskModal renders as a 480px right-side drawer instead of bottom sheet, with slide-in animation
- **Richer cards** — desktop cards show notes preview (first 120 chars), checklist progress bar with done/total count, and always-visible tags
- **Keyboard shortcuts** — `n` (new task), `/` (search), `j`/`k` (navigate), `Enter`/`e` (edit), `x` (complete), `s` (snooze), `Escape` (close/deselect), `?` (help). Disabled when typing in inputs.
- **Sheet modals** — Settings, Routines, Analytics, and Edit Task use centered sheet-overlay modals with X close button
- **Compact header** — "What now?" button in header instead of bottom bar

**Desktop** (`src/kept/KeptDesktop.jsx`): opens on the home screen, as the phone does (BOOM-85). A persistent sidebar lists the same places as the phone's Go to, with the same names and icons (Home, Tasks, Loops, Lists, Notebook, Projects, Packages, Reminders, Flight log, Activity, Board), then Quokka, Notifications and Settings at its foot. Tasks and Loops keep a right-hand rail of what is due, and **⌘K Throw** captures from anywhere. The board and the older Today screen are one click away. Kanban survives as a **Board** view-mode option within Tasks rather than the default view. This is the newer, more actively developed of the two desktop layouts — see `wiki/Kept-Design-Language.md` for what's shipped vs. still in progress.

## Cross-Client Sync

Multiple clients (e.g. PWA + browser tab on the same phone) stay in sync via Server-Sent Events (SSE):

- **Real-time updates** — when you edit in one client, the other receives the change within ~1 second
- **Automatic reconnect** — if the SSE connection drops (mobile background throttling, network interruption), it auto-reconnects
- **Visibility resume** — switching back to the app triggers an immediate sync check as a safety net
- **Stale client protection** — the server rejects writes from old cached JavaScript to prevent data loss

## Pull-to-Refresh

On touch devices, pull down on the task list to refresh data from the server.

## Motivational Toasts

- **AI-generated messages** — when a task is created or updated (title/energy change), Claude pre-generates 4 toast variants (quick completion, normal, long-overdue, reopen) with both headline and subtitle. Messages are stored on the task and served instantly — no async delay.
- **Backfill on load** — pre-existing tasks without messages get them generated in the background on first load (staggered 1s apart).
- **Static fallback** — if AI messages aren't available, funny static messages are used ("Archaeologists found this task", "The sequel nobody asked for", etc.)
- **Undo button** — each completion toast includes an Undo button with a 4-second window to reverse the completion
- **Did it yesterday** — tick something before noon that was already on your list yesterday and the toast also offers *Did it yesterday* (the banner stays up 8 seconds instead of 4). Tap it and the completion moves to yesterday evening: today's count drops it, yesterday's count gains it, and a loop's check moves to yesterday so tonight's instance still shows up instead of the loop slipping a day. If it was one of yesterday's committed picks, the "came back around" count from last night's rollover is undone too. Ignoring the button keeps today, exactly as before. The banner then reads *Counted for yesterday*, and the activity log records it.
- **Last night list** — the top of Today lists what was on yesterday's plate and either got ticked this morning or is still open. *Yesterday* credits it to last night (or completes it as of last night); the ✕ keeps it on today or leaves it open, and that answer holds on every device for the rest of the day. *Not now* hides the list for today on that device. It catches what the banner can't: ticks from the watch, and things you did last night and never ticked at all.
- **Loop card tick, the morning after** — ticking a loop's circle on Today while last night's instance is still open now completes that instance (and offers *Did it yesterday*) instead of checking today off beside it and leaving last night's task open.
- **No points** — the subtitle shows days on the list and how many you've done today; points were removed in 2026-11

## Done List

- View all completed tasks grouped by date
- Per-task display of how long it was on the list
- **Reopen tasks** — any completed task can be reopened and returned to the active list
- Today's completions highlighted at the top with a count
- "Done today" counter displayed in the header, linking to the done list

## Data Export/Import

- **Export**: downloads a JSON backup of all tasks, routines, settings, and labels. Tasks and routines are read from the server, so it needs a connection; without one it says nothing was exported
- **Import**: upload a previously exported JSON file to restore data (triggers a page reload)
- Available in Settings under the "Data" section

## Daily progress (no points, no streaks)

Boomerang counts what got done; it doesn't score it. Points and rally (the
day streak and per-loop streaks) were removed on 2026-11-15 (BOOM-33): no
"+N pts" on a completion, no points goal, no streak to protect.

There is no daily goal either (BOOM-46, 2026-11-17): no "N of 3" target, no
progress ring, no catch counter, no achievements. A day's count is simply the
tasks finished that day, the same number Analytics uses everywhere.

## Analytics

Open it from the header's ↗ button (Kept) or the SystemMenu. Everything here
counts tasks completed:

- **Counts** — today, last 7 / 30 / 365 days, lifetime, and best day ever, all counting tasks finished
- **Daily completion chart** — tasks per day for the selected range (7d, 30d, 90d, 1y, all time; all time groups by week)
- **Day-of-week patterns** — which days you get the most done, current day highlighted
- **Balance radar, tag, energy, size and impact breakdowns** — completions by label, energy type, T-shirt size and impact
- **52-week pattern** — GitHub-style graph of daily completions; scrollable on mobile, opens scrolled to today
- **Loops tab** — when each loop was last done, most recent first. No per-loop totals: a count per loop is a score
- **No achievements** — the badge grid was removed with the daily goal (BOOM-46); badges already earned stay stored, unshown
- **AI tab** — AI usage and estimated cost for the range
- **Caught** — jump to the list of completed tasks

**Away** (Settings) holds due dates and nags while you're away, and loops don't count those days as missed.

## Find Related (Notion)

From any expanded task card, use the "Find Related" button to search your Notion workspace for related pages. Results can be linked to the task, or you can create a new Notion page directly from the search results. This supplements the existing Notion linking available in Add and Edit modals.

## Smart Recurrence

When a routine spawns a new task instance, AI can suggest an appropriate due date based on the routine's notes, cadence, and completion history. This helps recurring tasks get realistic deadlines instead of a generic default.

## File Attachments

Attach files to any task (5 MB limit per file). Attachments can be added in the Add Task modal or Edit Task modal, and are viewable in the expanded task card.

- **Auto-research** — adding an attachment automatically triggers the Research feature, including the file as a Claude API content block (image or document type)
- **Trello sync** — attachments are uploaded to Trello when pushing a task
- **Notion sync** — attachments are uploaded to Notion via the 3-step file upload API when creating a page

## Version Display

The current app version (from git tags or the `APP_VERSION` build arg) is shown in the Settings header.

## Authentication (optional)

Off by default — Boomerang is built for single-user, trusted-machine use. When
you host it externally, enable a login gate by setting `AUTH_PASSWORD_HASH` (or
`AUTH_PASSWORD`) and `API_TOKEN` in the environment (`node scripts/auth-setup.js`
generates both). Once enabled, the app shows a password login screen; signing in
stores a 30-day session cookie. Automations (the iOS Shortcut, a future native
app) authenticate with the API token instead. See the README → Authentication
and `wiki/Security-Notes.md` for setup and the threat-model details.

## Create tasks from anywhere on iOS (Shortcut)

With auth enabled, an iOS Shortcut can drop a task into Boomerang from the share
sheet (share a Message, email, webpage, or selected text → *Add to Boomerang*),
Siri, the Action button, or Back Tap — no native app needed. It POSTs to
`/api/intake` with the API token; the task lands with AI sizing/energy inferred
in the background. Step-by-step build instructions: `wiki/iOS-Shortcut.md`.

## Voice capture — "Hey Siri, Boomerang Capture"

Hands-free capture from phone, Watch, or CarPlay: a Siri-invoked Shortcut
dictates a phrase and POSTs it to `/api/capture` (API-token authed,
rate-limited 30/min). The task lands in the inbox untouched — no project, no
due date, no priority; capture is not triage — stamped with
`capture_source: "siri"` so future surfaces can identify voice-captured items.
Long dictation keeps the first 500 chars as the title and preserves the full
text (up to 2,000 chars) in notes, so nothing is silently lost. Setup recipe:
`wiki/Capture-Shortcut.md`.

On the native iOS app, the built-in **"Add Boomerang task" App Intent** is the
first-class version of this: same `/api/capture` target, plus an on-device
offline queue — a capture made with no connectivity (car, dead zones) is
stored in the App Group and replayed on the next capture or app open, so a
thought is never lost to a network blip. See `wiki/iOS-Native-App.md`.

### Alarms on a loop — Dev native trial

A loop's page has an **Alarm** card (Dev phone app only). It shows:
- **Rings:** the days and a time per day, for example "Mon · Tue · Thu · Fri 2:00 PM / Wed 1:30 PM".
- **First warning:** how many minutes before the alarm.
- **Snooze:** its length.
- **Done button says:** for example "Leaving now".
- **One-off changes:** skipped days and extra days.
- **Next up:** the next three alarms.

Tap a row to change it. **When it rings** is a sheet with day chips, a time per day, and one-off dates or skips.

The first time, **Arm on this phone** sends it to the phone. After that, every change you save goes to the phone right away ("Updated on this phone."). The badge reads Not armed yet, Armed on this phone, Changes waiting, Off, or On hold.

**On hold** means one of two things:
- the loop's own phone reminder is on, and the card offers **Turn off the reminder** so you don't get both;
- the loop is paused, ended or on Autopilot.

The phone holds 16 alarms at a time. One arming covers the next 16, and the card says how far that reaches ("Armed through Dec 14"). Nothing re-arms by itself: within five days of the end, the card and Today say so and offer **Re-arm to keep going**.

**Today** shows an **Alarm today** card with the time, the first warning and the done button. Tapping it stops that day's remaining alarms and records the tap. It doesn't mark the loop done. The card then reads "Leaving now at 1:52 PM".

**Settings → Notifications → Alarms** lists what this phone holds and has **Cancel all alarms on this phone**. Permission and the one-minute sound test stay in **Test channels**. Stop on the alarm only silences it.

**Done when I arrive** (Dev phone app, needs one rebuild). On the Alarm card, save a place: tap **Use where I am now**, or type an address and tap **Find**. Then name it and turn it on.
- Saving asks iOS for "Always" location, so arriving counts even when Boomerang is closed.
- Arriving there from an hour before to an hour after that day's alarm stops the rest of that day's alarms and marks the loop done for the day.
- You get a quiet notification ("Arrived at School, 2:14"), and Today's alarm card reads "Arrived at School at 2:14".
- Outside that window, being there does nothing.
- **Without Always location:** the card says arrival can't be detected, and the alarm works as before.
- **Turning arrival off** stops the phone watching the place right away. Any other change waits for a re-arm, like the rest of the card.
- **Privacy:** only the place you saved and the arrival time are kept, never your location history.

Details and limits: [Alarm Rules](Alarm-Rules.md).

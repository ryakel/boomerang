# Configuration

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `PORT` | No | `3001` (prod) / `3002` (dev) | Server port |
| `DB_PATH` | No | `./boomerang.db` (local) or `/data/boomerang.db` (Docker) | SQLite database file path |
| `ANTHROPIC_API_KEY` | No | — | Default Claude API key for AI features (users can override in UI) |
| `NOTION_INTEGRATION_TOKEN` | No | — | Default Notion integration token (users can override in UI) |
| `TRELLO_API_KEY` | No | — | Trello API key for card sync (users can override in UI) |
| `TRELLO_SECRET` | No | — | Trello API token for card sync — despite the name, this is the **token** from the authorize URL, NOT the "Secret" from the Trello admin page (users can override in UI) |
| `GOOGLE_CLIENT_ID` | No | — | Google OAuth Client ID for Calendar sync (users can add in UI) |
| `GOOGLE_CLIENT_SECRET` | No | — | Google OAuth Client Secret for Calendar sync (users can add in UI) |
| `TRACKING_API_KEY` | No | — | 17track API key for package tracking (users can add in UI). Free tier: 100 queries/day. Get key at [api.17track.net](https://api.17track.net) |
| `SHIPPO_API_TOKEN` | No | — | Shippo **live** API token — the USPS tracking backend (USPS blocks third-party tracking since April 2026; 17track can't serve it on the standard plan). Users can add in UI (`shippo_api_token` setting); env wins when both are set. Without it, USPS packages are link-out cards. Non-Shippo shipments bill ~5¢/tracking number. Get a token at [goshippo.com](https://goshippo.com) |
| `PRIVATE_NOTES_ALLOW_REENROLL` | No | — | Only for a server with **no** password, and only temporarily. Set to `1` to let a new phone replace the private-notes key when the old phone is gone, then remove it. A server with a password never needs it: the password does that job. See [Private Notes](Private-Notes.md) |
| `PUSHOVER_DEFAULT_APP_TOKEN` | No | — | Pushover application token used as fallback if not set in Settings UI. Per-user keys are still required. Get a token at [pushover.net](https://pushover.net). |
| `PUBLIC_APP_URL` | No | — | Public URL where Boomerang is reachable (e.g. `https://boomerang.example.com`). Used to build deep-link URLs in notifications so tapping opens the relevant task. Without this, notifications still send but aren't tappable. |
| `APP_VERSION` | No | `dev` | Version string injected at build time (used if git tags are unavailable) |
| `SEED_DB` | No | `0` | Set to `1` to wipe and seed the database on startup with realistic test data. Uses Claude API if `ANTHROPIC_API_KEY` is set, otherwise falls back to static `scripts/seed-data.json`. Only exposed in `docker-compose.dev.yml`. |

**None are required.** The app starts and works fully without API keys. AI features (Polish, What Now, Reframe, date inference, size inference, smart nudges) are disabled without an Anthropic key. Notion features are disabled without a Notion token.

The server also reads from a `.env` file if present, supporting both `ANTHROPIC_API_KEY` and `VITE_ANTHROPIC_API_KEY` (legacy) formats.

## API Key Priority

For each request, the server resolves keys in this order:

1. **User-provided key** (sent via `x-anthropic-key` or `x-notion-token` request header from the UI)
2. **Environment variable** (`ANTHROPIC_API_KEY` or `NOTION_INTEGRATION_TOKEN`)

If neither is set, AI and Notion API calls return a 400 with a descriptive error message. The rest of the app continues to function normally.

When an environment variable is set, the Settings UI shows a "Set by environment variable" status message instead of the input field, since the env var is already providing the key. This applies to Anthropic, Notion, and Trello credentials.

## Settings (in-app)

All settings are accessible via the gear icon in the header, organized into six tabs: **General, Tasks, Labels, Integrations, Notifications, Data** (reorganized 2026-07-11 — the old layout split closely-related settings across a near-empty `AI` tab and a standalone `Logs` tab with no cross-reference; see `CLAUDE.md`'s "Settings IA Rethink" for the full before/after).

![Settings → General](images/settings-general.png)

*Settings → General: light/dark/system mode, an **Old theme** switch (off unless turned on; shows the app as it looked before the redesign, on that device), and Home screen options. Pure appearance — task-behavior fields moved to Tasks below.*

### Tasks

![Settings → Tasks](images/settings-tasks.png)

*Settings → Tasks: task-behavior thresholds with the AI-tone custom instructions right below them.*
- **Default due date** — days from now for new tasks (default: 7, set to 0 to disable)
- **Staleness threshold** — days before a task is marked stale (default: 2, range: 1-30) — drives both the Stale section on the task list and the Stale notification type
- **Reframe trigger** — snooze count before reframe is required instead of snooze (default: 3, range: 1-20)
- **DIY reality check** (`diy_reality_check`, default on) — repair/construction-shaped tasks get an automatic blunt "DIY or hire it out?" verdict, hire-out by default; a hire verdict switches that task's reminders to push the call instead of the repair. Per-task override in the edit modal.
- **Growth areas** — standing reminders about yourself ("be patient with the kiddo"), NOT tasks: no due date, no nagging, no score, no completion. One morning and one evening area is picked each day, reworded fresh by AI, and shown as a banner on Today; persistent ones are also injected contextually into What Now and Quokka. Per-area timing (Morning / Evening / Persistent) and day scope (Any / Weekdays / Weekends). Stored in the `growth_areas` app_data collection with dedicated endpoints, NOT in the settings blob. Also editable from the Notebook, and by Quokka ("I want to work on being more patient"). Full spec: `wiki/Growth-Areas.md`.
- **Impact dates** — a list of upcoming events (label, date, lead days, linked task label) that make related work rank higher as they approach (Impact sort, Today ordering). E.g. "Christmas · 12-25 · 21 days lead · label `xmas`" boosts every `xmas`-tagged task through December. Stored as `impact_dates`; Quokka can edit the list too.
- **AI custom instructions** — free-text field that shapes all AI output (Polish, What Now, Reframe, smart nudges, Quokka tone, size/energy/impact inference). Import from `.md`/`.txt`, export to `.md`, clear button when set. The Anthropic API key itself is configured in Integrations (see below); this tab just links there.

### Lists

- **Voice default** (`default_list_id`, default empty = always ask) — which list a voice capture lands in when you don't name one ("add milk to Boomerang"). Set it in **More → Lists**, next to the list index, because that is where you can see the lists you are choosing between. Empty means Siri asks.
  - Naming a list explicitly ALWAYS wins over the default. The matching rules are pure and live in `server/listMatch.js`: exact name beats prefix beats substring beats card name, and a tie is **asked about, never guessed** — these lists are shared with someone else, so filing into the wrong one is worse than an extra Siri turn. Orphaned lists are never a target.

### API Keys (Integrations tab)

![Settings → Integrations](images/settings-integrations.png)

*Settings → Integrations: every integration connects, configures, and disconnects inline.*
- **Anthropic API key** — for AI features. Stored in localStorage, sent as `x-anthropic-key` header. Hidden when env var is set.
- **Notion integration token** — for Notion features. Stored in localStorage, sent as `x-notion-token` header. Hidden when env var is set.
- **Trello API key + token** — for Trello card sync. Stored in localStorage, sent as `x-trello-key` and `x-trello-token` headers. Hidden when env vars are set. After entering credentials, click Connect to select a board and list.
- **Google Calendar Client ID + Secret** — for Google Calendar sync. Stored in localStorage, sent as `x-google-client-id` and `x-google-client-secret` headers. Hidden when env vars are set. After entering credentials, click Connect to complete OAuth flow and select a calendar.

- **Google Calendar → Show on Today** (`gcal_today_hidden`, default `[]`) — every calendar the connection can see is listed with a checkbox; unticked ones are left off Today. Stored as the calendars to leave out, so a calendar added later shows up on its own. Ordinary preference in the settings blob.

### Display
- **Task count display** — controls the header task count format:
  - **Open only** — just the non-snoozed open count
  - **Active** — fraction of non-snoozed open / (open + backlog)
  - **All** — fraction of non-snoozed open / (open + done)

### Labels
- Create custom labels with names and colors (10 color options)
- Delete existing labels
- Default labels: inside (blue), outside (green), follow-up (orange), wake-me (red — quiet-hours bypass), critical (dark red — critical mode)

![Settings → Labels](images/settings-labels.png)

*Settings → Labels: rename inline, pick colors, reorder with the arrows.*

### Notifications
- Enable/disable browser push notifications
- Check frequency: 15m, 30m, 1h, 2h (default: 30m)
- Toggles for: overdue tasks, stale tasks, general nudges
- **Pile-up** — one card holds everything for "too many open tasks": the `max_open_tasks` limit, the percentage/day-age warning threshold, and the label-exemption picker (previously split across General and Notifications with no cross-reference; consolidated 2026-07-11). See the Features page's Notifications section for the full "Exempt labeled tasks" description.
- **Away mode** (`Notifications → Away mode`, 2026-07-29) — holds due-date and nag
  notifications while you're away, freezes the streak, and lets critical tasks
  through. Set a first and last day (both inclusive), or leave the end empty for
  open-ended. **A start date in the past is accepted** — set it after you get
  back and the window still covers the trip, which is the case that actually
  happens. The row's summary on the Notifications page always states the dates
  (`Jul 27 – Jul 31`) rather than a bare "On": invisible suppression is this
  feature's whole hazard, so it has to be readable without opening anything.
  Stored in its own `app_data` key (`vacation_window`) with dedicated
  `GET`/`POST /api/vacation` endpoints — **not** in the synced settings blob,
  because a stale client would push `vacation_mode: false` and switch it off
  mid-trip. The legacy blob keys (`vacation_mode`, `vacation_started`,
  `vacation_end`) are read once as a fallback and never written.
- **Critical mode** — one card for the critical tag's behavior: the critical label name (`crisis_label`, default `critical` — internal setting keys keep the original crisis_* names), the per-task nag cadence (`notif_freq_crisis`, default 2h, fractional ok), the "Still critical?" check-in window (`crisis_stale_days`, default 7, 0 = never), and the auto triage checklist toggle (`crisis_auto_breakdown`, default on). Critical pings ride the per-channel High-priority toggles rather than adding new ones. See the Features page's Critical section.

### Pushover (reliable iOS notifications)
- Solves the iOS Safari web-push throttling problem — Pushover has a dedicated iOS app with full APNs entitlements
- **Setup:** create account at [pushover.net](https://pushover.net), buy the iOS app ($5 one-time), copy the User Key, create an Application named "Boomerang" and copy the API Token, paste both in Settings → Pushover
- **Priority levels:**
  - 0 (normal) — nudges, stale, size, pile-up, high-priority Stage 1 (before due) — honors quiet hours
  - 1 (high) — generic overdue, high-priority Stage 2 (on due day) — bypasses quiet hours, plays an alert sound
  - 2 (Emergency) — high-priority Stage 3 (overdue), avoidance + Stage 3 — repeats every 30 seconds for up to 1 hour, bypasses Do Not Disturb
- **Receipt cancellation:** Emergency alarms automatically stop when you resolve the task (complete, snooze forward, move due date forward, delete, reframe). Pushover stops retrying at the 1-hour mark even without explicit cancel.
- **Per-type toggles:** high priority, overdue, stale, nudges, size, pile-up, package delivered, package exception
- **Test buttons:** "Test Pushover" (priority 0) and "Test Emergency" (priority 2 with 90-second auto-cancel) — to validate the channel without waiting for a real trigger
- **Optional env fallback:** `PUSHOVER_DEFAULT_APP_TOKEN` lets you skip the App Token field for everyone using this self-hosted instance; User Key is still per-user

## Email Deliverability

Digest emails to your inbox (not spam) require sender authentication. The default From address falls back to your SMTP_USER which often gets flagged.

**Best practice:**
1. **Use a domain you control.** Generic relay defaults (`@sendgrid.net`, personal `@gmail.com`, etc.) frequently hit spam.
2. **Configure SPF, DKIM, and DMARC** for the sending domain on your SMTP relay.
3. **Set the From name and address** in Settings → Email Notifications → From address. Settings UI override beats env var beats SMTP user.
4. **Test with [mail-tester.com](https://mail-tester.com)** — score 9+/10 if SPF/DKIM/DMARC are correctly set up.
5. **Avoid `noreply@` addresses** — providers increasingly downrank these.

**Recommended providers** that make custom-domain auth easy:
- [Postmark](https://postmarkapp.com), [Resend](https://resend.com), [Mailgun](https://www.mailgun.com), [AWS SES](https://aws.amazon.com/ses/)

### Data
- **Export** — download JSON backup of all tasks, routines, settings, and labels
- **Import** — upload a JSON backup to restore data
- **Activity log** and **Markdown import** — same tab
- **Server logs** — live tail of the server process (Google/Push/Email/DB/SSE lines + errors), folded in here from the old standalone `Logs` tab as of the 2026-07-11 reorg — same diagnostics category as Activity above
- **Danger zone** — clear completed tasks / clear all data (see below)

### Activity Rings and Goals (removed)
- The daily task goal, its progress ring and the points goal are gone (points 2026-11-15, BOOM-33; the task goal 2026-11-17, BOOM-46). A stored `daily_task_goal` is ignored.
- **Away mode** — see Notifications below.

### Danger Zone
- **Clear completed tasks** — removes all done tasks
- **Reset streaks** — clears all streak and analytics data (requires double confirmation)
- **Clear all data** — deletes all tasks, routines, settings, labels, and history (requires confirmation)

## Alarm rules (Dev native trial)

[Alarm rules](Alarm-Rules.md) attach editable alarm policies to existing tasks or
routines. Weekly times, dated overrides/skips, IANA timezone, early-cue offset,
snooze interval and acknowledgment text are stored in their own migration-063
table with revision/device checks. They are not settings-blob keys. No rules are
seeded or armed by default. A separate review/arm step owns a bounded schedule
on one phone; ordinary App builds and production API reject this dev trial.

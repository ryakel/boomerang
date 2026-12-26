# Architecture

## Overview

```
Browser (React PWA)
  ├── localStorage (offline cache)
  ├── EventSource /api/events ──> SSE (real-time sync)
  └── fetch /api/* ──> Express Server
                          ├── /api/health       → Health check (returns {status: "ok"})
                          ├── /api/events       → Server-Sent Events for cross-client sync
                          ├── /api/data          → SQLite (GET all, PUT all, POST all, PATCH collection, DELETE all)
                          ├── /api/log           → Client log relay (diagnostics in server terminal)
                          ├── /api/messages      → Anthropic Claude API proxy
                          ├── /api/notion/*      → Notion API proxy (search, pages, status)
                          ├── /api/trello/*      → Trello API proxy (boards, lists, cards, sync)
                          ├── /api/gcal/*        → Google Calendar API proxy (OAuth, events, calendars)
                          ��── /api/packages/*    → Package tracking (CRUD, polling, 17track v2.4 API)
                          ├── /api/lists/*       → Shared lists (CRUD, items, forced Trello sync)
                          │                        + /sources/* — link a whole card or column
                          ├── /api/email/*       → Email notification status and test
                          ├── /api/push/*        → Web push notification status, subscribe, test
                          ├── /api/pushover/*    → Pushover notification status, test, test-emergency
                          ├── /api/weather/*     → Weather forecast cache, refresh, geocode (Open-Meteo)
                          └── /api/keys/status   → Reports which API keys are set via env vars
```

## Component Architecture

**TaskActionsContext** (`src/contexts/TaskActionsContext.jsx`): All task action callbacks (`onComplete`, `onSnooze`, `onEdit`, `onExtend`, `onStatusChange`, `onUpdate`, `onDelete`, `onGmailApprove`, `onGmailDismiss`) plus `isDesktop` are provided via React Context. TaskCard only receives `task`, `expanded`, and `onToggleExpand` as props. KanbanBoard and ProjectsView consume actions from context rather than prop drilling.

**Entry point** (`src/App.jsx`): renders `AppV2` (`src/AppV2.jsx`) unconditionally inside the ErrorBoundary, and wires global error logging. The legacy v1 UI was deleted on 2026-06-10 and the `src/` tree was flattened the same day (Kept K0): components in `src/components/`, hooks in `src/hooks/`, Kept's own surfaces (Today/Loops/Tasks/More, the desktop command-center shell, FlightTrail/MonthDots/DensityRibbon/DayArc) in `src/kept/`. The old `localStorage.ui_version` flag and `?ui=` escape hatch are ignored. `data-ui-version="v2"` is mirrored on the documentElement and `data-ui="v2"` activates the namespaced design tokens (`src/tokens.css`, all `--v2-*`).

**Theme palette family** (`data-theme` attribute on documentElement): `light` (default), `dark`, `kept-light`, `kept-dark`, plus `system`/`kept-system` sentinels that resolve live to one of those four via `prefers-color-scheme` (`src/theme.js`'s `resolveTheme()`/`watchSystemTheme()`). Standard light/dark token defaults live in `src/tokens.css`; Kept's `--bm-*` tokens live in `src/kept/palette.css`. Both the Terminal theme (removed 2026-06-10, Kept K0) and the Wallaby theme (removed 2026-06-12, K6) are fully torn out — only the migration shims in `loadSettings()` + the index.html pre-paint script survive, silently upgrading any stored `terminal*`/`wallaby*` value onto `kept-dark`/`kept-light`. Theme values + browser-chrome colors are registered in `src/theme.js` (`THEME_COLORS`, `applyTheme()`); index.html keeps an inline pre-paint copy that mirrors the same sentinel-resolution table (inline scripts can't import modules).
- `DateField` (`src/components/DateField.jsx`) — bracketed text trigger that opens the native date picker via `input.showPicker()`. Renders `[ due date ]` empty / `[ YYYY-MM-DD ]` filled, plus an inline `× clear` button.
- `TypingSuggestions` (`src/components/TypingSuggestions.jsx`) — Quokka empty-state suggestion list where each row types itself in sequentially. Pending/active/complete states render the same element with different visual treatments; completed rows are real clickable buttons.

There are no `check:terminal-*` convention smoke tests anymore — both were dropped with the Terminal teardown. `npm test` today runs `scripts/dates.test.mjs` + `scripts/cycles.test.mjs` (unit tests) followed by `scripts/smoke-test.sh` (build + boot + `/api/health` + bundle-parses check).

## Data Flow

1. **On app load**: React renders immediately from localStorage (fast first paint). An SSE connection opens to `/api/events`, which returns the current server version. The client then fetches `GET /api/data` and hydrates React state and localStorage from SQLite. If the server is empty, the client pushes its localStorage state up.
2. **During use**: All writes go to React state → localStorage (instant) → debounced (300ms) `PUT /api/data` to SQLite. The server bumps a version counter and broadcasts the new version to all SSE clients.
3. **Cross-client sync**: When a client receives an SSE update from a *different* client (identified by `_clientId`), it fetches the latest data from the server and hydrates. Updates from the client's own writes are acknowledged without refetching.
4. **Visibility resume**: When the app becomes visible (tab switch, phone unlock), the client fetches the latest server state as a safety net — covers SSE connections killed by iOS background throttling or proxy timeouts.
5. **Page unload**: Any pending changes are flushed via `navigator.sendBeacon` (POST) before the page closes.
6. **Offline**: If the server is unreachable, the app continues to work from localStorage. SSE auto-reconnects when connectivity returns, and the client syncs on reconnect.

## SSE (Server-Sent Events)

The server maintains a set of active SSE connections. Each data write (PUT, POST, PATCH, DELETE) bumps a monotonic version counter and broadcasts a message to all connected clients:

```json
{ "type": "update", "version": 42, "sourceClientId": "cafbe117-..." }
```

On initial connection, the server sends:

```json
{ "type": "connected", "version": 42 }
```

A keep-alive ping (`: ping\n\n`) is sent every 30 seconds to prevent proxy/load-balancer timeouts.

### Stale Client Guard

Writes to `PUT /api/data` or `POST /api/data` that do not include a `_clientId` in the request body are silently rejected (200 response, no data written). This prevents stale PWA service worker caches — which may still be running old JavaScript — from overwriting current data.

### Bulk-Write Path Is Settings/Labels Only

`PUT /api/data` and `POST /api/data` write app_data JSON blobs (settings, labels, etc) only. They reject (HTTP 400) any payload that includes `tasks`, `routines`, or `packages` keys, with `bulk_path_does_not_accept_arrays` and a hint pointing at the per-record APIs. `setAllData()` in `db.js` throws on the same keys as belt-and-suspenders for any internal caller.

The `syncTasksFromArray` / `syncRoutinesFromArray` / `syncPackagesFromArray` helpers were deleted on 2026-05-08. They were the wipe vector that destroyed 153 tasks on 2026-05-07 (a client whose initial GET failed pushed `tasks: []` via the manual-flush code path; the helpers dutifully deleted every existing row whose id was missing from the empty incoming array).

The client side was hardened in the same change: `buildPayload()` in `src/hooks/useServerSync.js` no longer includes `tasks` or `routines` — only `settings` and `labels`. `pushChanges` refuses to push when `prevTasks`/`prevRoutines` are unset (hydrate hasn't completed). Local state is not treated as authoritative until at least one successful round-trip with the server.

### Restore From Backup

`POST /api/data/restore` is the explicit replace-tasks-and-routines endpoint, used by the Settings → Import Data flow. Requires `confirm: "wipe-and-replace"` in the body. Replaces tasks and routines per-record (delete current rows, upsert from backup), and overwrites settings and labels blobs. Intentionally narrower than the legacy `clearAllData()`-based flow — does NOT touch OAuth tokens, push subscriptions, notification logs, weather cache, adviser chats, or VAPID keys, so a bad backup file can't take out integrations or subscriptions.

### Daily DB Snapshot

`scripts/backup-db.js` runs once on server boot and every 24h thereafter. Copies `$DB_PATH` to `${DB_PATH}.YYYY-MM-DD.bak`, prunes snapshots older than `BACKUP_RETENTION_DAYS` (default 7). Idempotent — re-running the same day is a no-op. Lives alongside the live DB in the same `/data` Docker volume.

### Recovery From notification_log

When the live `tasks` table is lost, `scripts/recover-from-notification-log.js` (read-only) queries `notification_log` (which survives `setAllData` because it's not in the bulk-PUT collection list) and emits each unique `(task_id, most_recent_title, channels, count, in_live_db)`. Up to 500 rows of history available, covering most active+done tasks that have triggered any notification.

There is intentionally **no** auto-seed-from-blob path. Earlier server versions had `seedFromJsonBlobs()` in `db.js` that re-populated empty `tasks`/`routines` tables from legacy `app_data.tasks` / `app_data.routines` JSON blobs at boot. The blob hadn't been written to since migrations 002 + 003 landed, but the read path was still active — meaning any future "tasks table emptied" event would silently re-hydrate from months-stale data instead of surfacing the failure. Removed 2026-05-08 along with migration 022 which drops the orphan rows from `app_data`.

## Storage

- **localStorage** (`boom_tasks_v1`, `boom_routines_v1`, `boom_settings_v1`, `boom_labels_v1`) — browser-side cache for fast initial render and offline fallback. The task copy is partial: open tasks plus 30 days of finished ones (`src/taskCache.js`)
- **SQLite** (`/data/boomerang.db`) — single table `app_data` with collection name (text) as primary key and JSON blob as value. **Source of truth.** Uses sql.js (SQLite compiled to WebAssembly, running in-process in Node.js).

### SQLite Schema

Tasks and routines have proper SQL tables with individual columns, indexes, and per-record CRUD. Settings and labels remain as JSON blobs in `app_data` (intentional — small, rarely updated).

```sql
-- Tasks table (migration 002 + subsequent ALTERs through 028)
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started',
  notes TEXT DEFAULT '',
  due_date TEXT, snoozed_until TEXT, snooze_count INTEGER DEFAULT 0,
  snooze_indefinite INTEGER DEFAULT 0,   -- migration 028 — "set aside" flag
  staleness_days INTEGER DEFAULT 2,
  last_touched TEXT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT,
  reframe_notes TEXT,
  notion_page_id TEXT, notion_url TEXT,
  trello_card_id TEXT, trello_card_url TEXT, trello_sync_enabled INTEGER,
  routine_id TEXT, high_priority INTEGER DEFAULT 0,
  size TEXT, energy TEXT, energy_level INTEGER,
  tags_json TEXT, attachments_json TEXT,
  checklist_json TEXT, checklists_json TEXT, comments_json TEXT,
  toast_messages_json TEXT,
  gcal_event_id TEXT, gcal_duration INTEGER,
  -- Project pinning, sessions, parent/child (migration 028):
  parent_id TEXT,                        -- self-FK; child task of a project
  pinned_to_today INTEGER DEFAULT 0,     -- project surfaces on main list when 1
  nag_allowed INTEGER DEFAULT 0,         -- notifications opt-in for any undated task (originally project-only, extended to ordinary tasks 2026-07-11)
  session_count INTEGER DEFAULT 0,
  last_session_at TEXT,
  session_log_json TEXT DEFAULT '[]',    -- [{timestamp, points}, ...]
  child_visibility TEXT DEFAULT 'backstage',  -- 'active' | 'backstage'
  blocked_by_json TEXT DEFAULT '[]',     -- migration 029 — dependency chains
  knowledge_page_ids_json TEXT DEFAULT '[]',  -- migration 030 — linked Notion knowledge items
  -- Crisis tag (migration 040):
  crisis_since TEXT,                     -- stamped in upsertTask when the crisis label lands; drives Emergency timing + "Still a crisis?"
  crisis_triage_done INTEGER DEFAULT 0,  -- AI triage checklist generated (reset when the tag is removed)
  -- Impact ranking (migration 041; routines gain a matching `impact` column):
  impact INTEGER,                        -- 1-3, NULL = not yet inferred (scores as 2)
  impact_inferred INTEGER DEFAULT 0,     -- same semantics as size_inferred
  -- Task model extensions (migration 046). State is DERIVED from status +
  -- these fields (server/taskModel.js) — deliberately no `state` column.
  intention_when TEXT,                   -- implementation intention "when" (free text)
  intention_where TEXT,                  -- implementation intention "where"
  first_step TEXT,                       -- shrink-it: smallest concrete first action (<=140)
  location_json TEXT,                    -- {lat, lng, radius_m, label, trigger} — geofence later
  committed_on TEXT,                     -- 'YYYY-MM-DD' pick-three day; NULL = not committed
  boomerang_count INTEGER DEFAULT 0,     -- came-back-around count (data, not a shame counter)
  last_boomeranged_at TEXT,
  released_at TEXT                       -- "let it go" stamp (outcome: released)
);

-- Knowledge base index (migration 030) — cached metadata for the
-- Notion-backed knowledge database. Full body lives in Notion only.
CREATE TABLE knowledge_index (
  notion_page_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT,                       -- Location | How-to | Decision | Person
  tags_json TEXT DEFAULT '[]',
  summary TEXT DEFAULT '',         -- ≤200 chars
  confidence TEXT,                 -- Certain | Fuzzy
  related_task_ids_json TEXT DEFAULT '[]',
  notion_url TEXT,
  last_edited_time TEXT,
  last_synced_at TEXT NOT NULL,
  archived INTEGER DEFAULT 0
);
-- Indexes on type, title

-- Indexes on status, due_date, energy, created_at, routine_id, completed_at,
-- parent_id (migration 028), pinned_to_today (migration 028)

-- Key-value store for settings, labels, version
CREATE TABLE app_data (
  collection TEXT PRIMARY KEY,
  data_json TEXT NOT NULL
);

-- Notes (migration 044) — free-floating notes, no task semantics. Own table
-- + dedicated endpoints, never part of the bulk /api/data blob. `pinned`
-- notes render as a sticky strip at the top of Today.
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  pinned INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

```sql
-- Lists + list items (migration 047) — a list mirrors a checklist on a Trello
-- card, bidirectionally. NOT tasks: no due date, energy, impact, size or
-- rollover, and deliberately outside the nightly rollover, the notification
-- pools, analytics and the /api/data wipe guard (same carve-out as notes).
CREATE TABLE lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'shopping',
  trello_card_id TEXT, trello_checklist_id TEXT,  -- unlinked = local-only, never syncs
  sync_enabled INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT, last_sync_error TEXT,      -- surfaced in the UI; an unattended
  sort_order INTEGER NOT NULL DEFAULT 0,          -- sync that fails silently is the
  -- Link scope (048). source_id = which list_sources row materialized this
  -- list; NULL means a human made it and expansion must leave it alone.
  -- COLUMN, never "list": Trello's "list" is the board column, this codebase's
  -- "list" is a checklist. shadow_name is the 3-way baseline for the list's
  -- OWN name (same role as the item shadows below). orphaned_at is a
  -- container tombstone — the checklist stopped appearing, which is
  -- indistinguishable from Trello not returning it, so the row is kept.
  source_id TEXT,
  trello_column_id TEXT, trello_column_name TEXT, trello_card_name TEXT,
  shadow_name TEXT, orphaned_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL   -- worst outcome here
);

-- Link sources (migration 048) — what was linked, as opposed to what it
-- expanded into. Linking a CARD yields one list per checklist on it; linking a
-- COLUMN yields one per checklist on every card in it, so a new store card is
-- discovered on its own. Expansion (which checklists exist) is deliberately
-- separate from merge (what the items say): server/listExpand.js is pure and
-- listMerge.js was not touched to add any of this.
CREATE TABLE list_sources (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,                            -- 'checklist' | 'card' | 'column'
  trello_id TEXT NOT NULL,
  name TEXT, trello_board_id TEXT,
  sync_enabled INTEGER NOT NULL DEFAULT 1,
  last_expanded_at TEXT, last_expand_error TEXT,  -- mirrors the list-level stamps
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE list_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  name TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  trello_check_item_id TEXT,
  -- 3-WAY MERGE BASELINE: what both sides last AGREED on. Comparing local and
  -- remote to this separately is what distinguishes "I changed it" from "she
  -- changed it"; a two-way diff cannot, and eats one edit per poll. NULL =
  -- never synced (a local add still to be pushed).
  shadow_name TEXT, shadow_checked INTEGER,
  -- Tombstone. A hard delete is indistinguishable from an item Trello has not
  -- sent yet, so the next poll would resurrect it.
  deleted_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- Indexes on list_id, trello_check_item_id, lists(trello_card_id),
-- lists(source_id), lists(trello_column_id), list_sources(trello_id)
```

```sql
-- Packages table (migration 009)
CREATE TABLE packages (
  id TEXT PRIMARY KEY,
  tracking_number TEXT NOT NULL,
  carrier TEXT, carrier_name TEXT DEFAULT '',
  label TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',  -- pending|in_transit|out_for_delivery|delivered|exception|expired
  status_detail TEXT DEFAULT '', eta TEXT, delivered_at TEXT,
  signature_required INTEGER DEFAULT 0, signature_task_id TEXT,
  last_location TEXT DEFAULT '',
  events_json TEXT DEFAULT '[]',
  last_polled TEXT, poll_interval_minutes INTEGER DEFAULT 120,
  auto_cleanup_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- Indexes on status, tracking_number, auto_cleanup_at
```

Migrations are in `migrations/NNN_*.sql` (currently through 048) and run automatically on startup, tracked in the `_migrations` table.

`getNextDueDate` (`src/store.js`) computes the next occurrence from a **fixed grid**, not the last completion — so completing a routine early or late never shifts the series (drift fix, 2026-05-30). `completed_history` only marks which grid slot has been satisfied. Daily is special-cased; day-scale cadences (weekly, custom-days) walk a day grid from the creation anchor (weekly folds `schedule_day_of_week` into the origin). **Month-scale cadences (monthly/quarterly/annually/custom-months) walk a month grid and resolve each slot's day via `resolveMonthDay()`:** `schedule_day_of_month` (fixed day, "the 18th"), or `schedule_week_of_month` + `schedule_day_of_week` (ordinal weekday via `nthWeekdayOfMonth()`, "1st Monday"/"last Friday"), else the creation day-of-month. `formatScheduleAnchor()` renders the short card label.

The `routines` table carries scheduling columns including `cadence`, `custom_days` / `custom_unit` (migration 031), `schedule_day_of_week` (017), `schedule_day_of_month` + `schedule_week_of_month` (034), `spawn_mode` + habit fields (026), `auto_roll` (025), `follow_ups_json` (023), and `trigger_time` (033). `trigger_time` ('HH:MM' 24h, nullable) is the surface-at clock time: on spawn (`useRoutines.js`) the new task's `snoozed_until` is set to that time on its due day so it stays hidden and silent until then. Per-follow-up-step clock times (`at_time` / `at_next_day`) live inside `follow_ups_json` (no schema change) and are applied in `db.js` `spawnNextChainStep`. **Loop reconcile** (migration 037) adds `skipped_days_json` to `routines` — a JSON array of 'YYYY-MM-DD' days the user acknowledged as "didn't do it, move on" from the LoopDetail "Needs attention" surface. `loopGaps()` (`src/kept/cycles.js`) derives the actionable days (unrecorded completions + missed cycles) from the cadence windows; "Mark done" stamps `completed_history`, "Skip" appends to `skipped_days` (excluded from both `loopGaps` and the server `reconcileRoutineHistory`). **Stacks** (migration 035) add `members_json` to `routines` (JSON array of independent member templates) and `stack_bonus` to `tasks`. A routine with non-empty `members` fans out into one independent task per member each cycle (`spawnStackMembers` in `useRoutines.js`); the cycle key is `(routine_id, due_date)`. Clearing the last member of a cycle (detected in `src/AppV2.jsx` `handleComplete` via siblings sharing `(routine_id, due_date)`) stamps `stack_bonus` = 20% of the cycle's combined member points on the closing task — summed into the day's total by `computeDailyStats`/`computeRecords` (`src/scoring.js`) — and advances `completed_history` once. Both new columns flow through `db.js` row mappers + the full task/routine UPSERTs (the partial-update path merges then upserts, so a column must be in the UPSERT to persist).

**Completion stamping — one `completed_history` writer per path (2026-06-08).** Kept's trail/streak visuals (`src/kept/FlightTrail.jsx`, `MonthDots.jsx`) read `routine.completed_history`; the habit meter + analytics read done tasks. To avoid double-counting, `completed_history` is stamped exactly once per completion: `completeRoutine` (auto routines, on task completion), `logHabit` (habit-mode born-done tasks stamp inline — previously didn't, leaving habit grids empty), `skipCycle`, and the "Last done" editor. `uncompleteRoutine(id, ymd)` (`useRoutines.js`) is the reopen counterpart — removes one same-day entry — called from `src/AppV2.jsx` `handleUncomplete` (and the Kept `onCompleteTask` reopen branch, shared by `TodayView`/`KeptShell`/`KeptDesktop`); ordinary routines always, stacks only when un-clearing a fully-cleared cycle. `toggleHabitDay` in `AppV2.jsx` (passed down as `onToggleHabit`) is a shortcut into these paths (completes/reopens the real task) for habit-mode routine cards on Today — it raw-writes `completed_history` only for **past days** (backfill).

### Private notes

Tables `private_meta`, `private_notes` and `private_cards` (migration 065) sit outside `app_data` and outside every sync path. Only `server/privateStore.js` reads them, through the narrow `privateSqlHandle()` that `db.js` exports. The whole-database backup above does include them; nothing else does. See [Private Notes](Private-Notes.md).

### Task Data Model — Attachments

Each task object may include an `attachments` array. Each attachment entry contains a file name, MIME type, and base64-encoded file data. Attachments are stored inline in the task JSON. The maximum file size per attachment is 5 MB. Attachments are included as content blocks in Research API calls and uploaded to Trello/Notion when syncing.

### Toast Message Prefetch

Pre-generated AI toast messages are stored on each task as `toast_messages`:
```json
{
  "complete_quick":  { "message": "...", "subtitle": "..." },
  "complete_normal": { "message": "...", "subtitle": "..." },
  "complete_long":   { "message": "...", "subtitle": "..." },
  "reopen":          { "message": "...", "subtitle": "..." }
}
```
Generated on task create/update (title or energy change), backfilled on load for existing tasks. Toast component reads synchronously — no async, no swaps.

### External Sync Architecture

`useExternalSync` hook watches all tasks for changes to user-facing fields (title, notes, due_date, checklists). When a change is detected on a Trello- or Notion-linked task:
1. 5-second per-task debounce prevents rapid-fire API calls
2. Diff-based sync: only changed fields are sent
3. Trello: field updates, checklist create/update/delete, ID hydration for pre-existing tasks
4. Notion: title via properties API, content via block replacement (delete old, append new)
5. GCal: creates/updates events with AI-inferred timing. Routine-spawned tasks create recurring events with RRULE based on routine cadence (`cadenceToRRule()`). Recurring event ID stored on routine (`gcal_recurring_event_id`) — subsequent spawns link to it.
6. Failed syncs queued in `boom_external_sync_queue` (200 cap), replayed on `online` event

**Two different Trello syncs — don't confuse them.** The above is *client-side
and push-only* (task → card): it runs in the browser/app, so it sees nothing
that happens while the app is closed, and it never pulls. **Lists**
(migration 047) are a separate, *server-side and bidirectional* system:
`server/trelloListSync.js` polls every 60s (webhooks are impossible — the
server is tailnet-private, same constraint as Shippo) and merges through the
pure 3-way merge in `server/listMerge.js`. They share only the Trello REST
proxy. Detail in `wiki/Claude-Notes-Integrations.md` → Trello List Sync.

### Smart Recurrence Flow

When a routine spawns a new task instance, the app can invoke the AI (via `/api/messages`) to suggest an appropriate due date. The AI considers:
- The routine's notes and title
- The configured cadence (daily, weekly, monthly, etc.)
- Recent completion history for prior instances

If the AI returns a suggested date, it is applied to the newly spawned task. This runs only when an Anthropic API key is configured; otherwise the default due date setting is used.

## API Key Resolution

```
Request arrives at /api/messages or /api/notion/*
  → Check x-anthropic-key / x-notion-token / x-trello-key+x-trello-token header (user-provided via UI)
  → Fall back to ANTHROPIC_API_KEY / NOTION_INTEGRATION_TOKEN / TRELLO_API_KEY+TRELLO_SECRET env var
  → Also checks .env file for the same keys
  → If neither: return 400 with helpful error message
```

Keys set in the UI are stored in localStorage settings and sent as custom request headers (`x-anthropic-key`, `x-notion-token`, `x-trello-key`, `x-trello-token`). They never touch the server's filesystem or database — the server only forwards them to the external API in the appropriate format (Anthropic uses `x-api-key` header, Notion uses `Authorization: Bearer` header).

### Notion Auth (MCP + legacy fallbacks)

Primary path is **Notion MCP** — the hosted MCP server at `https://mcp.notion.com/mcp` supports OAuth 2.0 + PKCE + Dynamic Client Registration, so there's no Notion integration app to register. Implementation in `notionMCP.js` uses `@modelcontextprotocol/sdk`'s `Client` + `StreamableHTTPClientTransport` with a custom `OAuthClientProvider` that persists state in `app_data` (`notion_mcp_client`, `notion_mcp_tokens`, `notion_mcp_pkce`).

Connection flow: `POST /api/notion/mcp/connect` kicks off a fresh auth attempt. The provider's `redirectToAuthorization(url)` hook captures the URL during the aborted `client.connect()` and the endpoint returns it for the browser popup. `GET /api/notion/mcp/callback` receives `code`, calls `transport.finishAuth(code)`, reconnects the client, and enumerates tools. Connected clients get every read-only MCP tool registered into Quokka's registry dynamically, prefixed `notion_mcp_`, results normalized (text JSON → parsed, multi-text → joined, errors thrown).

Stage-1 and legacy auth paths remain for REST sync:

`getNotionAccessToken(req)` is the async resolver used by all 13 legacy `/api/notion/*` endpoints. Precedence:
1. OAuth access token from `app_data.notion_oauth_tokens` (Stage 1's public-integration OAuth — requires `NOTION_OAUTH_CLIENT_ID` + `NOTION_OAUTH_CLIENT_SECRET`, user registers a Notion Public integration). Refreshed with 5-min buffer via HTTP Basic auth against `https://api.notion.com/v1/oauth/token`.
2. Legacy integration token — `x-notion-token` header or `NOTION_INTEGRATION_TOKEN` env. Limited to pages shared with the integration via Connections.

Stage 3 will migrate `useNotionSync` + `useExternalSync` + the REST proxy to MCP and remove both fallback paths.

### Key Status Endpoint

`GET /api/keys/status` returns `{ anthropic, notion, notion_oauth, trello, gcal, tracking, usps, smtp }` booleans indicating whether each credential is configured via environment variable. The frontend uses this to decide whether to show the API key input fields, the OAuth Connect button (when `notion_oauth` is true), or a "set by environment variable" notice in Settings.

## Health Endpoint

`GET /api/health` returns `{ status: "ok" }`. Used by the Docker healthcheck (wget-based, every 30 seconds) to monitor container health.

## Authentication (opt-in)

`auth.js` adds an `authGate` middleware over every `/api` route. It is **inert
unless `AUTH_PASSWORD` or `AUTH_PASSWORD_HASH` is set** in env, preserving the
default no-auth single-user deployment. When enabled, a request passes if it
carries a valid `boom_session` cookie (human login) OR a valid `API_TOKEN` in
`Authorization: Bearer …` / `x-api-token` (machine access). Sessions persist in
`app_data.auth_sessions`. Open-without-auth: `/api/health`, `/api/auth/status`,
`/api/auth/login`, `/api/auth/logout`. Client gate: `src/App.jsx` probes
`/api/auth/status` on boot and renders `LoginScreen` when required. Setup helper:
`scripts/auth-setup.js`. Full writeup: `wiki/Security-Notes.md` → Authentication.

## Server Routes

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/auth/status` | `{ authEnabled, authenticated }` — drives the client login gate |
| `POST` | `/api/auth/login` | `{ password }` → sets `boom_session` httpOnly cookie (401 on bad password) |
| `POST` | `/api/auth/logout` | Destroys the session + clears the cookie |
| `POST` | `/api/intake` | Quick task create for the iOS Shortcut: `{ title\|text, notes?, due_date?, high_priority?, tags? }` (authed by gate) |
| `POST` | `/api/capture` | Voice capture (Siri dictation): `{ text, source? }` → 201 with the inbox task; stamps `capture_source` (migration 046), 2000-char cap with overflow kept in notes, rate-limited 30/min (authed by gate; helpers in `server/capture.js`) |
| `GET` | `/api/keys/status` | Reports env var key availability |
| `GET` | `/api/events` | SSE endpoint for real-time cross-client sync |
| `GET` | `/api/data` | Get all data from SQLite (includes `_version`) |
| `PUT` | `/api/data` | Write app_data blobs (settings, labels). Rejects `tasks`/`routines`/`packages` keys with HTTP 400. Requires `_clientId`. |
| `POST` | `/api/data` | Same as PUT — for `navigator.sendBeacon` (requires `_clientId`) |
| `POST` | `/api/data/restore` | Restore tasks + routines + settings + labels from a backup file. Requires `{"confirm": "wipe-and-replace"}` in body. |
| `POST` | `/api/log` | Client log relay (diagnostics to server terminal) |
| `POST` | `/api/messages` | Proxy to Anthropic Claude API |
| `POST` | `/api/adviser/chat` | SSE stream — runs the Claude tool-use loop for the AI Adviser |
| `POST` | `/api/adviser/commit` | Execute the staged plan atomically with LIFO rollback on failure |
| `POST` | `/api/adviser/abort` | Abort in-flight adviser stream + clear session |
| `GET` | `/api/adviser/tools` | Diagnostic — lists all 50 registered adviser tool names |
| `GET` | `/api/adviser/chats` | List all chat summaries + activeId. Runs expiry sweep. |
| `GET` | `/api/adviser/chats/active` | Full content of the active chat |
| `GET` | `/api/adviser/chats/:id` | Full chat by id |
| `POST` | `/api/adviser/chats` | Create new empty chat, auto-activate |
| `PATCH` | `/api/adviser/chats/:id` | Update messages/title/sessionId; rolls 30d TTL |
| `DELETE` | `/api/adviser/chats/:id` | Delete chat; clears active if removed |
| `POST` | `/api/adviser/chats/:id/activate` | Switch which chat is active |
| `POST` | `/api/adviser/chats/:id/star` | Star (permanent — expiresAt nulled) |
| `POST` | `/api/adviser/chats/:id/unstar` | Unstar (expiresAt = now + 7 days) |
| `POST` | `/api/notion/search` | Search Notion pages |
| `GET` | `/api/notion/pages/:id` | Get a Notion page |
| `POST` | `/api/notion/pages` | Create a Notion page |
| `PATCH` | `/api/notion/pages/:id` | Update page title and/or replace content blocks |
| `GET` | `/api/notion/status` | Check Notion connection status (reports `{connected, auth: 'oauth'\|'legacy', workspace_name}`) |
| `GET` | `/api/notion/blocks/:id` | Read page content (paginated), returns blocks + plainText |
| `GET` | `/api/notion/children/:id` | List child pages of a parent |
| `POST` | `/api/notion/blocks/:id/children` | Append blocks to a page |
| `POST` | `/api/notion/file-uploads` | Create a Notion file upload |
| `POST` | `/api/notion/file-uploads/:id/send` | Send file data to Notion |
| `POST` | `/api/notion/databases/:id/query` | Query a Notion database (returns flattened `properties` map on each row) |
| `GET` | `/api/notion/oauth/auth-url` | Stage 1 OAuth — generate consent URL (deprecated in favor of MCP) |
| `GET` | `/api/notion/oauth/callback` | Stage 1 OAuth callback |
| `GET` | `/api/notion/oauth/status` | Stage 1 OAuth status |
| `POST` | `/api/notion/oauth/disconnect` | Clear Stage 1 OAuth tokens |
| `POST` | `/api/notion/mcp/connect` | Start MCP OAuth + DCR flow; returns auth URL or `alreadyAuthorized` |
| `GET` | `/api/notion/mcp/callback` | MCP callback — finishes DCR/OAuth handshake |
| `GET` | `/api/notion/mcp/status` | `{connected, hasTokens, toolCount}` |
| `GET` | `/api/notion/mcp/tools` | Enumerate tools the MCP server exposes |
| `POST` | `/api/notion/mcp/disconnect` | Clear MCP tokens + DCR client info |
| `GET` | `/api/integrations/health` | Live one-pass health check across all 12 integrations — `{ generated_at, summary, integrations[] }`, each `{id,name,category,path,configured,status,detail}` (`status ∈ connected\|degraded\|error\|not_configured`). Probes are free + non-destructive (lists models, SMTP `verify()`, Pushover `validate`); Notion is split into MCP + REST-token rows. Backed by `probeIntegrations()`; also exposed to Quokka as the `check_integrations` tool. |
| `GET` | `/api/trello/status` | Check Trello connection status |
| `GET` | `/api/trello/boards` | List user's Trello boards |
| `GET` | `/api/trello/boards/:id/lists` | Get lists in a Trello board |
| `POST` | `/api/trello/cards` | Create a Trello card |
| `PATCH` | `/api/trello/cards/:id` | Update a Trello card |
| `DELETE` | `/api/trello/cards/:id` | Archive a Trello card |
| `GET` | `/api/trello/cards/:id` | Get a single Trello card |
| `POST` | `/api/trello/cards/:id/checklists` | Create a checklist on a card |
| `GET` | `/api/trello/cards/:id/checklists` | Fetch checklists for a card |
| `POST` | `/api/trello/checklists/:id/checkItems` | Add item to a checklist |
| `PUT` | `/api/trello/cards/:cardId/checkItem/:itemId` | Update a check item |
| `DELETE` | `/api/trello/checklists/:id` | Delete a checklist |
| `POST` | `/api/trello/cards/:id/attachments` | Upload attachment to card |
| `POST` | `/api/trello/sync-all-lists` | Pull cards from multiple Trello lists at once |
| `GET` | `/api/gcal/auth-url` | Generate Google OAuth authorization URL |
| `GET` | `/api/gcal/callback` | OAuth callback — exchanges code for tokens |
| `GET` | `/api/gcal/status` | Check Google Calendar connection status |
| `POST` | `/api/gcal/disconnect` | Clear stored OAuth tokens |
| `GET` | `/api/gcal/calendars` | List user's Google Calendars |
| `POST` | `/api/gcal/events` | Create a Google Calendar event |
| `PATCH` | `/api/gcal/events/:eventId` | Update a Google Calendar event |
| `DELETE` | `/api/gcal/events/:eventId` | Delete a Google Calendar event |
| `POST` | `/api/gcal/events/bulk-delete` | Delete all Boomerang-managed events from calendar |
| `GET` | `/api/gcal/events` | List events in a time range (for pull sync) |
| `GET` | `/api/gcal/rules` | List calendar event rules |
| `POST` | `/api/gcal/rules` | Create or update a rule (baselines matching events, never backfills) |
| `DELETE` | `/api/gcal/rules/:id` | Delete a rule and its fire ledger |
| `POST` | `/api/gcal/rules/preview` | Test a rule — what it would create, marking nothing |
| `POST` | `/api/gcal/rules/:id/apply` | Create tasks for the events the baseline is holding |
| `POST` | `/api/gcal/rules/run` | Run the rule poll now |
| `POST` | `/api/gcal/rules/suppressed` | Which of these events a suppressing rule claims |
| `GET` | `/api/tasks` | Get tasks (with optional filters) |
| `POST` | `/api/tasks` | Create a task |
| `PATCH` | `/api/tasks/:id` | Update a task |
| `DELETE` | `/api/tasks/:id` | Delete a task |
| `GET` | `/api/projects/:id/children` | Project + child tasks + budget + session points + cap |
| `POST` | `/api/projects/:id/log-session` | Log a project session (409 if cap reached) |
| `GET` | `/api/analytics` | Get today's stats, streaks, all-time records |
| `GET` | `/api/analytics/history` | Aggregated completion history (daily, by-tag, by-energy, by-size, by-DOW). Accepts `?days=N` param. |
| `POST` | `/api/dev/seed` | Wipe DB and reload seed data on demand |
| `GET` | `/api/weather` | Get cached forecast + status |
| `POST` | `/api/weather/refresh` | Force-refresh forecast (respects 30-min freshness unless `{ force: true }`) |
| `POST` | `/api/weather/geocode` | Geocode a location query via Open-Meteo |
| `GET` | `/api/knowledge/status` | Knowledge base configuration status |
| `POST` | `/api/knowledge/setup` | Auto-create the Notion knowledge database |
| `GET` | `/api/knowledge` | Search/filter/list cached knowledge items (`?q=&type=&limit=`) |
| `GET` | `/api/knowledge/:id` | Cached metadata + on-demand body fetch |
| `POST` | `/api/knowledge/refresh` | Force-refresh from Notion |
| `POST` | `/api/tasks/:id/commit` | open → committed (pick-three; 409 + current three at the ceiling, `?force=true` logged) |
| `POST` | `/api/tasks/:id/uncommit` | committed → open (no boomerang increment) |
| `POST` | `/api/tasks/:id/complete` | → done from any non-terminal state |
| `POST` | `/api/tasks/:id/shrink` | Set `first_step` (422 past 140 chars) |
| `POST` | `/api/tasks/:id/shelve` | → shelved; optional `{snooze_until}` auto-returns |
| `POST` | `/api/tasks/:id/unshelve` | shelved → open |
| `POST` | `/api/tasks/:id/let-go` | → archived, `outcome: "released"` |
| `GET` | `/api/today` | Pick-three payload for the watch: committed + intentions + first steps, gentle-return count |
| `GET` | `/api/intents/tasks` | Siri/App-Intents entity lookup: `?q=` title search, `?ids=` resolution, neither → ranked suggestions (actionable states only, committed-first, cap 12) |
| `POST` | `/api/auth/device/enroll` | Mint a per-device token pair (gated; bootstrap with the legacy API token) |
| `POST` | `/api/auth/device/refresh` | Rotate the pair (open, self-authenticating, rate-limited; reuse → revoke + alert) |
| `GET` | `/api/auth/devices` | Device registry for Settings (no secret material) |
| `POST` | `/api/auth/device/revoke` | Revoke a device immediately |
| `POST` | `/api/auth/device/delete` | Remove a revoked device row |
| `POST` | `/api/auth/device/challenge` | App Attest challenge (Phase B scaffolding) |
| `POST` | `/api/auth/device/attest` | 501 — Phase B verification lands with the native Swift step |
| `GET` | `/api/digest/today` | The assembled morning-digest payload (cached per day + data-version) |
| `POST` | `/api/digest/test` | Re-run the full digest pipeline now (rollover → assemble → send; replaces, never stacks) |
| `GET` | `/api/notes` | List notes (pinned first, then most recently touched) |
| `POST` | `/api/notes` | Create a note (`{ body, pinned? }`) |
| `PATCH` | `/api/notes/:id` | Update a note's body and/or pin state |
| `DELETE` | `/api/notes/:id` | Delete a note |
| `*` | `/api/private/*` | Private notes: setup, unlock, lock, and the grid and card routes that need the pass in `x-private-pass`. Table of routes in [Private Notes](Private-Notes.md) |

## AI Adviser

`adviserTools.js` is the engine. `adviserToolsTasks.js`, `adviserToolsIntegrations.js`, `adviserToolsMisc.js`, and `adviserToolsKnowledge.js` register 60+ tools via `registerTool({ name, description, schema, readOnly, preview, execute })`. Includes 5 project tools added 2026-05-17 (`pin_project_to_today`, `log_project_session`, `project_set_nag_policy`, `link_task_to_project`, `list_project_children`) and 9 knowledge-base tools added 2026-05-21 (`search_knowledge`, `get_knowledge`, `refresh_knowledge_index`, `list_knowledge`, `create_knowledge`, `update_knowledge`, `delete_knowledge`, `link_knowledge_to_task`, `unlink_knowledge_from_task`), and 4 notes tools added 2026-07-18 (`list_notes`, `create_note`, `update_note`, `delete_note`).

**Staged execution.** During `/api/adviser/chat`, read-only tools run immediately and return data; mutation tools do nothing except return a `preview` string and push a staged step into the session's plan. When the user confirms, `/api/adviser/commit` runs every staged step in order via `commitPlan()`.

**Rollback compensation.** Each `execute()` returns `{ result, compensation }`. Compensations are collected LIFO during the commit. If step N fails, compensations 1..N-1 are invoked in reverse. Local DB mutations capture the pre-state (full record) so the compensation can upsert it back verbatim. External API mutations (GCal, Notion, Trello) capture the pre-state via GET, then call the inverse operation (delete created resources, PATCH back updated ones). External deletes cannot be rolled back and the compensation just logs a warning.

**Coalesced SSE broadcast.** Individual mutation handlers normally call `bumpVersion() + broadcast(version, clientId)` on every write. During `commitPlan()`, `deps.suppressBroadcast = true` is passed through to the handlers (which currently operate through the db layer directly, sidestepping the per-route broadcast). A single `bumpVersion() + broadcast(newVersion, 'adviser')` fires at the end of a successful commit.

**Session lifecycle.** Sessions are in-memory only (`sessions` Map in `adviserTools.js`). Keyed by `crypto.randomUUID()`, 10-minute TTL, 1-minute sweep. Abort via `POST /api/adviser/abort` with sessionId — the `AbortController` for the in-flight Claude stream is aborted, the `aborted` flag is set, and the session is cleared. Successful commit also clears the session.

**Max-turn guard.** The tool-use loop inside `/api/adviser/chat` caps at 15 iterations. Each iteration is one round-trip to Claude (with all 49 tool schemas in the request). If the model hits the cap without `stop_reason === 'end_turn'`, whatever plan is staged so far is returned to the client.

**Security.** Secret keys (`anthropic_api_key`, `notion_token`, `trello_api_key`, `trello_secret`, `gcal_client_secret`, `tracking_api_key`) are redacted in `get_settings` output and blocked from `update_settings` writes. Auth tokens flow through a per-request `deps` object constructed by `adviserDeps(req)` — Claude never sees them; tool handlers receive them as closure values.

**SSE resilience.** `/api/adviser/chat` primes the stream with a `: connected\n\n` comment + explicit `res.flush()` so iOS Safari / CDN proxies commit the chunked response immediately instead of buffering the first KB. A 15-second heartbeat comment keeps long-lived connections alive through idle-connection killers. Each Claude API call inside the tool-use loop is wrapped in a nested `AbortController` with a 90-second timeout — if the upstream hangs, the loop surfaces a clean `error` event rather than leaving the client on an infinite spinner. Verbose per-turn logging (`[Adviser <8char>] turn N/15 — calling model…`, tool calls + timing, `chat done — staged N step(s)`) is written to the container log for post-hoc diagnosis.

**Multi-chat storage.** Chats live as an array in `app_data.adviser_chats`; the currently-focused one is named by `app_data.adviser_active_chat_id`. Each chat: `{id, title, messages, sessionId, starred, createdAt, updatedAt, expiresAt}`. Client hydrates on mount by fetching the list and the active chat's body. Non-starred chats roll a 30-day TTL on every activity; star clears it; unstar sets a 7-day grace. A sweep runs on every `GET /api/adviser/chats` — deletes anything past `expiresAt` and clears the active pointer if it got swept. Legacy `adviser_thread`/`adviser_archive` data is migrated to the new model on first access (thread becomes active + starred, archive entries become peer chats with fresh 30d clocks). Titles auto-generated from the first user message, 60-char truncation.

## Weather Sync

`weatherSync.js` runs a 30-minute `setInterval` that fetches a 7-day forecast from Open-Meteo (no API key) and caches it in `app_data.weather_cache`. After every successful fetch it evaluates three notification events — `nice_day`, `bad_weekend`, `nice_window` — and sends push/email alerts for any that aren't already throttled. Each event carries a stable id (e.g. `weather:bad_weekend:2026-04-19:rain`) with an 18-hour dedup TTL via the `notification_throttle` table, so the same weekend-rain warning never repeats. There is no daily cap — multiple distinct weather events in a day can all fire. Changing the configured location in Settings invalidates the cache and triggers an immediate refresh on the next PUT `/api/data`.

The `getWhatNow()` prompt is enriched with a weather summary string when available, and the morning digest (push + email) appends the same summary. Task cards render a small forecast badge for tasks whose `due_date` falls inside the 7-day forecast window; the badge is driven by the `useWeather` hook which polls `GET /api/weather` every 30 min (plus on tab visibility change).

## Dev Seed System

The `SEED_DB=1` environment variable triggers database seeding on server startup (after `initDb()`). This is intended for development only.

**Flow:**
1. `server.js` detects `SEED_DB=1` after DB initialization
2. `seed.js` is called with the Anthropic API key (if available)
3. If API key exists: calls Claude API to generate fresh, randomized test data
4. If no API key: loads static fallback from `scripts/seed-data.json`
5. Calls `clearAllData()` + `setAllData()` + `flushNow()` to wipe and reload

**Files:**
- `seed.js` — startup seeder (imported by server.js)
- `scripts/seed-data.json` — static fallback with 53 tasks, 7 routines, 12 labels
- `scripts/generate-seed-data.js` — standalone script to regenerate the static JSON via API

**Usage:** `SEED_DB=1 docker compose -f docker-compose.dev.yml up`

The production `docker-compose.yml` does not expose `SEED_DB`, making accidental seeding impossible.

## PWA

The app is a Progressive Web App:
- Service worker (generated by vite-plugin-pwa) precaches all static assets
- `skipWaiting` and `clientsClaim` ensure new versions activate immediately
- `navigateFallbackDenylist: [/^\/api/]` prevents the service worker from intercepting API routes (including SSE)
- Installable to mobile home screen
- Works offline for viewing/editing tasks (API features require connectivity)
- Auto-updates when new versions are deployed (`registerType: 'autoUpdate'`)

## Version Injection

The app version is determined at build time:
1. `git describe --tags --always` (preferred, from vite.config.js)
2. `APP_VERSION` environment variable (fallback, used in Docker builds)
3. `"dev"` (final fallback)

The version is injected as `__APP_VERSION__` via Vite's `define` config and displayed in the Settings header.

## Notification Transports

Three independent notification transports run alongside each other in `server.js`:

- **Email** (`emailNotifications.js`) — SMTP-based, configured via env vars (`SMTP_HOST`, `SMTP_USER`, etc.)
- **Web Push** (`pushNotifications.js`) — VAPID keys auto-generated, browser push subscriptions in `push_subscriptions` table
- **Pushover** (`pushoverNotifications.js`) — HTTP API at `api.pushover.net`, native iOS/Android app delivery, supports priority-2 (Emergency) for bypass-DND alarms

Each transport is its own module with its own 60-second `setInterval` loop. They share helpers (frequency math, quiet hours check, avoidance boost, throttling via the `notification_throttle` table) by duplication — one copy per module — for simplicity. A 4th transport landing later (Twilio, ntfy, etc.) is the right time to refactor these into a shared dispatcher; today's three-copy structure is intentional tech debt.

**Critical loop (2026-07-14; user-facing term "Critical", internal identifiers keep `crisis_*` names).** All three loops open with a per-task critical block (tasks carrying the `settings.crisis_label` tag, default `critical`, matched by the shared `isCrisisTask()` export from `db.js`): fires before the high-priority loop, exempt from its 3-per-tick cap, at `notif_freq_crisis` (default 2h) with avoidance boost, deliberately NOT wrapped in `adaptiveFreq()` (ignoring a crisis must never teach the app to back off). Crisis tasks are excluded from the high-pri/escalation per-task loops and the stale/nudge/pile-up aggregate pools. Pushover escalates crisis sends from priority 1 to priority 2 Emergency when the task is overdue or `crisis_since` is >24h old (receipt → `tasks.pushover_receipt`, standard act-to-cancel path; removing the crisis tag also counts as a resolution). The web-push loop additionally owns the once-per-window "Still a crisis?" check-in (`crisis_stale_days`). `isNotifiable()` treats the crisis tag as an explicit opt-in so undated crises still notify.

**Failure isolation.** A failure in any one transport (network timeout, API outage) is caught and logged at the transport boundary; the other two continue working for the same notification event. Test endpoints exist for all three: `/api/email/test`, `/api/push/test`, `/api/pushover/test` (plus `/api/pushover/test-emergency` for the priority-2 alarm).

**Pushover-specific:**
- Credentials stored as JSON-blob settings keys (`pushover_user_key`, `pushover_app_token`) in `app_data` like all other settings — not in dedicated columns
- Optional `PUSHOVER_DEFAULT_APP_TOKEN` env var provides an app-token fallback (user key is always per-user)
- Priority-2 (Emergency) sends store the receipt id in `tasks.pushover_receipt`. When `db.js` `updateTaskPartial` or `deleteTask` detects a user-driven resolution event, it cancels the receipt via Pushover's `/receipts/{id}/cancel.json` endpoint. Single insertion in those two helpers catches both HTTP routes and Quokka adviser tools.
- Quiet hours behavior differs from email/push: priority-0 honors quiet hours, priority 1+2 bypass them. The bypass is per-priority within the dispatcher loop rather than a global early-exit.

**Read state vs. engagement (migration 036).** `notification_log` carries TWO independent timestamps. `tapped_at` (migration 020) is engagement analytics — stamped only when a user taps a notification deep-link, keyed by `(task_id, channel)`, and feeds tap/completion-rate metrics. `read_at` (migration 036) is the Notifications-center UI read flag — what "unread" keys off of. They were once conflated, which broke read state three ways: `markAllRead` only mutated client state (never persisted), task-less rows (weather/pile-up/generic) had no `task_id` so could never be marked read, and passive "glance" reads polluted engagement metrics. `db.js` exposes `markNotifEntriesRead(ids)` + `markAllNotifsRead()`; `listNotifLog` returns `read_at`; `POST /api/notifications/log/read` (`{ ids }` or `{ all: true }`) persists it. Because `read_at` rides `notification_log` (which survives bulk wipes — not in the bulk-PUT collection list), read state syncs across devices. The separate `POST /api/notifications/tap` continues to stamp `tapped_at` for real task taps only.

**Considered but not yet built:** centralized dispatcher refactor (pay down when 4th transport lands), tag-based per-task quiet-hours bypass, curated daily digest with positive reinforcement, deep-link landing pad for tap-tracking, engagement analytics, adaptive throttling, inline web-push actions.

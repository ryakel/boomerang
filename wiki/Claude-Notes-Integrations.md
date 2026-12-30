# Claude Dev Notes — Integrations

> Moved out of `CLAUDE.md` (2026-07-25) in the context-engineering restructure: `CLAUDE.md` now holds only invariants and gotchas, and deep implementation notes live here, loaded on demand. Content below is preserved from the former CLAUDE.md "Development Notes" and stays maintained — update it the same way CLAUDE.md used to be updated.

### Cross-client import duplication (2026-08-31) — read this before touching ANY pull

Every inbound pull below shares one architecture and therefore one failure mode. `useGCalSync`, `useNotionSync` (both the database-row pull and the page-proposal pull) and `useTrelloSync` all run **client-side**, on mount and on every `visibilitychange`; each mints a fresh uuid per item it decides is new; and each decides that against **its own hydrated task list** alone. Two clients awake — the reported shape was "app open on a desktop, checking in on my phone" — pull the same remote item inside the same window, neither has pushed yet, both conclude it's new, and `POST /api/tasks` inserted both. Routine spawns had had a server-side twin guard since 2026-07; nothing else did.

**`findImportTwin(task)` in `server/db.js`**, checked on `POST /api/tasks` for genuine CREATEs only, alongside `findActiveSpawnTwin`. Same contract: no insert, no version bump, no broadcast, and `{ task: <twin>, version, deduped: true }` — a response `pushChanges` in `useServerSync.js` already answers with a rehydrate, so the losing client's phantom copy is replaced by server truth. On the route rather than inside `upsertTask`, for the same reason as the spawn guard: Quokka's LIFO compensation restores captured pre-state through `upsertTask`.

Differences from the spawn guard, both deliberate:

- **A terminal twin BLOCKS.** The pulls' own rule is "block reimport for an item linked to ANY task, including done" (`useGCalSync`), and re-creating a task for an event you already finished is the "why do these keep coming back" bug — not a legitimate second task, the way a manual "Spawn now" after today's completion is.
- **`notion_page_id` is not an identity on its own.** A routine stamps its `notion_page_id` onto *every task it spawns*, and one hand-written page legitimately proposes several tasks in a single pull. Keying on the page id alone would let a loop spawn once and never again. Its key is **(page id + title)**, and it applies only to tasks carrying no `routine_id` — on both sides of the comparison. `gcal_event_id` and `trello_card_id` are genuinely 1:1 (`gcal_event_id` literally means "this task OWNS that event").

**`dedupeImportedTasks({dryRun})`** clears copies that predate the guard — every server boot, and `POST /api/tasks/dedupe-imports` (`?dryRun=1` previews). Survivor rules match the spawn sweep: user-touched status over `not_started`, then oldest `created_at`. It groups **only active tasks** — a live copy next to a done one is not a duplicate to sweep, because deleting the done copy destroys the completion and deleting the live one drops work. It deletes through `deleteTask` (completion-day provenance stamped, Pushover receipts cancelled) and does **not** tombstone the remote id, so a legitimate future import of the same item still works.

Two related defects fixed in the same pass:

- **Duplicate calendar events.** `syncTaskToGCal`'s create branch is reached from a 5s debounce or the initial-push stagger, holding a snapshot that old — long enough for the other client to have created the event and pushed the link back. This client's stale copy still read `gcal_event_id: null`, so it created a second event and overwrote the link, orphaning the first on the calendar with nothing pointing at it. The branch now re-reads the live row (`tasksRef`) and bails if the task is gone, already linked, or no longer eligible. **Any remote side-effect scheduled behind a debounce or stagger needs the same re-read.**
- **A recurring GCal series never looked linked.** The imported task is stamped with the SERIES id (`recurringEventId`), but Google hands the pull one row per INSTANCE and the "already linked" filter tested only `e.id`. Every pull re-considered the whole series, with just the fuzzy title match preventing a second copy — and that misses the moment the task is renamed or completed. Both ids are tested now.

Pinned by `scripts/importDedupe.test.mjs` (13 tests, real db). **Any new inbound path that turns a remote item into a task needs its own twin check here** — the client-side "is it already here?" test is structurally incapable of seeing another client's un-pushed work.

### Notion Sync (Pull + Ongoing)
Pulls actionable tasks from Notion pages into Boomerang, and keeps linked tasks in sync.

**Auth model (2026-05-23, Stage 3 complete):** Dual-path. MCP for most operations, REST API for file uploads and block-level writes. MCP connection via OAuth 2.0 + PKCE + DCR to `https://mcp.notion.com/mcp`. REST auth via `NOTION_INTEGRATION_TOKEN` env var (per-page Connection sharing required).

**IMPORTANT: The MCP OAuth token does NOT work as a REST `Authorization: Bearer` token.** The prior CLAUDE.md claim that "MCP token is valid for REST" was wrong — MCP tokens work for MCP protocol calls to `mcp.notion.com` but get 401 from `api.notion.com`. REST calls use the integration token from env.

**Operation Routing (update this table when changing Notion code):**

| Operation | Path | Why |
|---|---|---|
| **Search pages** | MCP `notion-search` | Works, returns JSON results. No REST advantage. |
| **Create database** | MCP `notion-create-database` | Custom tool with SQL DDL schema format — cleaner than raw API. |
| **Get page** | REST first, MCP fallback | `notionMCPProxy.js` `getPage()` tries `GET /v1/pages/{id}` when `NOTION_INTEGRATION_TOKEN` is set (structured `properties`), falls back to MCP `notion-fetch` if not configured or the REST call throws. |
| **Get child pages** | REST first, MCP fallback | `getChildPages()` calls `getBlockChildren()` (see below) and filters for `child_page` blocks; only falls back to text-extraction from MCP's markdown when no token is configured. |
| **Create page** | MCP `notion-create-pages` | Maps to `POST /v1/pages`. Properties are Notion API objects, children are string array. |
| **Create page in DB** | MCP `notion-create-pages` | Same tool, parent is `{ database_id }` instead of `{ page_id }`. |
| **Update page props** | MCP `notion-update-page` | REQUIRES `command: "update_properties"`; property values are FLAT SQLite values (`string\|number\|string[]\|null`), NOT REST objects. Args built in `server/notionProps.js`, shared with the create path. NO children/content support. |
| **Archive/restore** | **REST only** | `PATCH /v1/pages/{id}` `{archived}` via `setPageArchived()`. The MCP tool set has NO archive operation — and since `notion-update-page`'s schema allows unknown keys, the old `archived: true` argument was accepted and silently ignored (2026-08-11). |
| **Query database** | REST first, MCP fallback | `queryDatabase()` uses `POST /v1/databases/{id}/query` (paginated, full properties) when a REST token is configured — this is the primary path, not a limitation-driven fallback. Only degrades to MCP `notion-fetch` (schema-only, no filter/sort) when no token is set. |
| **Get database** | REST first, MCP fallback | `getDatabase()` — REST returns clean JSON with the `archived` flag; MCP fallback only when no token configured. |
| **Get block content** | REST first, MCP fallback | `getBlockChildren()` — REST returns paginated structured blocks with `rich_text` arrays → clean plaintext conversion. MCP `notion-fetch` fallback returns enhanced markdown, not structured blocks, when no token is set. |
| **Update page content** | **MCP first**, REST fallback | `notion-update-page` `command: "replace_content"` with markdown in `new_str` — Notion's own parser (2026-08-16). The old REST-only converter knew five block types and no inline formatting, so pages showed literal `###`, `> `, `---` and `**bold**`; fetching one back returns it backslash-escaped, which is Notion round-tripping literal text, not something escaping our input. REST fallback lives in `server/notionMarkdown.js` (pure, 16 tests) for MCP-less installs. |
| **File uploads** | **REST only** | `POST /v1/file_uploads` + send. No MCP equivalent in the 14 available tools. Requires `NOTION_INTEGRATION_TOKEN` env var. |
| **Append blocks** | **REST only** | `PATCH /v1/blocks/{id}/children`. Used for file attachments. Requires integration token. |
| **Connection status** | MCP `getStatus()` | No REST call needed — checks `clientConnected` flag. |

Everywhere REST is the primary path, it's gated behind `NOTION_INTEGRATION_TOKEN` being set — a fresh install with only the MCP OAuth connection (no env token) transparently degrades to the MCP fallback for all of these, so both paths need to keep working. See `wiki/Notion-Integration.md` for the full table (kept in sync with this one) and the MCP tool ↔ REST-operation mapping.

**Full architecture, tool schemas, and endpoint reference:** See `wiki/Notion-Integration.md`. **Update that page whenever Notion code changes.**

**Implementation files:**
- `notionMCPProxy.js` — wraps MCP tool calls with response parsing. JSON-first, text fallback.
- `notionMCP.js` — MCP client, OAuth provider, tool cache, auto-reconnect.
- `knowledgeSync.js` — KB CRUD, all operations via proxy (no `token` param).
- `adviserToolsKnowledge.js` — Quokka KB tools, delegates to knowledgeSync.
- `adviserToolsIntegrations.js` — Quokka Notion tools (query, create, update page), via proxy.
- `server.js` — REST endpoints kept only for file uploads + block append. Everything else routes through proxy.

**Server Endpoints** (in `server.js`):
| Endpoint | Backend | Purpose |
|---|---|---|
| `POST /api/notion/search` | MCP | Search pages |
| `GET /api/notion/pages/:id` | MCP | Get page by ID |
| `POST /api/notion/pages` | MCP | Create page |
| `PATCH /api/notion/pages/:id` | MCP | Update page properties |
| `GET /api/notion/status` | MCP | Connection status |
| `GET /api/notion/blocks/:id` | MCP | Read page content |
| `GET /api/notion/children/:id` | MCP | List child pages |
| `POST /api/notion/databases/:id/query` | MCP | Query database |
| `POST /api/notion/file-uploads` | REST | Create file upload (no MCP equivalent) |
| `POST /api/notion/file-uploads/:id/send` | REST | Send file data (no MCP equivalent) |
| `POST /api/notion/blocks/:id/children` | REST | Append blocks for file attachments |
| `POST /api/notion/mcp/connect` | MCP | Start OAuth + DCR flow |
| `GET /api/notion/mcp/callback` | MCP | OAuth callback |
| `GET /api/notion/mcp/status` | MCP | MCP health |
| `GET /api/notion/mcp/tools` | MCP | List tools + inputSchema |
| `POST /api/notion/mcp/disconnect` | MCP | Clear tokens |

**Pull Sync Flow** (`src/hooks/useNotionSync.js`):
1. Fetch child pages of configured parent (`notion_sync_parent_id`)
2. Match against existing tasks via `notion_page_id`
3. For unlinked pages: exact title match → AI dedup (`aiDedupNotionPages`)
4. For truly new pages: fetch content → `analyzeNotionPage()` → propose task(s)
5. One Notion page can produce multiple tasks (e.g., "furnace filter" → "buy filters" + "change filter")

**The analyzer does not read pages Boomerang wrote, and proposes rather than
creates for the rest** (2026-08-17). Three guards, in the order that matters:

1. **Provenance — we do not mine our own output.** Every path that creates or
   rewrites a Notion page calls `markNotionPageAuthored()` (Quokka's
   `notion_create_page` / `notion_update_page`, `create_knowledge` /
   `update_knowledge`, and the REST `POST /api/notion/pages` /
   `PATCH /api/notion/pages/:id` the client uses). An app-authored page is
   **never** a task source: no tasks, no proposals, nothing.

   This is deliberately keyed on provenance and **not** on shape. The obvious
   alternative — skip anything in `knowledge_index` — protects only formal
   knowledge-*database* rows, and would therefore quietly require that every
   piece of reference material be filed as one in order to be safe from the
   extractor. Knowledge that is bigger than one line and needs a whole page has
   to be exactly as protected, and it is: Quokka wrote it, so it is ours, so we
   don't read it back. (The incident page proves the point — `get_knowledge`
   reported `Knowledge item not found` for it, so an index-membership guard
   would have missed the very page that caused the bug.) `knowledge_index`
   membership is still checked, purely as backfill for knowledge pages created
   before the stamp shipped.

2. **One look per page, ever.** `notion_page_ledger.analyzed_at` is set the
   first time the extractor considers a page and is never cleared. An *edit* to
   a page that has already been seen is someone maintaining their notes, not a
   request for tasks — treating it as one is what let a single Quokka session
   trigger three separate rounds of mining. The row is written whether or not
   extraction succeeded: retrying a failing page on every app-open is a request
   loop, not a repair.

   **The ledger is server-side, and that is the point.** It replaces
   `boom_notion_page_cache` in localStorage — which iOS evicts on a PWA, the
   same eviction that forced Quokka's chats server-side. An evicted cache made
   every page under the sync parent look brand new, so the whole parent got
   re-mined at up to five tasks each with Quokka nowhere near it. Shipping an
   empty ledger would cause that flood by itself, so the first pull after
   upgrade **baselines** every existing page as already-seen without reading a
   word of it (`NOTION_LEDGER_BASELINE_KEY`); pages created afterwards import
   normally.

3. **Hand-written pages produce PROPOSALS.** What survives the two guards above
   is a page the *user* wrote in Notion. Its extracted tasks are stamped
   `gmail_pending: true` and land in Today's **Review** section behind
   Keep / Dismiss — out of Today/Anytime, notifications, the digest, What Now
   and the auto-sizer until Keep. Even on a page you wrote yourself, what the
   extractor returns is an AI guess about prose. **Dismiss tombstones the
   source** (`handleDismissPending` in `AppV2.jsx`); the old handler called
   `deleteTask` bare, so a rejected proposal came back the next time its page
   changed.

The decision itself is pure and tested — `partitionPagesForAnalysis()` in
`src/notionMining.js`, 10 tests in `scripts/notionMining.test.mjs`. It is pure
because getting it wrong doesn't throw: it quietly fills someone's Today with
work they never asked for.

Note the flag's name is historical: `gmail_pending` is the generic
proposal-awaiting-review flag (it gates notifications, the digest, What Now,
the auto-sizer and every main list), not a Gmail-only marker. The Review row
reads provenance off the task rather than hardcoding "from Gmail".

### Trello Sync (Push + Ongoing)
Push tasks to Trello with native checklists and attachments, then keep them in sync.

**Ongoing Sync** (`src/hooks/useExternalSync.js`):
- Watches tasks with `trello_card_id` and `trello_sync_enabled !== false`
- 5-second per-task debounce, diff-based change detection (title, notes, due_date, checklists)
- Field sync: `title` → `name`, `notes` → `desc`, `due_date` → `due` (ISO datetime)
- Checklist sync: creates new, updates modified items (name/state), deletes removed checklists
- Writes back `trello_checklist_id` / `trello_check_item_id` without triggering re-sync
- Hydration: pre-existing linked tasks without Trello IDs get matched by name on first sync
- Failed syncs queued in `boom_external_sync_queue` (200 cap), replayed on `online` event

**Server Endpoints** (in `server.js`):
| Endpoint | Purpose |
|---|---|
| `POST /api/trello/cards` | Create a card |
| `PATCH /api/trello/cards/:id` | Update card fields |
| `POST /api/trello/cards/:id/checklists` | Create a checklist on a card |
| `GET /api/trello/cards/:id/checklists` | Fetch checklists for a card |
| `POST /api/trello/checklists/:id/checkItems` | Add item to a checklist |
| `PUT /api/trello/cards/:cardId/checkItem/:itemId` | Update a check item |
| `DELETE /api/trello/checklists/:id` | Delete a checklist |
| `POST /api/trello/cards/:id/attachments` | Upload attachment to card |

### Trello List Sync (Bidirectional, server-side — 2026-07-27)

Separate system from the task↔card sync above, and don't confuse them. That one
is **client-side and push-only** (`useExternalSync.js`, Boomerang → Trello) and
therefore blind to anything that happens while the app is closed. This one is
**server-side and bidirectional**: a Boomerang *list* (migration 047) mirrors a
checklist on a Trello card that someone else also edits.

- **Polling, not webhooks** — the server is tailnet-private and cannot receive
  callbacks (same constraint as Shippo). `startListSyncPolling(60s)`, plus a
  fire-and-forget kick after each local mutation.
- **`server/listMerge.js` is a pure 3-way merge** and holds every rule about
  who wins. Trello checkItems carry no per-item modification time, so a two-way
  diff cannot tell your edit from hers and degrades into last-writer-wins. The
  `shadow_*` columns are what the two sides last **agreed** on; each side is
  compared to that baseline separately.
- Fields resolve **independently** — a rename on her side plus a check-off on
  yours is cooperation, not a conflict. Real collisions keep the Boomerang
  value and are reported in `last_sync_error`.
- **A null shadow uses the LOCAL value as baseline**, so an unproven difference
  is pulled rather than pushed. When you can't prove who moved, the other side
  wins — pushing unproven local state is the only direction that destroys
  someone else's data.
- **Never deletes on Trello from a merge.** Only an explicit Boomerang delete
  (a tombstone) propagates. Soft deletes exist because a hard delete looks
  exactly like an item Trello hasn't sent yet, and the next poll resurrects it.
- **Wipe guard:** a poll missing >50% of previously-synced items (min 3) is
  treated as a bad response, not a mass delete. Deletions are skipped for that
  round; unrelated merges still apply.
- **A dev-shaped server merges inbound but never writes back**
  (`DEV_LIST_SYNC_WRITES=1` opts in). Two servers fighting over one real family
  list would look exactly like a sync bug.

Behaviour is pinned by `scripts/lists.test.mjs` (19 tests, in `npm test`).
Change the merge, run those first.

#### Planned: ordering and nesting (requested 2026-07-27)

Two follow-ups requested once prod lists were live and in daily use. Both are
designed but not built; the notes below exist because each has one trap that
is not obvious from the request.

**Nesting — Trello already nests TWO levels above the items, and the real
structure uses both.** Measured against the live board 2026-07-27 rather than
assumed:

```
Board  "Ongoing To Do"
└── Column (Trello calls this a "list")  "Shopping"      ← grouping level 1
    ├── Card  "2026 Groceries"                            ← grouping level 2
    │   ├── Checklist "Grocery"        → Cheese bars, Baking soda, …
    │   └── Checklist "Checklist 2"    → (a second checklist on one card)
    ├── Card  "Costco"      └── Checklist → items
    └── Card  "Trader Joe's" └── Checklist → items
```

So a **Boomerang list stays a Trello CHECKLIST** — that is where items live and
nothing about the merge changes. Nesting comes from the two *real Trello
containers* above it: the **card** and the **column**. Both round-trip
natively, so neither grouping level is Boomerang-only and both stay visible on
her side.

> ⚠️ **An earlier version of this note said "cap the depth at one level,
> because Trello has no nested checklists." That conclusion was wrong** — it
> reasoned from checklists alone and never looked at the board. Checklists
> indeed don't nest, but nesting doesn't have to come from them: card and
> column are real containers, and the family's actual structure already uses
> both. Look at the board before asserting what Trello can hold.

Both sibling patterns are live and they sit at *different depths*, so the UI
has to handle each:
- **sibling cards in a column** — Costco / Trader Joe's / 2026 Groceries
  under "Shopping"
- **sibling checklists in a card** — the requested "Groceries has Target and
  Walmart and HyVee in it"

> 🔤 **Naming collision, and it is a live footgun.** Trello's "list" is the
> board *column*; Boomerang's "list" is a Trello *checklist*. They are two
> different objects one word apart, in a codebase that already has
> `trello_list_id` free to be misread. Name the column field
> `trello_column_id` in Boomerang code (mapping to Trello's `idList`) and
> never reuse the bare word.

Schema: `lists` already carries `trello_card_id` and `trello_checklist_id`.
Add `trello_column_id` — `idList` is already on every card object Trello
returns, so it needs capturing during sync, not a new API surface. Grouping is
then fully derivable for synced lists (group by column, then by card); cache
the column and card *names* alongside, refreshed each sync, so the UI can
render `Shopping → 2026 Groceries → Grocery` without extra fetches.
Local-only lists have no Trello parents, so they still need an explicit
nullable `parent_id`.

> **Related bug to fix with this:** `syncList` currently adopts
> `checklists[0]` when no checklist is pinned. Multi-checklist cards were
> treated as the exception; the live board shows they are normal. Silently
> adopting the first of several is now actively wrong — linking should either
> require an explicit checklist choice or create one Boomerang list per
> checklist on the card.

**Link scope — sync a CARD or a COLUMN, not only a checklist.** *Shipped 2026-07-27 (migration 048).* The natural
consequence of the structure above, and it *dissolves* the `checklists[0]` bug
rather than patching it: "which checklist?" stops being a question once the
thing you link is the container.

| Scope | You link | You get | Auto-discovers |
|---|---|---|---|
| `checklist` | one checklist | one list | nothing |
| `card` | "2026 Groceries" | one list per checklist on it | new checklists |
| `column` | "Shopping" | one list per checklist on every card in it | new checklists **and** new cards |

The win is **auto-discovery, and it is the whole point of the feature.**
Today, if she adds a checklist or a new store card, Boomerang never learns of
it — "never open Trello again" quietly stops being true and nothing says so.
Container-level linkage is what closes that hole.

Architecture that keeps the trustworthy part trustworthy:

> **Expansion is a SEPARATE concern from merge.** Add a `list_sources` table
> (`scope`, `trello_id`, …) holding what was linked; a sync first *expands* a
> source into the set of leaf checklists, then runs the existing merge per
> leaf, unchanged. `server/listMerge.js` stays pure and stays pinned by its
> 19 tests. All new complexity lands in the expansion step, where it can be
> tested on its own.

Container-level hazards, each the direct analogue of a rule already learned at
item level:

- **The wipe guard needs a sibling at container level.** The existing >50%
  guard protects *items within* a checklist. A poll returning 0 checklists for
  a card — or 0 cards for a column — is a bad response, not "she deleted
  everything." Without this, one flaky Trello reply deletes every list.
- **Creation is a heavier write the higher you go.** A new list inside a
  card-linked card means creating a *checklist on her card*. Inside a
  column-linked column it means creating a **card on her board**, which shows
  up in her board view. Adding a check item is nearly invisible; adding a card
  is not. Card scope is the safe default; column-scope creation deserves an
  explicit opt-in.
- **`lists` needs its own `shadow_name`.** Container names are hers too. With
  only a two-way compare there is no way to tell "I renamed this list in
  Boomerang" from "she renamed the checklist in Trello" — the exact ambiguity
  `shadow_name`/`shadow_checked` exist to resolve at item level. The same
  3-way baseline is needed one level up.

Recommendation: build `card` scope, but implement it as a general
`list_sources` mechanism so `column` is a row in a table rather than a rewrite.
Keep `checklist` scope working — it is the right answer for linking one
checklist on a card full of unrelated ones.

##### As built (migration 048, server side)

`list_sources` holds what was linked (`scope` = `card` | `column`,
`trello_id`, cached `name`, `last_expanded_at`/`last_expand_error` mirroring
the list-level sync stamps). `lists` gains `source_id`, `trello_column_id` /
`trello_column_name` / `trello_card_name` (the breadcrumb), `shadow_name`
(the 3-way name baseline) and `orphaned_at` (the container tombstone).

`server/listExpand.js` is the planner, and it is **pure** — no db, no network,
no clock, exactly like `listMerge.js`. `planExpansion(source, groups, existing)`
returns `{create, rename, recontext, revive, orphan, conflicts,
skippedOrphans}`. `trelloListSync.js` fetches, calls it, and applies. The split
held: **link scope did not change one line of `listMerge.js`.**

Rules the planner enforces, all pinned in `scripts/listExpand.test.mjs` (21):

- **Expansion never deletes and never writes to Trello.** It creates, renames
  and tombstones *Boomerang* rows only. Adding a checklist to someone's card is
  a structural change to their board and is not a thing a background poll does
  on its own — which is also why the applier needs no write permission at all.
- **Names use the same 3-way rules as items.** She renamed it → take hers.
  We renamed it → flagged as a conflict, never auto-pushed to her card.
  Both → conflict. **Null shadow → the OTHER side wins**, identical to the
  merge, because pushing an unproven local name would rewrite her checklist's
  title.
- **A vanished checklist is orphaned, never dropped**, and an orphan that
  reappears is *revived* rather than duplicated. Orphans leave the sync set —
  otherwise they error against a dead checklist id every minute.
- **The container loss guard** mirrors the item one: losing >50% of a source's
  lists at once (min 3) is a bad response, not intent.
- **A source only touches lists it created.** Hand-linked lists are invisible
  to expansion, so linking a card cannot swallow a list you pinned yourself.
- **Empty names mean "didn't learn it", not "now blank".** The column-name
  lookup is best-effort — losing a breadcrumb must not fail a sync — so ids
  are authoritative and names are not. *This one was a real bug, caught by the
  integration test on its first run:* treating `''` as authoritative made the
  card/column labels blank on any transient error and reappear on the next
  poll.

`scripts/listExpandApply.test.mjs` (9) covers what a pure-planner test cannot —
that the applier writes what the planner decided, against the real db and real
migrations with Trello stubbed at `fetch`. It also pins that a remote rename
moves the baseline (or it re-fires every poll) and that **items survive the
whole orphan/revive cycle**.

Unlinking a source deliberately **keeps every list it made** — the items are
real data, and dropping them because a link was removed is a loss nobody asked
for. The lists just become hand-owned (`source_id` cleared) and stop
auto-discovering.

The `checklists[0]` bug is fixed as predicted: an unpinned list adopts a
checklist only when the card has exactly one candidate, and otherwise says
*"that card has N checklists — pick one, or link the whole card."*

**UI.** *Link a Trello card or column* on the Lists index opens the source
panel: board -> column, then either link the whole column or pick a card. The
index groups by CARD (the level the structure is organised at), showing the
column as a caption; a card holding exactly ONE checklist is flattened to a
plain row, so the common case looks identical to before nesting existed.
Orphans get their own trailing "No longer on Trello" group with a sentence
saying the items are still there — not an inline badge, because the decision
(relink or delete) is a person's to make and a badge among working lists is
easy to miss.

> **Drag reorders WITHIN a card group only.** Dragging a list into another
> card's group would mean moving her checklist to a different card on Trello —
> a structural write expansion deliberately never makes. Refusing the
> cross-group drop is honest; doing it locally would silently diverge instead.

Routes: `GET/POST /api/lists/sources`, `PATCH/DELETE /api/lists/sources/:id`,
`POST /api/lists/sources/:id/expand`, `POST /api/lists/expand`. Linking expands
immediately so the result is visible rather than waiting for the next poll.
`syncAllLists()` expands before merging, so a checklist added on Trello becomes
a list in the same round it is discovered; an expansion failure is recorded on
its own source and never aborts the merge pass.

**Sorting — name and recently-updated are VIEW state and must never write.**
Only drag writes. This is the trap: the ordering columns (`position` on items,
`sort_order` on lists) are what a sort mode would be tempted to "apply" itself
into — and at item level `position` is what *Trello* orders by, so renumbering
it would push a full reorder of her checklist **every time the sort dropdown
changed**. Sort preference belongs in local view state. (`position` is REAL
precisely so a drag can insert between two neighbours without renumbering the
rest.)

**Shipped 2026-07-27 — LIST-level sorting only.** Manual / Name / Recent in the
lists index, mode persisted per-device in `boom_lists_sort_v1` via
`safeSetItem` (deliberately *not* the settings blob — that is
last-writer-wins and has eaten data twice, and which order you like looking at
is not worth that risk). Drag reorders lists by writing `sort_order`.

> **List reorder is Trello-free.** `sort_order` is a Boomerang-only column —
> the sync engine never pushes list order anywhere — so dragging lists writes
> nothing to Trello and cannot disturb a list someone else relies on. This is
> what made list-level sorting the safe half to ship first.

`last_activity_at` (what Recent sorts by) is **derived in the `GET /api/lists`
route, not stored**. `lists.updated_at` only moves when the list *row* changes
— a rename, a link, a sync stamp — so adding milk never touches it and sorting
by it would rank lists by when they were last renamed. Measured, not assumed:
adding an item left `updated_at` at `…25.262Z` while `last_activity_at` moved
to `…26.687Z`. Derived rather than a new column so no existing semantics
shift, and it costs nothing — the route already walks those rows for the
counts. It also means *her* edits arriving via sync float a list, which is the
behaviour you actually want.

**Shipped 2026-07-27 — ITEM-level drag, the risky half.** This is the ONE path
in the whole feature where a Boomerang gesture rewrites the order of a
checklist someone else reads, so it is deliberately the narrowest one
available:

- **Only an explicit drag reaches it.** Name/Recent stay pure view state.
- **Order is never reconciled by the merge, and `planMerge` is not being
  taught to.** A background poll that "fixed" the order would be
  indistinguishable from her reordering it herself, and we would fight her
  every minute. Position is pulled on create and pushed only on drag.
- **One drag is ONE write.** `server/listOrder.js` (`planMove`, pure, 15
  tests) slots between neighbours rather than renumbering, and returns null
  for a no-op so an accidental tap costs nothing. When the neighbours leave no
  representable gap — everything at 0, the normal state for a list built
  locally before it ever synced — the whole list renumbers **locally** and
  still only the dragged item is pushed.
- **Held writes surface on the list** via `last_sync_error`, gated by
  `DEV_LIST_SYNC_WRITES` like every other push. A reorder that silently did
  nothing is the exact failure this feature exists to avoid.
- The API shape is `POST /api/lists/:listId/items/:itemId/move` with
  `{before_id}` — "put this one before that one", the gesture as it actually
  happens. Deliberately **not** a "here is the whole new order" endpoint: that
  shape invites renumbering every row, and every renumbered row is a write to
  someone else's checklist. A Trello failure returns 502 with the items
  intact — the local move stuck, only the push failed, and the list says so.
- UI: grip on the unchecked items only (reordering the Got pile is busywork),
  plus a "Move to the end" drop target that appears during a drag, because
  every row target means "before this one" and the last slot would otherwise
  be unreachable.

Pinned by `scripts/listOrder.test.mjs` (15, the arithmetic) and
`scripts/listMove.test.mjs` (9, the applier against the real db with Trello
stubbed at `fetch` — including that a colliding-position renumber stays local
and still costs exactly one Trello write).

### Google Calendar Sync (Bidirectional)
Bidirectional sync between tasks and Google Calendar events. First integration to use OAuth 2.0.

**Server Endpoints** (in `server.js`):
| Endpoint | Purpose |
|---|---|
| `GET /api/gcal/auth-url` | Generate Google OAuth consent URL |
| `GET /api/gcal/callback` | OAuth callback — exchange code for tokens, store server-side |
| `GET /api/gcal/status` | Check connection status (`{ connected, email }`) |
| `POST /api/gcal/disconnect` | Clear stored OAuth tokens |
| `GET /api/gcal/calendars` | List user's calendars for picker |
| `POST /api/gcal/events` | Create a calendar event |
| `PATCH /api/gcal/events/:eventId` | Update a calendar event |
| `DELETE /api/gcal/events/:eventId` | Delete a calendar event |
| `POST /api/gcal/events/bulk-delete` | Delete all Boomerang-managed events + unlink tasks |
| `GET /api/gcal/events` | List events in a time range (for pull sync) |

**OAuth Flow:**
1. User enters Client ID + Secret in Settings (or sets env vars `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
2. Click "Connect" → opens Google consent in popup
3. Server exchanges auth code for access + refresh tokens, stores in `app_data` as `gcal_tokens`
4. Popup sends `postMessage` → Settings UI updates

**Token Management:** Server-side in `app_data` table. `getGCalAccessToken()` auto-refreshes with 5-min buffer. Client never sees OAuth tokens.

**Push Sync — retired (BOOM-58, 2026-11-23).** It used to put every task with a due date on the calendar, with AI-guessed times and size-based lengths, and it edited and deleted events linked by `gcal_event_id`. The owner had it off, and it ran against "keep it calm: only blocks and appointments" (D023).
- `useExternalSync` no longer touches Google Calendar at all: no create, update or delete, and no first-run backfill.
- Queued `gcalCreate`/`gcalUpdate`/`gcalDelete` ops left in `boom_external_sync_queue` are dropped on replay, never sent.
- `scripts/weekBlocks.test.mjs` pins that `src/blockActions.js` is the only client caller of `gcalCreateEvent`.
- The `gcal_sync_*` settings keys are inert.

**Blocks (BOOM-57).** The one way a task reaches the calendar. `src/blockModel.js` is pure: slots, the event resource and labels. `src/blockActions.js` makes the calendar call and then updates the task. `src/kept/BlockSheet.jsx` is the sheet.
- **Storage.** A block is ONE event, stored in `block_event_id`/`block_calendar_id`/`block_start`/`block_minutes` (migration 064). Never in `gcal_event_id`: that column hides the event on Today and drives import identity and the dedupe sweep.
- **Moving.** PATCHes the same event. Gone on Google (404/410) means create a fresh one.
- **Removing.** Deletes only that event. Gone counts as removed.
- **Completing the task.** Leaves the block on the calendar.
- **Order of calls.** The calendar call runs first, so a failure leaves the task unchanged.
- **Marking.** The event's description ends "Managed by Boomerang". Pull sync skips it, and also skips any task's `block_event_id`. Calendar rules skip Boomerang's own events in `matchEvent()`.
- **Today.** `normalizeEvents()` keeps a block (busy) and tags it `blockTaskId`, so it reads "focus block" and opens its task.
- **Where you set it.** The task editor's Block chip, and each of the week's priorities on Today.

**Pull Sync** (`src/hooks/useGCalSync.js`):
- Triggered by "Sync Now" button (only visible when pull sync is enabled) or on app open
- Fetches events for next 30 days
- Filters out already-linked events and events with "Managed by Boomerang" in description
- Uses `deduplicateImports()` from `syncDedup.js` (exact title match + AI fuzzy)

**Settings:**
- `gcal_client_id`, `gcal_client_secret` — OAuth credentials
- `gcal_calendar_id` — which calendar to sync with (default: `primary`)
- `gcal_sync_enabled` — retired with push sync (BOOM-58); read by nothing
- `gcal_sync_statuses` — which task statuses sync (default: all active)
- `gcal_use_timed_events` — AI-inferred times vs all-day (default: true)
- `gcal_default_time`, `gcal_event_duration` — fallback time/duration
- `gcal_remove_on_complete` — delete event on task completion (default: true)
- `gcal_event_buffer` — add 15-min buffer on either side of timed events (default: false)
- `gcal_pull_enabled` — pull calendar events as tasks

**Event Rules** (`server/calendarRules.js` pure, `server/calendarRuleEngine.js` impure, migration 055):

Distinct from pull sync, and the distinction is the point. Pull sync turns an event into a task OF ITSELF; a rule creates work the event IMPLIES but does not contain — a flight means the budget spreadsheet needs updating, and that task is nowhere on the calendar.

A rule is conditions (ANDed) plus a task template:

| Piece | Values |
|---|---|
| Condition fields | `title`, `location`, `description`, `attendees`, `organizer`, `timing` |
| Condition ops | `contains`, `not_contains`, `equals`, `matches` (regex, case-insensitive), `is` (timing only) |
| Condition grouping | each condition carries a `group` int — **OR within a group, AND across groups**; no group = its own group (the pre-groups all-ANDed meaning, so no migration) |
| Template | `title`, `notes`, `due_offset_days`, `tags`, `size`, `high_priority`, `nag_allowed` |
| Rule flags | `enabled`, `suppress_event_import`, `future_only`, `on_repeat` (`stack` \| `update`) |
| Placeholders | `{{event.title}}`, `{{event.date}}`, `{{event.time}}`, `{{event.location}}`, `{{event.description}}`, `{{match.N}}` |

| Endpoint | Purpose |
|---|---|
| `GET /api/gcal/rules` | List rules, each with its baselined count |
| `POST /api/gcal/rules` | Create or update — **baselines**, never backfills |
| `DELETE /api/gcal/rules/:id` | Delete rule and its fire ledger |
| `POST /api/gcal/rules/preview` | The tester: what would this rule do, marking nothing |
| `POST /api/gcal/rules/:id/apply` | Create tasks for the events the baseline is holding |
| `POST /api/gcal/rules/run` | Manual poll |
| `POST /api/gcal/rules/suppressed` | Which of these events a suppressing rule claims |

Server poll every 15 minutes, 30-day window (same horizon as pull sync so both see the same calendar). Not muzzled on dev — it writes to its own database rather than sending anything, and dev is the only surface where it can be tested against a real calendar.

**The five things that will bite whoever changes this:**

1. **A rule-created task must never carry `gcal_event_id`.** That column means "this task owns that event": push sync deletes the event on completion and the dedupe path deletes it outright. A budget task inheriting it would delete the real flight. The source-event link lives in the fire ledger, where nothing acts on it. `calendarRuleEngine.test.mjs` asserts the field is null.
2. **The fire ledger keys on the event INSTANCE id, not `recurringEventId`.** Pull sync collapses a series deliberately (one task per meeting); rules want the opposite — a weekly flight is a weekly budget update.
3. **Saving baselines, it never backfills** — `task_id IS NULL` in `gcal_rule_fires` means "matched at save time, deliberately created nothing". Without this a slightly-too-broad rule empties a month of calendar into Today on the first poll, and getting a new rule slightly wrong is the normal case. If the calendar can't be read while baselining, the rule saves **disabled** with the reason: baselining zero events on a failed fetch hands the next poll everything.
4. **Suppression is a QUERY over the rules, not a ledger lookup.** The poller and the client pull run on different clocks — open the app a minute before the poll and a ledger answer says "not suppressed" and imports the flight anyway. Asked of the rules, the answer is identical whichever runs first. A failed suppression check **skips that pull entirely** rather than importing everything (`useGCalSync.js`), for the same reason the Notion exclusion sets load strictly.
5. **`future_only` gates FIRING, not MATCHING** (migration 056). The window's `timeMin` filters on an event's *end*, so an event already under way is still returned and used to fire. `future_only` says don't — but it is deliberately NOT part of `matchEvent()`, which stays clock-free, because the suppression query is built on it: an event that stopped matching the moment it started would stop being suppressed then too, dropping the flight a rule exists to replace into the list halfway through the flight. Only the poll, apply-to-existing and baselining consult the clock. Baselining *skips* a withheld event rather than reserving it, leaving it unrecorded — time only moves forward, so a past event can never become fireable, and an event moved into the future fires correctly when it gets there. A timed event compares against the instant; an all-day event has no instant, so it compares against today in `user_timezone`.
6. **`on_repeat: 'update'` reuses the task THIS rule made** (migration 057), found via the fire ledger's `task_id` — never a title match, never AI. It moves the due date and appends one "Also covers:" line; title, status, user notes and subtasks are untouched, because a sweep rewriting its own user's words is the Notion-analyzer mistake again. The due date can only be pulled **earlier** (`soonestDueDate`): taking the newest event's date would walk the task to the far edge of the window on every firing, so it would never come due — a silent deferral, which nothing else in this codebase expresses either. `last_touched` is deliberately NOT refreshed (a rule must not hold a task "fresh" while it rots), and a moved date is stamped with `due_date_original` / `due_shifted_at` / `due_shifted_reason` per migration 049. A **done** task is never reused — the next event starts a fresh one; a **deleted** one drops out of the join, so deleting the shared task doesn't disable the rule.
7. **Matching is deterministic, permanently.** Rules run against every event on every poll, so an AI condition would bill per event forever and make "why did this fire?" unanswerable. AI belongs at authoring time — it writes rules, it never evaluates them. A user-authored regex is capped at 200 chars against a 2000-char haystack (it runs inside the poll loop), validated at save time, and fails closed at match time if it somehow doesn't compile: firing on everything because a regex broke is worse than not firing.

The apply endpoint and the poll both return **`handled` / `created` / `absorbed`** — events dealt with, tasks that now exist, events folded into an existing task. They only coincide in `stack` mode, and counting events as tasks once told the user "created 8 tasks" after making one.

Rule-created tasks go **straight to the list**, not through Review — the user authored the rule and its exact title, so this is a routine spawn, not the mining the Review flow exists to contain.

The dev reseed clears the fire ledger (explicitly in `seed.js`, never inside `clearAllData()`): a reseed wipes the tasks a rule created, and leaving the fires behind makes the rule look permanently dead on the one server where it gets tested. The rules themselves are never cleared.

**Known Limitations:**
- OAuth requires user to create a Google Cloud project (no centralized consent screen)
- Redirect URI must match exactly (localhost:3001 prod, localhost:3002 dev)
- Pull sync only looks 30 days ahead
- Rules fire when an event enters the 30-day window, which can be weeks before the event; the derived task's due date is what governs when it surfaces. A per-rule "only fire within N days of the event" lead time is a follow-up.
- A triggering event that is cancelled or moved after its task exists leaves that task alone — open question, deliberately not a silent delete
- Recurring event support: routine-spawned tasks create recurring events with RRULE (#10 — DONE). **The LOOP owns the series (BOOM-45, 2026-11-17):** `routine.gcal_recurring_event_id` (column since migration 014, but `routineToRow`/`rowToRoutine` never mapped it and the client wrote it to localStorage `boom_routines` instead of the store's `boom_routines_v1`, so it never persisted and every spawn could add a series). The first spawned task that needs an event creates the series and stores its id on the routine via `onUpdateRoutine`; no spawned task ever takes the series id as `gcal_event_id` (that would make completing or rescheduling one task delete or move every occurrence); later instances log "on the calendar through its loop's recurring event" and create nothing. A replayed queued create now links what it made (`routineId` for a series, the task otherwise) after re-checking, so an offline retry can't duplicate. Existing series are left alone; pausing, deleting or putting a loop on Autopilot does not remove its series (owner call).
- AI time inference requires Anthropic API key; falls back to defaults without it

### Package Tracking (17track API)
Track packages with auto carrier detection, adaptive server-side polling, and delivery notifications.

**Server Endpoints** (in `server.js`):
| Endpoint | Purpose |
|---|---|
| `GET /api/packages` | List all packages (optional `?status=active`) |
| `GET /api/packages/:id` | Single package with full events |
| `POST /api/packages` | Add package (tracking_number, label, carrier) |
| `PATCH /api/packages/:id` | Update label, carrier, notification prefs |
| `DELETE /api/packages/:id` | Remove package |
| `POST /api/packages/:id/refresh` | Force immediate poll (5-min throttle) |
| `GET /api/packages/api-status` | API quota status |
| `POST /api/packages/detect-carrier` | Carrier detection from tracking number |

**Carrier Detection** (`src/utils/carrierDetect.js`):
- Regex patterns for USPS, UPS, FedEx, DHL, Amazon, OnTrac, LaserShip
- Each carrier has a tracking URL template for direct website links

**17track API (v2.4):**
- Registration required before tracking: `POST /track/v2.4/register` with carrier codes
- Tracking data: `POST /track/v2.4/gettrackinfo` (bare JSON array, not wrapped in object)
- Carrier codes: UPS=100002, FedEx=100003, USPS=21051, DHL=100001, Amazon=100143
- Auto-fix carrier: `changecarrier` called when re-registering already-registered numbers
- Test connection via `getquota` endpoint (free, no tracking query consumed)

**Polling Strategy:**
- All 17track fetches (`register`/`changecarrier`/`gettrackinfo`) carry `AbortSignal.timeout(15s)`, and the add-package route races its inline register+poll against an 8s cap (2026-07-20: un-timed awaits let a slow 17track hang `POST /api/packages` for minutes — reported as "Track button does nothing"; the client add form also now surfaces errors inline instead of swallowing them, incl. a friendly 409-duplicate message)
- Server-side polling loop every 5 minutes, batched API calls (up to 40 per request)
- Adaptive intervals: 15min (out_for_delivery), 30min (pending), 1-4hr (in_transit), 1hr (exception)
- API quota tracking with automatic pause/resume at midnight UTC
- Batch refresh-all endpoint: `POST /api/packages/refresh-all` — registers + polls all active packages in one call
- Auto-refresh on app open: client loads cached data first, then silently fires background refresh-all
- Immediate poll on package create: register + 1.5s delay + poll before returning response

**Carrier Detection** (`src/utils/carrierDetect.js`):
- Regex patterns for USPS, UPS, FedEx, DHL, Amazon, OnTrac, LaserShip
- Each carrier has a tracking URL template for direct website links
- Carrier logos served from `public/carriers/*.svg` via `CarrierLogo` component

**Signature Required → Task:**
- Detected from tracking event keywords ("signature", "adult signature", etc.)
- Auto-creates high-priority errand task (energy_level=2) with due_date=ETA
- Task auto-completes when package is delivered

**UI Features:**
- Sort by status (default), delivery date, or carrier
- Rename after creation (2026-07-24): expanded card → Rename → inline label edit (empty label falls back to the tracking number); rides the existing `PATCH /api/packages/:id` + `usePackages.editPackage`, which existed but had no UI affordance
- Duplicate tracking number detection (client + server)
- Animated swipe-to-reveal actions (matching TaskCard pattern)
- Pull-to-refresh triggers batch refresh-all
- Shortened status text on cards ("Label created, package pending" instead of verbose carrier text)
- ETA shown in detail modal status banner

**Settings:**
- `tracking_api_key` — 17track API key (env var: `TRACKING_API_KEY`)
- `package_retention_days` — days to keep delivered packages (default: 3)
- `package_notify_delivered/exception/signature` — notification toggles
- `package_auto_task_signature` — auto-create errand task for signature required

**USPS rides Shippo, not 17track (2026-07-21).** USPS killed recipient-side third-party tracking on 2026-04-01 (Mailer-ID lockdown); 17track refuses USPS registration on the standard plan ("configure the 'Special Carriers'" — their paid add-on). Shippo (USPS-authorized) still returns full recipient-side tracking for arbitrary numbers — **verified live post-cutover** against a real in-transit parcel before building. `SHIPPO_CARRIERS` in `server/server.js` (currently just `usps`): 17track NEVER touches these numbers; with a Shippo token (`shippo_api_token` setting via Settings → Integrations → Shippo, or `SHIPPO_API_TOKEN` env) they poll via `server/shippoTracking.js` (`GET /tracks/{carrier}/{number}`, polling-only — the server is tailnet-private, no webhooks; USPS is not on Shippo's webhook-only list; non-Shippo shipments bill ~5¢/number). Without a token, USPS packages are "Link only" cards with a "Track on USPS.com" action (client gate: `usps && !shippo_api_token && no events`). **Amazon (TBA) is ALWAYS link-out** (`UNTRACKABLE_CARRIERS`): TBA ids live inside Amazon's closed system — 17track registers them and returns "Not found" forever, Shippo doesn't offer Amazon at all — so they're never polled anywhere and the card links to `track.amazon.com` (signed-in). Both tracking legs share `applyTrackingResult()` — the one place status transitions, ETA, signature tasks, delivered cleanup, and status-change notifications happen; never duplicate that block for a new tracking source. `shippo_api_token` is IN the Quokka secret blocklist; `check_integrations` has a free Shippo auth probe (mock-carrier test number, nothing billed).

**Known Limitations:**
- 17track free tier: 100 queries/day (batched, so typically sufficient for 30+ packages)
- No webhook support yet (polling only)
- Carrier detection regex may not cover all carriers — falls back to "other"
- UPS sometimes lacks ETA data from 17track (InfoReceived status has no estimated_delivery_date)
- Gmail auto-extraction is implemented (see Gmail Integration section) but not webhook-based

#### 📋 REQUESTED (2026-07-29): packages as due-date drivers

**The workflow.** "Change fan blade arms" was due yesterday and couldn't be
done, because the arms were still in transit. The due date had to be moved by
hand. If the package were linked to the task, the date could follow the parcel.

**This is the inverse of `signature_task_id`.** That column points at a task the
*package created* and which the package *completes* on delivery. This points at
a task that already existed and which the package *gates*. Different direction,
different lifecycle — it should not reuse that column.

A repair commonly waits on more than one part, so the link wants to be a table
(`task_id`, `package_id`, `role`) rather than a column, with `role`
distinguishing `blocks` from the existing `signature` relationship. A task is
ready when **every** package blocking it has been delivered.

**Behavioural decisions worth settling before any code:**

- **Push out, never pull in.** If the ETA slips past the due date, move the due
  date. If the package arrives early, leave the date alone — early arrival is
  not evidence you wanted to do the job sooner. The asymmetry is what makes the
  feature safe to turn on.
- **A blocked task must not nag or escalate.** It isn't being avoided; the parts
  aren't there. Whatever this becomes has to be visible to `isNotifiable()` and
  to the escalation ladder, or the ADHD-tax feature actively punishes you for a
  carrier's delay.
- **No new notification.** Delivery already pushes/emails, and the product is one
  morning digest plus intentionally rare pings. "Your parts arrived, X is
  unblocked" belongs folded into the existing delivery ping or the digest — not
  minted as another send. See the `add-notification-type` skill.
- **An undelivered package must not block a task forever.** Lost parcels, wrong
  tracking numbers and Amazon TBA ids that never resolve all need an escape
  hatch that doesn't require understanding the link to escape.

**The sweep must not ride the poller (2026-09-12).** `auto_cleanup_at` only
matters if something actually reads it, and for a long time nothing did: the
retention sweep was the final block of `pollActivePackages()`, behind four early
returns. The third is `getAllPackages('active')` — `WHERE status NOT IN
('delivered','expired')` — coming back empty, which is *precisely* the state the
sweep exists to clean (everything delivered, nothing in transit). The fourth
gated it on `pollDue()`, so even mid-flight it fired on roughly 1 tick in 24; a
missing 17track/Shippo credential or an exhausted quota disabled it outright.
Reported with 25-day-old delivered rows against a 3-day retention. It now lives
in `cleanupDeliveredPackages()`, called by `packageTick()` **before** polling and
gated on nothing — deleting expired LOCAL rows needs no credential, no quota and
no poll window — and bumps the version + broadcasts on its own when it removes
anything. **General rule, in CLAUDE.md: housekeeping never sits behind a fetch's
early returns.** A sweep that only runs when there is something to fetch stops
exactly when the backlog it clears is largest.

**The durability trap, and it is a real one.** Packages **self-delete** —
`auto_cleanup_at` removes delivered rows after `package_retention_days`
(default 3). So a task whose due date was moved by a package will, within days,
be joined to nothing. If the reason for the date lives only in the package row,
the task ends up with a mysterious date and no way to tell whether you set it or
the system did — and no way to undo it.

Per the data-durability invariant in CLAUDE.md, the provenance has to be
**stamped onto the task at the moment the date moves** (original date, that the
move was automatic, which tracking number caused it), not derived by joining to
a row that is scheduled to disappear. Ask the standard question before shipping:
*what happens to this when its rows are deleted?* The only acceptable answer is
"nothing."

**Where it would hook in:** `applyTrackingResult()` in `server.js` — the single
place status transitions, ETA, signature tasks and delivered cleanup already
happen. ETA changes drive the date; the existing `newStatus === 'delivered'`
branch drives the unblock. Do not add a second tracking-side code path.

**Open question for the owner:** when the ETA is Thursday, should the task come
due Thursday, or the day after? Delivery time of day is unknown and often
evening, so same-day may just recreate the problem one day later.

### Weather Awareness (Open-Meteo)
Free forecast integration that nudges the right tasks for the weather.

**Data source:** [Open-Meteo](https://open-meteo.com) — free, no API key, no auth. Geocoding via the separate free endpoint.

**Fetch cadence:** Every 30 minutes on the server (`setInterval` in `weatherSync.js`). 7-day forecast in Fahrenheit / inches. Cached in `app_data.weather_cache`. Clients read from cache via `GET /api/weather`.

**Server endpoints:**
| Endpoint | Purpose |
|---|---|
| `GET /api/weather` | Cached forecast + status |
| `POST /api/weather/refresh` | Force refresh (respects 30-min freshness unless `{ force: true }`) |
| `POST /api/weather/geocode` | Geocode lookup (city/zip → lat/lon list) |

**Location:** Manual only. Settings → Integrations → Weather → search city/zip → pick result. Geolocation browser prompt is intentionally avoided.

**Weather-aware "What Now?":** `getWhatNow()` now accepts an optional weather summary string and injects it into the AI system prompt. Rule: outdoor-leaning tasks (errand, physical, or keyword-matched titles like "mow") preferred on nice days before bad weather; indoor tasks preferred during rough weather with a better day coming up. Weather only mentioned in the reason when it genuinely affects the pick.

**Forecast badges on task cards:** Tasks with `due_date` inside the 7-day forecast window show a small weather emoji + high temp next to the due-date meta. Tooltip includes condition label + precipitation probability. Uses `src/components/WeatherBadge.jsx`; forecast data provided via `useWeather` hook → `TaskActionsContext`. **Kept parity (2026-07-04):** `src/kept/TodayView.jsx` renders the same badge for its `dayTasks` rows — `weatherByDate` is threaded from `AppV2.jsx` into `KeptShell`/`KeptDesktop` → `TodayView` (this wiring didn't exist when Kept's Today view was first built from scratch, since it doesn't reuse `TaskCard.jsx`). **Extended to Tasks (2026-07-11 bugfix):** `weatherByDate` was already flowing into `KeptShell`/`KeptDesktop` for `TodayView` but was never passed to `TasksViewKept` — reported as "Tasks is missing the weather." Now threaded the same way; `TasksViewKept.jsx`'s list rows show the badge with the identical due-date + `resolveWeatherVisibility()` gate. Kept's desktop Board view mode (`BoardView.jsx`) is a deliberately minimal card view (no due-date/tag meta shown at all, not just weather) and is out of scope. **Extended to Loops (2026-07-11):** the Loops tab/detail page show no due-dated task rows at all (cycle-chip trails and cadence stats only), so there was no gap there — but Today's inline "Loops" section (the routine cards shown above Anytime when a loop is due/done today) had the same missing wiring as Tasks, and a routine like "Mow" is exactly the outdoor-vs-weather case the feature exists for. Routines share the same `tags`/`energy` shape as tasks (it propagates to spawned tasks already), so the same `resolveWeatherVisibility()` gate applies directly; the lookup date is always "today" rather than the routine's own due-key, since overdue-or-not, today is when the user would actually act on it. Only the plain open-loop card shows it (not the cleared-today receipt or stack folder header) — those aren't "should I do this given the weather" moments. **Gated by relevance (2026-07-04 bugfix):** the badge only renders when `resolveWeatherVisibility()` returns `'visible'` — indoor/weather-independent tasks (tagged `inside`/`indoor`, e.g. "IFR Studying") no longer show a badge just because they have a due date. The legacy `TaskCard.jsx` badge (desktop Kanban/Projects/Stacks) is NOT yet gated this way — it doesn't currently receive a `labels` prop; tracked as a follow-up if noticed there too.

**"Best days" recommendation:** `pickBestDays()` in `src/components/WeatherSection.jsx` scores each forecast day (condition kind, precip probability, wind, temperature comfort) and picks up to 3 good ones. **Actually wired in 2026-07-04** (it existed as a fully-implemented, exported, but never-called utility since it was written — the "reveals a Best days line on the expanded card" behavior described in earlier docs never actually existed in any component). `WeatherSection` (used by `EditTaskModal`'s 7-day forecast widget) now renders a "☀️ Best days: …" callout above the grid and highlights the picked day(s) with a distinct green outline, separate from the amber due-date highlight (a day can be both). Computed live from the cached forecast — not written into the `notes` field — so user-typed notes stay clean.

**7-day forecast in EditTaskModal:** Opening an outdoor task in the full edit modal shows the 7-day forecast widget (compact 3+4 centered layout with condition icon, high/low, and wind per day; due date highlighted) above the Notes field. Reacts to live edits of title + energy — change the task's energy from `physical` to `desk` and the forecast disappears.

**Visibility control (cards + modal):** `resolveWeatherVisibility()` in `src/components/WeatherSection.jsx` returns `'visible'` | `'drawer'` | `'hidden'` and is used by both TaskCard (best-days line) and EditTaskModal (forecast widget). Rules in priority order:
1. `task.weather_hidden === true` → `'drawer'` (per-card hide wins over tags)
2. Task tagged `outside`/`outdoor` → `'visible'`
3. Task tagged `inside`/`indoor` → `'drawer'`
4. Auto-detected outdoor (energy or title keyword) → `'visible'`
5. Otherwise → `'hidden'`

A drawer renders a small "🌤 Weather" disclosure button — collapsed by default — that expands inline to reveal the same content as `'visible'` would have shown. There is no global toggle — visibility is per-task only.

**Per-card hide:**
- Every visible weather line on a card has a small **X** button → click to set `weather_hidden = true` on that task, collapsing the weather into the drawer for just that card.
- The EditTaskModal has a matching **"Hide weather on this card"** checkbox next to the forecast widget that sets the same flag.
- When `weather_hidden` is true, opening the drawer reveals a **"Show weather on this card"** button to clear the flag.
- The flag is stored in a `weather_hidden INTEGER` column on the tasks table (migration 015), syncing across devices.

**Weather notifications (REMOVED 2026-07-24 — weather folds into the digest's weather line; `weather_notifications_enabled`/`weather_notif_*` inert; `detectWeatherEvents()` survives for future digest enrichment). Historical:**
- `nice_day` — today is clear AND at least 2 of next 3 days are bad
- `bad_weekend` — any upcoming weekend day within 7 days is rainy/snowy/stormy
- `nice_window` — 2+ consecutive nice days coming after a bad day

Each event id (e.g. `weather:bad_weekend:2026-04-19:rain`) gets an 18-hour dedup TTL. No daily cap — multiple events in a day all notify. Delivered via push and/or email when `weather_notifications_enabled` is true. Respects quiet hours.

**Morning digest:** includes a weather summary line ("Today: ☀️ clear, 72°/48° · Tomorrow: 🌧️ rain, 55° · Sat: ⛈️ thunderstorm, 60°") when weather is configured.

**Settings:**
- `weather_enabled` — master toggle
- `weather_latitude`, `weather_longitude`, `weather_location_name`, `weather_timezone`
- `weather_notifications_enabled` — weather alerts master toggle
- `weather_notif_push`, `weather_notif_email` — per-channel toggles

**Graceful degradation:** If disabled or no location set, the server module is a complete no-op. Badge + What Now enrichment + digest line all skip silently.

**Known Limitations:**
- 7-day forecast window only (Open-Meteo supports longer but notifications focus on "this week")
- Forecast badges only render for `due_date` within the 7-day window
- AI-based "outdoor" detection relies on energy type + keyword hints — a task titled "paint the deck" gets the nice-day boost only if the AI marked it `physical` or `errand`, or if the prompt notices the word


### Gmail Integration (AI Email Scanner)
Connects to Gmail via OAuth and uses AI to automatically extract tasks and package tracking numbers from emails.

**OAuth:** Uses same Google Client ID/Secret as Google Calendar. Separate OAuth token with `gmail.readonly` scope stored as `gmail_tokens` in `app_data`.

**Server Endpoints** (in `server.js`):
| Endpoint | Purpose |
|---|---|
| `GET /api/gmail/auth-url` | Generate Gmail OAuth consent URL |
| `GET /api/gmail/callback` | OAuth callback — exchange code for tokens |
| `GET /api/gmail/status` | Connection status, processed count, last sync |
| `POST /api/gmail/disconnect` | Clear stored OAuth tokens |
| `POST /api/gmail/sync` | Trigger email scan (accepts `daysBack` param) |
| `POST /api/gmail/approve/:id` | Approve a pending Gmail-imported item |
| `POST /api/gmail/dismiss/:id` | Dismiss (delete) a pending Gmail-imported item |

**Scanning Logic** (`gmailSync.js`):
0. **Shipping notices first (BOOM-94).** `scanShipmentNotices()` searches the tabs the main scan skips (`shipmentNoticeQuery`: Updates, Promotions, Forums, Social, narrowed by shipping words) and looks only for tracking numbers: no AI, no tasks. It is its own function called ahead of the main scan, so the main scan's early returns cannot switch it off. A retailer's "your order shipped" lands in Updates, which is why its tracking number was never seen before.
1. Queries inbox (excluding promotions/social/updates/forums) for recent emails
2. Filters out already-processed messages via `gmail_processed` table
3. Fetches full message content, extracts plain text (HTML stripped)
4. **Phase 0 — obvious-junk pre-filter (free, no AI).** `isObviousJunk(subject, from)` short-circuits MFA / OTP / verification-code / sign-in-attempt / password-reset / "verify your email" / suspicious-activity / auto-reply / bounce subjects, plus common transactional sender shapes (`noreply@accounts.*`, `security-alerts@*`, `verify@*`). Match → mark `skipped` immediately. Saves AI tokens AND avoids the digit-regex misfiring on auth codes.
5. **Phase 1 — tracking-number extraction (free, instant)** on survivors (`server/trackingNumbers.js`, pure). Each hit carries `sure`: the email reads like a shipping notice AND the number passes its carrier's check digit (USPS, UPS, international post), has Amazon's prefix, or has its carrier named within 80 characters before it (FedEx, DHL, whose numbers are bare digits). A sure number is added outright (`gmail_pending: 0`); an unsure one waits in review. A later email naming a package already tracked is skipped; it used to send an accepted package back to review.
6. **Phase 2 — AI classifier** on the rest. Batched 10 at a time to Claude with a strict "default to skip" prompt: explicit ALWAYS-SKIP list (verification codes, password resets, sign-in alerts, receipts, marketing, social notifications, etc.) and a short ONLY-CREATE list (appointments with dates, bills due, documents to sign, returns, RSVPs, real human asks, government deadlines, medical follow-ups). Temperature pinned to 0 for deterministic, conservative output. Every result includes a required `reason` field — logged on every `[Gmail]` line so the user has visibility into classifications when tuning.
7. Creates tasks, and packages the AI found or the rules were unsure of, with `gmail_pending: 1` for review.
8. Broadcasts SSE update so all clients see new items immediately.

**Pending Review Flow:**
- Gmail-imported items have yellow left border + envelope badge on cards
- Expand a pending card to see "Keep" (approve) and "Dismiss" buttons
- Approved items become normal tasks/packages
- Pending items excluded from all notifications (client, email, push)

**Polling:** 5-minute server-side interval when `gmail_sync_enabled` is true (checks last 1 day of emails)

**Settings:**
- `gmail_sync_enabled` — auto-scan toggle
- `gmail_scan_days` — how many days back to scan (default: 7, configurable)
- `gmail_last_sync` — timestamp of last scan

**Database:** `gmail_processed` table tracks processed message IDs, `gmail_message_id` + `gmail_pending` columns on tasks and packages tables (migration 012)

**Implementation:** `gmailSync.js` (server), `src/api.js` (client API), Settings UI in `Settings.jsx`

**Known Limitations:**
- Requires Gmail API enabled in Google Cloud project (same project as GCal)
- No webhook support (polling only)
- AI analysis costs Anthropic API tokens (~10 emails per batch); the Phase 0 pre-filter and "skip" default cut this materially
- Email body truncated to 4000 chars for AI processing
- Only scans primary inbox (excludes promotions, social, updates, forums)
- Pending items still surface in the main task list with a yellow border + Keep/Dismiss buttons. Moving them out into a dedicated Suggestions inbox surface is a separate (parked) UX change.

### Knowledge Base (Notion-backed long-term reference)
Personal knowledge store Quokka can search. Where things are kept, how-tos, decisions and reasoning, people and their context. Lives as a Notion database the user owns; Boomerang keeps a server-side metadata cache for instant search.

**Storage.** New Notion database auto-created on first use under the user's existing `notion_sync_parent_id`. Properties: **Name** (title), **Type** (select: Location / How-to / Decision / Person), **Tags** (multi-select, freeform), **Related tasks** (rich_text, comma-separated task IDs), **Confidence** (select: Certain / Fuzzy). Body is markdown-ish (#, ##, -, - [ ]).

**Local cache.** `knowledge_index` table (migration 030) holds title / type / tags / ≤200-char summary / Notion URL / last-edited timestamp / archived flag. Background refresh every 5 min reconciles deletions made in Notion. Full body fetched on demand. Settings: `notion_knowledge_db_id`, `notion_knowledge_db_url`, `notion_knowledge_last_sync`.

**Task ↔ knowledge links.** `knowledge_page_ids_json` column on tasks (migration 030, JSON array of Notion page IDs). EditTaskModal "Linked knowledge" chip section above Manage. Mirrored on the Notion side via the "Related tasks" property so the relationship is visible from both directions.

**Capture model.** Auto-write — when the user tells Quokka "remember X is in the basement", `create_knowledge` runs inline during the chat turn (no plan-confirm). Edits and deletes go through the standard staged-plan + LIFO compensation flow because those touch pre-existing user data. Quokka is instructed to `search_knowledge` first and ask the user before creating a duplicate.

**Server endpoints (in `server.js`):**
| Endpoint | Purpose |
|---|---|
| `GET /api/knowledge/status` | Config status + last-sync timestamp |
| `POST /api/knowledge/setup` | Auto-create the Notion database, seed the local index |
| `GET /api/knowledge?q=&type=&limit=` | Search/filter/list cached items |
| `GET /api/knowledge/:id` | Cached metadata + on-demand body fetch |
| `POST /api/knowledge/refresh` | Force re-pull from Notion |

**Quokka tools (9):** `search_knowledge`, `get_knowledge`, `refresh_knowledge_index`, `list_knowledge` (read-only); `create_knowledge`, `update_knowledge`, `delete_knowledge`, `link_knowledge_to_task`, `unlink_knowledge_from_task` (staged with rollback). All gated behind `deps.knowledgeDbConfigured` — error tells the user to run setup before tools fire.

**Entry points.**
- **Quokka** (primary) — natural language. "What brand of cat food do I buy?", "Remember the Christmas decorations are in the attic crawlspace."
- **⋯ menu → Knowledge** — opens Quokka with a seeded "What's in my knowledge base?" draft in the input. User can hit send as-is or refine.
- **EditTaskModal** — Linked knowledge chip section for direct view/unlink + a search picker.
- **Settings → Integrations → Notion → Knowledge Base** — one-shot setup + Sync now button.

**Known limitations:**
- Body restore is best-effort on `update_knowledge` rollback — Notion's PATCH-children replaces blocks, so the full pre-update body would be needed for exact restore. Property restores (title/type/tags) work cleanly.
- External delete final per existing adviser policy — `delete_knowledge` archives in Notion (recoverable from Trash for 30 days); local rollback can only re-insert the cache row.
- Keyword search only (title/tags/summary). Semantic search across full bodies not wired.
- 5-minute refresh cadence — if the user adds an item in Notion directly and immediately asks Quokka, they need to tap "Sync now" or have Quokka call `refresh_knowledge_index`.


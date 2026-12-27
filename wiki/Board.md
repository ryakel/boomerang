# The board

The board is the main screen in the new direction ([Product Context](Product-Context.md) → "Direction from 2026-12-27", D026). Every row is one thing and says whose move it is. This page covers the first piece (BOOM-79, 2026-12-27).

## Where it shows

**The dev app only.** Production keeps Today.

- `src/kept/boardGate.js` decides. It asks the server it is talking to (`/api/health` → `isDev`) and remembers the answer on the device, so the next launch opens on the right screen even offline.
- `BOARD_IN_PRODUCTION` in that file is `false`. Turning the board on in production is a one-line change that needs the owner's approval and a commit of its own.
- While the board is new, **Old Today screen** at the bottom of the board opens Today, and **Back to the board** returns.

## What is on it

The board adds no data of its own. It sorts what the Today model already decided.

| Section | What lands there |
|---|---|
| **Your move** | What Today calls "needs attention" (due today, a reminder that has rung, kept on Today, picked for today, critical), today's checklists as one row each that folds open, loop tasks that are due, and one next step for each project switched on for Today. |
| **Ready for you to review** | Things found in email or Notion that are not on the list until kept. Keep or dismiss in place. |
| **Waiting on someone else** | Every task marked waiting, longest wait first. A week or more adds "maybe check in". |
| **Suggested** | Today's one "worth doing next" pick, and one row for everything that slipped past its date. |
| Coming up / Tomorrow / Later this week | The same clock rows Today shows. |
| Quiet lines | Checklists from earlier, last night's items to sort, packages on the way. |

The week's priorities and the Friday review sit above the sections, unchanged from Today.

A project shows **one** step. The row is the step; **Plan** opens the whole project. Ticking the step brings up the next one. A project with no step ready says so.

## Rules

- **It is built on the Today model, never beside it.** `MainBoard.jsx` makes the same `buildTodayModel` call Today and Tasks make and hands the result to `buildBoard` (`src/boardModel.js`, pure). A rule about what needs attention changes in `todayModel.js` and nowhere else.
- **A thing appears once.** A waiting task with a date is a waiting row and is left out of the clock rows.
- **Waiting on someone never counts as the owner's move**, and never stops the board saying "Nothing needs you".
- **Limits are counts, not cut-offs.** Rows past a section's limit sit behind one "more" row.
- No score, streak, goal or badge. A slipped thing is "undecided", never "late".

## Not in this piece

- **"I'm working on"**: nothing runs in the background yet, so there is no such section.
- **A page per thing** with its own conversation. A row still opens the task editor.
- The assistant preparing work, its messages, the new loops, and the outside feeds. Each gets its own ticket.
- The tabs are unchanged apart from the first one reading **Board**.

## Files and tests

| File | What it holds |
|---|---|
| `src/boardModel.js` | The sorting rules. Pure. |
| `src/kept/MainBoard.jsx`, `src/kept/mainBoard.css` | The screen. Styles sit on the Kept 2.0 rows in `today2.css`. |
| `src/kept/boardGate.js` | Where the board shows. |
| `src/kept/KeptShell.jsx` | Picks the board or Today for the first tab. |
| `scripts/boardModel.test.mjs` | The rules (in `npm test`). |
| `scripts/boardBrowser.test.mjs` | The real shell in a browser: production-shaped server keeps Today, dev-shaped shows the board, sorting, ticking, keeping, folding, layout (`npm run test:board:browser`). |

`src/kept/BoardView.jsx` and the `.bm-board` styles are a different thing: the desktop Tasks screen's status columns. The main board is `MainBoard` / `.bm-mainboard` so the two never collide. The app loads every stylesheet at once, so a shared class name lays the phone screen out sideways.

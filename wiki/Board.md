# The board

The board is the main screen in the new direction ([Product Context](Product-Context.md) → "Direction from 2026-12-27", D026). Every row is one thing and says whose move it is. This page covers the first piece (BOOM-79, 2026-12-27) and its move to every app (BOOM-81).

## Where it shows

**One tap from the home screen since BOOM-82 (2026-12-28).** The phone app now opens on [the home screen](Home-Screen.md). **Go to → Board** switches a phone to the board and it stays there; **New home screen** at the bottom of the board switches back. The rest of this section is how the board got here.

**Everywhere, as the first tab** (BOOM-81, 2026-12-27). The first piece shipped on the dev app only, behind a gate that asked the server whether it was a dev server. The owner's answer to that caution: "Why are you protecting an app I'm basically not using?" The dev app holds sample data, so the board could only be judged on the production app. The gate is gone.

**Old Today screen** at the bottom of the board opens Today, and **Back to the board** returns. That choice lasts until the app is reopened.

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
- The board is a place in **Go to** (BOOM-84 removed the tab bar). Its surface id is still `today`, which the widget's tap and the shell's default use.

## Files and tests

| File | What it holds |
|---|---|
| `src/boardModel.js` | The sorting rules. Pure. |
| `src/kept/MainBoard.jsx`, `src/kept/mainBoard.css` | The screen. Styles sit on the Kept 2.0 rows in `today2.css`. |
| `src/kept/KeptShell.jsx` | Shows the board on the first tab, or Today after **Old Today screen**. |
| `scripts/boardModel.test.mjs` | The rules (in `npm test`). |
| `scripts/boardBrowser.test.mjs` | The real shell in a browser: the board opens on a production-shaped server and with no server at all, plus sorting, ticking, keeping, folding, layout (`npm run test:board:browser`). |

On desktop the board is a place in the sidebar and **Old Today screen** works the same way (BOOM-85).

`src/kept/BoardView.jsx` and the `.bm-board` styles are a different thing: the desktop Tasks screen's status columns. The main board is `MainBoard` / `.bm-mainboard` so the two never collide. The app loads every stylesheet at once, so a shared class name lays the phone screen out sideways.

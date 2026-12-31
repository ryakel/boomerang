# The home screen

The home screen is what the phone app opens on (BOOM-82, 2026-12-28). It shows one thing at a time, with the rest of the play one tap out. It replaces [the board](Board.md) as the first screen; the board is still there, one tap away.

It came from a redesign conversation. A restyle of the board was turned down by the owner as "same walls and a new coat of paint". A second drawing changed the structure, and his answer was "Nah that looks better. Use the actual logos and stuff though". This page covers the first piece built from that drawing.

## What is on it

| Part | What it is |
|---|---|
| The line at the top | The date, then one sentence: how many things need you. "Nothing needs you." when none do. |
| The deck | One card in front, up to two more showing behind it. Each card is one thing that needs you. |
| Moving without you | A row of tiles: what is waiting on others, what is dated this week, a checklist from earlier today that went unanswered, packages, anything set aside. |
| Everything | One tap from the row above. All of it, as shelves by whose move it is, then the week's priorities. |
| The line at the bottom | A button that opens every place the tabs used to reach, and the way to throw something in. |

The glow behind the top of the screen is warm while something needs you and cool when nothing does.

## What becomes a card, and in what order

The rules live in `src/nowModel.js`, tested in `scripts/nowModel.test.mjs`. The home screen is built on the board (`src/boardModel.js`), which is built on the Today model, so a rule about what needs attention still changes in `src/todayModel.js` alone.

1. **Your move**: tasks that need you today, loops that are due, checklists, and the ready step of a pinned project.
2. **For you to review**: things found in email or Notion that are not on the list yet.
3. **Waiting on someone else**, only once a wait has run long enough to be worth a check-in. A shorter wait is a tile under *Moving without you*.
4. **Worth a look**: the one suggestion the Today model makes, and the pile that slipped past its dates.

A thing is in the deck once.

## What a card shows

| Kind | What is on it | Left button | Right button |
|---|---|---|---|
| Task | Why it is here, how long it takes, its first step, its note, how long it has been on the list | Not now | Done |
| Loop | That it comes round, and whether it is from an earlier day | Not now | Done |
| Checklist | "Did you remember?", then what is still open, each with its own tick. No count of what is left | Not now | Yes, all of it |
| Project | The ready step as the title, then the whole plan with that step marked | Not now | Done (finishes the step) |
| Found for you | Where it was found | Dismiss | Keep |
| Long wait | How long it has been out | Keep waiting | Done |
| Suggestion | Why now, and what it fits before | Not now | Done |
| Slipped pile | The first few titles | Not now | Look them over |

**Open** on each card goes to the thing itself. Swiping a card right does what its right button does. Swiping left is Not now.

## A checklist is a question

The owner, on seeing a daily checklist drawn as "2 left of 5" with "Open the list": "I thought we weren't keeping step by step task flows and instead doing something more aligned with a list of 'did you remember'" (BOOM-89, 2026-12-30). On this screen a checklist is now a question, not a run of steps.

- The card is tagged **Did you remember?** and lists what is still open, in the order the loop lists it. Five or more sit in two columns so the whole list is in view.
- **Yes, all of it** answers the list in one tap and the card leaves. A right swipe does the same, so it can be taken back: **Undo** under the deck reopens exactly the items that tap finished and takes the day's credit off again. One item can still be ticked on its own. **Open** goes to the loop.
- **A list is asked about on its own day and not again.** Yesterday's list is not a card, not a tile and not in Everything, and this screen has no "Last night" catch-up. A list from earlier today that went unanswered is one quiet tile under *Moving without you*.
- Nothing is closed underneath. Items that were never answered are still open tasks, and the loop's own page, the board and the older Today screen still show them. Whether an unanswered list should close itself at the end of its day is a change to how loops work, and is the owner's to decide.

One tap never loops the one-item completion. That handler decides whether an item was the last of its cycle from the task list of the current render, so in a loop every item sees its siblings still open and the day is never credited. `src/completeMany.js` plans the whole tap: which items to finish, which loop cycles that clears (once each), and which linked cards to move.

## Not now

Not now sets the card aside **on this phone, until tomorrow**. It never touches the task: the task stays due, stays in Everything, and is back in the deck the next morning. It is never a completion and never a new date. **Undo** appears under the deck, and Everything has a button that brings every set-aside card back.

It is stored in `localStorage` under `boom_now_thrown` as today's date and a list of ids. It is cosmetic, like the Today screen's own "Not now", so it does not sync.

The one exception is the suggestion card. Its Not now uses the Today model's existing rule (`useNotNow`), which does sync, so the next suggestion can take its place.

## How a card moves

A card is one element from the moment it is dealt to the moment it is gone (BOOM-83). The first version drew a leaving card from a second list, so it was rebuilt already at its end state and simply vanished.

- **Done** sends it off to the right; **Not now** throws it up and left in an arc. Both start from wherever the card is, so a swipe carries on from the finger.
- While you drag, the cards behind come forward by the same amount. Past about a quarter of the card's width, or on a quick flick, it goes. Short of that it settles back.
- Each card leaves on its own, so a second tap lands on the next card without waiting.
- With Reduce Motion on, cards change places without the flight.

## The Throw sheet

Opened from the phone app, the Throw sheet wears this screen's look: a card that floats clear of the edges, the text as the main thing on it, Task | Reminder | Note as one control, and a coral send button carrying the Throw mark. What it does is unchanged (`src/kept/ThrowSheet.jsx` with `skin="now"`). The desktop dialog keeps its own look.

## Getting to everything else

The bottom line is on every phone screen (BOOM-84); the tab bar and the More screen are gone. Its grid button opens **Go to**: Home, Tasks, Loops, Lists, Notebook, Projects, Packages, Reminders, Flight log, Activity, Board, Settings (`src/kept/now/places.js`). The place you are on is marked. Every other screen also has the top bar, whose wordmark returns here; Quokka and the bell live there.

**Board** switches this phone to the board, and it stays there (`boom_home_screen` in `localStorage`). **New home screen** at the bottom of the board switches back.

## On desktop

The desktop layout opens on this screen too (BOOM-85): the same deck, rail and Everything in a centred column. The sidebar carries the wordmark, Quokka and the bell, so the screen's own top bar keeps only its way back from Everything. The sidebar is the same list of places as Go to (`src/kept/now/places.js`), so a place has one name everywhere. A browser switched to the board opens on the board next time, under the same `boom_home_screen` key.

## How it looks

A neutral background, white cards, the Geist typeface, the app's real mark and wordmark, and its own icon set. This started as the home screen's own look and is now the whole app's (BOOM-84): the `--bn-` tokens are set app-wide in `src/kept/palette.css`, and `src/kept/look.css` gives every older control the same treatment. This screen's own classes still start `bn-`.

## Not built yet

- A page for each thing with its own conversation.
- The bottom line understanding a typed sentence. Today it opens the same Throw sheet the Throw button does.
- The assistant working in the background, and written nudges on a long wait.
- The new look on the other screens.

## Checked

`scripts/nowBrowser.test.mjs` runs it in a real browser inside the real phone shell with every stylesheet loaded: it opens on any server and with none, every card kind does what its buttons say, a swipe completes, Not now leaves the task untouched and undoes, Everything and Go to reach everything, the Throw sheet wears the new look and still throws, and nothing scrolls sideways. One check runs with motion on and watches a card frame by frame as it leaves. Not seen on an iPhone at the time of writing.

## It agrees with the widget (BOOM-96)

Whatever the widget counts as on Today is on this screen: as a card, on a shelf under Everything, or as one of the "Also yours" tasks past the first three. `scripts/loopCredit.test.mjs` builds many made-up days and fails if that stops being true. A loop task whose loop is already marked done for it is closed by the spawn pass (`src/loopCredit.js`), not hidden, so neither side lists it and the loop makes its next task when due.

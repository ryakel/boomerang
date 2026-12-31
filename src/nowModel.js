// The home screen (BOOM-82): one thing at a time, the whole play one tap out.
// Pure: the board and the Today model in, a deck, a rail and shelves out. No
// storage, no network, no React. src/kept/now/NowHome.jsx draws what this
// returns.
//
// It is built ON the board (src/boardModel.js), which is built on the Today
// model, so a rule about what needs attention still changes in todayModel.js
// alone. This file decides three things and nothing else:
//
//   deck     the things that need the owner, in order, one card each
//   rail     what is moving without him, one tile per kind
//   shelves  all of it, by whose move it is
//
// Nothing here ranks, scores or invents urgency. A thing is in the deck once.
import { SIZE_MINUTES } from './todayModel.js'

const WORDS = ['Nothing', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things', 'Six things',
  'Seven things', 'Eight things', 'Nine things', 'Ten things']

// "Four things need you." The count is what is in the deck, said in words.
export function nowHeadline(count) {
  const lead = WORDS[count] ?? `${count} things`
  return { lead: `${lead} ${count === 1 || count === 0 ? 'needs' : 'need'}`, tail: ' you.' }
}

// ── Not now (per device, per day) ──────────────────────────────────────────
// Throwing a card to tomorrow never touches the task: it stays due, stays in
// Everything, and is back in the deck the next morning. Same lifetime as the
// Today screen's own "Not now".
export function recordThrown(state, todayKey, id) {
  const ids = state && state.date === todayKey && Array.isArray(state.ids) ? state.ids : []
  return { date: todayKey, ids: ids.includes(id) ? ids : [...ids, id] }
}
export function thrownToday(state, todayKey) {
  return new Set(state && state.date === todayKey && Array.isArray(state.ids) ? state.ids : [])
}

const time = (v) => { const n = v == null ? NaN : new Date(v).getTime(); return Number.isFinite(n) ? n : 0 }

// A project's whole plan, in the order it reads: what is done, the step that
// is ready now, then what comes after. Cancelled steps are not part of it.
export function playOf(project, step, tasks = []) {
  const kids = tasks.filter(t => t.parent_id === project.id && t.status !== 'cancelled')
  const done = kids.filter(t => t.status === 'done').sort((a, b) => time(a.completed_at) - time(b.completed_at) || String(a.id).localeCompare(String(b.id)))
  const open = kids.filter(t => t.status !== 'done' && t.id !== step?.id).sort((a, b) => time(a.created_at) - time(b.created_at) || String(a.id).localeCompare(String(b.id)))
  const steps = [
    ...done.map(t => ({ id: t.id, title: t.title, state: 'done' })),
    ...(step ? [{ id: step.id, title: step.title, state: 'now' }] : []),
    ...open.map(t => ({ id: t.id, title: t.title, state: 'open' })),
  ]
  return { steps, index: step ? done.length + 1 : null, total: steps.length }
}

// A checklist reads in the order its loop lists it, whatever order the tasks
// arrived in.
const inOrder = (c) => {
  const at = new Map((c.routine.members || []).map((m, i) => [m.title, i]))
  const place = (t) => at.get(t.title) ?? Number.MAX_SAFE_INTEGER
  return { ...c, open: [...c.open].sort((a, b) => place(a) - place(b)) }
}

const sourceOf = (t) => (t.gmail_message_id ? 'email' : t.notion_page_id ? 'notion' : 'import')

export function buildNow({ board, today, tasks = [], thrown = new Set() } = {}) {
  if (!board || !today) return null

  const cards = []
  for (const r of board.yours) {
    if (r.kind === 'task') cards.push({ id: r.id, lane: 'yours', kind: 'task', task: r.task, reason: r.reason, minutes: SIZE_MINUTES[r.task.size] ?? null })
    else if (r.kind === 'loop') cards.push({ id: r.id, lane: 'yours', kind: 'loop', task: r.task, routine: r.routine, overdueDays: r.overdueDays, held: r.held || null })
    else if (r.kind === 'checklist') cards.push({ id: r.id, lane: 'yours', kind: 'checklist', checklist: inOrder(r.checklist) })
    else cards.push({ id: r.id, lane: 'yours', kind: 'project', project: r.project, step: r.step, stepAbove: r.stepAbove, play: playOf(r.project, r.step, tasks) })
  }
  for (const r of [...board.ready, ...board.readyRest]) cards.push({ id: r.id, lane: 'review', kind: 'proposal', task: r.task, source: sourceOf(r.task) })
  // A wait only asks for the owner once it has run long enough to be worth a
  // check-in. Shorter waits are moving without him.
  const waiting = [...board.theirs, ...board.theirsRest]
  for (const r of waiting) if (r.checkIn) cards.push({ id: r.id, lane: 'waiting', kind: 'waiting', task: r.task, days: r.days })
  for (const r of board.suggested) {
    if (r.kind === 'next') cards.push({ id: r.id, lane: 'idea', kind: 'next', task: r.task, next: r.next })
    else cards.push({ id: 'slipped', lane: 'idea', kind: 'slipped', count: r.count, items: r.items })
  }

  const deck = cards.filter(c => !thrown.has(c.id))
  const thrownCards = cards.filter(c => thrown.has(c.id))
  const inDeck = new Set(deck.map(c => c.id))

  // ── Moving without you ──────────────────────────────────────────────────
  const rail = []
  const quietWaits = waiting.filter(r => !inDeck.has(r.id))
  if (quietWaits.length > 0) rail.push({ kind: 'waiting', count: quietWaits.length, longest: quietWaits[0].days })
  const groups = [board.coming, board.tomorrow, board.upcoming].filter(g => g && g.items.length > 0)
  const dated = groups.flatMap(g => g.items)
  if (dated.length > 0) rail.push({ kind: 'week', count: dated.length, first: dated[0] })
  // A checklist is asked about on its own day and not again (BOOM-89). One
  // from earlier today that went unanswered is a quiet tile; one from an
  // earlier day is not on this screen at all, and neither is the "Last night"
  // catch-up. The owner: walking in and ticking off yesterday every morning
  // is the thing to stop. Nothing is closed or changed underneath; the board
  // and the loop's own page still show them.
  for (const c of board.quiet.checklists) {
    if (c.due === today.todayKey) rail.push({ kind: 'checklist', id: `${c.routine.id}|${c.due}`, checklist: inOrder(c) })
  }
  if (board.quiet.packages > 0) rail.push({ kind: 'packages', count: board.quiet.packages })
  if (board.yoursOverflow > 0) rail.push({ kind: 'overflow', count: board.yoursOverflow })
  if (thrownCards.length > 0) rail.push({ kind: 'thrown', count: thrownCards.length })

  // ── Everything: all of it, by whose move it is ──────────────────────────
  const mark = (c) => ({ ...c, thrown: thrown.has(c.id) })
  const shelves = [
    { lane: 'yours', items: cards.filter(c => c.lane === 'yours').map(mark), more: board.yoursOverflow },
    { lane: 'review', items: cards.filter(c => c.lane === 'review').map(mark), more: 0 },
    { lane: 'waiting', items: waiting.map(r => ({ id: r.id, lane: 'waiting', kind: 'waiting', task: r.task, days: r.days, thrown: thrown.has(r.id) })), more: 0 },
    { lane: 'idea', items: cards.filter(c => c.lane === 'idea').map(mark), more: 0 },
  ].filter(s => s.items.length > 0 || s.more > 0)

  return {
    deck, rail, shelves, groups,
    headline: nowHeadline(deck.length),
    // Nothing in the deck: the screen turns calm, whatever is still moving.
    clear: deck.length === 0,
  }
}

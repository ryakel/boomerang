// The home screen's rules (src/nowModel.js, BOOM-82). It turns the board into
// a deck of things that need the owner, a rail of what is moving without him,
// and shelves holding all of it. These check outcomes: what becomes a card,
// in what order, and what "not now" does and does not touch.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTodayModel, WAITING_CHECKIN_DAYS } from '../src/todayModel.js'
import { buildBoard } from '../src/boardModel.js'
import { buildNow, nowHeadline, playOf, recordThrown, thrownToday } from '../src/nowModel.js'
import { planCompleteMany } from '../src/completeMany.js'

// Tue Nov 10 2026, local time.
const at = (h, m = 0, d = 10) => new Date(2026, 10, d, h, m)
const iso = (h, m = 0, d = 10) => at(h, m, d).toISOString()
const TODAY = '2026-11-10'

let n = 0
const task = (o = {}) => ({ id: `t${++n}`, title: `Task ${n}`, status: 'not_started', created_at: iso(8, 0, 1), last_touched: iso(8, 0, 1), ...o })
// lastNightHidden: true is what the screen itself passes (NowHome.jsx).
const home = ({ tasks = [], routines = [], packages = [], thrown, now = at(9, 0), lastNightHidden = true } = {}) => {
  const today = buildTodayModel({ tasks, routines, settings: {}, now, lastNightHidden })
  const board = buildBoard({ today, tasks, packages })
  return buildNow({ board, today, tasks, thrown })
}

test('without a board there is no home', () => {
  assert.equal(buildNow({}), null)
})

test('the headline says how many things need you, in words', () => {
  assert.deepEqual(nowHeadline(0), { lead: 'Nothing needs', tail: ' you.' })
  assert.deepEqual(nowHeadline(1), { lead: 'One thing needs', tail: ' you.' })
  assert.deepEqual(nowHeadline(4), { lead: 'Four things need', tail: ' you.' })
  assert.equal(nowHeadline(23).lead, '23 things need')
})

test('a task due today is the first card, with how long it takes', () => {
  const due = task({ due_date: TODAY, size: 'S' })
  const h = home({ tasks: [due] })
  assert.equal(h.deck.length, 1)
  assert.deepEqual([h.deck[0].kind, h.deck[0].lane, h.deck[0].id, h.deck[0].minutes], ['task', 'yours', due.id, 30])
  assert.equal(h.headline.lead, 'One thing needs')
  assert.equal(h.clear, false)
})

test('the deck runs yours, then things to keep or dismiss, then long waits', () => {
  const due = task({ due_date: TODAY })
  const found = task({ gmail_pending: true, gmail_message_id: 'm1' })
  const longWait = task({ status: 'waiting', waiting_at: iso(9, 0, 10 - WAITING_CHECKIN_DAYS - 3) })
  const h = home({ tasks: [longWait, found, due] })
  assert.deepEqual(h.deck.map(c => [c.kind, c.id]), [['task', due.id], ['proposal', found.id], ['waiting', longWait.id]])
  assert.equal(h.deck[1].source, 'email')
  assert.equal(h.deck[2].days, WAITING_CHECKIN_DAYS + 3)
})

test('a short wait is not a card: it is moving without you', () => {
  const shortWait = task({ status: 'waiting', waiting_at: iso(9, 0, 9) })
  const h = home({ tasks: [shortWait] })
  assert.equal(h.deck.length, 0)
  assert.equal(h.clear, true)
  assert.deepEqual(h.rail, [{ kind: 'waiting', count: 1, longest: 1 }])
  // It is still on the shelves.
  assert.deepEqual(h.shelves.map(s => [s.lane, s.items.map(i => i.id)]), [['waiting', [shortWait.id]]])
})

test('a thing is in the deck once', () => {
  const project = task({ status: 'project', pinned_to_today: true })
  const step = task({ parent_id: project.id, child_visibility: 'active', due_date: TODAY })
  const h = home({ tasks: [project, step] })
  const ids = h.deck.flatMap(c => c.kind === 'project' ? [c.step?.id].filter(Boolean) : [c.id])
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.filter(id => id === step.id).length, 1)
})

test('a project card carries its whole plan with the ready step marked', () => {
  const project = task({ status: 'project', pinned_to_today: true, title: 'Gallery wall' })
  const done = task({ parent_id: project.id, child_visibility: 'active', status: 'done', completed_at: iso(8, 0, 8), title: 'Pick the frames' })
  const ready = task({ parent_id: project.id, child_visibility: 'active', created_at: iso(8, 0, 2), title: 'Measure the wall' })
  const later = task({ parent_id: project.id, child_visibility: 'active', created_at: iso(8, 0, 3), title: 'Order the prints' })
  const dropped = task({ parent_id: project.id, child_visibility: 'active', status: 'cancelled', title: 'Paint first' })
  // The board takes the first open step in list order as the ready one.
  const h = home({ tasks: [project, ready, later, done, dropped] })
  const card = h.deck.find(c => c.kind === 'project')
  assert.equal(card.step.id, ready.id)
  assert.deepEqual(card.play.steps.map(s => [s.title, s.state]), [['Pick the frames', 'done'], ['Measure the wall', 'now'], ['Order the prints', 'open']])
  assert.deepEqual([card.play.index, card.play.total], [2, 3])
})

test('a project with no step ready still has a play to show', () => {
  const project = task({ status: 'project' })
  const play = playOf(project, null, [task({ parent_id: project.id, status: 'done', completed_at: iso(8) })])
  assert.deepEqual([play.index, play.total, play.steps[0].state], [null, 1, 'done'])
})

test('not now takes a card out of the deck for the day and touches nothing else', () => {
  const a = task({ due_date: TODAY }), b = task({ due_date: TODAY })
  const tasks = [a, b]
  const before = JSON.stringify(tasks)
  const state = recordThrown(null, TODAY, a.id)
  const h = home({ tasks, thrown: thrownToday(state, TODAY) })
  assert.deepEqual(h.deck.map(c => c.id), [b.id])
  assert.equal(h.headline.lead, 'One thing needs')
  assert.deepEqual(h.rail.at(-1), { kind: 'thrown', count: 1 })
  // Still on the shelves, marked.
  assert.deepEqual(h.shelves[0].items.map(i => [i.id, i.thrown]), [[a.id, true], [b.id, false]])
  assert.equal(JSON.stringify(tasks), before)
})

test('not now is for today only', () => {
  const state = recordThrown(recordThrown(null, TODAY, 'a'), TODAY, 'a')
  assert.deepEqual(state, { date: TODAY, ids: ['a'] })
  assert.deepEqual([...thrownToday(state, TODAY)], ['a'])
  assert.deepEqual([...thrownToday(state, '2026-11-11')], [])
  // A new day starts a new list.
  assert.deepEqual(recordThrown(state, '2026-11-11', 'b'), { date: '2026-11-11', ids: ['b'] })
  assert.deepEqual([...thrownToday(null, TODAY)], [])
})

test('throwing every card leaves a calm screen that still says what moved', () => {
  const a = task({ due_date: TODAY })
  const h = home({ tasks: [a], thrown: new Set([a.id]) })
  assert.equal(h.clear, true)
  assert.equal(h.headline.lead, 'Nothing needs')
  assert.deepEqual(h.rail, [{ kind: 'thrown', count: 1 }])
})

test('packages and dated things ride the rail, never the deck', () => {
  // In the evening nothing is suggested, so a task dated later this week
  // can only be on the rail.
  const soon = task({ due_date: '2026-11-12' })
  const h = home({ tasks: [soon], now: at(21, 0), packages: [{ id: 'p', status: 'in_transit' }, { id: 'q', status: 'delivered' }] })
  assert.equal(h.deck.length, 0)
  assert.deepEqual(h.rail.map(r => [r.kind, r.count]), [['week', 1], ['packages', 1]])
  assert.equal(h.groups.flatMap(g => g.items).length, 1)
})

// ── A checklist is asked about, not walked through (BOOM-89) ───────────────
const MORNING = { id: 'rm', title: 'Morning', members: ['a', 'b', 'c'], trigger_time: '07:00', cadence: 'daily' }
const member = (o = {}) => task({ routine_id: 'rm', due_date: TODAY, ...o })
// A member caught lately keeps the list from reading as abandoned.
const caught = (o = {}) => member({ status: 'done', completed_at: iso(7, 30), ...o })

test('a checklist in its window is one card carrying what is still open', () => {
  const tasks = [member({ title: 'Bins' }), member({ title: 'Plants' }), caught({ title: 'Cat' })]
  const h = home({ tasks, routines: [MORNING], now: at(8, 0) })
  const card = h.deck.find(c => c.kind === 'checklist')
  assert.ok(card, 'the list is a card')
  assert.deepEqual(card.checklist.open.map(t => t.title), ['Bins', 'Plants'])
  assert.equal(h.deck.filter(c => c.kind === 'checklist').length, 1)
})

test('an unanswered list from earlier today is a quiet tile, not a card', () => {
  const tasks = [member({ title: 'Bins' }), caught({ title: 'Cat' })]
  const h = home({ tasks, routines: [MORNING], now: at(15, 0) })
  assert.equal(h.deck.some(c => c.kind === 'checklist'), false)
  assert.equal(h.rail.filter(r => r.kind === 'checklist').length, 1)
})

test("yesterday's list does not come back the next morning", () => {
  const tasks = [
    member({ title: 'Bins', due_date: '2026-11-09' }), member({ title: 'Plants', due_date: '2026-11-09' }),
    caught({ title: 'Cat', due_date: '2026-11-09', completed_at: iso(7, 30, 9) }),
  ]
  for (const lastNightHidden of [true, false]) {
    const h = home({ tasks, routines: [MORNING], now: at(8, 0), lastNightHidden })
    assert.equal(h.deck.some(c => c.kind === 'checklist'), false, 'not a card')
    assert.equal(h.rail.some(r => r.kind === 'checklist'), false, 'not a tile')
    assert.equal(h.rail.some(r => r.kind === 'lastNight'), false, 'and no catch-up for last night')
    assert.equal(h.shelves.some(s => s.items.some(i => i.kind === 'checklist')), false, 'nor in Everything')
  }
})

test('answering a whole list in one tap credits that day once', () => {
  const tasks = [member({ id: 'a' }), member({ id: 'b' }), caught({ id: 'c' })]
  const plan = planCompleteMany(['a', 'b'], tasks, [MORNING])
  assert.deepEqual(plan.taskIds, ['a', 'b'])
  assert.deepEqual(plan.routineIds, ['rm'])
})

test('answering part of a list finishes those items and credits nothing', () => {
  const tasks = [member({ id: 'a' }), member({ id: 'b' }), member({ id: 'c' })]
  const plan = planCompleteMany(['a', 'b'], tasks, [MORNING])
  assert.deepEqual(plan.taskIds, ['a', 'b'])
  assert.deepEqual(plan.routineIds, [])
})

test('one tap never finishes something twice, and tells Trello what moved', () => {
  const tasks = [caught({ id: 'a' }), member({ id: 'b', trello_card_id: 'card' }), task({ id: 'x' })]
  const plan = planCompleteMany(['a', 'b', 'gone'], tasks, [MORNING])
  assert.deepEqual(plan.taskIds, ['b'])
  assert.deepEqual(plan.routineIds, ['rm'])
  assert.deepEqual(plan.trello.map(t => t.id), ['b'])
})

test('a plain loop answered with others is credited once per cycle', () => {
  const tasks = [task({ id: 'p', routine_id: 'r1', due_date: TODAY }), task({ id: 'q', routine_id: 'r1', due_date: TODAY })]
  const plan = planCompleteMany(['p', 'q'], tasks, [{ id: 'r1', title: 'Meds', cadence: 'daily' }])
  assert.deepEqual(plan.routineIds, ['r1'])
})

test('a checklist reads in the order its loop lists it', () => {
  const loop = { ...MORNING, members: [{ title: 'Bins' }, { title: 'Plants' }, { title: 'Cat' }] }
  const tasks = [member({ title: 'Cat' }), member({ title: 'Plants' }), member({ title: 'Bins' }), caught({ title: 'Other' })]
  const h = home({ tasks, routines: [loop], now: at(8, 0) })
  assert.deepEqual(h.deck.find(c => c.kind === 'checklist').checklist.open.map(t => t.title), ['Bins', 'Plants', 'Cat'])
})

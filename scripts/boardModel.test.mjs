// The board (src/boardModel.js, BOOM-79). It sorts what the Today model
// already decided into whose move each thing is. These check outcomes: where
// a thing lands, that it lands once, and what stays quiet.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTodayModel, WAITING_CHECKIN_DAYS } from '../src/todayModel.js'
import { buildBoard, boardSubtitle, inTransit, READY_LIMIT, THEIRS_LIMIT } from '../src/boardModel.js'

// Tue Nov 10 2026, local time.
const at = (h, m = 0, d = 10) => new Date(2026, 10, d, h, m)
const iso = (h, m = 0, d = 10) => at(h, m, d).toISOString()
const TODAY = '2026-11-10'

let n = 0
const task = (o = {}) => ({ id: `t${++n}`, title: `Task ${n}`, status: 'not_started', created_at: iso(8, 0, 1), last_touched: iso(8, 0, 1), ...o })
const board = ({ tasks = [], routines = [], packages = [], now = at(9, 0), ...rest } = {}) => {
  const today = buildTodayModel({ tasks, routines, settings: {}, now, ...rest })
  return buildBoard({ today, tasks, packages })
}
const everyId = (b) => [
  ...b.yours.flatMap(r => r.kind === 'checklist' ? r.checklist.open.map(t => t.id) : r.kind === 'project' ? [r.id, r.step?.id].filter(Boolean) : [r.id]),
  ...b.ready.map(r => r.id), ...b.readyRest.map(r => r.id), ...b.theirs.map(r => r.id), ...b.theirsRest.map(r => r.id),
  ...b.suggested.flatMap(r => r.kind === 'slipped' ? r.items.map(s => s.task.id) : [r.id]),
]

test('with no Today model there is no board', () => {
  assert.equal(buildBoard({}), null)
  assert.equal(boardSubtitle(null), '')
})

test('a task due today is the owner\'s move, with the reason it is there', () => {
  const t = task({ due_date: TODAY })
  const b = board({ tasks: [t] })
  assert.deepEqual(b.yours.map(r => [r.kind, r.id, r.reason.key]), [['task', t.id, 'due']])
  assert.equal(b.yoursCount, 1)
  assert.equal(boardSubtitle(b), 'One thing is your move.')
})

test('more than the Today limit overflows into a count, never extra rows', () => {
  const tasks = Array.from({ length: 5 }, () => task({ due_date: TODAY }))
  const b = board({ tasks })
  assert.equal(b.yours.length, 3)
  assert.equal(b.yoursOverflow, 2)
  assert.equal(b.yoursCount, 5)
  assert.equal(boardSubtitle(b), '5 things are your move.')
})

test('something found for the owner is ready for review, not on his list', () => {
  const p = task({ gmail_pending: true, gmail_message_id: 'm1' })
  const b = board({ tasks: [p] })
  assert.deepEqual(b.ready.map(r => [r.kind, r.id]), [['proposal', p.id]])
  assert.equal(b.yours.length, 0)
  assert.equal(boardSubtitle(b), 'One thing is ready for you to look at.')
})

test('proposals past the limit are counted, not listed', () => {
  const tasks = Array.from({ length: READY_LIMIT + 2 }, () => task({ gmail_pending: true }))
  const b = board({ tasks })
  assert.equal(b.ready.length, READY_LIMIT)
  assert.equal(b.readyRest.length, 2)
  assert.equal(b.readyCount, READY_LIMIT + 2)
})

test('a waiting task is someone else\'s move, even when it is due today', () => {
  const w = task({ status: 'waiting', due_date: TODAY, waiting_at: iso(9, 0, 8) })
  const b = board({ tasks: [w] })
  assert.equal(b.yours.length, 0)
  assert.deepEqual(b.theirs.map(r => [r.id, r.days, r.checkIn]), [[w.id, 2, false]])
  assert.equal(b.allClear, true, 'waiting on someone never makes the board ask for the owner')
})

test('a long wait is offered as a check-in, longest first', () => {
  const short = task({ status: 'waiting', waiting_at: iso(9, 0, 9) })
  const long = task({ status: 'waiting', waiting_at: iso(9, 0, 10 - WAITING_CHECKIN_DAYS) })
  const b = board({ tasks: [short, long] })
  assert.deepEqual(b.theirs.map(r => r.id), [long.id, short.id])
  assert.equal(b.theirs[0].checkIn, true)
  assert.equal(b.theirs[1].checkIn, false)
})

test('waiting rows are capped and the rest counted; a snoozed one is left out', () => {
  const tasks = Array.from({ length: THEIRS_LIMIT + 1 }, () => task({ status: 'waiting' }))
  tasks.push(task({ status: 'waiting', snoozed_until: iso(9, 0, 12) }))
  const b = board({ tasks })
  assert.equal(b.theirs.length, THEIRS_LIMIT)
  assert.equal(b.theirsRest.length, 1)
  assert.equal(b.theirsCount, THEIRS_LIMIT + 1)
})

test('a switched-on project shows one next step, linked to the project', () => {
  const p = task({ status: 'project', pinned_to_today: true, title: 'Fix the fence' })
  const s1 = task({ parent_id: p.id, child_visibility: 'active', title: 'Buy posts' })
  const s2 = task({ parent_id: p.id, child_visibility: 'active', title: 'Set posts' })
  const b = board({ tasks: [p, s1, s2] })
  const row = b.yours.find(r => r.kind === 'project')
  assert.equal(row.project.id, p.id)
  assert.equal(row.step.id, s1.id)
  assert.equal(row.steps, 2)
  assert.equal(row.stepAbove, false)
})

test('a switched-on project with no step ready says so', () => {
  const p = task({ status: 'project', pinned_to_today: true })
  const b = board({ tasks: [p] })
  const row = b.yours.find(r => r.kind === 'project')
  assert.equal(row.step, null)
  assert.equal(row.steps, 0)
  assert.equal(row.stepAbove, false)
})

test('the one suggestion is the Today model\'s pick, and a slipped pile is one row', () => {
  const pick = task({ size: 'S', due_date: '2026-11-12' })
  const old1 = task({ due_date: '2026-11-02' })
  const old2 = task({ due_date: '2026-11-03' })
  const tasks = [pick, old1, old2]
  const today = buildTodayModel({ tasks, routines: [], settings: {}, now: at(9, 0) })
  const b = buildBoard({ today, tasks })
  const next = b.suggested.find(r => r.kind === 'next')
  assert.equal(next?.id, today.next?.task.id, 'same pick as Today and Tasks')
  const slipped = b.suggested.find(r => r.kind === 'slipped')
  assert.equal(slipped.count, today.needsReview.slipped.filter(s => s.task.id !== next?.id).length)
  assert.equal(b.yours.length, 0, 'a slipped task is a decision, not an alarm')
})

test('a full checklist is one row; a past one is a quiet line', () => {
  const evening = { id: 'r-eve', title: 'Evening', members: ['a', 'b'], trigger_time: '08:00', cadence: 'daily' }
  const a = task({ routine_id: 'r-eve', due_date: TODAY, title: 'a' })
  const done = task({ routine_id: 'r-eve', due_date: TODAY, status: 'done', completed_at: iso(8, 30), title: 'b' })
  const old = task({ routine_id: 'r-eve', due_date: '2026-11-08', title: 'a' })
  const b = board({ tasks: [a, done, old], routines: [evening], lastNightHidden: true })
  const rows = b.yours.filter(r => r.kind === 'checklist')
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].checklist.open.map(t => t.id), [a.id])
  assert.deepEqual(b.quiet.checklists.map(c => c.open.map(t => t.id)), [[old.id]])
})

test('packages on their way are a quiet count; delivered ones are not counted', () => {
  const b = board({ packages: [{ id: 'p1', status: 'in_transit' }, { id: 'p2', status: 'delivered' }, { id: 'p3' }] })
  assert.equal(b.quiet.packages, 2)
  assert.equal(inTransit({ status: 'delivered' }), false)
  assert.equal(inTransit(null), false)
})

test('nothing appears twice anywhere on the board', () => {
  const p = task({ status: 'project', pinned_to_today: true })
  const step = task({ parent_id: p.id, child_visibility: 'active' })
  const tasks = [
    p, step,
    task({ due_date: TODAY }), task({ due_date: TODAY, status: 'waiting' }),
    task({ gmail_pending: true }), task({ due_date: '2026-11-01' }), task({ size: 'S' }),
  ]
  const b = board({ tasks })
  const ids = everyId(b)
  assert.equal(new Set(ids).size, ids.length, `duplicates in ${ids.join(',')}`)
})

test('a waiting task with a date is a waiting row, not also a coming-up row', () => {
  const w = task({ status: 'waiting', due_date: '2026-11-13' })
  const dated = task({ due_date: '2026-11-14' })
  const tasks = [w, dated]
  const today = buildTodayModel({ tasks, routines: [], settings: {}, now: at(9, 0) })
  assert.ok(today.upcoming.items.some(i => i.task?.id === w.id), 'Today lists it under Later this week')
  const b = buildBoard({ today, tasks })
  assert.deepEqual(b.theirs.map(r => r.id), [w.id])
  const coming = [...b.coming.items, ...b.tomorrow.items, ...b.upcoming.items].map(i => i.task?.id)
  assert.ok(!coming.includes(w.id))
})

test('an empty board says nothing needs you', () => {
  const b = board({})
  assert.equal(b.allClear, true)
  assert.equal(boardSubtitle(b), 'Nothing needs you right now.')
})

test('with only a suggestion, the subtitle says nothing needs you', () => {
  const b = board({ tasks: [task({ size: 'S', due_date: '2026-11-12' })] })
  if (b.suggested.length > 0) assert.equal(boardSubtitle(b), 'Nothing needs you. One idea if you want it.')
  assert.equal(b.yoursCount, 0)
})

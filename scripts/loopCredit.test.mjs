// A loop's record and its open task (src/loopCredit.js, BOOM-96).
//
// The owner, 2026-12-31: the widget said "3 on Today" and named three loop
// tasks; the home screen said "Nothing needs you". The loop had been marked
// done for each, so the app hid the task, but nothing closed it: the widget
// still counted it, nothing in the app could reach it, and the loop could not
// make its next task. These check the one rule every surface now shares, that
// the spawn pass closes what it finds, and that the widget never counts a
// task the home screen does not show.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { creditFrom, creditingStamp, loopCredited, creditedLeftovers } from '../src/loopCredit.js'
import { openInstancesForDay } from '../src/loopModes.js'
import { buildTodayModel } from '../src/todayModel.js'
import { buildBoard } from '../src/boardModel.js'
import { buildNow } from '../src/nowModel.js'
import { groupUpcoming } from '../src/tasksModel.js'
import { widgetSnapshot } from '../src/widgetSnapshot.js'

// Tue Nov 10 2026, local time.
const at = (h, m = 0, d = 10) => new Date(2026, 10, d, h, m)
const iso = (h, m = 0, d = 10) => at(h, m, d).toISOString()
const key = (d) => `2026-11-${String(d).padStart(2, '0')}`
const TODAY = key(10)

let n = 0
const task = (o = {}) => ({ id: `t${++n}`, title: `Task ${n}`, status: 'not_started', created_at: iso(8, 0, 5), last_touched: iso(8, 0, 5), ...o })
const loop = (o = {}) => ({ id: `r${++n}`, title: `Loop ${n}`, cadence: 'weekly', completed_history: [], created_at: iso(8, 0, 1), ...o })

const home = ({ tasks, routines, now = at(17, 13) }) => {
  const today = buildTodayModel({ tasks, routines, settings: {}, now, lastNightHidden: true })
  const board = buildBoard({ today, tasks, packages: [] })
  return { today, board, home: buildNow({ board, today, tasks, thrown: new Set() }) }
}
const onWidget = ({ tasks, routines, now = at(17, 13) }) => widgetSnapshot({ tasks, routines, now }).today.map(x => x.title)

test('a stamp on or after the day the task was made covers it; an older one does not', () => {
  const r = loop({ completed_history: [iso(12, 0, 3), iso(9, 0, 7)] })
  const t = task({ routine_id: r.id, due_date: key(9) })                 // made the 5th
  assert.equal(creditFrom(t, r, TODAY), key(5))
  assert.equal(creditingStamp(t, r, TODAY), iso(9, 0, 7))
  assert.equal(loopCredited(t, r, TODAY), true)
  const older = loop({ completed_history: [iso(12, 0, 3)] })
  assert.equal(loopCredited({ ...t, routine_id: older.id }, older, TODAY), false, 'back-filling an old gap')
  assert.equal(loopCredited(t, null, TODAY), false, 'no loop')
  assert.equal(loopCredited(t, loop({ members: [{ title: 'a' }], completed_history: [iso(9, 0, 7)] }), TODAY), false, 'a checklist is judged per cycle, not here')
})

test('the earliest stamp that counts is when the work was done', () => {
  const r = loop({ completed_history: [iso(9, 0, 9), iso(9, 0, 6), iso(9, 0, 2)] })
  assert.equal(creditingStamp(task({ routine_id: r.id }), r, TODAY), iso(9, 0, 6))
})

test('an auto-roll loop is covered only by a stamp on its current due day', () => {
  const r = loop({ cadence: 'daily', auto_roll: true, completed_history: [iso(9, 0, 9)] })
  const rolled = task({ routine_id: r.id, due_date: TODAY, created_at: iso(8, 0, 8) })
  assert.equal(loopCredited(rolled, r, TODAY), false, 'yesterday’s stamp is not today’s dose')
  assert.equal(loopCredited(rolled, { ...r, completed_history: [iso(9, 0, 10)] }, TODAY), true)
})

test('the leftovers are the open loop tasks already covered, each with its stamp', () => {
  const done = loop({ completed_history: [iso(9, 0, 7)] })
  const owed = loop({ completed_history: [iso(9, 0, 2)] })
  const left = task({ routine_id: done.id, due_date: key(9) })
  const tasks = [
    left,
    task({ routine_id: owed.id, due_date: key(9) }),
    task({ routine_id: done.id, status: 'done' }),
    task({ routine_id: done.id, status: 'backlog' }),
    task({ due_date: TODAY }),
  ]
  const found = creditedLeftovers({ tasks, routines: [done, owed], todayKey: TODAY })
  assert.deepEqual(found.map(f => [f.task.id, f.stamp]), [[left.id, iso(9, 0, 7)]])
})

// The owner's morning, as a data shape: a loop task made on the 5th whose date
// was moved to the 9th, and the loop marked done on the 7th.
test('the reported shape: marked done before the task’s date, the widget and home screen agree', () => {
  const r = loop({ title: 'Weekly chore', completed_history: [iso(9, 0, 7)] })
  const t = task({ title: 'Weekly chore', routine_id: r.id, due_date: key(9) })
  const world = { tasks: [t], routines: [r] }
  assert.deepEqual(onWidget(world), [], 'the widget does not count a task the app treats as done')
  assert.equal(home(world).home.deck.length, 0)
  assert.equal(groupUpcoming({ ...world, now: at(17, 13) }).today.length, 0, 'nor does the Tasks list')
  // And it is not left open: the spawn pass is handed it to close.
  assert.equal(creditedLeftovers({ ...world, todayKey: TODAY }).length, 1)
})

test('marking that day on the loop’s page closes the task, so no leftover is made', () => {
  const r = loop()
  const t = task({ routine_id: r.id, due_date: key(9) })                 // made the 5th, date moved to the 9th
  assert.deepEqual(openInstancesForDay({ routine: r, tasks: [t], day: key(7), todayKey: TODAY }), [t])
  assert.deepEqual(openInstancesForDay({ routine: r, tasks: [t], day: key(3), todayKey: TODAY }), [], 'a day before the task existed back-fills only')
  // Whenever the mark would cover the task, the page closes it.
  for (let d = 1; d <= 10; d++) {
    const stamped = { ...r, completed_history: [`${key(d)}T12:00:00.000Z`] }
    if (loopCredited(t, stamped, TODAY)) {
      assert.equal(openInstancesForDay({ routine: r, tasks: [t], day: key(d), todayKey: TODAY }).length, 1, `a mark on the ${d}th`)
    }
  }
})

test('a loop task with a later date that is kept on Today or picked for today is a card', () => {
  const r = loop()
  const kept = task({ routine_id: r.id, due_date: key(14), pinned_to_today: true })
  const r2 = loop()
  const picked = task({ routine_id: r2.id, due_date: key(14), committed_on: TODAY })
  const world = { tasks: [kept, picked], routines: [r, r2] }
  const h = home(world).home
  assert.deepEqual(h.deck.map(c => [c.kind, c.id, c.held, c.overdueDays]), [['loop', kept.id, 'pinned', 0], ['loop', picked.id, 'committed', 0]])
  assert.equal(onWidget(world).length, 2)
})

test('a task picked for today is on the home screen whether or not it has a date', () => {
  const dated = task({ committed_on: TODAY, due_date: key(20) })
  const past = task({ committed_on: TODAY, due_date: key(3) })
  const h = home({ tasks: [dated, past], routines: [] })
  assert.deepEqual(h.home.deck.map(c => [c.kind, c.reason?.key]).sort(), [['task', 'committed'], ['task', 'committed']])
})

// The rule the bug broke, checked over many made-up days: whatever the widget
// counts is on the home screen as a card or on a shelf, or is one of the
// "Also yours" tasks past the first three, which open in Tasks.
test('the widget never counts a task the home screen does not show', () => {
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const pick = (a) => a[Math.floor(rnd() * a.length)]
  for (let run = 0; run < 1500; run++) {
    const now = at(pick([7, 9, 13, 17, 21]), 13)
    const routines = []
    for (let i = 0; i < 4; i++) {
      routines.push({
        id: `r${i}`, title: `Loop ${i}`, cadence: pick(['daily', 'weekly', 'monthly']),
        auto_roll: rnd() < 0.2, paused: rnd() < 0.1,
        completed_history: rnd() < 0.6 ? [iso(pick([8, 20]), 0, pick([1, 3, 5, 7, 8, 9, 10]))] : [],
        members: rnd() < 0.2 ? [{ title: 'a' }, { title: 'b' }] : [],
        trigger_time: rnd() < 0.3 ? pick(['07:00', '20:00']) : null,
        spawn_mode: rnd() < 0.1 ? pick(['habit', 'autopilot']) : undefined,
        skipped_days: rnd() < 0.1 ? [TODAY] : [],
        resume_at: rnd() < 0.1 ? key(pick([9, 12])) : null,
        created_at: iso(8, 0, 1),
      })
    }
    const tasks = []
    for (let i = 0; i < 8; i++) {
      const due = pick([null, 3, 8, 9, 10, 10, 10, 11, 14, 25])
      tasks.push({
        id: `t${i}`, title: `Task ${i}`,
        status: pick(['not_started', 'not_started', 'not_started', 'doing', 'waiting', 'in_progress']),
        created_at: iso(pick([6, 8, 15]), 0, pick([1, 5, 8, 9, 10])), last_touched: iso(8, 0, pick([1, 9, 10])),
        due_date: due ? key(due) : null,
        routine_id: rnd() < 0.5 ? `r${Math.floor(rnd() * 5)}` : null,
        committed_on: rnd() < 0.15 ? key(pick([9, 10])) : null,
        pinned_to_today: rnd() < 0.15,
        snoozed_until: rnd() < 0.1 ? iso(pick([12, 23]), 0, 10) : null,
        remind_at: rnd() < 0.1 ? iso(pick([8, 16]), 0, pick([9, 10])) : null,
        high_priority: rnd() < 0.1,
      })
    }
    const g = groupUpcoming({ tasks, routines, now })
    const counted = [...g.critical, ...g.today].map(x => x.task)
    const { board, home: h } = home({ tasks, routines, now })
    const seen = new Set()
    for (const c of [...h.deck, ...h.shelves.flatMap(s => s.items)]) {
      if (c.task) seen.add(c.task.id)
      if (c.step) seen.add(c.step.id)
      for (const it of c.items || []) seen.add(it.task.id)
    }
    const missing = counted.filter(t => !seen.has(t.id))
    // Past the first three, a task that needs him is "Also yours": never a loop.
    assert.ok(missing.length <= board.yoursOverflow, `run ${run}: ${missing.map(t => t.id).join(', ')} counted by the widget, not on the home screen`)
    for (const t of missing) assert.ok(!routines.some(r => r.id === t.routine_id), `run ${run}: loop task ${t.id} is missing`)
  }
})

// ── The wiring: these are the places that have to use the rule ─────────────
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('the spawn pass closes what the rule finds, on fresh data only, and spawns past it', () => {
  const hook = read('src/hooks/useRoutines.js')
  assert.match(hook, /const closed = close \? creditedLeftovers\(/)
  assert.match(hook, /allTasks\.filter\(t => !closedIds\.has\(t\.id\)\)/, 'a closed task no longer holds its loop’s cycle open')
  assert.match(hook, /return \{ spawned, rolled, closed \}/)
  const app = read('src/AppV2.jsx')
  assert.match(app, /spawnDueTasks\(tasks, \{ close: serverHydratedRef\.current \}\)/, 'never from this device’s saved copy')
  const pass = app.slice(app.indexOf('spawnDueTasks(tasks, { close'), app.indexOf('[routines, spawnDay]'))
  assert.match(pass, /for \(const \{ task, stamp \} of closed\) \{\s*completeTask\(task\.id\)\s*updateTask\(task\.id, \{ completed_at: stamp \}/)
  assert.doesNotMatch(pass, /handleComplete\(/, 'the loop is stamped already; closing must not stamp it again')
})

test('an update is sent before a new task, so the old loop task is closed before the next is offered', () => {
  const sync = read('src/hooks/useServerSync.js')
  const diff = sync.slice(sync.indexOf('// Diff tasks'), sync.indexOf('// Deleted tasks'))
  assert.match(diff, /creates\.push\(\{ key: `task:\$\{id\}`, run: \(\) => serverCreateTask/)
  assert.match(diff, /ops\.push\(\{ key: `task:\$\{id\}`, run: \(\) => serverUpdateTask/)
  assert.ok(diff.indexOf('ops.push(...creates)') > diff.indexOf('serverUpdateTask'), 'creates join after every update')
})

test('Today, the Tasks list and the loop page all read the one rule', () => {
  assert.match(read('src/todayModel.js'), /from '\.\/loopCredit\.js'/)
  assert.match(read('src/tasksModel.js'), /from '\.\/loopCredit\.js'/)
  assert.match(read('src/loopModes.js'), /from '\.\/loopCredit\.js'/)
})

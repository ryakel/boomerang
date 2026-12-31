// When a loop's record already covers its open task (BOOM-96).
//
// Pure: a task, its loop and the day in; an answer out. No storage, no clock.
//
// A plain loop keeps two records of one piece of work: the stamp on the loop
// (completed_history) and the task it made for the cycle. They are written by
// different paths, so one can land without the other: the loop marked done on
// its page for a day the task was not yet due, a tick whose task write was
// lost. The owner's ruling (2026-11-11) is that the loop's record is the truth,
// so the app hid such a task. Hidden is not closed: the widget and the Tasks
// list still counted it, nothing in the app could reach it, and it held the
// loop's cycle open so the next task was never made.
//
// Every surface asks the question here, so they cannot disagree again, and
// the spawn pass closes what this finds instead of leaving it hidden.
import { localYMD } from './dates.js'

const OPEN = ['not_started', 'doing', 'waiting', 'in_progress']
const isStack = (r) => Array.isArray(r?.members) && r.members.length > 0
const dueKey = (t) => (t?.due_date ? String(t.due_date).slice(0, 10) : null)
const ms = (v) => (v == null ? NaN : new Date(v).getTime())

// The first day a stamp counts for this task. A stamp from before the task
// existed belongs to an earlier cycle (back-filling an old gap). An auto-roll
// loop has ONE task rolled forward each day, so only a stamp on its current
// due day counts for it.
export function creditFrom(task, routine, todayKey) {
  if (!task || !routine || isStack(routine)) return null
  const due = dueKey(task)
  if (routine.auto_roll && due && due <= todayKey) return due
  return task.created_at && Number.isFinite(ms(task.created_at)) ? localYMD(new Date(task.created_at)) : null
}

// The stamp that covers this task, or null. The earliest one that counts: it
// is when the work was done.
export function creditingStamp(task, routine, todayKey) {
  const from = creditFrom(task, routine, todayKey)
  if (!from) return null
  const hist = Array.isArray(routine.completed_history) ? routine.completed_history : []
  let found = null
  for (const ts of hist) {
    const at = ms(ts)
    if (!Number.isFinite(at) || localYMD(new Date(at)) < from) continue
    if (found == null || at < ms(found)) found = ts
  }
  return found
}

export const loopCredited = (task, routine, todayKey) => creditingStamp(task, routine, todayKey) != null

// Open loop tasks whose loop is already marked done for them. Each comes with
// the stamp, which is when the task was really finished.
export function creditedLeftovers({ tasks = [], routines = [], todayKey } = {}) {
  const byId = new Map(routines.map(r => [r.id, r]))
  const out = []
  for (const t of tasks) {
    if (!t || !t.routine_id || !OPEN.includes(t.status)) continue
    const routine = byId.get(t.routine_id)
    const stamp = creditingStamp(t, routine, todayKey)
    if (stamp) out.push({ task: t, routine, stamp })
  }
  return out
}

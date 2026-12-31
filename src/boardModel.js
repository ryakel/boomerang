// The board (BOOM-79, D026): the main screen where every row says whose move
// it is. Pure: the Today model and two lists in, rows grouped by state out.
// No storage, no network, no React. src/kept/MainBoard.jsx renders whatever this
// returns.
//
// It is built ON the Today model, never beside it: `today` is the result of
// the one buildTodayModel call shape, so the board, Today and Tasks agree on
// what needs attention and on the single suggestion. This file only sorts
// what that model already decided into four states:
//
//   yours     the owner's move
//   ready     something was prepared and waits for his yes or no
//   theirs    waiting on someone else
//   suggested could be started; nothing is asking for it
//
// Nothing here ranks, scores or invents urgency. A thing appears once.
import { WAITING_CHECKIN_DAYS } from './todayModel.js'

export const READY_LIMIT = 3
export const THEIRS_LIMIT = 5

const ms = (v) => (v == null ? NaN : new Date(v).getTime())

// A package still on its way. Delivered ones are history, not a row.
export const inTransit = (p) => !!p && p.status !== 'delivered'

export function buildBoard({ today, tasks = [], packages = [] } = {}) {
  if (!today) return null
  const nowMs = today.nowMs
  const shown = new Set()
  const once = (id) => { if (shown.has(id)) return false; shown.add(id); return true }

  // ── Your move ───────────────────────────────────────────────────────────
  const yours = []
  for (const { task, reason } of today.attention.items) {
    if (once(task.id)) yours.push({ state: 'yours', kind: 'task', id: task.id, task, reason })
  }
  for (const c of today.checklists) {
    if (c.tier !== 'full') continue
    yours.push({ state: 'yours', kind: 'checklist', id: `${c.routine.id}|${c.due}`, checklist: c })
    for (const t of c.open) shown.add(t.id)
  }
  for (const l of today.loopTasks) {
    if (once(l.task.id)) yours.push({ state: 'yours', kind: 'loop', id: l.task.id, task: l.task, routine: l.routine, overdueDays: l.overdueDays, held: l.held || null })
  }
  // A project the owner has switched on shows its ONE next step, as a row
  // that links back to the whole plan. A project with no step ready says so:
  // getting a step ready is then the move.
  for (const { arc, children } of today.pinnedArcs) {
    const step = children.find(c => !shown.has(c.id)) || null
    if (step) shown.add(step.id)
    yours.push({
      state: 'yours', kind: 'project', id: arc.id, project: arc, step,
      steps: children.length,
      // Every open step is already a row above (due today, say).
      stepAbove: !step && children.length > 0,
    })
  }

  // ── Ready for you to review ─────────────────────────────────────────────
  // Things found for the owner that are not on his list until he keeps them.
  const proposals = today.review.items.filter(t => once(t.id))
  const readyAll = proposals.map(task => ({ state: 'ready', kind: 'proposal', id: task.id, task }))
  const ready = readyAll.slice(0, READY_LIMIT)
  const readyRest = readyAll.slice(READY_LIMIT)

  // ── Waiting on someone else ─────────────────────────────────────────────
  const waitingAll = []
  for (const t of tasks) {
    if (t.status !== 'waiting' || t.gmail_pending || t.parent_id) continue
    if (t.snoozed_until != null && ms(t.snoozed_until) > nowMs) continue
    if (!once(t.id)) continue
    const since = Number.isFinite(ms(t.waiting_at)) ? ms(t.waiting_at) : ms(t.last_touched)
    const days = Number.isFinite(since) ? Math.max(0, Math.floor((nowMs - since) / 86400000)) : null
    waitingAll.push({ state: 'theirs', kind: 'waiting', id: t.id, task: t, days, checkIn: days != null && days >= WAITING_CHECKIN_DAYS })
  }
  // Longest wait first: that is the one most worth a check-in.
  waitingAll.sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || String(a.id).localeCompare(String(b.id)))
  const theirs = waitingAll.slice(0, THEIRS_LIMIT)
  const theirsRest = waitingAll.slice(THEIRS_LIMIT)

  // ── Suggested ───────────────────────────────────────────────────────────
  const suggested = []
  if (today.next && once(today.next.task.id)) {
    suggested.push({ state: 'suggested', kind: 'next', id: today.next.task.id, task: today.next.task, next: today.next })
  }
  const slipped = today.needsReview.slipped.filter(s => !shown.has(s.task.id))
  if (slipped.length > 0) {
    suggested.push({ state: 'suggested', kind: 'slipped', id: 'slipped', count: slipped.length, items: slipped })
  }

  // ── Quiet: one line each, never a row asking for anything ───────────────
  const quiet = {
    checklists: today.checklists.filter(c => c.tier === 'line'),
    lastNight: today.lastNight,
    packages: packages.filter(inTransit).length,
  }

  // What is coming, by the clock. A thing already on the board as a row
  // (a waiting task with a date, say) is not listed again down here.
  const ahead = (g) => ({ ...g, items: g.items.filter(it => !(it.task && shown.has(it.task.id))) })

  const yoursCount = yours.length + today.attention.overflow
  return {
    yours, yoursOverflow: today.attention.overflow, yoursCount,
    // The rows past each limit are returned, not dropped: the screen shows
    // them behind one "more" row.
    ready, readyRest, readyCount: proposals.length,
    theirs, theirsRest, theirsCount: waitingAll.length,
    suggested,
    quiet,
    coming: ahead(today.later), tomorrow: ahead(today.tomorrow), upcoming: ahead(today.upcoming),
    // Nothing is asking for the owner. Waiting rows and quiet lines don't count.
    allClear: yoursCount === 0 && proposals.length === 0 && suggested.length === 0,
  }
}

// The line under the date. It states the board's state and nothing more.
export function boardSubtitle(b) {
  if (!b) return ''
  if (b.yoursCount > 0) return b.yoursCount === 1 ? 'One thing is your move.' : `${b.yoursCount} things are your move.`
  if (b.readyCount > 0) return b.readyCount === 1 ? 'One thing is ready for you to look at.' : `${b.readyCount} things are ready for you to look at.`
  if (b.suggested.length > 0) return 'Nothing needs you. One idea if you want it.'
  return 'Nothing needs you right now.'
}

// Several items answered in one tap (BOOM-89): the home screen's "Yes, all of
// it" on a checklist. Pure: the ids, the task list and the loops in, what to
// do out.
//
// It exists because the one-item handler judges "was that the last member of
// the cycle?" against the task list of the current render. Called in a loop,
// every item sees its siblings still open, so a checklist answered in one tap
// would never be credited as done for that day.
export function planCompleteMany(ids, tasks = [], routines = []) {
  const want = new Set(ids)
  const picked = tasks.filter(t => want.has(t.id) && t.status !== 'done')
  const isStack = (r) => Array.isArray(r?.members) && r.members.length > 0

  // One credit per loop cycle, and only when this tap clears its last member.
  const routineIds = []
  const seen = new Set()
  for (const t of picked) {
    if (!t.routine_id) continue
    const key = `${t.routine_id}|${t.due_date}`
    if (seen.has(key)) continue
    seen.add(key)
    const routine = routines.find(r => r.id === t.routine_id)
    if (!isStack(routine)) { routineIds.push(t.routine_id); continue }
    const siblings = tasks.filter(s => s.routine_id === t.routine_id && s.due_date === t.due_date)
    if (siblings.every(s => want.has(s.id) || s.status === 'done')) routineIds.push(t.routine_id)
  }

  return {
    taskIds: picked.map(t => t.id),
    routineIds,
    trello: picked.filter(t => t.trello_card_id),
  }
}

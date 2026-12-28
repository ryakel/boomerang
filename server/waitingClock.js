// When a wait began (BOOM-80). Pure: no database, no clock of its own.
//
// "Waiting 9 days" is read from `waiting_at`. It used to be stamped in ONE
// place, the app's status menu, so a task set to waiting any other way
// (Quokka, another client, the seed) had none, and the screens fell back to
// `last_touched`. Every edit bumps that, including the background ones, so
// the wait read "since today" for good.
//
// upsertTask() calls this on every task write, so no route can skip it.
//
// @param task    the row about to be written
// @param stored  the row currently in the database, or null for a new one
// @param nowIso  the time of this write
// @returns the waiting_at to store
export function waitingSince(task, stored, nowIso) {
  if (task?.status !== 'waiting') return null
  if (task.waiting_at) return task.waiting_at
  // Already waiting in the database: this write is an edit, not the start of
  // the wait. Keep the start we have. For a row from before this stamp
  // existed, the stored last_touched is the best start known, and it has to
  // be the STORED one: the incoming row's is already bumped by this edit.
  if (stored?.status === 'waiting') return stored.waiting_at || stored.last_touched || nowIso
  // A new row that arrives already waiting (an import, the seed) carries its
  // own history; one changing to waiting starts now.
  if (!stored) return task.last_touched || nowIso
  return nowIso
}

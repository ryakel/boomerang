// What this device keeps for the moment between opening the app and the server
// answering (BOOM-76). The server holds everything; this is only a head start
// and an offline view, so it carries what those need and nothing else.
//
// It used to be the whole table. Once that no longer fit in the phone's
// storage, every write failed quietly, and the last copy that HAD fit
// stayed behind: the app opened on months-old data each launch until the server
// answered. Two rules keep that from coming back: the copy stays small, and a
// copy that can't be written is removed rather than left to go stale (see
// writeCache in store.js).
//
// PURE. Never use this copy where completeness matters: a backup, a count, or
// anything pushed to the server.

export const CACHE_DONE_DAYS = 30

const FINISHED = new Set(['done', 'completed', 'cancelled'])

export function isFinished(task) {
  return FINISHED.has(task?.status)
}

// Everything still open, plus what was finished in the last 30 days.
export function cacheableTasks(tasks, now = Date.now()) {
  if (!Array.isArray(tasks)) return []
  const since = new Date(now).getTime() - CACHE_DONE_DAYS * 86400000
  return tasks.filter(t => {
    if (!t) return false
    if (!isFinished(t)) return true
    const at = new Date(t.completed_at || t.last_touched || NaN).getTime()
    return Number.isFinite(at) && at >= since
  })
}

// The fallback when even that doesn't fit: open tasks, without attachment
// bodies, which are base64 and the one field with no upper bound.
export function smallestCache(tasks) {
  if (!Array.isArray(tasks)) return []
  return tasks.filter(t => t && !isFinished(t)).map(t =>
    (Array.isArray(t.attachments) && t.attachments.length > 0 ? { ...t, attachments: [] } : t))
}

// Write the first candidate that fits; if none does, remove the old copy.
// `write` returns true when it landed.
export function writeCache(candidates, write, remove) {
  for (const make of candidates) {
    if (write(JSON.stringify(make()))) return true
  }
  remove()
  return false
}

import { useState, useCallback, useEffect } from 'react'
import { loadTasks, saveTasks, createTask, isStale, isSnoozed, isActiveTask, logActivity } from '../store'
import { logProjectSession as apiLogProjectSession,
  setEscalationRungs as apiSetEscalationRungs,
  logEscalationAttempt as apiLogEscalationAttempt,
  advanceEscalationRung as apiAdvanceEscalationRung,
  dismissEscalationAdvancePrompt as apiDismissEscalationAdvancePrompt,
  resolveEscalation as apiResolveEscalation,
} from '../api'
import { PROJECT_SESSION_CAP } from '../scoring'
import { sameJson } from '../utils/sameJson'
import { keepUnsent } from '../syncOrder'

// Activity-log noise filter. updateTask is called from many paths
// (user form saves, AI auto-sizing, sync writebacks, GCal id assignment,
// weather_hidden toggles, etc.). Only the keys below count as user-visible
// edits worth logging. Priority flips get their own action label.
const MEANINGFUL_EDIT_KEYS = new Set([
  'title', 'notes', 'tags', 'due_date',
  'size', 'energy', 'energy_level', 'energyLevel',
  'checklist_json', 'attachments',
])
const PRIORITY_KEYS = new Set(['high_priority', 'low_priority'])

function remoteLog(...args) {
  const line = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')
  // Fire-and-forget log relay to server
  fetch('/api/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lines: [`[TASKS] ${line}`] }),
  }).catch(() => {})
}

export function useTasks() {
  const [tasks, setTasks] = useState(loadTasks)

  useEffect(() => {
    saveTasks(tasks)
  }, [tasks])

  // Re-evaluate staleness/snooze every minute
  useEffect(() => {
    const interval = setInterval(() => setTasks(t => [...t]), 60000)
    return () => clearInterval(interval)
  }, [])

  const addTask = useCallback(({ title, tags = [], dueDate = null, notes = '', notion = null, size = null, size_inferred = false, attachments = [], highPriority = false, lowPriority = false, energy = null, energyLevel = null, remindAt = null, checklists = [], pinnedToToday = false } = {}) => {
    remoteLog('addTask:', title)
    const task = createTask(title, tags, dueDate, notes)
    if (notion) {
      task.notion_page_id = notion.id
      task.notion_url = notion.url
    }
    if (size) {
      task.size = size
      // Any explicitly-provided size means the caller settled it (user picked
      // or AI inferred). Mark as inferred so the background auto-sizer hook
      // won't override. Callers that want re-inference should omit size.
      task.size_inferred = true
    }
    if (size_inferred) task.size_inferred = true
    if (energy) task.energy = energy
    if (energyLevel) task.energyLevel = energyLevel
    if (attachments.length > 0) task.attachments = attachments
    // Same silent-drop shape as remind_at below: the add form can build a
    // checklist, and a key missing from this signature never reaches the task.
    if (Array.isArray(checklists) && checklists.length > 0) task.checklists = checklists
    if (highPriority) task.high_priority = true
    if (lowPriority) task.low_priority = true
    // Keep on Today, chosen at capture (Throw sheet or the full add form). The
    // same silent-drop trap as remind_at below: a key not in this signature
    // is destructured away and the choice never reaches the task.
    if (pinnedToToday) task.pinned_to_today = true
    // A reminder set at CREATE time. This was the missing half of the feature:
    // both editors could add one to an existing task, but every creation path
    // (Throw sheet, full add modal, Quokka) fed through here and this key was
    // not in the signature above, so the value was destructured away in
    // silence. A task could be born with a due date but never with a moment.
    if (remindAt) {
      const at = new Date(remindAt)
      if (!Number.isNaN(at.getTime())) task.remind_at = at.toISOString()
    }
    logActivity('created', task)
    setTasks(prev => [task, ...prev])
    return task.id
  }, [])

  const addSpawnedTasks = useCallback((spawnedTasks) => {
    if (spawnedTasks.length === 0) return
    remoteLog('addSpawnedTasks:', spawnedTasks.length, 'tasks')
    // Not logged here. A spawn is a proposal until the server accepts it: another
    // device may already have made it. POST /api/tasks logs the ones that are
    // real (BOOM-76); logging on the client filled the log with tasks that never
    // existed.
    setTasks(prev => [...spawnedTasks, ...prev])
  }, [])

  const completeTask = useCallback((id) => {
    let completed = null
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      const next = prev.map(t => {
        if (t.id === id) {
          completed = { ...t, status: 'done', completed_at: new Date().toISOString() }
          return completed
        }
        return t
      })
      if (task) logActivity('completed', task)
      remoteLog('completeTask:', task?.title, `id=${id.slice(0, 8)}`, `→ ${next.filter(t => t.status === 'done').length}/${next.length} done`)
      return next
    })
    return completed
  }, [])

  const unsnoozeTask = useCallback((id) => {
    remoteLog('unsnoozeTask:', `id=${id.slice(0, 8)}`)
    setTasks(prev => prev.map(t =>
      t.id === id ? {
        ...t,
        snoozed_until: null,
        snooze_indefinite: false,
        last_touched: new Date().toISOString(),
      } : t
    ))
  }, [])

  // Sentinel: any snooze date past 2099-01-01 is treated as "until I come
  // back" — the task gets the snooze_indefinite flag so notifications skip
  // it AND it can be filtered/labeled separately from time-bound snoozes.
  const snoozeTask = useCallback((id, until, opts = {}) => {
    const indefinite = !!opts.indefinite || (until && until.getFullYear() >= 2099)
    remoteLog('snoozeTask:', `id=${id.slice(0, 8)}`, indefinite ? 'indefinite' : `until=${until.toISOString()}`)
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      if (task) logActivity('snoozed', task)
      return prev.map(t =>
        t.id === id ? {
          ...t,
          snoozed_until: until.toISOString(),
          snooze_indefinite: indefinite,
          snooze_count: t.snooze_count + 1,
          last_touched: new Date().toISOString(),
        } : t
      )
    })
  }, [])

  const replaceTask = useCallback((id, newTitles, tags = []) => {
    remoteLog('replaceTask:', `id=${id.slice(0, 8)}`, '→', newTitles)
    setTasks(prev => {
      const idx = prev.findIndex(t => t.id === id)
      if (idx === -1) return prev
      const original = prev[idx]
      const newTasks = newTitles.map(title => createTask(title, tags.length ? tags : original.tags))
      return [...prev.slice(0, idx), ...newTasks, ...prev.slice(idx + 1)]
    })
  }, [])

  // `{ log: false }` is for writes nobody made by hand (the spawn pass rolling a
  // loop forward, a suggested due date). The activity log is for what you did.
  const updateTask = useCallback((id, updates, opts) => {
    remoteLog('updateTask:', `id=${id.slice(0, 8)}`, 'keys=', Object.keys(updates).join(','), 'values=', Object.entries(updates).map(([k, v]) => {
      if (k === 'notes' || k === 'attachments') return `${k}=(${String(v).length} chars)`
      return `${k}=${v}`
    }).join(', '))
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      if (task && opts?.log !== false) {
        const keys = Object.keys(updates)
        const hasPriorityChange = keys.some(k => PRIORITY_KEYS.has(k))
        const hasMeaningfulEdit = keys.some(k => MEANINGFUL_EDIT_KEYS.has(k))
        if (hasPriorityChange) logActivity('priority_changed', task)
        else if (hasMeaningfulEdit) logActivity('edited', task)
      }
      return prev.map(t =>
        // An explicit last_touched wins: an undo restores the old one rather
        // than resetting staleness and the "waiting N days" clock.
        t.id === id ? { ...t, ...updates, last_touched: updates.last_touched || new Date().toISOString() } : t
      )
    })
  }, [])

  const uncompleteTask = useCallback((id) => {
    remoteLog('uncompleteTask:', `id=${id.slice(0, 8)}`)
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      if (task) logActivity('reopened', task)
      return prev.map(t =>
        t.id === id ? { ...t, status: 'not_started', completed_at: null, last_touched: new Date().toISOString() } : t
      )
    })
  }, [])

  const clearCompleted = useCallback(() => {
    remoteLog('clearCompleted')
    setTasks(prev => prev.filter(t => t.status !== 'done'))
  }, [])

  const clearAll = useCallback(() => {
    remoteLog('clearAll')
    setTasks([])
  }, [])

  const deleteTask = useCallback((id) => {
    remoteLog('deleteTask:', `id=${id.slice(0, 8)}`)
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      if (task) logActivity('deleted', task)
      return prev.filter(t => t.id !== id)
    })
  }, [])

  const changeStatus = useCallback((id, newStatus) => {
    remoteLog('changeStatus:', `id=${id.slice(0, 8)}`, '→', newStatus)
    setTasks(prev => {
      const task = prev.find(t => t.id === id)
      if (task && task.status !== newStatus) {
        // 'done' transition gets the full completed label; other status flips
        // (project, backlog, waiting, doing) share status_changed.
        if (newStatus === 'done') logActivity('completed', task)
        else if (task.status === 'done') logActivity('reopened', task)
        else logActivity('status_changed', task)
      }
      return prev.map(t => {
        if (t.id !== id) return t
        const updates = { status: newStatus, last_touched: new Date().toISOString() }
        if (newStatus === 'done') updates.completed_at = new Date().toISOString()
        if (t.status === 'done' && newStatus !== 'done') updates.completed_at = null
        if (newStatus === 'waiting' && (t.status === 'not_started' || t.status === 'doing')) {
          updates.waiting_at = new Date().toISOString()
        }
        if (t.status === 'waiting' && newStatus !== 'waiting') updates.waiting_at = null
        return { ...t, ...updates }
      })
    })
  }, [])

  // A hydrate that carries nothing new must not write state. Every SSE echo
  // from another device runs this, and a fresh array reference re-runs every
  // effect keyed on `tasks` — including the reminder rescheduler and, via
  // hydrateRoutines' twin, the routine spawn pass. With a desktop open and a
  // phone in hand that churn is constant, and each re-run is another chance
  // for two clients to race the same create (2026-08-31).
  // `base` is what the server was last known to hold. A task that differs
  // from it here was changed here and not sent yet; it survives the server's
  // copy (BOOM-92). Decided inside the update, where the latest list is.
  const hydrateTasks = useCallback((data, base) => {
    if (Array.isArray(data)) {
      const done = data.filter(t => t.status === 'done').length
      const open = data.filter(t => t.status === 'open').length
      setTasks(prev => {
        const { list, kept } = keepUnsent(base, prev, data)
        if (kept) remoteLog('hydrateTasks: kept', kept, 'unsent change(s) on top of the server copy')
        if (sameJson(prev, list)) {
          remoteLog('hydrateTasks:', data.length, 'tasks — identical to local state, no write')
          return prev
        }
        remoteLog('hydrateTasks:', data.length, `tasks (${open} open, ${done} done)`)
        return list
      })
    }
  }, [])

  // --- Projects (pinning, sessions, parent/child links) ---

  // Quick + optimistic pin toggle. For a project it's the pinned arc; for an
  // ordinary task it's Keep on Today (holds until done, unpinned or due).
  // Server sync flushes via setTasks → saveTasks.
  const setProjectPinned = useCallback((id, pinned) => {
    remoteLog('setProjectPinned:', `id=${id.slice(0, 8)}`, pinned)
    setTasks(prev => prev.map(t =>
      t.id === id ? { ...t, pinned_to_today: !!pinned, last_touched: new Date().toISOString() } : t
    ))
  }, [])

  const setProjectNagAllowed = useCallback((id, allowed) => {
    remoteLog('setProjectNagAllowed:', `id=${id.slice(0, 8)}`, allowed)
    setTasks(prev => prev.map(t =>
      t.id === id ? { ...t, nag_allowed: !!allowed, last_touched: new Date().toISOString() } : t
    ))
  }, [])

  const setTaskParent = useCallback((id, parentId) => {
    remoteLog('setTaskParent:', `id=${id.slice(0, 8)}`, '→', parentId ? parentId.slice(0, 8) : 'none')
    setTasks(prev => prev.map(t =>
      t.id === id ? { ...t, parent_id: parentId || null, last_touched: new Date().toISOString() } : t
    ))
  }, [])

  const setChildVisibility = useCallback((id, visibility) => {
    if (!['active', 'backstage'].includes(visibility)) return
    remoteLog('setChildVisibility:', `id=${id.slice(0, 8)}`, visibility)
    setTasks(prev => prev.map(t =>
      t.id === id ? { ...t, child_visibility: visibility, last_touched: new Date().toISOString() } : t
    ))
  }, [])

  // Log a "worked on this" project session. Hits the server (which enforces
  // the session cap) and applies the result optimistically. Returns the
  // session count so callers can confirm it; throws with
  // code='SESSION_CAP_REACHED' when the cap is exhausted. Sessions carry no
  // points since 2026-11-15 (BOOM-33).
  const logProjectSession = useCallback(async (projectId) => {
    const project = tasks.find(t => t.id === projectId)
    if (!project) throw new Error('Project not found')
    try {
      const result = await apiLogProjectSession(projectId)
      // Server is canonical — overwrite the project with the returned record
      // (session_count, last_session_at, session_log all updated).
      setTasks(prev => prev.map(t => t.id === projectId ? { ...t, ...result.task } : t))
      logActivity('session_logged', project)
      return { sessionCount: result.session_count, sessionCap: result.session_cap }
    } catch (err) {
      if (err.code === 'SESSION_CAP_REACHED') {
        throw err
      }
      // Network or server error — fall back to optimistic local-only update
      // so the user's tap isn't lost. Next /api/data sync will reconcile.
      const now = new Date().toISOString()
      setTasks(prev => prev.map(t => {
        if (t.id !== projectId) return t
        const log = Array.isArray(t.session_log) ? [...t.session_log] : []
        if ((t.session_count || 0) >= PROJECT_SESSION_CAP) return t
        log.push({ timestamp: now })
        return {
          ...t,
          session_count: (t.session_count || 0) + 1,
          last_session_at: now,
          session_log: log,
          last_touched: now,
        }
      }))
      logActivity('session_logged', project)
      return { sessionCount: (project.session_count || 0) + 1, sessionCap: PROJECT_SESSION_CAP, offline: true }
    }
  }, [tasks])

  // Escalation Ladder — see wiki/Escalation-Ladder.md. All five actions hit
  // a dedicated per-task endpoint and adopt the server's canonical returned
  // task (mirrors logProjectSession's "server is canonical" shape, without
  // the offline fallback — a failed action here just means "try again",
  // not silently lost session-cap-limited points).
  const setEscalationRungs = useCallback(async (taskId, rungs, opts) => {
    const result = await apiSetEscalationRungs(taskId, rungs, opts)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.task } : t))
    return result.task
  }, [])

  const logEscalationAttempt = useCallback(async (taskId, note) => {
    const result = await apiLogEscalationAttempt(taskId, note)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.task } : t))
    logActivity('escalation_attempt_logged', result.task)
    return result
  }, [])

  const advanceEscalationRung = useCallback(async (taskId) => {
    const result = await apiAdvanceEscalationRung(taskId)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.task } : t))
    return result.task
  }, [])

  const dismissEscalationAdvancePrompt = useCallback(async (taskId) => {
    const result = await apiDismissEscalationAdvancePrompt(taskId)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.task } : t))
    return result.task
  }, [])

  const resolveEscalation = useCallback(async (taskId) => {
    const task = tasks.find(t => t.id === taskId)
    const result = await apiResolveEscalation(taskId)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.task } : t))
    logActivity('escalation_resolved', task)
    return result.task
  }, [tasks])

  // Active children of pinned projects surface in the main list with a
  // parent-project badge. Pinning a project doesn't auto-promote its
  // children — each child has its own `child_visibility` setting.
  const pinnedProjects = tasks.filter(t => t.status === 'project' && t.pinned_to_today)
  const pinnedProjectIds = new Set(pinnedProjects.map(p => p.id))
  // Active children of pinned projects, MINUS any that are blocked by
  // an incomplete sibling. Blocked subs only appear in the Projects
  // drill-down so the pinned section stays focused on "what can I do
  // right now?".
  const _pinnedProjectIds_set = pinnedProjectIds // alias for closure clarity
  const _tasksById_local = new Map(tasks.map(t => [t.id, t]))
  const _isBlockedLocal = (t) => {
    const blockers = Array.isArray(t.blocked_by) ? t.blocked_by : []
    if (blockers.length === 0) return false
    return blockers.some(id => {
      const b = _tasksById_local.get(id)
      return b && b.status !== 'done'
    })
  }
  const activeChildrenOfPinned = tasks.filter(t =>
    t.parent_id && _pinnedProjectIds_set.has(t.parent_id) &&
    t.child_visibility === 'active' &&
    isActiveTask(t) &&
    !_isBlockedLocal(t)
  )

  // Pre-2026-05-17: openTasks unconditionally filtered out children of pinned
  // projects so they wouldn't double-render (once in the regular section,
  // once under the project card). That left desktop with NO way to surface
  // them — the Kanban path doesn't draw a ProjectPinnedSection. Now openTasks
  // ignores pinning for ACTIVE subs; the mobile renderer filters them via
  // `isPinnedChild` and shows them under the project card, and desktop shows
  // them in their natural columns. BACKSTAGE subs are filtered unconditionally
  // — those should never appear in the main list (only inside the Projects
  // drill-down), regardless of platform or whether the parent is pinned.
  const isPinnedChild = (t) => t.parent_id && pinnedProjectIds.has(t.parent_id) && t.child_visibility === 'active'
  const isBackstageSub = (t) => {
    if (!t.parent_id) return false
    if (t.child_visibility !== 'backstage') return false
    const parent = tasks.find(x => x.id === t.parent_id)
    return parent?.status === 'project'
  }
  // A sub is "blocked" when any of its declared blockers is not yet
  // completed. Blocked subs are hidden from the main list (mobile +
  // desktop) and only visible inside the Projects drill-down, where
  // they render with a "⏸ waits on X, Y" indicator. The blocker list
  // is `blocked_by` (array of task ids), set per-sub via the edit
  // modal or Quokka. Cycles are prevented at write time.
  const tasksById = new Map(tasks.map(t => [t.id, t]))
  const isBlockedSub = (t) => {
    const blockers = Array.isArray(t.blocked_by) ? t.blocked_by : []
    if (blockers.length === 0) return false
    return blockers.some(id => {
      const b = tasksById.get(id)
      return b && b.status !== 'done'
    })
  }

  const openTasks = tasks.filter(t => isActiveTask(t) && !isBackstageSub(t) && !isBlockedSub(t))
  const staleTasks = openTasks.filter(t => isStale(t))
  const snoozedTasks = openTasks.filter(t => isSnoozed(t))
  const waitingTasks = openTasks.filter(t => (t.status === 'waiting') && !isStale(t) && !isSnoozed(t))
  const doingTasks = openTasks.filter(t => t.status === 'doing' && !isStale(t) && !isSnoozed(t))
  const upNextTasks = openTasks.filter(t => t.status !== 'waiting' && t.status !== 'doing' && !isStale(t) && !isSnoozed(t))

  return {
    tasks,
    setTasks,
    openTasks,
    staleTasks,
    snoozedTasks,
    waitingTasks,
    doingTasks,
    upNextTasks,
    pinnedProjects,
    activeChildrenOfPinned,
    isPinnedChild,
    isBlockedSub,
    addTask,
    addSpawnedTasks,
    completeTask,
    snoozeTask,
    unsnoozeTask,
    replaceTask,
    updateTask,
    uncompleteTask,
    changeStatus,
    clearCompleted,
    deleteTask,
    clearAll,
    hydrateTasks,
    setProjectPinned,
    setProjectNagAllowed,
    setTaskParent,
    setChildVisibility,
    logProjectSession,
    setEscalationRungs,
    logEscalationAttempt,
    advanceEscalationRung,
    dismissEscalationAdvancePrompt,
    resolveEscalation,
  }
}

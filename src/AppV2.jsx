import { scheduleWidgetSnapshot } from './widgetSync'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ListChecks } from 'lucide-react'
import { App as CapacitorApp } from '@capacitor/app'
import { isNativeShell } from './apiConfig'
import { wireNativePushTapHandler, refreshNativePushRegistration } from './nativePush'
import { syncReminders } from './remindersSync'
import { refreshLocalReminders } from './localReminders'
import Header from './components/Header'
import ModalShell from './components/ModalShell'
import BottomTabs from './components/BottomTabs'
import SystemMenu from './components/SystemMenu'
import SpacesHub from './components/SpacesHub'
import EmptyState from './components/EmptyState'
import SectionLabel from './components/SectionLabel'
import TaskCard from './components/TaskCard'
import SnoozeModal from './components/SnoozeModal'
import AddTaskModal from './components/AddTaskModal'
import EditTaskModal from './components/EditTaskModal'
import ReframeModal from './components/ReframeModal'
import WhatNowModal from './components/WhatNowModal'
import SettingsModal from './components/SettingsModal'
import ProjectsView from './components/ProjectsView'
import DoneList from './components/DoneList'
import ActivityLog from './components/ActivityLog'
import NotificationsModal from './components/NotificationsModal'
import RoutinesModal from './components/RoutinesModal'
import { setArrivalHandler } from './alarmRules'
import KeptShell from './kept/KeptShell'
import KeptDesktop from './kept/KeptDesktop'
import QuickEditTask from './kept/QuickEditTask'
import SuggestionsModal from './components/SuggestionsModal'
import GrowthAreasModal from './components/GrowthAreasModal'
import NotesModal from './components/NotesModal'
import RemindersView from './kept/RemindersView'
import ListsModal from './components/ListsModal'
import PackagesModal from './components/PackagesModal'
import AdviserModal from './components/AdviserModal'
import AnalyticsModal from './components/AnalyticsModal'
import KanbanBoard from './components/KanbanBoard'
import ProjectPinnedSection from './components/ProjectPinnedSection'
import StackSection from './components/StackSection'
import TaskListToolbar from './components/TaskListToolbar'
import MarkdownImportModal from './components/MarkdownImportModal'
import ScanScheduleModal from './components/ScanScheduleModal'
import WeekStrip from './components/WeekStrip'
import Toast from './components/Toast'
import FloatingCapture from './components/FloatingCapture'
import ConfirmDialog from './components/ConfirmDialog'
import TicTacToe from './components/TicTacToe'
import { useTasks } from './hooks/useTasks'
import { useRoutines, suggestSpawnDueDates } from './hooks/useRoutines'
import { useServerSync } from './hooks/useServerSync'
import { useExternalSync } from './hooks/useExternalSync'
import { useSizeAutoInfer } from './hooks/useSizeAutoInfer'
import { useCrisisTriage } from './hooks/useCrisisTriage'
import { useRealityCheck } from './hooks/useRealityCheck'
import { useToastPrefetch } from './hooks/useToastPrefetch'
import { usePackages } from './hooks/usePackages'
import { useNotes } from './hooks/useNotes'
import { useLists } from './hooks/useLists'
import { useAdviser } from './hooks/useAdviser'
import { useIsDesktop } from './hooks/useIsDesktop'
import { useWeather } from './hooks/useWeather'
import { useTrelloSync } from './hooks/useTrelloSync'
import { useNotionSync } from './hooks/useNotionSync'
import { useGCalSync } from './hooks/useGCalSync'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { inferSize, trelloUpdateCard, serverSkipAdvanceTask, gmailApprove, gmailDismiss, mergeTasks as apiMergeTasks, addTombstones, remoteLinksOf } from './api'
import { loadLabels, loadSettings, saveSettings, saveLabels, sortTasks, computeDailyStats, logActivity, localYMD, uuid, LABEL_COLORS, isCrisisTask } from './store'
import { planCompleteMany } from './completeMany'
import { canCreditYesterday, creditYesterday, completeAsYesterday } from './creditYesterday'
import { TERMINAL_STATUSES } from './loopSpawnStatus'
import { localDateTimeValue, nextHalfHour } from './dates'
import { computeRecords } from './scoring'
import { openInstancesForDay, doneInstancesOnDay, isCycleTask, loopMode, withAutopilot } from './loopModes'
import { applyTheme, watchSystemTheme } from './theme'
import './AppV2.css'

// How long the spawn pass waits for the server before showing the day's loops
// from this device's copy.
const OFFLINE_SPAWN_MS = 4000

export default function AppV2() {
  const [snoozeTarget, setSnoozeTarget] = useState(null)
  const [reframeTarget, setReframeTarget] = useState(null)
  const [editTarget, setEditTarget] = useState(null)
  // Kept gets a chip-language quick editor; "More options" flips to the full
  // EditTaskModal for advanced config. Reset whenever the edit target clears.
  const [editFull, setEditFull] = useState(false)
  useEffect(() => { if (!editTarget) setEditFull(false) }, [editTarget])
  const [showAdd, setShowAdd] = useState(false)
  // Every fresh Add-modal open gets a new key so useTaskForm's internal state
  // (title/notes/tags/size/energy) can't leak from a previous entry — the
  // modal is permanently mounted (see render below) so a stale open/close
  // toggle alone never resets it. `draft` seeds the form when handed off
  // from ThrowSheet's "More options" (previously dropped on the floor).
  const [addModalKey, setAddModalKey] = useState(0)
  const [addInitialDraft, setAddInitialDraft] = useState(null)
  const openAddModal = useCallback((draft = null) => {
    setAddInitialDraft(draft)
    setAddModalKey(k => k + 1)
    setShowAdd(true)
  }, [])
  const [toast, setToast] = useState(null)
  const [showWhatNow, setShowWhatNow] = useState(false)
  // Bottom-tab navigation state. 'today' = main task list, 'spaces' =
  // SpacesHub picker for Projects/Routines/Knowledge. Mobile only —
  // desktop keeps Kanban + side drawer. Modal-driven sub-destinations
  // (the existing ProjectsView etc.) reset activeTab to 'today' on
  // their close so the tab indicator never lies about where the user is.
  const [activeTab, setActiveTab] = useState('today')
  // Anchored-popover off the header ⚙ icon. Hosts Settings, Analytics,
  // Done, Suggestions, Activity log. Replaces the legacy ⋯ More menu
  // sheet; the ⋯ button is gone and the ⚙ icon takes its slot.
  const [systemMenuOpen, setSystemMenuOpen] = useState(false)
  // When the user is on the Spaces tab and every spaces-related surface
  // (hub + sub-destinations launched from it) has closed, snap the tab
  // indicator back to 'today'. Safety net so the active-tab pill never
  // claims "spaces" while the user is actually looking at the Today
  // list. Effect runs after each render — no race with the close
  // handlers that fire synchronously.
  const [showSettings, setShowSettings] = useState(false)
  const [showProjects, setShowProjects] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [showActivityLog, setShowActivityLog] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showMarkdownImport, setShowMarkdownImport] = useState(false)
  const [showScanSchedule, setShowScanSchedule] = useState(false)
  const [updateVersion, setUpdateVersion] = useState(null)
  // SpacesHub is the destination for the Spaces tab. Opens a picker
  // for Projects / Routines / Knowledge; tapping a row closes the hub
  // and launches the existing dedicated modal. C-upgrade replaces the
  // picker rows with rich preview cards but keeps the contract.
  const [spacesHubOpen, setSpacesHubOpen] = useState(false)
  const [showRoutines, setShowRoutines] = useState(false)
  // "New loop" entry points open RoutinesModal directly in the blank form
  // (list-first made the flow New loop -> list -> New routine).
  const [routinesOpenToForm, setRoutinesOpenToForm] = useState(false)
  const [editRoutineId, setEditRoutineId] = useState(null)
  // The mode a loop page asked the editor to open on (BOOM-35 audit): tapping
  // Practice on a loop's page should land on Practice, not on what it was.
  const [editRoutineMode, setEditRoutineMode] = useState(null)
  const [showPackages, setShowPackages] = useState(false)
  const [showAdviser, setShowAdviser] = useState(false)
  // One-shot input draft handed to AdviserModal when opened via a
  // pre-seeded entry point (currently the Knowledge menu item).
  const [adviserDraftSeed, setAdviserDraftSeed] = useState('')
  const [showAnalytics, setShowAnalytics] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [showGrowthAreas, setShowGrowthAreas] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [showLists, setShowLists] = useState(false)
  const [showReminders, setShowReminders] = useState(false)
  // 7-day strip visibility — single source of truth. Date tap toggles
  // it in all themes. Two settings can seed the initial state on load:
  //   - week_strip_always_open: explicit "open by default" toggle
  //   - show_week_strip: legacy non-terminal setting (light/dark default
  //     is true). Either being on means "start with the strip open".
  const [weekStripShown, setWeekStripShown] = useState(() => {
    const s = loadSettings()
    return !!s.week_strip_always_open || !!s.show_week_strip
  })
  // Which home-stats detail section is expanded: 'today' | null
  const [statsDetail, setStatsDetail] = useState(null)
  const [expandedTaskId, setExpandedTaskId] = useState(null)
  const [activeFilter, setActiveFilter] = useState('all')
  const [sortBy, setSortBy] = useState(() => loadSettings().sort_by || 'age')
  const [labels, setLabels] = useState(() => loadLabels())
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const searchTimerRef = useRef(null)
  // Adviser conversation state lives at the App level so it survives modal
  // open/close — user can pop in, ask something, close, come back to the
  // same thread. Server session TTL still governs the staged-plan life.
  const adviserState = useAdviser()
  const isDesktop = useIsDesktop()
  const weather = useWeather()

  // Hidden tic-tac-toe Easter egg. Triggered by either: 7-tap the Build
  // row in Settings → Logs (Android-build-number metaphor) OR say "want
  // to play a game" / "wanna play a game" to Quokka.
  const [tttOpen, setTttOpen] = useState(false)
  const openEasterEgg = useCallback(() => setTttOpen(true), [])
  const [collapsedSections, setCollapsedSections] = useState(() => loadSettings().collapsed_sections || {})
  const toggleSection = useCallback((name) => {
    setCollapsedSections(prev => {
      const next = { ...prev, [name]: !prev[name] }
      const merged = { ...loadSettings(), collapsed_sections: next }
      saveSettings(merged)
      return next
    })
  }, [])
  // Per-project collapse state for the pinned-projects section. Keyed by
  // project id so each pinned project can fold its sub list independently
  // (useful when you have multiple pinned and only want one expanded).
  // Persisted in settings → survives reloads + cross-device sync.
  const [collapsedPinnedProjects, setCollapsedPinnedProjects] = useState(() => loadSettings().collapsed_pinned_projects || {})
  const togglePinnedProjectCollapse = useCallback((projectId) => {
    setCollapsedPinnedProjects(prev => {
      const next = { ...prev, [projectId]: !prev[projectId] }
      const merged = { ...loadSettings(), collapsed_pinned_projects: next }
      saveSettings(merged)
      return next
    })
  }, [])

  // Safety net for the Spaces tab indicator. The hub launches Projects /
  // Routines / Adviser (Knowledge) modals, which close independently.
  // When all of them AND the hub itself are closed, snap activeTab back
  // to 'today' so the bottom-tab pill never claims 'spaces' over an
  // empty Today list.
  useEffect(() => {
    if (activeTab === 'spaces' && !spacesHubOpen && !showProjects && !showRoutines && !showAdviser) {
      setActiveTab('today')
    }
  }, [activeTab, spacesHubOpen, showProjects, showRoutines, showAdviser])

  // Mark the document so v2-namespaced tokens activate. Also apply the saved
  // theme on mount so the rendered UI matches whatever the Settings theme
  // picker reads — without this, settings.theme could be 'dark'/'terminal'
  // (carried over from another device or previous session) but data-theme
  // would be unset, making the modal say one thing while the rest of the
  // app renders another.
  useEffect(() => {
    document.documentElement.setAttribute('data-ui', 'v2')
    applyTheme(loadSettings().theme)
    // Live-follow: a 'system'/'kept-system' preference re-paints when the OS
    // flips light/dark while the app is open (e.g. an automatic sunset dark
    // mode) instead of only resolving once at load. No-ops for a concrete
    // light/dark preference. Reads loadSettings().theme fresh on each OS
    // change so it always sees whatever the user has picked most recently.
    const unwatch = watchSystemTheme(() => loadSettings().theme)
    return () => {
      document.documentElement.removeAttribute('data-ui')
      unwatch()
    }
  }, [])

  // Shared task + routine state — same hooks v1 uses, no fork.
  const {
    tasks, setTasks, addTask, addSpawnedTasks, completeTask, snoozeTask, unsnoozeTask, replaceTask, updateTask,
    uncompleteTask, changeStatus, deleteTask, clearCompleted, clearAll,
    staleTasks, snoozedTasks, waitingTasks, doingTasks, upNextTasks, hydrateTasks,
    pinnedProjects, activeChildrenOfPinned, isPinnedChild,
    setProjectPinned, setTaskParent, setChildVisibility, logProjectSession,
    setEscalationRungs, logEscalationAttempt, advanceEscalationRung,
    dismissEscalationAdvancePrompt, resolveEscalation,
  } = useTasks()
  const {
    routines, addRoutine, deleteRoutine, togglePause, updateRoutine,
    completeRoutine, uncompleteRoutine, adjustRoutineHistory, spawnDueTasks, spawnNow, logHabit, skipCycle, pushLoopOut, deferLoopCycle, markRoutineDayDone, unmarkRoutineDayDone, skipRoutineDay, hydrateRoutines,
  } = useRoutines()

  // Background work that must keep running even when v2 is the active shell:
  // notifications, AI inference, external (Trello/Notion) outbound sync,
  // package polling + delivery notifications.
  useExternalSync(tasks, updateTask)
  // The iOS Today widget (BOOM-61): keep its snapshot in step with Today.
  // widgetSync writes only after a server hydrate, and flushes on background.
  useEffect(() => { scheduleWidgetSnapshot({ tasks, routines }) }, [tasks, routines])
  useSizeAutoInfer(tasks, updateTask, labels)
  // Critical triage auto-breakdown — same background-net pattern as the
  // sizer: any task that lands with the critical label and no triage pass
  // gets one.
  useCrisisTriage(tasks, updateTask)
  // DIY-or-hire Reality check — repair/construction-shaped tasks get one
  // blunt hire-out-by-default verdict, automatically.
  useRealityCheck(tasks, updateTask)

  // Terminology reconciler (2026-07-14): the Critical tag's default label was
  // renamed prio → critical the same day the feature shipped. loadLabels()
  // never merges defaults into existing installs, so any 'prio' remnants from
  // the few hours the old name was live get re-pointed here: the seeded label
  // (id + name), any task tags carrying 'prio', and a stored
  // crisis_label='prio'. Idempotent and self-extinguishing — once no 'prio'
  // remains it's a pure no-op. Safe to delete after prod data can't contain
  // 'prio' anymore (same lifecycle as the theme migration shims).
  useEffect(() => {
    const hasPrioLabel = labels.some(l => l.id === 'prio' && l.name === 'prio')
    const prioTasks = tasks.filter(t => Array.isArray(t.tags) && t.tags.includes('prio'))
    const settingsNow = loadSettings()
    const prioSetting = settingsNow.crisis_label === 'prio'
    if (!hasPrioLabel && prioTasks.length === 0 && !prioSetting) return
    if (hasPrioLabel) {
      const next = labels.some(l => l.id === 'critical')
        ? labels.filter(l => l.id !== 'prio')
        : labels.map(l => (l.id === 'prio' && l.name === 'prio') ? { ...l, id: 'critical', name: 'critical' } : l)
      setLabels(next)
      saveLabels(next)
    }
    for (const t of prioTasks) {
      updateTask(t.id, { tags: Array.from(new Set(t.tags.map(id => id === 'prio' ? 'critical' : id))) })
    }
    if (prioSetting) saveSettings({ ...settingsNow, crisis_label: 'critical' })
  }, [tasks, labels, updateTask])
  const prefetchToast = useToastPrefetch(tasks, updateTask)

  // Routine-id set for routines with an active instance on the list. Drives
  // the "Already on list" disabled state on the RoutinesModal Spawn now button.
  const activeRoutineIds = useMemo(() => {
    const s = new Set()
    for (const t of tasks) {
      if (t.routine_id && !['done', 'completed', 'cancelled'].includes(t.status)) {
        s.add(t.routine_id)
      }
    }
    return s
  }, [tasks])
  const { packages, addPackage, editPackage, removePackage, refresh: refreshPackage, refreshAll: refreshAllPackages } = usePackages()
  // Notes — free-floating, no task semantics. Server-backed via dedicated
  // endpoints; reload() rides hydrateFromServer so cross-device edits land.
  const { notes, loading: notesLoading, reload: reloadNotes, addNote, editNote, removeNote } = useNotes()
  const {
    lists, sources: listSources, loading: listsLoading, reload: reloadLists,
    addList, editList, removeList, reorderLists,
    addSource: addListSource, expandSource: expandListSource, removeSource: removeListSource,
  } = useLists()
  const pinnedNotes = useMemo(() => notes.filter(n => n.pinned), [notes])
  // Trello status push lives at this level so handleComplete / status-change
  // / handleUncomplete can fire it for any task with a linked Trello card.
  const { pushStatusToTrello, syncTrello, syncing: trelloSyncing } = useTrelloSync(tasks, setTasks, changeStatus)
  // Notion + GCal pull-syncs. Both also auto-fire on mount + visibility-change
  // when configured — matching v1 behavior. v2 previously didn't run them at
  // all, so the dev image was silently missing inbound Notion/GCal sync.
  const { syncing: notionSyncing, syncNotion, routineSuggestions, dismissSuggestion, acceptSuggestion } = useNotionSync(tasks, setTasks)
  const { syncing: gcalSyncing, syncGCal } = useGCalSync(tasks, setTasks)

  // Server hydration + cross-client sync. Mirror v1's hydrateFromServer so
  // settings + labels stay in localStorage when other clients update them.
  //
  // Note on theme: `useServerSync` owns the localStorage write for settings
  // and has a theme-preservation guard (theme is device-local; a stale
  // server snapshot shouldn't overwrite a fresh local pick). Don't call
  // `saveSettings(data.settings)` here — it'd bypass that guard. We only
  // mirror downstream React state that depends on server-side settings.
  const serverHydratedRef = useRef(false)
  // The day the spawn pass last had server data for (see the pass below).
  // null = the server hasn't answered yet.
  const [spawnDay, setSpawnDay] = useState(null)
  const hydrateFromServer = useCallback((data, base) => {
    serverHydratedRef.current = true
    setSpawnDay(localYMD())
    if (data.tasks) hydrateTasks(data.tasks, base?.tasks)
    if (data.routines) hydrateRoutines(data.routines, base?.routines)
    // Notes live on their own endpoint (not in the bulk blob) — refresh them
    // on the same cadence so a note left on another device shows up.
    reloadNotes()
    reloadLists()
    if (data.settings) {
      if (data.settings.sort_by) setSortBy(data.settings.sort_by)
    }
    if (data.labels) {
      saveLabels(data.labels)
      setLabels(data.labels)
    }
  }, [hydrateTasks, hydrateRoutines, reloadNotes, reloadLists])

  const { flush: flushSync, checkVersion, syncStatus, queueLength, clearQueue: clearSyncQueue, refetch: refetchFromServer } = useServerSync(tasks, routines, hydrateFromServer, (newVersion) => {
    setUpdateVersion(newVersion)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => {
        for (const r of regs) r.unregister()
      })
    }
    setTimeout(() => window.location.reload(), 1000)
  })

  // Check app version whenever a view/modal opens — same cadence v1 uses.
  // Catches stale clients without waiting for the next SSE/sync round-trip.
  useEffect(() => {
    if (showSettings || showDone || showAnalytics || showRoutines || showActivityLog || showPackages || showProjects || showAdviser || showSuggestions || showGrowthAreas || showNotes || showLists || editTarget || showAdd || showWhatNow || showMarkdownImport || showScanSchedule) {
      checkVersion()
    }
  }, [showSettings, showDone, showAnalytics, showRoutines, showActivityLog, showPackages, showProjects, showAdviser, showSuggestions, showGrowthAreas, showNotes, showLists, editTarget, showAdd, showWhatNow, showMarkdownImport, showScanSchedule, checkVersion])

  // Deep-link handler. Notifications come in as `/?task=<id>` (task tap),
  // `/?suggestions=1` (routine_suggestion push), or `/?adviser=...` (plan
  // ready). On the web these arrive in `window.location.search`; in the native
  // shell a Pushover tap opens `boomerang://?task=<id>`, delivered by
  // @capacitor/app's appUrlOpen (below) — both feed this one applier.
  const applyDeepLink = useCallback((search) => {
    const params = new URLSearchParams(search || '')
    const taskId = params.get('task')
    const wantSuggestions = params.get('suggestions') === '1'
    const wantAdviser = params.has('adviser')
    // The Today widget opens boomerang://?open=today (BOOM-61).
    if (params.get('open') === 'today') window.dispatchEvent(new Event('boom-open-today'))
    if (!taskId && !wantSuggestions && !wantAdviser) return
    // Strip the query from the visible URL so a reload doesn't re-trigger
    // (web only; the native WebView URL is capacitor://localhost and unaffected).
    if (!isNativeShell()) {
      const visible = new URLSearchParams(window.location.search)
      visible.delete('task'); visible.delete('suggestions'); visible.delete('adviser')
      const s = visible.toString()
      window.history.replaceState({}, '', `/${s ? `?${s}` : ''}${window.location.hash}`)
    }
    if (taskId) {
      const task = tasks.find(t => t.id === taskId)
      if (task) setEditTarget(task)
      import('./api').then(({ markNotificationTap }) => {
        markNotificationTap?.(taskId).catch(() => {})
      }).catch(() => {})
    }
    if (wantSuggestions) setShowSuggestions(true)
    if (wantAdviser) setShowAdviser(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks])

  // Web / initial-load deep link.
  useEffect(() => {
    applyDeepLink(window.location.search)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Native custom-scheme deep link (boomerang://?task=<id>) from a Pushover
  // tap. Handles both cold start (getLaunchUrl) and warm (appUrlOpen). Runs
  // ONCE — the handler is read through a ref so a tasks change doesn't re-fire
  // getLaunchUrl and re-open the launch task.
  const applyDeepLinkRef = useRef(applyDeepLink)
  applyDeepLinkRef.current = applyDeepLink
  useEffect(() => {
    if (!isNativeShell()) return
    let listener
    const parseSearch = (url) => {
      const q = String(url || '').split('?')[1]
      return q ? `?${q}` : ''
    }
    CapacitorApp.getLaunchUrl().then((res) => {
      if (res?.url) applyDeepLinkRef.current(parseSearch(res.url))
    }).catch(() => {})
    CapacitorApp.addListener('appUrlOpen', (event) => {
      applyDeepLinkRef.current(parseSearch(event?.url))
    }).then((l) => { listener = l }).catch(() => {})
    // Native APNs banner taps route through the same deep-link applier.
    const unwirePush = wireNativePushTapHandler((search) => applyDeepLinkRef.current(search))
    // Keep the device's APNs registration fresh (tokens can rotate) — only
    // acts when permission is already granted, so it never prompts.
    refreshNativePushRegistration()
    // Apple Reminders two-way sync. EventKit is device-local, so this can only
    // run while the app is in the foreground — on launch and on every
    // resume, which is also when a reminder captured by Siri since the last
    // look should appear. A no-op without granted access, so it never prompts.
    syncReminders()
    const onResume = CapacitorApp.addListener('resume', () => { syncReminders() })
    return () => {
      listener?.remove?.(); unwirePush()
      onResume?.then?.((l) => l.remove?.()).catch?.(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Streak-anchor maintenance: persist the earliest-known activity date so
  // the streak floor can never move FORWARD when old records are deleted
  // (dismissing old Gmail imports shortened a 36-day rally to 27). Seeds
  // from the oldest task + earliest active analytics day. Only ever writes
  // a smaller date.
  //
  // MUST wait for server hydration: tasks fill from localStorage before the
  // server GET resolves, so without the gate this ran against a local
  // settings blob that didn't have the server's anchor yet, wrote its own
  // LATER date, and flushSync() clobbered the server's earlier anchor
  // (incident: a Quokka-set repair anchor was overwritten on next app load).
  // Post-hydration, loadSettings() reflects the server-merged blob and the
  // backward-only check actually protects.
  const anchorCheckedRef = useRef(false)
  useEffect(() => {
    if (anchorCheckedRef.current || !serverHydratedRef.current || tasks.length === 0) return
    anchorCheckedRef.current = true
    ;(async () => {
      let earliest = null
      for (const t of tasks) {
        if (!t.created_at) continue
        const d = new Date(t.created_at)
        if (Number.isFinite(d.getTime()) && (!earliest || d < earliest)) earliest = d
      }
      try {
        const res = await fetch('/api/analytics/history?days=365')
        if (res.ok) {
          const hist = await res.json()
          const first = (hist?.daily || []).find(x => (x.tasks || 0) > 0)
          if (first?.day) {
            const d = new Date(`${first.day}T12:00:00`)
            if (!earliest || d < earliest) earliest = d
          }
        }
      } catch { /* tasks-only seed is fine */ }
      if (!earliest) return
      const ymd = localYMD(earliest)
      const cur = loadSettings()
      if (!cur.streak_anchor || ymd < cur.streak_anchor) {
        saveSettings({ ...cur, streak_anchor: ymd })
        flushSync()
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks])

  // (Stuck-open loops are no longer silently reconciled on load — the user
  // reviews and fixes them per-day on the loop's detail page, or fixes all at
  // once via Quokka's reconcile_loops. See loopGaps + the Loops "needs
  // attention" surface.)

  // Spawn due routine tasks: once the server has answered, when a new day
  // starts, and when routines change. Auto-roll routines bump an existing active
  // instance forward instead of spawning a duplicate — see
  // useRoutines.spawnDueTasks + wiki/Activity-Prompts.md.
  //
  // It must WAIT for the server (BOOM-76). It used to run on this device's saved
  // copy at launch, and the first hydrate then threw the result away. When the
  // routines came back unchanged, nothing ran it again, so the day's tasks
  // never appeared. `spawnDay` changes on the first hydrate of each day, which
  // is what re-runs it. Not on every hydrate: SSE echoes must not re-enter the
  // one code path that makes tasks.
  useEffect(() => {
    if (!spawnDay) return
    const { spawned, rolled, closed } = spawnDueTasks(tasks, { close: serverHydratedRef.current })
    for (const { taskId, updates } of rolled) updateTask(taskId, updates, { log: false })
    // The loop was already marked done for these; the task closes as of that
    // mark. completeTask, not handleComplete: the loop is stamped already.
    for (const { task, stamp } of closed) {
      completeTask(task.id)
      updateTask(task.id, { completed_at: stamp }, { log: false })
      if (task.trello_card_id) pushStatusToTrello(task, 'done')
    }
    if (spawned.length > 0) {
      addSpawnedTasks(spawned)
      // Offline these are only a view of the day; the first hydrate replaces them.
      if (!serverHydratedRef.current) return
      suggestSpawnDueDates(spawned, routines).then(moved => {
        for (const { id, due_date } of moved) updateTask(id, { due_date }, { log: false })
      }).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routines, spawnDay])

  // Server not answering: show the day's loops from this device's copy anyway.
  useEffect(() => {
    const t = setTimeout(() => setSpawnDay(d => d ?? `offline ${localYMD()}`), OFFLINE_SPAWN_MS)
    return () => clearTimeout(t)
  }, [])

  // Left open past midnight. Re-read the server first, so a loop finished on
  // another device isn't made again here; that hydrate moves spawnDay on.
  // Coming back to a hidden app already hydrates (useServerSync).
  const refetchRef = useRef(refetchFromServer)
  useEffect(() => { refetchRef.current = refetchFromServer })
  useEffect(() => {
    const id = setInterval(() => {
      if (!serverHydratedRef.current || document.visibilityState !== 'visible') return
      if (localYMD() !== spawnDay) refetchRef.current()
    }, 60000)
    return () => clearInterval(id)
  }, [spawnDay])

  // Keep the DEVICE's local notification schedule in step with tasks + loops.
  //
  // Local notifications already handed to iOS keep firing with the app closed
  // and the phone offline, so this refresh exists only to reflect EDITS — the
  // alarms themselves never depend on it running. Debounced because the task
  // list churns during a sync and re-scheduling on every intermediate state
  // would cancel-and-re-add dozens of times for one settled result.
  useEffect(() => {
    if (!isNativeShell()) return
    const t = setTimeout(() => { refreshLocalReminders(tasks, routines) }, 1500)
    return () => clearTimeout(t)
  }, [tasks, routines])

  // Filter + sort. activeFilter = 'all' | 'routines' | <label-id>; sortBy
  // persists via settings.sort_by. Routines is a header pill that opens the
  // RoutinesModal rather than filtering — list never sees that value.
  const filterTasks = useCallback((list) => {
    if (activeFilter === 'all') return list
    return list.filter(t => Array.isArray(t.tags) && t.tags.includes(activeFilter))
  }, [activeFilter])

  // On mobile, active children of pinned projects render inside the
  // ProjectPinnedSection so we filter them out of the regular sections to
  // avoid double-display. On desktop, the Kanban has no pinned-projects
  // section, so the children show in their natural status columns.
  const dropPinnedChildren = (list) => isDesktop ? list : list.filter(t => !isPinnedChild(t))
  // Stack members render in their own grouped StackSection (mobile), so drop
  // them from the regular ACTIVE sections to avoid double-display. They stay in
  // the Snoozed section pre-trigger (consistent with trigger_time semantics —
  // the group only surfaces once members un-snooze). On desktop the Kanban has
  // no StackSection, so members show in their natural columns.
  const stackRoutineIds = new Set(
    routines.filter(r => Array.isArray(r.members) && r.members.length > 0).map(r => r.id),
  )
  const isStackMember = (t) => !!t.routine_id && stackRoutineIds.has(t.routine_id)
  const dropStackMembers = (list) => isDesktop ? list : list.filter(t => !isStackMember(t))
  const sortedDoing = sortTasks(dropStackMembers(dropPinnedChildren(filterTasks(doingTasks))), sortBy)
  const sortedStale = sortTasks(dropStackMembers(dropPinnedChildren(filterTasks(staleTasks))), sortBy)
  const sortedUpNext = sortTasks(dropStackMembers(dropPinnedChildren(filterTasks(upNextTasks))), sortBy)
  const sortedWaiting = sortTasks(dropStackMembers(dropPinnedChildren(filterTasks(waitingTasks))), sortBy)
  const sortedSnoozed = sortTasks(dropPinnedChildren(filterTasks(snoozedTasks)), sortBy)

  // Group surfaced stack members into cycles for the grouped display. A cycle
  // is the (routine_id, due_date) set; it surfaces once at least one member is
  // un-snoozed. Progress = done/total across the cycle.
  const stackGroups = (() => {
    if (isDesktop) return []
    const now = Date.now()
    const isSnoozed = (t) => t.snoozed_until && new Date(t.snoozed_until).getTime() > now
    const byCycle = new Map()
    for (const t of tasks) {
      if (!isStackMember(t)) continue
      if (['backlog', 'project', 'cancelled'].includes(t.status)) continue
      const key = `${t.routine_id}|${t.due_date || ''}`
      if (!byCycle.has(key)) {
        byCycle.set(key, {
          key,
          routine: routines.find(r => r.id === t.routine_id),
          dueDate: t.due_date,
          tasks: [],
        })
      }
      byCycle.get(key).tasks.push(t)
    }
    const groups = []
    for (const g of byCycle.values()) {
      const active = g.tasks.filter(t => t.status !== 'done')
      const surfaced = sortTasks(filterTasks(active.filter(t => !isSnoozed(t))), sortBy)
      if (surfaced.length === 0) continue
      const total = g.tasks.length
      const doneCount = total - active.length
      groups.push({ ...g, surfaced, total, doneCount })
    }
    groups.sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'))
    return groups
  })()
  const backlogTasks = sortTasks(filterTasks(tasks.filter(t => t.status === 'backlog')), sortBy)
  const projectTasks = sortTasks(filterTasks(tasks.filter(t => t.status === 'project')), sortBy === 'age' ? 'name' : sortBy)

  const handleSortChange = useCallback((value) => {
    setSortBy(value)
    saveSettings({ ...loadSettings(), sort_by: value })
    flushSync()
  }, [flushSync])

  // Debounced search against /api/tasks?q=. Mirrors v1's pattern. Empty
  // query clears the result set; results=null means "search inactive."
  const handleSearchChange = useCallback((query) => {
    setSearchQuery(query)
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    if (!query.trim()) { setSearchResults(null); return }
    searchTimerRef.current = setTimeout(() => {
      fetch(`/api/tasks?q=${encodeURIComponent(query.trim())}`)
        .then(res => res.ok ? res.json() : [])
        .then(results => setSearchResults(results))
        .catch(() => setSearchResults(null))
    }, 300)
  }, [])

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false)
    setSearchQuery('')
    setSearchResults(null)
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
  }, [])
  const totalActive = sortedDoing.length + sortedStale.length + sortedUpNext.length + sortedWaiting.length
  const todayStr = new Date().toDateString()
  const todayCount = tasks.filter(t => t.status === 'done' && t.completed_at && new Date(t.completed_at).toDateString() === todayStr).length
  const hasDone = todayCount > 0 || tasks.some(t => t.status === 'done')
  // Mini-ring driven by the day's completion count. Points and the streak
  // ring went with points/rally on 2026-11-15 (BOOM-33).
  const settingsForRings = loadSettings()
  const dailyStats = computeDailyStats(tasks, settingsForRings)
  const records = useMemo(() => computeRecords(tasks), [tasks])
  // Kept presents the Boomerang IA (bottom-nav shell) on mobile. Desktop
  // keeps the Kanban + drawer for now.
  // Kept presents the Boomerang IA (KeptShell: Today/Loops/Throw/Tasks/More)
  // on mobile. Desktop keeps the standard layout until K5's command center.
  const isKept = (settingsForRings.theme || '').startsWith('kept')
  // editTarget is the snapshot captured when the editor opened. Resolve the
  // LIVE task for the editor modals so the quick-editor → "More
  // options" handoff doesn't show (and autosave back) values the chip editor
  // already changed — the full editor seeds its form from the task prop at
  // mount. Falls back to the snapshot for tasks not in local state (e.g.
  // server search results).
  const liveEditTarget = editTarget ? (tasks.find(t => t.id === editTarget.id) || editTarget) : null
  // Use the chip-language quick editor for regular tasks on mobile (Kept
  // AND Kept — the editor's --wb-* tokens bridge to the Kept palette);
  // projects/subs and "More options" fall through to the full EditTaskModal.
  const useQuickEditor = !!liveEditTarget && isKept && !isDesktop && !editFull
    && liveEditTarget.status !== 'project' && !liveEditTarget.parent_id
  // Flat ordered list for desktop keyboard nav (j/k). Mirrors the visual order:
  // doing → stale → up next → waiting → snoozed → backlog → projects.
  const visibleTasks = isDesktop
    ? [...sortedDoing, ...sortedStale, ...sortedUpNext, ...sortedWaiting, ...sortedSnoozed, ...backlogTasks, ...projectTasks]
    : []

  // No progress ring: the daily task goal it measured was removed (BOOM-46).
  const miniRingsData = []

  // Keyboard-shortcut bookkeeping. activeModals is a top-down list (latest
  // opened wins on Esc); closeTopModal pops the top one. Order matters here —
  // if two modals can be open at once (e.g. snooze on top of the task list),
  // the deeper one comes first.
  const activeModals = []
  if (snoozeTarget) activeModals.push('snooze')
  if (reframeTarget) activeModals.push('reframe')
  if (editTarget) activeModals.push('edit')
  if (showAdd) activeModals.push('add')
  if (showWhatNow) activeModals.push('whatnow')
  if (showSettings) activeModals.push('settings')
  if (showProjects) activeModals.push('projects')
  if (showDone) activeModals.push('done')
  if (showActivityLog) activeModals.push('activitylog')
  if (showNotifications) activeModals.push('notifications')
  if (showRoutines) activeModals.push('routines')
  if (showPackages) activeModals.push('packages')
  if (showAdviser) activeModals.push('adviser')
  if (showAnalytics) activeModals.push('analytics')
  if (showSuggestions) activeModals.push('suggestions')
  if (showGrowthAreas) activeModals.push('growthAreas')
  if (showNotes) activeModals.push('notes')
  if (showLists) activeModals.push('lists')
  if (showReminders) activeModals.push('reminders')
  if (spacesHubOpen) activeModals.push('spaces')
  if (systemMenuOpen) activeModals.push('systemMenu')
  if (searchOpen) activeModals.push('search')

  const closeTopModal = useCallback(() => {
    if (snoozeTarget) { setSnoozeTarget(null); return }
    if (reframeTarget) { setReframeTarget(null); return }
    if (editTarget) { setEditTarget(null); return }
    if (showAdd) { setShowAdd(false); return }
    if (showWhatNow) { setShowWhatNow(false); return }
    if (showSettings) { setShowSettings(false); return }
    if (showProjects) { setShowProjects(false); return }
    if (showDone) { setShowDone(false); return }
    if (showActivityLog) { setShowActivityLog(false); return }
    if (showNotifications) { setShowNotifications(false); return }
    if (showRoutines) { setShowRoutines(false); return }
    if (showPackages) { setShowPackages(false); return }
    if (showAdviser) { setShowAdviser(false); return }
    if (showAnalytics) { setShowAnalytics(false); return }
    if (showSuggestions) { setShowSuggestions(false); return }
    if (showGrowthAreas) { setShowGrowthAreas(false); return }
    if (showReminders) { setShowReminders(false); return }
    if (showLists) { setShowLists(false); return }
    if (showNotes) { setShowNotes(false); return }
    if (spacesHubOpen) { setSpacesHubOpen(false); setActiveTab('today'); return }
    if (systemMenuOpen) { setSystemMenuOpen(false); return }
    if (searchOpen) { handleCloseSearch(); return }
  }, [snoozeTarget, reframeTarget, editTarget, showAdd, showWhatNow, showSettings, showProjects, showDone, showActivityLog, showRoutines, showPackages, showAdviser, showAnalytics, showSuggestions, showGrowthAreas, showNotes, showLists, spacesHubOpen, systemMenuOpen, searchOpen, handleCloseSearch])

  const focusSearchInput = useCallback(() => {
    setSearchOpen(true)
    setTimeout(() => document.querySelector('.v2-toolbar-search-input')?.focus(), 60)
  }, [])

  const handleComplete = useCallback((id) => {
    const task = tasks.find(t => t.id === id)
    completeTask(id)
    setShowWhatNow(false)
    // Routine completion (a stack advances only when its last member clears).
    if (task?.routine_id) {
      const routine = routines.find(r => r.id === task.routine_id)
      const isStack = Array.isArray(routine?.members) && routine.members.length > 0
      if (!isStack) {
        // Ordinary routine: advance the cadence clock on every completion.
        completeRoutine(task.routine_id)
      } else {
        // Stack member: the cycle is the (routine_id, due_date) set. Only the
        // completion that clears the LAST member advances the cadence.
        const siblings = tasks.filter(
          t => t.routine_id === task.routine_id && t.due_date === task.due_date,
        )
        const allDone = siblings.every(s => s.id === id || s.status === 'done')
        if (allDone) completeRoutine(task.routine_id)
      }
    }
    // Push completion to Trello so the linked card moves to the done list.
    if (task?.trello_card_id) pushStatusToTrello(task, 'done')
    // Score the next-best candidate for the toast's "Next up" hint.
    // Base signal: high_priority +100, due-today/overdue +50, XS/S +20 (v1 carryover).
    // Follow-up signal: prefer tasks that look related to the one just completed —
    // shared routine_id (next instance of the same recurring task), shared
    // notion_page_id (same Notion-doc context), shared tags (related work),
    // explicit follow-up keywords in the title. Caps the follow-up bonus so
    // a wildly-overdue stranger task can still beat a same-tag low-pri future task.
    if (task) {
      const ACTIVE = ['not_started', 'doing', 'waiting']
      const candidates = tasks.filter(t =>
        t.id !== id &&
        ACTIVE.includes(t.status) &&
        !t.gmail_pending &&
        !t.notifications_muted &&
        (!t.snoozed_until || new Date(t.snoozed_until) <= new Date())
      )
      const todayStr = localYMD()
      const completedTags = new Set(task.tags || [])
      const completedTitleLower = (task.title || '').toLowerCase()
      const followUpKeywords = ['follow up', 'follow-up', 'followup', 'after ', 'next step', 'reply to', 'respond to']
      const nextUpSettings = loadSettings()
      const score = t => {
        let s = 0
        // Crisis dwarfs everything — if a crisis is open, it IS next up.
        if (isCrisisTask(t, nextUpSettings)) s += 1000
        // Impact weighting (null = the 2 baseline, same as impactRank).
        s += (t.impact ?? 2) * 25
        if (t.high_priority) s += 100
        if (t.due_date && t.due_date <= todayStr) s += 50
        if (t.size === 'XS' || t.size === 'S') s += 20
        // Follow-up signal — capped at +90 total so it tunes the order rather than dominating.
        let followUp = 0
        if (task.routine_id && t.routine_id === task.routine_id) followUp += 40
        if (task.notion_page_id && t.notion_page_id === task.notion_page_id) followUp += 25
        if (Array.isArray(t.tags) && t.tags.length > 0) {
          const sharedTags = t.tags.filter(tag => completedTags.has(tag)).length
          if (sharedTags > 0) followUp += Math.min(60, sharedTags * 30)
        }
        const titleLower = (t.title || '').toLowerCase()
        if (followUpKeywords.some(kw => titleLower.includes(kw))) followUp += 35
        // "After X" / "X follow-up" style — title mentions the completed task's title.
        if (completedTitleLower && completedTitleLower.length > 3 && titleLower.includes(completedTitleLower)) {
          followUp += 50
        }
        s += Math.min(90, followUp)
        return s
      }
      candidates.sort((a, b) => score(b) - score(a))
      const nextTask = candidates[0] || null
      setToast({ ...task, completed_at: new Date().toISOString(), nextTask })
    }
  }, [tasks, routines, completeTask, completeRoutine, pushStatusToTrello])

  // A checklist answered in one tap on the home screen ("Yes, all of it").
  // Never loop handleComplete for this: see src/completeMany.js.
  const handleCompleteMany = useCallback((ids) => {
    const plan = planCompleteMany(ids, tasks, routines)
    for (const id of plan.taskIds) completeTask(id)
    for (const rid of plan.routineIds) completeRoutine(rid)
    for (const t of plan.trello) pushStatusToTrello(t, 'done')
    return plan
  }, [tasks, routines, completeTask, completeRoutine, pushStatusToTrello])

  // Undo for that tap: put back exactly what it finished, and take off the
  // day's credit if it wrote one. It takes the plan the tap returned, so
  // nothing the tap did not touch is reopened.
  const handleUndoMany = useCallback((plan) => {
    if (!plan) return
    for (const id of plan.taskIds) uncompleteTask(id)
    for (const rid of plan.routineIds) uncompleteRoutine(rid, localYMD())
    for (const t of plan.trello) pushStatusToTrello(t, 'not_started')
  }, [uncompleteTask, uncompleteRoutine, pushStatusToTrello])

  const handleEdit = useCallback((task) => setEditTarget(task), [])

  // Tap-to-cycle the impact dots (1 → 2 → 3 → 1; null shows/cycles as the 2
  // baseline). Manual taps flip impact_inferred so the background sizer never
  // overwrites a hand-set value — same flag semantics as size_inferred.
  const handleCycleImpact = useCallback((task) => {
    const next = ((task.impact ?? 2) % 3) + 1
    updateTask(task.id, { impact: next, impact_inferred: true })
  }, [updateTask])

  // Spawn a one-off task from a loop right now, bypassing the schedule. Shared
  // by RoutinesModal and the Kept Loops surfaces (cards + LoopDetail) so the
  // same active-instance guard applies everywhere — without it, tapping Spawn
  // repeatedly mints duplicate cards. Returns the spawned tasks (or null when
  // blocked) so callers can show ✓ feedback.
  const handleSpawnLoop = useCallback((routineId) => {
    // Autopilot never makes a task, on schedule or on demand.
    if (routines.find(r => r.id === routineId)?.spawn_mode === 'autopilot') return null
    const hasActive = tasks.some(t =>
      t.routine_id === routineId &&
      !['done', 'completed', 'cancelled'].includes(t.status),
    )
    if (hasActive) return null
    const spawned = spawnNow(routineId)
    if (spawned.length) addSpawnedTasks(spawned)
    return spawned
  }, [tasks, routines, spawnNow, addSpawnedTasks])

  // Snooze with reframe-threshold check: if a task's been snoozed enough
  // times (configurable via reframe_threshold), open the Reframe modal
  // instead of Snooze. Mirrors v1 App.jsx logic.
  const handleSnooze = useCallback((task) => {
    const settings = loadSettings()
    if (task.snooze_count >= settings.reframe_threshold) {
      setReframeTarget(task)
    } else {
      setSnoozeTarget(task)
    }
  }, [])

  // Keyboard shortcuts hook needs handleComplete + handleSnooze in scope —
  // const declarations don't hoist, so this call lives below the handler
  // definitions. Hook order is stable across renders, which is all React
  // requires.
  const { selectedTaskId, showHelp, setShowHelp } = useKeyboardShortcuts({
    isDesktop,
    visibleTasks,
    onEdit: setEditTarget,
    onComplete: handleComplete,
    onSnooze: handleSnooze,
    openAddModal: () => openAddModal(),
    focusSearch: focusSearchInput,
    activeModals,
    closeTopModal,
  })

  // Sequences PR 2: chain-break confirmation gate. When a task with queued
  // follow-ups is about to be deleted / cancelled / moved to backlog / moved
  // to projects, pop a modal warning that the chain will stop. Completion
  // (`status='done'`) goes through `handleComplete` and ADVANCES the chain
  // — never gated. Going FROM backlog/project back to active is also fine.
  const [chainConfirm, setChainConfirm] = useState(null)
  const gateOnChainBreak = useCallback((task, actionLabel, confirmLabel, proceed) => {
    const len = Array.isArray(task?.follow_ups) ? task.follow_ups.length : 0
    if (len === 0) { proceed(); return }
    setChainConfirm({
      title: 'Stop the follow-up chain?',
      body: `This task has ${len} follow-up step${len === 1 ? '' : 's'} queued. ${actionLabel} will stop the chain — the queued step${len === 1 ? '' : 's'} won't spawn.`,
      confirmLabel,
      onConfirm: () => { setChainConfirm(null); proceed() },
    })
  }, [])

  // Deferring a routine-spawned task (backlog / cancelled / project) closes its
  // cycle without doing it, so the loop's schedule has to move on — otherwise
  // the cadence grid, which only advances past a slot a COMPLETION satisfied,
  // hands the loop the identical cycle again on the next spawn pass.
  // deferLoopCycle sets the `resume_at` floor and nothing else; it no-ops for
  // stacks and habit loops. See DEFERRED_STATUSES in src/loopSpawnStatus.js.
  const deferLoopForTask = useCallback((task) => {
    if (task?.routine_id) deferLoopCycle(task.routine_id)
  }, [deferLoopCycle])

  const handleStatusChange = useCallback((id, newStatus) => {
    if (newStatus === 'done') { handleComplete(id); return }
    const task = tasks.find(t => t.id === id)
    const chainBreaking = ['cancelled', 'backlog', 'project'].includes(newStatus)
    const proceed = () => {
      changeStatus(id, newStatus)
      if (chainBreaking) deferLoopForTask(task)
      if (task?.trello_card_id) pushStatusToTrello(task, newStatus)
    }
    if (chainBreaking) {
      gateOnChainBreak(task, `Moving to ${newStatus === 'cancelled' ? 'cancelled' : newStatus}`, 'Stop chain', proceed)
    } else {
      proceed()
    }
  }, [handleComplete, changeStatus, tasks, pushStatusToTrello, gateOnChainBreak, deferLoopForTask])

  const handleBacklog = useCallback((id, toBacklog) => {
    const apply = () => updateTask(id, { status: toBacklog ? 'backlog' : 'not_started', last_touched: new Date().toISOString() })
    if (!toBacklog) { apply(); return }
    const task = tasks.find(t => t.id === id)
    gateOnChainBreak(task, 'Moving to backlog', 'Stop chain & move', () => { apply(); deferLoopForTask(task) })
  }, [updateTask, tasks, gateOnChainBreak, deferLoopForTask])

  const handleProject = useCallback((id, toProject) => {
    const apply = () => updateTask(id, { status: toProject ? 'project' : 'not_started', last_touched: new Date().toISOString() })
    if (!toProject) { apply(); return }
    const task = tasks.find(t => t.id === id)
    gateOnChainBreak(task, 'Moving to projects', 'Stop chain & move', () => { apply(); deferLoopForTask(task) })
  }, [updateTask, tasks, gateOnChainBreak, deferLoopForTask])

  // Pin a project to the main list (or unpin). Pinning is a visibility
  // toggle only — nags and child-spawn behavior unchanged. The pinned
  // section renders above all the regular sections on the main list.
  const handleUnpinProject = useCallback((id) => {
    setProjectPinned(id, false)
  }, [setProjectPinned])

  // "Add child task" launcher — opens the standard AddTaskModal with the
  // parent_id pre-populated. The modal already handles size/energy inference
  // and routing through the same createTask path; we just append the parent
  // link to the result.
  const [addChildOfProject, setAddChildOfProject] = useState(null)
  const handleAddChildToProject = useCallback((project) => {
    setAddChildOfProject(project)
    openAddModal()
  }, [openAddModal])

  // "+ New project" launcher — opens AddTaskModal with a flag so the
  // created task lands as status='project' instead of the default
  // 'not_started'. Mutually exclusive with the "Add child" path
  // (parents are tasks, projects are top-level).
  const [createAsProject, setCreateAsProject] = useState(false)
  const handleCreateProject = useCallback(() => {
    setShowProjects(false)
    setCreateAsProject(true)
    openAddModal()
  }, [openAddModal])

  // Log a project session. Renders a toast, or an
  // explanatory message when capped. Falls back silently to a local-only
  // update if the network is unavailable so the user doesn't lose the tap.
  const handleLogSession = useCallback(async (projectId) => {
    return logProjectSession(projectId)
  }, [logProjectSession])

  // Task → Loop. ONE handler for both editors: the quick editor's "Repeats"
  // chip and the full editor's Convert row hand over the same shape, including
  // the reminder absorption each of them computed with src/loopAbsorb.js. Two
  // handlers would mean the rule could drift between the two ways to do the
  // same thing, and the drift would be invisible until a loop failed to ring.
  //
  // trigger_time/remind are applied with updateRoutine rather than threaded
  // through addRoutine's 20 positional arguments — a miscount there lands a
  // clock string in `members` and nothing complains until a spawn goes wrong.
  const handleConvertToRoutine = useCallback((taskId, {
    title, cadence, customDays, customUnit, tags, notes,
    triggerTime = null, remind = false, clearTaskRemind = false,
  }) => {
    // addRoutine signature: (title, cadence, customDays, tags, notes, highPriority,
    //   endDate, scheduleDayOfWeek, followUps, autoRoll, spawnMode, targetCount,
    //   targetPeriod, customUnit). Pass undefined for the middle args we don't
    //   override here so customUnit lands in the right slot.
    const routine = addRoutine(
      title, cadence, customDays, tags, notes,
      undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, customUnit
    )
    if (triggerTime || remind) {
      updateRoutine(routine.id, {
        ...(triggerTime ? { trigger_time: triggerTime } : {}),
        ...(remind ? { remind: true } : {}),
      })
    }
    updateTask(taskId, {
      routine_id: routine.id,
      last_touched: new Date().toISOString(),
      // Only a reminder that has already fired is dropped. A pending one is
      // kept deliberately: the converted task blocks the loop's first spawn,
      // so nothing else would carry that ring.
      ...(clearTaskRemind ? { remind_at: null } : {}),
    })
    setEditTarget(null)
  }, [addRoutine, updateRoutine, updateTask])

  // Wrapper around updateTask used by EditTaskModal. When the user backdates
  // a routine-spawned task's completed_at, sync the matching entry in the
  // parent routine's completed_history so cadence calculations (next due,
  // skip counts) don't drift from the visible task data.
  const handleEditModalSave = useCallback((id, payload) => {
    const existing = tasks.find(t => t.id === id)
    updateTask(id, payload)
    if (
      existing?.routine_id &&
      payload.completed_at &&
      payload.completed_at !== existing.completed_at
    ) {
      adjustRoutineHistory(existing.routine_id, existing.completed_at, payload.completed_at)
    }
  }, [tasks, updateTask, adjustRoutineHistory])

  // `quiet` is the toast's own Undo: the banner the user just tapped goes
  // away instead of being replaced by a "back on the list" one. Every reopen
  // path — Undo included — must come through here, because the loop stamp and
  // the Trello card move back with the task (the toast's Undo used to call
  // uncompleteTask directly and left the loop checked for the day).
  const handleUncomplete = useCallback((task, { quiet = false } = {}) => {
    uncompleteTask(task.id)
    setToast(quiet ? null : { task, variant: 'reopen' })
    if (task?.trello_card_id) pushStatusToTrello(task, 'not_started')
    // Reopening a routine-spawned task must also drop its completed_history
    // stamp, or the Kept grids/streaks keep counting the day as done
    // (phantom). Mirror the stamp logic: ordinary routines stamp on every
    // completion (always remove); stacks stamp only on the last-member clear,
    // so remove only if this task's cycle was fully cleared.
    if (task?.routine_id) {
      const routine = routines.find(r => r.id === task.routine_id)
      const day = localYMD(new Date(task.completed_at || task.due_date || Date.now()))
      const isStack = Array.isArray(routine?.members) && routine.members.length > 0
      if (!isStack) {
        uncompleteRoutine(task.routine_id, day)
      } else {
        const siblings = tasks.filter(t => t.routine_id === task.routine_id && t.due_date === task.due_date)
        if (siblings.every(s => s.status === 'done')) uncompleteRoutine(task.routine_id, day)
      }
    }
  }, [uncompleteTask, pushStatusToTrello, routines, tasks, uncompleteRoutine])

  // "Did it yesterday" — the toast's answer for a morning tick of last night's
  // work. All the rules (which day, the rollover bump, where a loop's stamp
  // goes, the stack exception) live in creditYesterday.js; this only applies
  // the result. Reads the CURRENT task and routine, because the tick that
  // raised the toast has already rewritten both.
  // Shared by the toast and the Last night list: the task's routine and, for
  // a stack, the rest of its cycle — what the pure repair needs to decide
  // whether a loop stamp moves. Writes back only the fields that changed.
  const yesterdayContext = useCallback((task) => {
    const routine = task.routine_id ? routines.find(r => r.id === task.routine_id) || null : null
    const siblings = routine ? tasks.filter(t => t.routine_id === task.routine_id && t.due_date === task.due_date) : []
    return { routine, siblings }
  }, [tasks, routines])
  const applyRoutineRepair = useCallback((routine, nextRoutine) => {
    if (!routine || nextRoutine === routine) return
    const updates = {}
    for (const k of ['completed_history', 'skipped_days', 'resume_at']) {
      if (nextRoutine[k] !== routine[k]) updates[k] = nextRoutine[k]
    }
    if (Object.keys(updates).length) updateRoutine(routine.id, updates)
  }, [updateRoutine])

  const handleCreditYesterday = useCallback((id) => {
    const task = tasks.find(t => t.id === id)
    if (!canCreditYesterday(task)) { setToast(null); return }
    const { routine, siblings } = yesterdayContext(task)
    const { taskUpdates, routine: nextRoutine } = creditYesterday({ task, routine, siblings })
    if (!taskUpdates) { setToast(null); return }
    updateTask(id, taskUpdates)
    applyRoutineRepair(routine, nextRoutine)
    logActivity('credited_yesterday', task)
    setToast({ task: { ...task, ...taskUpdates }, variant: 'yesterday' })
  }, [tasks, yesterdayContext, applyRoutineRepair, updateTask])

  // The Last night list's two answers. "Yesterday" credits a morning tick or
  // completes a still-open task as of last night — both through the pure
  // module. The other answer only records that the question was answered, so
  // no device asks it again today.
  const handleReconcileYesterday = useCallback((t) => {
    const task = tasks.find(x => x.id === t.id)
    if (!task) return
    const { routine, siblings } = yesterdayContext(task)
    if (task.status === 'done') {
      const { taskUpdates, routine: nextRoutine } = creditYesterday({ task, routine, siblings })
      if (!taskUpdates) return
      updateTask(task.id, taskUpdates)
      applyRoutineRepair(routine, nextRoutine)
    } else {
      const { taskUpdates, routine: nextRoutine } = completeAsYesterday({ task, routine, siblings })
      if (!taskUpdates) return
      updateTask(task.id, taskUpdates)
      applyRoutineRepair(routine, nextRoutine)
      logActivity('completed', task)
      if (task.trello_card_id) pushStatusToTrello(task, 'done')
    }
    logActivity('credited_yesterday', task)
  }, [tasks, yesterdayContext, applyRoutineRepair, updateTask, pushStatusToTrello])
  const handleReconcileKeep = useCallback((t) => {
    updateTask(t.id, { reconciled_on: localYMD() })
  }, [updateTask])

  // Marking a day done on a loop's page (calendar tap, "Mark done", the date
  // field, Mark done today) also closes that cycle's open task(s), so Tasks,
  // Today and the loop agree (BOOM-35, owner decision). One stamp, written by
  // markRoutineDayDone; tasks close through completeTask, not handleComplete,
  // so they don't stamp again. A checklist closes every item of the cycle; an
  // older day back-fills history and leaves the current task alone. Closing
  // the cycle's task retires any "push it out" floor, as a tick on Today does.
  const handleMarkLoopDay = useCallback((routineId, day, iso) => {
    markRoutineDayDone(routineId, day, iso)
    const routine = routines.find(r => r.id === routineId)
    const today = localYMD()
    const closing = openInstancesForDay({ routine, tasks, day, todayKey: today })
    if (!closing.length) return
    const at = day !== today ? new Date(`${day}T12:00:00`).toISOString() : null
    for (const task of closing) {
      completeTask(task.id)
      if (at) updateTask(task.id, { completed_at: at })
      if (task.trello_card_id) pushStatusToTrello(task, 'done')
    }
    if (routine?.resume_at) updateRoutine(routineId, { resume_at: null })
  }, [markRoutineDayDone, routines, tasks, completeTask, updateTask, pushStatusToTrello, updateRoutine])

  // Arriving as done (BOOM-53): an arrival the phone recorded marks that day of
  // the loop done through the same path as the loop page's calendar (stamp +
  // close the day's open task). Throwing leaves the arrival pending on the
  // phone, so a sync that runs before loops have loaded never loses it.
  const arrivalRef = useRef(null)
  arrivalRef.current = ({ sourceKind, sourceId, date, recordedAt }) => {
    if (sourceKind !== 'routine') return
    if (!routines.some(r => r.id === sourceId)) throw new Error('That loop has not loaded yet; the arrival will sync on the next open.')
    handleMarkLoopDay(sourceId, date, new Date(recordedAt * 1000).toISOString())
  }
  const routinesLoaded = routines.length > 0
  useEffect(() => {
    if (!routinesLoaded) return
    setArrivalHandler((arrival) => arrivalRef.current?.(arrival))
    return () => setArrivalHandler(null)
  }, [routinesLoaded])

  // The undo twin. Taking a day back off must also reopen the task that mark
  // closed (the latest cycle's only), or the spawn pass would see a finished
  // cycle with no stamp and mint a duplicate beside it. A practice loop's day
  // is a log task as well as a stamp, so one log for that day goes too.
  const handleUnmarkLoopDay = useCallback((routineId, day) => {
    const routine = routines.find(r => r.id === routineId)
    unmarkRoutineDayDone(routineId, day)
    if (!routine) return
    if (loopMode(routine) === 'practice') {
      const logs = tasks.filter(t => t.routine_id === routineId && !t.parent_id && t.status === 'done'
        && t.completed_at && localYMD(new Date(t.completed_at)) === day)
      if (logs.length) deleteTask(logs[logs.length - 1].id)
      return
    }
    for (const task of doneInstancesOnDay({ routine, tasks, day })) {
      uncompleteTask(task.id)
      if (task.trello_card_id) pushStatusToTrello(task, 'not_started')
    }
  }, [routines, tasks, unmarkRoutineDayDone, deleteTask, uncompleteTask, pushStatusToTrello])

  // Autopilot is "no task, no reminder": switching to it retires the open
  // cycle task it would otherwise leave on Today and Tasks (cancelled, not
  // deleted, so it stays recoverable) and clears that task's reminder.
  const retireLoopTasks = useCallback((routine) => {
    if (!routine) return
    for (const t of tasks) {
      if (!isCycleTask(routine, t) || !['not_started', 'doing', 'in_progress', 'waiting'].includes(t.status)) continue
      updateTask(t.id, { status: 'cancelled', remind_at: null, last_touched: new Date().toISOString() })
      if (t.trello_card_id) pushStatusToTrello(t, 'cancelled')
    }
  }, [tasks, updateTask, pushStatusToTrello])

  // Undo for the Tasks list's "Let it go" (BOOM-37 audit). Puts the task back
  // exactly as it was, last_touched included (changeStatus would bump it and
  // reset staleness / the "waiting N days" clock), and only if it is still
  // let go: a change made since on another device wins.
  const restoreLetGo = useCallback((taskId, prevStatus, prevTouched) => {
    const task = tasks.find(t => t.id === taskId)
    if (!task || task.status !== 'cancelled') return false
    updateTask(taskId, { status: prevStatus || 'not_started', ...(prevTouched ? { last_touched: prevTouched } : {}) })
    if (task.trello_card_id) pushStatusToTrello(task, prevStatus || 'not_started')
    return true
  }, [tasks, updateTask, pushStatusToTrello])

  // The alarm card's "Turn off the reminder" (BOOM-51): an alarm rule is held
  // while the loop's own phone reminder is on, so you never get both.
  const turnOffLoopReminder = useCallback((routineId) => updateRoutine(routineId, { remind: false }), [updateRoutine])

  const setLoopAutopilot = useCallback((routineId, on) => {
    const routine = routines.find(r => r.id === routineId)
    if (!routine) return
    const next = withAutopilot(routine, on)
    if (next === routine) return
    updateRoutine(routineId, on ? { spawn_mode: next.spawn_mode, remind: false } : { spawn_mode: next.spawn_mode })
    if (on) retireLoopTasks(routine)
  }, [routines, updateRoutine, retireLoopTasks])

  // The loop editor's save goes through here so choosing Autopilot there does
  // what the loop page's switch does.
  const updateRoutineFromEditor = useCallback((routineId, updates) => {
    const routine = routines.find(r => r.id === routineId)
    const toAutopilot = updates?.spawn_mode === 'autopilot' && routine?.spawn_mode !== 'autopilot'
    updateRoutine(routineId, toAutopilot ? { ...updates, remind: false } : updates)
    if (toAutopilot) retireLoopTasks(routine)
  }, [routines, updateRoutine, retireLoopTasks])

  // Single shortcut into the canonical routine-completion path, shared by the
  // the Kept shells. Routes through the real surfaced task so
  // completeRoutine stays the lone completed_history writer (the doubling
  // bug); raw-toggles the stamp only when no concrete task applies (past-day
  // backfill, or today with nothing surfaced).
  const toggleHabitDay = (routine, ymd) => {
    const day = ymd || localYMD(new Date())
    const today = localYMD(new Date())
    const hist = Array.isArray(routine.completed_history) ? routine.completed_history : []
    const onDay = (ts) => localYMD(new Date(ts)) === day
    const rawToggle = () => {
      if (hist.some(onDay)) updateRoutine(routine.id, { completed_history: hist.filter(ts => !onDay(ts)) })
      else updateRoutine(routine.id, { completed_history: [...hist, `${day}T12:00:00.000Z`] })
    }

    // Habit-mode (target frequency), today: each completion is a logged
    // done-task; logHabit stamps history once. Un-log removes today's most-
    // recent log and its stamp. (Past days fall through to rawToggle.)
    if (routine.spawn_mode === 'habit' && day === today) {
      const logs = tasks.filter(t => t.routine_id === routine.id && t.status === 'done'
        && localYMD(new Date(t.completed_at || `${day}T12:00:00.000Z`)) === day)
      if (logs.length) {
        deleteTask(logs[logs.length - 1].id)
        uncompleteRoutine(routine.id, day)
      } else {
        const t = logHabit(routine.id)
        if (t) addSpawnedTasks([t])
      }
      return
    }

    // Auto (cadence) routine, today: complete/reopen the real surfaced task.
    if (day === today && routine.spawn_mode !== 'habit') {
      const todays = tasks.filter(t => t.routine_id === routine.id
        && String(t.due_date || '').slice(0, 10) === day)
      const doneTask = todays.find(t => t.status === 'done')
      if (doneTask) { handleUncomplete(doneTask); return }
      const openTask = todays.find(t => t.status !== 'done')
      if (openTask) { handleComplete(openTask.id); return }
      // Nothing due today but an earlier cycle's instance is still open — the
      // normal state the morning after: the loop held today's spawn back
      // BECAUSE last night's task was never ticked. Complete that task rather
      // than stamping today's history beside it, which left it open forever
      // and skipped the toast that asks whether it was really last night.
      if (!(Array.isArray(routine.members) && routine.members.length > 0)) {
        const earlier = tasks
          .filter(t => t.routine_id === routine.id && !TERMINAL_STATUSES.has(t.status)
            && t.due_date && String(t.due_date).slice(0, 10) < day)
          .sort((a, b) => String(b.due_date).localeCompare(String(a.due_date)))[0]
        if (earlier) { handleComplete(earlier.id); return }
      }
    }

    rawToggle()
  }


  // Archive the Trello card on delete so the next inbound sync doesn't
  // re-import the task. Mirrors v1 handleDelete. Also gated on chain-break
  // — if the task has queued follow-ups, the user gets a confirmation
  // modal before the delete proceeds.
  const handleDelete = useCallback((id) => {
    const task = tasks.find(t => t.id === id)
    const proceed = () => {
      // Tombstone EVERY remote link before deleting. Without this the next
      // sync sees a remote item with no matching task and re-creates it —
      // which is why three Notion-linked tasks kept reappearing in Anytime.
      // Fire-and-forget is fine: the tombstone is server-side and idempotent,
      // and a failure here means the task returns once and gets tombstoned on
      // the next delete rather than anything being lost.
      const links = remoteLinksOf(task)
      if (links.length) addTombstones(links).catch(() => {})
      if (task?.trello_card_id) {
        // Archiving the card is still worth doing (it keeps Trello tidy), but
        // it is no longer what PREVENTS re-import — the tombstone is. That
        // swallowed rejection used to be the whole bug.
        trelloUpdateCard(task.trello_card_id, { closed: true }).catch(() => {})
      }
      deleteTask(id)
    }
    gateOnChainBreak(task, 'Deleting', 'Stop chain & delete', proceed)
  }, [tasks, deleteTask, gateOnChainBreak])

  // Dismissing an imported suggestion is a delete with an opinion — "not
  // this one, and don't ask again". Without the tombstone the source (a
  // Notion page, a Gmail thread) re-proposes it the next time it changes,
  // which is the "why do these keep coming back" bug the pull loops already
  // learned once. `handleDelete` can't be reused here: it gates on chain
  // breaks and a pending proposal has no chain.
  const handleDismissPending = useCallback(async (task) => {
    if (!task) return
    const links = remoteLinksOf(task)
    if (links.length) addTombstones(links).catch(() => {})
    deleteTask(task.id)
    try { await gmailDismiss(task.id) } catch { /* refetch reverts */ }
  }, [deleteTask])

  const handleRestore = useCallback((snapshot) => {
    setTasks(prev => [snapshot, ...prev])
    setShowActivityLog(false)
  }, [setTasks])

  // Sequences PR 3: skip-and-advance handler. Optimistically marks the task
  // cancelled+skipped locally so the card disappears instantly, then calls
  // the dedicated server endpoint which atomically marks it cancelled+
  // skipped and fires spawnNextChainStep. The new spawned task arrives
  // via SSE-triggered hydration. If the server call fails, the optimistic
  // change is reverted on the next /api/data refetch.
  const handleSkipAdvance = useCallback((task) => {
    // Optimistic local update — the server response will overwrite this
    // with the canonical state including any new spawned step.
    updateTask(task.id, {
      status: 'cancelled',
      skipped: true,
      completed_at: new Date().toISOString(),
      last_touched: new Date().toISOString(),
    })
    // Activity log marks this as 'skipped' so DoneList / ActivityLog can
    // distinguish it from a true cancellation in future polish.
    logActivity('skipped', task)
    serverSkipAdvanceTask(task.id).catch(err => {
      console.error('skip-advance failed:', err)
      // On failure, the server stays authoritative — next refetch reverts
      // the optimistic update if the action didn't actually land.
    })
  }, [updateTask])

  // Mirrors v1's add path: create task, kick off AI inference for size/energy
  // when not manually set, and prefetch the completion toast copy. If the
  // user opened the modal via "Add child" on a pinned project, stamp the
  // parent_id + active visibility so the new task surfaces under the
  // project. If the user opened via "+ New project" from ProjectsView,
  // promote the new task to status='project' immediately. Both context
  // flags clear after one use.
  const handleAddTask = useCallback((taskData) => {
    const taskId = addTask(taskData)
    if (addChildOfProject) {
      setTaskParent(taskId, addChildOfProject.id)
      setChildVisibility(taskId, 'active')
      setAddChildOfProject(null)
    }
    if (createAsProject) {
      updateTask(taskId, { status: 'project' })
      setCreateAsProject(false)
    }
    if (!taskData.size && taskData.title) {
      // Auto-evaluate size + energy + tags. Tags are drawn from the user's
      // existing labels (minus the quiet-hours bypass label, which must never
      // be auto-applied). This path sets size_inferred=true, so it owns the
      // tag pass for tasks added here (the background hook would otherwise).
      const addSettings = loadSettings() || {}
      const bypass = addSettings.quiet_hours_bypass_label || 'wake-me'
      const crisisId = addSettings.crisis_label || 'critical'
      // Crisis label joins wake-me in the never-auto-applied exclusion —
      // an AI silently putting a task on the Emergency-paging path is worse
      // than a silently changed quiet-hours behavior.
      const taggable = (labels || []).filter(l => l && l.id && l.id !== bypass && l.id !== crisisId)
      inferSize(taskData.title, taskData.notes, taggable).then(inferred => {
        const updates = {}
        if (inferred.size) updates.size = inferred.size
        if (inferred.energy) updates.energy = inferred.energy
        if (inferred.energyLevel) updates.energyLevel = inferred.energyLevel
        if (inferred.impact) { updates.impact = inferred.impact; updates.impact_inferred = true }
        if (Array.isArray(inferred.tags) && inferred.tags.length > 0) {
          const have = Array.isArray(taskData.tags) ? taskData.tags : []
          const merged = Array.from(new Set([...have, ...inferred.tags]))
          if (merged.length !== have.length) updates.tags = merged
        }
        if (Object.keys(updates).length > 0) {
          updates.size_inferred = true
          updateTask(taskId, updates)
        }
        prefetchToast(taskId, taskData.title, inferred.energy, inferred.energyLevel)
      }).catch(() => {})
    } else {
      prefetchToast(taskId, taskData.title, taskData.energy, taskData.energyLevel)
    }
    return taskId
  }, [addTask, updateTask, prefetchToast, addChildOfProject, setTaskParent, setChildVisibility, createAsProject])

  // Scrolls a just-created task's row into view once the on-screen keyboard
  // has had time to collapse. Quick-capture surfaces (Throw, quick-add) sit
  // at the bottom of the layout viewport, so a new task can land in a list
  // position still covered by the (dismissing) keyboard — prod report: "new
  // tasks have a tendency to show up under the keyboard and I have to scroll
  // to get to it." The delay is a pragmatic wait for the iOS dismiss
  // animation to finish rather than a hard viewport-settled signal.
  const scrollTaskIntoView = useCallback((taskId) => {
    if (!taskId) return
    setTimeout(() => {
      document.querySelector(`[data-task-id="${taskId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 350)
  }, [])


  const renderSection = (label, list, sigil) => {
    if (list.length === 0) return null
    const collapsed = !!collapsedSections[label]
    return (
      <>
        <SectionLabel
          count={list.length}
          sigil={sigil}
          onToggle={() => toggleSection(label)}
          collapsed={collapsed}
        >
          {label}
        </SectionLabel>
        {!collapsed && list.map(t => (
          <TaskCard
            key={t.id}
            task={t}
            expanded={expandedTaskId === t.id}
            onToggleExpand={setExpandedTaskId}
            onComplete={handleComplete}
            onEdit={handleEdit}
            onSnooze={handleSnooze}
            onSkipAdvance={handleSkipAdvance}
            weatherByDate={weather.enabled ? weather.byDate : null}
          />
        ))}
      </>
    )
  }

  return (
    <div className="v2-app">
      <Header
        onOpenAdviser={() => setShowAdviser(true)}
        onOpenPackages={() => setShowPackages(true)}
        onOpenSystemMenu={() => setSystemMenuOpen(o => !o)}
        systemMenuOpen={systemMenuOpen}
        miniRingsData={miniRingsData}
        onOpenAnalytics={() => setShowAnalytics(true)}
        todayCount={todayCount}
        hasDone={hasDone}
        onOpenDone={() => setShowDone(true)}
        syncStatus={syncStatus}
        queueLength={queueLength}
      />
      <SystemMenu
        open={systemMenuOpen}
        onClose={() => setSystemMenuOpen(false)}
        onOpenSettings={() => setShowSettings(true)}
        onOpenAnalytics={() => setShowAnalytics(true)}
        onOpenDone={() => setShowDone(true)}
        onOpenSuggestions={() => setShowSuggestions(true)}
        onOpenActivityLog={() => setShowActivityLog(true)}
        onOpenGrowthAreas={() => setShowGrowthAreas(true)}
      />
      <main className={`v2-main${isDesktop ? ' v2-main-kanban' : ''}`}>
        {(tasks.length > 0 || searchOpen) && (
          <TaskListToolbar
            labels={labels}
            routinesCount={routines.length}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            onOpenRoutines={() => setShowRoutines(true)}
            sortBy={sortBy}
            onSortChange={handleSortChange}
            searchMode={searchOpen}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            onOpenSearch={() => setSearchOpen(true)}
            onCloseSearch={handleCloseSearch}
          />
        )}
        {!searchOpen && routineSuggestions?.length > 0 && (
          <div className="v2-routine-suggestions">
            {routineSuggestions.map(s => (
              <div key={s.patternKey} className="v2-routine-suggestion">
                <div className="v2-routine-suggestion-text">
                  Create routine: <strong>{s.title}</strong>
                  <span className="v2-routine-suggestion-cadence">{s.cadence}</span>
                </div>
                <button
                  className="v2-routine-suggestion-accept"
                  onClick={() => {
                    addRoutine(s.title, s.cadence, undefined, [], s.notes)
                    acceptSuggestion(s.patternKey)
                  }}
                >
                  Create
                </button>
                <button
                  className="v2-routine-suggestion-dismiss"
                  onClick={() => dismissSuggestion(s.patternKey)}
                  aria-label="Dismiss suggestion"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {/* Home stats line — renders on both mobile and desktop.
          * Date → WeekStrip. Today → daily detail. (The streak button went
          * with points/rally, 2026-11-15.) */}
        {!searchOpen && (totalActive > 0 || sortedSnoozed.length > 0 || backlogTasks.length > 0 || projectTasks.length > 0) && (
          <>
            <div className="v2-home-stats" aria-hidden="false">
              <button
                type="button"
                className={`v2-thx-date v2-thx-date-toggle${weekStripShown ? ' v2-thx-date-open' : ''}`}
                onClick={() => { setWeekStripShown(v => !v); setStatsDetail(null) }}
                aria-expanded={weekStripShown}
                aria-controls="v2-week-strip-days"
                aria-label={weekStripShown ? 'Hide 7-day strip' : 'Show 7-day strip'}
              >
                📅 {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                <span className="v2-thx-date-chev" aria-hidden="true">{weekStripShown ? '▴' : '▾'}</span>
              </button>
              <span className="v2-thx-sep">·</span>
              <button
                type="button"
                className={`v2-thx-btn v2-thx-today${statsDetail === 'today' ? ' v2-thx-btn-active' : ''}`}
                onClick={() => { setStatsDetail(v => v === 'today' ? null : 'today'); setWeekStripShown(false) }}
                aria-expanded={statsDetail === 'today'}
              >
                ✓ {dailyStats.tasksToday} done today
              </button>
            </div>
            {weekStripShown && (
              <WeekStrip
                tasks={tasks}
                easterEggWins={settingsForRings.easter_egg_wins}
              />
            )}
            {statsDetail === 'today' && (() => {
              const todayStr = new Date().toDateString()
              const now = new Date()
              const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
              const doneTasks = tasks.filter(t => t.status === 'done' && t.completed_at && new Date(t.completed_at).toDateString() === todayStr)
              const activeTasks = tasks.filter(t => ['not_started', 'in_progress', 'waiting'].includes(t.status))
              const eggWon = !!settingsForRings.easter_egg_wins?.[todayIso]
              return (
                <div className="v2-stats-detail">
                  <div className="v2-stats-detail-row">
                    <span className="v2-stats-detail-label">Tasks done</span>
                    <span className="v2-stats-detail-value">{dailyStats.tasksToday}</span>
                  </div>
                  <div className="v2-stats-detail-row">
                    <span className="v2-stats-detail-label">Best day ever (tasks finished)</span>
                    <span className="v2-stats-detail-value">{Math.max(records.bestTasks, dailyStats.tasksToday ?? 0)}</span>
                  </div>
                  <div className="v2-stats-detail-row">
                    <span className="v2-stats-detail-label">Remaining active</span>
                    <span className="v2-stats-detail-value">{activeTasks.length}</span>
                  </div>
                  {(doneTasks.length > 0 || eggWon) && (
                    <div className="v2-stats-detail-done">
                      {eggWon && (
                        <div className="v2-stats-detail-done-item">✓ Won the hidden game</div>
                      )}
                      {doneTasks.map(t => (
                        <div key={t.id} className="v2-stats-detail-done-item">✓ {t.title}</div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}
          </>
        )}
        {searchOpen ? (
          <div className="v2-list">
            {searchResults === null ? (
              <EmptyState
                icon={ListChecks}
                title="Type to search"
                body="Searches every task — active, done, backlog, or project."
              />
            ) : searchResults.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No matches"
                body={`Nothing matches "${searchQuery}". Try a different keyword.`}
              />
            ) : (
              <>
                <SectionLabel count={searchResults.length}>
                  {searchResults.length} result{searchResults.length === 1 ? '' : 's'}
                </SectionLabel>
                {searchResults.map(t => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    expanded={expandedTaskId === t.id}
                    onToggleExpand={setExpandedTaskId}
                    onComplete={handleComplete}
                    onEdit={handleEdit}
                    onSnooze={handleSnooze}
                    onSkipAdvance={handleSkipAdvance}
                    weatherByDate={weather.enabled ? weather.byDate : null}
                  />
                ))}
              </>
            )}
          </div>
        ) : totalActive === 0 && sortedSnoozed.length === 0 && backlogTasks.length === 0 && projectTasks.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={activeFilter !== 'all' ? 'No tasks match this filter' : 'Nothing on your plate'}
            body={activeFilter !== 'all' ? 'Tap All above to clear the filter.' : 'No active tasks right now. Tap the + above to add one.'}
            cta={activeFilter !== 'all' ? 'Show all' : 'Add task'}
            ctaOnClick={activeFilter !== 'all' ? () => setActiveFilter('all') : () => openAddModal()}
          />
        ) : isDesktop ? (
          <KanbanBoard
            doingTasks={sortedDoing}
            staleTasks={sortedStale}
            upNextTasks={sortedUpNext}
            waitingTasks={sortedWaiting}
            snoozedTasks={sortedSnoozed}
            backlogTasks={backlogTasks}
            projectTasks={projectTasks}
            onAddTask={(title, status) => {
              const taskId = addTask({ title })
              if (status !== 'not_started') changeStatus(taskId, status)
            }}
            onStatusChange={handleStatusChange}
            expandedTaskId={expandedTaskId}
            onToggleExpand={setExpandedTaskId}
            onComplete={handleComplete}
            onEdit={handleEdit}
            onSnooze={handleSnooze}
            onSkipAdvance={handleSkipAdvance}
            weatherByDate={weather.enabled ? weather.byDate : null}
            selectedTaskId={selectedTaskId}
          />
        ) : (
          <div className="v2-list">
            <ProjectPinnedSection
              projects={pinnedProjects}
              activeChildren={activeChildrenOfPinned}
              allTasks={tasks}
              expandedTaskId={expandedTaskId}
              onToggleExpand={setExpandedTaskId}
              onLogSession={handleLogSession}
              onUnpin={handleUnpinProject}
              onAddChild={handleAddChildToProject}
              onEditProject={handleEdit}
              onComplete={handleComplete}
              onEdit={handleEdit}
              onSnooze={handleSnooze}
              onSkipAdvance={handleSkipAdvance}
              weatherByDate={weather.enabled ? weather.byDate : null}
              collapsedProjects={collapsedPinnedProjects}
              onToggleCollapse={togglePinnedProjectCollapse}
            />
            <StackSection
              groups={stackGroups}
              expandedTaskId={expandedTaskId}
              onToggleExpand={setExpandedTaskId}
              onComplete={handleComplete}
              onEdit={handleEdit}
              onSnooze={handleSnooze}
              onSkipAdvance={handleSkipAdvance}
              weatherByDate={weather.enabled ? weather.byDate : null}
            />
            {renderSection('Doing', sortedDoing, '→')}
            {renderSection('Stale', sortedStale, '~')}
            {renderSection('Up next', sortedUpNext, '+')}
            {renderSection('Waiting', sortedWaiting, '…')}
            {renderSection('Snoozed', sortedSnoozed, 'z')}
          </div>
        )}
      </main>

      {/* Bottom tab bar — mobile only. Hidden on desktop (which has
       * its own Kanban + side-drawer navigation pattern). The strip
       * itself also has a @media gate as belt-and-suspenders. */}
      {!isDesktop && !isKept && (
        <BottomTabs
          activeTab={activeTab}
          onTabChange={(next) => {
            if (next === 'today') {
              setActiveTab('today')
              setSpacesHubOpen(false)
            } else if (next === 'spaces') {
              setActiveTab('spaces')
              setSpacesHubOpen(true)
            }
          }}
          onQuickAdd={(title) => addTask({ title })}
          onAddLongPress={() => openAddModal()}
          onWhatNow={() => setShowWhatNow(true)}
        />
      )}

      {/* Kept shell — the Boomerang IA (Today/Loops/Throw/Tasks/More) on
        * mobile; Quokka lives in
        * the Kept header. Desktop keeps the standard layout until K5. */}
      {isKept && !isDesktop && (
        <KeptShell
          tasks={tasks}
          packages={packages}
          onStatusChange={handleStatusChange}
          onRestoreStatus={restoreLetGo}
          onSetKeepToday={(t, on) => setProjectPinned(t.id, on)}
          routines={routines}
          labels={labels}
          weatherByDate={weather.enabled ? weather.byDate : null}
          dailyStats={dailyStats}
          onCycleImpact={handleCycleImpact}
          onRefresh={refetchFromServer}
          onCompleteTask={(task) => task.status === 'done' ? handleUncomplete(task) : handleComplete(task.id)}
          onCompleteMany={handleCompleteMany}
          onUndoMany={handleUndoMany}
          onGmailKeep={async (t) => {
            updateTask(t.id, { gmail_pending: false })
            try { await gmailApprove(t.id) } catch { /* refetch reverts */ }
          }}
          onGmailDismiss={handleDismissPending}
          onReconcileYesterday={handleReconcileYesterday}
          onReconcileKeep={handleReconcileKeep}
          onUpdateTask={updateTask}
          onWhatNow={() => setShowWhatNow(true)}
          onToggleItem={(task, clId, itemId) => {
            const checklists = (task.checklists || []).map(cl =>
              cl.id !== clId ? cl : { ...cl, items: (cl.items || []).map(it => it.id === itemId ? { ...it, completed: !it.completed } : it) },
            )
            updateTask(task.id, { checklists })
          }}
          onUnsnooze={(t) => unsnoozeTask(t.id)}
          onLogSession={(p) => handleLogSession(p.id)}
          onOpenTask={(task) => setEditTarget(task)}
          onToggleHabit={toggleHabitDay}
          onRescheduleTask={(task, ymd) => updateTask(task.id, { due_date: ymd })}
          onDeleteTask={(task) => handleDelete(task.id)}
          onThrow={({ title, dueDate, remindAt, pinnedToToday }) => scrollTaskIntoView(handleAddTask({ title, dueDate, remindAt, pinnedToToday }))}
          onOpenFullAdd={(draft) => openAddModal(draft)}
          onScanSchedule={() => setShowScanSchedule(true)}
          onEditLoop={(r, mode = null) => { setEditRoutineId(r.id); setEditRoutineMode(mode); setShowRoutines(true) }}
          onAddLoop={() => { setRoutinesOpenToForm(true); setShowRoutines(true) }}
          onSpawnNow={handleSpawnLoop}
          onSkipCycle={skipCycle}
          onMarkLoopDay={handleMarkLoopDay}
          onSetLoopAutopilot={setLoopAutopilot}
          onToggleLoopPause={togglePause}
          onDeleteLoop={deleteRoutine}
          onTurnOffLoopReminder={turnOffLoopReminder}
          onUpdateLoop={updateRoutineFromEditor}
          onUnmarkLoopDay={handleUnmarkLoopDay}
          onSkipLoopDay={skipRoutineDay}
          onPushLoopOut={pushLoopOut}
          onOpenQuokka={() => setShowAdviser(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenPackages={() => setShowPackages(true)}
          onOpenAnalytics={() => setShowAnalytics(true)}
          onOpenProjects={() => setShowProjects(true)}
          onOpenActivity={() => setShowActivityLog(true)}
          onOpenNotifications={() => setShowNotifications(true)}
          onOpenSuggestions={() => setShowSuggestions(true)}
          onOpenNotes={() => setShowNotes(true)}
          onOpenLists={() => setShowLists(true)}
          onOpenReminders={() => setShowReminders(true)}
          onThrowNote={({ body }) => addNote({ body }).catch(() => {})}
          pinnedNotes={pinnedNotes}
          onUnpinNote={(n) => editNote(n.id, { pinned: false }).catch(() => {})}
          syncStatus={syncStatus}
          queueLength={queueLength}
        />
      )}

      {/* Kept desktop command center (K5 v1) — sidebar + work surface over
        * the shared Kept views; cmd-K Throw. Covers the standard layout the
        * same way the mobile shells do; modals open above it. */}
      {isKept && isDesktop && (
        <KeptDesktop
          tasks={tasks}
          packages={packages}
          onOpenActivity={() => setShowActivityLog(true)}
          routines={routines}
          labels={labels}
          weatherByDate={weather.enabled ? weather.byDate : null}
          dailyStats={dailyStats}
          onCycleImpact={handleCycleImpact}
          onCompleteTask={(task) => task.status === 'done' ? handleUncomplete(task) : handleComplete(task.id)}
          onCompleteMany={handleCompleteMany}
          onUndoMany={handleUndoMany}
          onGmailKeep={async (t) => {
            updateTask(t.id, { gmail_pending: false })
            try { await gmailApprove(t.id) } catch { /* refetch reverts */ }
          }}
          onGmailDismiss={handleDismissPending}
          onReconcileYesterday={handleReconcileYesterday}
          onReconcileKeep={handleReconcileKeep}
          onUpdateTask={updateTask}
          onWhatNow={() => setShowWhatNow(true)}
          onToggleItem={(task, clId, itemId) => {
            const checklists = (task.checklists || []).map(cl =>
              cl.id !== clId ? cl : { ...cl, items: (cl.items || []).map(it => it.id === itemId ? { ...it, completed: !it.completed } : it) },
            )
            updateTask(task.id, { checklists })
          }}
          onUnsnooze={(t) => unsnoozeTask(t.id)}
          onLogSession={(p) => handleLogSession(p.id)}
          onOpenTask={(task) => setEditTarget(task)}
          onToggleHabit={toggleHabitDay}
          onRescheduleTask={(task, ymd) => updateTask(task.id, { due_date: ymd })}
          onDeleteTask={(task) => handleDelete(task.id)}
          onThrow={({ title, dueDate, remindAt, pinnedToToday }) => scrollTaskIntoView(handleAddTask({ title, dueDate, remindAt, pinnedToToday }))}
          onOpenFullAdd={(draft) => openAddModal(draft)}
          onScanSchedule={() => setShowScanSchedule(true)}
          onEditLoop={(r, mode = null) => { setEditRoutineId(r.id); setEditRoutineMode(mode); setShowRoutines(true) }}
          onAddLoop={() => { setRoutinesOpenToForm(true); setShowRoutines(true) }}
          onSpawnNow={handleSpawnLoop}
          onSkipCycle={skipCycle}
          onMarkLoopDay={handleMarkLoopDay}
          onSetLoopAutopilot={setLoopAutopilot}
          onToggleLoopPause={togglePause}
          onDeleteLoop={deleteRoutine}
          onTurnOffLoopReminder={turnOffLoopReminder}
          onUpdateLoop={updateRoutineFromEditor}
          onUnmarkLoopDay={handleUnmarkLoopDay}
          onSkipLoopDay={skipRoutineDay}
          onPushLoopOut={pushLoopOut}
          onOpenQuokka={() => setShowAdviser(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenPackages={() => setShowPackages(true)}
          onOpenAnalytics={() => setShowAnalytics(true)}
          onOpenProjects={() => setShowProjects(true)}
          onOpenNotifications={() => setShowNotifications(true)}
          onStatusChange={handleStatusChange}
          onRestoreStatus={restoreLetGo}
          onSetKeepToday={(t, on) => setProjectPinned(t.id, on)}
          onOpenSuggestions={() => setShowSuggestions(true)}
          onOpenNotes={() => setShowNotes(true)}
          onOpenLists={() => setShowLists(true)}
          onOpenReminders={() => setShowReminders(true)}
          onThrowNote={({ body }) => addNote({ body }).catch(() => {})}
          pinnedNotes={pinnedNotes}
          onUnpinNote={(n) => editNote(n.id, { pinned: false }).catch(() => {})}
          syncStatus={syncStatus}
          queueLength={queueLength}
        />
      )}

      {/* Spaces hub — picker for Projects / Routines / Knowledge. Each
       * row launches the existing dedicated modal and resets activeTab
       * to 'today' on that sub-modal close, so the tab indicator never
       * lies about where the user is after the hub itself dismisses. */}
      <SpacesHub
        open={spacesHubOpen}
        onClose={() => {
          setSpacesHubOpen(false)
          // X-out of the hub returns to Today.
          setActiveTab('today')
        }}
        onOpenProjects={() => setShowProjects(true)}
        onOpenRoutines={() => setShowRoutines(true)}
        onOpenKnowledge={() => {
          setAdviserDraftSeed("What's in my knowledge base?")
          setShowAdviser(true)
        }}
      />
      <WhatNowModal
        open={showWhatNow}
        tasks={tasks}
        onClose={() => setShowWhatNow(false)}
        onComplete={handleComplete}
      />

      <MarkdownImportModal
        open={showMarkdownImport}
        onClose={() => setShowMarkdownImport(false)}
        onImport={(tasks) => {
          for (const t of tasks) addTask({ title: t.title })
        }}
      />

      <ModalShell open={showHelp} onClose={() => setShowHelp(false)} title="Keyboard shortcuts" width="narrow">
        <ul className="v2-shortcut-list">
          {[
            { keys: ['n'], desc: 'New task' },
            { keys: ['/'], desc: 'Search tasks' },
            { keys: ['j', '↓'], desc: 'Next task' },
            { keys: ['k', '↑'], desc: 'Previous task' },
            { keys: ['Enter', 'e'], desc: 'Edit selected task' },
            { keys: ['x'], desc: 'Complete selected task' },
            { keys: ['s'], desc: 'Snooze selected task' },
            { keys: ['Esc'], desc: 'Close modal or clear selection' },
            { keys: ['?'], desc: 'Toggle this help' },
          ].map(s => (
            <li key={s.desc} className="v2-shortcut-row">
              <span className="v2-shortcut-keys">
                {s.keys.map((k, i) => (
                  <span key={i}>
                    <kbd className="v2-shortcut-kbd">{k}</kbd>
                    {i < s.keys.length - 1 && <span className="v2-shortcut-sep">or</span>}
                  </span>
                ))}
              </span>
              <span className="v2-shortcut-desc">{s.desc}</span>
            </li>
          ))}
        </ul>
      </ModalShell>

      <SettingsModal
        open={showSettings}
        onClose={() => { setShowSettings(false); setLabels(loadLabels()); flushSync() }}
        onFlush={flushSync}
        onClearCompleted={() => { clearCompleted(); setShowSettings(false); flushSync() }}
        onClearAll={() => { clearAll(); setShowSettings(false); flushSync() }}
        onShowActivityLog={() => setShowActivityLog(true)}
        onShowMarkdownImport={() => setShowMarkdownImport(true)}
        onOpenEasterEgg={openEasterEgg}
        onTrelloSync={syncTrello}
        trelloSyncing={trelloSyncing}
        onNotionSync={syncNotion}
        notionSyncing={notionSyncing}
        onGCalSync={syncGCal}
        gcalSyncing={gcalSyncing}
      />
      <ProjectsView
        open={showProjects}
        title="Projects"
        tasks={tasks}
        onClose={() => setShowProjects(false)}
        onComplete={handleComplete}
        onEdit={handleEdit}
        onSnooze={handleSnooze}
        weatherByDate={weather.enabled ? weather.byDate : null}
        onTogglePin={(id, pinned) => setProjectPinned(id, pinned)}
        onAddChild={(project) => { setShowProjects(false); handleAddChildToProject(project) }}
        onSetChildVisibility={setChildVisibility}
        onCreateProject={handleCreateProject}
      />
      <DoneList
        open={showDone}
        title={isKept ? 'Caught' : 'Done'}
        onClose={() => setShowDone(false)}
        onUncomplete={handleUncomplete}
      />
      <ActivityLog
        open={showActivityLog}
        onClose={() => setShowActivityLog(false)}
        onRestore={handleRestore}
        queueLength={queueLength}
        onClearQueue={clearSyncQueue}
      />

      <NotificationsModal
        open={showNotifications}
        onClose={() => setShowNotifications(false)}
        onOpenTask={(taskId) => {
          const t = tasks.find(x => x.id === taskId)
          if (t) setEditTarget(t)
        }}
      />
      <RoutinesModal
        open={showRoutines}
        openToForm={routinesOpenToForm}
        onConsumeOpenToForm={() => setRoutinesOpenToForm(false)}
        title={isKept ? 'Loops' : 'Routines'}
        noun={isKept ? 'loop' : 'routine'}
        routines={routines}
        tasks={tasks}
        onAdd={addRoutine}
        onDelete={deleteRoutine}
        onTogglePause={togglePause}
        onUpdate={updateRoutineFromEditor}
        onSpawnNow={handleSpawnLoop}
        onLogHabit={(routineId) => {
          const task = logHabit(routineId)
          if (task) addSpawnedTasks([task])
          return task
        }}
        activeRoutineIds={activeRoutineIds}
        onSkipCycle={skipCycle}
        onClose={() => { setShowRoutines(false); setEditRoutineId(null); setEditRoutineMode(null) }}
        editRoutineId={editRoutineId}
        editRoutineMode={editRoutineMode}
        onClearEditRoutineId={() => setEditRoutineId(null)}
      />

      <SuggestionsModal
        open={showSuggestions}
        title={isKept ? 'Suggestions' : 'Routine suggestions'}
        onClose={() => setShowSuggestions(false)}
        onCreateTag={(name) => {
          // Accept a suggested tag = create the label client-side (normal CRUD
          // + sync), so the server never touches the labels blob. No-op if a
          // same-name label already exists.
          const clean = String(name || '').trim()
          if (!clean) return
          if (labels.some(l => l.name.toLowerCase() === clean.toLowerCase())) return
          const color = LABEL_COLORS[labels.length % LABEL_COLORS.length]
          const next = [...labels, { id: uuid(), name: clean, color }]
          setLabels(next)
          saveLabels(next)
          flushSync()
        }}
        onAccepted={() => {
          // Routine was just created server-side — refresh the local routines
          // cache on next SSE poke (handled by useServerSync), or fall back
          // to a manual flush. The user will see the new routine on the
          // Routines screen.
        }}
      />

      <GrowthAreasModal
        open={showGrowthAreas}
        onClose={() => setShowGrowthAreas(false)}
      />

      {/* A LENS over tasks that carry a time — nothing lives only here, so the
          rows open the ordinary task editor rather than duplicating actions. */}
      <ModalShell
        open={showReminders}
        onClose={() => setShowReminders(false)}
        title="Reminders"
      >
        <RemindersView
          tasks={tasks}
          onOpenTask={(t) => { setShowReminders(false); setEditTarget(t) }}
          onClearReminder={(t) => updateTask(t.id, { remind_at: null, last_touched: new Date().toISOString() })}
          onNewReminder={() => {
            setShowReminders(false)
            openAddModal({ remindAt: localDateTimeValue(nextHalfHour()) })
          }}
        />
      </ModalShell>

      <ListsModal
        open={showLists}
        onClose={() => setShowLists(false)}
        lists={lists}
        loading={listsLoading}
        onAdd={addList}
        onEdit={editList}
        onDelete={removeList}
        onReorder={reorderLists}
        sources={listSources}
        onAddSource={addListSource}
        onExpandSource={expandListSource}
        onRemoveSource={removeListSource}
      />

      <NotesModal
        open={showNotes}
        onClose={() => setShowNotes(false)}
        notes={notes}
        loading={notesLoading}
        onAdd={addNote}
        onUpdate={editNote}
        onDelete={removeNote}
        onPromote={async (note) => {
          // First line → task title, remainder → task notes; the note itself
          // is removed once the task exists (its content lives on in the task).
          const lines = String(note.body || '').split('\n')
          const title = (lines[0] || '').trim().slice(0, 200) || 'Note'
          const rest = lines.slice(1).join('\n').trim()
          handleAddTask({ title, ...(rest ? { notes: rest } : {}) })
          await removeNote(note.id)
        }}
      />

      <PackagesModal
        open={showPackages}
        packages={packages}
        onAdd={addPackage}
        onDelete={removePackage}
        onRefresh={refreshPackage}
        onRefreshAll={refreshAllPackages}
        onEdit={editPackage}
        onClose={() => setShowPackages(false)}
      />

      <AdviserModal
        open={showAdviser}
        adviser={adviserState}
        onClose={() => { setShowAdviser(false); setAdviserDraftSeed('') }}
        onOpenEasterEgg={openEasterEgg}
        draftSeed={adviserDraftSeed}
      />

      <TicTacToe
        open={tttOpen}
        onClose={() => setTttOpen(false)}
        onPointEarned={flushSync}
      />

      <AnalyticsModal
        open={showAnalytics}
        onClose={() => setShowAnalytics(false)}
        tasks={tasks}
        routines={routines}
        records={records}
        dailyStats={dailyStats}
        onOpenDone={() => setShowDone(true)}
      />

      {/* Anything that opens ON a task (snooze, add, scan, the editors, reframe)
          is drawn after the pages above. Every page and dialog shares one
          stacking level, so order is what decides who is on top: drawn before
          them, Snooze opened from a project step sat behind the Projects page. */}
      {snoozeTarget && (
        <SnoozeModal
          task={snoozeTarget}
          onSnooze={snoozeTask}
          onUnsnooze={unsnoozeTask}
          onClose={() => setSnoozeTarget(null)}
        />
      )}

      <AddTaskModal
        key={addModalKey}
        open={showAdd}
        onAdd={handleAddTask}
        onClose={() => { setShowAdd(false); setAddChildOfProject(null); setCreateAsProject(false) }}
        parentProject={addChildOfProject}
        createAsProject={createAsProject}
        initialDraft={addInitialDraft}
        onScanSchedule={() => setShowScanSchedule(true)}
      />

      <ScanScheduleModal
        open={showScanSchedule}
        onClose={() => setShowScanSchedule(false)}
        onImport={(tasks) => {
          for (const t of tasks) addTask(t)
        }}
      />

      {editTarget && useQuickEditor && (
        <QuickEditTask
          task={liveEditTarget}
          onSave={handleEditModalSave}
          onClose={() => setEditTarget(null)}
          onDelete={(id) => { handleDelete(id); setEditTarget(null) }}
          onStatusChange={handleStatusChange}
          onOpenFull={() => setEditFull(true)}
          onConvertToLoop={handleConvertToRoutine}
          onUpdateTask={updateTask}
        />
      )}

      {editTarget && !useQuickEditor && (
        <EditTaskModal
          task={liveEditTarget}
          onSave={handleEditModalSave}
          onClose={() => setEditTarget(null)}
          onDelete={(id) => { handleDelete(id); setEditTarget(null) }}
          onBacklog={handleBacklog}
          onProject={handleProject}
          onStatusChange={handleStatusChange}
          onConvertToRoutine={handleConvertToRoutine}
          weather={weather}
          projects={tasks.filter(t => t.status === 'project')}
          childTasks={tasks.filter(t => t.parent_id === liveEditTarget.id)}
          siblingSubs={liveEditTarget.parent_id
            ? tasks.filter(t => t.parent_id === liveEditTarget.parent_id && t.id !== liveEditTarget.id)
            : []}
          onLogSession={handleLogSession}
          onAddChild={(project) => {
            setEditTarget(null)
            handleAddChildToProject(project)
          }}
          onOpenTask={(otherTask) => setEditTarget(otherTask)}
          allTasks={tasks}
          onMerge={async (survivorId, duplicateId) => {
            const merged = await apiMergeTasks(survivorId, duplicateId)
            await refetchFromServer()
            setEditTarget(merged) // stay on the merged result
            return merged
          }}
          onSetEscalationRungs={setEscalationRungs}
          onLogEscalationAttempt={logEscalationAttempt}
          onAdvanceEscalationRung={advanceEscalationRung}
          onDismissEscalationAdvancePrompt={dismissEscalationAdvancePrompt}
          onResolveEscalation={resolveEscalation}
          onBrainstormEscalation={(t) => {
            setEditTarget(null)
            setAdviserDraftSeed(`I'm out of scripted moves on "${t.title}" — every rung on the escalation ladder has stalled. Can you brainstorm some genuinely new tactics (different contact channels, different people/departments, alternate approaches) and stage them as new rungs?`)
            setShowAdviser(true)
          }}
        />
      )}

      {reframeTarget && (
        <ReframeModal
          task={reframeTarget}
          onReframe={replaceTask}
          onClose={() => setReframeTarget(null)}
        />
      )}

      {isDesktop && !isKept && (
        <FloatingCapture
          onAddTask={(title) => {
            const id = addTask({ title })
            if (id) {
              // Quick-add lands a task with the configured default due-date,
              // M size, and the size-auto-infer hook will refine energy on
              // the next render tick. No EditTaskModal opens — the user is
              // doing rapid-fire capture, not careful curation.
            }
          }}
          onOpenWhatNow={() => setShowWhatNow(true)}
        />
      )}

      <ConfirmDialog
        open={!!chainConfirm}
        title={chainConfirm?.title || ''}
        body={chainConfirm?.body || ''}
        confirmLabel={chainConfirm?.confirmLabel || 'Confirm'}
        cancelLabel="Keep task"
        tone="danger"
        onConfirm={() => chainConfirm?.onConfirm?.()}
        onCancel={() => setChainConfirm(null)}
      />

      {toast && (
        <Toast
          // Keyed so a variant change (complete → yesterday, complete →
          // reopen) remounts: the copy is frozen on mount and would otherwise
          // keep saying the old thing.
          key={`${toast.variant || 'complete'}:${toast.variant ? toast.task?.id : toast.id}`}
          task={toast.variant ? toast.task : toast}
          todayCount={todayCount}
          variant={toast.variant || 'complete'}
          nextTask={toast.nextTask}
          onNextTaskClick={t => { setEditTarget(t); setToast(null) }}
          onDone={() => setToast(null)}
          onCreditYesterday={!toast.variant && canCreditYesterday({ ...toast, status: 'done' }) ? () => handleCreditYesterday(toast.id) : null}
          onUndo={() => {
            const shown = toast.variant ? toast.task : toast
            // The toast holds the pre-tick copy; the stamp rules want the
            // completed row (its completed_at decides which day comes off).
            handleUncomplete(tasks.find(t => t.id === shown.id) || shown, { quiet: true })
          }}
        />
      )}

      {updateVersion && (
        <div className="v2-update-overlay">
          <div className="v2-update-modal">
            <div className="v2-update-title">Update available</div>
            <div className="v2-update-version">{/^\d/.test(updateVersion) ? `v${updateVersion}` : updateVersion}</div>
            <div className="v2-update-sub">Refreshing automatically…</div>
            <button
              className="v2-update-reload"
              onClick={() => {
                if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(regs => { for (const r of regs) r.unregister() })
                window.location.reload()
              }}
            >
              Reload now
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

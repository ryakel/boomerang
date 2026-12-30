import { useEffect, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import KeptHeader from './KeptHeader'
import PullToRefresh from './PullToRefresh'
import TodayView from './TodayView'
import TodayKept2 from './TodayKept2'
import MainBoard from './MainBoard'
import NowHome from './now/NowHome'
import NowLine from './now/NowLine'
import { nowPlaces } from './now/places'
import { classicTodayOn } from './classicToday'
import { loadSettings, safeSetItem } from '../store'
import LoopsView from './LoopsView'
import TasksViewKept from './TasksViewKept'
import ThrowSheet from './ThrowSheet'
import { SheetHostContext } from './sheetHost'
import './shell.css'
import './mainBoard.css'

const HOME_KEY = 'boom_home_screen'   // 'now' | 'board', per phone

// Kept shell — the Boomerang IA on mobile (spec §6): KeptHeader · active
// surface · the one bottom line (Go to, tell it anything, Throw). Owns navigation + sheet
// state; data and mutation handlers come from AppV2 (shared hooks). Quokka
// lives in the header, not the nav.
export default function KeptShell({
  tasks = [], routines = [], labels = [], weatherByDate = null, packages = [],
  dailyStats = {},
  onCompleteTask, onCompleteMany, onUndoMany, onOpenTask, onToggleHabit, onRescheduleTask, onDeleteTask,
  onLogSession, onGmailKeep, onGmailDismiss, onReconcileYesterday, onReconcileKeep, onWhatNow, onToggleItem, onUnsnooze, onUpdateTask,
  onCycleImpact, onStatusChange, onRestoreStatus,
  onThrow, onThrowNote, onOpenFullAdd, onScanSchedule, onEditLoop, onAddLoop, onSpawnNow, onSkipCycle, onMarkLoopDay, onUnmarkLoopDay, onSkipLoopDay, onPushLoopOut, onSetLoopAutopilot, onToggleLoopPause, onDeleteLoop, onTurnOffLoopReminder, onSetKeepToday, onUpdateLoop,
  onOpenQuokka, onOpenSettings, onOpenPackages, onOpenAnalytics,
  onOpenProjects, onOpenActivity, onOpenSuggestions, onOpenNotifications,
  onOpenNotes,
  onOpenLists,
  onOpenReminders,
  pinnedNotes = [], onUnpinNote,
  onRefresh,
  syncStatus = 'synced', queueLength = 0,
}) {
  const [tab, setTab] = useState('today')
  // The board is the main screen (BOOM-79, everywhere since BOOM-81). The old
  // Today screen stays one tap away while the board is new.
  const [oldToday, setOldToday] = useState(false)
  // The home screen (BOOM-82) is the first thing the app opens on. The board
  // is one tap away, and a phone that was switched to it stays on it.
  const [home, setHomeState] = useState(() => {
    try { return localStorage.getItem(HOME_KEY) === 'board' ? 'board' : 'now' } catch { return 'now' }
  })
  const setHome = (v) => { setHomeState(v); safeSetItem(HOME_KEY, v) }
  const [mood, setMood] = useState('yours')
  const onNow = tab === 'today' && home === 'now' && !oldToday
  // The Today widget's tap (BOOM-61) lands on Today whatever tab was open.
  useEffect(() => {
    const open = () => setTab('today')
    window.addEventListener('boom-open-today', open)
    return () => window.removeEventListener('boom-open-today', open)
  }, [])
  const [throwOpen, setThrowOpen] = useState(false)
  // Sheets opened inside a surface portal to the shell root (SheetPortal.jsx).
  const [sheetHost, setSheetHost] = useState(null)
  // A new screen starts at its top. Every screen shares one scroller, so the
  // older Today screen (opened from the foot of the board) used to arrive
  // scrolled past its own way back.
  useEffect(() => {
    const el = sheetHost?.querySelector('.bm-shell-surface')
    if (el) el.scrollTop = 0
  }, [sheetHost, tab, home, oldToday])

  const go = (t) => { setTab(t); if (t !== 'today') setOldToday(false) }
  // Home is the one-thing-at-a-time screen, whichever screen this phone opens on.
  const goHome = () => { setOldToday(false); setHome('now'); setTab('today') }

  let surface
  if (tab === 'loops') {
    surface = <LoopsView routines={routines} tasks={tasks} onEditLoop={onEditLoop} onAddLoop={onAddLoop} onSpawnNow={onSpawnNow} onSkipCycle={onSkipCycle} onMarkLoopDay={onMarkLoopDay} onUnmarkLoopDay={onUnmarkLoopDay} onSkipLoopDay={onSkipLoopDay} onPushLoopOut={onPushLoopOut} onOpenSuggestions={onOpenSuggestions} onSetAutopilot={onSetLoopAutopilot} onTogglePause={onToggleLoopPause} onDeleteLoop={onDeleteLoop} onTurnOffLoopReminder={onTurnOffLoopReminder} onUpdateLoop={onUpdateLoop} onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onToggleHabit={onToggleHabit} />
  } else if (tab === 'tasks') {
    surface = (
      <TasksViewKept
        tasks={tasks} labels={labels}
        routines={routines} weatherByDate={weatherByDate}
        onToggleComplete={onCompleteTask} onToggleItem={onToggleItem} onOpenTask={onOpenTask}
        onDelete={onDeleteTask} onReschedule={onRescheduleTask} onUnsnooze={onUnsnooze}
        onCycleImpact={onCycleImpact} onStatusChange={onStatusChange} onRestoreStatus={onRestoreStatus} onSetKeepToday={onSetKeepToday}
      />
    )
  } else if (onNow) {
    surface = (
      <NowHome
        tasks={tasks} routines={routines} labels={labels} weatherByDate={weatherByDate} packages={packages}
        onCompleteTask={onCompleteTask} onCompleteMany={onCompleteMany} onUndoMany={onUndoMany} onOpenTask={onOpenTask} onEditLoop={onEditLoop}
        onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss}
        onReconcileYesterday={onReconcileYesterday} onReconcileKeep={onReconcileKeep}
        pinnedNotes={pinnedNotes} onOpenNotes={onOpenNotes}
        onShowTasks={() => setTab('tasks')} onOpenPackages={onOpenPackages}
        onOpenQuokka={onOpenQuokka} onOpenNotifications={onOpenNotifications || onOpenActivity}
        onUpdateTask={onUpdateTask}
        onShowBoard={() => setHome('board')} onMood={setMood}
        syncStatus={syncStatus} queueLength={queueLength}
      />
    )
  } else if (!oldToday) {
    surface = (
      <MainBoard
        tasks={tasks} routines={routines} labels={labels} weatherByDate={weatherByDate} packages={packages}
        onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onDeleteTask={onDeleteTask} onEditLoop={onEditLoop}
        onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss}
        onReconcileYesterday={onReconcileYesterday} onReconcileKeep={onReconcileKeep}
        pinnedNotes={pinnedNotes} onOpenNotes={onOpenNotes} onUnpinNote={onUnpinNote}
        onShowTasks={() => setTab('tasks')} onOpenPackages={onOpenPackages}
        onUpdateTask={onUpdateTask}
        onShowToday={() => setOldToday(true)}
        onShowNow={() => setHome('now')}
      />
    )
  } else {
    // Kept 2.0 Today. The classic screen is gated off (src/kept/classicToday.js);
    // same props either way.
    const Today = classicTodayOn(loadSettings()) ? TodayView : TodayKept2
    surface = (
      <>
      <button className="bm-mainboard-back" onClick={() => setOldToday(false)}>
        <ChevronLeft size={15} strokeWidth={2.2} /> Back to the board
      </button>
      <Today
        tasks={tasks} routines={routines} labels={labels} weatherByDate={weatherByDate}
        dailyStats={dailyStats}
        onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onToggleHabit={onToggleHabit}
        onDeleteTask={onDeleteTask} onEditLoop={onEditLoop}
        onLogSession={onLogSession} onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss}
        onReconcileYesterday={onReconcileYesterday} onReconcileKeep={onReconcileKeep}
        onUpdateTask={onUpdateTask}
        onWhatNow={onWhatNow}
        onCycleImpact={onCycleImpact}
        pinnedNotes={pinnedNotes} onOpenNotes={onOpenNotes} onUnpinNote={onUnpinNote}
        onShowTasks={() => setTab('tasks')}
      />
      </>
    )
  }

  return (
    <SheetHostContext.Provider value={sheetHost}>
    <div className={`bm-shell${onNow ? ' bn-on' : ''}`} data-bn-mood={onNow ? mood : undefined} ref={setSheetHost}>
      {!onNow && <KeptHeader
        onHome={goHome}
        onQuokka={onOpenQuokka}
        onBell={onOpenNotifications || onOpenActivity}
        syncStatus={syncStatus}
        queueLength={queueLength}
      />}
      <PullToRefresh onRefresh={onRefresh}>{surface}</PullToRefresh>
      {/* One bottom line on every screen (BOOM-84). The tab bar it replaces
          gave the app two different bottoms depending on where you stood. */}
      <NowLine
        onThrow={() => setThrowOpen(true)}
        here={onNow ? 'home' : tab === 'today' ? (oldToday ? null : 'board') : tab}
        places={nowPlaces({
          home: goHome,
          tasks: () => go('tasks'), loops: () => go('loops'), reminders: onOpenReminders,
          lists: onOpenLists, notes: onOpenNotes, projects: onOpenProjects, packages: onOpenPackages,
          quokka: onOpenQuokka, analytics: onOpenAnalytics, activity: onOpenActivity, settings: onOpenSettings,
          board: () => { setHome('board'); go('today') },
        })}
      />
      <ThrowSheet
        skin="now"
        open={throwOpen}
        onClose={() => setThrowOpen(false)}
        onThrow={onThrow}
        onThrowNote={onThrowNote}
        onMoreOptions={onOpenFullAdd}
        onScanSchedule={onScanSchedule}
      />
    </div>
    </SheetHostContext.Provider>
  )
}

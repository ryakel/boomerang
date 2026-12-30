import { useEffect, useRef, useState } from 'react'
import { Sparkles, Plus, Bell, ChevronLeft } from 'lucide-react'
import Logo from '../components/Logo'
import { SheetHostContext } from './sheetHost'
import { useSyncBounce } from '../hooks/useSyncBounce'
import TodayView from './TodayView'
import TodayKept2 from './TodayKept2'
import { classicTodayOn } from './classicToday'
import { loadSettings, safeSetItem } from '../store'
import MainBoard from './MainBoard'
import NowHome from './now/NowHome'
import { nowPlaces } from './now/places'
import TasksViewKept from './TasksViewKept'
import LoopsView from './LoopsView'
import ThrowSheet from './ThrowSheet'
import TodayRail from './TodayRail'
import './shell.css'
import './desktop.css'

const HOME_KEY = 'boom_home_screen'   // 'now' | 'board', per device; the phone shell reads the same key

// The desktop layout: a sidebar over the same screens the phone has, ⌘K Throw.
// It opens on the home screen and its sidebar is the phone's Go to list
// (src/kept/now/places.js), so a place has one name and one icon everywhere
// (BOOM-85).
export default function KeptDesktop({
  tasks = [], routines = [], labels = [], weatherByDate = null, packages = [],
  dailyStats = {},
  onCompleteTask, onCompleteMany, onUndoMany, onOpenTask, onToggleHabit, onRescheduleTask, onDeleteTask,
  onLogSession, onGmailKeep, onGmailDismiss, onReconcileYesterday, onReconcileKeep, onWhatNow, onToggleItem, onUnsnooze, onUpdateTask,
  onCycleImpact,
  onThrow, onThrowNote, onOpenFullAdd, onScanSchedule, onEditLoop, onAddLoop, onSpawnNow, onSkipCycle, onMarkLoopDay, onUnmarkLoopDay, onSkipLoopDay, onPushLoopOut, onSetLoopAutopilot, onToggleLoopPause, onDeleteLoop, onTurnOffLoopReminder, onSetKeepToday, onUpdateLoop,
  onOpenQuokka, onOpenSettings, onOpenPackages, onOpenAnalytics,
  onOpenProjects, onOpenSuggestions,
  onOpenNotes, onOpenLists, onOpenReminders, onOpenActivity, pinnedNotes = [], onUnpinNote,
  onOpenNotifications, onStatusChange, onRestoreStatus,
  syncStatus = 'synced', queueLength = 0,
}) {
  // 'home' | 'board' | 'today' (the older Today screen) | 'tasks' | 'loops'.
  // A device switched to the board opens on it next time, as on the phone.
  const [tab, setTabState] = useState(() => {
    try { return localStorage.getItem(HOME_KEY) === 'board' ? 'board' : 'home' } catch { return 'home' }
  })
  const setTab = (t) => {
    setTabState(t)
    if (t === 'home' || t === 'board') safeSetItem(HOME_KEY, t === 'board' ? 'board' : 'now')
  }
  const [mood, setMood] = useState('yours')
  // A new screen starts at its top. The column is one scroller for every
  // screen, so without this the older Today screen opened scrolled past its
  // own way back.
  const mainRef = useRef(null)
  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0 }, [tab])
  // The Today widget's tap (BOOM-61) lands on the first screen whatever was open.
  useEffect(() => {
    const open = () => setTabState(t => (t === 'board' || t === 'today') ? 'board' : 'home')
    window.addEventListener('boom-open-today', open)
    return () => window.removeEventListener('boom-open-today', open)
  }, [])
  const syncVisualState = useSyncBounce(syncStatus, queueLength)
  const [throwOpen, setThrowOpen] = useState(false)
  const [sheetHost, setSheetHost] = useState(null)

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setThrowOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // One list of places for both layouts. Settings sits at the foot of the
  // sidebar with Quokka and the bell, which the phone keeps in its top bar.
  const places = nowPlaces({
    home: () => setTab('home'),
    tasks: () => setTab('tasks'), loops: () => setTab('loops'), reminders: onOpenReminders,
    lists: onOpenLists, notes: onOpenNotes, projects: onOpenProjects, packages: onOpenPackages,
    analytics: onOpenAnalytics, activity: onOpenActivity, settings: onOpenSettings,
    board: () => setTab('board'),
  }).filter(p => p.run)
  const here = tab === 'today' ? 'board' : tab
  const settingsPlace = places.find(p => p.label === 'Settings')

  let surface
  if (tab === 'tasks') {
    surface = (
      <TasksViewKept
        tasks={tasks} labels={labels}
        routines={routines} weatherByDate={weatherByDate}
        onToggleComplete={onCompleteTask} onToggleItem={onToggleItem} onOpenTask={onOpenTask}
        onDelete={onDeleteTask} onReschedule={onRescheduleTask} onUnsnooze={onUnsnooze}
        onCycleImpact={onCycleImpact}
        boardable onStatusChange={onStatusChange} onRestoreStatus={onRestoreStatus} onSetKeepToday={onSetKeepToday}
      />
    )
  } else if (tab === 'loops') {
    surface = <LoopsView routines={routines} tasks={tasks} onEditLoop={onEditLoop} onAddLoop={onAddLoop} onSpawnNow={onSpawnNow} onSkipCycle={onSkipCycle} onMarkLoopDay={onMarkLoopDay} onUnmarkLoopDay={onUnmarkLoopDay} onSkipLoopDay={onSkipLoopDay} onPushLoopOut={onPushLoopOut} onOpenSuggestions={onOpenSuggestions} onSetAutopilot={onSetLoopAutopilot} onTogglePause={onToggleLoopPause} onDeleteLoop={onDeleteLoop} onTurnOffLoopReminder={onTurnOffLoopReminder} onUpdateLoop={onUpdateLoop} onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onToggleHabit={onToggleHabit} />
  } else if (tab === 'home') {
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
        onShowBoard={() => setTab('board')} onMood={setMood}
        syncStatus={syncStatus} queueLength={queueLength}
      />
    )
  } else if (tab === 'board') {
    surface = (
      <MainBoard
        tasks={tasks} routines={routines} labels={labels} weatherByDate={weatherByDate} packages={packages}
        onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onDeleteTask={onDeleteTask} onEditLoop={onEditLoop}
        onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss}
        onReconcileYesterday={onReconcileYesterday} onReconcileKeep={onReconcileKeep}
        pinnedNotes={pinnedNotes} onOpenNotes={onOpenNotes} onUnpinNote={onUnpinNote}
        onShowTasks={() => setTab('tasks')} onOpenPackages={onOpenPackages}
        onUpdateTask={onUpdateTask}
        onShowToday={() => setTabState('today')}
        onShowNow={() => setTab('home')}
      />
    )
  } else {
    const Today = classicTodayOn(loadSettings()) ? TodayView : TodayKept2
    surface = (
      <>
      <button className="bm-mainboard-back" onClick={() => setTabState('board')}>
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
    <div className="bm-desktop bm-desktop-sheets" ref={setSheetHost}>
      <aside className="bm-side">
        <div className="bm-side-brand">
          <Logo size={22} />
          <span className="v2-header-wordmark bm-header-mark" data-sync-state={syncVisualState}>
            {'boomerang.'.split('').map((ch, i) => (
              <span key={i} className="v2-header-wordmark-letter" style={{ '--letter-index': i }}>{ch}</span>
            ))}
          </span>
        </div>
        <button className="bm-side-throw" onClick={() => setThrowOpen(true)}>
          <Plus size={15} strokeWidth={2.4} /> Throw a task <kbd>⌘K</kbd>
        </button>
        <nav className="bm-side-places" aria-label="Go to">
          {places.filter(p => p !== settingsPlace).map(p => {
            const Icon = p.icon
            const on = p.id && p.id === here
            return (
              <button key={p.label} className={`bm-side-item${on ? ' is-active' : ''}`} aria-current={on ? 'page' : undefined} onClick={p.run}>
                <Icon size={17} strokeWidth={2} /> {p.label}
              </button>
            )
          })}
        </nav>
        <div className="bm-side-spacer" />
        <button className="bm-side-quokka" onClick={onOpenQuokka}>
          <Sparkles size={18} strokeWidth={2} style={{ color: 'var(--bm-ember)', flex: '0 0 auto' }} />
          <span><b>Quokka</b><span>ask anything, change anything</span></span>
        </button>
        <button className="bm-side-item" onClick={onOpenNotifications || onOpenActivity}>
          <Bell size={17} strokeWidth={2} /> Notifications
        </button>
        {settingsPlace && (
          <button className="bm-side-item" onClick={settingsPlace.run}>
            <settingsPlace.icon size={17} strokeWidth={2} /> {settingsPlace.label}
          </button>
        )}
      </aside>
      <main ref={mainRef} className={`bm-main${tab === 'home' ? ' bn-on' : ''}`} data-bn-mood={tab === 'home' ? mood : undefined}>{surface}</main>
      {(tab === 'tasks' || tab === 'loops') && (
        <TodayRail
          tasks={tasks} routines={routines}
          dailyStats={dailyStats}
          onCompleteTask={onCompleteTask} onOpenTask={onOpenTask} onWhatNow={onWhatNow}
        />
      )}
      <ThrowSheet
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

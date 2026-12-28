import { useMemo, useState } from 'react'
import {
  CircleDot, Inbox, Hourglass, Compass, CalendarDays, ChevronRight, ChevronDown, Check, X,
  Moon, History, Package, Clock, StickyNote, FolderKanban, Repeat2,
} from 'lucide-react'
import '@fontsource-variable/fraunces/full.css'
import '@fontsource-variable/dm-sans/opsz.css'
import { loadSettings, isCrisisTask, safeSetItem } from '../store'
import { buildImpactCtx } from '../impactContext'
import { localYMD } from '../dates'
import { buildTodayModel, normalizeEvents } from '../todayModel'
import { buildBoard, boardSubtitle } from '../boardModel'
import { routineFeathers } from './feathers'
import RowSwipe from './RowSwipe'
import { LASTNIGHT_KEY, useNotNow, clock, minutesLabel, useCalendarEvents, useNow } from './today2Hooks'
import { Ring, Head } from './today2Parts'
import SheetPortal from './SheetPortal'
import TodayAlarm from './TodayAlarm'
import WeekPlan from './WeekPlan'
import './shell.css'
import './today2.css'
import './mainBoard.css'

// The board (BOOM-79, D026): the main screen on the dev app. Every row says
// whose move it is. What goes where lives in src/boardModel.js, which sorts
// the Today model's own answers; this file only draws them and calls the
// handlers Today already uses. Nothing here scores, counts a streak or nags.

const shortDate = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function reasonLabel(reason) {
  switch (reason?.key) {
    case 'critical': return 'Critical'
    case 'reminder': return `Reminder ${clock(reason.at)}`
    case 'due': return 'Due today'
    case 'pinned': return 'Kept here until done'
    case 'committed': return 'Picked for today'
    case 'recent': return 'Was due yesterday'
    default: return null
  }
}

function Row({ task, ring, meta, first, onComplete, onOpen, onDelete, trailing }) {
  const row = (
    <div className={`t2-row${trailing ? ' t2-row-actions' : ''}${first ? ' is-first' : ''}`} data-task-id={task.id}>
      <Ring color={ring} onClick={() => onComplete?.(task)} label={`Catch it: ${task.title}`} />
      <button className="t2-row-body" onClick={() => onOpen?.(task)}>
        <span className="t2-row-title">{task.title}</span>
        {meta && <span className="t2-row-meta">{meta}</span>}
      </button>
      {trailing}
    </div>
  )
  return onDelete ? <RowSwipe onCatch={() => onComplete?.(task)} onDelete={() => onDelete(task)}>{row}</RowSwipe> : row
}

export default function MainBoard({
  tasks = [], routines = [], labels = [], weatherByDate = null, packages = [],
  onCompleteTask, onOpenTask, onDeleteTask, onEditLoop,
  onGmailKeep, onGmailDismiss, onReconcileYesterday, onReconcileKeep,
  pinnedNotes = [], onOpenNotes, onUnpinNote, onShowTasks, onOpenPackages, onShowToday, onShowNow, onUpdateTask,
}) {
  const now = useNow()
  const todayKey = localYMD(now)
  const rawEvents = useCalendarEvents(todayKey)
  const settings = loadSettings()

  const [notNow, dismissNotNow] = useNotNow(todayKey)
  const [lastNightHiddenOn, setLastNightHiddenOn] = useState(() => {
    try { return localStorage.getItem(LASTNIGHT_KEY) } catch { return null }
  })
  const [open, setOpen] = useState({})          // expanded checklists and "more" rows
  const [lastNightOpen, setLastNightOpen] = useState(false)
  const [slippedOpen, setSlippedOpen] = useState(false)
  const toggle = (k) => setOpen(s => ({ ...s, [k]: !s[k] }))

  const feathers = useMemo(() => routineFeathers(routines), [routines])
  const events = useMemo(() => (rawEvents ? normalizeEvents(rawEvents, tasks) : null), [rawEvents, tasks])
  // The same call Today and Tasks make, so all three agree on what needs
  // attention and on the one suggestion.
  const m = useMemo(() => buildTodayModel({
    tasks, routines, settings, now, events,
    rankCtx: buildImpactCtx({ labels, weatherByDate }),
    isCrisis: t => isCrisisTask(t, settings),
    notNow,
    lastNightHidden: lastNightHiddenOn === todayKey,
  // settings is read fresh each render on purpose (Settings saves don't notify).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tasks, routines, now, events, labels, weatherByDate, notNow, lastNightHiddenOn, todayKey])
  const b = useMemo(() => buildBoard({ today: m, tasks, packages }), [m, tasks, packages])

  const hideLastNight = () => {
    safeSetItem(LASTNIGHT_KEY, todayKey)
    setLastNightHiddenOn(todayKey)
  }

  const checklistRow = (c, key, first) => {
    const color = feathers[c.routine.id] || 'var(--bm-ember)'
    const isOpen = !!open[key]
    return (
      <div key={key}>
        <button className={`bd-fold${first ? ' is-first' : ''}`} onClick={() => toggle(key)} aria-expanded={isOpen}>
          <span className="t2-line-ring" style={{ '--ring': color }} aria-hidden="true" />
          <span className="t2-row-body bd-fold-body">
            <span className="t2-row-title">{c.routine.title}</span>
            <span className="t2-row-meta">{c.open.length} left of {c.total}{c.note ? ` · ${c.note}` : ''}</span>
          </span>
          {isOpen ? <ChevronDown size={15} strokeWidth={2} className="t2-faint" /> : <ChevronRight size={15} strokeWidth={2} className="t2-faint" />}
        </button>
        {isOpen && (
          <div className="bd-fold-items">
            {c.open.map(t => <Row key={t.id} task={t} ring={color} onComplete={onCompleteTask} onOpen={onOpenTask} />)}
            <button className="t2-more" onClick={() => onEditLoop?.(c.routine)}>Open {c.routine.title}</button>
          </div>
        )}
      </div>
    )
  }

  const yoursRow = (r, i) => {
    const first = i === 0
    if (r.kind === 'task') {
      const crit = r.reason.key === 'critical'
      return (
        <Row key={r.id} task={r.task} first={first}
          ring={crit ? 'var(--bm-danger)' : 'var(--bm-ember)'}
          meta={<><span className={`t2-why${crit ? ' is-over' : ''}`}>{reasonLabel(r.reason)}</span>{r.task.assignee ? ` · for ${r.task.assignee}` : ''}</>}
          onComplete={onCompleteTask} onOpen={onOpenTask} onDelete={onDeleteTask} />
      )
    }
    if (r.kind === 'checklist') return checklistRow(r.checklist, r.id, first)
    if (r.kind === 'loop') {
      const late = r.overdueDays > 0 ? ` · from ${r.overdueDays === 1 ? 'yesterday' : `${r.overdueDays} days ago`}` : ''
      return (
        <Row key={r.id} task={r.task} first={first} ring={feathers[r.routine.id] || 'var(--bm-ember)'}
          meta={<><Repeat2 size={12} strokeWidth={2} aria-hidden="true" /> {r.routine.cadence || 'loop'}{late}</>}
          onComplete={onCompleteTask} onOpen={onOpenTask} onDelete={onDeleteTask} />
      )
    }
    // A project: its one ready step, linked back to the whole plan.
    const plan = (
      <button className="t2-chip" onClick={() => onOpenTask?.(r.project)} aria-label={`Open the plan: ${r.project.title}`}>
        <FolderKanban size={13} strokeWidth={2.2} /> Plan
      </button>
    )
    if (r.step) {
      return (
        <Row key={r.id} task={r.step} first={first} ring="var(--bm-gold)" trailing={plan}
          meta={<>Next step of <b className="bd-of">{r.project.title}</b>{r.steps > 1 ? ` · ${r.steps - 1} more after` : ''}</>}
          onComplete={onCompleteTask} onOpen={onOpenTask} />
      )
    }
    return (
      <div key={r.id} className={`t2-row t2-row-actions${first ? ' is-first' : ''}`}>
        <span className="bd-noring" aria-hidden="true"><FolderKanban size={15} strokeWidth={2} /></span>
        <button className="t2-row-body" onClick={() => onOpenTask?.(r.project)}>
          <span className="t2-row-title">{r.project.title}</span>
          <span className="t2-row-meta">{r.stepAbove ? 'Its next step is already above.' : 'No step is ready. Open the plan to pick one.'}</span>
        </button>
        {plan}
      </div>
    )
  }

  const readyRow = (r, i) => (
    <div key={r.id} className={`t2-row t2-row-actions${i === 0 ? ' is-first' : ''}`} data-task-id={r.id}>
      <button className="t2-row-body" onClick={() => onOpenTask?.(r.task)}>
        <span className="t2-row-title">{r.task.title}</span>
        <span className="t2-row-meta">found in {r.task.gmail_message_id ? 'your email' : r.task.notion_page_id ? 'Notion' : 'an import'} · not on your list yet</span>
      </button>
      <button className="t2-chip" onClick={() => onGmailKeep?.(r.task)}><Check size={13} strokeWidth={2.6} /> Keep</button>
      <button className="t2-x" onClick={() => onGmailDismiss?.(r.task)} aria-label={`Dismiss: ${r.task.title}`}><X size={15} strokeWidth={2.2} /></button>
    </div>
  )

  const theirsRow = (r, i) => (
    <Row key={r.id} task={r.task} first={i === 0} ring="var(--bm-f-billabong)"
      meta={[
        r.days == null ? 'waiting' : r.days === 0 ? 'waiting since today' : `waiting ${r.days} ${r.days === 1 ? 'day' : 'days'}`,
        r.checkIn ? 'maybe check in' : null,
        r.task.assignee ? `with ${r.task.assignee}` : null,
      ].filter(Boolean).join(' · ')}
      onComplete={onCompleteTask} onOpen={onOpenTask} />
  )

  const comingRows = (items) => items.map((it, i) => {
    const e = it.event
    const isList = it.kind === 'checklist'
    const key = e ? `e-${e.id}` : isList ? `c-${it.routine.id}` : `t-${it.task.id}`
    const title = e ? e.title : isList ? it.routine.title : it.task.title
    const far = it.day && it.day !== m.todayKey && it.day !== m.tomorrowKey
    const when = far ? new Date(it.at).toLocaleDateString('en-US', { weekday: 'short' })
      : it.allDay ? 'All day' : it.kind === 'due' ? 'Due' : clock(it.at)
    const meta = e ? (e.calendar || 'Calendar')
      : isList ? `checklist · ${it.count} ${it.count === 1 ? 'item' : 'items'}`
        : it.waiting ? 'waiting on someone'
          : it.snoozed ? 'comes back'
            : it.kind === 'reminder' ? 'Reminder' : it.kind === 'due' ? 'due' : 'loop'
    const bar = e ? 'var(--bm-f-billabong)' : it.kind === 'reminder' ? 'var(--bm-gold)' : 'var(--t2-hair2)'
    const onClick = e ? null : isList ? () => onEditLoop?.(it.routine) : () => onOpenTask?.(it.task)
    const inner = (
      <>
        <span className="t2-clock-time">{when}</span>
        <span className="t2-clock-bar" style={{ background: bar }} aria-hidden="true" />
        <span className="t2-clock-body">
          <span className="t2-clock-title">{title}</span>
          <span className="t2-row-meta t2-clock-meta">{meta}</span>
        </span>
      </>
    )
    const cls = `t2-clock${i === 0 ? ' is-first' : ''}`
    return onClick ? <button key={key} className={cls} onClick={onClick}>{inner}</button> : <div key={key} className={cls}>{inner}</div>
  })

  const next = b.suggested.find(r => r.kind === 'next')
  const slipped = b.suggested.find(r => r.kind === 'slipped')
  const coming = [
    { key: 'later', group: b.coming }, { key: 'tomorrow', group: b.tomorrow }, { key: 'upcoming', group: b.upcoming },
  ].filter(x => x.group.items.length > 0)
  const quietCount = b.quiet.checklists.length + (b.quiet.lastNight.length > 0 ? 1 : 0) + (b.quiet.packages > 0 ? 1 : 0)
  const bigClear = b.allClear && b.theirsCount === 0 && coming.length === 0 && quietCount === 0

  return (
    <div className="bm-surface bm-t2 bm-mainboard">
      {pinnedNotes.map(n => (
        <div key={n.id} className="bm-note-sticky" onClick={() => onOpenNotes?.()} role="button" tabIndex={0}
          onKeyDown={e => { if (e.key === 'Enter') onOpenNotes?.() }}>
          <span className="bm-note-sticky-icon"><StickyNote size={15} strokeWidth={2} /></span>
          <span className="bm-note-sticky-text">{n.body}</span>
          <button className="bm-note-sticky-unpin" onClick={e => { e.stopPropagation(); onUnpinNote?.(n) }}
            aria-label="Unpin note" title="Unpin (keeps the note in Notes)">
            <X size={14} strokeWidth={2.2} />
          </button>
        </div>
      ))}

      <div className="t2-date">
        <div className="t2-date-line">
          <h1 className="t2-day">{now.toLocaleDateString('en-US', { weekday: 'long' })}</h1>
          <span className="t2-date-sub">{now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        </div>
        {!bigClear && <p className="t2-subtitle">{boardSubtitle(b)}</p>}
        {m.allDayToday?.length > 0 && (
          <p className="t2-allday">
            <CalendarDays size={13} strokeWidth={2} aria-hidden="true" />
            <span>{m.allDayToday.map(e => e.calendar ? `${e.title} (${e.calendar})` : e.title).join(' · ')}</span>
          </p>
        )}
      </div>

      <TodayAlarm />

      {/* The week's priorities and the Friday review, unchanged from Today. */}
      <WeekPlan tasks={tasks} todayKey={todayKey} onCompleteTask={onCompleteTask} onOpenTask={onOpenTask}
        onUpdateTask={onUpdateTask} onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss} />

      {bigClear && (
        <section className="t2-clear">
          <span className="t2-clear-mark" aria-hidden="true"><Check size={20} strokeWidth={2.2} /></span>
          <h2 className="t2-clear-title">Nothing needs you right now.</h2>
          <p className="t2-clear-sub">Anything you throw in comes back when it matters.</p>
        </section>
      )}

      {b.yours.length > 0 && (
        <section className="t2-card" data-board="yours">
          <Head icon={CircleDot} color="var(--bm-ember)" title="Your move" count={b.yoursCount} />
          {b.yours.map(yoursRow)}
          {b.yoursOverflow > 0 && (
            <button className="t2-more" onClick={() => onShowTasks?.()}>
              {b.yoursOverflow} more in Tasks <ChevronRight size={14} strokeWidth={2} />
            </button>
          )}
        </section>
      )}

      {b.ready.length > 0 && (
        <section className="t2-card" data-board="ready">
          <Head icon={Inbox} color="var(--bm-gold)" title="Ready for you to review" count={b.readyCount} />
          {b.ready.map(readyRow)}
          {open.ready && b.readyRest.map((r, i) => readyRow(r, i + 1))}
          {b.readyRest.length > 0 && !open.ready && (
            <button className="t2-more" onClick={() => toggle('ready')}>{b.readyRest.length} more <ChevronDown size={14} strokeWidth={2} /></button>
          )}
        </section>
      )}

      {b.theirs.length > 0 && (
        <section className="t2-card" data-board="theirs">
          <Head icon={Hourglass} color="var(--bm-f-billabong)" title="Waiting on someone else" count={b.theirsCount} />
          {b.theirs.map(theirsRow)}
          {open.theirs && b.theirsRest.map((r, i) => theirsRow(r, i + 1))}
          {b.theirsRest.length > 0 && !open.theirs && (
            <button className="t2-more" onClick={() => toggle('theirs')}>{b.theirsRest.length} more <ChevronDown size={14} strokeWidth={2} /></button>
          )}
        </section>
      )}

      {(next || slipped) && (
        <section className="t2-card" data-board="suggested">
          <Head icon={Compass} color="var(--t2-meta)" title="Suggested" />
          {next && (
            <div className="t2-next">
              <span className="t2-next-title">{next.task.title}</span>
              <span className="t2-next-meta">
                <Clock size={12} strokeWidth={2} aria-hidden="true" />
                <span>{[next.next.minutes != null && `About ${minutesLabel(next.next.minutes)}`, ...next.next.reasons].filter(Boolean).join(' · ')}</span>
              </span>
              {next.next.fitsBefore && (
                <span className="t2-next-meta">Fits before {next.next.fitsBefore.title} at {clock(next.next.fitsBefore.startMs)}</span>
              )}
              <div className="t2-next-actions">
                <button className="t2-btn t2-btn-primary" onClick={() => onOpenTask?.(next.task)}>Open</button>
                <button className="t2-btn t2-btn-ghost" onClick={() => dismissNotNow(next.task.id, next.next.reasonKey)}>Not now</button>
              </div>
            </div>
          )}
          {slipped && (
            <button className={`bd-fold${next ? '' : ' is-first'}`} onClick={() => setSlippedOpen(true)}>
              <History size={15} strokeWidth={2} className="t2-faint" aria-hidden="true" />
              <span className="t2-row-body bd-fold-body">
                <span className="t2-row-title">{slipped.count === 1 ? '1 thing slipped past its date' : `${slipped.count} things slipped past their dates`}</span>
                <span className="t2-row-meta">Not late, just undecided. Give each a new date or let it go.</span>
              </span>
              <ChevronRight size={15} strokeWidth={2} className="t2-faint" />
            </button>
          )}
        </section>
      )}

      {coming.map(({ key, group }) => (
        <section key={key} className="t2-card" data-board={key}>
          <Head icon={key === 'later' && m.phase === 'evening' ? Moon : CalendarDays} color="var(--t2-meta)" title={group.label} />
          {comingRows(group.items)}
        </section>
      ))}

      <div className="t2-quiet" data-board="quiet">
        {b.quiet.checklists.map((c, i) => (
          <div key={`${c.routine.id}|${c.due}`} className="bd-quiet-fold">{checklistRow(c, `q|${c.routine.id}|${c.due}`, i === 0)}</div>
        ))}

        {b.quiet.lastNight.length > 0 && (
          <div className="t2-quiet-group">
            <button className="t2-qrow" onClick={() => setLastNightOpen(v => !v)} aria-expanded={lastNightOpen}>
              <Moon size={15} strokeWidth={2} aria-hidden="true" />
              <span className="t2-qrow-text"><b>Last night</b> · {b.quiet.lastNight.length} to sort</span>
              {lastNightOpen ? <ChevronDown size={15} strokeWidth={2} className="t2-faint" /> : <ChevronRight size={15} strokeWidth={2} className="t2-faint" />}
            </button>
            {lastNightOpen && (
              <div className="t2-qpanel">
                {b.quiet.lastNight.map(({ task: t, kind }, i) => (
                  <div key={t.id} className={`t2-row t2-row-actions${i === 0 ? ' is-first' : ''}`}>
                    <button className="t2-row-body" onClick={() => onOpenTask?.(t)}>
                      <span className="t2-row-title">{t.title}</span>
                      <span className="t2-row-meta">{kind === 'ticked' ? 'ticked this morning' : 'still open'}</span>
                    </button>
                    <button className="t2-chip" onClick={() => onReconcileYesterday?.(t)}>
                      <Check size={13} strokeWidth={2.6} /> Yesterday
                    </button>
                    <button className="t2-x" onClick={() => onReconcileKeep?.(t)}
                      aria-label={kind === 'ticked' ? 'Keep it on today' : 'Still open'}>
                      <X size={15} strokeWidth={2.2} />
                    </button>
                  </div>
                ))}
                <button className="t2-more" onClick={hideLastNight}>Not now</button>
              </div>
            )}
          </div>
        )}

        {b.quiet.packages > 0 && (
          <button className="t2-qrow" onClick={() => onOpenPackages?.()}>
            <Package size={15} strokeWidth={2} aria-hidden="true" />
            <span className="t2-qrow-text"><b>{b.quiet.packages}</b> {b.quiet.packages === 1 ? 'package' : 'packages'} on the way</span>
            <ChevronRight size={15} strokeWidth={2} className="t2-faint" />
          </button>
        )}

        <div className="t2-extras">
          {onShowNow && <button className="t2-extra" onClick={onShowNow}>New home screen</button>}
          {onShowToday && <button className="t2-extra" onClick={onShowToday}>Old Today screen</button>}
        </div>
      </div>

      {slippedOpen && slipped && (
        <SheetPortal>
          <div className="bm-sheet-backdrop" onClick={() => setSlippedOpen(false)}>
            <div className="bm-sheet bm-t2 t2-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="To look over">
              <div className="bm-grabber" />
              <h2 className="bm-sheet-title">To look over</h2>
              <p className="t2-sheet-sub">Not late, just undecided. Open one to give it a new date, or let it go.</p>
              {slipped.items.map(({ task: t, since }, i) => (
                <Row key={t.id} task={t} first={i === 0} ring="var(--t2-hair2)"
                  meta={`was ${t.due_date ? 'due' : 'a reminder for'} ${shortDate(new Date(`${since}T12:00:00`).getTime())}`}
                  onComplete={onCompleteTask} onOpen={(x) => { setSlippedOpen(false); onOpenTask?.(x) }} />
              ))}
            </div>
          </div>
        </SheetPortal>
      )}
    </div>
  )
}

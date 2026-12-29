import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, FolderKanban, Footprints, Repeat2, Sparkles, StickyNote, User,
} from 'lucide-react'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/fraunces/full.css'
import { loadSettings, isCrisisTask, safeSetItem } from '../../store'
import { buildImpactCtx } from '../../impactContext'
import { localYMD } from '../../dates'
import { buildTodayModel, normalizeEvents } from '../../todayModel'
import { buildBoard, inTransit } from '../../boardModel'
import { buildNow, nowHeadline, recordThrown, thrownToday } from '../../nowModel'
import { useSyncBounce } from '../../hooks/useSyncBounce'
import Logo from '../../components/Logo'
import CarrierLogo from '../../components/CarrierLogo'
import { LASTNIGHT_KEY, useNotNow, clock, minutesLabel, useCalendarEvents, useNow, readJSON } from '../today2Hooks'
import SheetPortal from '../SheetPortal'
import TodayAlarm from '../TodayAlarm'
import WeekPlan from '../WeekPlan'
import '../shell.css'
import '../today2.css'
import './now.css'

// The home screen (BOOM-82): one thing at a time, the whole play one tap out.
// What is a card, in what order, and what rides the rail is decided in
// src/nowModel.js; this file draws it and calls the handlers the board and
// Today already use. Nothing here scores, counts a streak or nags.

const THROWN_KEY = 'boom_now_thrown'
const WORDMARK = 'boomerang.'.split('')
const LANE = { yours: 'Your move', review: 'For you to review', waiting: 'Waiting on someone else', idea: 'Worth a look', quiet: 'This week' }
const shortDate = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const days = (n) => (n == null ? 'waiting' : n === 0 ? 'since today' : `${n} ${n === 1 ? 'day' : 'days'}`)
const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'}`
// A project's card is a different card once its step changes.
const cardKey = (c) => (c.kind === 'project' ? `${c.id}|${c.step?.id || ''}` : c.id)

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

// What a card says and what its two buttons do. `go` is the set of handlers.
function describe(c, go) {
  const t = c.task
  const facts = (task, minutes) => [
    minutes != null && { icon: Clock, text: `About ${minutesLabel(minutes)}` },
    task.first_step && { icon: Footprints, text: `First: ${task.first_step}` },
    task.assignee && { icon: User, text: `For ${task.assignee}` },
    task.notes && { icon: StickyNote, text: String(task.notes).split('\n')[0].slice(0, 90) },
    !task.routine_id && task.created_at && localYMD(new Date(task.created_at)) !== go.todayKey
      && { icon: CalendarDays, text: `On your list since ${shortDate(new Date(task.created_at).getTime())}` },
  ].filter(Boolean)
  const notNow = { label: 'Not now', run: () => go.throwIt(c) }
  const done = (task) => ({ label: 'Done', run: () => go.finish(c, () => go.complete(task)) })

  switch (c.kind) {
    case 'task': return {
      title: t.title, chips: [reasonLabel(c.reason)], facts: facts(t, c.minutes),
      left: notNow, right: done(t), open: () => go.open(t),
    }
    case 'loop': return {
      title: t.title,
      facts: [{ icon: Repeat2, text: c.routine.cadence ? `Comes round ${c.routine.cadence}` : 'One of your loops' }, ...facts(t, null)],
      chips: [c.overdueDays > 0 ? `From ${c.overdueDays === 1 ? 'yesterday' : `${c.overdueDays} days ago`}` : 'Due today'],
      left: notNow, right: done(t), open: () => go.open(t),
    }
    case 'checklist': return {
      title: c.checklist.routine.title, chips: [`${c.checklist.open.length} left of ${c.checklist.total}`, c.checklist.note],
      ticks: c.checklist.open, left: notNow, right: { label: 'Open the list', run: () => go.openLoop(c.checklist.routine) },
      open: () => go.openLoop(c.checklist.routine),
    }
    case 'project': return {
      title: c.step ? c.step.title : c.project.title,
      chips: [c.step && c.project.title, c.play.index && `Step ${c.play.index} of ${c.play.total}`], chipIcon: FolderKanban,
      play: c.play, note: c.step ? null : (c.stepAbove ? 'Its next step is already in front of you.' : 'No step is ready. Open the plan to pick one.'),
      left: notNow, right: c.step ? done(c.step) : { label: 'Open the plan', run: () => go.open(c.project) },
      open: () => go.open(c.project), openLabel: 'Plan',
    }
    case 'proposal': return {
      title: t.title, chips: [`Found in ${c.source === 'email' ? 'your email' : c.source === 'notion' ? 'Notion' : 'an import'}`],
      quote: { label: 'Proposed', text: 'Not on your list yet. Keep it and it becomes a task; dismiss it and it stays gone.' },
      left: { label: 'Dismiss', run: () => go.finish(c, () => go.dismiss(t), 'thrown') },
      right: { label: 'Keep', run: () => go.finish(c, () => go.keep(t)) }, open: () => go.open(t),
    }
    case 'waiting': return {
      title: t.title, chips: [`Waiting ${days(c.days)}`, t.assignee && `with ${t.assignee}`],
      quote: { label: 'Still out', text: 'This has been with someone else for a while. A check-in might move it.' },
      left: { label: 'Keep waiting', run: () => go.throwIt(c) }, right: done(t), open: () => go.open(t),
    }
    case 'next': return {
      title: t.title, chips: c.next.reasons, facts: [
        ...facts(t, c.next.minutes),
        ...(c.next.fitsBefore ? [{ icon: Clock, text: `Fits before ${c.next.fitsBefore.title} at ${clock(c.next.fitsBefore.startMs)}` }] : []),
      ],
      left: { label: 'Not now', run: () => go.finish(c, () => go.notNext(t.id, c.next.reasonKey), 'thrown') },
      right: done(t), open: () => go.open(t),
    }
    default: return {
      title: c.count === 1 ? '1 thing slipped past its date' : `${c.count} things slipped past their dates`,
      chips: ['Not late, just undecided'],
      lines: c.items.slice(0, 4).map(i => i.task.title), more: Math.max(0, c.items.length - 4),
      left: notNow, right: { label: 'Look them over', run: () => go.slipped() }, open: () => go.slipped(),
    }
  }
}

function Card({ card, pos, leaving, go }) {
  const d = describe(card, go)
  const drag = useRef(null)
  const front = pos === 0 && !leaving
  const [ticked, setTicked] = useState(() => new Set())
  const deckOf = (el) => el.parentElement
  const down = (e) => {
    if (!front || e.target.closest('button')) return
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget, on: false, dx: 0, vx: 0, lastX: e.clientX, lastT: e.timeStamp }
  }
  const move = (e) => {
    const g = drag.current
    if (!g) return
    const dx = e.clientX - g.x
    if (!g.on) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - g.y)) return
      g.on = true
      g.el.setPointerCapture?.(g.id)
      g.el.classList.add('is-drag')
      deckOf(g.el).classList.add('is-swiping')
    }
    const dt = e.timeStamp - g.lastT
    if (dt > 0) g.vx = 0.7 * ((e.clientX - g.lastX) / dt) + 0.3 * g.vx
    g.lastX = e.clientX; g.lastT = e.timeStamp
    g.dx = dx
    g.el.style.transform = `translate(${dx}px, ${Math.abs(dx) * -0.04}px) rotate(${dx / 22}deg)`
    g.el.style.setProperty('--bn-pull', String(dx / 90))
    deckOf(g.el).style.setProperty('--bn-p', String(Math.min(1, Math.abs(dx) / 150)))
  }
  const up = () => {
    const g = drag.current
    drag.current = null
    if (!g?.on) return
    const deck = deckOf(g.el)
    // Far enough, or a quick flick: it goes. The flight starts from where the
    // card is, so the drag's own transform stays until the flight has read it.
    const right = g.dx > 90 || (g.vx > 0.55 && g.dx > 24)
    const left = g.dx < -90 || (g.vx < -0.55 && g.dx < -24)
    go.swipe.current = true
    if (right) d.right.run()
    else if (left) go.throwIt(card)
    go.swipe.current = false
    g.el.classList.remove('is-drag')
    deck.classList.remove('is-swiping')
    g.el.style.transform = ''
    g.el.style.removeProperty('--bn-pull')
    // If it didn't go, everything eases back. If it did, the deck resets
    // `--bn-p` once the cards behind have their new places (NowHome).
    if (!go.isLeaving(card.id)) deck.style.setProperty('--bn-p', '0')
  }
  // A tick shows for a moment before the item goes.
  const tick = (t) => {
    if (ticked.has(t.id)) return
    setTicked(s => new Set(s).add(t.id))
    setTimeout(() => go.complete(t), 240)
  }
  const chips = (d.chips || []).filter(Boolean)
  const steps = d.play ? d.play.steps : []
  const at = Math.max(0, steps.findIndex(s => s.state === 'now') - 1)
  const shown = steps.slice(at, at + 5)
  return (
    <article className={`bn-card bn-l-${card.lane}${leaving ? ' is-leaving' : ''}`} data-pos={leaving ? 0 : pos} data-card={card.id} data-kind={card.kind}
      style={{ zIndex: leaving ? 20 : 10 - pos }} aria-hidden={!front}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onTouchMove={e => { if (drag.current?.on) e.stopPropagation() }}>
      <span className="bn-stamp" aria-hidden="true">{d.right.label}</span>
      <span className="bn-stamp is-left" aria-hidden="true">Tomorrow</span>
      <div className="bn-tag">
        <i aria-hidden="true" /> {LANE[card.lane]}
        <button className="bn-open" onClick={d.open} tabIndex={front ? 0 : -1}>{d.openLabel || 'Open'} <ArrowUpRight size={14} strokeWidth={2.2} /></button>
      </div>
      <h2>{d.title}</h2>
      {chips.length > 0 && (
        <div className="bn-under">
          {chips.map((x, i) => (
            <span key={x} className={`bn-chip${i === 0 ? ' is-lane' : ''}`}>{i === 0 && d.chipIcon && <d.chipIcon size={12} strokeWidth={2.2} aria-hidden="true" />}{x}</span>
          ))}
        </div>
      )}
      <div className="bn-body">
        {d.facts?.length > 0 && (
          <ul className="bn-facts">
            {d.facts.map(f => <li key={f.text}><span className="bn-fact-ic"><f.icon size={15} strokeWidth={2} aria-hidden="true" /></span><span>{f.text}</span></li>)}
          </ul>
        )}
        {d.quote && <div className="bn-quote"><small>{d.quote.label}</small>{d.quote.text}</div>}
        {d.note && <div className="bn-quote">{d.note}</div>}
        {shown.length > 0 && (
          <ol className="bn-play" aria-label="The whole plan">
            {shown.map(s => <li key={s.id} className={`is-${s.state}`}>{s.title}</li>)}
            {steps.length > at + 5 && <li className="is-more">{steps.length - at - 5} more after</li>}
          </ol>
        )}
        {d.ticks && (
          <ul className="bn-ticks">
            {d.ticks.map(t => (
              <li key={t.id} className={ticked.has(t.id) ? 'is-ticked' : ''}>
                <button className="bn-tick" onClick={() => tick(t)} aria-label={`Catch it: ${t.title}`} tabIndex={front ? 0 : -1} />
                <span>{t.title}</span>
              </li>
            ))}
          </ul>
        )}
        {d.lines && (
          <ul className="bn-facts">
            {d.lines.map(x => <li key={x}><span>{x}</span></li>)}
            {d.more > 0 && <li><span>and {d.more} more</span></li>}
          </ul>
        )}
      </div>
      <div className="bn-acts">
        <button className="bn-btn" onClick={d.left.run} tabIndex={front ? 0 : -1}>{d.left.label}</button>
        <button className="bn-btn is-pri" onClick={d.right.run} tabIndex={front ? 0 : -1}>{d.right.label}</button>
      </div>
    </article>
  )
}

export default function NowHome({
  tasks = [], routines = [], labels = [], weatherByDate = null, packages = [],
  onCompleteTask, onOpenTask, onEditLoop, onGmailKeep, onGmailDismiss, onReconcileYesterday, onReconcileKeep, onUpdateTask,
  pinnedNotes = [], onOpenNotes, onShowTasks, onOpenPackages, onOpenQuokka, onOpenNotifications,
  onShowBoard, onMood, syncStatus = 'synced', queueLength = 0, unread = 0,
}) {
  const now = useNow()
  const todayKey = localYMD(now)
  const rawEvents = useCalendarEvents(todayKey)
  const settings = loadSettings()
  const syncState = useSyncBounce(syncStatus, queueLength)

  const [notNow, dismissNotNow] = useNotNow(todayKey)
  const [lastNightHiddenOn, setLastNightHiddenOn] = useState(() => {
    try { return localStorage.getItem(LASTNIGHT_KEY) } catch { return null }
  })
  const [thrownState, setThrownState] = useState(() => readJSON(THROWN_KEY))
  // Written from the latest state, not the render that scheduled it: a card
  // is set aside at the end of its flight.
  const saveThrown = (change) => setThrownState(prev => {
    const next = change(prev)
    safeSetItem(THROWN_KEY, JSON.stringify(next))
    return next
  })
  const thrown = useMemo(() => thrownToday(thrownState, todayKey), [thrownState, todayKey])

  const [view, setView] = useState('now')       // 'now' | 'all'
  const [sheet, setSheet] = useState(null)      // 'slipped' | 'lastNight'
  const [gone, setGone] = useState(() => new Set())   // acted on; hidden until the list catches up
  const [leaving, setLeaving] = useState({})    // id → how, while a card flies off
  const [undo, setUndo] = useState(null)        // the last card set aside

  const events = useMemo(() => (rawEvents ? normalizeEvents(rawEvents, tasks) : null), [rawEvents, tasks])
  // The same call the board, Today and Tasks make, so all of them agree on
  // what needs attention and on the one suggestion.
  const m = useMemo(() => buildTodayModel({
    tasks, routines, settings, now, events,
    rankCtx: buildImpactCtx({ labels, weatherByDate }),
    isCrisis: t => isCrisisTask(t, settings),
    notNow,
    lastNightHidden: lastNightHiddenOn === todayKey,
  // settings is read fresh each render on purpose (Settings saves don't notify).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tasks, routines, now, events, labels, weatherByDate, notNow, lastNightHiddenOn, todayKey])
  const board = useMemo(() => buildBoard({ today: m, tasks, packages }), [m, tasks, packages])
  const home = useMemo(() => buildNow({ board, today: m, tasks, thrown }), [board, m, tasks, thrown])

  // A card counts as gone the moment it starts to leave.
  const deck = home.deck.filter(c => !gone.has(cardKey(c)) && !leaving[c.id])
  const clear = deck.length === 0
  useEffect(() => { onMood?.(clear ? 'clear' : 'yours') }, [clear, onMood])

  // A card leaves in one movement from wherever it is (BOOM-83): the same
  // element, animated by script, then the thing itself happens. Each card
  // flies on its own, so a quick second tap lands on the next one.
  const deckRef = useRef(null)
  const swipe = useRef(false)
  const leavingRef = useRef(leaving)
  leavingRef.current = leaving
  const fly = (c, how, after) => {
    if (leavingRef.current[c.id]) return
    const swiped = swipe.current
    const el = [...(deckRef.current?.querySelectorAll('.bn-card') || [])].find(x => x.dataset.card === String(c.id))
    leavingRef.current = { ...leavingRef.current, [c.id]: how }
    setLeaving(l => ({ ...l, [c.id]: how }))
    let ended = false
    const end = () => {
      if (ended) return
      ended = true
      after()
      setLeaving(l => { const n = { ...l }; delete n[c.id]; return n })
    }
    if (!el?.animate) { setTimeout(end, 0); return }
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const at = getComputedStyle(el).transform
    const from = { transform: at && at !== 'none' ? at : 'translate(0px, 0px)', opacity: 1 }
    const frames = how === 'thrown'
      ? (swiped
        ? [from, { transform: 'translate(-150%, -18%) rotate(-38deg) scale(.5)', opacity: 0 }]
        : [from,
          { offset: 0.16, transform: 'translate(5%, 1%) rotate(4deg) scale(.985)', opacity: 1, easing: 'cubic-bezier(.4, 0, .6, 1)' },
          { offset: 0.62, transform: 'translate(-58%, -36%) rotate(-24deg) scale(.7)', opacity: 1 },
          { transform: 'translate(-155%, -12%) rotate(-56deg) scale(.42)', opacity: 0 }])
      : [from, { offset: 0.7, opacity: 1 }, { transform: 'translate(128%, -5%) rotate(13deg)', opacity: 0 }]
    const duration = calm ? 1 : swiped ? 260 : how === 'thrown' ? 600 : 380
    const anim = el.animate(frames, { duration, easing: swiped ? 'cubic-bezier(.2, .6, .4, 1)' : 'cubic-bezier(.45, 0, .7, 1)', fill: 'forwards' })
    anim.finished.then(end, end)
    setTimeout(end, duration + 400)   // a paused page must not strand the card
  }
  // The cards behind have their new places: the drag's progress is spent.
  useEffect(() => { deckRef.current?.style.setProperty('--bn-p', '0') }, [leaving])
  const go = {
    todayKey, swipe,
    isLeaving: (id) => !!leavingRef.current[id],
    open: (t) => onOpenTask?.(t),
    openLoop: (r) => onEditLoop?.(r),
    complete: (t) => onCompleteTask?.(t),
    keep: (t) => onGmailKeep?.(t),
    dismiss: (t) => onGmailDismiss?.(t),
    notNext: (id, key) => dismissNotNow(id, key),
    slipped: () => setSheet('slipped'),
    finish: (c, act, how = 'done') => fly(c, how, () => {
      const key = cardKey(c)
      setGone(s => new Set(s).add(key))
      setTimeout(() => setGone(s => { const n = new Set(s); n.delete(key); return n }), 5000)
      setUndo(null)
      act()
    }),
    // Not now: the card is set aside on this phone until tomorrow. The task is
    // never touched; it stays due and stays in Everything.
    throwIt: (c) => fly(c, 'thrown', () => { saveThrown(prev => recordThrown(prev, todayKey, c.id)); setUndo(c.id) }),
  }
  const bringBack = (id) => {
    saveThrown(prev => ({ date: todayKey, ids: id ? [...thrownToday(prev, todayKey)].filter(x => x !== id) : [] }))
    setUndo(null)
  }
  const hideLastNight = () => { safeSetItem(LASTNIGHT_KEY, todayKey); setLastNightHiddenOn(todayKey); setSheet(null) }

  const stack = deck.slice(0, 3)
  const flying = home.deck.filter(c => leaving[c.id])
  const headline = nowHeadline(deck.length)
  const moving = home.rail.filter(r => r.kind !== 'thrown' && r.kind !== 'overflow').length
  const carriers = [...new Set(packages.filter(inTransit).map(p => p.carrier).filter(Boolean))].slice(0, 3)
  const slipped = home.shelves.flatMap(s => s.items).find(c => c.kind === 'slipped')

  const top = (
    <div className="bn-top">
      {view === 'all' ? (
        <button className="bn-pill" onClick={() => setView('now')}><ChevronLeft size={16} strokeWidth={2.2} /> Now</button>
      ) : (
        <div className="bn-brand">
          <Logo size={26} />
          <span className="v2-header-wordmark bm-header-mark" data-sync-state={syncState}>
            {WORDMARK.map((ch, i) => <span key={i} className="v2-header-wordmark-letter" style={{ '--letter-index': i }}>{ch}</span>)}
          </span>
        </div>
      )}
      {view === 'all' && <span className="bn-brand" />}
      <button className="bn-pill is-quokka" onClick={onOpenQuokka}><Sparkles size={15} strokeWidth={2.1} /> Quokka</button>
      <button className="bn-pill is-round" onClick={onOpenNotifications} aria-label="Notifications">
        <Bell size={16} strokeWidth={2} />{unread > 0 && <span className="bn-dot" aria-hidden="true" />}
      </button>
    </div>
  )

  const tile = (key, lane, kicker, title, meta, onClick, extra) => (
    <button key={key} className={`bn-tile bn-l-${lane}${extra?.thrown ? ' is-thrown' : ''}`} onClick={onClick} data-tile={extra?.kind || lane}>
      <span className="bn-tile-k"><i aria-hidden="true" />{kicker}</span>
      <b>{title}</b>
      {meta && <small>{meta}</small>}
    </button>
  )

  const railTile = (r) => {
    switch (r.kind) {
      case 'waiting': return tile('w', 'waiting', 'Waiting on others', things(r.count), r.longest != null ? `longest ${days(r.longest)}` : null, () => setView('all'), r)
      case 'week': {
        const f = r.first
        const title = f.event ? f.event.title : f.kind === 'checklist' ? f.routine.title : f.task.title
        return tile('k', 'quiet', 'Coming up', title, r.count > 1 ? `and ${r.count - 1} more dated` : (f.allDay ? 'All day' : clock(f.at)), () => setView('all'), r)
      }
      case 'checklist': return tile(r.id, 'quiet', 'Checklist', r.checklist.routine.title, `${r.checklist.open.length} left of ${r.checklist.total}`, () => onEditLoop?.(r.checklist.routine), r)
      case 'lastNight': return tile('ln', 'quiet', 'Last night', `${r.count} to sort`, 'Did it yesterday, or still open?', () => setSheet('lastNight'), r)
      case 'packages': return tile('p', 'idea', 'On the way', `${r.count} ${r.count === 1 ? 'package' : 'packages'}`,
        carriers.length > 0 ? carriers.map(c => <CarrierLogo key={c} carrier={c} size={18} />) : 'Tracking', () => onOpenPackages?.(), r)
      case 'overflow': return tile('o', 'yours', 'Also yours', `${r.count} more`, 'In Tasks', () => onShowTasks?.(), r)
      default: return tile('t', 'quiet', 'Set aside', things(r.count), 'Back tomorrow', () => setView('all'), r)
    }
  }

  const shelfTile = (c) => {
    const open = c.kind === 'checklist' ? () => onEditLoop?.(c.checklist.routine)
      : c.kind === 'slipped' ? () => setSheet('slipped')
        : c.kind === 'project' ? () => onOpenTask?.(c.project) : () => onOpenTask?.(c.task)
    const title = c.kind === 'checklist' ? c.checklist.routine.title : c.kind === 'slipped' ? `${things(c.count)} slipped` : c.kind === 'project' ? (c.step?.title || c.project.title) : c.task.title
    const meta = c.thrown ? 'Set aside until tomorrow'
      : c.kind === 'task' ? reasonLabel(c.reason)
        : c.kind === 'loop' ? (c.routine.cadence || 'Loop')
          : c.kind === 'checklist' ? `${c.checklist.open.length} left of ${c.checklist.total}`
            : c.kind === 'project' ? (c.step ? c.project.title : 'No step ready')
              : c.kind === 'proposal' ? 'Keep or dismiss'
                : c.kind === 'waiting' ? `Waiting ${days(c.days)}`
                  : c.kind === 'next' ? (c.next.reasons[0] || 'Worth doing next') : 'Not late, just undecided'
    const kicker = c.kind === 'project' ? 'Project' : c.kind === 'loop' ? 'Loop' : c.kind === 'checklist' ? 'Checklist' : c.kind === 'proposal' ? 'Found' : c.kind === 'waiting' ? 'Waiting' : c.kind === 'next' ? 'Next' : c.kind === 'slipped' ? 'To look over' : 'Task'
    return tile(c.id, c.lane, kicker, title, meta, open, c)
  }

  const dated = (it, i) => {
    const e = it.event
    const title = e ? e.title : it.kind === 'checklist' ? it.routine.title : it.task.title
    const far = it.day && it.day !== m.todayKey && it.day !== m.tomorrowKey
    const when = far ? new Date(it.at).toLocaleDateString('en-US', { weekday: 'short' }) : it.allDay ? 'All day' : it.kind === 'due' ? 'Due' : clock(it.at)
    const meta = e ? (e.calendar || 'Calendar') : it.kind === 'checklist' ? 'Checklist' : it.waiting ? 'Waiting on someone' : it.snoozed ? 'Comes back' : it.kind === 'reminder' ? 'Reminder' : it.kind === 'due' ? 'Due' : 'Loop'
    const open = e ? undefined : it.kind === 'checklist' ? () => onEditLoop?.(it.routine) : () => onOpenTask?.(it.task)
    return tile(`${i}-${title}`, 'quiet', when, title, meta, open)
  }

  return (
    <div className={`bn-home${clear ? ' bn-clear' : ''}`} data-view={view}>
      {top}

      {view === 'now' ? (
        <div className="bn-view" key="now">
          <p className="bn-date">{now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</p>
          {m.allDayToday?.length > 0 && <p className="bn-allday">{m.allDayToday.map(e => e.title).join(' · ')}</p>}
          <h1 className="bn-brief" data-now="brief">
            <em key={headline.lead} className="bn-roll">{headline.lead}</em>{headline.tail}
            <span>{clear ? (moving > 0 ? ' The rest is moving without you.' : ' Anything you throw in comes back when it matters.') : (moving > 0 ? ' The rest is moving without you.' : '')}</span>
          </h1>

          {pinnedNotes.length > 0 && (
            <div className="bn-under">
              {pinnedNotes.map(n => <button key={n.id} className="bn-chip" onClick={() => onOpenNotes?.()}><StickyNote size={12} strokeWidth={2.2} aria-hidden="true" />{n.body}</button>)}
            </div>
          )}
          <div className="bm-t2 bn-embed"><TodayAlarm /></div>

          <div className="bn-deck" data-now="deck" ref={deckRef}>
            {clear && flying.length === 0 && (
              <div className="bn-empty">
                <b>Nothing needs you right now.</b>
                <span>Anything you throw in comes back when it matters.</span>
              </div>
            )}
            {/* One list in the model's own order, so a card is never moved or
                rebuilt in the page while it is animating. */}
            {home.deck.filter(c => leaving[c.id] || stack.includes(c)).map(c => (
              <Card key={cardKey(c)} card={c} pos={leaving[c.id] ? 0 : stack.indexOf(c)} leaving={leaving[c.id]} go={go} />
            ))}
          </div>
          <div className="bn-hint">
            <span>{deck.length > 1 ? `${deck.length - 1} behind this one` : deck.length === 1 ? 'Swipe right when it’s done, left for tomorrow' : ''}</span>
            {undo && thrown.has(undo) && <button onClick={() => bringBack(undo)}>Set aside until tomorrow · <b>Undo</b></button>}
          </div>

          <div className="bn-shelf-h bn-l-quiet">
            <i aria-hidden="true" /> Moving without you
            <span><button onClick={() => setView('all')} data-now="everything">Everything <ChevronRight size={13} strokeWidth={2.2} /></button></span>
          </div>
          {home.rail.length > 0 && <div className="bn-rail" data-now="rail">{home.rail.map(railTile)}</div>}
        </div>
      ) : (
        <div className="bn-view" key="all" data-now="all">
          <h1 className="bn-h1">Everything</h1>
          <p className="bn-sub">{home.shelves.length === 0 && home.groups.length === 0 ? 'Nothing is open.' : 'All of it, by whose move it is.'}</p>
          {thrown.size > 0 && <div className="bn-links"><button className="bn-link" onClick={() => bringBack(null)}>Bring back the {things(thrown.size)} you set aside</button></div>}

          {home.shelves.map(s => (
            <section key={s.lane} className={`bn-l-${s.lane}`} data-shelf={s.lane}>
              <div className="bn-shelf-h"><i aria-hidden="true" /> {LANE[s.lane]} <span>{s.items.length + s.more}</span></div>
              <div className="bn-rail">
                {s.items.map(shelfTile)}
                {s.more > 0 && tile('more', s.lane, 'Also yours', `${s.more} more`, 'In Tasks', () => onShowTasks?.())}
              </div>
            </section>
          ))}
          {home.groups.map(g => (
            <section key={g.label} className="bn-l-quiet" data-shelf="dated">
              <div className="bn-shelf-h"><i aria-hidden="true" /> {g.label} <span>{g.items.length}</span></div>
              <div className="bn-rail">{g.items.map(dated)}</div>
            </section>
          ))}
          {home.rail.some(r => ['checklist', 'lastNight', 'packages'].includes(r.kind)) && (
            <section className="bn-l-quiet" data-shelf="quiet">
              <div className="bn-shelf-h"><i aria-hidden="true" /> Running quietly</div>
              <div className="bn-rail">{home.rail.filter(r => ['checklist', 'lastNight', 'packages'].includes(r.kind)).map(railTile)}</div>
            </section>
          )}

          <div className="bm-t2 bn-embed bn-weekplan">
            <WeekPlan tasks={tasks} todayKey={todayKey} onCompleteTask={onCompleteTask} onOpenTask={onOpenTask}
              onUpdateTask={onUpdateTask} onGmailKeep={onGmailKeep} onGmailDismiss={onGmailDismiss} />
          </div>
          <div className="bn-links">
            <button className="bn-link" onClick={() => onShowTasks?.()}>All tasks</button>
            {onShowBoard && <button className="bn-link" onClick={onShowBoard}>The board as a list</button>}
          </div>
        </div>
      )}

      {sheet === 'slipped' && slipped && (
        <SheetPortal>
          <div className="bn-scrim" onClick={() => setSheet(null)}>
            <div className="bn-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="To look over">
              <div className="bn-grab" />
              <h3>To look over</h3>
              <p className="bn-sheet-sub">Not late, just undecided. Open one to give it a new date, or let it go.</p>
              {slipped.items.map(({ task: t, since }) => (
                <div key={t.id} className="bn-srow">
                  <button className="bn-tick" onClick={() => onCompleteTask?.(t)} aria-label={`Catch it: ${t.title}`} />
                  <button className="bn-srow-body" onClick={() => { setSheet(null); onOpenTask?.(t) }}>
                    <b>{t.title}</b>
                    <small>was {t.due_date ? 'due' : 'a reminder for'} {shortDate(new Date(`${since}T12:00:00`).getTime())}</small>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </SheetPortal>
      )}

      {sheet === 'lastNight' && board.quiet.lastNight.length > 0 && (
        <SheetPortal>
          <div className="bn-scrim" onClick={() => setSheet(null)}>
            <div className="bn-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="Last night">
              <div className="bn-grab" />
              <h3>Last night</h3>
              <p className="bn-sheet-sub">Did these get done yesterday, or are they still open?</p>
              {board.quiet.lastNight.map(({ task: t, kind }) => (
                <div key={t.id} className="bn-srow">
                  <button className="bn-srow-body" onClick={() => { setSheet(null); onOpenTask?.(t) }}>
                    <b>{t.title}</b>
                    <small>{kind === 'ticked' ? 'ticked this morning' : 'still open'}</small>
                  </button>
                  <button className="bn-mini is-pri" onClick={() => onReconcileYesterday?.(t)}><Check size={13} strokeWidth={2.6} /> Yesterday</button>
                  <button className="bn-mini" onClick={() => onReconcileKeep?.(t)}>{kind === 'ticked' ? 'Today' : 'Still open'}</button>
                </div>
              ))}
              <div className="bn-links"><button className="bn-link" onClick={hideLastNight}>Not now</button></div>
            </div>
          </div>
        </SheetPortal>
      )}
    </div>
  )
}

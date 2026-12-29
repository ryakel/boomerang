import { useEffect, useRef, useState } from 'react'
import { SlidersHorizontal, ScanLine, Pin } from 'lucide-react'
import { localYMD, addDays, localDateTimeValue, nextHalfHour } from '../dates'
import useSheetSwipeDown from '../hooks/useSheetSwipeDown'
import './shell.css'

const DATES = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'weekend', label: 'Weekend' },
  { id: 'none', label: 'No date' },
]

function resolve(id) {
  if (id === 'today') return localYMD()
  if (id === 'tomorrow') return localYMD(addDays(new Date(), 1))
  if (id === 'weekend') {
    const d = new Date()
    const toSat = (6 - d.getDay() + 7) % 7 || 7
    return localYMD(addDays(d, toSat))
  }
  return null
}

// The Throw sheet — quick capture (spec §6). Title + a mode-specific second
// row; "More options" hands off to the full AddTaskModal with nothing lost.
//
// THREE MODES, one control: Task | Reminder | Note (2026-08-02). Each swaps the
// row under the title for the only thing that mode needs — day chips for a
// task, a date-and-time picker for a reminder, nothing for a note. They are
// alternatives to each other, which is exactly what the toggle at the top
// already says, so a reminder is picked the same way a note is rather than
// hidden behind an extra chip in an extra row at the bottom.
//
// A reminder is still an ordinary task carrying remind_at — the mode picks the
// SHAPE of the capture, not a different kind of record. And a reminder with no
// due date lands on Today: TodayView reads remind_at as the day when there is
// no due date, so nothing here needs to set one.
// skin="now": the phone shell's new look (src/kept/now/now.css). Same sheet,
// same behaviour; the desktop dialog leaves it off.
export default function ThrowSheet({ open, onClose, onThrow, onThrowNote, onMoreOptions, onScanSchedule, skin }) {
  const [title, setTitle] = useState('')
  const [dateId, setDateId] = useState('none')
  const [mode, setMode] = useState('task')
  const [remindAt, setRemindAt] = useState('')
  // Keep on Today: a conscious choice for a task that isn't due today. It holds
  // until done, unticked or due, so it's separate from the day chips (a task
  // can be due at the weekend AND kept on Today). Choosing Today already puts
  // it there, so the toggle steps aside for that chip.
  const [keepToday, setKeepToday] = useState(false)
  // True while the keyboard is up and the sheet is translated above it.
  const [lifted, setLifted] = useState(false)
  const inputRef = useRef(null)
  const sheetRef = useRef(null)
  // The keyboard-occlusion offset below (px, <= 0) — kept in a ref rather
  // than composed ad-hoc so the swipe-down handler can add its own live drag
  // offset on top of it without the two effects fighting over
  // sheet.style.transform.
  const kbOffsetRef = useRef(0)

  // Blur before closing — otherwise the focused input unmounts while the
  // keyboard is still up, and its dismiss animation unwinds mid-re-render of
  // whatever's now visible underneath (prod report: new tasks landing behind
  // the collapsing keyboard).
  const closeAndBlur = () => {
    inputRef.current?.blur()
    onClose?.()
  }

  const { applyExtraOffset, handleProps } = useSheetSwipeDown(sheetRef, closeAndBlur, kbOffsetRef)

  // Keyboard-occlusion handling — same visualViewport pattern BottomTabs.jsx
  // and FloatingCapture.jsx already use. Without this, an input this close to
  // the bottom of the layout viewport gets panned/covered by the iOS
  // keyboard, and the sheet (a fixed bottom overlay) never moves out of the
  // way of it.
  useEffect(() => {
    if (!open) return
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const occluded = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      kbOffsetRef.current = occluded > 0 ? -occluded : 0
      applyExtraOffset(0)
      // The sheet reserves home-indicator space in its bottom padding. Once
      // the keyboard covers the home indicator that reservation is just a band
      // of dead sheet-coloured space between the action button and the
      // keyboard — which is what made the sheet read as floating in the middle
      // of the screen rather than sitting on top of the keyboard.
      setLifted(occluded > 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      kbOffsetRef.current = 0
      applyExtraOffset(0)
      setLifted(false)
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [open, applyExtraOffset])

  // Escape closes, same as every other modal/sheet primitive (ModalShell,
  // ConfirmDialog) — this sheet previously only dismissed via backdrop tap.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const send = () => {
    const t = title.trim()
    if (!t) return
    if (mode === 'note') {
      onThrowNote?.({ body: t })
    } else {
      onThrow?.({
        title: t,
        dueDate: mode === 'reminder' ? null : resolve(dateId),
        remindAt: mode === 'reminder' ? (remindAt || null) : null,
        pinnedToToday: mode === 'task' && keepToday && dateId !== 'today',
      })
    }
    setTitle(''); setDateId('none'); setRemindAt(''); setKeepToday(false)
    closeAndBlur()
  }

  const openMoreOptions = () => {
    closeAndBlur()
    // Hand the reminder over too — a value typed here and then silently
    // dropped on the way to the full editor is the same class of bug as the
    // title/date handoff this callback exists to fix.
    onMoreOptions?.({
      title: title.trim(),
      dueDate: mode === 'reminder' ? null : resolve(dateId),
      remindAt: mode === 'reminder' ? (remindAt || null) : null,
      pinnedToToday: mode === 'task' && keepToday && dateId !== 'today',
    })
  }

  // Switching INTO reminder mode seeds the picker, so the common case is one
  // tap and done. Seeding on mount instead would mean every task capture
  // carried a time it never asked for.
  const pickMode = (m) => {
    setMode(m)
    if (m === 'reminder' && !remindAt) setRemindAt(localDateTimeValue(nextHalfHour()))
  }

  // Tapping a chip must not blur the title input. A blur closes the keyboard,
  // which drops the sheet; the next tap in the text box reopens it and the
  // sheet jumps back up. That up-down churn is the bug — reported as "click on
  // reminders or tasks and it drops. If at any point I click in the text box it
  // shoots it again." preventDefault on mousedown suppresses the focus
  // transfer while leaving the click itself intact.
  const keepFocus = (e) => e.preventDefault()

  const HEADINGS = { task: 'Throw a task', reminder: 'Set a reminder', note: 'Leave a note' }
  const PLACEHOLDERS = {
    task: 'What needs doing?',
    reminder: 'What should I remind you about?',
    note: 'What do you want to remember?',
  }
  const ACTIONS = { task: 'Throw it', reminder: 'Set it', note: 'Leave it' }

  return (
    <div className={`bm-sheet-backdrop${skin === 'now' ? ' bn-skin bn-throw-scrim' : ''}`} onClick={closeAndBlur}>
      <div
        className={`bm-sheet${lifted ? ' is-lifted' : ''}${skin === 'now' ? ' bn-throw' : ''}`}
        ref={sheetRef}
        onClick={e => e.stopPropagation()}
      >
        <div className="bm-sheet-handle" {...handleProps}>
          <div className="bm-grabber" />
        </div>
        <div className="bm-throw-mode-row">
          <h3 className="bm-sheet-title">{HEADINGS[mode]}</h3>
          <div className="bm-throw-mode">
            {/* Keep on Today: just the pin, beside the mode chips (owner,
                2026-11-21: the labelled chip in the date row was too big).
                Task mode only; dimmed when Today is the chosen day, which
                already puts it there. */}
            {mode === 'task' && (
              <button
                className={`bm-pick bm-throw-pin${keepToday && dateId !== 'today' ? ' is-on' : ''}`}
                aria-pressed={keepToday && dateId !== 'today'}
                aria-label="Keep on Today"
                title={dateId === 'today' ? 'Already on Today' : 'Keep on Today until it’s done'}
                disabled={dateId === 'today'}
                onMouseDown={keepFocus}
                onClick={() => setKeepToday(v => !v)}
              >
                <Pin size={14} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
            <button className={`bm-pick${mode === 'task' ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => pickMode('task')}>Task</button>
            <button className={`bm-pick${mode === 'reminder' ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => pickMode('reminder')}>Reminder</button>
            <button className={`bm-pick${mode === 'note' ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => pickMode('note')}>Note</button>
          </div>
        </div>
        <input
          ref={inputRef}
          className="bm-throw-input"
          placeholder={PLACEHOLDERS[mode]}
          value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') send() }}
          autoFocus
        />
        {mode === 'task' && (
          <div className="bm-chip-row">
            {DATES.map(d => (
              <button key={d.id} className={`bm-pick${dateId === d.id ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => setDateId(d.id)}>{d.label}</button>
            ))}
          </div>
        )}
        {mode === 'reminder' && (
          // The row a reminder needs, in the slot the day chips occupy for a
          // task — same position, same rhythm, no extra row.
          <input
            type="datetime-local"
            className="bm-throw-when"
            aria-label="Reminder time"
            value={remindAt}
            onChange={e => setRemindAt(e.target.value)}
          />
        )}
        <div className="bm-throw-actions">
          <button className="bm-btn bm-btn-fill" onClick={send} disabled={!title.trim()}>
            {ACTIONS[mode]}
            {skin === 'now' && (
              <svg width="20" height="20" viewBox="0 0 100 100" fill="none" aria-hidden="true">
                <path d="M 22 52 C 30 18, 70 18, 78 52" stroke="currentColor" strokeWidth="11" strokeLinecap="round" />
                <circle cx="78" cy="52" r="8" fill="currentColor" />
                <path d="M 30 70 C 42 82, 58 82, 70 70" stroke="currentColor" strokeWidth="10" strokeLinecap="round" opacity="0.6" />
              </svg>
            )}
          </button>
          {/* A reminder is still a task, so the full editor is just as valid a
              destination for one as it is for a plain capture. */}
          {/* Scan a schedule — a photo or PDF in, several dated tasks out.
              Only offered before anything is typed: a half-written title
              would be dropped on the way. */}
          {mode === 'task' && onScanSchedule && !title.trim() && (
            <button className="bm-btn bm-btn-ghost" onClick={() => { closeAndBlur(); onScanSchedule() }} aria-label="Scan a schedule">
              <ScanLine size={15} strokeWidth={2} />
            </button>
          )}
          {mode !== 'note' && (
            <button className="bm-btn bm-btn-ghost" onClick={openMoreOptions} aria-label="More options">
              <SlidersHorizontal size={15} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

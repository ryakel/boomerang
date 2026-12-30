import { useEffect, useMemo, useRef, useState } from 'react'
import { Trash2, Plus, Check, ChevronDown, Sliders, Sparkles, Monitor, Users, MapPin, Flame, Palette, Dumbbell, Zap, BookOpenText, Pin, CalendarClock, AlarmClock } from 'lucide-react'
import BlockSheet from './BlockSheet'
import AlarmCard from './AlarmCard'
import SheetPortal from './SheetPortal'
import { useAlarmRules } from './useAlarmRules'
import { blockLabel } from '../blockModel'
import ModalShell from '../components/ModalShell'
import AutosaveIndicator from '../components/AutosaveIndicator'
import DateField from '../components/DateField'
import { useTaskForm } from '../hooks/useTaskForm'
import { loadLabels, uuid, getNextDueDate } from '../store'
import { planLoopAbsorption } from '../loopAbsorb'
import { researchTask } from '../api'
import './QuickEditTask.css'

// Cadences offered inline. Deliberately the common ones — anything more exotic
// (ordinal weeks, day-of-month rules, stacks, follow-ups) is a full-editor job,
// and this chip's whole purpose is to not need one.
const CADENCES = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'annually', label: 'Yearly' },
  { id: 'custom', label: 'Every N' },
]

const STATUSES = [
  { id: 'not_started', label: 'Not started' },
  { id: 'doing', label: 'Doing' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'done', label: 'Done' },
]
const SIZES = ['XS', 'S', 'M', 'L', 'XL']
// Energy accents resolve via the shared --energy-* tokens (single source —
// tokens.css standard values, per-theme overrides in wallaby/kept palettes).
const ENERGY = [
  { id: 'desk', label: 'Desk', Icon: Monitor, color: 'var(--energy-desk)' },
  { id: 'people', label: 'People', Icon: Users, color: 'var(--energy-people)' },
  { id: 'errand', label: 'Errand', Icon: MapPin, color: 'var(--energy-errand)' },
  { id: 'confrontation', label: 'Confrontation', Icon: Flame, color: 'var(--energy-confrontation)' },
  { id: 'creative', label: 'Creative', Icon: Palette, color: 'var(--energy-creative)' },
  { id: 'physical', label: 'Physical', Icon: Dumbbell, color: 'var(--energy-physical)' },
]
const DRAIN = [{ v: 1, label: 'Low' }, { v: 2, label: 'Medium' }, { v: 3, label: 'High' }]

// Wallaby task editor — loggd-style chip language. Core config is presented as
// tappable chips that expand an inline picker, instead of always-on rows of
// segmented pills. Reuses useTaskForm + the same partial-save contract as
// EditTaskModal (updateTask merges, so the advanced fields it doesn't manage
// are preserved). Heavy/rare config lives behind "More options" → full editor.
export default function WallabyEditTask({ task, onSave, onClose, onDelete, onStatusChange, onOpenFull, onConvertToLoop, onUpdateTask }) {
  const form = useTaskForm({
    title: task.title, notes: task.notes, tags: task.tags || [],
    dueDate: task.due_date || '', size: task.size, size_inferred: task.size_inferred,
    // Client task objects carry camelCase energyLevel (db.js maps the
    // energy_level column on read); the snake_case fallback covers raw rows.
    energy: task.energy, energyLevel: task.energyLevel ?? task.energy_level,
    highPriority: task.high_priority, lowPriority: task.low_priority,
    // ISO in the store, datetime-local in the input.
    remindAt: task.remind_at ? String(task.remind_at).slice(0, 16) : '',
  })
  const [status, setStatus] = useState(task.status)
  const [checklists, setChecklists] = useState(Array.isArray(task.checklists) ? task.checklists : [])
  const [openChip, setOpenChip] = useState(null)
  const [newSub, setNewSub] = useState('')
  // Inline AI actions (prod report: "polish and research functions are
  // missing unless I go to more options"). Polish rides useTaskForm's
  // existing handler; Research mirrors the full editor's runner compactly.
  const [showResearch, setShowResearch] = useState(false)
  const [researchPrompt, setResearchPrompt] = useState('')
  const [researching, setResearching] = useState(false)
  const [researchError, setResearchError] = useState(null)
  const runResearch = async () => {
    const prompt = researchPrompt.trim()
    if (!prompt) return
    setResearching(true)
    setResearchError(null)
    try {
      const result = await researchTask(form.title || 'Untitled task', form.notes, prompt, [])
      if (result?.notes) form.setNotes(result.notes)
      setResearchPrompt('')
      setShowResearch(false)
    } catch (e) {
      setResearchError(e?.message || 'Research failed')
    } finally {
      setResearching(false)
    }
  }
  const labels = useMemo(() => loadLabels(), [])
  const labelById = useMemo(() => Object.fromEntries(labels.map(l => [l.id, l])), [labels])

  // ── Repeats → convert to a Loop ─────────────────────────────────────────────
  // Requested as "click recurrence in the quick edit as a checkbox and then
  // have it copy what has already been entered". So it converts IN PLACE from
  // what's on screen — title, notes, tags, and (via the absorption rule below)
  // the reminder — rather than bouncing to the full editor to retype it.
  const [cadence, setCadence] = useState('daily')
  const [customDays, setCustomDays] = useState('3')
  const [customUnit, setCustomUnit] = useState('days')
  const alreadyLoop = !!task.routine_id

  // What happens to this task's reminder once a loop exists. Computed live so
  // the nudge below updates as the cadence changes — it is a just-in-time
  // heads-up at the decision point, not a notification and not a surprise
  // discovered afterwards.
  const absorb = useMemo(() => {
    if (alreadyLoop || !onConvertToLoop) return null
    const draft = {
      cadence,
      custom_days: cadence === 'custom' ? Math.max(1, Number(customDays) || 1) : null,
      custom_unit: customUnit,
      schedule_day_of_week: null,
      created_at: new Date().toISOString(),
      completed_history: [],
    }
    // getNextDueDate owns the cadence grid; a throw here must not take the
    // editor down with it — the conversion is still valid without a nudge.
    let firstSpawn
    try { firstSpawn = getNextDueDate(draft) } catch { firstSpawn = null }
    return planLoopAbsorption({
      remindAt: form.remindAt || null,
      firstSpawn,
      cadence,
      customDays: cadence === 'custom' ? customDays : null,
      customUnit,
    })
  }, [alreadyLoop, onConvertToLoop, cadence, customDays, customUnit, form.remindAt])

  // Keep on Today (owner, 2026-11-21): a one-tap chip, not a picker. Holds the
  // task on Today until it's done, unticked or due. Projects pin elsewhere.
  const isProjectTask = task.status === 'project'
  const [keepToday, setKeepToday] = useState(!!task.pinned_to_today)
  // A block on the calendar (BOOM-57). Saved by its own sheet, not the autosave.
  const [blockOpen, setBlockOpen] = useState(false)
  const blockText = blockLabel(task, Date.now())
  // A loop task's alarm (BOOM-62): the loop's own Alarm card, reachable from
  // the task you actually tap on Today, not only from the loop's page.
  const alarms = useAlarmRules()
  const alarmRule = task.routine_id ? (alarms.state?.rules || []).find(r => r.sourceKind === 'routine' && r.sourceId === task.routine_id) : null
  const [alarmOpen, setAlarmOpen] = useState(false)

  // ── autosave (mirrors EditTaskModal; subset of fields — partial merge) ──────
  const savePayload = useMemo(() => ({
    title: form.title.trim(),
    notes: form.notes,
    tags: form.selectedTags,
    due_date: form.dueDate || null,
    remind_at: form.remindAt ? new Date(form.remindAt).toISOString() : null,
    size: form.size,
    energy: form.energy,
    energyLevel: form.energyLevel,
    high_priority: form.highPriority,
    low_priority: form.lowPriority,
    size_inferred: !!form.size,
    checklists,
    ...(isProjectTask ? {} : { pinned_to_today: keepToday }),
  }), [form.title, form.notes, form.selectedTags, form.dueDate, form.remindAt, form.size,
    form.energy, form.energyLevel, form.highPriority, form.lowPriority, checklists, keepToday, isProjectTask])

  const lastSavedJson = useRef(null)
  const [justSaved, setJustSaved] = useState(false)
  const justSavedTimer = useRef(null)
  useEffect(() => {
    const json = JSON.stringify(savePayload)
    if (lastSavedJson.current === null) { lastSavedJson.current = json; return }
    if (lastSavedJson.current === json) return
    if (!savePayload.title) return
    const t = setTimeout(() => {
      lastSavedJson.current = json
      onSave(task.id, savePayload)
      setJustSaved(true)
      if (justSavedTimer.current) clearTimeout(justSavedTimer.current)
      justSavedTimer.current = setTimeout(() => setJustSaved(false), 2000)
    }, 500)
    return () => clearTimeout(t)
  }, [savePayload, onSave, task.id])
  useEffect(() => () => { if (justSavedTimer.current) clearTimeout(justSavedTimer.current) }, [])

  // The debounce timer is cancelled on unmount, so an edit made <500ms before
  // leaving (back arrow or "More options") would silently drop. Flush it.
  const flushSave = () => {
    const json = JSON.stringify(savePayload)
    if (lastSavedJson.current !== null && lastSavedJson.current !== json && savePayload.title) {
      lastSavedJson.current = json
      onSave(task.id, savePayload)
    }
  }
  const handleClose = () => { flushSave(); onClose?.() }

  // Convert in place from what is on screen. flushSave first, or an edit made
  // in the last half-second is lost to the conversion's unmount.
  const convertToLoop = () => {
    flushSave()
    onConvertToLoop?.(task.id, {
      title: form.title.trim() || task.title,
      notes: form.notes,
      tags: form.selectedTags,
      cadence,
      customDays: cadence === 'custom' ? Math.max(1, Number(customDays) || 1) : null,
      customUnit,
      // Absorption: the loop inherits the reminder's time of day, and the
      // pending one-off is cleared only when it has already fired.
      triggerTime: absorb?.absorb ? absorb.triggerTime : null,
      remind: !!absorb?.absorb,
      clearTaskRemind: !!absorb?.clearTaskRemind,
    })
  }

  // ── status (separate path — handles completion / chain-breaks / trello) ─────
  const pickStatus = (s) => {
    setOpenChip(null)
    if (s === status) return
    setStatus(s)
    onStatusChange(task.id, s)
    // done + the chain-breaking moves take the task out of the active list.
    if (['done', 'cancelled', 'backlog', 'project'].includes(s)) handleClose()
  }

  // ── subtasks (single default checklist) ─────────────────────────────────────
  const subItems = checklists.flatMap(cl => (cl.items || []).map(it => ({ ...it, clId: cl.id })))
  const addSub = () => {
    const text = newSub.trim()
    if (!text) return
    setChecklists(prev => {
      const next = prev.length ? prev.map(c => ({ ...c, items: [...(c.items || [])] })) : [{ id: uuid(), name: 'Checklist', items: [] }]
      next[0].items.push({ id: uuid(), text, completed: false })
      return next
    })
    setNewSub('')
  }
  const toggleSub = (clId, itemId) => setChecklists(prev => prev.map(cl =>
    cl.id !== clId ? cl : { ...cl, items: cl.items.map(it => it.id === itemId ? { ...it, completed: !it.completed } : it) }))
  const removeSub = (clId, itemId) => setChecklists(prev => prev.map(cl =>
    cl.id !== clId ? cl : { ...cl, items: cl.items.filter(it => it.id !== itemId) }))

  // ── chip value labels ───────────────────────────────────────────────────────
  const energyMeta = ENERGY.find(e => e.id === form.energy)
  const priorityLabel = form.highPriority ? 'High' : form.lowPriority ? 'Low' : 'Normal'
  // Chips show a VALUE at rest, so this reads back the time rather than "Set".
  const remindLabel = form.remindAt
    ? new Date(form.remindAt).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    : 'None'
  const tagChips = form.selectedTags.map(id => labelById[id]).filter(Boolean)

  const chip = (id, label, value, tone) => (
    <button
      type="button"
      className={`wb-edit-chip${openChip === id ? ' is-open' : ''}${tone ? ` wb-edit-chip-${tone}` : ''}`}
      onClick={() => setOpenChip(openChip === id ? null : id)}
    >
      <span className="wb-edit-chip-key">{label}</span>
      <span className="wb-edit-chip-val">{value}</span>
      <ChevronDown size={13} strokeWidth={2.25} className="wb-edit-chip-caret" />
    </button>
  )

  return (
    <ModalShell
      open
      onClose={handleClose}
      title="Edit task"
      width="narrow"
      headerSlot={<AutosaveIndicator saved={justSaved} />}
    >
      <textarea
        className="wb-edit-title"
        value={form.title}
        onChange={e => form.setTitle(e.target.value)}
        onInput={e => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px` }}
        ref={el => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }}
        placeholder="Task title"
        rows={1}
      />

      <textarea
        className="wb-edit-notes"
        value={form.notes}
        onChange={e => form.setNotes(e.target.value)}
        placeholder="Add details or notes…"
        rows={3}
      />

      {/* AI actions — same capabilities as the full editor, zero detours. */}
      <div className="wb-edit-ai-row">
        <button className="wb-edit-ai-pill" onClick={form.handlePolish} disabled={form.polishing}>
          <Sparkles size={13} strokeWidth={2} /> {form.polishing ? 'Polishing…' : 'Polish'}
        </button>
        <button
          className={`wb-edit-ai-pill${showResearch ? ' is-active' : ''}`}
          onClick={() => setShowResearch(o => !o)}
        >
          <BookOpenText size={13} strokeWidth={2} /> Research
        </button>
      </div>
      {form.polishError && <div className="wb-edit-ai-error">{form.polishError}</div>}
      {showResearch && (
        <div className="wb-edit-research">
          <input
            className="wb-edit-sub-input wb-edit-research-input"
            value={researchPrompt}
            onChange={e => setResearchPrompt(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); runResearch() } }}
            placeholder="What should I look into?"
            autoFocus
          />
          <button className="wb-edit-ai-pill" onClick={runResearch} disabled={researching || !researchPrompt.trim()}>
            {researching ? 'Researching…' : 'Go'}
          </button>
        </div>
      )}
      {researchError && <div className="wb-edit-ai-error">{researchError}</div>}

      {/* Subtasks */}
      <div className="wb-edit-subs">
        {subItems.map(it => (
          <div key={it.id} className="wb-edit-sub">
            <button className={`wb-edit-sub-check${it.completed ? ' is-done' : ''}`} onClick={() => toggleSub(it.clId, it.id)} aria-label={it.completed ? 'Uncheck' : 'Check'}>
              {it.completed && <Check size={12} strokeWidth={3} color="var(--wb-on-action)" />}
            </button>
            <span className={`wb-edit-sub-text${it.completed ? ' is-done' : ''}`}>{it.text}</span>
            <button className="wb-edit-sub-del" onClick={() => removeSub(it.clId, it.id)} aria-label="Remove"><Trash2 size={13} strokeWidth={2} /></button>
          </div>
        ))}
        <div className="wb-edit-sub wb-edit-sub-add">
          <Plus size={15} strokeWidth={2.25} className="wb-edit-sub-addicon" />
          <input
            className="wb-edit-sub-input"
            value={newSub}
            onChange={e => setNewSub(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSub() } }}
            onBlur={addSub}
            placeholder="Add subtask…"
          />
        </div>
      </div>

      {/* Config chips */}
      <div className="wb-edit-chips">
        {chip('status', 'Status', STATUSES.find(s => s.id === status)?.label || status, status === 'done' ? 'done' : null)}
        {chip('due', 'Due', form.dueDate || 'No date')}
        {!isProjectTask && (
          <button
            className={`wb-edit-chip wb-edit-chip-keep${keepToday ? ' wb-edit-chip-high' : ''}`}
            aria-pressed={keepToday}
            onClick={() => setKeepToday(v => !v)}
          >
            <Pin size={13} strokeWidth={2.25} aria-hidden="true" />
            <span className="wb-edit-chip-key">Keep on Today</span>
            <span className="wb-edit-chip-val">{keepToday ? 'Yes' : 'No'}</span>
          </button>
        )}
        {!isProjectTask && onUpdateTask && status !== 'done' && (
          <button className={`wb-edit-chip wb-edit-chip-keep${blockText ? ' wb-edit-chip-high' : ''}`} onClick={() => setBlockOpen(true)}>
            <CalendarClock size={13} strokeWidth={2.25} aria-hidden="true" />
            <span className="wb-edit-chip-key">Block</span>
            <span className="wb-edit-chip-val">{blockText || 'None'}</span>
          </button>
        )}
        {alarmRule && (
          <button className={`wb-edit-chip wb-edit-chip-keep${alarmRule.enabled ? ' wb-edit-chip-high' : ''}`} onClick={() => setAlarmOpen(true)}>
            <AlarmClock size={13} strokeWidth={2.25} aria-hidden="true" />
            <span className="wb-edit-chip-key">Alarm</span>
            <span className="wb-edit-chip-val">{alarmRule.enabled ? 'On' : 'Off'}</span>
          </button>
        )}
        {chip('remind', 'Remind', remindLabel)}
        {onConvertToLoop && chip('repeats', 'Repeats', alreadyLoop ? 'Loop' : 'No')}
        {chip('priority', 'Priority', priorityLabel, form.highPriority ? 'high' : null)}
        {chip('energy', 'Energy', energyMeta ? `${energyMeta.label}${form.energyLevel ? ' · ' + (['low', 'medium', 'high'][form.energyLevel - 1] || '') : ''}` : 'None')}
        {chip('size', 'Size', form.size || 'Auto')}
        {chip('tags', 'Tags', tagChips.length ? `${tagChips.length} selected` : 'None')}
      </div>

      {/* Inline pickers */}
      {openChip === 'status' && (
        <div className="wb-edit-picker">
          {STATUSES.map(s => (
            <button key={s.id} className={`wb-edit-opt${status === s.id ? ' is-active' : ''}`} onClick={() => pickStatus(s.id)}>{s.label}</button>
          ))}
        </div>
      )}
      {openChip === 'due' && (
        <div className="wb-edit-picker wb-edit-picker-block">
          <DateField value={form.dueDate} onChange={form.setDueDate} />
        </div>
      )}
      {openChip === 'remind' && (
        <div className="wb-edit-picker wb-edit-picker-block">
          {/* A reminder is a MOMENT; the Due chip above is a DAY. Apple
              Reminders rings it — Boomerang never sends for this. */}
          <input
            type="datetime-local"
            className="wb-edit-date"
            aria-label="Reminder time"
            value={form.remindAt || ''}
            onChange={e => form.setRemindAt(e.target.value)}
          />
          {form.remindAt && (
            <button className="wb-edit-opt" style={{ marginTop: 8 }} onClick={() => form.setRemindAt('')}>
              Clear reminder
            </button>
          )}
        </div>
      )}
      {openChip === 'repeats' && (
        <div className="wb-edit-picker wb-edit-picker-block">
          {alreadyLoop ? (
            <span className="wb-edit-empty">
              This one already belongs to a loop. Change its cadence from the Loops tab.
            </span>
          ) : (
            <>
              <div className="wb-edit-picker-row">
                {CADENCES.map(c => (
                  <button
                    key={c.id}
                    className={`wb-edit-opt${cadence === c.id ? ' is-active' : ''}`}
                    onClick={() => setCadence(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {cadence === 'custom' && (
                <div className="wb-edit-picker-row">
                  <input
                    className="wb-edit-sub-input wb-edit-repeat-n"
                    type="number"
                    min="1"
                    value={customDays}
                    onChange={e => setCustomDays(e.target.value)}
                    aria-label="Repeat every N"
                  />
                  <button className={`wb-edit-opt${customUnit === 'days' ? ' is-active' : ''}`} onClick={() => setCustomUnit('days')}>days</button>
                  <button className={`wb-edit-opt${customUnit === 'months' ? ' is-active' : ''}`} onClick={() => setCustomUnit('months')}>months</button>
                </div>
              )}
              {/* The just-in-time nudge: what happens to the reminder, said
                  BEFORE the conversion, while it can still be changed. */}
              {absorb?.nudge && <div className="wb-edit-nudge">{absorb.nudge}</div>}
              <button className="wb-edit-opt wb-edit-opt-auto" style={{ marginTop: 8 }} onClick={convertToLoop}>
                Make it a loop
              </button>
            </>
          )}
        </div>
      )}
      {openChip === 'priority' && (
        <div className="wb-edit-picker">
          <button className={`wb-edit-opt${priorityLabel === 'Normal' ? ' is-active' : ''}`} onClick={() => { form.setHighPriority(false); form.setLowPriority(false) }}>Normal</button>
          <button className={`wb-edit-opt${form.highPriority ? ' is-active' : ''}`} onClick={() => { form.setHighPriority(true); form.setLowPriority(false) }}>High</button>
          <button className={`wb-edit-opt${form.lowPriority ? ' is-active' : ''}`} onClick={() => { form.setLowPriority(true); form.setHighPriority(false) }}>Low</button>
        </div>
      )}
      {openChip === 'energy' && (
        <div className="wb-edit-picker wb-edit-picker-block">
          <div className="wb-edit-picker-row">
            {ENERGY.map(e => {
              const E = e.Icon
              return (
                <button key={e.id} className={`wb-edit-opt wb-edit-opt-energy${form.energy === e.id ? ' is-active' : ''}`} style={form.energy === e.id ? { '--ec': e.color } : undefined} onClick={() => { form.setEnergy(form.energy === e.id ? null : e.id); if (!form.energyLevel) form.setEnergyLevel(2) }}>
                  <E size={15} strokeWidth={2} /> {e.label}
                </button>
              )
            })}
          </div>
          {form.energy && (
            <div className="wb-edit-picker-row">
              {DRAIN.map(d => (
                <button key={d.v} className={`wb-edit-opt${form.energyLevel === d.v ? ' is-active' : ''}`} onClick={() => form.setEnergyLevel(d.v)}>
                  {Array.from({ length: d.v }).map((_, i) => <Zap key={i} size={11} strokeWidth={2.5} />)} {d.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {openChip === 'size' && (
        <div className="wb-edit-picker">
          {SIZES.map(s => (
            <button key={s} className={`wb-edit-opt${form.size === s ? ' is-active' : ''}`} onClick={() => form.setSize(form.size === s ? null : s)}>{s}</button>
          ))}
          <button className="wb-edit-opt wb-edit-opt-auto" onClick={form.handleInferSize} disabled={form.sizing}>
            <Sparkles size={13} strokeWidth={2} /> {form.sizing ? 'Auto…' : 'Auto'}
          </button>
        </div>
      )}
      {openChip === 'tags' && (
        <div className="wb-edit-picker wb-edit-picker-wrap">
          {labels.map(l => (
            <button key={l.id} className={`wb-edit-tag${form.selectedTags.includes(l.id) ? ' is-active' : ''}`} style={{ '--tag': l.color }} onClick={() => form.toggleTag(l.id)}>{l.name}</button>
          ))}
          {labels.length === 0 && <span className="wb-edit-empty">No labels yet.</span>}
        </div>
      )}

      {/* Footer */}
      <div className="wb-edit-footer">
        <button className="wb-edit-more" onClick={() => { flushSave(); onOpenFull() }}>
          <Sliders size={15} strokeWidth={2} /> More options
        </button>
        <button className="wb-edit-delete" onClick={() => { onDelete?.(task.id) }}>
          <Trash2 size={15} strokeWidth={2} /> Delete
        </button>
      </div>
      {blockOpen && <BlockSheet task={task} updateTask={onUpdateTask} onClose={() => setBlockOpen(false)} />}
      {alarmOpen && (
        <SheetPortal>
          <div className="bm-sheet-backdrop bm-block-backdrop" onClick={() => setAlarmOpen(false)}>
            <div className="bm-sheet bm-t2 t2-sheet al-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="Alarm for this loop">
              <div className="bm-grabber" />
              <AlarmCard kind="routine" sourceId={task.routine_id} />
            </div>
          </div>
        </SheetPortal>
      )}
    </ModalShell>
  )
}

import { useEffect, useState } from 'react'
import { Check, ChevronDown, Trash2 } from 'lucide-react'
import * as client from './privateClient'
import { Confirm, Dot, GrowingText, Header, LoadState, Sheet } from './parts'
import { errorText, useLoad, useNav } from './hooks'
import { LABEL_COLORS } from '../../server/privateModel.js'

// One card. It saves as you type; nothing here is a step to complete. The
// marker says "Not saved" when the server can't be reached, and the edit is
// kept in memory and sent again, including after a lock.
export default function CardEditor({ noteId, cardId }) {
  const nav = useNav()
  const state = useLoad(async () => {
    const [card, notes] = await Promise.all([client.getCard(cardId), client.listNotes()])
    return { card, note: notes.find(n => n.id === noteId) }
  }, [cardId, noteId])
  const [card, setCard] = useState(null)
  const [config, setConfig] = useState(null)
  const [sheet, setSheet] = useState(null) // 'quadrant' | 'labels' | 'delete'
  const [saved, setSaved] = useState(client.saveState())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!state.data) return
    setCard(state.data.card)
    setConfig(state.data.note?.config || null)
  }, [state.data])
  useEffect(() => client.onSaveState(setSaved), [])
  // Leaving the card sends whatever is waiting, without holding the screen.
  useEffect(() => () => { client.flushCard(cardId) }, [cardId])

  const edit = (patch) => {
    setCard(c => ({ ...c, ...patch }))
    // A blank title is never sent: the card keeps its last real one.
    if ('title' in patch && !patch.title.trim()) return
    client.saveCard(cardId, patch)
  }

  const toggleLabel = (id) => {
    const labels = card.labels.includes(id) ? card.labels.filter(l => l !== id) : [...card.labels, id]
    edit({ labels })
  }
  const addLabel = async (name) => {
    const id = crypto.randomUUID()
    const labels = [...config.labels, { id, name, color: LABEL_COLORS[config.labels.length % LABEL_COLORS.length] }]
    const note = await client.updateNote(noteId, { config: { labels } })
    setConfig(note.config)
    if (note.config.labels.some(l => l.id === id)) edit({ labels: [...card.labels, id] })
  }
  const remove = async () => {
    setBusy(true); setError(null)
    try { await client.deleteCard(cardId); nav.back() }
    catch (e) { if (!(e instanceof client.LockedError)) setError(e) }
    finally { setBusy(false) }
  }

  const quadrant = config?.quadrants.find(q => q.id === card?.quadrant_id)
  const titleBlank = card && !card.title.trim()

  return (
    <>
      <div className="pn-scroll">
        <Header mid={card && (
          <span className={`pn-pill${saved === 'unsaved' ? ' is-unsaved' : ''}`} role="status">
            {saved === 'saved' && <><Check size={13} strokeWidth={2} />Saved</>}
            {saved === 'saving' && 'Saving…'}
            {saved === 'unsaved' && 'Not saved'}
          </span>
        )} />
        <LoadState state={state} what="this card" />
        {card && config && (
          <>
            <GrowingText className="pn-ctitle" aria-label="Title" placeholder="Title" value={card.title} maxLength={200}
              onChange={v => edit({ title: v.replace(/\n/g, ' ') })} />
            {titleBlank && <p className="pn-error" style={{ marginTop: 0 }}>A card needs a title.</p>}
            <label className="pn-flabel" htmlFor="pn-desc">Description</label>
            <GrowingText id="pn-desc" className="pn-area" value={card.description} maxLength={2000} placeholder="A line or two, if you want"
              onChange={v => edit({ description: v })} />
            <label className="pn-flabel" htmlFor="pn-notes">Notes</label>
            <GrowingText id="pn-notes" className="pn-area tall" value={card.notes} maxLength={50000} placeholder="Write as much or as little as you like"
              onChange={v => edit({ notes: v })} />
            <div className="pn-chips">
              <button type="button" className="pn-chip" onClick={() => setSheet('quadrant')}><em>In</em>{quadrant?.name}<ChevronDown size={15} strokeWidth={2} /></button>
              {config.order.enabled && (
                <label className="pn-chip"><em>{config.order.label}</em>
                  <input value={card.order_text} maxLength={40} aria-label={config.order.label} onChange={e => edit({ order_text: e.target.value })} />
                </label>
              )}
              <button type="button" className="pn-chip" onClick={() => setSheet('labels')}>
                <em>Labels</em>
                {card.labels.map(id => config.labels.find(l => l.id === id)).filter(Boolean).map(l => <span key={l.id}><Dot color={l.color} />{l.name}</span>)}
                <ChevronDown size={15} strokeWidth={2} />
              </button>
            </div>
            <div className="pn-foot">
              <button type="button" className="pn-del" onClick={() => setSheet('delete')}><Trash2 size={16} strokeWidth={2} />Delete</button>
            </div>
          </>
        )}
      </div>
      {sheet === 'quadrant' && (
        <Sheet title="Move to" onClose={() => setSheet(null)}>
          {config.quadrants.map(q => (
            <button type="button" key={q.id} className="pn-srow" onClick={() => { if (q.id !== card.quadrant_id) edit({ quadrant_id: q.id }); setSheet(null) }}>
              {q.name}{q.id === card.quadrant_id && <span className="pn-cur" aria-label="It’s here now"><Check size={18} strokeWidth={2} /></span>}
            </button>
          ))}
        </Sheet>
      )}
      {sheet === 'labels' && <LabelSheet config={config} chosen={card.labels} onToggle={toggleLabel} onAdd={addLabel} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && (
        <Confirm title="Delete this card?" body={error ? errorText(error) : 'It’s gone for good. There’s no undo.'} action="Delete" busy={busy}
          onClose={() => setSheet(null)} onConfirm={remove} />
      )}
    </>
  )
}

function LabelSheet({ config, chosen, onToggle, onAdd, onClose }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const add = async (e) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true); setError(null)
    try { await onAdd(name.trim()); setName('') }
    catch (err) { if (!(err instanceof client.LockedError)) setError(err) }
    finally { setBusy(false) }
  }
  return (
    <Sheet title="Labels" onClose={onClose}>
      {config.labels.length === 0 && <p className="pn-fine" style={{ margin: '0 2px 10px' }}>No labels yet. Add one below.</p>}
      {config.labels.map(l => (
        <button type="button" key={l.id} className="pn-srow" aria-pressed={chosen.includes(l.id)} onClick={() => onToggle(l.id)}>
          <span><Dot color={l.color} />{l.name}</span>
          {chosen.includes(l.id) && <span className="pn-cur"><Check size={18} strokeWidth={2} /></span>}
        </button>
      ))}
      <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <input className="pn-field" aria-label="New label" placeholder="New label" value={name} maxLength={32} onChange={e => setName(e.target.value)} />
        <button type="submit" className="pn-btn ghost" disabled={!name.trim() || busy}>Add</button>
      </form>
      {error && <p className="pn-error">{errorText(error)}</p>}
      <div className="pn-sheet-actions"><button type="button" className="pn-btn wide" onClick={onClose}>Done</button></div>
    </Sheet>
  )
}

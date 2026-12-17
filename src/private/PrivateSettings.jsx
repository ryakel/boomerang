import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import * as client from './privateClient'
import { Confirm, Dot, Header, LoadState } from './parts'
import { errorText, useLoad, useNav } from './hooks'
import { defaultGridConfig } from '../../server/privateModel.js'

// A new grid: a name and four quadrant names. Everything else has a default
// and can be changed later.
export function NewGrid() {
  const nav = useNav()
  const [name, setName] = useState('')
  const [quadrants, setQuadrants] = useState(() => defaultGridConfig().quadrants)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const create = async (e) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true); setError(null)
    try {
      const note = await client.createNote(name, { quadrants })
      nav.reset({ name: 'grid', noteId: note.id })
    } catch (err) { if (!(err instanceof client.LockedError)) setError(err) } finally { setBusy(false) }
  }
  return (
    <div className="pn-scroll">
      <Header />
      <h1 className="pn-h1">New grid</h1>
      <form onSubmit={create}>
        <label className="pn-flabel" htmlFor="pn-grid-name">Name</label>
        <input id="pn-grid-name" className="pn-field" autoFocus value={name} maxLength={80} placeholder="What is this grid for?" onChange={e => setName(e.target.value)} />
        <div className="pn-micro">The four quadrants</div>
        <div className="pn-picks">
          {quadrants.map((q, i) => (
            <input key={q.id} className="pn-field" aria-label={`Quadrant ${i + 1} name`} value={q.name} maxLength={40}
              onChange={e => setQuadrants(qs => qs.map(x => (x.id === q.id ? { ...x, name: e.target.value } : x)))} />
          ))}
        </div>
        <p className="pn-fine" style={{ margin: '12px 2px 0' }}>The last one starts hidden until you tap it. You can change that, and the names, at any time.</p>
        {error && <p className="pn-error">{errorText(error)}</p>}
        <button type="submit" className="pn-btn wide" style={{ marginTop: 18 }} disabled={!name.trim() || busy}>Create</button>
      </form>
    </div>
  )
}

// Names, which quadrants stay hidden, where a general add goes, the order
// field, and the label set.
export function GridSettings({ noteId }) {
  const nav = useNav()
  const state = useLoad(async () => (await client.listNotes()).find(n => n.id === noteId), [noteId])
  const [name, setName] = useState('')
  const [config, setConfig] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!state.data) return
    setName(state.data.name)
    setConfig(state.data.config)
  }, [state.data])

  const setQuadrant = (id, patch) => setConfig(c => ({ ...c, quadrants: c.quadrants.map(q => (q.id === id ? { ...q, ...patch } : q)) }))
  const setLabel = (id, patch) => setConfig(c => ({ ...c, labels: c.labels.map(l => (l.id === id ? { ...l, ...patch } : l)) }))
  const save = async () => {
    setBusy(true); setError(null)
    try { await client.updateNote(noteId, { name, config }); nav.back() }
    catch (e) { if (!(e instanceof client.LockedError)) setError(e) } finally { setBusy(false) }
  }
  const remove = async () => {
    setBusy(true); setError(null)
    try { await client.deleteNote(noteId); nav.reset({ name: 'home' }) }
    catch (e) { if (!(e instanceof client.LockedError)) { setError(e); setConfirming(false) } } finally { setBusy(false) }
  }

  return (
    <>
      <div className="pn-scroll">
        <Header />
        <LoadState state={state} what="these settings" />
        {config && (
          <>
            <h1 className="pn-h1">Settings</h1>
            <label className="pn-flabel" htmlFor="pn-set-name">Name</label>
            <input id="pn-set-name" className="pn-field" value={name} maxLength={80} onChange={e => setName(e.target.value)} />

            <div className="pn-micro">Quadrants</div>
            {config.quadrants.map((q, i) => (
              <div key={q.id} className="pn-quad">
                <input className="pn-field" aria-label={`Quadrant ${i + 1} name`} value={q.name} maxLength={40} onChange={e => setQuadrant(q.id, { name: e.target.value })} />
                <div className="pn-set-sub">
                  <label><input type="checkbox" checked={q.hidden} onChange={e => setQuadrant(q.id, { hidden: e.target.checked })} />Hidden until tapped</label>
                  <label><input type="radio" name="pn-default" checked={config.default_quadrant === q.id} onChange={() => setConfig(c => ({ ...c, default_quadrant: q.id }))} />New cards go here</label>
                </div>
              </div>
            ))}

            <div className="pn-micro">Order field</div>
            <div className="pn-set-sub" style={{ borderBottom: 'none', paddingBottom: 4 }}>
              <label><input type="checkbox" checked={config.order.enabled} onChange={e => setConfig(c => ({ ...c, order: { ...c.order, enabled: e.target.checked } }))} />Give cards a field to sort by</label>
            </div>
            {config.order.enabled && (
              <>
                <input className="pn-field" aria-label="Order field name" value={config.order.label} maxLength={24} onChange={e => setConfig(c => ({ ...c, order: { ...c.order, label: e.target.value } }))} />
                <p className="pn-fine" style={{ margin: '8px 2px 0' }}>Call it what you like. Cards sort by the first number you type in it.</p>
              </>
            )}

            <div className="pn-micro">Labels</div>
            {config.labels.length === 0 && <p className="pn-fine" style={{ margin: '0 2px' }}>None yet. Add labels from any card.</p>}
            {config.labels.map(l => (
              <div key={l.id} className="pn-set-row">
                <Dot color={l.color} />
                <input className="pn-field" aria-label="Label name" value={l.name} maxLength={32} onChange={e => setLabel(l.id, { name: e.target.value })} />
                <button type="button" className="pn-icon-btn" aria-label={`Remove label ${l.name}`} onClick={() => setConfig(c => ({ ...c, labels: c.labels.filter(x => x.id !== l.id) }))}><Trash2 size={16} strokeWidth={2} /></button>
              </div>
            ))}
            {config.labels.length > 0 && <p className="pn-fine" style={{ margin: '8px 2px 0' }}>Removing a label takes it off every card that has it.</p>}

            {error && <p className="pn-error">{errorText(error)}</p>}
            <button type="button" className="pn-btn wide" style={{ marginTop: 22 }} onClick={save} disabled={busy || !name.trim()}>Save</button>
            <div className="pn-foot">
              <button type="button" className="pn-del" onClick={() => setConfirming(true)}><Trash2 size={16} strokeWidth={2} />Delete this grid</button>
            </div>
          </>
        )}
      </div>
      {confirming && (
        <Confirm title="Delete this grid?" body="Every card in it goes too. There’s no undo." action="Delete" busy={busy}
          onClose={() => setConfirming(false)} onConfirm={remove} />
      )}
    </>
  )
}

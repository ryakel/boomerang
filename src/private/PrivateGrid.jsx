import { useEffect, useState } from 'react'
import { Check, ChevronRight, Ellipsis, EyeOff, Plus, Trash2 } from 'lucide-react'
import * as client from './privateClient'
import { Confirm, Dot, Header, LoadState, Sheet } from './parts'
import { errorText, orderLine, useLoad, useNav } from './hooks'

const TILE_ROWS = 5

// Where an unlock lands. One grid: straight to it. None: make one. More than
// one: a short list first.
export function Home() {
  const nav = useNav()
  const state = useLoad(() => client.listNotes(), [])
  const notes = state.data
  useEffect(() => {
    if (!notes) return
    if (notes.length === 0) nav.reset({ name: 'new' })
    else if (notes.length === 1) nav.reset({ name: 'grid', noteId: notes[0].id })
  }, [notes, nav])
  return (
    <div className="pn-scroll">
      <Header backLabel="Back to Notebook" />
      <LoadState state={state} what="your private notes" />
      {notes && notes.length > 1 && (
        <>
          <h1 className="pn-h1">Private notes</h1>
          <div>
            {notes.map(n => (
              <button type="button" key={n.id} className="pn-row-btn" onClick={() => nav.go({ name: 'grid', noteId: n.id })}>
                <span style={{ flex: '1 1 auto', minWidth: 0, fontWeight: 600, fontSize: 15 }}>{n.name}</span>
                <ChevronRight size={17} strokeWidth={1.75} style={{ color: 'var(--bm-text-faint)' }} />
              </button>
            ))}
          </div>
          <button type="button" className="pn-link" onClick={() => nav.go({ name: 'new' })}>New grid</button>
        </>
      )}
    </div>
  )
}

// The grid: four tiles, titles only, no counts. A hidden quadrant's cards are
// never asked for here, so a label filter has nothing of theirs to show.
export function Grid({ noteId }) {
  const nav = useNav()
  const state = useLoad(() => client.getNote(noteId), [noteId])
  const [filter, setFilter] = useState(null)
  const [adding, setAdding] = useState(null) // quadrant id to preselect
  const [menu, setMenu] = useState(false)
  const note = state.data?.note
  const cards = state.data?.cards || []
  const config = note?.config
  const shown = filter ? cards.filter(c => c.labels.includes(filter)) : cards
  const defaultName = config?.quadrants.find(q => q.id === config.default_quadrant)?.name

  return (
    <>
      <div className="pn-scroll has-bar">
        <Header backLabel="Lock and go back" right={note && (
          <button type="button" className="pn-round" aria-label="Grid options" onClick={() => setMenu(true)}><Ellipsis size={18} strokeWidth={2} /></button>
        )} />
        <LoadState state={state} what="this grid" />
        {note && (
          <>
            <h1 className="pn-h1">{note.name}</h1>
            {config.labels.length > 0 && (
              <div className="pn-filters" role="group" aria-label="Filter by label">
                <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>All</button>
                {config.labels.map(l => (
                  <button type="button" key={l.id} aria-pressed={filter === l.id} onClick={() => setFilter(f => (f === l.id ? null : l.id))}>
                    <Dot color={l.color} />{l.name}
                  </button>
                ))}
              </div>
            )}
            <div className="pn-grid">
              {config.quadrants.map(q => {
                const items = shown.filter(c => c.quadrant_id === q.id)
                return (
                  <section key={q.id} className="pn-tile" aria-label={q.name}>
                    <button type="button" className="pn-tile-open" aria-label={`Open ${q.name}`} onClick={() => nav.go({ name: 'quadrant', noteId, qid: q.id })} />
                    <div className="pn-thead">
                      <span className="pn-tname">{q.name}</span>
                      <button type="button" className="pn-tadd" aria-label={`Add to ${q.name}`} onClick={() => setAdding(q.id)}><Plus size={15} strokeWidth={2} /></button>
                    </div>
                    {q.hidden ? (
                      <div className="pn-thidden"><EyeOff size={22} strokeWidth={1.75} /><span>Hidden · tap to open</span></div>
                    ) : items.length === 0 ? (
                      <div className="pn-tempty">{filter ? 'None with this label' : 'Nothing here'}</div>
                    ) : (
                      <div className="pn-titems">
                        {items.slice(0, TILE_ROWS).map(c => <div key={c.id} className="pn-titem">{c.title}</div>)}
                        {items.length > TILE_ROWS && <div className="pn-tmore">More in here</div>}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          </>
        )}
      </div>
      {note && (
        <div className="pn-addbar">
          <button type="button" className="pn-add" onClick={() => setAdding(config.default_quadrant)}><Plus size={17} strokeWidth={2} />Add a card…</button>
          <div className="pn-hint">Goes to {defaultName} unless you pick</div>
        </div>
      )}
      {adding && (
        <QuickAdd note={note} quadrantId={adding} onClose={() => setAdding(null)}
          onSaved={(card, details) => { setAdding(null); if (details) nav.go({ name: 'card', noteId, cardId: card.id }); else state.reload() }} />
      )}
      {menu && (
        <Sheet title={note.name} onClose={() => setMenu(false)}>
          <button type="button" className="pn-srow" onClick={() => { setMenu(false); nav.go({ name: 'settings', noteId }) }}>Names, labels and settings</button>
          <button type="button" className="pn-srow" onClick={() => { setMenu(false); nav.go({ name: 'export', noteId }) }}>Export</button>
          <button type="button" className="pn-srow" onClick={() => { setMenu(false); nav.go({ name: 'new' }) }}>New grid</button>
        </Sheet>
      )}
    </>
  )
}

// A title is all it needs.
export function QuickAdd({ note, quadrantId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [qid, setQid] = useState(quadrantId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const save = async (details) => {
    if (!title.trim() || busy) return
    setBusy(true); setError(null)
    try { onSaved(await client.createCard(note.id, { title, quadrant_id: qid }), details) }
    catch (e) { if (!(e instanceof client.LockedError)) setError(e) }
    finally { setBusy(false) }
  }
  return (
    <Sheet title="New card" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); save(false) }}>
        <input className="pn-field" autoFocus aria-label="Title" placeholder="Title" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
        <div className="pn-micro">Put it in</div>
        <div className="pn-picks" role="group" aria-label="Put it in">
          {note.config.quadrants.map(q => (
            <button type="button" key={q.id} className="pn-pick" aria-pressed={qid === q.id} onClick={() => setQid(q.id)}>{q.name}</button>
          ))}
        </div>
        {error && <p className="pn-error">{errorText(error)}</p>}
        <div className="pn-sheet-actions">
          <button type="submit" className="pn-btn wide" disabled={!title.trim() || busy}>Save</button>
          <button type="button" className="pn-link" disabled={!title.trim() || busy} onClick={() => save(true)}>Save and add details</button>
        </div>
      </form>
    </Sheet>
  )
}

// One quadrant, full width. This is the only place a hidden quadrant's cards
// are ever asked for, and leaving the screen lets go of them.
export function Quadrant({ noteId, qid }) {
  const nav = useNav()
  const state = useLoad(() => client.getNote(noteId, [qid]), [noteId, qid])
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(null)
  const note = state.data?.note
  const config = note?.config
  const quadrant = config?.quadrants.find(q => q.id === qid)
  const cards = (state.data?.cards || []).filter(c => c.quadrant_id === qid)
  const labelOf = (id) => config.labels.find(l => l.id === id)

  return (
    <>
      <div className="pn-scroll has-bar">
        <Header />
        <LoadState state={state} what="these cards" />
        {note && (
          <>
            <h1 className="pn-h1">{quadrant.name}</h1>
            {cards.length === 0 && !state.loading && <p className="pn-empty">Nothing here.</p>}
            <ul className="pn-list">
              {cards.map(c => (
                <li key={c.id} className="pn-card-row">
                  <button type="button" className="pn-card-main" onClick={() => nav.go({ name: 'card', noteId, cardId: c.id })}>
                    <div className="pn-card-t">{c.title}</div>
                    {c.description && <div className="pn-card-d">{c.description}</div>}
                    {(c.labels.length > 0 || (config.order.enabled && c.order_text)) && (
                      <div className="pn-card-l">
                        {c.labels.map(id => labelOf(id)).filter(Boolean).map(l => <span key={l.id}><Dot color={l.color} />{l.name}</span>)}
                        {config.order.enabled && c.order_text && <span>{orderLine(config.order.label, c.order_text)}</span>}
                      </div>
                    )}
                  </button>
                  <button type="button" className="pn-dots" aria-label={`Move or delete ${c.title}`} onClick={() => setMoving(c)}><Ellipsis size={18} strokeWidth={2} /></button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {note && (
        <div className="pn-addbar">
          <button type="button" className="pn-add" onClick={() => setAdding(true)}><Plus size={17} strokeWidth={2} />Add to {quadrant.name}…</button>
        </div>
      )}
      {adding && (
        <QuickAdd note={note} quadrantId={qid} onClose={() => setAdding(false)}
          onSaved={(card, details) => { setAdding(false); if (details) nav.go({ name: 'card', noteId, cardId: card.id }); else state.reload() }} />
      )}
      {moving && <MoveSheet card={moving} config={config} onClose={() => setMoving(null)} onDone={() => { setMoving(null); state.reload() }} />}
    </>
  )
}

// Moving never needs the card open, and no direction is styled as better.
export function MoveSheet({ card, config, onClose, onDone }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (fn) => {
    setBusy(true); setError(null)
    try { await fn(); onDone() } catch (e) { if (!(e instanceof client.LockedError)) setError(e) } finally { setBusy(false) }
  }
  if (confirming) {
    return <Confirm title="Delete this card?" body="It’s gone for good. There’s no undo." action="Delete" busy={busy}
      onClose={onClose} onConfirm={() => run(() => client.deleteCard(card.id))} />
  }
  return (
    <Sheet title={card.title} onClose={onClose}>
      <div className="pn-micro" style={{ marginTop: 0 }}>Move to</div>
      {config.quadrants.map(q => (
        <button type="button" key={q.id} className="pn-srow" disabled={busy}
          onClick={() => (q.id === card.quadrant_id ? onClose() : run(() => client.moveCard(card.id, q.id)))}>
          {q.name}{q.id === card.quadrant_id && <span className="pn-cur" aria-label="It’s here now"><Check size={18} strokeWidth={2} /></span>}
        </button>
      ))}
      <button type="button" className="pn-srow danger" onClick={() => setConfirming(true)}><Trash2 size={17} strokeWidth={2} />Delete</button>
      {error && <p className="pn-error">{errorText(error)}</p>}
    </Sheet>
  )
}

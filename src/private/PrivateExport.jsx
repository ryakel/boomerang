import { useState } from 'react'
import * as client from './privateClient'
import { print } from './privateNative'
import { Header, LoadState, Sheet } from './parts'
import { useLoad } from './hooks'
import { buildExportHtml, exportMeta } from './exportHtml'

// Said once each time private notes are opened, not once ever: nothing about
// this feature is remembered on the phone.
let warned = false

// Taking part of a grid out of the app. Only the quadrants ticked here are
// ever asked for, and the long notes stay behind unless the switch is on.
export function Export({ noteId }) {
  const grid = useLoad(async () => (await client.listNotes()).find(n => n.id === noteId), [noteId])
  const quadrants = grid.data?.config.quadrants || []
  const [picked, setPicked] = useState(null)
  const [includeNotes, setIncludeNotes] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  // The third quadrant to start with, once the grid has loaded.
  const chosen = picked ?? (quadrants[2] ? [quadrants[2].id] : [])
  const key = chosen.join(',')
  const preview = useLoad(
    () => (grid.data && chosen.length ? client.getExport(noteId, chosen, includeNotes) : Promise.resolve(null)),
    [noteId, key, includeNotes, !!grid.data],
  )
  // Never show a preview of a choice that has since changed.
  const data = preview.loading ? null : preview.data
  const toggle = (id) => setPicked(quadrants.map(q => q.id).filter(q => (q === id ? !chosen.includes(q) : chosen.includes(q))))

  const send = async () => {
    setAsking(false); setBusy(true); setError(null)
    warned = true
    try {
      // Asked for again at this moment, so the page is what is saved now.
      const fresh = await client.getExport(noteId, chosen, includeNotes)
      const printedOn = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
      await print(buildExportHtml(fresh, { printedOn }))
    } catch (e) {
      if (!(e instanceof client.LockedError)) setError(e)
    } finally { setBusy(false) }
  }

  return (
    <>
      <div className="pn-scroll has-bar">
        <Header />
        <LoadState state={grid} what="this grid" />
        {grid.data && (
          <>
            <h1 className="pn-h1">Export</h1>
            <div className="pn-micro">What goes in</div>
            <div className="pn-ex-picks">
              {quadrants.map(q => (
                <label key={q.id} className="pn-ex-pick">
                  <input type="checkbox" checked={chosen.includes(q.id)} onChange={() => toggle(q.id)} />
                  <span>{q.name}</span>
                </label>
              ))}
              <label className="pn-ex-pick">
                <input type="checkbox" checked={includeNotes} onChange={e => setIncludeNotes(e.target.checked)} />
                <span>Include the notes on each card</span>
              </label>
            </div>
            <p className="pn-fine" style={{ margin: '12px 2px 0' }}>A printed or shared copy is outside the lock. Anyone who has it can read it.</p>

            <div className="pn-micro">What will leave</div>
            {chosen.length === 0 && <p className="pn-fine" style={{ margin: '0 2px' }}>Tick a quadrant to see it here.</p>}
            {chosen.length > 0 && preview.error && !data && <p className="pn-error">Couldn’t load the preview. Check your connection to your server.</p>}
            {data && (
              <div className="pn-ex-page" aria-label="Preview">
                {data.sections.map(s => (
                  <section key={s.id}>
                    <h2>{s.name}</h2>
                    {s.cards.length === 0 && <p className="pn-ex-none">Nothing here.</p>}
                    {s.cards.map((c, i) => {
                      const meta = exportMeta(c, data.order_label)
                      return (
                        <div key={i} className="pn-ex-card">
                          <div className="pn-card-t">{c.title}</div>
                          {meta && <div className="pn-ex-meta">{meta}</div>}
                          {c.description && <div className="pn-ex-text">{c.description}</div>}
                          {c.notes && <div className="pn-ex-text pn-ex-notes">{c.notes}</div>}
                        </div>
                      )
                    })}
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {grid.data && (
        <div className="pn-addbar">
          {error && <p className="pn-error" style={{ textAlign: 'center', margin: '0 0 8px' }}>{error.code === 'print' ? 'Couldn’t open the print sheet.' : 'That didn’t work. Try again.'}</p>}
          <button type="button" className="pn-btn wide" disabled={busy || chosen.length === 0} onClick={() => (warned ? send() : setAsking(true))}>Print or share</button>
        </div>
      )}
      {asking && (
        <Sheet title="This copy leaves the lock" onClose={() => setAsking(false)}>
          <div className="pn-confirm">
            <p>Once it is printed or shared, Face ID no longer protects it. Anyone who has the page or the file can read it.</p>
            <div className="pn-confirm-row">
              <button type="button" className="pn-btn ghost" onClick={() => setAsking(false)}>Not now</button>
              <button type="button" className="pn-btn" onClick={send}>Continue</button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  )
}

// A lock ends the session the warning was given in.
client.onLock(() => { warned = false })

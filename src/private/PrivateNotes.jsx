import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Lock, ScanFace } from 'lucide-react'
import * as client from './privateClient'
import { LockedError } from './privateClient'
import { PrivateNav, errorText, useKeyboardInset } from './hooks'
import { Home, Grid, Quadrant } from './PrivateGrid'
import CardEditor from './PrivateCard'
import { NewGrid, GridSettings } from './PrivateSettings'
import { Export } from './PrivateExport'
import './private.css'

// Private notes (BOOM-68): a full-page section over the app. It has four
// states. `open` is the only one that holds or shows anything private, and it
// is unmounted the instant a lock happens, so nothing it fetched is left in
// React's memory. What survives a lock is the screen's address (ids only).
//
//   checking → setup   (no key on this phone yet)
//            → locked  (Face ID needed)
//            → open
export default function PrivateNotes({ onClose }) {
  const rootRef = useRef(null)
  useKeyboardInset(rootRef)
  const [phase, setPhase] = useState('checking')
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [stack, setStack] = useState(() => client.getResume() || [{ name: 'home' }])

  const lockAndClose = useCallback(() => {
    client.setResume(null)
    client.lock()
    onClose()
  }, [onClose])

  const unlock = useCallback(async () => {
    setBusy(true); setError(null)
    try {
      await client.unlock()
      setPhase('open')
    } catch (e) {
      if (e.code === 'wrong_key') { setPhase('setup'); setError({ code: 'replaced' }) }
      else { setPhase('locked'); if (!(e instanceof LockedError) && e.code !== 'cancelled') setError(e) }
    } finally { setBusy(false) }
  }, [])

  // Arriving: find out whether this phone is set up, then go straight to Face ID.
  useEffect(() => {
    let live = true
    client.getStatus().then(s => {
      if (!live) return
      setStatus(s)
      if (!s.reachable) { setPhase('locked'); setError({ code: 'offline' }); return }
      if (!s.enrolled || !s.hasKey) { setPhase('setup'); return }
      unlock()
    })
    return () => { live = false }
  }, [unlock])

  // Locks on background, and when the server ends the pass. Leaving the
  // section (unmount) locks too.
  useEffect(() => {
    const offAuto = client.installAutoLock()
    const offLock = client.onLock(() => setPhase(p => (p === 'open' ? 'locked' : p)))
    return () => { offAuto(); offLock(); client.lock() }
  }, [])

  useEffect(() => { client.setResume(phase === 'open' || phase === 'locked' ? stack : null) }, [stack, phase])

  const nav = useMemo(() => ({
    go: (view) => setStack(s => [...s, view]),
    replace: (view) => setStack(s => [...s.slice(0, -1), view]),
    reset: (view) => setStack([view]),
    back: () => { if (stack.length > 1) setStack(s => s.slice(0, -1)); else lockAndClose() },
    lockAndClose,
  }), [stack.length, lockAndClose])

  const view = stack[stack.length - 1]

  return (
    <div className="pn-root" ref={rootRef} data-phase={phase}>
      <PrivateNav.Provider value={nav}>
        {phase === 'checking' && <div className="pn-scroll" aria-busy="true" />}
        {phase === 'setup' && (
          <Setup status={status} notice={error} onDone={() => { setError(null); unlock() }} onClose={lockAndClose} />
        )}
        {phase === 'locked' && (
          <div className="pn-scroll">
            <div className="pn-hdr">
              <button type="button" className="pn-round" onClick={lockAndClose} aria-label="Back to Notebook"><ArrowLeft size={18} strokeWidth={2} /></button>
            </div>
            <div className="pn-center">
              <span className="pn-big"><Lock size={28} strokeWidth={1.75} /></span>
              <h2>Private notes</h2>
              <p>Locked</p>
              {error && <p className="pn-error">{errorText(error)}</p>}
              <button type="button" className="pn-btn" style={{ marginTop: 30 }} onClick={unlock} disabled={busy}><ScanFace size={19} strokeWidth={2} />Unlock</button>
              <button type="button" className="pn-link" onClick={lockAndClose}>Back to Notebook</button>
            </div>
          </div>
        )}
        {phase === 'open' && <Open view={view} />}
      </PrivateNav.Provider>
    </div>
  )
}

function Open({ view }) {
  switch (view.name) {
    case 'grid': return <Grid key={view.noteId} noteId={view.noteId} />
    case 'quadrant': return <Quadrant key={`${view.noteId}:${view.qid}`} noteId={view.noteId} qid={view.qid} />
    case 'card': return <CardEditor key={view.cardId} noteId={view.noteId} cardId={view.cardId} />
    case 'new': return <NewGrid />
    case 'settings': return <GridSettings key={view.noteId} noteId={view.noteId} />
    case 'export': return <Export key={view.noteId} noteId={view.noteId} />
    default: return <Home />
  }
}

// First-time setup, and setting up again on a new phone. The password is
// asked for once; after that Face ID is the only step.
function Setup({ status, notice, onDone, onClose }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const needsPassword = status?.passwordRequired !== false
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await client.enroll(needsPassword ? password : undefined)
      setPassword('')
      onDone()
    } catch (err) { setError(err) } finally { setBusy(false) }
  }
  return (
    <div className="pn-scroll">
      <div className="pn-hdr">
        <button type="button" className="pn-round" onClick={onClose} aria-label="Back to Notebook"><ArrowLeft size={18} strokeWidth={2} /></button>
      </div>
      <div className="pn-center" style={{ paddingTop: 40 }}>
        <span className="pn-big"><Lock size={28} strokeWidth={1.75} /></span>
        <h2>Set up private notes</h2>
        <p>{notice?.code === 'replaced'
          ? 'This phone’s key is no longer the current one. Set it up again to carry on.'
          : needsPassword
            ? 'Enter your Boomerang password once. After this, Face ID opens them on this phone.'
            : 'After this, Face ID opens them on this phone.'}</p>
      </div>
      <form className="pn-form" onSubmit={submit}>
        {needsPassword && (
          <input className="pn-field" type="password" autoComplete="current-password" aria-label="Boomerang password"
            placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
        )}
        <button type="submit" className="pn-btn wide" disabled={busy || (needsPassword && !password)}>Continue</button>
        {error && <p className="pn-error" style={{ textAlign: 'center' }}>{errorText(error)}</p>}
        <p className="pn-fine" style={{ textAlign: 'center', margin: '4px 10px 0' }}>
          Private notes open on this iPhone only. Quokka can’t read them, and they never appear anywhere else in Boomerang.
        </p>
      </form>
    </div>
  )
}

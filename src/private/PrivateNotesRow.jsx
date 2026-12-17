import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Lock } from 'lucide-react'
import { nativeStatus } from './privateNative'

const PrivateNotes = lazy(() => import('./PrivateNotes'))

// The one row in the Notebook (BOOM-68). It renders nothing on the web and on
// an app build that can't hold the key, and it never says what is inside: no
// names, no counts. Everything behind it loads only when it is tapped.
export default function PrivateNotesRow() {
  const [available, setAvailable] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    nativeStatus().then(s => { if (live) setAvailable(s.available) })
    return () => { live = false }
  }, [])
  if (!available) return null
  return (
    <>
      <button type="button" className="bm-more-row" style={{ borderTop: '1px solid var(--bm-hairline)', marginBottom: 14 }} onClick={() => setOpen(true)}>
        <span className="bm-more-icon"><Lock size={17} strokeWidth={2} /></span>
        <span style={{ flex: '1 1 auto', minWidth: 0 }}>
          <span className="bm-more-label">Private notes</span>
          <div className="bm-more-sub">Face ID to open</div>
        </span>
        <ChevronRight size={17} strokeWidth={1.75} className="bm-more-chev" />
      </button>
      {open && createPortal(
        <Suspense fallback={null}><PrivateNotes onClose={() => setOpen(false)} /></Suspense>,
        document.body,
      )}
    </>
  )
}

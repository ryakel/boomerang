import { useState } from 'react'
import { LayoutGrid } from 'lucide-react'
import './now.css'

// The line at the bottom of every phone screen (home since BOOM-82, the rest
// since BOOM-84). It replaces the tab bar: one button for everywhere the tabs
// used to go, and the way in for anything new. It renders on the shell, beside the scroller, the way the tab
// bar and the Throw sheet do, so iOS never traps it in the scroller's layer.
export default function NowLine({ onThrow, places = [], here = null }) {
  const [open, setOpen] = useState(false)
  const go = (run) => { setOpen(false); run?.() }
  return (
    <>
      <div className="bn-line-fade" aria-hidden="true" />
      <div className="bn-line" data-now="line">
        <button className="bn-rb" onClick={() => setOpen(true)} aria-label="Go to"><LayoutGrid size={19} strokeWidth={2} /></button>
        <button className="bn-ph" onClick={onThrow}>Tell Boomerang anything</button>
        <button className="bn-rb is-hot" onClick={onThrow} aria-label="Throw a task">
          <svg width="24" height="24" viewBox="0 0 100 100" fill="none" aria-hidden="true">
            <path d="M 22 52 C 30 18, 70 18, 78 52" stroke="currentColor" strokeWidth="11" strokeLinecap="round" />
            <circle cx="78" cy="52" r="8" fill="currentColor" />
            <path d="M 30 70 C 42 82, 58 82, 70 70" stroke="currentColor" strokeWidth="10" strokeLinecap="round" opacity="0.6" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="bn-scrim" onClick={() => setOpen(false)}>
          <div className="bn-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="Go to">
            <div className="bn-grab" />
            <h3>Go to</h3>
            <div className="bn-places">
              {places.filter(p => p.run).map(p => (
                <button key={p.label} className={`bn-place${p.id && p.id === here ? ' is-here' : ''}`} aria-current={p.id && p.id === here ? 'page' : undefined} onClick={() => go(p.run)}>
                  <p.icon size={22} strokeWidth={1.9} aria-hidden="true" />{p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

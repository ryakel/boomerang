import { useLayoutEffect, useRef } from 'react'
import { ArrowLeft, Lock } from 'lucide-react'
import { useNav } from './hooks'

export function Header({ mid = null, right = null, backLabel = 'Back' }) {
  const nav = useNav()
  return (
    <div className="pn-hdr">
      <button type="button" className="pn-round" onClick={nav.back} aria-label={backLabel}><ArrowLeft size={18} strokeWidth={2} /></button>
      <span className="pn-sp" />
      {mid}
      {right}
      <button type="button" className="pn-lockbtn" onClick={nav.lockAndClose}><Lock size={15} strokeWidth={2} />Lock</button>
    </div>
  )
}

// A bottom sheet. It is rendered beside the scroller, never inside it: inside
// a scroller iOS WebKit traps a sheet's backdrop in the scroller's own layer
// (the BOOM-48 trap that SheetPortal exists for).
export function Sheet({ title, label, onClose, children }) {
  return (
    <div className="pn-scrim" onClick={onClose}>
      <div className="pn-sheet" role="dialog" aria-label={label || title} onClick={e => e.stopPropagation()}>
        <div className="pn-grab" />
        {title && <h3 className="pn-stitle">{title}</h3>}
        {children}
      </div>
    </div>
  )
}

export function Confirm({ title, body, action, onConfirm, onClose, busy }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="pn-confirm">
        <p>{body}</p>
        <div className="pn-confirm-row">
          <button type="button" className="pn-btn ghost" onClick={onClose}>Keep</button>
          <button type="button" className="pn-btn danger" onClick={onConfirm} disabled={busy}>{action}</button>
        </div>
      </div>
    </Sheet>
  )
}

export function Dot({ color }) {
  return <span className="pn-dot" data-c={color} />
}

export function LoadState({ state, what = 'this' }) {
  if (state.error && !state.data) {
    return (
      <div className="pn-center" style={{ paddingTop: 48 }}>
        <p>Couldn’t load {what}. Check your connection to your server.</p>
        <button type="button" className="pn-btn ghost" style={{ marginTop: 18 }} onClick={state.reload}>Try again</button>
      </div>
    )
  }
  return null
}

// A textarea that is as tall as what's in it.
export function GrowingText({ className, value, onChange, minRows = 1, ...rest }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} className={className} rows={minRows} value={value} onChange={e => onChange(e.target.value)} {...rest} />
}

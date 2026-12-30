import { useEffect } from 'react'
import { X, ArrowLeft, ChevronLeft } from 'lucide-react'
import { useMobilePages } from '../hooks/useMobilePages'
import { useIsDesktop } from '../hooks/useIsDesktop'
import './ModalShell.css'

// One header per screen (BOOM-86). A surface with pages inside it passes the
// CURRENT page as `title` and `onBack` for the way up one level; it never draws
// a second title or a second back control in its own body. On a phone the
// corner arrow is the way back, so it goes up a level and only closes from the
// top. Where the corner control is a close button (desktop, the old theme),
// one "up" control sits above the title instead.
export default function ModalShell({ open, onClose, onBack, backLabel = 'Back', title, subtitle, headerSlot, children, width = 'narrow', flexBody = false }) {
  // In Wallaby on mobile, modals are full-screen pages, so the dismiss control
  // is a back arrow (top-left) — consistent with the drill-down views — not a
  // dismiss X. Desktop/other themes keep the X. (Call both hooks unconditionally
  // — never short-circuit a hook call.)
  const wallaby = useMobilePages()
  const isDesktop = useIsDesktop()
  const backNav = wallaby && !isDesktop
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="v2-modal-overlay" onClick={onClose}>
      <div
        className={`v2-modal v2-modal-${width}${flexBody ? ' v2-modal-flex' : ''}`}
        onClick={e => e.stopPropagation()}
      >
        <button
          className={`v2-modal-close${backNav ? ' v2-modal-back' : ''}`}
          onClick={backNav && onBack ? onBack : onClose}
          aria-label={backNav ? (onBack ? `Back to ${backLabel}` : 'Back') : 'Close'}
        >
          {backNav ? <ArrowLeft size={20} strokeWidth={2.25} /> : <X size={18} strokeWidth={1.75} />}
        </button>
        {headerSlot && <div className="v2-modal-header-slot">{headerSlot}</div>}
        <header className="v2-modal-header">
          {onBack && !backNav && (
            <button type="button" className="v2-modal-up" onClick={onBack}>
              <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
              <span>{backLabel}</span>
            </button>
          )}
          <h1 className="v2-modal-title">{title}</h1>
          {subtitle && <p className="v2-modal-subtitle">{subtitle}</p>}
        </header>
        <div className={`v2-modal-body${flexBody ? ' v2-modal-body-flex' : ''}`}>
          {children}
        </div>
      </div>
    </div>
  )
}

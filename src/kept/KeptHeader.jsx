import { Bell, Sparkles } from 'lucide-react'
import Logo from '../components/Logo'
import { useSyncBounce } from '../hooks/useSyncBounce'
import './shell.css'
import './now/now.css'

const WORDMARK_LETTERS = 'boomerang.'.split('')

// The top bar on every screen but home, which draws its own inside the page so
// it scrolls with the brief. Same pieces in the same places (BOOM-84): the mark
// and the bouncing wordmark (letters bounce while syncing, the coral period
// rides the wave), Quokka one tap from anywhere, and the bell. The brand is the
// way home. The flight log moved to Go to with the rest of the places.
export default function KeptHeader({ onHome, onQuokka, onBell, unread = 0, syncStatus = 'synced', queueLength = 0 }) {
  const syncVisualState = useSyncBounce(syncStatus, queueLength)
  return (
    <header className="bm-header">
      <button className="bn-brand bn-brand-btn" onClick={onHome} aria-label="Home">
        <Logo size={26} />
        <span className="v2-header-wordmark bm-header-mark" data-sync-state={syncVisualState}>
          {WORDMARK_LETTERS.map((ch, i) => (
            <span key={i} className="v2-header-wordmark-letter" style={{ '--letter-index': i }}>{ch}</span>
          ))}
        </span>
      </button>
      <button className="bn-pill is-quokka" onClick={onQuokka}>
        <Sparkles size={15} strokeWidth={2.1} /> Quokka
      </button>
      <button className="bn-pill is-round" onClick={onBell} aria-label="Notifications">
        <Bell size={16} strokeWidth={2} />
        {unread > 0 && <span className="bn-dot" aria-hidden="true" />}
      </button>
    </header>
  )
}

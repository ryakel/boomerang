import { useEffect, useState } from 'react'
import { safeSetItem } from '../store'

// Where the board is the main screen (BOOM-79, D026).
//
// On the DEV server only. Production keeps Today until the owner approves a
// release that says otherwise: flip BOARD_IN_PRODUCTION then, in a commit of
// its own. The dev app and the production app are separate apps on separate
// servers, so "which server am I talking to" is the whole test; /api/health
// answers it (isDev is true only when the server's version is dev-shaped).
//
// The answer is remembered on the device so the next launch opens straight on
// the right screen, offline included. It is a display preference for this
// device, never read by anything that syncs.
export const BOARD_IN_PRODUCTION = false

const KEY = 'boom_board_on'

const remembered = () => {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function useBoardOn() {
  const [on, setOn] = useState(() => BOARD_IN_PRODUCTION || remembered())
  useEffect(() => {
    if (BOARD_IN_PRODUCTION) return
    let alive = true
    fetch('/api/health', { signal: AbortSignal.timeout(8000) })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        // Only a real answer changes the screen. An unreachable server keeps
        // whatever this device last knew.
        if (!alive || !d || typeof d.isDev !== 'boolean') return
        safeSetItem(KEY, d.isDev ? '1' : '0')
        setOn(d.isDev)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  return on
}

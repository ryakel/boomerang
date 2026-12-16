import { createContext, useContext, useEffect, useState } from 'react'
import { LockedError } from './privateClient'

// What every private screen can do: go somewhere, go back, lock and leave.
export const PrivateNav = createContext(null)
export const useNav = () => useContext(PrivateNav)

// Loads something from the server for a screen. A reply that arrives after a
// lock is dropped by the client; here that just means "stay as you are",
// because the locked screen has already replaced this one.
export function useLoad(load, deps) {
  const [state, setState] = useState({ loading: true, data: null, error: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      data => { if (live) setState({ loading: false, data, error: null }) },
      error => { if (live && !(error instanceof LockedError)) setState(s => ({ loading: false, data: s.data, error })) },
    )
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { ...state, reload: () => setTick(t => t + 1) }
}

// How much of the bottom of the screen the keyboard covers, as a CSS variable
// on the root, so a sheet can sit on top of the keyboard.
export function useKeyboardInset(rootRef) {
  useEffect(() => {
    const vv = window.visualViewport
    const el = rootRef.current
    if (!vv || !el) return
    const update = () => {
      const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
      el.style.setProperty('--pn-kb', `${covered}px`)
      el.classList.toggle('kb-up', covered > 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [rootRef])
}

export const errorText = (e) => ({
  offline: 'Can’t reach your server.',
  wrong_password: 'That password didn’t match.',
  slow_down: 'Too many tries. Wait a minute and try again.',
  no_passcode: 'Set a passcode on this iPhone first. The key is kept behind it.',
  not_stored: 'This iPhone couldn’t keep the key. Try setting up again.',
  already_enrolled: 'Private notes are already set up from another phone. They can be moved to this one from your server’s settings.',
  title_required: 'A card needs a title.',
  name_required: 'It needs a name.',
}[e?.code] || 'That didn’t work. Try again.')

// "9–10" reads as "age 9–10" when the field is called Age; "around 11"
// already reads on its own.
export function orderLine(label, text) {
  return /^\d/.test(text) ? `${label.toLowerCase()} ${text}` : text
}

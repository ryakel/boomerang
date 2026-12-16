// Private notes: the phone side of the key (BOOM-68). The key lives in an iOS
// Keychain item that only Face ID or the passcode releases. This file is the
// whole conversation with the native shell about it; nothing else in the app
// asks for the key.
//
// On the web, and on an app build from before the native piece shipped, every
// call here answers "not available" and private notes simply aren't offered.
import { registerPlugin } from '@capacitor/core'
import { isNativeShell } from '../apiConfig'

const BoomerangNative = registerPlugin('BoomerangNative')

// { available, hasKey, passcodeSet }. Never prompts. `available` is false
// unless the shell has the Keychain methods, so an older build hides the
// Notebook row. The key can only be kept on a phone with a passcode.
export async function nativeStatus() {
  if (!isNativeShell()) return { available: false, hasKey: false, passcodeSet: false }
  try {
    const s = await BoomerangNative.privateStatus()
    return { available: s?.available === true, hasKey: s?.hasKey === true, passcodeSet: s?.passcodeSet !== false }
  } catch {
    return { available: false, hasKey: false, passcodeSet: false }
  }
}

export async function storeKey(key) {
  await BoomerangNative.privateStoreKey({ key })
}

// Shows Face ID (or the passcode). Rejects when it is cancelled or fails.
export async function readKey() {
  const r = await BoomerangNative.privateReadKey({ reason: 'Open private notes' })
  if (!r?.key) throw new Error('no_key')
  return r.key
}

// Opens the iOS print sheet. The job name is what a print queue and a saved
// file show, so it says nothing about what the page is.
export async function print(html) {
  try { await BoomerangNative.privatePrint({ html, jobName: 'Notes' }) } catch { throw Object.assign(new Error('print'), { code: 'print' }) }
}

// Tells the shell whether a private screen is showing, so it can cover the app
// in the app switcher. Best effort: the lock itself never depends on it.
export function setActive(active) {
  try { BoomerangNative.privateSetActive({ active }).catch(() => {}) } catch { /* older shell */ }
}

// The shell says "lock" the moment the app goes to the background. Returns an
// unsubscribe function.
export function onNativeLock(fn) {
  let handle = null
  let gone = false
  try {
    Promise.resolve(BoomerangNative.addListener('privateLock', fn)).then(h => {
      if (gone) h?.remove?.()
      else handle = h
    }).catch(() => {})
  } catch { /* older shell */ }
  return () => { gone = true; try { handle?.remove?.() } catch { /* ignore */ } }
}

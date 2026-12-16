// Private notes: the client (BOOM-68). Everything the screens know about the
// server goes through here.
//
// What lives in this module's memory, and nowhere else:
//   - the pass (what an unlock gets in exchange for the key)
//   - edits that haven't reached the server yet
//   - which screen was open, as ids only, so an unlock returns to it
// None of it is ever written to localStorage, sessionStorage, IndexedDB or a
// cache. scripts/privateNotes.test.mjs fails the build if this folder starts
// to. Closing the app loses the pass and any unsent edit; that is the design.
import * as native from './privateNative'

export class LockedError extends Error {
  constructor() { super('locked'); this.name = 'LockedError' }
}

let pass = null
let generation = 0          // bumped on every lock; a reply from an older generation is dropped
let readingKey = false      // true only while the Face ID prompt is up
const inFlight = new Set()  // AbortControllers for requests that should die on lock
const lockListeners = new Set()
const saveListeners = new Set()
const pending = new Map()   // cardId -> { patch, timer, sending }
let resume = null

const DEBOUNCE_MS = 700
const RETRY_MS = 5000
let retryTimer = null

export const isUnlocked = () => Boolean(pass)
export const getResume = () => resume
export const setResume = (view) => { resume = view }

export function onLock(fn) { lockListeners.add(fn); return () => lockListeners.delete(fn) }

async function send(method, path, { body, usePass = pass, keepalive = false, thenLock = false, tracked = true } = {}) {
  const ctl = new AbortController()
  if (tracked) inFlight.add(ctl)
  const init = {
    method,
    cache: 'no-store',
    signal: tracked ? ctl.signal : undefined,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(usePass ? { 'x-private-pass': usePass } : {}),
      ...(thenLock ? { 'x-private-then-lock': '1' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }
  try {
    try {
      return await fetch('/api/private' + path, { ...init, keepalive })
    } catch (e) {
      // A keepalive request has a small body limit. Too big: send it plainly.
      if (keepalive && e?.name === 'TypeError') return await fetch('/api/private' + path, init)
      throw e
    }
  } finally {
    inFlight.delete(ctl)
  }
}

// Our routes always answer with a JSON object. Anything else is not our server
// talking: inside the iPhone app a request that fails outright is retried by
// the app's fetch layer against the app's own bundle, which answers 200 with a
// web page. Reading that as success would mark an unsaved edit as saved.
async function readReply(res) {
  let data = null
  try { data = await res.json() } catch { /* not JSON */ }
  if (!data || typeof data !== 'object') throw Object.assign(new Error('offline'), { code: 'offline' })
  return data
}

// A request made while unlocked. If a lock happens before the reply is read,
// the reply is thrown away: nothing private reaches a screen that has locked.
async function call(method, path, body) {
  if (!pass) throw new LockedError()
  const gen = generation
  let res
  try {
    res = await send(method, path, { body })
  } catch (e) {
    if (gen !== generation) throw new LockedError()
    throw Object.assign(new Error('offline'), { code: 'offline', cause: e })
  }
  if (gen !== generation) throw new LockedError()
  if (res.status === 423) { lock({ tellServer: false }); throw new LockedError() }
  let data
  let bad = null
  try { data = await readReply(res) } catch (e) { bad = e }
  if (gen !== generation) throw new LockedError()
  if (bad) throw bad
  if (!res.ok) throw Object.assign(new Error(data?.error || 'failed'), { code: data?.error || 'failed', status: res.status })
  return data
}

// ---------- setup, unlock, lock ----------

export async function getStatus() {
  const [n, res] = await Promise.all([native.nativeStatus(), send('GET', '/status', { usePass: null }).catch(() => null)])
  const s = res && res.ok ? await readReply(res).catch(() => null) : null
  if (!s) return { ...n, reachable: false, enrolled: false, passwordRequired: true }
  return { ...n, reachable: true, enrolled: s.enrolled === true, passwordRequired: s.password_required !== false }
}

// First-time setup, or setting up again on a new phone. The key goes from the
// server's reply straight into the Keychain and is not kept here.
export async function enroll(password) {
  // Asked BEFORE the server mints a key. A phone with no passcode can't keep
  // one, and a key the server holds and no phone does locks everyone out.
  const n = await native.nativeStatus()
  if (!n.passcodeSet) throw Object.assign(new Error('no_passcode'), { code: 'no_passcode' })
  let res
  try { res = await send('POST', '/enroll', { body: { password }, usePass: null }) } catch { throw Object.assign(new Error('offline'), { code: 'offline' }) }
  const data = await readReply(res)
  if (!res.ok || !data.key) throw Object.assign(new Error(data.error || 'failed'), { code: data.error || 'failed', status: res.status })
  try { await native.storeKey(data.key) } catch { throw Object.assign(new Error('not_stored'), { code: 'not_stored' }) }
}

// Face ID, then the key is traded for a pass. Throws `cancelled` when Face ID
// is dismissed and `wrong_key` when this phone's key has been replaced.
export async function unlock() {
  const gen = generation
  let key
  readingKey = true
  try { key = await native.readKey() } catch { throw Object.assign(new Error('cancelled'), { code: 'cancelled' }) } finally { readingKey = false }
  let res
  try { res = await send('POST', '/unlock', { body: { key }, usePass: null }) } catch { throw Object.assign(new Error('offline'), { code: 'offline' }) }
  const data = await readReply(res)
  if (!res.ok || !data.pass) throw Object.assign(new Error(data.error || 'failed'), { code: data.error || 'failed', status: res.status })
  if (gen !== generation) {
    // The app went to the background while this was in flight. Stay locked.
    send('POST', '/lock', { usePass: null, keepalive: true, tracked: false }).catch(() => {})
    throw new LockedError()
  }
  pass = data.pass
  native.setActive(true)
  retryPending()
}

// Ends the pass here at once, then tells the server. An unsent edit rides
// along: it is saved and the pass ended in the same request, because on the
// way to the background a second request might never leave the phone.
export function lock({ tellServer = true } = {}) {
  const had = pass
  generation++
  pass = null
  for (const c of inFlight) c.abort()
  inFlight.clear()
  clearTimeout(retryTimer)
  native.setActive(false)
  for (const fn of [...lockListeners]) fn()
  if (!had || !tellServer) return
  flushOnLock(had)
}

async function flushOnLock(oldPass) {
  const ids = [...pending.keys()]
  for (const p of pending.values()) clearTimeout(p.timer)
  if (!ids.length) {
    send('POST', '/lock', { usePass: null, keepalive: true, tracked: false }).catch(() => {})
    return
  }
  for (let i = 0; i < ids.length; i++) {
    const last = i === ids.length - 1
    await sendPatch(ids[i], { usePass: oldPass, keepalive: true, thenLock: last, tracked: false })
  }
  // If the last save failed, the pass is still alive on the server: end it.
  if (pending.size) send('POST', '/lock', { usePass: null, keepalive: true, tracked: false }).catch(() => {})
}

// The app going to the background locks. The Face ID sheet itself is not a
// background, and the native shell's own signal covers that window.
export function installAutoLock() {
  const onHide = () => { if (document.hidden && !readingKey) lock() }
  const onPageHide = () => lock()
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', onPageHide)
  const offNative = native.onNativeLock(() => lock())
  return () => {
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', onPageHide)
    offNative()
  }
}

// ---------- reading ----------

export const listNotes = () => call('GET', '/notes').then(d => d.notes)
// The page to print: only the quadrants named, the long notes only when asked.
export const getExport = (id, quadrants, includeNotes) => call('GET', `/notes/${id}/export?quadrants=${quadrants.join(',')}${includeNotes ? '&include_notes=1' : ''}`)
export const getNote = (id, open = []) => call('GET', `/notes/${id}${open.length ? `?open=${open.join(',')}` : ''}`)
export const createNote = (name, config) => call('POST', '/notes', { name, config }).then(d => d.note)
export const updateNote = (id, patch) => call('PATCH', `/notes/${id}`, patch).then(d => d.note)
export const deleteNote = (id) => call('DELETE', `/notes/${id}`)
export const createCard = (noteId, card) => call('POST', `/notes/${noteId}/cards`, card).then(d => d.card)
export const deleteCard = (id) => { dropPending(id); return call('DELETE', `/cards/${id}`) }
export const moveCard = (id, quadrantId) => call('PATCH', `/cards/${id}`, { quadrant_id: quadrantId }).then(d => d.card)

// A card as the editor should show it: the server's copy with any edit that
// hasn't been saved yet laid over it.
export async function getCard(id) {
  const { card } = await call('GET', `/cards/${id}`)
  const p = pending.get(id)
  return p ? { ...card, ...p.patch } : card
}

// ---------- saving ----------

// 'saved' | 'saving' | 'unsaved'
export function saveState() {
  if (!pending.size) return 'saved'
  for (const p of pending.values()) if (p.failed) return 'unsaved'
  return 'saving'
}
export function onSaveState(fn) { saveListeners.add(fn); return () => saveListeners.delete(fn) }
const tellSave = () => { const s = saveState(); for (const fn of [...saveListeners]) fn(s) }

function dropPending(id) {
  const p = pending.get(id)
  if (p) clearTimeout(p.timer)
  pending.delete(id)
  tellSave()
}

// Queue an edit. Fields merge, so typing in two boxes makes one request.
export function saveCard(id, patch) {
  const p = pending.get(id) || { patch: {}, timer: null, sending: false, failed: false }
  p.patch = { ...p.patch, ...patch }
  clearTimeout(p.timer)
  p.timer = setTimeout(() => sendPatch(id), DEBOUNCE_MS)
  pending.set(id, p)
  tellSave()
}

// Send now (leaving the editor). Resolves when the attempt is over.
export function flushCard(id) {
  const p = pending.get(id)
  if (!p) return Promise.resolve()
  clearTimeout(p.timer)
  return sendPatch(id)
}

async function sendPatch(id, opts = {}) {
  const p = pending.get(id)
  if (!p || p.sending) return
  const usePass = opts.usePass || pass
  if (!usePass) { p.failed = true; tellSave(); return }
  const sent = p.patch
  p.sending = true
  let ok = false
  let gone = false
  try {
    const res = await send('PATCH', `/cards/${id}`, { body: sent, tracked: false, ...opts, usePass })
    const data = await readReply(res)
    ok = res.ok && Boolean(data.card)
    gone = res.status === 404 || res.status === 400
    // The server ended the pass (idle, or a restart). Lock here too; the edit
    // stays in memory and goes out after the next unlock.
    if (res.status === 423 && usePass === pass) lock({ tellServer: false })
  } catch { /* offline: it stays unsent */ }
  p.sending = false
  if (pending.get(id) !== p) return
  if (ok || gone) {
    // Drop only what was sent and hasn't been typed over since.
    const rest = {}
    for (const [k, v] of Object.entries(p.patch)) if (sent[k] !== v) rest[k] = v
    if (Object.keys(rest).length) { p.patch = rest; p.failed = false; p.timer = setTimeout(() => sendPatch(id), DEBOUNCE_MS) }
    else pending.delete(id)
  } else {
    p.failed = true
    scheduleRetry()
  }
  tellSave()
}

function scheduleRetry() {
  clearTimeout(retryTimer)
  if (!pass) return
  retryTimer = setTimeout(retryPending, RETRY_MS)
}

// Called after an unlock and on a timer while something is unsent.
export function retryPending() {
  for (const [id, p] of pending) if (p.failed && !p.sending) sendPatch(id)
}

// For the tests: a clean slate between cases.
export function _reset() {
  for (const p of pending.values()) clearTimeout(p.timer)
  pending.clear(); pass = null; resume = null; clearTimeout(retryTimer)
}

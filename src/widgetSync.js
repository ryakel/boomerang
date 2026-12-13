import { registerPlugin } from '@capacitor/core'
import { isNativeShell } from './apiConfig'
import { loadSettings, isCrisisTask } from './store'
import { widgetSnapshot } from './widgetSnapshot'

// Writes the Today widget's snapshot into the App Group (BOOM-61) whenever
// tasks change, debounced, and when the app goes to the background, so the
// widget holds the latest picture of Today while the app sits unopened.
//
// Only FRESH data is ever written (2026-12-06, the widget sat on Dec 4's
// tasks on Dec 6). iOS wakes the app in the background (arrival checks, the
// watch), the web view boots from its cached tasks and, without this gate,
// wrote them stamped with TODAY's date, so the widget took days-old tasks as
// current and showed no "Updated" line. A write now needs a server hydrate
// since the app last came to the foreground (noteServerFresh, called by
// useServerSync); a background launch never writes.
//
// A build without the native method (an older app) just doesn't update its
// widget. Nothing here throws into the app; the last outcome is kept for the
// Settings row (widgetStatus).
const Native = registerPlugin('BoomerangNative')
const DEBOUNCE_MS = 1500
let timer = null
let latest = null
let lastBody = null
let freshAt = 0
let visibleSince = typeof document !== 'undefined' && document.visibilityState === 'visible' ? Date.now() : Infinity
const status = { at: null, ok: null, error: null, day: null, count: null, waiting: false }

const fresh = () => freshAt >= visibleSince

async function write({ force = false } = {}) {
  timer = null
  if (!latest) return { ...status }
  if (!fresh()) { status.waiting = true; return { ...status } }
  status.waiting = false
  try {
    const settings = loadSettings()
    const snap = widgetSnapshot({ ...latest, now: new Date(), isCrisis: t => isCrisisTask(t, settings) })
    // Skip a write that changes nothing but the timestamp: each write asks
    // iOS to redraw the widget.
    const { generatedAt, ...body } = snap
    const key = JSON.stringify(body)
    if (!force && key === lastBody) return { ...status }
    await Native.setWidgetSnapshot({ json: JSON.stringify({ ...body, generatedAt }) })
    lastBody = key
    Object.assign(status, { at: Date.now(), ok: true, error: null, day: snap.day, count: snap.todayCount })
  } catch (e) {
    Object.assign(status, { at: Date.now(), ok: false, error: e?.message || String(e) })
  }
  return { ...status }
}

function schedule() {
  clearTimeout(timer)
  timer = setTimeout(write, DEBOUNCE_MS)
}

export function scheduleWidgetSnapshot({ tasks, routines }) {
  if (!isNativeShell() || !Array.isArray(tasks)) return
  latest = { tasks, routines: routines || [] }
  schedule()
}

// useServerSync calls this after a successful /api/data hydrate: what the app
// holds now is the server's, so the widget may have it.
export function noteServerFresh() {
  freshAt = Date.now()
  if (!isNativeShell()) return
  if (latest) schedule()
  ensureWidgetToken()
}

// The widget refreshes ITSELF every 30 minutes (BOOM-64) from
// GET /api/widget/today, app open or not, with a read-only token of its own
// in the shared Keychain. The app mints one once (an authenticated call it can
// make; the widget can't) and hands it to the Keychain. An older app build
// without the native methods simply keeps the app-written snapshot.
let tokenChecked = false
async function ensureWidgetToken() {
  if (tokenChecked) return
  tokenChecked = true
  try {
    const { present } = await Native.hasWidgetToken()
    if (present) return
    const res = await fetch('/api/widget/token', { method: 'POST' })
    if (!res.ok) throw new Error(`mint failed: ${res.status}`)
    const { token } = await res.json()
    await Native.setWidgetToken({ token })
  } catch (e) {
    tokenChecked = false // try again after the next fresh hydrate
    status.tokenError = e?.message || String(e)
  }
}

// The Settings row's "Update widget now".
export function writeWidgetNow() {
  clearTimeout(timer)
  return write({ force: true })
}

export const widgetStatus = () => ({ ...status })

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { visibleSince = Date.now(); return }
    // Going to the background: send what's pending (it was checked fresh a
    // moment ago, synchronously, before the await), then stop writing until
    // the app is back in front with server data again.
    if (timer) { clearTimeout(timer); write() }
    visibleSince = Infinity
  })
}

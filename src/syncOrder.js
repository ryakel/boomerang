// Who goes first when this device is sending and receiving at once (BOOM-76).
//
// A push compares "what the server had" with "what's here now": a task missing
// from the second list is a deletion. So a server list must never be applied
// while a push is still going out. It doesn't have the tasks that push is
// creating; the push then finishes, records them as known, and the next
// comparison finds them gone from the screen and DELETES them on the server.
// Two devices opened together did exactly that to the day's loop tasks.
//
// PURE of React and the network; scripts/syncOrder.test.mjs drives it.

// Pushes run one at a time, each reading the latest state when its turn comes.
export function createPushLine() {
  let tail = null
  return {
    run(fn) {
      const turn = (tail || Promise.resolve()).then(fn).catch(() => {}).finally(() => {
        if (tail === turn) tail = null
      })
      tail = turn
      return turn
    },
    busy: () => tail !== null,
    settled: () => tail || Promise.resolve(),
  }
}

// Send, read, and apply only if nothing became unsent while reading. Otherwise
// that read is already out of date: go round again. Returns false when it gave
// up, and the caller tries later. It never applies over unsent work.
export async function readWhenSent({ send, read, unsent, apply, tries = 5 }) {
  for (let i = 0; i < tries; i++) {
    await send()
    const data = await read()
    if (!unsent()) { apply(data); return true }
  }
  return false
}

// A server list with this device's unsent changes kept on top (BOOM-92).
//
// readWhenSent can only see a change the app has already NOTICED: the push
// timer is set in an effect, and an effect runs after the render. A server
// copy that lands between the tap and that effect found nothing unsent, was
// applied, and wiped the tap. Nothing was ever sent, so it never came back:
// "I said yes, the card left and then came back". The window is one render,
// which on a phone with a long list is long enough to hit by opening the app
// and tapping straight away.
//
// So the server's copy is merged INSIDE the state update, where the latest
// local list is in hand, against the baseline: what the server was last known
// to hold. A record that differs from the baseline here was changed here and
// has not been sent; it stays, and the next push sends it. Everything else is
// the server's.
//
//   base   what the server was last known to hold (the push baseline)
//   local  what is on this device now
//   server the copy that just arrived
//
// With no baseline there is nothing to prove a local change with, so the
// server's copy is used as it is. Returns the SAME server list when nothing
// was kept.
export function keepUnsent(base, local, server) {
  if (!Array.isArray(base) || !Array.isArray(local) || !Array.isArray(server)) return { list: server, kept: 0 }
  if (base === local) return { list: server, kept: 0 }
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
  const baseById = new Map(base.map(r => [r.id, r]))
  const localById = new Map(local.map(r => [r.id, r]))
  const inServer = new Set()
  const out = []
  let kept = 0
  for (const s of server) {
    inServer.add(s.id)
    const b = baseById.get(s.id)
    const l = localById.get(s.id)
    // Not in the baseline: the server has it and nothing proves a change here.
    if (!b) { out.push(s); continue }
    // Removed here and not sent yet: it stays removed.
    if (!l) { kept++; continue }
    // Changed here and not sent yet: this device's copy stays.
    if (!same(b, l)) { kept++; out.push(l); continue }
    out.push(s)
  }
  for (const l of local) {
    if (inServer.has(l.id)) continue
    // Made here and not sent yet. One the baseline knew and the server no
    // longer has was deleted somewhere else, and stays gone.
    if (!baseById.has(l.id)) { kept++; out.push(l) }
  }
  return kept ? { list: out, kept } : { list: server, kept: 0 }
}

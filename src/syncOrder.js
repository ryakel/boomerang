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

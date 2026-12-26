// Sending and receiving at once (BOOM-76). The failure this pins: a server list
// applied while a push was going out made the device delete the tasks it had
// just created. Driven with a small fake of the real diff, not just the helpers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPushLine, readWhenSent } from '../src/syncOrder.js'

const tick = (ms = 1) => new Promise(r => setTimeout(r, ms))

test('pushes take turns and each reads the state as it is on its turn', async () => {
  const line = createPushLine(); let state = 'a'; const seen = []
  const one = line.run(async () => { seen.push(state); await tick(5) })
  const two = line.run(async () => { seen.push(state) })
  await tick(1); state = 'b'
  assert.equal(line.busy(), true)
  await Promise.all([one, two])
  assert.deepEqual(seen, ['a', 'b']); assert.equal(line.busy(), false)
})

test('a push that throws does not block the next one', async () => {
  const line = createPushLine(); let ran = false
  await line.run(async () => { throw new Error('network') })
  await line.run(async () => { ran = true })
  assert.ok(ran); assert.equal(line.busy(), false)
})

test('a server list read during a push is thrown away and read again', async () => {
  // The device creates three tasks one by one; a hydrate starts after the first.
  const server = new Set(); let local = new Set(['x', 'y', 'z']); let known = new Set(); const deleted = []
  const line = createPushLine()
  const push = () => line.run(async () => {
    const mine = new Set(local)
    for (const id of mine) if (!known.has(id)) { await tick(4); server.add(id) }
    for (const id of known) if (!mine.has(id)) { deleted.push(id); server.delete(id) }
    known = mine
  })
  let reads = 0; let first = true
  const hydrate = readWhenSent({
    send: () => { if (first) { first = false; return tick() } return line.settled() },
    read: async () => { reads++; const snap = new Set(server); await tick(5); return snap },
    unsent: () => line.busy(),
    apply: (d) => { local = new Set(d); known = new Set(d) },
  })
  push()
  assert.equal(await hydrate, true)
  await push()
  assert.ok(reads > 1, 'the first read raced the push')
  assert.deepEqual(deleted, [])
  assert.deepEqual([...server].sort(), ['x', 'y', 'z'])
})

test('it gives up rather than apply over work that is still unsent', async () => {
  let applied = false
  const ok = await readWhenSent({ send: async () => {}, read: async () => 1, unsent: () => true, apply: () => { applied = true }, tries: 3 })
  assert.equal(ok, false); assert.equal(applied, false)
})

test('the sync hook sends only through the line and applies only through readWhenSent', () => {
  const src = readFileSync(new URL('../src/hooks/useServerSync.js', import.meta.url), 'utf8')
  assert.equal(src.match(/pushChanges\(latestState/g).length, 1, 'pushNow is the one caller')
  assert.equal(src.match(/onHydrate\(data\)/g).length, 1)
  assert.match(src, /readWhenSent\(\{ send, read, unsent, apply \}\)/)
})

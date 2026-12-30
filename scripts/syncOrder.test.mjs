// Sending and receiving at once (BOOM-76). The failure this pins: a server list
// applied while a push was going out made the device delete the tasks it had
// just created. Driven with a small fake of the real diff, not just the helpers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPushLine, readWhenSent, keepUnsent } from '../src/syncOrder.js'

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
  assert.equal(src.match(/onHydrate\(data, \{ tasks: prevTasks\.current, routines: prevRoutines\.current \}\)/g).length, 1)
  assert.equal(src.match(/onHydrate\(/g).length, 1, 'the server copy always travels with the baseline')
  assert.match(src, /readWhenSent\(\{ send, read, unsent, apply \}\)/)
})

// BOOM-92. The owner answered a checklist, the card left and came back. A
// server copy that arrived between the tap and the app noticing its own change
// found nothing unsent, was applied, and wiped the tap before it was sent.
const T = (id, status = 'not_started', extra = {}) => ({ id, title: id, status, ...extra })

test('a tick not sent yet survives a server copy that lacks it', () => {
  const base = [T('a'), T('b'), T('c')]
  const local = [T('a', 'done'), T('b', 'done'), base[2]]
  const server = [T('a'), T('b'), T('c'), T('d')]
  const { list, kept } = keepUnsent(base, local, server)
  assert.equal(kept, 2)
  assert.deepEqual(list.map(t => t.id + ':' + t.status), ['a:done', 'b:done', 'c:not_started', 'd:not_started'])
})

test('a change from another device arrives when nothing here is unsent for it', () => {
  const base = [T('a'), T('b')]
  const local = [T('a', 'done'), base[1]]
  const server = [T('a'), T('b', 'done', { title: 'renamed' })]
  const { list } = keepUnsent(base, local, server)
  assert.equal(list[0].status, 'done', 'mine stays')
  assert.deepEqual(list[1], server[1], 'theirs arrives')
})

test('with nothing unsent the server list comes back as it is', () => {
  const base = [T('a'), T('b')]
  const server = [T('a', 'done'), T('b')]
  assert.equal(keepUnsent(base, base, server).list, server, 'same list here and in the baseline')
  const copy = [T('a'), T('b')]
  const out = keepUnsent(base, copy, server)
  assert.equal(out.list, server, 'equal content, different objects')
  assert.equal(out.kept, 0)
})

test('a task made here and not sent yet stays; one deleted elsewhere stays gone', () => {
  const base = [T('a'), T('gone')]
  const local = [base[0], base[1], T('new')]
  const server = [T('a')]
  const { list, kept } = keepUnsent(base, local, server)
  assert.deepEqual(list.map(t => t.id), ['a', 'new'])
  assert.equal(kept, 1)
})

test('a task deleted here and not sent yet stays deleted', () => {
  const base = [T('a'), T('b')]
  const local = [base[0]]
  const server = [T('a'), T('b')]
  assert.deepEqual(keepUnsent(base, local, server).list.map(t => t.id), ['a'])
})

test('a task the baseline never knew is the server\'s, whatever is here', () => {
  const base = [T('a')]
  const local = [base[0], T('x', 'done')]
  const server = [T('a'), T('x')]
  assert.equal(keepUnsent(base, local, server).list[1].status, 'not_started')
})

test('with no baseline there is nothing to prove a local change, so the server list is used', () => {
  const server = [T('a')]
  assert.equal(keepUnsent(null, [T('a', 'done')], server).list, server)
  assert.equal(keepUnsent(undefined, [T('a', 'done')], server).list, server)
})

test('two server copies in a row keep the same unsent tick', () => {
  const base0 = [T('a'), T('b')]
  const local = [T('a', 'done'), base0[1]]
  const first = [T('a'), T('b'), T('c')]
  const one = keepUnsent(base0, local, first).list
  const second = [T('a'), T('b'), T('c'), T('d')]
  const two = keepUnsent(first, one, second).list
  assert.deepEqual(two.map(t => t.id + ':' + t.status), ['a:done', 'b:not_started', 'c:not_started', 'd:not_started'])
})

test('tasks and loops both merge against the baseline inside the state update', () => {
  const tasks = readFileSync(new URL('../src/hooks/useTasks.js', import.meta.url), 'utf8')
  const loops = readFileSync(new URL('../src/hooks/useRoutines.js', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/AppV2.jsx', import.meta.url), 'utf8')
  assert.match(tasks, /setTasks\(prev => \{\s+const \{ list, kept \} = keepUnsent\(base, prev, data\)/)
  assert.match(loops, /setRoutines\(prev => \{\s+const \{ list \} = keepUnsent\(base, prev, healed\)/)
  assert.match(app, /hydrateTasks\(data\.tasks, base\?\.tasks\)/)
  assert.match(app, /hydrateRoutines\(data\.routines, base\?\.routines\)/)
})

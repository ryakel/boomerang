// The device copy of the task list (BOOM-76): small enough to always fit, and
// never left behind to go stale. Plus the pins that keep the fix wired up.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cacheableTasks, smallestCache, writeCache, CACHE_DONE_DAYS } from '../src/taskCache.js'

const NOW = new Date('2026-12-26T12:00:00Z').getTime()
const ago = (d) => new Date(NOW - d * 86400000).toISOString()
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('every open task is kept, however old', () => {
  const open = ['not_started', 'doing', 'waiting', 'in_progress', 'backlog', 'project'].map((status, i) => ({ id: String(i), status, last_touched: ago(400) }))
  assert.equal(cacheableTasks(open, NOW).length, open.length)
})

test('finished tasks are kept for 30 days and then left to the server', () => {
  const kept = cacheableTasks([
    { id: 'recent', status: 'done', completed_at: ago(CACHE_DONE_DAYS - 1) },
    { id: 'old', status: 'done', completed_at: ago(CACHE_DONE_DAYS + 1) },
    { id: 'cancelled-old', status: 'cancelled', last_touched: ago(90) },
    { id: 'undated', status: 'done' },
  ], NOW)
  assert.deepEqual(kept.map(t => t.id), ['recent'])
})

test('a table too big for a phone shrinks to a fraction of the limit', () => {
  const rows = Array.from({ length: 2800 }, (_, i) => ({ id: `t${i}`, status: i < 25 ? 'not_started' : 'done', completed_at: ago(i / 14), notes: 'x'.repeat(850) }))
  assert.ok(JSON.stringify(rows).length > 2_500_000, 'the fixture has to be as big as the problem')
  assert.ok(JSON.stringify(cacheableTasks(rows, NOW)).length < 600_000)
})

test('the fallback keeps open tasks and drops attachment bodies, without touching the originals', () => {
  const t = { id: 'a', status: 'doing', attachments: [{ data: 'zzz' }] }
  assert.deepEqual(smallestCache([t, { id: 'b', status: 'done' }]), [{ ...t, attachments: [] }])
  assert.equal(t.attachments.length, 1)
})

test('a copy that will not fit falls back, and then is removed rather than left stale', () => {
  let stored = 'AUGUST'
  const limit = (n) => (s) => { if (s.length > n) return false; stored = s; return true }
  const remove = () => { stored = null }
  const both = [() => ['a much longer candidate'], () => ['b']]
  assert.equal(writeCache(both, limit(10), remove), true)
  assert.equal(stored, '["b"]')
  stored = 'AUGUST'
  assert.equal(writeCache(both, limit(2), remove), false)
  assert.equal(stored, null, 'an old copy must never survive a failed write')
})

test('bad input is an empty copy, not a crash', () => {
  assert.deepEqual(cacheableTasks(null), [])
  assert.deepEqual(cacheableTasks([null, undefined]), [])
  assert.deepEqual(smallestCache(undefined), [])
})

// ── wiring ──
test('a backup is read from the server, never from the device copy', () => {
  const src = read('src/components/SettingsModal.jsx')
  const body = src.slice(src.indexOf('const handleExportData'), src.indexOf('const handleImportData'))
  assert.match(body, /fetch\('\/api\/data'\)/)
  assert.doesNotMatch(body, /loadTasks|loadRoutines/)
})

test('the spawn pass waits for the server and re-runs on a new day', () => {
  const src = read('src/AppV2.jsx')
  assert.match(src, /if \(!spawnDay\) return\n\s+const \{ spawned, rolled, closed \} = spawnDueTasks\(tasks, \{ close: serverHydratedRef\.current \}\)/)
  assert.match(src, /\}, \[routines, spawnDay\]\)/)
})

test('spawns are not logged by the client', () => {
  const src = read('src/hooks/useTasks.js')
  const body = src.slice(src.indexOf('const addSpawnedTasks'), src.indexOf('const completeTask'))
  assert.doesNotMatch(body, /logActivity\(/)
})

// ── the server's log entry ──
const dir = mkdtempSync(join(tmpdir(), 'boom-spawnlog-'))
let db
before(async () => { db = await import('../server/db.js'); await db.initDb(join(dir, 't.db')) })
after(() => { try { db.flushNow() } catch { /* nothing pending */ } rmSync(dir, { recursive: true, force: true }) })

test('an accepted loop task is logged once, slimmed, however often it is retried', () => {
  const t = { id: 'x1', title: 'Loop', routine_id: 'r', notes: 'n'.repeat(3000), attachments: [{ data: 'zz' }] }
  db.logSpawnCreated(t); db.logSpawnCreated(t)
  const rows = db.listActivity({}).filter(r => r.task_id === 'x1')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].action, 'created')
  assert.equal(rows[0].task_snapshot.attachments, undefined)
  assert.equal(rows[0].task_snapshot.attachments_count, 1)
  assert.equal(rows[0].task_snapshot.notes.length, 2001)
})

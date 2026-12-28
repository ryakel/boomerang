// When a wait began (BOOM-80, server/waitingClock.js). The rule is pure; the
// second half drives it through a real database, because the bug was that
// only one of several ways to set "waiting" ever recorded a start.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import initSqlJs from 'sql.js'
import { waitingSince } from '../server/waitingClock.js'

const NOW = '2026-12-27T12:00:00.000Z'
const OLD = '2026-12-15T09:00:00.000Z'

test('a task that is not waiting has no start', () => {
  assert.equal(waitingSince({ status: 'doing', waiting_at: OLD }, null, NOW), null)
})

test('a start that is already recorded is kept', () => {
  assert.equal(waitingSince({ status: 'waiting', waiting_at: OLD }, { status: 'waiting', waiting_at: '2026-01-01T00:00:00Z' }, NOW), OLD)
})

test('changing to waiting starts the wait now, whatever the row says it was last touched', () => {
  assert.equal(waitingSince({ status: 'waiting', last_touched: OLD }, { status: 'doing', last_touched: OLD }, NOW), NOW)
})

test('editing a waiting task keeps the stored start', () => {
  assert.equal(waitingSince({ status: 'waiting', last_touched: NOW }, { status: 'waiting', waiting_at: OLD }, NOW), OLD)
})

test('a waiting row from before the stamp counts from its stored last change, not this edit', () => {
  assert.equal(waitingSince({ status: 'waiting', last_touched: NOW }, { status: 'waiting', waiting_at: null, last_touched: OLD }, NOW), OLD)
})

test('a new row that arrives waiting carries its own history', () => {
  assert.equal(waitingSince({ status: 'waiting', last_touched: OLD }, null, NOW), OLD)
  assert.equal(waitingSince({ status: 'waiting' }, null, NOW), NOW)
})

// ── Through the real write path ─────────────────────────────────────────────
const dir = mkdtempSync(join(tmpdir(), 'boom-waiting-'))
let db
before(async () => {
  db = await import('../server/db.js')
  await db.initDb(join(dir, 'waiting.db'))
})
after(() => {
  try { db.flushNow() } catch { /* nothing pending */ }
  try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
})
const base = (o) => ({ id: o.id, title: o.id, status: 'not_started', created_at: OLD, last_touched: OLD, ...o })
const recent = (iso) => Math.abs(Date.now() - new Date(iso).getTime()) < 60000

test('a status change that does not send a start still records one', () => {
  db.upsertTask(base({ id: 'a' }))
  db.updateTaskPartial('a', { status: 'waiting' })
  assert.ok(recent(db.getTask('a').waiting_at), 'the wait starts at the change')
})

test('an unrelated edit to a waiting task does not move the start', () => {
  db.upsertTask(base({ id: 'b', status: 'waiting', waiting_at: OLD }))
  db.updateTaskPartial('b', { size: 'S', last_touched: new Date().toISOString() })
  db.updateTaskPartial('b', { notes: 'chased once', last_touched: new Date().toISOString() })
  assert.equal(db.getTask('b').waiting_at, OLD)
})

test('a whole-row push that carries no start cannot erase the stored one', () => {
  db.upsertTask(base({ id: 'c', status: 'waiting', waiting_at: OLD }))
  db.upsertTask(base({ id: 'c', status: 'waiting', waiting_at: null, last_touched: new Date().toISOString() }))
  assert.equal(db.getTask('c').waiting_at, OLD)
})

test('leaving waiting clears the start, and waiting again begins a new one', () => {
  db.upsertTask(base({ id: 'd', status: 'waiting', waiting_at: OLD }))
  db.updateTaskPartial('d', { status: 'doing' })
  assert.equal(db.getTask('d').waiting_at, null)
  db.updateTaskPartial('d', { status: 'waiting' })
  assert.ok(recent(db.getTask('d').waiting_at))
})

test('a row created already waiting, like the sample data, keeps its age', () => {
  db.upsertTask(base({ id: 'e', status: 'waiting' }))
  assert.equal(db.getTask('e').waiting_at, OLD)
})

test('the backfill fills only waiting rows with no start, from their last change', async () => {
  const SQL = await initSqlJs()
  const d = new SQL.Database()
  d.run('CREATE TABLE tasks (id TEXT, status TEXT, waiting_at TEXT, last_touched TEXT)')
  d.run(`INSERT INTO tasks VALUES ('w1','waiting',NULL,'${OLD}'), ('w2','waiting','','${OLD}'), ('w3','waiting','2026-11-01T00:00:00Z','${OLD}'), ('n1','doing',NULL,'${OLD}')`)
  d.run(readFileSync(new URL('../migrations/066_waiting_at_backfill.sql', import.meta.url), 'utf8'))
  const rows = Object.fromEntries(d.exec('SELECT id, waiting_at FROM tasks')[0].values)
  assert.deepEqual(rows, { w1: OLD, w2: OLD, w3: '2026-11-01T00:00:00Z', n1: null })
})

test('every task write goes through the stamp', () => {
  const src = readFileSync(new URL('../server/db.js', import.meta.url), 'utf8')
  const fn = src.slice(src.indexOf('export function upsertTask('), src.indexOf('export function updateTaskPartial('))
  assert.match(fn, /applyWaitingTransition\(task\)[\s\S]*runUpsertTask\(task\)/)
  assert.equal(src.match(/[^n] runUpsertTask\(/g)?.length ?? 0, 1, 'runUpsertTask has one caller: upsertTask')
})

// The start of a wait was built into every row and read back from every row,
// and the save statement never listed the column, so it was dropped on every
// write for as long as the column existed. Nothing failed; the value was just
// never there after a reload. This pins the whole row, not only that field.
test('every field the server builds for a task row is in the save statement', () => {
  const src = readFileSync(new URL('../server/db.js', import.meta.url), 'utf8')
  const rowBody = src.slice(src.indexOf('function taskToRow(task)'), src.indexOf('function rowToTask'))
  const keys = [...rowBody.matchAll(/^ {4}(\w+):/gm)].map(m => m[1])
  assert.ok(keys.length > 60 && keys.includes('waiting_at'), 'found the row fields')
  const stmt = src.slice(src.indexOf('INSERT INTO tasks (id, title'), src.indexOf('function runUpsertTask(task)'))
  const [insert, update] = stmt.split('ON CONFLICT(id) DO UPDATE SET')
  const params = src.slice(src.indexOf('function runUpsertTask(task)'), src.indexOf('function applyCrisisTransition'))
  const has = (text, re) => re.test(text)
  assert.deepEqual(keys.filter(k => !has(insert, new RegExp(`\\b${k}\\b`))), [], 'listed as a column')
  assert.deepEqual(keys.filter(k => k !== 'id' && !has(update, new RegExp(`\\b${k}=excluded\\.${k}\\b`))), [], 'updated on a second save')
  assert.deepEqual(keys.filter(k => !has(params, new RegExp(`r\\.${k}\\b`))), [], 'passed as a value')
  assert.equal((insert.match(/\?/g) || []).length, keys.length, 'one placeholder per field')
})

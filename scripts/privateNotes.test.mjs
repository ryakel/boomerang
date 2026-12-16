// Private notes (BOOM-66): the rules, the key and pass, the routes against a
// real database with the real migration and the real auth gate, and the wall
// that keeps every other module out.
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtempSync, rmSync, readFileSync, readdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  defaultGridConfig, normalizeConfig, cleanCardInput, orderSortValue, visibleQuadrants, buildExport, byOrderField, LIMITS,
} from '../server/privateModel.js'
import { createPrivateAccess } from '../server/privateAccess.js'
import { createPrivateStore } from '../server/privateStore.js'
import { registerPrivateRoutes } from '../server/privateRoutes.js'
import { createRateLimiter } from '../server/capture.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

// ---------- the pure rules ----------

test('the order field sorts on the first number and blanks sort last', () => {
  assert.equal(orderSortValue('7'), 7)
  assert.equal(orderSortValue('7–9'), 7)
  assert.equal(orderSortValue('around 10'), 10)
  assert.equal(orderSortValue('2.5 or so'), 2.5)
  assert.equal(orderSortValue('young'), null)
  assert.equal(orderSortValue(''), null)
  const cards = [{ title: 'c', order_sort: null }, { title: 'b', order_sort: 12 }, { title: 'a', order_sort: 7 }, { title: 'a2', order_sort: null }]
  assert.deepEqual(cards.sort(byOrderField).map(c => c.title), ['a', 'b', 'a2', 'c'])
})

test('a config always has the four quadrants, a real default and a clean label set', () => {
  const c = normalizeConfig({
    quadrants: [{ id: 'q3', name: '  Renamed  ', hidden: true }, { id: 'q9', name: 'nope' }, null],
    default_quadrant: 'q9',
    order: { enabled: true, label: 'Age' },
    labels: [{ id: 'a', name: 'One', color: 'sage' }, { id: 'a', name: 'Dup' }, { id: 'b', name: '' }, { id: 'c', name: 'Two', color: '#ff0000' }],
  })
  assert.deepEqual(c.quadrants.map(q => q.id), ['q1', 'q2', 'q3', 'q4'])
  assert.equal(c.quadrants[2].name, 'Renamed')
  assert.equal(c.quadrants[2].hidden, true)
  assert.equal(c.default_quadrant, 'q2')
  assert.deepEqual(c.order, { enabled: true, label: 'Age' })
  assert.deepEqual(c.labels.map(l => l.id), ['a', 'c'])
  assert.notEqual(c.labels[1].color, '#ff0000')
  // A partial update keeps what it doesn't mention.
  const next = normalizeConfig({ quadrants: [{ id: 'q1', name: 'First' }] }, c)
  assert.equal(next.quadrants[0].name, 'First')
  assert.equal(next.quadrants[2].name, 'Renamed')
  assert.deepEqual(next.labels, c.labels)
  // The last quadrant starts closed.
  assert.equal(defaultGridConfig().quadrants[3].hidden, true)
})

test('a card needs only a title, and a partial edit never blanks what it leaves out', () => {
  const config = normalizeConfig({ labels: [{ id: 'a', name: 'One' }] })
  assert.deepEqual(cleanCardInput({}, config), { error: 'title_required' })
  assert.deepEqual(cleanCardInput({ title: '   ' }, config), { error: 'title_required' })
  assert.deepEqual(cleanCardInput({ title: 'x', quadrant_id: 'q7' }, config), { error: 'unknown_quadrant' })
  const made = cleanCardInput({ title: ' A title\nwith a break ', labels: ['a', 'zzz', 'a'], order_text: 'around 10' }, config).value
  assert.equal(made.title, 'A title with a break')
  assert.equal(made.quadrant_id, 'q2')
  assert.deepEqual(made.labels, ['a'])
  assert.equal(made.order_sort, 10)
  assert.equal(made.notes, '')
  const patch = cleanCardInput({ notes: 'line one\nline two' }, config, { partial: true }).value
  assert.deepEqual(Object.keys(patch), ['notes'])
  assert.equal(patch.notes, 'line one\nline two')
  assert.deepEqual(cleanCardInput({ title: '' }, config, { partial: true }), { error: 'title_required' })
  assert.equal(cleanCardInput({ title: 'x', notes: 'n'.repeat(LIMITS.notes + 50) }, config).value.notes.length, LIMITS.notes)
})

test('a hidden quadrant is closed unless named as open, and the export leaves notes out by default', () => {
  const config = defaultGridConfig()
  assert.deepEqual(visibleQuadrants(config), ['q1', 'q2', 'q3'])
  assert.deepEqual(visibleQuadrants(config, ['q4']), ['q1', 'q2', 'q3', 'q4'])
  assert.deepEqual(visibleQuadrants(config, ['q9']), ['q1', 'q2', 'q3'])
  const withOrder = normalizeConfig({ order: { enabled: true, label: 'Age' }, labels: [{ id: 'a', name: 'One' }] })
  const cards = [
    { quadrant_id: 'q3', title: 'later', order_text: '12', order_sort: 12, labels: ['a'], notes: 'secret notes', description: 'd' },
    { quadrant_id: 'q3', title: 'earlier', order_text: '7', order_sort: 7, labels: [], notes: '', description: '' },
    { quadrant_id: 'q1', title: 'elsewhere', order_text: '', order_sort: null, labels: [], notes: '', description: '' },
  ]
  const plain = buildExport(withOrder, cards, { quadrants: ['q3'] })
  assert.equal(plain.length, 1)
  assert.deepEqual(plain[0].cards.map(c => c.title), ['earlier', 'later'])
  assert.deepEqual(plain[0].cards[1].labels, ['One'])
  assert.equal(JSON.stringify(plain).includes('secret notes'), false)
  assert.equal(buildExport(withOrder, cards, { quadrants: ['q3'], includeNotes: true })[0].cards[1].notes, 'secret notes')
  assert.deepEqual(buildExport(withOrder, cards, {}), [])
})

// ---------- the key and the pass ----------

function memoryStore() {
  const meta = new Map()
  return { getMeta: k => meta.get(k) ?? null, setMeta: (k, v) => meta.set(k, v), raw: meta }
}

test('the server keeps only a hash of the key, and a new key retires the old key and its pass', () => {
  const store = memoryStore()
  const access = createPrivateAccess({ store })
  assert.equal(access.isEnrolled(), false)
  assert.equal(access.unlock('bpk_anything'), null)
  const key = access.enroll()
  assert.match(key, /^bpk_[0-9a-f]{64}$/)
  assert.equal(JSON.stringify([...store.raw]).includes(key), false)
  const pass = access.unlock(key)
  assert.match(pass, /^bpp_[0-9a-f]{64}$/)
  assert.equal(access.checkPass(pass), true)
  assert.equal(access.checkPass(key), false)
  assert.equal(access.checkPass(undefined), false)
  const key2 = access.enroll()
  assert.equal(access.checkPass(pass), false)
  assert.equal(access.unlock(key), null)
  assert.ok(access.unlock(key2))
})

test('a pass dies when idle, at the hard cap, on lock, and when a newer unlock replaces it', () => {
  let t = 1_000_000
  const access = createPrivateAccess({ store: memoryStore(), now: () => t, idleMs: 1000, maxMs: 5000 })
  const key = access.enroll()
  let pass = access.unlock(key)
  t += 900; assert.equal(access.checkPass(pass), true)
  t += 900; assert.equal(access.checkPass(pass), true) // use slides the idle clock
  t += 1001; assert.equal(access.checkPass(pass), false)
  t += 1; assert.equal(access.checkPass(pass), false) // and it stays dead
  pass = access.unlock(key)
  for (let i = 0; i < 5; i++) { t += 900; assert.equal(access.checkPass(pass), true) }
  t += 900; assert.equal(access.checkPass(pass), false) // past the cap despite constant use
  pass = access.unlock(key)
  const newer = access.unlock(key)
  assert.equal(access.checkPass(pass), false)
  assert.equal(access.checkPass(newer), true)
  access.lock()
  assert.equal(access.checkPass(newer), false)
})

// ---------- the routes, against the real database and the real gate ----------

const PASSWORD = 'correct horse battery'
const API_TOKEN = 'test-api-token'
const SECRET_TITLE = 'zebra-umbrella-title'
const SECRET_NOTES = 'zebra-umbrella-notes'
const HIDDEN_TITLE = 'zebra-umbrella-hidden'

async function boot(t, { auth = true } = {}) {
  if (auth) { process.env.AUTH_PASSWORD = PASSWORD; process.env.API_TOKEN = API_TOKEN } else { delete process.env.AUTH_PASSWORD; delete process.env.API_TOKEN }
  delete process.env.AUTH_PASSWORD_HASH
  const db = await import('../server/db.js')
  const authMod = await import('../server/auth.js')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'private-notes-'))
  const file = path.join(dir, 'test.db')
  await db.initDb(file)
  authMod.initAuth({ getData: db.getData, setData: db.setData })
  const logged = []
  const log = { warn: (...a) => logged.push(a.join(' ')), error: (...a) => logged.push(a.join(' ')) }
  const store = createPrivateStore(db.privateSqlHandle())
  const access = createPrivateAccess({ store })
  const app = express()
  app.use(express.json())
  app.use(authMod.authGate)
  registerPrivateRoutes(app, {
    store, access, log,
    isAuthEnabled: authMod.isAuthEnabled, verifyPassword: authMod.verifyPassword,
    enrollLimiter: createRateLimiter({ limit: 5, windowMs: 60_000 }),
    unlockLimiter: createRateLimiter({ limit: 50, windowMs: 60_000 }),
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(r => server.once('listening', r))
  t.after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); delete process.env.AUTH_PASSWORD; delete process.env.API_TOKEN; delete process.env.PRIVATE_NOTES_ALLOW_REENROLL })
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (method, url, { body, pass, token = auth ? API_TOKEN : null, headers = {} } = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(pass ? { 'x-private-pass': pass } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, cache: res.headers.get('cache-control'), cookie: res.headers.get('set-cookie'), json: await res.json().catch(() => null) }
  }
  return { db, file, call, logged, store, access }
}

test('every door: the gate, then the pass, and nothing else opens it', async (t) => {
  const { db, file, call, logged } = await boot(t)

  // No credential at all: the ordinary gate refuses, before anything private runs.
  assert.equal((await call('GET', '/api/private/status', { token: null })).status, 401)
  assert.equal((await call('POST', '/api/private/unlock', { token: null, body: { key: 'x' } })).status, 401)

  // The ordinary credential alone: status answers, every data route is locked.
  const status = await call('GET', '/api/private/status')
  assert.deepEqual(status.json, { enrolled: false, password_required: true })
  assert.equal(status.cache, 'no-store')
  const dataRoutes = [
    ['GET', '/api/private/notes'], ['POST', '/api/private/notes'], ['GET', '/api/private/notes/x'], ['PATCH', '/api/private/notes/x'],
    ['DELETE', '/api/private/notes/x'], ['GET', '/api/private/notes/x/export'], ['POST', '/api/private/notes/x/cards'],
    ['GET', '/api/private/cards/x'], ['PATCH', '/api/private/cards/x'], ['DELETE', '/api/private/cards/x'],
  ]
  for (const [method, url] of dataRoutes) {
    const r = await call(method, url, { body: method === 'GET' || method === 'DELETE' ? undefined : { name: 'n', title: 't' } })
    assert.equal(r.status, 423, `${method} ${url}`)
    assert.deepEqual(r.json, { error: 'locked' })
    assert.equal(r.cache, 'no-store')
    // Other credentials in the pass slot, or in their own headers, are not a pass.
    assert.equal((await call(method, url, { pass: API_TOKEN })).status, 423)
    assert.equal((await call(method, url, { headers: { 'x-widget-token': 'bwt_' + 'a'.repeat(64) } })).status, 423)
  }

  // Setup wants the password, and proves it without logging anyone in.
  assert.equal((await call('POST', '/api/private/enroll', { body: { password: 'wrong' } })).status, 403)
  assert.equal((await call('POST', '/api/private/enroll', { body: {} })).status, 403)
  const enrolled = await call('POST', '/api/private/enroll', { body: { password: PASSWORD } })
  assert.equal(enrolled.status, 200)
  assert.equal(enrolled.cookie, null)
  const key = enrolled.json.key
  assert.equal((await call('GET', '/api/private/status')).json.enrolled, true)

  // The key is not a pass; a wrong key gets nothing; the right key gets a pass.
  assert.equal((await call('GET', '/api/private/notes', { pass: key })).status, 423)
  assert.equal((await call('POST', '/api/private/unlock', { body: { key: 'bpk_' + '0'.repeat(64) } })).status, 403)
  assert.equal((await call('POST', '/api/private/unlock', { body: {} })).status, 403)
  const pass = (await call('POST', '/api/private/unlock', { body: { key } })).json.pass
  assert.ok(pass)

  // A note, its cards, and the hidden quadrant.
  assert.equal((await call('POST', '/api/private/notes', { pass, body: { name: '  ' } })).status, 400)
  const note = (await call('POST', '/api/private/notes', { pass, body: { name: 'Grid one' } })).json.note
  assert.equal(note.config.quadrants.length, 4)
  assert.equal((await call('POST', `/api/private/notes/${note.id}/cards`, { pass, body: {} })).status, 400)
  const card = (await call('POST', `/api/private/notes/${note.id}/cards`, { pass, body: { title: SECRET_TITLE, notes: SECRET_NOTES } })).json.card
  assert.equal(card.quadrant_id, 'q2')
  const hidden = (await call('POST', `/api/private/notes/${note.id}/cards`, { pass, body: { title: HIDDEN_TITLE, quadrant_id: 'q4' } })).json.card
  assert.equal(hidden.quadrant_id, 'q4') // a closed quadrant can still be added to

  const shut = await call('GET', `/api/private/notes/${note.id}`, { pass })
  assert.deepEqual(shut.json.open, ['q1', 'q2', 'q3'])
  assert.deepEqual(shut.json.cards.map(c => c.title), [SECRET_TITLE])
  assert.equal(JSON.stringify(shut.json).includes(HIDDEN_TITLE), false)
  assert.equal(JSON.stringify(shut.json).includes(SECRET_NOTES), false) // lists never carry the long notes
  assert.equal(shut.json.cards[0].has_notes, true)
  const opened = await call('GET', `/api/private/notes/${note.id}?open=q4`, { pass })
  assert.deepEqual(opened.json.cards.map(c => c.title).sort(), [SECRET_TITLE, HIDDEN_TITLE].sort())
  assert.equal((await call('GET', `/api/private/cards/${card.id}`, { pass })).json.card.notes, SECRET_NOTES)

  // Editing one field leaves the rest; moving into the closed quadrant works too.
  const edited = (await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { description: 'short' } })).json.card
  assert.equal(edited.title, SECRET_TITLE)
  assert.equal(edited.notes, SECRET_NOTES)
  assert.equal(edited.description, 'short')
  assert.equal((await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { title: '' } })).status, 400)
  const moved = (await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { quadrant_id: 'q4' } })).json.card
  assert.equal(moved.quadrant_id, 'q4')
  assert.ok(moved.position > hidden.position)
  assert.deepEqual((await call('GET', `/api/private/notes/${note.id}`, { pass })).json.cards, [])
  await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { quadrant_id: 'q3' } })

  // Labels and the order field; removing a label takes it off the cards.
  const withLabels = (await call('PATCH', `/api/private/notes/${note.id}`, { pass, body: { config: { order: { enabled: true, label: 'Age' }, labels: [{ id: 'a', name: 'One' }, { id: 'b', name: 'Two' }] } } })).json.note
  assert.deepEqual(withLabels.config.labels.map(l => l.id), ['a', 'b'])
  assert.equal(withLabels.name, 'Grid one')
  await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { labels: ['a', 'b'], order_text: 'around 9' } })
  const exported = await call('GET', `/api/private/notes/${note.id}/export?quadrants=q3`, { pass })
  assert.equal(exported.json.order_label, 'Age')
  assert.deepEqual(exported.json.sections[0].cards[0].labels, ['One', 'Two'])
  assert.equal(exported.json.sections[0].cards[0].order_text, 'around 9')
  assert.equal(JSON.stringify(exported.json).includes(SECRET_NOTES), false)
  assert.equal(JSON.stringify((await call('GET', `/api/private/notes/${note.id}/export?quadrants=q3&include_notes=1`, { pass })).json).includes(SECRET_NOTES), true)
  await call('PATCH', `/api/private/notes/${note.id}`, { pass, body: { config: { labels: [{ id: 'b', name: 'Two' }] } } })
  assert.deepEqual((await call('GET', `/api/private/cards/${card.id}`, { pass })).json.card.labels, ['b'])

  // Nothing private rides the ordinary data, and the dev reseed can't touch it.
  assert.equal(JSON.stringify(db.getAllData()).includes('zebra-umbrella'), false)
  db.clearAllData()
  assert.equal((await call('GET', `/api/private/cards/${card.id}`, { pass })).json.card.title, SECRET_TITLE)
  assert.equal((await call('GET', '/api/private/status')).json.enrolled, true)

  // Every reply so far was uncacheable, and it was on disk the moment it replied.
  assert.equal(shut.cache, 'no-store')
  assert.equal(readFileSync(file).includes(Buffer.from(SECRET_TITLE)), true)

  // An edit doesn't leave the old words behind in the file either.
  await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { description: 'zebra-umbrella-first-draft '.repeat(20) } })
  assert.equal(readFileSync(file).includes(Buffer.from('zebra-umbrella-first-draft')), true)
  await call('PATCH', `/api/private/cards/${card.id}`, { pass, body: { description: 'short' } })
  assert.equal(readFileSync(file).includes(Buffer.from('zebra-umbrella-first-draft')), false)

  // Lock ends the pass at once. Lock needs no pass.
  assert.equal((await call('POST', '/api/private/lock')).status, 200)
  assert.equal((await call('GET', '/api/private/notes', { pass })).status, 423)

  // Save-and-lock in one request: the edit lands, and the pass ends with it.
  const pass1b = (await call('POST', '/api/private/unlock', { body: { key } })).json.pass
  const last = await call('PATCH', `/api/private/cards/${card.id}`, { pass: pass1b, body: { description: 'saved on the way out' }, headers: { 'x-private-then-lock': '1' } })
  assert.equal(last.json.card.description, 'saved on the way out')
  assert.equal((await call('GET', '/api/private/notes', { pass: pass1b })).status, 423)

  // A new key (the password again) retires the old one. The notes stay.
  const key2 = (await call('POST', '/api/private/enroll', { body: { password: PASSWORD } })).json.key
  assert.equal((await call('POST', '/api/private/unlock', { body: { key } })).status, 403)
  const pass2 = (await call('POST', '/api/private/unlock', { body: { key: key2 } })).json.pass
  assert.equal((await call('GET', '/api/private/notes', { pass: pass2 })).json.notes.length, 1)

  // Delete is delete.
  assert.equal((await call('DELETE', `/api/private/cards/${hidden.id}`, { pass: pass2 })).status, 200)
  assert.equal((await call('GET', `/api/private/cards/${hidden.id}`, { pass: pass2 })).status, 404)
  assert.equal((await call('DELETE', `/api/private/notes/${note.id}`, { pass: pass2 })).status, 200)
  assert.equal((await call('GET', `/api/private/cards/${card.id}`, { pass: pass2 })).status, 404)
  assert.equal(readFileSync(file).includes(Buffer.from(SECRET_TITLE)), false)

  // The refusals were logged. Nothing a note could be learned from was.
  assert.ok(logged.some(l => l.includes('unlock refused')))
  const all = logged.join('\n')
  for (const secret of ['zebra-umbrella', key, key2, pass, pass1b, pass2, PASSWORD]) assert.equal(all.includes(secret), false)
})

test('setup is rate-limited', async (t) => {
  const { call } = await boot(t)
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/private/enroll', { body: { password: 'wrong' } })).status, 403)
  assert.equal((await call('POST', '/api/private/enroll', { body: { password: PASSWORD } })).status, 429)
})

test('with no password on the server, the first phone wins and nobody else can replace its key', async (t) => {
  const { call } = await boot(t, { auth: false })
  assert.deepEqual((await call('GET', '/api/private/status')).json, { enrolled: false, password_required: false })
  // Even with the gate inert, data routes still want the pass.
  assert.equal((await call('GET', '/api/private/notes')).status, 423)
  const key = (await call('POST', '/api/private/enroll', { body: {} })).json.key
  assert.ok(key)
  assert.equal((await call('POST', '/api/private/enroll', { body: {} })).status, 409)
  assert.equal((await call('POST', '/api/private/enroll', { body: { key: 'bpk_' + '1'.repeat(64) } })).status, 409)
  assert.equal((await call('POST', '/api/private/unlock', { body: { key } })).status, 200) // the refusals changed nothing
  const rotated = (await call('POST', '/api/private/enroll', { body: { key } })).json.key
  assert.ok(rotated && rotated !== key)
  process.env.PRIVATE_NOTES_ALLOW_REENROLL = '1'
  assert.equal((await call('POST', '/api/private/enroll', { body: {} })).status, 200)
})

test('the key and the notes survive the database being reopened; the pass does not', async (t) => {
  const { db, file, call } = await boot(t)
  const key = (await call('POST', '/api/private/enroll', { body: { password: PASSWORD } })).json.key
  const pass = (await call('POST', '/api/private/unlock', { body: { key } })).json.pass
  const note = (await call('POST', '/api/private/notes', { pass, body: { name: 'Kept' } })).json.note
  await db.initDb(file) // a restart: same file, fresh process state for the database
  const store = createPrivateStore(db.privateSqlHandle())
  const fresh = createPrivateAccess({ store }) // and a fresh process has no pass
  assert.equal(fresh.checkPass(pass), false)
  assert.equal(fresh.verifyKey(key), true)
  assert.equal(store.getNote(note.id).name, 'Kept')
})

// ---------- the wall ----------

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) files(p, out)
    else if (/\.(js|jsx|mjs|cjs|ts|tsx|swift|sql)$/.test(name)) out.push(p)
  }
  return out
}
const rel = (p) => path.relative(root, p).split(path.sep).join('/')
const SELF = ['scripts/privateNotes.test.mjs', 'scripts/privateNotesBrowser.test.mjs']
const sources = ['server', 'src', 'scripts', 'migrations', 'ios/App'].flatMap(d => files(path.join(root, d))).map(p => ({ file: rel(p), text: readFileSync(p, 'utf8') })).filter(s => !SELF.includes(s.file))
const mentioning = (re) => sources.filter(s => re.test(s.text)).map(s => s.file).sort()

test('only the store names the private tables', () => {
  assert.deepEqual(mentioning(/\bprivate_(meta|notes|cards)\b/), ['migrations/065_private_notes.sql', 'server/privateStore.js'])
})

test('only the routes import the store and the pass, and only server.js mounts the routes', () => {
  assert.deepEqual(mentioning(/privateStore(\.js)?['"]/), ['server/privateRoutes.js'])
  assert.deepEqual(mentioning(/privateAccess(\.js)?['"]/), ['server/privateRoutes.js'])
  assert.deepEqual(mentioning(/privateRoutes(\.js)?['"]/), ['server/server.js'])
  assert.deepEqual(mentioning(/privateSqlHandle/), ['server/db.js', 'server/server.js'])
  assert.deepEqual(mentioning(/createPrivateStore|createPrivateAccess/), ['server/privateAccess.js', 'server/privateRoutes.js', 'server/privateStore.js'])
})

test('server.js hands the handle to the mount and does nothing else with it', () => {
  const text = sources.find(s => s.file === 'server/server.js').text
  assert.equal(text.match(/privateSqlHandle/g).length, 2) // the import and the one call
  assert.equal(text.match(/mountPrivateNotes/g).length, 2)
  assert.match(text, /mountPrivateNotes\(app, \{ sql: privateSqlHandle\(\), isAuthEnabled, verifyPassword, createRateLimiter \}\)/)
})

test('the private routes are not open paths, and the app talks to them from one folder only', () => {
  const auth = sources.find(s => s.file === 'server/auth.js').text
  assert.equal(/OPEN_PATHS[\s\S]*?\]\)/.exec(auth)[0].includes('/api/private'), false)
  const callers = mentioning(/\/api\/private/).filter(f => !f.startsWith('src/private/'))
  assert.deepEqual(callers, ['server/privateRoutes.js'])
})

test('the screens keep nothing in web storage, and only the Notebook row is reachable from outside', () => {
  const mine = sources.filter(s => s.file.startsWith('src/private/'))
  assert.ok(mine.length >= 8)
  for (const s of mine) {
    const code = s.text.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
    assert.equal(/localStorage|sessionStorage|indexedDB|safeSetItem|document\.cookie|caches\.|from '\.\.\/store/.test(code), false, s.file)
  }
  const importers = sources.filter(s => !s.file.startsWith('src/private/') && /from ['"][^'"]*\/private\/[^'"]+['"]/.test(s.text)).map(s => s.file).sort()
  assert.deepEqual(importers, ['src/components/NotesModal.jsx'])
  assert.match(sources.find(s => s.file === 'src/components/NotesModal.jsx').text, /from '\.\.\/private\/PrivateNotesRow'/)
  // The row loads the rest only when tapped.
  assert.match(sources.find(s => s.file === 'src/private/PrivateNotesRow.jsx').text, /lazy\(\(\) => import\('\.\/PrivateNotes'\)\)/)
})

test('the private routes never answer 401, which the app would read as an expired device token', () => {
  const text = sources.find(s => s.file === 'server/privateRoutes.js').text.replace(/^\s*\/\/.*$/gm, '')
  assert.equal(/status\(401\)/.test(text), false)
})

test('the routes never bump the sync version, broadcast, or write the activity log', () => {
  for (const file of ['server/privateRoutes.js', 'server/privateStore.js', 'server/privateAccess.js', 'server/privateModel.js']) {
    const text = sources.find(s => s.file === file).text.replace(/^\s*\/\/.*$/gm, '')
    assert.equal(/bumpVersion|broadcast\(|activity|console\.log|aiComplete|fetch\(/.test(text), false, file)
  }
  // The pure rules stay pure: the browser shares this file.
  assert.equal(/^import /m.test(sources.find(s => s.file === 'server/privateModel.js').text), false)
})

test('the exported page escapes everything a card holds and carries nothing that loads or runs', async () => {
  const { buildExportHtml, exportMeta } = await import('../src/private/exportHtml.js')
  const nasty = '<script>alert(1)</script> & "quotes" \'single\''
  const data = {
    name: `Grid ${nasty}`, order_label: 'Age',
    sections: [
      { id: 'q3', name: `Third ${nasty}`, cards: [
        { title: `Title ${nasty}`, description: `Line one\n${nasty}`, order_text: '9–10', labels: [`tag ${nasty}`, 'plain'], notes: `Notes\r\n${nasty}` },
        { title: 'Bare', description: '', order_text: '', labels: [] },
      ] },
      { id: 'q1', name: 'Empty', cards: [] },
    ],
  }
  const html = buildExportHtml(data, { printedOn: '16 December 2026 <b>' })
  assert.equal(html.includes('<script'), false)
  assert.equal(/<(img|a|link|iframe|object|embed|form|input|svg|b)\b/i.test(html), false)
  assert.equal(/\b(src|href|on\w+)\s*=/i.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), false)
  assert.equal(html.split('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot; &#39;single&#39;').length - 1, 6)
  assert.ok(html.includes('Line one<br>&lt;script&gt;') && html.includes('Notes<br>&lt;script&gt;'))
  assert.ok(html.includes('<div class="m">age 9–10 · tag &lt;script&gt;'))
  assert.ok(html.includes('<h2>Empty</h2><p class="none">Nothing here.</p>'))
  assert.ok(html.includes('16 December 2026 &lt;b&gt;'))
  // The order field reads naturally, and is absent when the grid has none.
  assert.equal(exportMeta({ order_text: 'around 11', labels: ['x'] }, 'Age'), 'around 11 · x')
  assert.equal(exportMeta({ order_text: '', labels: [] }, 'Age'), '')
  // A card with no notes key (the default) prints no notes block.
  assert.equal(buildExportHtml({ name: 'g', order_label: '', sections: [{ id: 'q3', name: 's', cards: [{ title: 't', description: '', order_text: '', labels: [] }] }] }).includes('class="n"'), false)
  // Pure: the page builder imports nothing.
  assert.equal(/^import /m.test(readFileSync(path.join(root, 'src/private/exportHtml.js'), 'utf8')), false)
})

test('the phone keeps the key behind Face ID, in a Keychain item nothing else can read', () => {
  const swift = sources.find(s => s.file === 'ios/App/App/BoomerangNative.swift').text
  const store = swift.slice(swift.indexOf('private enum PrivateKeyStore'))
  assert.ok(store.length > 200)
  const code = store.replace(/^\s*\/\/.*$/gm, '')
  // Face ID or the passcode for every read, this phone only, gone if the passcode is.
  assert.match(code, /SecAccessControlCreateWithFlags\(\s*nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, \.userPresence, nil\)/)
  // No access group named: the item stays in the app's own group, out of reach
  // of the widget, the watch and the share extension. BoomKeychain is the
  // shared one, so the key must never go through it.
  assert.equal(/kSecAttrAccessGroup|BoomKeychain|UserDefaults|kSecAttrSynchronizable/.test(code), false)
  // The check that runs on every Notebook open must not be able to prompt.
  assert.match(/static func exists\(\)[\s\S]*?\n {4}\}/.exec(code)[0], /interactionNotAllowed = true/)
  assert.equal(/kSecReturnData/.test(/static func exists\(\)[\s\S]*?\n {4}\}/.exec(code)[0]), false)
  // Nothing in the native file prints or logs around the key.
  const mine = swift.slice(swift.indexOf('// MARK: - Private notes')).replace(/^\s*\/\/.*$/gm, '')
  assert.equal(/\bprint\(|NSLog|os_log|Logger\(|CAPLog/.test(mine), false)
  // iOS kills the app at the first Face ID prompt without this.
  assert.match(sources.length && readFileSync(path.join(root, 'ios/App/App/Info.plist'), 'utf8'), /<key>NSFaceIDUsageDescription<\/key>/)
})

test('every native call the screens make exists on the plugin, and the plugin declares what it implements', () => {
  const swift = sources.find(s => s.file === 'ios/App/App/BoomerangNative.swift').text
  const declared = [...swift.matchAll(/CAPPluginMethod\(name: "(private\w+)"/g)].map(m => m[1]).sort()
  const implemented = [...swift.matchAll(/@objc func (private\w+)\(_ call: CAPPluginCall\)/g)].map(m => m[1]).sort()
  assert.deepEqual(declared, implemented)
  const called = [...new Set(sources.filter(s => s.file.startsWith('src/private/')).flatMap(s => [...s.text.matchAll(/BoomerangNative\.(private\w+)\(/g)].map(m => m[1])))].sort()
  assert.ok(called.length >= 4)
  for (const name of called) assert.ok(declared.includes(name), `${name} is called by the screens and missing from the plugin`)
  // The lock signal the screens listen for is the one the shell sends.
  assert.match(swift, /notifyListeners\("privateLock"/)
  assert.match(sources.find(s => s.file === 'src/private/privateNative.js').text, /addListener\('privateLock'/)
})

test('Quokka is told the surface exists and that it cannot reach it', () => {
  const text = sources.find(s => s.file === 'server/server.js').text
  assert.match(text, /\*\*private notes\*\*, which open only on the user's iPhone behind Face ID\. You have no tool that reads or writes them/)
  const tools = sources.filter(s => /^server\/adviserTools/.test(s.file))
  assert.ok(tools.length > 0)
  for (const s of tools) assert.equal(/private[_ ]?note/i.test(s.text), false, s.file)
})

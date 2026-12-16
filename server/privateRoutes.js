// Private notes: the routes (BOOM-66). Spec: wiki/Private-Notes.md.
//
// Two doors. The ordinary gate (authGate) still stands in front of all of
// this, and then every data route ALSO wants the pass in `x-private-pass`.
// A session, a device token, the API token or the widget token alone gets
// 423 `locked` from every route that returns or changes a note.
//
// These routes never answer 401 themselves. The app's fetch layer reads a 401
// as "the device token expired" and spends a refresh-token rotation retrying;
// a locked note is not that. Locked is 423, a wrong password or key is 403.
//
// Rules that hold for every handler here:
//   - `Cache-Control: no-store` on every response.
//   - Never bumpVersion(), never broadcast(), never the activity log.
//   - Never log a title, a body, a key or a pass. Log the route and an error
//     class, nothing a reader could learn a note from.
import { createPrivateStore } from './privateStore.js'
import { createPrivateAccess } from './privateAccess.js'
import { cleanCardInput, cleanNoteName, normalizeConfig, defaultGridConfig, visibleQuadrants, buildExport, QUADRANT_IDS } from './privateModel.js'

const list = (v) => String(v || '').split(',').map(s => s.trim()).filter(id => QUADRANT_IDS.includes(id))

export function registerPrivateRoutes(app, {
  store,
  access,
  isAuthEnabled,
  verifyPassword,
  enrollLimiter,
  unlockLimiter,
  allowReenroll = () => process.env.PRIVATE_NOTES_ALLOW_REENROLL === '1',
  log = console,
}) {
  app.use('/api/private', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  const guard = (name, fn) => (req, res) => {
    try { return fn(req, res) } catch (e) {
      log.error(`[private] ${name} failed: ${e?.name || 'Error'}`)
      return res.status(500).json({ error: 'failed' })
    }
  }

  // Says only whether setup has happened and whether it will want the
  // password. No names, no counts, nothing about what is inside.
  app.get('/api/private/status', guard('status', (req, res) => {
    res.json({ enrolled: access.isEnrolled(), password_required: isAuthEnabled() })
  }))

  // Setup, and the way back in on a new phone. With a password configured the
  // password is the proof, every time. Without one, the first phone wins and
  // replacing the key needs the current key (or the owner's env switch).
  app.post('/api/private/enroll', guard('enroll', (req, res) => {
    if (!enrollLimiter.allow()) return res.status(429).json({ error: 'slow_down' })
    if (isAuthEnabled()) {
      if (!verifyPassword(req.body?.password || '')) {
        log.warn(`[private] enroll refused from ${req.ip}`)
        return res.status(403).json({ error: 'wrong_password' })
      }
    } else if (access.isEnrolled() && !access.verifyKey(req.body?.key) && !allowReenroll()) {
      log.warn(`[private] re-enroll refused from ${req.ip}`)
      return res.status(409).json({ error: 'already_enrolled' })
    }
    res.json({ key: access.enroll() })
  }))

  app.post('/api/private/unlock', guard('unlock', (req, res) => {
    if (!unlockLimiter.allow()) return res.status(429).json({ error: 'slow_down' })
    const pass = access.unlock(req.body?.key)
    if (!pass) {
      log.warn(`[private] unlock refused from ${req.ip}`)
      return res.status(403).json({ error: 'wrong_key' })
    }
    res.json({ pass })
  }))

  // Locking never needs proof: the worst anyone can do with it is lock.
  app.post('/api/private/lock', guard('lock', (req, res) => {
    access.lock()
    res.json({ ok: true })
  }))

  // `x-private-then-lock: 1` ends the pass once this request has been
  // answered. It is how the phone saves and locks in one request as it goes to
  // the background, where a second request might never be sent.
  const requirePass = (req, res, next) => {
    if (!access.checkPass(req.get('x-private-pass'))) return res.status(423).json({ error: 'locked' })
    if (req.get('x-private-then-lock') === '1') res.on('finish', () => access.lock())
    return next()
  }
  app.use(['/api/private/notes', '/api/private/cards'], requirePass)

  app.get('/api/private/notes', guard('notes.list', (req, res) => {
    res.json({ notes: store.listNotes() })
  }))

  app.post('/api/private/notes', guard('notes.create', (req, res) => {
    const name = cleanNoteName(req.body?.name)
    if (!name) return res.status(400).json({ error: 'name_required' })
    res.status(201).json({ note: store.createNote({ name, config: normalizeConfig(req.body?.config, defaultGridConfig()) }) })
  }))

  // One note and its cards. Cards of a hidden quadrant are left out unless the
  // request names that quadrant in `open`; a card's long notes are left out of
  // every list (read one card to get them).
  app.get('/api/private/notes/:id', guard('notes.get', (req, res) => {
    const note = store.getNote(req.params.id)
    if (!note) return res.status(404).json({ error: 'not_found' })
    const open = visibleQuadrants(note.config, list(req.query.open))
    res.json({ note, open, cards: store.listCards(note.id, open) })
  }))

  app.patch('/api/private/notes/:id', guard('notes.update', (req, res) => {
    const body = req.body || {}
    const name = Object.prototype.hasOwnProperty.call(body, 'name') ? cleanNoteName(body.name) : ''
    if (Object.prototype.hasOwnProperty.call(body, 'name') && !name) return res.status(400).json({ error: 'name_required' })
    const note = store.updateNote(req.params.id, { name, config: body.config && typeof body.config === 'object' ? body.config : null })
    if (!note) return res.status(404).json({ error: 'not_found' })
    res.json({ note })
  }))

  app.delete('/api/private/notes/:id', guard('notes.delete', (req, res) => {
    if (!store.deleteNote(req.params.id)) return res.status(404).json({ error: 'not_found' })
    res.json({ ok: true })
  }))

  // The page to print. Only the quadrants named, notes only when asked.
  app.get('/api/private/notes/:id/export', guard('notes.export', (req, res) => {
    const note = store.getNote(req.params.id)
    if (!note) return res.status(404).json({ error: 'not_found' })
    const quadrants = list(req.query.quadrants)
    const includeNotes = req.query.include_notes === '1'
    const cards = store.listCards(note.id, quadrants, { withNotes: includeNotes })
    res.json({ name: note.name, order_label: note.config.order.enabled ? note.config.order.label : '', sections: buildExport(note.config, cards, { quadrants, includeNotes }) })
  }))

  app.post('/api/private/notes/:id/cards', guard('cards.create', (req, res) => {
    const note = store.getNote(req.params.id)
    if (!note) return res.status(404).json({ error: 'not_found' })
    const { value, error } = cleanCardInput(req.body, note.config)
    if (error) return res.status(400).json({ error })
    res.status(201).json({ card: store.createCard(note.id, value) })
  }))

  app.get('/api/private/cards/:id', guard('cards.get', (req, res) => {
    const card = store.getCard(req.params.id)
    if (!card) return res.status(404).json({ error: 'not_found' })
    res.json({ card })
  }))

  app.patch('/api/private/cards/:id', guard('cards.update', (req, res) => {
    const current = store.getCard(req.params.id)
    if (!current) return res.status(404).json({ error: 'not_found' })
    const note = store.getNote(current.note_id)
    const { value, error } = cleanCardInput(req.body, note.config, { partial: true })
    if (error) return res.status(400).json({ error })
    res.json({ card: store.updateCard(current.id, value) })
  }))

  app.delete('/api/private/cards/:id', guard('cards.delete', (req, res) => {
    if (!store.deleteCard(req.params.id)) return res.status(404).json({ error: 'not_found' })
    res.json({ ok: true })
  }))
}

// The one call server.js makes. It hands over the SQL handle and never holds
// the store or the pass itself, so no other route in that file can reach them.
export function mountPrivateNotes(app, { sql, isAuthEnabled, verifyPassword, createRateLimiter }) {
  const store = createPrivateStore(sql)
  const access = createPrivateAccess({ store })
  registerPrivateRoutes(app, {
    store, access, isAuthEnabled, verifyPassword,
    enrollLimiter: createRateLimiter({ limit: 5, windowMs: 60_000 }),
    unlockLimiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
  })
}

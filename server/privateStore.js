// Private notes: the only file that touches the private_* tables (BOOM-66).
// scripts/privateNotes.test.mjs fails the build if any other server or client
// module names those tables or imports this one, apart from the routes.
//
// Nothing here bumps the sync version, broadcasts, logs a title or writes the
// activity log. That silence is the feature.
import crypto from 'node:crypto'
import { normalizeConfig, defaultGridConfig, byPosition } from './privateModel.js'

const parse = (s, fallback) => { try { return JSON.parse(s) } catch { return fallback } }

// `sql` is the narrow handle db.js exports: { all(sql, params), run(sql, params), persist() }.
export function createPrivateStore(sql, { now = () => new Date().toISOString(), newId = () => crypto.randomUUID() } = {}) {
  const noteFromRow = (r) => ({
    id: r.id,
    template: r.template,
    name: r.name,
    config: normalizeConfig(parse(r.config_json, {})),
    position: r.position,
    created_at: r.created_at,
    updated_at: r.updated_at,
  })
  const cardFromRow = (r, { withNotes = false } = {}) => ({
    id: r.id,
    note_id: r.note_id,
    quadrant_id: r.quadrant_id,
    title: r.title,
    description: r.description,
    ...(withNotes ? { notes: r.notes } : { has_notes: Boolean(r.notes) }),
    labels: parse(r.labels_json, []),
    order_text: r.order_text,
    order_sort: r.order_sort,
    position: r.position,
    created_at: r.created_at,
    updated_at: r.updated_at,
  })

  return {
    getMeta(key) {
      const row = sql.all('SELECT value FROM private_meta WHERE key = ?', [key])[0]
      return row ? parse(row.value, null) : null
    },
    setMeta(key, value) {
      sql.run('INSERT INTO private_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)])
      sql.persist()
    },

    listNotes() {
      return sql.all('SELECT * FROM private_notes ORDER BY position, created_at').map(noteFromRow)
    },
    getNote(id) {
      const row = sql.all('SELECT * FROM private_notes WHERE id = ?', [id])[0]
      return row ? noteFromRow(row) : null
    },
    createNote({ name, config }) {
      const at = now()
      const id = newId()
      const top = sql.all('SELECT MAX(position) AS p FROM private_notes')[0]?.p
      sql.run('INSERT INTO private_notes (id, template, name, config_json, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, 'grid', name, JSON.stringify(normalizeConfig(config, defaultGridConfig())), (top ?? 0) + 1, at, at])
      sql.persist()
      return this.getNote(id)
    },
    updateNote(id, { name, config }) {
      const current = this.getNote(id)
      if (!current) return null
      const nextName = name || current.name
      const nextConfig = config ? normalizeConfig(config, current.config) : current.config
      sql.run('UPDATE private_notes SET name = ?, config_json = ?, updated_at = ? WHERE id = ?', [nextName, JSON.stringify(nextConfig), now(), id])
      // A label removed from the set comes off every card that carried it.
      if (config) {
        const known = new Set(nextConfig.labels.map(l => l.id))
        for (const r of sql.all('SELECT id, labels_json FROM private_cards WHERE note_id = ?', [id])) {
          const had = parse(r.labels_json, [])
          const kept = had.filter(l => known.has(l))
          if (kept.length !== had.length) sql.run('UPDATE private_cards SET labels_json = ? WHERE id = ?', [JSON.stringify(kept), r.id])
        }
      }
      sql.persist()
      return this.getNote(id)
    },
    deleteNote(id) {
      if (!this.getNote(id)) return false
      sql.run('DELETE FROM private_cards WHERE note_id = ?', [id])
      sql.run('DELETE FROM private_notes WHERE id = ?', [id])
      sql.persist()
      return true
    },

    // Cards of the given quadrants only. The caller decides which quadrants are
    // open; a closed quadrant's rows are never read out of the table at all.
    listCards(noteId, quadrantIds, { withNotes = false } = {}) {
      if (!quadrantIds.length) return []
      const marks = quadrantIds.map(() => '?').join(',')
      return sql.all(`SELECT * FROM private_cards WHERE note_id = ? AND quadrant_id IN (${marks})`, [noteId, ...quadrantIds])
        .map(r => cardFromRow(r, { withNotes })).sort(byPosition)
    },
    getCard(id) {
      const row = sql.all('SELECT * FROM private_cards WHERE id = ?', [id])[0]
      return row ? cardFromRow(row, { withNotes: true }) : null
    },
    createCard(noteId, card) {
      const at = now()
      const id = newId()
      const top = sql.all('SELECT MAX(position) AS p FROM private_cards WHERE note_id = ? AND quadrant_id = ?', [noteId, card.quadrant_id])[0]?.p
      sql.run(`INSERT INTO private_cards (id, note_id, quadrant_id, title, description, notes, labels_json, order_text, order_sort, position, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, noteId, card.quadrant_id, card.title, card.description, card.notes, JSON.stringify(card.labels), card.order_text, card.order_sort, card.position ?? (top ?? 0) + 1, at, at])
      sql.persist()
      return this.getCard(id)
    },
    updateCard(id, patch) {
      const current = this.getCard(id)
      if (!current) return null
      const next = { ...current, ...patch }
      // Moved to another quadrant without a stated position: it goes to the end.
      if (patch.quadrant_id && patch.quadrant_id !== current.quadrant_id && patch.position == null) {
        const top = sql.all('SELECT MAX(position) AS p FROM private_cards WHERE note_id = ? AND quadrant_id = ?', [current.note_id, patch.quadrant_id])[0]?.p
        next.position = (top ?? 0) + 1
      }
      sql.run(`UPDATE private_cards SET quadrant_id = ?, title = ?, description = ?, notes = ?, labels_json = ?, order_text = ?, order_sort = ?, position = ?, updated_at = ? WHERE id = ?`,
        [next.quadrant_id, next.title, next.description, next.notes, JSON.stringify(next.labels), next.order_text, next.order_sort, next.position, now(), id])
      sql.persist()
      return this.getCard(id)
    },
    deleteCard(id) {
      if (!this.getCard(id)) return false
      sql.run('DELETE FROM private_cards WHERE id = ?', [id])
      sql.persist()
      return true
    },
  }
}

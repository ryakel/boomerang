// Private notes: the pure rules (BOOM-66). No Node, database or network
// imports, so the browser can share this file the way it shares
// captureAuthority.js. Everything here takes plain objects and returns plain
// objects; the store and the routes do the rest.

export const QUADRANT_IDS = ['q1', 'q2', 'q3', 'q4']

export const LIMITS = {
  name: 80,
  quadrantName: 40,
  title: 200,
  description: 2000,
  notes: 50000,
  orderText: 40,
  orderLabel: 24,
  labelName: 32,
  labels: 40,
  labelsPerCard: 12,
}

// Dot colours are names, never hex: the screen maps them to palette tokens.
export const LABEL_COLORS = ['ember', 'sage', 'sky', 'plum', 'sand', 'slate']

const str = (v, max) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim().slice(0, max)
const line = (v, max) => str(v, max).replace(/\s*\n\s*/g, ' ')

// The grid a new note starts from. Neutral names on purpose; every one of them
// is renameable. q4 starts hidden-until-tapped and q2 takes a general add.
export function defaultGridConfig() {
  return {
    quadrants: [
      { id: 'q1', name: 'For now', hidden: false },
      { id: 'q2', name: 'For later', hidden: false },
      { id: 'q3', name: 'For sharing', hidden: false },
      { id: 'q4', name: 'For never', hidden: true },
    ],
    default_quadrant: 'q2',
    order: { enabled: false, label: 'Order' },
    labels: [],
  }
}

// Whatever arrives, a config that leaves here has exactly four quadrants with
// the four fixed ids, a default quadrant that exists, and a deduplicated label
// set. `base` supplies anything the input leaves out (a partial update).
export function normalizeConfig(input, base = defaultGridConfig()) {
  const src = input && typeof input === 'object' ? input : {}
  const byId = new Map((Array.isArray(src.quadrants) ? src.quadrants : []).filter(q => q && typeof q === 'object').map(q => [q.id, q]))
  const quadrants = QUADRANT_IDS.map((id, i) => {
    const given = byId.get(id) || {}
    const prior = base.quadrants[i]
    return {
      id,
      name: line(given.name, LIMITS.quadrantName) || prior.name,
      hidden: typeof given.hidden === 'boolean' ? given.hidden : prior.hidden,
    }
  })
  const default_quadrant = QUADRANT_IDS.includes(src.default_quadrant) ? src.default_quadrant : base.default_quadrant
  const o = src.order && typeof src.order === 'object' ? src.order : {}
  const order = {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : base.order.enabled,
    label: line(o.label, LIMITS.orderLabel) || base.order.label,
  }
  let labels = base.labels
  if (Array.isArray(src.labels)) {
    const seen = new Set()
    labels = []
    for (const l of src.labels) {
      if (!l || typeof l !== 'object') continue
      const id = line(l.id, 64)
      const name = line(l.name, LIMITS.labelName)
      if (!id || !name || seen.has(id)) continue
      seen.add(id)
      labels.push({ id, name, color: LABEL_COLORS.includes(l.color) ? l.color : LABEL_COLORS[labels.length % LABEL_COLORS.length] })
      if (labels.length >= LIMITS.labels) break
    }
  }
  return { quadrants, default_quadrant, order, labels }
}

// "7", "7–9", "around 10", "2019" → the first number in the text, which is
// what the list sorts on. No number sorts last (null).
export function orderSortValue(text) {
  const m = /\d+(?:\.\d+)?/.exec(typeof text === 'string' ? text : '')
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

// A card as it may be written. `partial` is a PATCH: only the keys present are
// returned, so an absent field is never overwritten with a blank.
export function cleanCardInput(input, config, { partial = false } = {}) {
  const src = input && typeof input === 'object' ? input : {}
  const out = {}
  const has = (k) => Object.prototype.hasOwnProperty.call(src, k)
  if (has('title') || !partial) {
    const title = line(src.title, LIMITS.title)
    if (!title) return { error: 'title_required' }
    out.title = title
  }
  if (has('quadrant_id') || !partial) {
    if (has('quadrant_id') && !QUADRANT_IDS.includes(src.quadrant_id)) return { error: 'unknown_quadrant' }
    out.quadrant_id = has('quadrant_id') ? src.quadrant_id : config.default_quadrant
  }
  if (has('description') || !partial) out.description = str(src.description, LIMITS.description)
  if (has('notes') || !partial) out.notes = str(src.notes, LIMITS.notes)
  if (has('order_text') || !partial) {
    out.order_text = line(src.order_text, LIMITS.orderText)
    out.order_sort = orderSortValue(out.order_text)
  }
  if (has('labels') || !partial) {
    const known = new Set(config.labels.map(l => l.id))
    const ids = Array.isArray(src.labels) ? src.labels : []
    out.labels = [...new Set(ids.filter(id => typeof id === 'string' && known.has(id)))].slice(0, LIMITS.labelsPerCard)
  }
  if (has('position') && Number.isFinite(src.position)) out.position = src.position
  return { value: out }
}

export function cleanNoteName(v) {
  return line(v, LIMITS.name)
}

// Which quadrants' cards may leave the server on this request. A hidden
// quadrant is closed unless the caller names it as open; a filter never opens
// one, because the caller's `open` list is the only thing that does.
export function visibleQuadrants(config, open = []) {
  const opened = new Set(open)
  return config.quadrants.filter(q => !q.hidden || opened.has(q.id)).map(q => q.id)
}

// The list order inside a quadrant: hand-set position, then oldest first.
export function byPosition(a, b) {
  return (a.position - b.position) || String(a.created_at).localeCompare(String(b.created_at))
}

// Export order: by the order field's first number, blanks last, ties by title.
export function byOrderField(a, b) {
  const an = a.order_sort, bn = b.order_sort
  if (an == null && bn == null) return a.title.localeCompare(b.title)
  if (an == null) return 1
  if (bn == null) return -1
  return (an - bn) || a.title.localeCompare(b.title)
}

// What goes on the printed page. Notes stay out unless asked for, and only the
// named quadrants are included (the default is the caller's choice, not ours).
export function buildExport(config, cards, { quadrants = [], includeNotes = false } = {}) {
  const want = new Set(quadrants.filter(id => QUADRANT_IDS.includes(id)))
  const labelName = new Map(config.labels.map(l => [l.id, l.name]))
  return config.quadrants.filter(q => want.has(q.id)).map(q => ({
    id: q.id,
    name: q.name,
    cards: cards.filter(c => c.quadrant_id === q.id).sort(byOrderField).map(c => ({
      title: c.title,
      description: c.description || '',
      order_text: config.order.enabled ? (c.order_text || '') : '',
      labels: (c.labels || []).map(id => labelName.get(id)).filter(Boolean),
      ...(includeNotes ? { notes: c.notes || '' } : {}),
    })),
  }))
}

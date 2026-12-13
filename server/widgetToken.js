import crypto from 'node:crypto'

// The Today widget's own credential (BOOM-64). The widget refreshes on its own
// schedule, hours after the app was last open, when the WebView's hourly
// device token has long expired, and native code must never refresh that pair
// (CLAUDE.md, Auth). So the widget gets a separate token that can do ONE thing:
// read GET /api/widget/today. It can't write, can't read anything else, and
// minting a new one replaces the old.
//
// Stored hashed (sha256), like every other secret here; the plain token lives
// only in the phone's shared Keychain.
const KEY = 'widget_token'
const PREFIX = 'bwt_'
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex')

export function createWidgetTokens({ getData, setData, now = () => Date.now() }) {
  return {
    mint() {
      const token = PREFIX + crypto.randomBytes(32).toString('hex')
      setData(KEY, { hash: hash(token), created_at: new Date(now()).toISOString() })
      return token
    },
    verify(token) {
      if (typeof token !== 'string' || !token.startsWith(PREFIX)) return false
      const stored = getData(KEY)
      if (!stored?.hash) return false
      const a = Buffer.from(hash(token), 'hex')
      const b = Buffer.from(stored.hash, 'hex')
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    },
  }
}

// Private notes: the key and the pass (BOOM-66).
//
// The KEY (`bpk_…`) is minted once, at setup, and kept by the phone in a
// Keychain item that only Face ID or the passcode releases. The server stores
// its sha256 and nothing else.
//
// The PASS (`bpp_…`) is what an unlock trades the key for. It lives in this
// process's memory and nowhere else: never in the database, never on disk, so
// a restart or redeploy locks private notes by construction. One pass at a
// time; a new unlock replaces the old one. It dies when idle, at a hard cap,
// and the moment the phone says lock.
import crypto from 'node:crypto'

const KEY_PREFIX = 'bpk_'
const PASS_PREFIX = 'bpp_'
const META_KEY = 'key'

export const PASS_IDLE_MS = 15 * 60 * 1000
export const PASS_MAX_MS = 8 * 60 * 60 * 1000

const sha = (t) => crypto.createHash('sha256').update(t).digest()
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b)

export function createPrivateAccess({ store, now = () => Date.now(), idleMs = PASS_IDLE_MS, maxMs = PASS_MAX_MS }) {
  let pass = null // { hash: Buffer, issuedAt, lastUsedAt }

  const storedKey = () => store.getMeta(META_KEY)

  return {
    isEnrolled() {
      return Boolean(storedKey()?.hash)
    },
    // Mints a new key and replaces any old one. Any live pass dies with the
    // old key. The caller has already decided this is allowed.
    enroll() {
      const key = KEY_PREFIX + crypto.randomBytes(32).toString('hex')
      store.setMeta(META_KEY, { hash: sha(key).toString('hex'), created_at: new Date(now()).toISOString() })
      pass = null
      return key
    },
    verifyKey(key) {
      if (typeof key !== 'string' || !key.startsWith(KEY_PREFIX)) return false
      const stored = storedKey()
      if (!stored?.hash) return false
      return same(sha(key), Buffer.from(stored.hash, 'hex'))
    },
    // Key in, pass out. Null on a wrong key.
    unlock(key) {
      if (!this.verifyKey(key)) return null
      const token = PASS_PREFIX + crypto.randomBytes(32).toString('hex')
      const at = now()
      pass = { hash: sha(token), issuedAt: at, lastUsedAt: at }
      return token
    },
    // True while the pass is the live one and neither clock has run out.
    // A good check slides the idle clock; the hard cap never moves.
    checkPass(token) {
      if (!pass || typeof token !== 'string' || !token.startsWith(PASS_PREFIX)) return false
      const at = now()
      if (at - pass.lastUsedAt > idleMs || at - pass.issuedAt > maxMs) { pass = null; return false }
      if (!same(sha(token), pass.hash)) return false
      pass.lastUsedAt = at
      return true
    },
    lock() {
      pass = null
    },
  }
}

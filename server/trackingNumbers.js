// Tracking numbers in email, and how sure we are of each one (BOOM-94).
//
// PURE: no database, no network, no clock. scripts/trackingNumbers.test.mjs
// drives it.
//
// The owner's rule: a shipping email with a tracking number is added, not
// asked about. That is only safe for a number we can be SURE of, because a
// live package is polled against a carrier quota and a long order number looks
// just like a tracking number. A number is sure when the email reads like a
// shipping notice AND either the number passes its carrier's own check digit
// or the carrier is named right beside it. Anything else still waits in review.

// Strip the USPS 420+ZIP routing prefix: store only the tracking number.
export function normalizeTrackingNumber(num) {
  const match = String(num).match(/^420\d{5,9}(9[2345]\d{20,26})$/)
  return match ? match[1] : num
}

// USPS barcode numbers end in a mod-10 check digit: from the right, the other
// digits weigh 3, 1, 3, 1…
export function uspsCheckOk(num) {
  const s = String(num)
  if (!/^\d{20,30}$/.test(s)) return false
  let sum = 0
  for (let i = s.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += Number(s[i]) * w
  return (10 - (sum % 10)) % 10 === Number(s[s.length - 1])
}

// UPS 1Z numbers: the 15 characters after "1Z" (letters count as
// (code - 63) % 10) summed with even positions doubled, mod 10.
export function upsCheckOk(num) {
  const s = String(num).toUpperCase()
  if (!/^1Z[A-Z0-9]{16}$/.test(s)) return false
  const val = (c) => (/\d/.test(c) ? Number(c) : (c.charCodeAt(0) - 63) % 10)
  let sum = 0
  for (let i = 0; i < 15; i++) sum += val(s[2 + i]) * (i % 2 === 0 ? 1 : 2)
  const check = (10 - (sum % 10)) % 10
  return /\d/.test(s[17]) && check === Number(s[17])
}

// International post (S10): two letters, eight digits, a check digit, "US".
export function s10CheckOk(num) {
  const m = String(num).toUpperCase().match(/^[A-Z]{2}(\d{8})(\d)US$/)
  if (!m) return false
  const weights = [8, 6, 4, 2, 3, 5, 9, 7]
  const sum = [...m[1]].reduce((a, d, i) => a + Number(d) * weights[i], 0)
  let check = 11 - (sum % 11)
  if (check === 10) check = 0
  if (check === 11) check = 5
  return check === Number(m[2])
}

const TRACKING_PATTERNS = [
  // USPS, with an optional 420+ZIP prefix
  { carrier: 'usps', regex: /\b(420\d{5,9})?(9[2345]\d{20,26})\b/g, check: uspsCheckOk },
  { carrier: 'usps', regex: /\b([A-Z]{2}\d{9}US)\b/g, check: s10CheckOk },
  // UPS
  { carrier: 'ups', regex: /\b(1Z[A-Z0-9]{16})\b/gi, check: upsCheckOk },
  // FedEx: 12, 15, 20 or 22 digits. Bare digits, so the short ones need a
  // shipping email around them, and none is sure without FedEx named nearby.
  { carrier: 'fedex', regex: /\b(\d{12})\b/g, requiresContext: true, named: /fedex|federal express/i },
  { carrier: 'fedex', regex: /\b(\d{15})\b/g, requiresContext: true, named: /fedex|federal express/i },
  { carrier: 'fedex', regex: /\b(\d{20})\b/g, named: /fedex|federal express/i },
  { carrier: 'fedex', regex: /\b(\d{22})\b/g, named: /fedex|federal express/i },
  // Amazon: the prefix is its own proof
  { carrier: 'amazon', regex: /\b(TBA\d{12,})\b/gi, check: () => true },
  // DHL
  { carrier: 'dhl', regex: /\b([A-Z]{3}\d{7,})\b/g, requiresContext: true, named: /\bdhl\b/i },
]

const SHIPPING_KEYWORDS = /(?:shipped|tracking|shipment|on its way|on the way|out for delivery|in transit|carrier|delivered|track your|track package|order.*shipped)/i

export function readsLikeShipping(text) {
  return SHIPPING_KEYWORDS.test(String(text || ''))
}

// How far back from a number its carrier's name still counts as "beside it".
const NAMED_WITHIN = 80

/**
 * Every tracking number in an email, each with `sure`: true when it can be
 * added without asking.
 */
export function extractTrackingNumbers(subject, body) {
  const text = `${subject || ''} ${body || ''}`
  const hasShippingContext = readsLikeShipping(text)
  const found = []
  const seen = new Set()

  for (const { carrier, regex, requiresContext, check, named } of TRACKING_PATTERNS) {
    if (requiresContext && !hasShippingContext) continue
    const re = new RegExp(regex.source, regex.flags)
    let match
    while ((match = re.exec(text)) !== null) {
      // The last captured group is the number itself.
      const num = match[match.length - 1] || match[0]
      const cleaned = normalizeTrackingNumber(num.trim())
      if (seen.has(cleaned)) continue
      seen.add(cleaned)
      const before = text.slice(Math.max(0, match.index - NAMED_WITHIN), match.index)
      const proven = check ? check(cleaned) : !!named && named.test(before)
      found.push({ tracking_number: cleaned, carrier, sure: hasShippingContext && proven })
    }
  }
  return found
}

// A sender that says nothing about what is in the box.
const GENERIC_SENDER = /^(ups|usps|fedex|dhl|united states postal|shipping|shipment|orders?|order (update|status)|customer (service|care|support)|support|info|no-?reply|notifications?|tracking|delivery|auto-?confirm)\b/i

/**
 * A name for the package. The shop that sent the email says more than the
 * subject does ("A shipment from order #1234 is on the way"), so it leads; a
 * quoted item name in the subject is added when there is one. A carrier's own
 * notice falls back to its subject.
 */
export function guessPackageLabel(subject, from) {
  const fromName = String(from || '').replace(/<[^>]+>/, '').replace(/"/g, '').trim()
  const subj = String(subject || '')
  const quoted = subj.match(/["“]([^"”]{3,60})["”]/)
  const shop = fromName && !fromName.includes('@') && !GENERIC_SENDER.test(fromName) ? fromName : ''
  if (shop) return quoted ? `${shop}: ${quoted[1]}`.slice(0, 80) : shop.slice(0, 80)

  // A carrier's own notice: its subject, as written, says the most.
  const cleanSubject = subj.replace(/^((re|fwd|fw):\s*)+/i, '').trim()
  if (cleanSubject.length > 3) return cleanSubject.slice(0, 80)
  return fromName || 'Package'
}

/**
 * The Gmail search for shipping notices in the tabs the main scan skips.
 * Gmail files them under Updates, which the main scan leaves out because the
 * rest of that tab is receipts and noise. The words keep the result small
 * enough to read in one page; the tracking-number check does the real work.
 */
export function shipmentNoticeQuery(daysBack) {
  const days = Math.max(1, Math.floor(Number(daysBack) || 1))
  return `newer_than:${days}d {category:updates category:promotions category:forums category:social} `
    + '{tracking shipped shipment "on its way" "on the way" "out for delivery"}'
}

/**
 * What to do with one tracking number found in a shipping notice from those
 * tabs: 'add' it, hold it for 'review', or 'ignore' it. An unsure number is
 * only worth a review row when the SUBJECT itself reads like a shipping
 * notice; that tab is full of long numbers that are nothing of the kind.
 */
export function shipmentNoticeVerdict(found, subject) {
  if (found?.sure) return 'add'
  return readsLikeShipping(subject) ? 'review' : 'ignore'
}

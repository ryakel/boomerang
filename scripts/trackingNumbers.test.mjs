// A shipping email's tracking number becomes a package without being asked
// (BOOM-94). The owner's example was a retailer's notice that the scan never
// read: Gmail files those under Updates, and the scan skipped that tab. The
// first half pins the rules; the second drives the real scan against a real
// database with a stand-in for Gmail, in the shape that failed: nothing new in
// the primary tab, one shipping notice in Updates.
//
// Every number here is made up to pass its carrier's check, not a real parcel.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  uspsCheckOk, upsCheckOk, s10CheckOk, extractTrackingNumbers, guessPackageLabel,
  shipmentNoticeQuery, shipmentNoticeVerdict, normalizeTrackingNumber,
} from '../server/trackingNumbers.js'

const USPS22 = '9400111899223197428497'
const USPS26 = '92001901112223334445556660'
const UPS = '1Z999AA10123456784'
const S10 = 'RA123456785US'
const NOTICE = 'A shipment from order #A1001 is on the way'

test('each carrier check accepts a good number and refuses one digit off', () => {
  assert.ok(uspsCheckOk(USPS22)); assert.ok(uspsCheckOk(USPS26))
  assert.equal(uspsCheckOk(USPS22.slice(0, -1) + '8'), false)
  assert.ok(upsCheckOk(UPS)); assert.equal(upsCheckOk('1Z999AA10123456785'), false)
  assert.ok(s10CheckOk(S10)); assert.equal(s10CheckOk('RA123456786US'), false)
  assert.equal(uspsCheckOk('not a number'), false)
})

test('a shipping notice with a checked number is sure, and is added', () => {
  const found = extractTrackingNumbers(NOTICE, `Track your shipment. USPS tracking number: ${USPS26}`)
  assert.deepEqual(found, [{ tracking_number: USPS26, carrier: 'usps', sure: true }])
  assert.equal(shipmentNoticeVerdict(found[0], NOTICE), 'add')
})

test('the same number in an email that is not about shipping is not sure', () => {
  const [hit] = extractTrackingNumbers('Your statement', `Reference ${USPS22} for your records`)
  assert.equal(hit.sure, false)
  assert.equal(shipmentNoticeVerdict(hit, 'Your statement'), 'ignore')
})

test('a number that fails its check is never sure', () => {
  const bad = USPS22.slice(0, -1) + '8'
  const [hit] = extractTrackingNumbers(NOTICE, `Tracking number: ${bad}`)
  assert.equal(hit.sure, false)
  assert.equal(shipmentNoticeVerdict(hit, NOTICE), 'review', 'a real shipping notice still gets a review row')
})

test('bare digits are sure only with the carrier named beside them', () => {
  const named = extractTrackingNumbers('Your order has shipped', 'FedEx tracking number: 123456789012')
  assert.deepEqual(named.map(f => [f.carrier, f.sure]), [['fedex', true]])
  const bare = extractTrackingNumbers('Your order has shipped', 'Order 123456789012 has shipped')
  assert.deepEqual(bare.map(f => [f.carrier, f.sure]), [['fedex', false]])
})

test('a UPS number, an Amazon number and the 420 prefix are handled', () => {
  const found = extractTrackingNumbers('Shipped', `UPS ${UPS} and TBA123456789012 and 42090210${USPS22}`)
  assert.deepEqual(found.map(f => f.tracking_number).sort(), [UPS, 'TBA123456789012', USPS22].sort())
  assert.ok(found.every(f => f.sure))
  assert.equal(normalizeTrackingNumber(`42090210${USPS22}`), USPS22)
})

test('the package is named after the shop, not the subject', () => {
  assert.equal(guessPackageLabel(NOTICE, 'Corner Shop <hello@example.com>'), 'Corner Shop')
  assert.equal(guessPackageLabel('Shipped: "Desk lamp, brass"', '"Big Store" <ship@example.com>'), 'Big Store: Desk lamp, brass')
  assert.equal(guessPackageLabel('Your package is out for delivery today', 'USPS Informed Delivery <x@example.com>'), 'Your package is out for delivery today')
  assert.equal(guessPackageLabel('', ''), 'Package')
})

test('the search reads the tabs the main scan skips, for shipping words only', () => {
  const q = shipmentNoticeQuery(1)
  assert.match(q, /newer_than:1d/)
  assert.match(q, /category:updates/)
  assert.match(q, /tracking/)
  assert.match(shipmentNoticeQuery('nonsense'), /newer_than:1d/)
})

// ── The real scan ──────────────────────────────────────────────────────────
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url')
const mail = (id, subject, from, body) => ({
  id, threadId: id,
  payload: { headers: [{ name: 'Subject', value: subject }, { name: 'From', value: from }], mimeType: 'text/plain', body: { data: b64(body) } },
})
const UPDATES = {
  ship1: mail('ship1', NOTICE, 'Corner Shop <hello@example.com>', `Your order is on the way. USPS tracking number: ${USPS26}`),
  bank1: mail('bank1', 'Your statement is ready', 'A Bank <no-reply@example.com>', `Tracking reference 123456789012345 for your shipment of documents`),
  fedex1: mail('fedex1', 'Your order has shipped', 'Other Shop <x@example.com>', 'It is on the way. Number 777788889999'),
}

let dir, db, gmail, realFetch
const calls = []
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'boom-track-'))
  db = await import('../server/db.js')
  await db.initDb(join(dir, 't.db'))
  db.setData('gmail_tokens', { refresh_token: 'r', access_token: 'a', expiry_date: Date.now() + 3600000 })
  gmail = await import('../server/gmailSync.js')
  gmail.initGmailSync({ clientId: 'c', clientSecret: 's', anthropicKey: null, broadcast: () => {} })
  realFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const u = new URL(String(url))
    calls.push(u.pathname + u.search)
    const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) })
    if (u.pathname.endsWith('/messages')) {
      const q = u.searchParams.get('q') || ''
      // The primary tab has nothing new: the case where the old scan returned early.
      return json(q.includes('-category:updates') ? { messages: [] } : { messages: Object.keys(UPDATES).map(id => ({ id })) })
    }
    const id = u.pathname.split('/').pop()
    return json(UPDATES[id])
  }
})
after(() => {
  globalThis.fetch = realFetch
  try { db.flushNow() } catch { /* nothing pending */ }
  rmSync(dir, { recursive: true, force: true })
})

test('a shipping notice under Updates is added with no review, even when the primary tab is empty', async () => {
  const out = await gmail.syncGmail(1)
  const pkgs = db.getAllPackages()
  const mine = pkgs.find(p => p.tracking_number === USPS26)
  assert.ok(mine, 'the package exists')
  assert.equal(!!mine.gmail_pending, false, 'and is not waiting for a tap')
  assert.equal(mine.label, 'Corner Shop')
  assert.equal(mine.carrier, 'usps')
  assert.equal(out.packages, 2)
})

test('a long number in a mail that is not a shipping notice makes nothing; an unsure one waits in review', () => {
  const pkgs = db.getAllPackages()
  assert.equal(pkgs.some(p => p.tracking_number === '123456789012345'), false)
  const unsure = pkgs.find(p => p.tracking_number === '777788889999')
  assert.ok(unsure); assert.equal(!!unsure.gmail_pending, true)
  assert.equal(pkgs.length, 2)
})

test('a second scan reads nothing twice and adds nothing twice', async () => {
  calls.length = 0
  const out = await gmail.syncGmail(1)
  assert.equal(out.packages, 0)
  assert.equal(calls.filter(c => /\/messages\/[a-z0-9]+/.test(c)).length, 0, 'no message is fetched again')
  assert.equal(db.getAllPackages().length, 2)
})

test('a later email about a package already tracked does not send it back to review', async () => {
  UPDATES.ship2 = mail('ship2', 'Your package is out for delivery', 'Corner Shop <hello@example.com>', `Out for delivery. USPS tracking number: ${USPS26}`)
  await gmail.syncGmail(1)
  const mine = db.getAllPackages().filter(p => p.tracking_number === USPS26)
  assert.equal(mine.length, 1)
  assert.equal(!!mine[0].gmail_pending, false)
})

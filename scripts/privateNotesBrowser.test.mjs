/* global window, document, indexedDB, caches */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import express from 'express'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPrivateStore } from '../server/privateStore.js'
import { createPrivateAccess } from '../server/privateAccess.js'
import { registerPrivateRoutes } from '../server/privateRoutes.js'
import { createRateLimiter } from '../server/capture.js'

// Private notes (BOOM-68) in a real browser: the real screens, the real routes
// on a real database, and a stand-in for the phone's Keychain and Face ID.
// What it holds the screens to:
//   - no row at all where the phone can't hold the key
//   - the locked screen shows no names
//   - a hidden quadrant stays shut on the grid, label filter or not
//   - going to the background locks, saves what was being typed, and ends the pass
//   - a reply that arrives after a lock never reaches the screen
//   - a failed save says "Not saved" and goes out later
//   - nothing private is ever written to web storage
// PRIVATE_SHOTS=<dir> also writes a screenshot of each screen, light and dark.
const PASSWORD = 'made-up-password'
const T = { later: 'Lantern walrus one', hidden: 'Quiet pelican hidden', second: 'Maple anchor two', grid: 'Made-up grid', notes: 'ink-and-thimble first words', third: 'Kettle <b>finch</b> three', thirdNotes: 'harbour-thimble export words' }

test('private notes, end to end in a browser', { timeout: 180000 }, async (t) => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const db = await import('../server/db.js')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'private-browser-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  await db.initDb(path.join(dir, 'test.db'))
  const store = createPrivateStore(db.privateSqlHandle())
  const access = createPrivateAccess({ store })

  // The test's hands on the network: hold replies back, or drop them.
  const net = { delayMs: 0, fail: false, page: false }
  const api = express()
  api.use(express.json())
  api.use('/api/private', async (req, res, next) => {
    if (net.fail && req.path.startsWith('/cards')) return req.socket.destroy()
    // Inside the iPhone app a dead request is retried against the app's own
    // bundle, which answers 200 with a web page. That is not a save.
    if (net.page && req.path.startsWith('/cards')) return res.status(200).type('html').send('<!doctype html><title>app</title>')
    if (net.delayMs && req.method === 'GET' && req.path.startsWith('/notes/')) await new Promise(r => setTimeout(r, net.delayMs))
    next()
  })
  registerPrivateRoutes(api, {
    store, access, log: { warn() {}, error() {} },
    isAuthEnabled: () => true, verifyPassword: p => p === PASSWORD,
    enrollLimiter: createRateLimiter({ limit: 50 }), unlockLimiter: createRateLimiter({ limit: 200 }),
  })

  const css = ['/src/index.css', '/src/AppV2.css', '/src/kept/palette.css', '/src/kept/type.css', '/src/kept/shell.css'].map(x => `import '${x}';`).join('')
  const html = `<html data-ui="v2" data-theme="kept-light"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" href="data:,"></head>
    <body><div id="root" class="v2-app"></div><script type="module">${css}import React from 'react';import{createRoot}from'react-dom/client';
    import Row from '/src/private/PrivateNotesRow.jsx';
    createRoot(document.getElementById('root')).render(React.createElement('div',{style:{padding:18}},React.createElement('h1',{className:'bm-h1'},'Notebook'),React.createElement(Row)));</script></body></html>`
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error',
    plugins: [react(), {
      name: 'private-native-fixture', enforce: 'pre',
      resolveId(source, importer) {
        if (importer?.endsWith('/privateNative.js') && source === '@capacitor/core') return '\0private-native'
        if (importer?.endsWith('/privateNative.js') && source.includes('apiConfig')) return '\0private-api'
      },
      load(id) {
        if (id === '\0private-api') return `export const isNativeShell = () => window.__shell !== false`
        // The stand-in for the Swift side: a Keychain slot and a Face ID prompt.
        if (id === '\0private-native') return `import { registerPlugin as real } from '@capacitor/core'
          // It refuses what the Swift refuses: no passcode, no Keychain item.
          const state = window.fakePhone = { available: window.__available !== false, passcode: true, key: null, faceId: 'ok', prompts: 0, active: false, listeners: [], printed: [] }
          export const registerPlugin = name => real(name, { web: () => ({
            privateStatus: async () => { if (!state.available) throw Error('not implemented'); return { available: true, hasKey: !!state.key, passcodeSet: state.passcode } },
            privateStoreKey: async ({ key }) => { if (!state.passcode || !String(key).startsWith('bpk_')) throw Error('keychain'); state.key = key },
            privateReadKey: async () => { state.prompts++; if (state.faceId !== 'ok' || !state.key) throw Error('cancelled'); return { key: state.key } },
            privateSetActive: async ({ active }) => { state.active = active },
            privatePrint: async ({ html, jobName }) => { if (!html) throw Error('empty'); state.printed.push({ html, jobName }) },
            addListener: async (name, fn) => { state.listeners.push(fn); return { remove: async () => { state.listeners = state.listeners.filter(x => x !== fn) } } },
          }) })`
      },
      configureServer(server) {
        server.middlewares.use(api)
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== '/__private') return next()
          res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__private', html))
        })
      },
    }],
    server: { host: '127.0.0.1', port: 0 },
  })
  t.after(() => vite.close()); await vite.listen()
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__private`
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  t.after(() => browser.close())

  const shots = process.env.PRIVATE_SHOTS
  if (shots) mkdirSync(shots, { recursive: true })

  // ---- where the phone can't hold the key, there is no row ----
  for (const init of [() => { window.__shell = false }, () => { window.__available = false }]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.addInitScript(init)
    await page.goto(url)
    await page.getByRole('heading', { name: 'Notebook' }).waitFor()
    await page.waitForTimeout(300)
    assert.equal(await page.getByText('Private notes').count(), 0)
    await page.close()
  }

  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1 })
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  const passes = new Set()
  const exportsAsked = []
  page.on('request', r => { const p = r.headers()['x-private-pass']; if (p) passes.add(p); if (r.url().includes('/export')) exportsAsked.push(new URL(r.url()).search) })
  let shotN = 0
  const shot = async (name) => {
    if (!shots) return
    shotN++
    await page.waitForTimeout(350) // let a sheet finish rising
    for (const theme of ['kept-light', 'kept-dark']) {
      await page.evaluate(th => document.documentElement.setAttribute('data-theme', th), theme)
      await page.screenshot({ path: path.join(shots, `${String(shotN).padStart(2, '0')}-${name}-${theme.slice(5)}.png`) })
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'kept-light'))
  }
  const root = page.locator('.pn-root')
  const dialog = page.getByRole('dialog')
  const background = () => page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const foreground = () => page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const noOverflow = async (label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no sideways scroll`)
  const liveVersions = () => [...passes].filter(p => access.checkPass(p))

  await page.goto(url)
  const row = page.getByRole('button', { name: /Private notes/ })
  await row.waitFor()
  assert.match(await row.innerText(), /Face ID to open/)
  await shot('notebook-row')

  // ---- setup: the password once, then Face ID ----
  await row.click()
  await root.getByRole('heading', { name: 'Set up private notes' }).waitFor()
  await shot('setup')
  await root.getByLabel('Boomerang password').fill('not it')
  await root.getByRole('button', { name: 'Continue' }).click()
  await root.getByText('That password didn’t match.').waitFor()

  // A phone with no passcode can't keep the key, so nothing is minted for it.
  await page.evaluate(() => { window.fakePhone.passcode = false })
  await root.getByLabel('Boomerang password').fill(PASSWORD)
  await root.getByRole('button', { name: 'Continue' }).click()
  await root.getByText('Set a passcode on this iPhone first.', { exact: false }).waitFor()
  assert.equal(access.isEnrolled(), false, 'no key was minted for a phone that could not keep it')
  await page.evaluate(() => { window.fakePhone.passcode = true })
  await root.getByLabel('Boomerang password').fill(PASSWORD)
  await root.getByRole('button', { name: 'Continue' }).click()

  // No grid yet, so it asks for one. The built-in names are neutral.
  await root.getByRole('heading', { name: 'New grid' }).waitFor()
  assert.equal(await page.evaluate(() => window.fakePhone.prompts), 1, 'Face ID was asked once')
  assert.equal(await page.evaluate(() => window.fakePhone.key.startsWith('bpk_')), true)
  assert.deepEqual(await root.locator('.pn-picks input').evaluateAll(els => els.map(e => e.value)), ['For now', 'For later', 'For sharing', 'For never'])
  await root.getByLabel('Name', { exact: true }).fill(T.grid)
  await shot('new-grid')
  await root.getByRole('button', { name: 'Create' }).click()

  // ---- the grid ----
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await root.getByText('Hidden · tap to open').waitFor()
  assert.equal(await root.locator('.pn-tile').count(), 4)

  // Quick add from the bar lands in the default quadrant.
  await root.getByRole('button', { name: 'Add a card…' }).click()
  await dialog.getByLabel('Title').fill(T.later)
  assert.equal(await dialog.getByRole('button', { name: 'For later' }).getAttribute('aria-pressed'), 'true')
  await shot('quick-add')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await root.locator('.pn-tile', { hasText: 'For later' }).getByText(T.later).waitFor()

  // The + on the hidden quadrant adds to it, and the grid still shows nothing of it.
  await root.getByRole('button', { name: 'Add to For never' }).click()
  assert.equal(await dialog.getByRole('button', { name: 'For never' }).getAttribute('aria-pressed'), 'true')
  await dialog.getByLabel('Title').fill(T.hidden)
  await dialog.getByRole('button', { name: 'Save and add details' }).click()

  // ---- a card: labels, autosave ----
  await root.getByLabel('Title').waitFor()
  assert.equal(await root.getByLabel('Title').inputValue(), T.hidden)
  await root.getByRole('button', { name: /Labels/ }).click()
  await dialog.getByLabel('New label').fill('alpha')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByRole('button', { name: /alpha/ }).waitFor()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await root.getByLabel('Notes').fill(T.notes)
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor()
  const hiddenCard = store.listCards(store.listNotes()[0].id, ['q4'], { withNotes: true })[0]
  assert.equal(hiddenCard.notes, T.notes)
  assert.equal(hiddenCard.labels.length, 1)
  await shot('card')
  await noOverflow('card')

  // ---- a failed save says so, and goes out later ----
  net.fail = true
  await root.getByLabel('Description').fill('typed while the server was away')
  await root.getByRole('status').getByText('Not saved').waitFor()
  assert.equal(store.getCard(hiddenCard.id).description, '')
  await shot('card-not-saved')
  net.fail = false
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor({ timeout: 12000 })
  assert.equal(store.getCard(hiddenCard.id).description, 'typed while the server was away')
  // A web page that answers 200 is not a save either.
  net.page = true
  await root.getByLabel('Description').fill('typed into a web page')
  await root.getByRole('status').getByText('Not saved').waitFor()
  assert.equal(store.getCard(hiddenCard.id).description, 'typed while the server was away')
  net.page = false
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor({ timeout: 12000 })
  assert.equal(store.getCard(hiddenCard.id).description, 'typed into a web page')
  await root.getByLabel('Description').fill('typed while the server was away')
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor()

  // ---- back on the grid: the hidden quadrant stays shut, filter or not ----
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await root.getByRole('button', { name: 'Add a card…' }).click()
  await dialog.getByLabel('Title').fill(T.second)
  await dialog.getByRole('button', { name: 'For now' }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await root.locator('.pn-tile', { hasText: 'For now' }).getByText(T.second).waitFor()
  assert.equal((await root.innerText()).includes(T.hidden), false, 'the grid never shows a hidden card')
  assert.equal(/\d/.test((await root.locator('.pn-grid').innerText()).replace(T.later, '').replace(T.second, '')), false, 'no counts on the grid')
  await shot('grid')
  await noOverflow('grid')
  await root.getByRole('button', { name: /alpha/ }).click()
  await root.getByText('None with this label').first().waitFor()
  assert.equal((await root.innerText()).includes(T.hidden), false, 'a label filter never opens a hidden quadrant')
  await root.getByText('Hidden · tap to open').waitFor()
  await root.getByRole('button', { name: 'All' }).click()

  // ---- inside a quadrant, and moving a card ----
  await root.getByRole('button', { name: 'Open For never' }).click()
  await root.getByRole('heading', { name: 'For never' }).waitFor()
  await root.getByText(T.hidden).waitFor()
  await root.getByText('alpha').waitFor()
  await shot('quadrant')
  await root.getByRole('button', { name: `Move or delete ${T.hidden}` }).click()
  await dialog.getByText('Move to').waitFor()
  await shot('move')
  await dialog.getByRole('button', { name: 'For sharing' }).click()
  await root.getByText('Nothing here.').waitFor()
  assert.equal(store.getCard(hiddenCard.id).quadrant_id, 'q3')
  // Put it back, so the hidden quadrant has something in it for what follows.
  store.updateCard(hiddenCard.id, { quadrant_id: 'q4' })
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()

  // ---- going to the background: it locks, saves what was being typed, ends the pass ----
  await root.getByRole('button', { name: 'Open For later' }).click()
  await root.getByText(T.later).click()
  await root.getByLabel('Notes').waitFor()
  assert.equal(liveVersions().length, 1, 'exactly one live pass')
  await root.getByLabel('Notes').fill('typed just before leaving')
  await background()
  await root.getByText('Locked').waitFor()
  const locked = await root.innerText()
  for (const s of Object.values(T)) assert.equal(locked.includes(s), false, 'the locked screen shows no names')
  assert.equal(locked.includes('typed just before leaving'), false)
  await shot('locked')
  await page.waitForFunction(() => true, null, { timeout: 500 })
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 40 && liveVersions().length; i++) await page.waitForTimeout(50)
  })
  assert.equal(liveVersions().length, 0, 'the pass ended with the lock')
  const laterCard = store.listCards(store.listNotes()[0].id, ['q2'], { withNotes: true })[0]
  assert.equal(laterCard.notes, 'typed just before leaving', 'the edit was saved on the way out')

  // Face ID cancelled: still locked, and nothing is said about why.
  await foreground()
  await page.evaluate(() => { window.fakePhone.faceId = 'cancel' })
  await root.getByRole('button', { name: 'Unlock' }).click()
  await page.waitForFunction(() => window.fakePhone.prompts >= 2)
  await root.getByText('Locked').waitFor()
  assert.equal(await root.locator('.pn-error').count(), 0)

  // Face ID again: straight back to the same card.
  await page.evaluate(() => { window.fakePhone.faceId = 'ok' })
  await root.getByRole('button', { name: 'Unlock' }).click()
  await root.getByLabel('Notes').waitFor()
  assert.equal(await root.getByLabel('Title').inputValue(), T.later)
  assert.equal(await root.getByLabel('Notes').inputValue(), 'typed just before leaving')

  // ---- a reply that arrives after a lock never reaches the screen ----
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: 'For later' }).waitFor()
  net.delayMs = 1200
  await root.getByRole('button', { name: 'Back', exact: true }).click() // the grid starts loading, slowly
  await page.waitForTimeout(150)
  await background()
  await root.getByText('Locked').waitFor()
  await page.waitForTimeout(1600) // the held reply has come back by now
  const after = await root.innerText()
  for (const s of Object.values(T)) assert.equal(after.includes(s), false, 'a late reply is dropped')
  net.delayMs = 0
  await foreground()

  // The native shell's own lock signal does the same job.
  await root.getByRole('button', { name: 'Unlock' }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await page.evaluate(() => window.fakePhone.listeners.forEach(fn => fn()))
  await root.getByText('Locked').waitFor()

  // ---- the server ends the pass on its own (idle, or a restart) ----
  await root.getByRole('button', { name: 'Unlock' }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  access.lock()
  await root.getByRole('button', { name: 'Open For now' }).click()
  await root.getByText('Locked').waitFor()

  // ---- settings: rename, the order field ----
  await root.getByRole('button', { name: 'Unlock' }).click()
  await root.getByRole('heading', { name: 'For now' }).waitFor()
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('button', { name: 'Grid options' }).click()
  await dialog.getByRole('button', { name: 'Names, labels and settings' }).click()
  await root.getByRole('heading', { name: 'Settings' }).waitFor()
  await root.getByLabel('Quadrant 3 name').fill('Renamed third')
  await root.getByLabel('Give cards a field to sort by').check()
  await root.getByLabel('Order field name').fill('Age')
  await shot('settings')
  await noOverflow('settings')
  await root.getByRole('button', { name: 'Save', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await root.locator('.pn-tile', { hasText: 'Renamed third' }).waitFor()
  assert.deepEqual(store.listNotes()[0].config.order, { enabled: true, label: 'Age' })
  await root.getByRole('button', { name: 'Open For now' }).click()
  await root.getByText(T.second).click()
  await root.getByLabel('Age').fill('9–10')
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor()
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByText('age 9–10').waitFor()

  // ---- narrow phone ----
  await page.setViewportSize({ width: 320, height: 640 })
  await noOverflow('quadrant at 320')
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await noOverflow('grid at 320')
  await page.setViewportSize({ width: 390, height: 844 })

  // ---- export: only what is ticked leaves, and the notes stay unless asked ----
  await root.getByRole('button', { name: 'Add to Renamed third' }).click()
  await dialog.getByLabel('Title').fill(T.third)
  await dialog.getByRole('button', { name: 'Save and add details' }).click()
  await root.getByLabel('Notes').fill(T.thirdNotes)
  await root.getByLabel('Age').fill('7')
  await root.getByRole('status').getByText('Saved', { exact: true }).waitFor()
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()
  await root.getByRole('button', { name: 'Grid options' }).click()
  await dialog.getByRole('button', { name: 'Export' }).click()
  await root.getByRole('heading', { name: 'Export' }).waitFor()
  // The third quadrant to start with, and nothing else.
  assert.equal(await root.getByLabel('Renamed third').isChecked(), true)
  for (const name of ['For now', 'For later', 'For never', 'Include the notes on each card']) assert.equal(await root.getByLabel(name).isChecked(), false, name)
  const sheet = root.getByLabel('Preview')
  await sheet.getByText(T.third).waitFor() // shown as typed, tags and all
  await sheet.getByText('age 7').waitFor()
  assert.equal((await root.innerText()).includes(T.thirdNotes), false, 'notes stay out of the preview')
  for (const other of [T.hidden, T.later, T.second, T.notes]) assert.equal((await root.innerText()).includes(other), false)
  await shot('export')
  await noOverflow('export')
  await root.getByRole('button', { name: 'Print or share' }).click()
  await dialog.getByText('Face ID no longer protects it', { exact: false }).waitFor()
  assert.equal(await page.evaluate(() => window.fakePhone.printed.length), 0, 'nothing leaves before the warning is answered')
  await shot('export-warning')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await page.waitForFunction(() => window.fakePhone.printed.length === 1)
  let printed = await page.evaluate(() => window.fakePhone.printed[0])
  assert.equal(printed.jobName, 'Notes')
  assert.ok(printed.html.includes('Kettle &lt;b&gt;finch&lt;/b&gt; three'), 'what was typed is escaped on the page')
  assert.equal(/<b>|<script|<img|<a |href=|src=/i.test(printed.html), false)
  for (const other of [T.thirdNotes, T.hidden, T.later, T.second, T.notes]) assert.equal(printed.html.includes(other), false)
  // With the notes and a second quadrant. The warning was given once already.
  await root.getByLabel('Include the notes on each card').check()
  await root.getByLabel('For now').check()
  await sheet.getByText(T.thirdNotes).waitFor()
  await sheet.getByText('age 9–10').waitFor()
  assert.deepEqual(await sheet.locator('h2').allInnerTexts(), ['For now', 'Renamed third'])
  await root.getByRole('button', { name: 'Print or share' }).click()
  await page.waitForFunction(() => window.fakePhone.printed.length === 2)
  assert.equal(await dialog.count(), 0, 'the warning is not repeated')
  printed = await page.evaluate(() => window.fakePhone.printed[1])
  assert.ok(printed.html.includes(T.thirdNotes) && printed.html.includes(T.second))
  assert.equal(printed.html.includes(T.hidden) || printed.html.includes(T.notes), false)
  // A quadrant that was never ticked was never asked for.
  assert.ok(exportsAsked.length >= 4)
  assert.equal(exportsAsked.some(q => q.includes('q4') || q.includes('q2')), false, exportsAsked.join(' '))
  assert.equal(exportsAsked.filter(q => q.includes('include_notes')).every(q => q.includes('q1%2Cq3') || q.includes('q1,q3') || q.includes('q3')), true)
  // Nothing ticked: nothing to send.
  await root.getByLabel('For now').uncheck()
  await root.getByLabel('Renamed third').uncheck()
  await root.getByText('Tick a quadrant to see it here.').waitFor()
  assert.equal(await root.getByRole('button', { name: 'Print or share' }).isDisabled(), true)
  await root.getByRole('button', { name: 'Back', exact: true }).click()
  await root.getByRole('heading', { name: T.grid }).waitFor()

  // ---- Lock: back to the Notebook, pass ended ----
  await root.getByRole('button', { name: 'Lock', exact: true }).click()
  await root.waitFor({ state: 'detached' })
  await row.waitFor()
  for (let i = 0; i < 40 && liveVersions().length; i++) await page.waitForTimeout(50)
  assert.equal(liveVersions().length, 0, 'Lock ended the pass')
  assert.equal(await page.evaluate(() => window.fakePhone.active), false)

  // ---- nothing private was ever written to web storage ----
  const stored = await page.evaluate(async () => ({
    local: JSON.stringify(Object.entries(localStorage)),
    session: JSON.stringify(Object.entries(sessionStorage)),
    idb: (await indexedDB.databases()).map(d => d.name),
    caches: await caches.keys(),
    key: window.fakePhone.key,
  }))
  for (const secret of [...Object.values(T), stored.key, ...passes, 'bpk_', 'bpp_', PASSWORD]) {
    assert.equal(stored.local.includes(secret), false, 'localStorage')
    assert.equal(stored.session.includes(secret), false, 'sessionStorage')
  }
  assert.deepEqual(stored.idb, [])
  assert.deepEqual(stored.caches, [])
  assert.ok(passes.size >= 4, 'each unlock used a fresh pass')
  assert.deepEqual(errors, [], 'no page errors')
})

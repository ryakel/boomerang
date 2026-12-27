/* global window, document */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

// The board (BOOM-79) in a real browser, inside the real phone shell. The
// network is answered here, so the real api.js runs. Guarantees:
// - A production-shaped server keeps Today. Only a dev-shaped one shows the
//   board, and the answer is remembered when the server can't be reached.
// - Each thing sits under whose move it is, once.
// - Ticking, keeping and folding work through the handlers Today already uses.
// - The old Today screen is one tap away and one tap back.
// - No sideways scroll at phone width.
const html = `<html data-ui="v2" data-theme="kept-dark"><head><link rel="icon" href="data:,"></head><body><div id="root" class="v2-app"></div><script type="module">
  import '/src/index.css'; import '/src/AppV2.css'; import '/src/kept/palette.css'; import '/src/kept/shell.css'; import '/src/kept/desktop.css'
  import React from 'react'; import { createRoot } from 'react-dom/client'
  import KeptShell from '/src/kept/KeptShell.jsx'
  const h = React.createElement
  function App() {
    const [tasks, setTasks] = React.useState(window.__tasks)
    const update = (id, patch) => setTasks(list => list.map(x => x.id === id ? { ...x, ...patch } : x))
    window.__opened = window.__opened || []
    return h(KeptShell, {
      tasks, routines: window.__routines, packages: window.__packages,
      onCompleteTask: t => update(t.id, { status: 'done', completed_at: new Date().toISOString() }),
      onOpenTask: t => window.__opened.push(t.id),
      onGmailKeep: t => update(t.id, { gmail_pending: false }),
      onGmailDismiss: t => update(t.id, { status: 'cancelled' }),
      onRefresh: async () => {},
    })
  }
  createRoot(document.getElementById('root')).render(h(App))
</script></body></html>`

const seed = () => {
  const ago = (d) => new Date(Date.parse('2026-11-27T16:00:00Z') - d * 86400000).toISOString()
  const base = { status: 'not_started', created_at: ago(20), last_touched: ago(20) }
  window.__routines = [{ id: 'rm', title: 'Morning', members: ['a', 'b'], trigger_time: '07:00', cadence: 'daily' }]
  window.__packages = [{ id: 'pk1', status: 'in_transit' }, { id: 'pk2', status: 'delivered' }]
  window.__tasks = [
    { ...base, id: 'd1', title: 'Renew the car registration', due_date: '2026-11-27' },
    { ...base, id: 'w1', title: 'Quote from the roofer', status: 'waiting', waiting_at: ago(9) },
    { ...base, id: 'g1', title: 'Reply about the school form', gmail_pending: true, gmail_message_id: 'm1' },
    { ...base, id: 'p1', title: 'Repaint the hallway', status: 'project', pinned_to_today: true },
    { ...base, id: 's1', title: 'Buy paint and tape', parent_id: 'p1', child_visibility: 'active' },
    { ...base, id: 's2', title: 'Mask the trim', parent_id: 'p1', child_visibility: 'active' },
    { ...base, id: 'o1', title: 'Return the library books', due_date: '2026-11-19' },
    // This morning's checklist, made at 7:00.
    { ...base, id: 'm1', title: 'Take the bins out', routine_id: 'rm', due_date: '2026-11-27', created_at: '2026-11-27T13:00:00Z' },
    { ...base, id: 'm2', title: 'Feed the cat', routine_id: 'rm', due_date: '2026-11-27', created_at: '2026-11-27T13:00:00Z', status: 'done', completed_at: ago(0.1) },
  ]
}

test('the board shows on a dev-shaped server only, and sorts each thing by whose move it is', { timeout: 120000 }, async t => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const vite = await createServer({ configFile: false, root: process.cwd(), plugins: [react(), {
    name: 'board-page',
    configureServer(server) { server.middlewares.use(async (req, res, next) => { if (req.url !== '/__board') return next(); res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(req.url, html)) }) },
  }], server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  t.after(() => vite.close()); await vite.listen()
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__board`
  const launch = { headless: true, args: ['--no-sandbox'] }
  if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch(launch)
  t.after(() => browser.close())

  // health: true / false = what the server says; null = unreachable.
  const open = async (context, health) => {
    const page = await context.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.clock.setFixedTime(new Date('2026-11-27T16:00:00Z'))
    await page.addInitScript(seed)
    await page.route('**/api/**', route => {
      if (new URL(route.request().url()).pathname !== '/api/health') return route.fulfill({ json: {} })
      return health == null ? route.abort() : route.fulfill({ json: { status: 'ok', appVersion: health ? 'dev-abc' : '2.70.0', isDev: health } })
    })
    await page.goto(url)
    await page.waitForSelector('.bm-nav')
    return { page, errors }
  }
  const ctx = () => browser.newContext({ viewport: { width: 375, height: 860 }, timezoneId: 'America/Chicago' })
  const text = (page, sel) => page.locator(sel).innerText()

  await t.test('a production-shaped server keeps Today', async () => {
    const context = await ctx()
    const { page, errors } = await open(context, false)
    await page.waitForSelector('.t2-day')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.bm-mainboard').count(), 0)
    assert.match(await text(page, '.bm-nav-tab >> nth=0'), /Today/)
    assert.equal(await page.getByText('Needs attention').count(), 1)
    assert.deepEqual(errors, [])
    await context.close()
  })

  await t.test('a dev-shaped server shows the board', async () => {
    const context = await ctx()
    const { page, errors } = await open(context, true)
    await page.waitForSelector('.bm-mainboard')
    assert.match(await text(page, '.bm-nav-tab >> nth=0'), /Board/)

    const yours = await text(page, '[data-board="yours"]')
    assert.match(yours, /Your move/)
    assert.match(yours, /Renew the car registration/)
    assert.match(yours, /Due today/)
    assert.match(yours, /Morning/)
    assert.match(yours, /1 left of 2/)
    assert.match(yours, /Buy paint and tape/)
    assert.match(yours, /Next step of Repaint the hallway · 1 more after/)
    assert.doesNotMatch(yours, /Mask the trim/, 'only one step of a project is shown')
    assert.doesNotMatch(yours, /Take the bins out/, 'a checklist is one row until opened')
    assert.match(await text(page, '.t2-subtitle'), /3 things are your move/)

    const ready = await text(page, '[data-board="ready"]')
    assert.match(ready, /Ready for you to review/)
    assert.match(ready, /Reply about the school form/)

    const theirs = await text(page, '[data-board="theirs"]')
    assert.match(theirs, /Quote from the roofer/)
    assert.match(theirs, /waiting 9 days · maybe check in/)

    assert.match(await text(page, '[data-board="suggested"]'), /1 thing slipped past its date/)
    assert.match(await text(page, '[data-board="quiet"]'), /1 package on the way/)

    // Nothing is on the board twice.
    for (const title of ['Renew the car registration', 'Quote from the roofer', 'Reply about the school form', 'Buy paint and tape']) {
      assert.equal(await page.locator('.bm-mainboard').getByText(title, { exact: true }).count(), 1, title)
    }

    // A checklist folds open to its items.
    await page.locator('[data-board="yours"] .bd-fold').click()
    assert.match(await text(page, '[data-board="yours"]'), /Take the bins out/)

    // The plan chip opens the project; the row opens the step.
    await page.getByRole('button', { name: 'Open the plan: Repaint the hallway' }).click()
    await page.locator('[data-task-id="s1"] .t2-row-body').click()
    assert.deepEqual(await page.evaluate(() => window.__opened), ['p1', 's1'])

    // Ticking a row takes it off the board.
    await page.getByRole('button', { name: 'Catch it: Renew the car registration' }).click()
    await page.waitForFunction(() => !document.querySelector('[data-task-id="d1"]'))
    assert.match(await text(page, '.t2-subtitle'), /2 things are your move/)

    // Ticking a project's step brings up the next one.
    await page.getByRole('button', { name: 'Catch it: Buy paint and tape' }).click()
    await page.waitForSelector('[data-task-id="s2"]')
    assert.match(await text(page, '[data-board="yours"]'), /Mask the trim/)

    // Keeping a proposal takes it out of review.
    await page.locator('[data-board="ready"]').getByRole('button', { name: 'Keep' }).click()
    await page.waitForFunction(() => !document.querySelector('[data-board="ready"]'))

    // The slipped pile opens as a sheet.
    await page.locator('[data-board="suggested"] .bd-fold').click()
    assert.match(await text(page, '[role="dialog"]'), /Return the library books/)
    await page.locator('.bm-sheet-backdrop').click({ position: { x: 5, y: 5 } })

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll')
    // The sections stack down the page at full width. (The desktop board's
    // styles once laid this screen out sideways: the app loads every
    // stylesheet at once, so this page loads desktop.css too.)
    const box = await page.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect()
      return { dateBottom: r('.t2-date').bottom, cardTop: r('[data-board="yours"]').top, cardWidth: r('[data-board="yours"]').width }
    })
    assert.ok(box.cardTop >= box.dateBottom, 'cards sit below the date')
    assert.ok(box.cardWidth > 300, `cards are full width (${box.cardWidth})`)
    if (process.env.BOARD_SHOT) await page.screenshot({ path: process.env.BOARD_SHOT, fullPage: true })

    // The old Today screen is one tap away, and one tap back.
    await page.getByRole('button', { name: 'Old Today screen' }).click()
    await page.waitForSelector('.bm-mainboard-back')
    assert.equal(await page.locator('.bm-mainboard').count(), 0)
    await page.locator('.bm-mainboard-back').click()
    await page.waitForSelector('.bm-mainboard')
    assert.deepEqual(errors, [])

    // The answer is remembered: with the server unreachable the board still opens.
    const again = await open(context, null)
    await again.page.waitForSelector('.bm-mainboard')
    assert.deepEqual(again.errors, [])
    await context.close()
  })

  await t.test('an unreachable server on a phone that never saw dev keeps Today', async () => {
    const context = await ctx()
    const { page } = await open(context, null)
    await page.waitForSelector('.t2-day')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.bm-mainboard').count(), 0)
    await context.close()
  })
})

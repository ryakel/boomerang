/* global window, document */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

// The home screen (BOOM-82) in a real browser, inside the real phone shell,
// with every stylesheet the app loads. Guarantees:
// - A new phone opens on it, on any server and with no server at all.
// - One card is in front; Done, Not now, Keep and a swipe do what they say.
// - Not now never touches the task, and can be undone.
// - Everything shows all of it; every place the tabs reached is still reachable.
// - The board and the tab bar are one tap away, and one tap back.
// - No sideways scroll at phone width.
const html = `<html data-ui="v2" data-theme="kept-light"><head><link rel="icon" href="data:,"></head><body><div id="root" class="v2-app"></div><script type="module">
  import '/src/index.css'; import '/src/AppV2.css'; import '/src/kept/palette.css'; import '/src/kept/shell.css'; import '/src/kept/desktop.css'
  import React from 'react'; import { createRoot } from 'react-dom/client'
  import KeptShell from '/src/kept/KeptShell.jsx'
  const h = React.createElement
  function App() {
    const [tasks, setTasks] = React.useState(window.__tasks)
    window.__now = tasks
    const update = (id, patch) => setTasks(list => list.map(x => x.id === id ? { ...x, ...patch } : x))
    window.__opened = window.__opened || []
    const went = (name) => () => window.__opened.push(name)
    return h(KeptShell, {
      tasks, routines: window.__routines, packages: window.__packages,
      onCompleteTask: t => update(t.id, { status: 'done', completed_at: new Date().toISOString() }),
      onOpenTask: t => window.__opened.push(t.id),
      onEditLoop: r => window.__opened.push(r.id),
      onGmailKeep: t => update(t.id, { gmail_pending: false }),
      onGmailDismiss: t => update(t.id, { status: 'cancelled' }),
      onOpenQuokka: went('quokka'), onOpenSettings: went('settings'), onOpenPackages: went('packages'),
      onOpenLists: went('lists'), onOpenNotes: went('notes'), onOpenProjects: went('projects'),
      onOpenAnalytics: went('analytics'), onOpenActivity: went('activity'),
      onRefresh: async () => {},
    })
  }
  createRoot(document.getElementById('root')).render(h(App))
</script></body></html>`

const seed = () => {
  const ago = (d) => new Date(Date.parse('2026-11-27T16:00:00Z') - d * 86400000).toISOString()
  const base = { status: 'not_started', created_at: ago(20), last_touched: ago(20) }
  window.__routines = [{ id: 'rm', title: 'Morning', members: ['a', 'b'], trigger_time: '07:00', cadence: 'daily' }]
  window.__packages = [{ id: 'pk1', status: 'in_transit', carrier: 'ups' }, { id: 'pk2', status: 'delivered' }]
  window.__tasks = [
    { ...base, id: 'd1', title: 'Renew the car registration', due_date: '2026-11-27', size: 'S', first_step: 'Find the renewal letter' },
    { ...base, id: 'd2', title: 'Call the dentist', due_date: '2026-11-27' },
    { ...base, id: 'w1', title: 'Quote from the roofer', status: 'waiting', waiting_at: ago(9) },
    { ...base, id: 'w2', title: 'Refund from the airline', status: 'waiting', waiting_at: ago(2) },
    { ...base, id: 'g1', title: 'Reply about the school form', gmail_pending: true, gmail_message_id: 'm1' },
    { ...base, id: 'p1', title: 'Repaint the hallway', status: 'project', pinned_to_today: true },
    { ...base, id: 's1', title: 'Buy paint and tape', parent_id: 'p1', child_visibility: 'active' },
    { ...base, id: 's2', title: 'Mask the trim', parent_id: 'p1', child_visibility: 'active' },
    { ...base, id: 'o1', title: 'Return the library books', due_date: '2026-11-19' },
    { ...base, id: 'm1', title: 'Take the bins out', routine_id: 'rm', due_date: '2026-11-27', created_at: '2026-11-27T13:00:00Z' },
    { ...base, id: 'm2', title: 'Feed the cat', routine_id: 'rm', due_date: '2026-11-27', created_at: '2026-11-27T13:00:00Z', status: 'done', completed_at: ago(0.1) },
  ]
}

test('the home screen shows one thing at a time and keeps the whole play one tap out', { timeout: 180000 }, async t => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const vite = await createServer({ configFile: false, root: process.cwd(), plugins: [react(), {
    name: 'now-page',
    configureServer(server) { server.middlewares.use(async (req, res, next) => { if (req.url !== '/__now') return next(); res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(req.url, html)) }) },
  }], server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  t.after(() => vite.close()); await vite.listen()
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__now`
  const launch = { headless: true, args: ['--no-sandbox'] }
  if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch(launch)
  t.after(() => browser.close())

  const open = async (context, reachable = true) => {
    const page = await context.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.clock.setFixedTime(new Date('2026-11-27T16:00:00Z'))
    await page.addInitScript(seed)
    await page.route('**/api/**', route => {
      if (!reachable) return route.abort()
      if (new URL(route.request().url()).pathname !== '/api/health') return route.fulfill({ json: {} })
      return route.fulfill({ json: { status: 'ok', appVersion: '2.71.0', isDev: false } })
    })
    await page.goto(url)
    await page.waitForSelector('.bn-home')
    return { page, errors }
  }
  const ctx = () => browser.newContext({ viewport: { width: 375, height: 812 }, timezoneId: 'America/Chicago', reducedMotion: 'reduce' })
  const text = (page, sel) => page.locator(sel).innerText()
  const front = (page) => page.locator('.bn-card[data-pos="0"]:not(.is-done):not(.is-thrown)')
  const frontIs = (page, title) => page.waitForFunction(
    (want) => document.querySelector('.bn-card[data-pos="0"]:not(.is-done):not(.is-thrown) h2')?.innerText === want, title)
  const brief = (page, want) => page.waitForFunction((w) => document.querySelector('[data-now="brief"]')?.innerText.includes(w), want)
  const status = (page, id) => page.evaluate((x) => window.__now.find(k => k.id === x).status, id)
  // A card flies off before the thing itself happens, so wait for the change.
  const becomes = (page, id, want) => page.waitForFunction(([x, w]) => window.__now.find(k => k.id === x).status === w, [id, want])

  await t.test('a new phone opens on the home screen, and each card does what it says', async () => {
    const context = await ctx()
    const { page, errors } = await open(context)

    // The home screen has no header bar and no tab bar; the line stands in.
    assert.equal(await page.locator('.bm-nav').count(), 0)
    assert.equal(await page.locator('.bm-header').count(), 0)
    assert.equal(await page.locator('[data-now="line"]').count(), 1)
    assert.match(await text(page, '.bn-brand'), /boomerang\./)

    // Two tasks due, a checklist, a project step, something found, a long
    // wait and a pile that slipped: seven cards. The short wait is not one.
    assert.match(await text(page, '[data-now="brief"]'), /Seven things need you\. The rest is moving without you\./)
    assert.equal(await page.locator('.bm-shell').getAttribute('data-bn-mood'), 'yours')

    await frontIs(page, 'Renew the car registration')
    const first = await front(page).innerText()
    assert.match(first, /Your move/)
    assert.match(first, /Due today/)
    assert.match(first, /About 30 min/)
    assert.match(first, /First: Find the renewal letter/)
    // Only the front card can be read or pressed.
    assert.equal(await page.locator('.bn-card[aria-hidden="false"]').count(), 1)

    // Open goes to the thing itself.
    await front(page).getByRole('button', { name: 'Open' }).click()
    assert.deepEqual(await page.evaluate(() => window.__opened), ['d1'])

    // Done finishes it and the next card comes forward.
    await front(page).getByRole('button', { name: 'Done' }).click()
    await frontIs(page, 'Call the dentist')
    await becomes(page, 'd1', 'done')
    await brief(page, 'Six things need you')

    // Not now sets the card aside. The task is untouched, and it can come back.
    await front(page).getByRole('button', { name: 'Not now' }).click()
    await page.waitForFunction(() => document.querySelector('.bn-card[data-pos="0"]:not(.is-thrown) h2')?.innerText !== 'Call the dentist')
    assert.equal(await status(page, 'd2'), 'not_started')
    await brief(page, 'Five things need you')
    await page.waitForSelector('[data-tile="thrown"]')
    assert.match(await text(page, '[data-now="rail"]'), /Set aside\s+1 thing\s+Back tomorrow/)
    await page.getByRole('button', { name: /Undo/ }).click()
    await frontIs(page, 'Call the dentist')
    await brief(page, 'Six things need you')

    // A swipe to the right is Done.
    const box = await front(page).boundingBox()
    await page.mouse.move(box.x + 80, box.y + 120)
    await page.mouse.down()
    await page.mouse.move(box.x + 140, box.y + 122, { steps: 4 })
    await page.mouse.move(box.x + 260, box.y + 124, { steps: 6 })
    await page.mouse.up()
    await frontIs(page, 'Morning')
    await becomes(page, 'd2', 'done')

    // A checklist is ticked in place, and leaves when its last item is done.
    assert.match(await front(page).innerText(), /1 left of 2/)
    assert.doesNotMatch(await front(page).innerText(), /Feed the cat/)
    await front(page).getByRole('button', { name: 'Catch it: Take the bins out' }).click()
    await frontIs(page, 'Buy paint and tape')

    // A project shows its ready step inside the whole plan.
    const play = await front(page).innerText()
    assert.match(play, /Repaint the hallway/)
    assert.match(play, /Step 1 of 2/)
    assert.match(play, /Mask the trim/)
    assert.equal(await front(page).locator('.bn-play li.is-now').innerText(), 'Buy paint and tape')
    await front(page).getByRole('button', { name: 'Plan' }).click()
    assert.equal(await page.evaluate(() => window.__opened.at(-1)), 'p1')
    // Finishing the step brings the next one up on the same project.
    await front(page).getByRole('button', { name: 'Done' }).click()
    await frontIs(page, 'Mask the trim')
    assert.match(await front(page).innerText(), /Step 2 of 2/)
    await front(page).getByRole('button', { name: 'Not now' }).click()

    // Something found for him: Keep puts it on the list.
    await frontIs(page, 'Reply about the school form')
    assert.match(await front(page).innerText(), /For you to review/)
    assert.match(await front(page).innerText(), /Found in your email/)
    await front(page).getByRole('button', { name: 'Keep' }).click()
    await frontIs(page, 'Quote from the roofer')
    await page.waitForFunction(() => window.__now.find(k => k.id === 'g1').gmail_pending === false)

    // A long wait asks for a look; keeping it waiting changes nothing.
    assert.match(await front(page).innerText(), /Waiting 9 days/)
    await front(page).getByRole('button', { name: 'Keep waiting' }).click()
    await frontIs(page, '1 thing slipped past its date')
    assert.equal(await status(page, 'w1'), 'waiting')

    // The slipped pile opens as a sheet above everything.
    await front(page).getByRole('button', { name: 'Look them over' }).click()
    assert.match(await text(page, '[role="dialog"]'), /Return the library books/)
    await page.locator('.bn-scrim').click({ position: { x: 5, y: 5 } })
    await front(page).getByRole('button', { name: 'Not now' }).click()

    // Nothing left in front: the screen says so and turns calm.
    await page.waitForSelector('.bn-empty')
    await brief(page, 'Nothing needs you.')
    assert.equal(await page.locator('.bm-shell').getAttribute('data-bn-mood'), 'clear')
    assert.match(await text(page, '[data-now="rail"]'), /Waiting on others/)
    assert.match(await text(page, '[data-now="rail"]'), /1 package/)

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth
      && document.querySelector('.bm-shell-surface').scrollWidth <= window.innerWidth), 'no sideways scroll')
    assert.deepEqual(errors, [])
    await context.close()
  })

  await t.test('everything is one tap out, and so is every place the tabs reached', async () => {
    const context = await ctx()
    const { page, errors } = await open(context)

    await page.locator('[data-now="everything"]').click()
    await page.waitForSelector('[data-now="all"]')
    assert.match(await text(page, '[data-shelf="yours"]'), /Your move\s+4/)
    assert.match(await text(page, '[data-shelf="yours"]'), /Renew the car registration/)
    assert.match(await text(page, '[data-shelf="review"]'), /Reply about the school form/)
    // Both waits are here, the short one too.
    const waits = await text(page, '[data-shelf="waiting"]')
    assert.match(waits, /Quote from the roofer/)
    assert.match(waits, /Refund from the airline/)
    // A tile opens the thing.
    await page.locator('[data-shelf="waiting"] .bn-tile', { hasText: 'Refund from the airline' }).click()
    assert.equal(await page.evaluate(() => window.__opened.at(-1)), 'w2')
    // The shelves stack down the page; tiles scroll inside their own row.
    const lay = await page.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect()
      return { yours: r('[data-shelf="yours"]').top, review: r('[data-shelf="review"]').top, width: r('[data-shelf="yours"]').width }
    })
    assert.ok(lay.review > lay.yours, 'shelves stack')
    assert.ok(lay.width <= 375, 'a shelf is no wider than the phone')
    assert.ok(await page.evaluate(() => document.querySelector('.bm-shell-surface').scrollWidth <= window.innerWidth), 'no sideways scroll')
    await page.getByRole('button', { name: 'Now' }).click()
    await page.waitForSelector('[data-now="deck"]')

    // The line: capture, and everywhere else.
    await page.getByRole('button', { name: 'Tell Boomerang anything' }).click()
    await page.waitForSelector('.bm-sheet')
    await page.keyboard.press('Escape')
    await page.locator('.bm-sheet-backdrop').click({ position: { x: 5, y: 5 } }).catch(() => {})

    await page.getByRole('button', { name: 'Go to' }).click()
    const places = await page.locator('.bn-place').allInnerTexts()
    assert.deepEqual(places, ['Tasks', 'Loops', 'Lists', 'Notebook', 'Projects', 'Packages', 'Quokka', 'Flight log', 'Activity', 'Board', 'More', 'Settings'])
    await page.locator('.bn-place', { hasText: 'Settings' }).click()
    assert.equal(await page.evaluate(() => window.__opened.at(-1)), 'settings')
    assert.equal(await page.locator('.bn-sheet').count(), 0, 'picking a place closes the sheet')

    // Tasks brings the tab bar back, and its first tab returns home.
    await page.getByRole('button', { name: 'Go to' }).click()
    await page.locator('.bn-place', { hasText: 'Tasks' }).click()
    await page.waitForSelector('.bm-nav')
    assert.equal(await page.locator('.bn-home').count(), 0)
    assert.match(await text(page, '.bm-nav-tab >> nth=0'), /Home/)
    await page.locator('.bm-nav-tab >> nth=0').click()
    await page.waitForSelector('.bn-home')

    // The board is one tap away, the phone stays on it, and one tap comes back.
    await page.getByRole('button', { name: 'Go to' }).click()
    await page.locator('.bn-place', { hasText: 'Board' }).click()
    await page.waitForSelector('.bm-mainboard')
    assert.match(await text(page, '.bm-nav-tab >> nth=0'), /Board/)
    assert.equal(await page.evaluate(() => window.localStorage.getItem('boom_home_screen')), 'board')
    await page.getByRole('button', { name: 'New home screen' }).click()
    await page.waitForSelector('.bn-home')
    assert.equal(await page.evaluate(() => window.localStorage.getItem('boom_home_screen')), 'now')

    if (process.env.NOW_SHOT) await page.screenshot({ path: process.env.NOW_SHOT })
    assert.deepEqual(errors, [])
    await context.close()
  })

  await t.test('with the server unreachable the home screen still opens', async () => {
    const context = await ctx()
    const { page } = await open(context, false)
    await page.waitForSelector('.bn-card[data-pos="0"]')
    await context.close()
  })
})

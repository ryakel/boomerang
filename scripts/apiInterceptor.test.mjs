// The app's request layer inside the iPhone shell (BOOM-71).
//
// With a server configured, a relative /api path is the app's own bundle, not
// the server, and the bundle answers 200 with a web page. A request that
// can't reach the server must fail as a network error that says so. It must
// never be retried against the bundle.
import test from 'node:test'
import assert from 'node:assert/strict'

const BASE = 'https://server.example'
let n = 0

// A fresh copy of the module per case: it installs once per page load.
async function shell({ base = BASE, token = 'tok', server }) {
  const store = new Map(Object.entries({ ...(base ? { boom_api_base: base } : {}), ...(token ? { boom_api_token: token } : {}) }))
  const calls = []
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
  globalThis.sessionStorage = globalThis.localStorage
  globalThis.window = {
    location: { protocol: 'https:' },
    fetch: async (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      calls.push(url)
      // The bundle: any relative path gets the app's own page, with a 200.
      if (!/^https?:/.test(url) && base) return new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'Content-Type': 'text/html' } })
      return server(url, init)
    },
  }
  const mod = await import(`../src/apiConfig.js?case=${++n}`)
  mod.installApiInterceptor()
  return { fetch: globalThis.window.fetch, calls, mod }
}

test('with the server unreachable, a request fails as a readable network error and never touches the bundle', async () => {
  const { fetch, calls, mod } = await shell({ server: async () => { throw new TypeError('Load failed') } })
  for (const [path, init] of [['/api/notes', undefined], ['/api/tasks/abc', { method: 'PATCH', body: '{}' }]]) {
    await assert.rejects(fetch(path, init), (e) => {
      assert.ok(e instanceof TypeError, 'the offline handling keys on TypeError')
      assert.equal(e.message, mod.UNREACHABLE_MESSAGE)
      assert.equal(e.code, 'unreachable')
      assert.equal(e.cause.message, 'Load failed')
      return true
    })
  }
  assert.deepEqual(calls, [`${BASE}/api/notes`, `${BASE}/api/tasks/abc`])
  assert.match(mod.UNREACHABLE_MESSAGE, /^Can’t reach your server\./)
})

test('a cancelled or timed-out request is passed through as it was', async () => {
  for (const name of ['AbortError', 'TimeoutError']) {
    const thrown = new DOMException('stopped', name)
    const { fetch, calls } = await shell({ server: async () => { throw thrown } })
    await assert.rejects(fetch('/api/data'), e => e === thrown)
    assert.deepEqual(calls, [`${BASE}/api/data`])
  }
})

test('a reachable server is used as before: absolute address, credential attached', async () => {
  let seen = null
  const { fetch, calls } = await shell({ server: async (url, init) => { seen = init; return Response.json({ ok: true }) } })
  const res = await fetch('/api/data')
  assert.deepEqual(await res.json(), { ok: true })
  assert.deepEqual(calls, [`${BASE}/api/data`])
  assert.equal(new Headers(seen.headers).get('Authorization'), 'Bearer tok')
})

test('a server that answers with an error is still an answer, not "unreachable"', async () => {
  const { fetch } = await shell({ server: async () => Response.json({ error: 'nope' }, { status: 503 }) })
  const res = await fetch('/api/data')
  assert.equal(res.status, 503)
})

test('with no server configured the relative path is the server, and the old behaviour holds', async () => {
  let attempt = 0
  const { fetch, calls } = await shell({ base: '', server: async () => { if (++attempt === 1) throw new TypeError('Load failed'); return Response.json({ ok: true }) } })
  const res = await fetch('/api/data')
  assert.deepEqual(await res.json(), { ok: true })
  assert.deepEqual(calls, ['/api/data', '/api/data'])
})

test('requests that are not for the API are left alone', async () => {
  const { fetch, calls } = await shell({ server: async () => new Response('x') })
  await fetch('https://elsewhere.example/thing')
  assert.deepEqual(calls, ['https://elsewhere.example/thing'])
})

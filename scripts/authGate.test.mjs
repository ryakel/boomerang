// Regression tests for the auth gate (server/auth.js → authGate). Run via
// `npm test`. Express routes case-insensitively by default, so the gate has
// to compare paths the same way: `/API/data` reaches the `/api/data` handler,
// and once let a request walk past the gate with no credentials (BOOM-74).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { initAuth, authGate } from '../server/auth.js'

const saved = {}
let server
let base

before(async () => {
  for (const k of ['AUTH_PASSWORD', 'AUTH_PASSWORD_HASH', 'API_TOKEN']) saved[k] = process.env[k]
  process.env.AUTH_PASSWORD = 'synthetic-only'
  delete process.env.AUTH_PASSWORD_HASH
  process.env.API_TOKEN = 'synthetic-api-token'
  const store = {}
  initAuth({ getData: (k) => store[k] ?? null, setData: (k, v) => { store[k] = v } })

  const app = express()
  app.use(authGate)
  app.get('/api/data', (req, res) => res.json({ secret: true }))
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
  app.get('/', (req, res) => res.send('spa'))
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => {
  server?.close()
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

const get = (path, headers = {}) => fetch(base + path, { headers })

test('a gated route refuses an unauthenticated request', async () => {
  assert.equal((await get('/api/data')).status, 401)
})

test('a case variant of a gated route is gated too', async () => {
  for (const path of ['/API/data', '/Api/data', '/aPi/DATA', '/API/DATA']) {
    const res = await get(path)
    assert.equal(res.status, 401, `${path} answered ${res.status}`)
  }
})

test('valid credentials still pass, in any case', async () => {
  const auth = { authorization: 'Bearer synthetic-api-token' }
  assert.equal((await get('/api/data', auth)).status, 200)
  assert.equal((await get('/API/data', auth)).status, 200)
})

test('open paths stay open; a wrong token stays refused', async () => {
  assert.equal((await get('/api/health')).status, 200)
  assert.equal((await get('/API/Health')).status, 200)
  assert.equal((await get('/API/data', { authorization: 'Bearer wrong' })).status, 401)
})

test('non-API paths are served without credentials', async () => {
  assert.equal((await get('/')).status, 200)
})

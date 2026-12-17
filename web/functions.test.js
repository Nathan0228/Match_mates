import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './public/_worker.js'

const frontend = 'https://meet.example.com'
const env = { API_ORIGIN: 'https://api.example.com' }

test('Pages preserves the API path, query, request body and response headers', async t => {
  const request = new Request(frontend + '/api/profile?q=a%20b', {
    method: 'PUT', headers: { Origin: frontend, 'Content-Type': 'application/json' }, body: '{}',
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, env.API_ORIGIN + '/api/profile?q=a%20b')
    assert.equal(init.headers.get('Origin'), frontend)
    assert.equal(init.headers.get('X-Forwarded-Proto'), 'https')
    assert.equal(init.method, 'PUT')
    assert.equal(await new Response(init.body).text(), '{}')
    return new Response('ok', { headers: { 'Cache-Control': 'private, no-store' } })
  })
  const response = await worker.fetch(request, env)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  assert.equal(await response.text(), 'ok')
})

test('Pages rejects invalid upstream settings and reports upstream outages', async t => {
  const request = new Request(frontend + '/api/health')
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline') })
  for (const API_ORIGIN of [undefined, 'http://example.com', frontend, env.API_ORIGIN + '/api']) {
    assert.equal((await worker.fetch(request, { API_ORIGIN })).status, 503)
  }
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await worker.fetch(request, env)).status, 502)
})

test('Pages sends registration POST to the API and serves the site from assets', async t => {
  const assets = t.mock.fn(async () => new Response('homepage'))
  const bindings = { ...env, ASSETS: { fetch: assets } }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, env.API_ORIGIN + '/api/register')
    assert.equal(init.method, 'POST')
    assert.equal(init.headers.get('Origin'), frontend)
    assert.equal(init.headers.has('host'), false)
    assert.deepEqual(await new Response(init.body).json(), {})
    return Response.json({ error: 'invalid email' }, { status: 400 })
  })
  const request = new Request(frontend + '/api/register', {
    method: 'POST', body: '{}', headers: { Origin: frontend, Host: 'meet.example.com', 'Content-Type': 'application/json' },
  })
  const response = await worker.fetch(request, bindings)
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'invalid email' })
  assert.equal(assets.mock.callCount(), 0)
  assert.equal(await (await worker.fetch(new Request(frontend + '/'), bindings)).text(), 'homepage')
  assert.equal(assets.mock.callCount(), 1)
  assert.equal(fetch.mock.callCount(), 1)
})

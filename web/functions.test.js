import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequest } from './functions/api/[[path]].js'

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
  const response = await onRequest({ env, request })
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  assert.equal(await response.text(), 'ok')
})

test('Pages rejects invalid upstream settings and reports upstream outages', async t => {
  const request = new Request(frontend + '/api/health')
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline') })
  for (const API_ORIGIN of [undefined, 'http://example.com', frontend, env.API_ORIGIN + '/api']) {
    assert.equal((await onRequest({ env: { API_ORIGIN }, request })).status, 503)
  }
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await onRequest({ env, request })).status, 502)
})

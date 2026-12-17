// Vite copies this Pages advanced-mode worker into the root of dist.
export default {
  fetch(request, env) {
    const incoming = new URL(request.url)
    if (!incoming.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    return forwardApi(request, env, incoming)
  },
}

async function forwardApi(request, env, incoming) {
  let upstream
  try {
    upstream = new URL(env.API_ORIGIN)
    if (upstream.protocol !== 'https:' || upstream.origin === incoming.origin ||
        upstream.pathname !== '/' || upstream.search || upstream.hash || upstream.username || upstream.password) {
      throw new Error()
    }
  } catch {
    return Response.json({ error: 'API_ORIGIN 配置错误' }, { status: 503 })
  }
  upstream.pathname = incoming.pathname
  upstream.search = incoming.search
  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.set('X-Forwarded-Proto', incoming.protocol.slice(0, -1))
  headers.set('Cache-Control', 'no-store')
  try {
    const response = await fetch(upstream, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    })
    return response
  } catch {
    return Response.json({ error: '后端服务暂时不可用' }, { status: 502 })
  }
}

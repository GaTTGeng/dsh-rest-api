import { RestError } from './store.js'

const PREFIX = '/rest-api/api'
const MAX_BODY_BYTES = 64 * 1024

function send(res, status, body, headers = {}) {
  res.statusCode = status
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(body))
}

async function body(req) {
  if (String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RestError('UNSUPPORTED_MEDIA_TYPE', '仅接受 application/json。', 415)
  }
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > MAX_BODY_BYTES) throw new RestError('PAYLOAD_TOO_LARGE', '请求体过大。', 413)
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks, length).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw new RestError('BAD_REQUEST', '请求体必须是合法 JSON 对象。')
  }
}

/** Same-origin browser routes for connection and note management; no arbitrary proxy endpoint. */
export function createApiHandler({ service }) {
  return async function handle(req, res, peer) {
    try {
      if (peer?.principal.kind !== 'owner') throw new RestError('FORBIDDEN', '该页面仅供 DSH 所有者使用。', 403)
      if (!['GET', 'HEAD'].includes(req.method)) {
        const origin = req.headers.origin
        const site = req.headers['sec-fetch-site']
        // Desktop validates its app origin before forwarding, then strips Origin and Fetch Metadata.
        // A custom header keeps writes unavailable to cross-origin simple requests.
        if (req.headers['x-dsh-rest-api'] !== '1' ||
            (origin !== undefined && (!req.headers.host || URL.parse(origin)?.host !== req.headers.host)) ||
            (site !== undefined && site !== 'same-origin')) {
          throw new RestError('FORBIDDEN', '仅接受同源页面发起的修改。', 403)
        }
      }
      const { pathname } = new URL(req.url, 'http://localhost')
      if (!pathname.startsWith(PREFIX)) throw new RestError('NOT_FOUND', '未知接口。', 404)
      const route = pathname.slice(PREFIX.length) || '/'
      const method = req.method
      const allow = (...methods) => {
        if (!methods.includes(method)) throw new RestError('METHOD_NOT_ALLOWED', `仅支持 ${methods.join(', ')}。`, 405)
      }
      if (route === '/' || route === '') {
        allow('GET', 'POST')
        if (method === 'GET') return send(res, 200, { ok: true, connections: await service.list() })
        return send(res, 201, { ok: true, connection: await service.create(await body(req)) })
      }
      const routeMatch = /^\/(connections)\/([^/]+)(?:\/(credential|note))?\/?$/.exec(route)
      if (!routeMatch) throw new RestError('NOT_FOUND', '未知接口。', 404)
      const id = decodeURIComponent(routeMatch[2])
      const resource = routeMatch[3]
      if (!resource) {
        allow('GET', 'PUT', 'DELETE')
        if (method === 'GET') return send(res, 200, { ok: true, connection: await service.get(id) })
        if (method === 'PUT') return send(res, 200, { ok: true, connection: await service.update(id, await body(req)) })
        return send(res, 200, { ok: true, removed: await service.remove(id) })
      }
      if (resource === 'note') {
        allow('GET', 'PUT')
        if (method === 'GET') return send(res, 200, { ok: true, ...await service.readNote({ connection: id }) })
        const input = await body(req)
        if (input.expectedLength !== undefined && !Number.isInteger(input.expectedLength)) throw new RestError('VALIDATION', 'expectedLength 必须为整数。')
        return send(res, 200, { ok: true, ...await service.writeNote({ connection: id, action: 'replace', content: input.content, expectedLength: input.expectedLength }) })
      }
      allow('PUT')
      const { credential } = await body(req)
      if (typeof credential !== 'string' || !credential.trim() || credential.length > 16_384 || /[\r\n\0]/.test(credential)) {
        throw new RestError('VALIDATION', '请输入非空的 Key 或 Token。')
      }
      const existing = await service.get(id)
      if (existing.auth === 'none') throw new RestError('VALIDATION', '该条目未配置鉴权；请先编辑并选择鉴权方式。')
      return send(res, 200, { ok: true, connection: await service.update(id, { credential }) })
    } catch (error) {
      const status = error instanceof RestError ? error.status : 500
      if (status >= 500 && !(error instanceof RestError)) console.error('[rest-api] unexpected browser API failure', error)
      send(res, status, { ok: false, error: { code: error.code ?? 'INTERNAL', message: status === 500 && !(error instanceof RestError) ? '服务器内部错误。' : error.message } })
    }
  }
}

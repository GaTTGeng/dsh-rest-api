import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { RestError } from './store.js'

export const MAX_NOTE_CHARS = 32_000
const MAX_RESPONSE_BYTES = 1024 * 1024

/** Notes are plain UTF-8 files named by the validated connection id. */
export class NoteStore {
  constructor(directory) {
    this.files = join(directory, 'notes')
    this.queues = new Map()
  }

  file(id) {
    if (!/^rest-[a-z0-9]+$/.test(id)) throw new RestError('INVALID_ID', '无效的条目 ID。')
    return join(this.files, `${id}.md`)
  }

  readFile(id) {
    return readFile(this.file(id), 'utf8').then(note => ({ id, note, path: this.file(id) }), error => {
      if (error.code === 'ENOENT') return { id, note: '', path: this.file(id) }
      throw new RestError('NOTE_READ_FAILED', `无法读取备注：${error.message}`, 500)
    })
  }

  read(id) {
    return this.readFile(id)
  }

  /** Serialize read-modify-write per entry. Different entries never block one another. */
  write(id, update) {
    const previous = this.queues.get(id) ?? Promise.resolve()
    const run = previous.then(async () => {
      const { note } = await this.readFile(id)
      const next = update(note)
      if (next.length > MAX_NOTE_CHARS) throw new RestError('NOTE_TOO_LONG', `备注最多 ${MAX_NOTE_CHARS} 字符；请整理已有内容，或为不同任务使用不同条目。`)
      if (next !== note) await this.save(id, next)
      return { id, note: next, path: this.file(id), updatedAt: new Date().toISOString() }
    })
    const tail = run.catch(() => {})
    this.queues.set(id, tail)
    tail.finally(() => {
      if (this.queues.get(id) === tail) this.queues.delete(id)
    })
    return run
  }

  async save(id, note) {
    const target = this.file(id)
    const temporary = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
    await mkdir(this.files, { recursive: true })
    await writeFile(temporary, note, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    try {
      await rename(temporary, target)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {})
      throw new RestError('NOTE_WRITE_FAILED', `无法保存备注：${error.message}`, 500)
    }
  }
}

/** Send one request. Only the chosen connection supplies an origin and credentials. */
export async function sendRequest(connection, credential, args, signal, redactText) {
  const { method = 'GET', path = '/', headers = {}, body, timeoutSeconds = 30 } = args
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) {
    throw new RestError('VALIDATION', '不支持的 HTTP 方法。')
  }
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0 || timeoutSeconds > 120) {
    throw new RestError('VALIDATION', 'timeoutSeconds 必须在 0 到 120 秒之间。')
  }
  if (body !== undefined && (method === 'GET' || method === 'HEAD')) {
    throw new RestError('VALIDATION', `${method} 请求不能携带 body。`)
  }
  let url
  if (typeof path === 'string' && /^[\\/]{2}/.test(path.trim())) throw new RestError('CROSS_ORIGIN', '请使用条目内路径或同源完整 URL。')
  try {
    if (typeof path !== 'string' || !path.trim()) throw new Error('empty path')
    const base = new URL(connection.baseUrl)
    url = /^[a-z][a-z\d+.-]*:/i.test(path) ? new URL(path) : new URL(`${base.pathname.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`, base.origin)
  } catch {
    throw new RestError('INVALID_PATH', 'path 必须是有效的相对路径，或属于已保存地址同一来源的完整 URL。')
  }
  if (url.origin !== new URL(connection.baseUrl).origin) {
    throw new RestError('CROSS_ORIGIN', '请求地址必须与所选条目同源；跨域接口请单独保存为条目。')
  }
  if (url.username || url.password) throw new RestError('VALIDATION', '请使用条目凭据，不要在 path 中放用户名或密码。')
  const out = new Headers({ accept: 'application/json, text/plain, */*' })
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value !== 'string' || !key.trim() || /[\r\n\0]/.test(value) || /[\r\n:]/.test(key)) {
      throw new RestError('VALIDATION', `无效的请求头：${key}`)
    }
    out.append(key, value)
  }
  if (credential && connection.auth === 'bearer') {
    if (out.has('authorization')) throw new RestError('AUTH_HEADER_CONFLICT', '条目已使用 Bearer 鉴权；请移除 headers.Authorization 或修改条目的鉴权方式。')
    out.set('authorization', `Bearer ${credential}`)
  } else if (credential && connection.auth === 'basic') {
    if (out.has('authorization')) throw new RestError('AUTH_HEADER_CONFLICT', '条目已使用 Basic 鉴权；请移除 headers.Authorization 或修改条目的鉴权方式。')
    if (!connection.username) throw new RestError('VALIDATION', 'Basic 鉴权缺少用户名，请先编辑条目补齐用户名。')
    const encoded = Buffer.from(`${connection.username}:${credential}`, 'utf8').toString('base64')
    out.set('authorization', `Basic ${encoded}`)
  } else if (connection.auth === 'header') {
    if (out.has(connection.headerName.toLowerCase())) throw new RestError('AUTH_HEADER_CONFLICT', `条目已使用 ${connection.headerName} 鉴权；请不要手动覆盖该请求头。`)
    if (credential) out.set(connection.headerName, credential)
  }
  let payload
  if (body !== undefined) {
    if (typeof body === 'string') {
      payload = body
      if (!out.has('content-type')) out.set('content-type', 'application/json')
    } else {
      if (!out.has('content-type')) out.set('content-type', 'application/json')
      if (out.get('content-type').toLowerCase().split(';')[0].trim() === 'application/json') {
        payload = JSON.stringify(body)
      } else if (typeof body === 'object' && body !== null && !Array.isArray(body) && Object.values(body).every(v => typeof v === 'string')) {
        const encoded = new URLSearchParams(body)
        if (encoded.size === 0 && Object.keys(body).length !== 0) {
          throw new RestError('VALIDATION', '无法编码请求体；请检查表单字段或改为字符串。')
        }
        payload = encoded.toString()
      } else {
        throw new RestError('VALIDATION', '非 JSON 的 Content-Type 请直接传入字符串 body。')
      }
    }
  }
  const timeout = AbortSignal.timeout(Math.ceil(timeoutSeconds * 1000))
  let response
  const chunks = []
  let bytes = 0
  let truncated = false
  try {
    response = await fetch(url, { method, headers: out, body: payload, redirect: 'manual', signal: AbortSignal.any([signal, timeout]) })
    if (response.body) {
      for await (const chunk of response.body) {
        const remaining = MAX_RESPONSE_BYTES - bytes
        const part = chunk.subarray(0, remaining)
        chunks.push(part)
        bytes += part.length
        if (chunk.length > remaining) {
          truncated = true
          break
        }
      }
    }
  } catch (error) {
    if (timeout.aborted) throw new RestError('REQUEST_TIMEOUT', `请求超时（${timeoutSeconds} 秒）。`, 504)
    if (signal.aborted) throw new RestError('REQUEST_CANCELLED', '请求已取消。', 499)
    throw new RestError('REQUEST_FAILED', `请求未完成：${error.cause?.code || error.message}`, 502)
  }
  const text = Buffer.concat(chunks, bytes).toString('utf8')
  let bodyValue = redactText(text)
  const mediaType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!truncated && (mediaType === 'application/json' || mediaType.endsWith('+json'))) {
    try {
      bodyValue = JSON.parse(bodyValue)
    } catch {}
  }
  return {
    status: response.status,
    ok: response.status >= 200 && response.status < 300,
    method,
    url: redactText(`${url.origin}${url.pathname}${url.search}`),
    contentType: mediaType,
    headers: Object.fromEntries([...response.headers].map(([key, value]) => [key, key === 'set-cookie' ? '[REDACTED]' : redactText(value)])),
    body: bodyValue,
    responseBytes: bytes,
    truncated,
  }
}

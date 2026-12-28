import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { RestError, ConnectionStore } from './store.js'
import { NoteStore, MAX_NOTE_CHARS, sendRequest } from './request.js'

const CREDENTIAL_OWNER = 'dsh-rest-api'
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i

function text(value, field, { required = false, max = 2048 } = {}) {
  if (value === undefined || value === null) value = ''
  if (typeof value !== 'string') throw new RestError('VALIDATION', `${field} 必须是字符串。`)
  value = value.trim()
  if (required && !value) throw new RestError('VALIDATION', `${field} 不能为空。`)
  if (value.length > max) throw new RestError('VALIDATION', `${field} 最长 ${max} 字符。`)
  return value
}

function baseUrl(value) {
  const raw = text(value, 'baseUrl', { required: true })
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new RestError('VALIDATION', 'baseUrl 必须是完整的 http(s) 地址。')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new RestError('VALIDATION', 'baseUrl 只能包含 http(s) 协议、主机及可选的路径前缀，不能包含账号、查询参数或锚点。')
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

function authFields(input, existing) {
  const auth = input.auth === undefined ? existing?.auth ?? 'none' : input.auth
  if (!['none', 'bearer', 'basic', 'header'].includes(auth)) throw new RestError('VALIDATION', 'auth 仅支持 none、bearer、basic 或 header。')
  const headerName = auth === 'header'
    ? (input.headerName === undefined ? existing?.headerName ?? '' : text(input.headerName, 'headerName', { required: true }))
    : undefined
  if (headerName !== undefined && (!HEADER_NAME.test(headerName) || ['authorization', 'proxy-authorization'].includes(headerName.toLowerCase()))) {
    throw new RestError('VALIDATION', '自定义鉴权头必须是单个合法请求头名称；Authorization 请使用 bearer 或 basic 方式。')
  }
  const username = auth === 'basic'
    ? (input.username === undefined ? existing?.username ?? '' : text(input.username, 'username', { required: true, max: 256 }))
    : undefined
  if (username !== undefined && (!username || /[:\r\n\0]/.test(username))) {
    throw new RestError('VALIDATION', 'Basic 鉴权需要非空用户名，且不能包含冒号或控制字符。')
  }
  return { auth, ...(headerName ? { headerName } : {}), ...(username ? { username } : {}) }
}

function secretValue(input, field = 'credential') {
  const value = input[field]
  if (typeof value !== 'string' || !value.trim()) throw new RestError('VALIDATION', '请输入非空的 Key 或 Token。')
  if (value.length > 16_384 || /[\r\n\0]/.test(value)) throw new RestError('VALIDATION', 'Key 或 Token 过长或包含控制字符。')
  return value.trim()
}

function redact(text, secrets) {
  for (const secret of secrets) {
    if (secret) text = text.split(secret).join('[REDACTED]')
  }
  return text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/-]+=*/gi, '$1 [REDACTED]')
}

/** Shared Host API for the management page and the three model tools. */
export class RestService {
  constructor(ctx, directory) {
    this.ctx = ctx
    this.connections = new ConnectionStore(join(directory, 'connections.json'))
    this.notes = new NoteStore(directory)
  }

  async ensureCredentials() {
    if (!this.ctx.credentials?.modifyRecord) throw new RestError('CREDENTIAL_STORE_UNAVAILABLE', '当前环境没有可用的凭据库，无法保存或读取 Key/Token。', 503)
  }

  async setCredential(id, value) {
    await this.ensureCredentials()
    await this.ctx.credentials.modifyRecord(`${CREDENTIAL_OWNER}/${id}`, async () => ({ kind: 'api-key', key: value }))
  }

  async readCredential(id) {
    await this.ensureCredentials()
    const record = await this.ctx.credentials.readRecord(`${CREDENTIAL_OWNER}/${id}`)
    return record?.kind === 'api-key' && record.key ? record.key : undefined
  }

  async hasCredential(id) {
    try {
      return Boolean(await this.readCredential(id))
    } catch {
      return false
    }
  }

  async publicEntry(connection) {
    const { id, name, baseUrl, auth, headerName, username } = connection
    return {
      id, name, baseUrl, auth,
      ...(headerName ? { headerName } : {}),
      ...(username ? { username } : {}),
      credentialConfigured: auth !== 'none' && await this.hasCredential(id),
    }
  }

  async list() {
    const entries = await this.connections.list()
    return Promise.all(entries.map(c => this.publicEntry(c)))
  }

  async get(ref) {
    return this.publicEntry(await this.connections.find(ref))
  }

  async create(input) {
    await this.ensureCredentials()
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RestError('VALIDATION', '请提供连接字段。')
    const name = text(input.name, 'name', { required: true, max: 120 })
    const connection = { id: `rest-${randomBytes(5).toString('hex')}`, name, baseUrl: baseUrl(input.baseUrl), ...authFields(input) }
    const secret = connection.auth === 'none' ? undefined : secretValue(input)
    if (connection.auth !== 'none') await this.ensureCredentials()
    let written = false
    try {
      return await this.connections.change(async entries => {
        if (entries.some(c => c.name.toLowerCase() === connection.name.toLowerCase())) throw new RestError('DUPLICATE_NAME', '已有同名条目，请改名或编辑原条目。', 409)
        entries.push(connection)
        try {
          if (secret) await this.setCredential(connection.id, secret)
        } catch (error) {
          throw new RestError('CREDENTIAL_WRITE_FAILED', `凭据保存失败：${error.message}`, 503)
        }
        written = true
        return this.publicEntry(connection)
      })
    } catch (error) {
      // Do not leave a freshly generated orphan credential when the metadata write fails.
      if (written && secret) await this.ctx.credentials.deleteRecord(`${CREDENTIAL_OWNER}/${connection.id}`).catch(() => {})
      throw error
    }
  }

  async update(ref, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RestError('VALIDATION', '请提供要修改的字段。')
    const current = await this.connections.find(ref)
    let secret
    if (input.credential !== undefined && input.credential !== null && input.credential !== '') secret = secretValue(input)
    if (input.clearCredential !== undefined && typeof input.clearCredential !== 'boolean') throw new RestError('VALIDATION', 'clearCredential 必须是布尔值。')
    if (input.clearCredential && secret) throw new RestError('VALIDATION', '不能同时替换和清除凭据。')
    return this.connections.change(async entries => {
      const index = entries.findIndex(c => c.id === current.id)
      if (index < 0) throw new RestError('NOT_FOUND', '条目已被删除。', 404)
      const previous = entries[index]
      const next = { ...previous, ...authFields(input, previous) }
      if (input.name !== undefined) next.name = text(input.name, 'name', { required: true, max: 120 })
      if (input.baseUrl !== undefined) next.baseUrl = baseUrl(input.baseUrl)
      if (next.auth !== 'header') delete next.headerName
      if (next.auth !== 'basic') delete next.username
      if (next.auth === 'none' && secret) throw new RestError('VALIDATION', '请先选择鉴权方式再设置凭据。')
      if (input.clearCredential && next.auth !== 'none') throw new RestError('VALIDATION', '清除凭据时请将鉴权方式设为 none。')
      if (next.auth !== 'none' && previous.auth !== 'none' && !secret && new URL(next.baseUrl).origin !== new URL(previous.baseUrl).origin) {
        throw new RestError('VALIDATION', '更换接口来源时需要重新填写 Key 或 Token。')
      }
      if (entries.some((c, i) => i !== index && c.name.toLowerCase() === next.name.toLowerCase())) throw new RestError('DUPLICATE_NAME', '已有同名条目。', 409)
      entries[index] = next
      if (secret) {
        try {
          await this.setCredential(next.id, secret)
        } catch (error) {
          throw new RestError('CREDENTIAL_WRITE_FAILED', `凭据保存失败：${error.message}`, 503)
        }
      } else if (next.auth === 'none' && previous.auth !== 'none') {
        await this.ctx.credentials.deleteRecord(`${CREDENTIAL_OWNER}/${current.id}`)
      }
      return this.publicEntry(next)
    })
  }

  async remove(ref) {
    const current = await this.connections.find(ref)
    return this.connections.change(async entries => {
      const index = entries.findIndex(c => c.id === current.id)
      if (index < 0) throw new RestError('NOT_FOUND', '条目已被删除。', 404)
      const result = await this.publicEntry(current)
      entries.splice(index, 1)
      await this.ctx.credentials?.deleteRecord(`${CREDENTIAL_OWNER}/${current.id}`)
      return result
    })
  }

  async request(args, signal) {
    const { connection: ref, ...input } = args ?? {}
    const connection = await this.connections.find(ref)
    const credential = connection.auth === 'none' ? undefined : await this.readCredential(connection.id)
    if (connection.auth !== 'none' && !credential) throw new RestError('CREDENTIAL_MISSING', `条目「${connection.name}」缺少 Key/Token，请先在管理页填写或更换凭据。`, 409)
    const basicEncoded = connection.auth === 'basic' && connection.username && credential
      ? Buffer.from(`${connection.username}:${credential}`, 'utf8').toString('base64')
      : undefined
    const secrets = credential
      ? [...new Set([credential, JSON.stringify(credential).slice(1, -1), encodeURIComponent(credential), ...(basicEncoded ? [basicEncoded] : [])])]
      : []
    return sendRequest(connection, credential, input, signal, value => redact(value, secrets))
  }

  async readNote(args) {
    const entry = await this.connections.find(args?.connection)
    const { note } = await this.notes.read(entry.id)
    const offset = args?.offset ?? 0
    const limit = args?.limit ?? MAX_NOTE_CHARS
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > MAX_NOTE_CHARS) {
      throw new RestError('VALIDATION', `offset 必须为非负整数，limit 必须为 1 到 ${MAX_NOTE_CHARS} 的整数。`)
    }
    return { connection: entry.id, note: note.slice(offset, offset + limit), offset, totalChars: note.length, nextOffset: offset + limit < note.length ? offset + limit : null }
  }

  async writeNote(args) {
    const entry = await this.connections.find(args?.connection)
    const action = args?.action ?? 'append'
    if (!['append', 'replace'].includes(action)) throw new RestError('VALIDATION', '备注操作仅支持 append 或 replace。')
    if (typeof args.content !== 'string') throw new RestError('VALIDATION', '请提供备注正文。')
    const content = args.content
    return this.notes.write(entry.id, note => {
      if (action === 'append') return content ? (note ? `${note}\n\n${content}` : content) : note
      if (args.expectedLength !== undefined && args.expectedLength !== note.length) throw new RestError('NOTE_CHANGED', '备注已被修改，请先重新读取再替换。', 409)
      return content
    })
  }
}

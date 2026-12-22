import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'

export class RestError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** One small JSON document for connection metadata. Secrets live in ctx.credentials. */
export class ConnectionStore {
  constructor(file) {
    this.file = file
    this.entries = []
    this.loaded = false
    this.loading = undefined
    this.queue = Promise.resolve()
    this.listeners = new Set()
  }

  async ensure() {
    if (this.loaded) return
    if (this.loading !== undefined) return this.loading
    const pending = this.load()
    this.loading = pending
    pending.catch(() => { if (this.loading === pending) this.loading = undefined })
    return pending
  }

  async load() {
    if (this.loaded) return
    try {
      let raw = null
      try { raw = await readFile(this.file, 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
      const parsed = raw === null ? { version: 1, connections: [] } : JSON.parse(raw)
      if (parsed.version !== 1 || !Array.isArray(parsed.connections)) throw new Error('unsupported format')
      if (!parsed.connections.every(c => typeof c?.id === 'string' && /^rest-[a-z0-9]+$/.test(c.id))) throw new Error('invalid connection id')
      this.entries = parsed.connections
      this.loaded = true
    } catch (error) {
      this.loading = undefined
      if (error.code !== 'ENOENT') throw new RestError('STORE_READ_FAILED', `无法读取连接存储：${error.message}`, 500)
    }
  }

  async list() {
    await this.ensure()
    return structuredClone(this.entries)
  }

  onChange(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async find(ref) {
    const entries = await this.list()
    const key = String(ref ?? '').trim()
    if (!key) throw new RestError('VALIDATION', '请提供条目 ID。')
    const item = entries.find(c => c.id === key) ?? entries.find(c => c.name.toLowerCase() === key.toLowerCase())
    if (!item) throw new RestError('NOT_FOUND', `找不到条目「${key}」。请先查询已保存的条目。`, 404)
    return item
  }

  // Mutations are serialized; each only sees the previous committed metadata.
  change(operation) {
    const run = this.queue.then(async () => {
      await this.ensure()
      const next = structuredClone(this.entries)
      const result = await operation(next)
      const committed = structuredClone(next)
      await this.persist(committed)
      this.entries = committed
      for (const listener of this.listeners) listener(committed)
      return result
    })
    this.queue = run.catch(() => {})
    return run
  }

  async persist(connections) {
    const target = this.file
    const directory = dirname(target)
    const temporary = `${target}.${process.pid}.${randomBytes(5).toString('hex')}.tmp`
    try {
      await mkdir(directory, { recursive: true })
      await writeFile(temporary, `${JSON.stringify({ version: 1, connections }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      await rename(temporary, target)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {})
      throw new RestError('STORE_WRITE_FAILED', `无法保存连接存储：${error.message}`, 500)
    }
  }
}

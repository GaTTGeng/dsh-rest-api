import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { RestService } from './lib/service.js'
import { RestError } from './lib/store.js'
import { createApiHandler } from './lib/api.js'

export const inject = ['tools', 'webServer', 'credentials', 'systemPrompt', 'commands']

const TEXT = text => [{ type: 'text', text }]
const ENTRY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['id', 'name', 'baseUrl', 'auth', 'credentialConfigured', 'hasNote', 'noteLength'],
  properties: {
    id: { type: 'string' }, name: { type: 'string' }, baseUrl: { type: 'string' },
    auth: { type: 'string', enum: ['none', 'bearer', 'basic', 'header'] }, headerName: { type: 'string' }, username: { type: 'string' },
    credentialConfigured: { type: 'boolean' }, hasNote: { type: 'boolean' }, noteLength: { type: 'integer' },
  },
}

export function apply(ctx) {
  const directory = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'rest-api')
  const service = new RestService(ctx, directory)
  ctx.effect(() => registerConnectionCommands(ctx.commands, service), 'rest-api: slash commands')
  const register = definition => ctx.effect(() => ctx.tools.register(definition), `rest-api: ${definition.name}`)
  const renderJson = value => TEXT(JSON.stringify(value, null, 2))
  const indexNotes = async value => {
    const entries = Array.isArray(value) ? value : [value.removed ?? value]
    return Promise.all(entries.map(async entry => {
      const { note } = await service.notes.read(entry.id)
      return { ...entry, hasNote: note.length > 0, noteLength: note.length }
    })).then(list => Array.isArray(value) ? list : value.removed ? { removed: list[0] } : list[0])
  }

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'rest-api.notes',
    order: 52,
    text: [
      'REST API plugin: connection metadata includes hasNote and noteLength, never the note text.',
      'Before a task on a saved connection with hasNote=true, you may call rest_note action=read to retrieve its prior task summary. Read on demand, not on every request.',
      'Do not write a note after each HTTP call. At the end of a completed task, summarize the outcome and next steps with rest_note append, preserving existing notes. Do not record secrets.',
    ].join('\n'),
  }), 'rest-api: note guidance')

  register({
    name: 'rest_manage',
    description: '管理已保存的 REST 条目（名称、基础地址、鉴权和独立凭据）。list 不返回凭据或备注正文，只说明 hasNote/noteLength；get 可按 ID 或名称查看。有备注时可用 rest_note 按需读取，不自动加载全部总结。create 保存新条目；update 仅改所给字段，不传 credential 即保留已有凭据。删除条目同时删除其凭据，保留本地备注。需要用户填写或更换凭据时请让用户在「REST API」页操作，不要让用户把密钥发到聊天中。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'delete'] },
        id: { type: 'string', description: 'get、update、delete 时的条目 ID 或唯一名称。' },
        name: { type: 'string', description: 'create 或 update 的显示名称。' },
        baseUrl: { type: 'string', description: 'create 必需，update 可选。完整 HTTP(S) 基础地址，例如 https://api.example.com/v1；不含查询参数或凭据。' },
        auth: { type: 'string', enum: ['none', 'bearer', 'basic', 'header'], description: '鉴权方式；bearer 注入 Authorization: Bearer <token>，basic 注入 Authorization: Basic <base64(username:credential)>，header 注入自定义鉴权头，none 无鉴权。' },
        username: { type: 'string', description: 'auth=basic 时的用户名（不能包含冒号）；密码或 API Token 仍通过 credential 保存。' },
        headerName: { type: 'string', description: 'auth=header 时的自定义头名，例如 X-API-Key；Bearer / Basic 均使用 Authorization，不设置此项。' },
        credential: { type: 'string', description: '用户明确要求在模型工具中设置新 Key/Token 时传入。write-only，绝不写入结果或备注。未要求更改时省略。' },
        clearCredential: { type: 'boolean', description: '仅 update：auth=none 时清除旧凭据；true 时不能同时传 credential。' },
      },
    },
    output: {
      schema: {
        oneOf: [{ type: 'array', items: ENTRY_SCHEMA }, ENTRY_SCHEMA, { type: 'object', required: ['removed'], additionalProperties: false, properties: { removed: ENTRY_SCHEMA } }],
      },
      render: (_, value) => renderJson(value),
    },
    isConcurrencySafe: args => ['list', 'get'].includes(args?.action),
    async execute(args, exec) {
      const { action, id, ...input } = args
      let result
      if (action === 'list') result = await service.list()
      else if (action === 'get') result = await service.get(id)
      else if (action === 'create') result = await service.create(input)
      else if (action === 'update') result = await service.update(id, input)
      else if (action === 'delete') result = { removed: await service.remove(id) }
      else throw new RestError('VALIDATION', '未知管理操作。')
      return indexNotes(result)
    },
  })

  register({
    name: 'rest_request',
    description: '使用指定已保存条目发起一次 REST API 请求，插件注入该条目的鉴权并返回 HTTP 状态、响应头和响应正文。支持 HTTP(S) 及 2xx 以外的响应；HTTP 错误会正常返回，网络/配置错误才会失败。请求只允许所选条目的同一来源，不会自动跟随重定向或访问别的域。请求成功不等于用户任务完成，不要每次调用都更新备注。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['connection', 'path'],
      properties: {
        connection: { type: 'string', description: '已保存条目的 ID 或唯一名称。' },
        method: { type: 'string', enum: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], description: 'HTTP 方法，默认 GET。' },
        path: { type: 'string', description: '相对所选 baseUrl 的路径与查询串，如 /users?page=2（访问 https://api.example.com/v1/users?page=2）。也可以传同源的完整 URL，此时不再拼接 baseUrl 路径。' },
        headers: { type: 'object', additionalProperties: { type: 'string' }, description: '额外请求头。不能覆盖条目自动注入的鉴权头；需要不同鉴权方式时用 rest_manage。' },
        body: { description: 'JSON 值，默认 Content-Type: application/json。字符串按原文发送。GET/HEAD 不允许 body。' },
        timeoutSeconds: { type: 'number', description: '请求超时秒数，默认 30，范围 (0, 120]。' },
      },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        required: ['status', 'ok', 'method', 'url', 'contentType', 'headers', 'body', 'responseBytes', 'truncated'],
        properties: {
          status: { type: 'integer' }, ok: { type: 'boolean' }, method: { type: 'string' }, url: { type: 'string' },
          contentType: { type: 'string' }, headers: { type: 'object' }, body: {},
          responseBytes: { type: 'integer' }, truncated: { type: 'boolean' },
        },
      },
      render: (_, value) => renderJson(value),
    },
    async execute(args, exec) { return service.request(args, exec.signal) },
  })

  register({
    name: 'rest_note',
    description: '按需读写条目备注；备注正文不会自动加载，只有 read 才返回。rest_manage 的 hasNote/noteLength 表明是否有总结，可据此在相关任务开始或需要历史时读取，不必每次调用接口都读。仅在相关任务完成时 append 总结成果、关键结果、后续注意事项和必要的非敏感参数，不记录每次接口调用。保留用户原有笔记；replace 是全文替换，需先 read 并传 expectedLength。不写密钥、Authorization 或响应里的敏感信息。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['connection', 'action'],
      properties: {
        connection: { type: 'string', description: '备注所属条目的 ID 或唯一名称。' },
        action: { type: 'string', enum: ['read', 'append', 'replace'], description: 'read 读取；append 在末尾追加；replace 用 content 替换全部内容，content 为空字符串可清空。' },
        content: { type: 'string', description: 'append 为任务总结正文；replace 为完整新备注；read 忽略此项。' },
        expectedLength: { type: 'integer', description: '仅 replace：读取时返回的 totalChars；若备注已有变化则拒绝覆盖。' },
        offset: { type: 'integer', description: '仅 read：起始字符偏移，默认 0。' },
        limit: { type: 'integer', description: '仅 read：最多返回字符数，默认 32000。' },
      },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false, required: ['connection', 'totalChars'],
        properties: { connection: { type: 'string' }, note: { type: 'string' }, offset: { type: 'integer' }, totalChars: { type: 'integer' }, nextOffset: { oneOf: [{ type: 'integer' }, { type: 'null' }] } },
      },
      render: (_, value) => renderJson(value),
    },
    isConcurrencySafe: args => args?.action === 'read',
    async execute(args) {
      if (args.action === 'read') return service.readNote(args)
      const { id, note } = await service.writeNote(args)
      return { connection: id, totalChars: note.length }
    },
  })

  const handler = createApiHandler({ service })
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: '/rest-api/api', auth: 'required', handler }), 'rest-api: browser API')
}

function registerConnectionCommands(commands, service) {
  const registered = new Map()
  let stopped = false
  let initializedByChange = false

  function sync(entries) {
    const byId = new Map(entries.map(entry => [entry.id, entry]))
    for (const [id, command] of registered) {
      if (byId.get(id)?.name === command.name) continue
      command.dispose()
      registered.delete(id)
    }
    for (const { id, name } of entries) {
      if (registered.has(id)) continue
      try {
        const dispose = commands.register({
          name: id,
          description: `REST API · ${name}`,
          input: { hint: '[任务]' },
          async handler({ agent, rawInput }) {
            const entry = await service.get(id)
            if (entry.id !== id) return { kind: 'error', text: '该 REST API 条目已被删除。' }
            if (entry.auth !== 'none' && !entry.credentialConfigured) {
              return { kind: 'error', text: `请先在 REST API 管理页为「${entry.name}」填写 Key / Token。` }
            }
            const { note } = await service.notes.read(id)
            const task = rawInput.trim()
            const context = `当前选中的 REST API 条目是 ${JSON.stringify(entry.name)}（ID：${id}）。使用 rest_request 时将 connection 设为该 ID。` +
              (note.length ? ' 此条目已有任务备注，如有需要，请先通过 rest_note 的 read 操作读取。' : '')
            const message = { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: TEXT(task ? `${context}\n\n任务：${task}` : context) }
            if (task) agent.followup(message)
            else agent.inject(message)
            return { kind: 'success', text: task ? `已将「${entry.name}」和任务发给模型。` : `已选择「${entry.name}」。现在可以输入任务。` }
          },
        })
        registered.set(id, { name, dispose })
      } catch (error) {
        console.error(`[rest-api] 无法注册命令 /${id}`, error)
      }
    }
  }

  const unsubscribe = service.connections.onChange(entries => {
    initializedByChange = true
    sync(entries)
  })
  service.connections.list().then(entries => {
    if (!stopped && !initializedByChange) sync(entries)
  }).catch(error => {
    if (!stopped) console.error('[rest-api] 无法加载条目命令', error)
  })
  return () => {
    stopped = true
    unsubscribe()
    for (const { dispose } of registered.values()) dispose()
    registered.clear()
  }
}

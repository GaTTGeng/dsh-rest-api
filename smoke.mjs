import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from './index.js'

const root = await mkdtemp(join(tmpdir(), 'dsh-rest-api-test-'))
process.env.DSH_HOME = root
const deadline = setTimeout(() => { console.error('Integration test timed out'); process.exit(2) }, 12000)
const tools = new Map()
const prompt = new Map()
const credentials = new Map()
const cleanups = []
const received = []
let uiRoute
const bearer = 'example-bearer-token'
const custom = 'example-custom-key'
const basicUser = 'ci-bot'
const basicPass = 'example-basic-token'
const basicEncoded = Buffer.from(`${basicUser}:${basicPass}`, 'utf8').toString('base64')
const server = createServer(async (req, res) => {
  if (req.url.startsWith('/rest-api/api')) {
    return uiRoute.handler(req, res, req.headers['x-test-user'] ? { principal: { kind: 'owner' } } : undefined)
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = Buffer.concat(chunks).toString('utf8')
  received.push({ url: req.url, method: req.method, headers: req.headers, payload })
  if (req.url === '/v1/redirect') { res.writeHead(302, { location: '/v1/whoami' }); res.end(); return }
  if (req.url === '/v1/slow') { setTimeout(() => res.end('late'), 400); return }
  if (req.url === '/v1/text') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return }
  if (req.url === '/v1/cookie') { res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'session=example-session' }); res.end(JSON.stringify({ authorization: `Bearer ${bearer}` })); return }
  if (req.url === '/v1/basic-echo') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ authorization: req.headers.authorization, rawEncoded: basicEncoded })); return }
  if (req.url === '/v1/empty') { res.writeHead(204); res.end(); return }
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ ok: true, path: req.url, method: req.method, authorization: req.headers.authorization, apiKey: req.headers['x-api-key'], payload }))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
try {
  const ctx = {
    commands: { register: command => {
      assert.equal(commands.has(command.name), false)
      commands.set(command.name, command)
      return () => commands.delete(command.name)
    } },
    credentials: {
      modifyRecord: async (key, fn) => { const next = await fn(credentials.get(key)); if (next) credentials.set(key, next); return next },
      readRecord: async key => credentials.get(key),
      deleteRecord: async key => { credentials.delete(key) },
    },
    tools: { register: def => { tools.set(def.name, def); return () => tools.delete(def.name) } },
    systemPrompt: { section: def => { prompt.set(def.name, def); return () => prompt.delete(def.name) } },
    webServer: { register: route => { uiRoute = route; return () => { uiRoute = undefined } } },
    effect: fn => { const off = fn(); if (off) cleanups.push(off) },
  }
  const commands = new Map()
  apply(ctx)
  assert.equal(uiRoute.auth, 'required')
  assert.deepEqual([...tools.keys()].sort(), ['rest_manage', 'rest_note', 'rest_request'])
  const runTool = (name, args) => tools.get(name).execute(args, { signal: new AbortController().signal })
  const expectError = async (name, args, code) => {
    try { await runTool(name, args) } catch (error) { assert.equal(error.code, code); return }
    assert.fail('Expected error: ' + code)
  }
  const main = await runTool('rest_manage', { action: 'create', name: 'Main', baseUrl: `${origin}/v1/`, auth: 'bearer', credential: bearer })
  await runTool('rest_manage', { action: 'create', name: 'Custom', baseUrl: `${origin}/v1`, auth: 'header', headerName: 'X-API-Key', credential: custom })
  const open = (await runTool('rest_manage', { action: 'create', name: 'Public', baseUrl: origin, auth: 'none' })).id
  await expectError('rest_manage', { action: 'create', name: 'Main', baseUrl: origin, auth: 'none' }, 'DUPLICATE_NAME')
  await expectError('rest_manage', { action: 'create', name: 'bad', baseUrl: 'file:///etc/passwd' }, 'VALIDATION')
  await expectError('rest_manage', { action: 'create', name: 'bad', baseUrl: `${origin}/?token=secret` }, 'VALIDATION')
  await expectError('rest_manage', { action: 'create', name: 'bad', baseUrl: origin, auth: 'header', headerName: 'Authorization', credential: custom }, 'VALIDATION')
  await expectError('rest_manage', { action: 'create', name: 'bad-basic-empty', baseUrl: origin, auth: 'basic', credential: basicPass }, 'VALIDATION')
  await expectError('rest_manage', { action: 'create', name: 'bad-basic-colon', baseUrl: origin, auth: 'basic', username: 'a:b', credential: basicPass }, 'VALIDATION')
  const basicEntry = await runTool('rest_manage', { action: 'create', name: 'BasicApi', baseUrl: `${origin}/v1`, auth: 'basic', username: basicUser, credential: basicPass })
  assert.equal(basicEntry.auth, 'basic')
  assert.equal(basicEntry.username, basicUser)
  assert.equal(basicEntry.credentialConfigured, true)
  const missing = await runTool('rest_manage', { action: 'create', name: 'Missing', baseUrl: `${origin}/v1`, auth: 'none' })
  await runTool('rest_manage', { action: 'update', id: missing.id, auth: 'bearer' })
  assert.equal((await runTool('rest_manage', { action: 'list' })).length, 5)
  assert.equal((await runTool('rest_manage', { action: 'get', id: 'Missing' })).credentialConfigured, false)

  let r = await runTool('rest_request', { connection: main.id, path: 'whoami', method: 'POST', headers: { 'X-Test': 'a' }, body: { hello: '世界' } })
  assert.equal(r.status, 200)
  assert.equal(received.at(-1).url, '/v1/whoami')
  assert.equal(received.at(-1).headers.authorization, `Bearer ${bearer}`)
  assert.equal(received.at(-1).headers['x-test'], 'a')
  assert.deepEqual(JSON.parse(r.body.payload), { hello: '世界' })
  assert.equal(r.body.authorization, 'Bearer [REDACTED]')
  await expectError('rest_request', { connection: main.id, path: '/whoami', headers: { authorization: 'Bearer other' } }, 'AUTH_HEADER_CONFLICT')
  await expectError('rest_request', { connection: main.id, path: '//other.example.test/whoami' }, 'CROSS_ORIGIN')
  await expectError('rest_request', { connection: main.id, path: 'https://example.test/x' }, 'CROSS_ORIGIN')
  const redirectsBefore = received.length
  assert.equal((await runTool('rest_request', { connection: main.id, path: '/redirect' })).status, 302)
  assert.equal(received.length, redirectsBefore + 1)
  await expectError('rest_request', { connection: main.id, path: 'slow', timeoutSeconds: 0.04 }, 'REQUEST_TIMEOUT')
  await expectError('rest_request', { connection: main.id, path: 'whoami', method: 'GET', body: {} }, 'VALIDATION')
  await expectError('rest_request', { connection: missing.id, path: 'whoami' }, 'CREDENTIAL_MISSING')
  r = await runTool('rest_request', { connection: main.id, path: `${origin}/v1/text` })
  assert.equal(r.body, 'ok')
  r = await runTool('rest_request', { connection: open, path: '/v1/whoami' })
  assert.equal(r.body.authorization, undefined)
  r = await runTool('rest_request', { connection: 'custom', path: 'text', method: 'HEAD' })
  assert.equal(r.body, '')
  assert.equal(received.at(-1).headers['x-api-key'], custom)
  r = await runTool('rest_request', { connection: main.id, path: 'empty' })
  assert.equal(r.status, 204)
  r = await runTool('rest_request', { connection: main.id, path: '/cookie' })
  assert.equal(r.headers['set-cookie'], '[REDACTED]')
  assert.equal(r.body.authorization, 'Bearer [REDACTED]')
  r = await runTool('rest_request', { connection: basicEntry.id, path: 'basic-echo' })
  assert.equal(r.status, 200)
  assert.equal(received.at(-1).headers.authorization, `Basic ${basicEncoded}`)
  assert.equal(r.body.authorization, 'Basic [REDACTED]')
  assert.equal(r.body.rawEncoded, '[REDACTED]')
  await expectError('rest_request', { connection: basicEntry.id, path: '/whoami', headers: { authorization: 'Basic other' } }, 'AUTH_HEADER_CONFLICT')
  const clearedBasic = await runTool('rest_manage', { action: 'update', id: basicEntry.id, auth: 'none', clearCredential: true })
  assert.equal('username' in clearedBasic, false)
  assert.equal(clearedBasic.credentialConfigured, false)
  const promptText = prompt.get('rest-api.notes').text
  assert.equal(promptText.includes('created item A'), false)
  const note = await runTool('rest_note', { connection: main.id, action: 'append', content: '任务完成：已创建示例条目 A，后续使用其 ID 更新。' })
  assert.equal('note' in note, false)
  const indexed = await runTool('rest_manage', { action: 'get', id: main.id })
  assert.equal(indexed.hasNote, true); assert.equal(indexed.noteLength, note.totalChars)
  assert.equal(JSON.stringify(indexed).includes('示例条目 A'), false)
  assert.equal(promptText.includes('示例条目 A'), false)
  const loaded = await runTool('rest_note', { connection: main.id, action: 'read' })
  assert.equal(loaded.note, '任务完成：已创建示例条目 A，后续使用其 ID 更新。')
  await runTool('rest_note', { connection: main.id, action: 'append', content: '下一项：核对结果。' })
  const appended = await runTool('rest_note', { connection: main.id, action: 'read' })
  assert.equal(appended.note, `${loaded.note}\n\n下一项：核对结果。`)
  assert.equal(await readFile(join(root, 'rest-api', 'notes', `${main.id}.md`), 'utf8'), appended.note)
  assert.equal(JSON.parse(await readFile(join(root, 'rest-api', 'connections.json'), 'utf8')).connections.length, 5)
  await expectError('rest_note', { connection: main.id, action: 'replace', content: '过期内容', expectedLength: 0 }, 'NOTE_CHANGED')
  await expectError('rest_note', { connection: main.id, action: 'append', content: 'x'.repeat(32_001) }, 'NOTE_TOO_LONG')
  const browserApi = (path = '', method = 'GET', value, sourceHeaders = { origin }, requestMarker = { 'x-dsh-rest-api': '1' }) => fetch(`${origin}/rest-api/api${path}`, {
    method,
    headers: { 'x-test-user': 'owner', 'content-type': 'application/json', ...sourceHeaders, ...requestMarker },
    body: value === undefined ? undefined : JSON.stringify(value),
  })
  assert.equal((await fetch(`${origin}/rest-api/api`)).status, 403)
  assert.equal((await fetch(`${origin}/rest-api/api`, { method: 'POST', headers: { 'x-dsh-rest-api': '1' } })).status, 403)
  assert.equal((await browserApi('', 'POST', {}, { origin: 'https://untrusted.invalid' })).status, 403)
  assert.equal((await browserApi('', 'POST', {}, { origin: 'null' })).status, 403)
  assert.equal((await browserApi('', 'POST', {}, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await browserApi('', 'POST', {}, {}, {})).status, 403)
  // Electron forwards owner authentication and our header, but strips Origin and Sec-Fetch-Site.
  const created = await browserApi('', 'POST', { name: 'Desktop form', baseUrl: origin, auth: 'bearer', credential: bearer }, {})
  assert.equal(created.status, 201)
  const { connection } = await created.json()
  assert.equal(connection.credentialConfigured, true)
  assert.equal('credential' in connection, false)
  const createdBasic = await browserApi('', 'POST', { name: 'Desktop basic', baseUrl: origin, auth: 'basic', username: basicUser, credential: basicPass }, {})
  assert.equal(createdBasic.status, 201)
  const { connection: basicConn } = await createdBasic.json()
  assert.equal(basicConn.auth, 'basic')
  assert.equal(basicConn.username, basicUser)
  assert.equal(basicConn.credentialConfigured, true)
  assert.equal((await browserApi(`/connections/${basicConn.id}`, 'DELETE')).status, 200)
  const path = `/connections/${connection.id}`
  assert.equal((await browserApi(path, 'PUT', { name: 'Browser edit' }, { origin, 'sec-fetch-site': 'same-origin' })).status, 200)
  assert.equal((await browserApi(`${path}/note`, 'PUT', { content: 'Browser note', expectedLength: 0 })).status, 200)
  assert.equal((await (await browserApi(`${path}/note`)).json()).note, 'Browser note')
  assert.equal(commands.get(connection.id).description, 'REST API · Browser edit')
  const sent = []
  const agent = { inject: message => sent.push(['inject', message]), followup: message => sent.push(['followup', message]) }
  const command = commands.get(connection.id)
  assert.equal((await command.handler({ agent, rawInput: ' ' })).kind, 'success')
  assert.equal((await command.handler({ agent, rawInput: '读取 /items' })).kind, 'success')
  assert.deepEqual(sent.map(([kind]) => kind), ['inject', 'followup'])
  const context = sent[0][1].content[0].text
  assert.ok(context.includes(connection.id) && context.includes('rest_note'))
  assert.ok(!context.includes('Browser note') && !context.includes(bearer))
  assert.ok(sent[1][1].content[0].text.includes('读取 /items'))
  assert.equal((await commands.get(missing.id).handler({ agent, rawInput: '读取 /items' })).kind, 'error')
  assert.equal(sent.length, 2)
  assert.equal((await browserApi(path, 'DELETE')).status, 200)
  assert.equal(credentials.has(`dsh-rest-api/${connection.id}`), false)
  assert.equal(commands.has(connection.id), false)
  for (const off of cleanups.splice(0).reverse()) off()
  assert.equal(commands.size, 0)
  const ready = new Promise(resolve => {
    apply({ ...ctx, commands: { register(command) {
      const off = ctx.commands.register(command)
      if (command.name === main.id) resolve()
      return off
    } } })
  })
  await ready
  assert.equal(commands.get(main.id).description, 'REST API · Main')
  console.log('✓ REST requests, credentials, notes, management routes and slash commands')
} finally {
  clearTimeout(deadline)
  for (const off of cleanups.reverse()) off()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(root, { recursive: true, force: true })
}

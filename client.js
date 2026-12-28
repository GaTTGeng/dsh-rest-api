window.__ModuleLoader__.load({
  id: 'dsh-rest-api',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef, useState } = React
    const h = React.createElement
    const NS = 'rest-api'
    const API = 'rest-api/api'
    const zh = {
      title: 'REST API', intro: '管理接口地址与凭据，查看模型记录的任务备注。',
      connections: '接口条目', newEntry: '新增条目', refresh: '刷新', noEntries: '还没有保存的接口条目。', noEntriesHint: '新增一个地址和 Key/Token，模型就可以使用对应条目调用接口。',
      emptyNote: '还没有任务备注。模型会在任务收尾时总结已完成的成果。', note: '任务备注', noteHint: '每个条目独立保存。模型只看到有无备注和长度，需要时再读取正文。',
      saveNote: '保存备注', saved: '已保存', deleted: '已删除条目「{name}」。', saving: '保存中…', copy: '复制', copied: '已复制', copyFail: '复制失败，请手动选择内容。', retry: '重试', loading: '正在加载…', loadFail: '加载失败：', saveFailed: '保存失败：', close: '关闭',
      authMethod: '鉴权方式', authNone: '无需鉴权', authBearer: 'Bearer Token', authHeader: '自定义请求头', credential: 'Key / Token', hasCredential: '已保存凭据', missingCredential: '未保存凭据', keyMissing: '填写 Key / Token', replaceKey: '更换 Key / Token', changeAuth: '修改鉴权方式',
      authBasic: 'Basic（用户名 + Token）', username: '用户名', usernamePlaceholder: '例如 admin', usernameHint: 'Basic 鉴权会将「用户名:密码/Token」按 Base64 编码后写入 Authorization 请求头。', requiredUsername: '请填写用户名（不能包含冒号）。',
      credentialHint: '凭据保存在独立凭据库中。保存后不回显；留空即保留原凭据。', headerName: '鉴权请求头', headerPlaceholder: '例如 X-API-Key', baseUrl: '接口基础地址', name: '名称', namePlaceholder: '例如 项目 API', urlPlaceholder: 'https://api.example.com/v1', requiredName: '请填写名称。', requiredUrl: '请填写完整的 http(s) 地址。', requiredHeader: '请填写自定义请求头名称。', requiredSecret: '首次使用该鉴权方式时必须填写 Key / Token。',
      edit: '编辑', delete: '删除', confirmDelete: '确认删除', cancel: '取消', keep: '保留', save: '保存', editing: '正在保存…', deleteHint: '删除条目会同时删除其凭据；本地备注保留。', headerHint: '值自动填充为已保存凭据。Bearer 模式使用 Authorization 请求头，无需填写此项。', changedNote: '备注已被其他操作更新，当前编辑内容未覆盖。请先复制未保存的内容，再重新加载备注。', reload: '重新加载备注', back: '返回条目', dirty: '未保存的修改', synced: '与已保存内容一致',
    }
    const en = {
      title: 'REST API', intro: 'Manage endpoints and credentials, and review task notes written by the agent.',
      connections: 'Connections', newEntry: 'New connection', refresh: 'Refresh', noEntries: 'No saved connections yet.', noEntriesHint: 'Save an address and API key or token so the agent can call that connection.',
      emptyNote: 'No task notes yet. The agent summarizes completed work here when a task ends.', note: 'Task notes', noteHint: 'Each connection has its own note. The agent sees only its presence and length, then reads the text on demand.',
      saveNote: 'Save note', saved: 'Saved', deleted: 'Deleted “{name}”.', saving: 'Saving…', copy: 'Copy', copied: 'Copied', copyFail: 'Copy failed. Select the text to copy it manually.', retry: 'Retry', loading: 'Loading…', loadFail: 'Could not load: ', saveFailed: 'Could not save: ', close: 'Close',
      authMethod: 'Authentication', authNone: 'No authentication', authBearer: 'Bearer token', authHeader: 'Custom header', credential: 'API key / token', hasCredential: 'Credential saved', missingCredential: 'No credential saved', keyMissing: 'Add API key / token', replaceKey: 'Replace API key / token', changeAuth: 'Change authentication',
      authBasic: 'Basic (Username + Token)', username: 'Username', usernamePlaceholder: 'e.g. admin', usernameHint: 'Basic auth sends Base64-encoded username:password/token in the Authorization header.', requiredUsername: 'Enter a username without colons.',
      credentialHint: 'Stored in the separate credential store. Saved values are never shown. Leave blank to keep the current credential.', headerName: 'Authentication header', headerPlaceholder: 'e.g. X-API-Key', baseUrl: 'Base URL', name: 'Name', namePlaceholder: 'e.g. Project API', urlPlaceholder: 'https://api.example.com/v1', requiredName: 'Enter a name.', requiredUrl: 'Enter a full http(s) URL.', requiredHeader: 'Enter the custom header name.', requiredSecret: 'A key or token is required when first using this authentication method.',
      edit: 'Edit', delete: 'Delete', confirmDelete: 'Confirm delete', cancel: 'Cancel', keep: 'Keep', save: 'Save', editing: 'Saving…', deleteHint: 'Deleting a connection also deletes its credential. Its local note is kept.', headerHint: 'The saved credential fills this header automatically. Bearer uses Authorization; no header name is needed.', changedNote: 'The note was updated elsewhere, so your edits were not overwritten. Copy any unsaved text and reload the note.', reload: 'Reload note', back: 'Back to connections', dirty: 'Unsaved changes', synced: 'Matches the saved note',
    }
    const CSS = `
.r-api-page{box-sizing:border-box;width:100%;max-width:1050px;margin:0 auto;padding:26px 28px 48px;color:var(--dsw-alias-label-primary);font-family:inherit}
.r-api-page *{box-sizing:border-box}.r-api-page button,.r-api-page input,.r-api-page textarea{font:inherit}
.r-api-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:20px}.r-api-page h1{font-size:23px;line-height:32px;font-weight:650;margin:0}.r-api-intro{margin:4px 0 0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.r-api-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.r-api-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);line-height:18px;font-size:13px;padding:6px 11px;cursor:pointer;white-space:nowrap}.r-api-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}.r-api-btn:disabled{opacity:.5;cursor:default}.r-api-btn:focus-visible,.r-api-page input:focus-visible,.r-api-page textarea:focus-visible,.r-api-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}.r-api-primary{color:var(--dsw-alias-bg-base);background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}.r-api-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);opacity:.9}.r-api-danger{color:var(--dsw-alias-state-error-primary);background:transparent;border-color:var(--dsw-alias-border-l1)}
.r-api-layout{display:grid;grid-template-columns:minmax(230px,295px) minmax(0,1fr);gap:16px;align-items:start}.r-api-side{display:flex;flex-direction:column;gap:8px;min-width:0}.r-api-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);padding:2px 3px 4px}.r-api-row{display:flex;flex-direction:column;gap:4px;width:100%;padding:11px 13px;text-align:left;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;cursor:pointer}.r-api-row:hover{background:var(--dsw-alias-bg-layer-2)}.r-api-row[aria-current="true"]{border-color:var(--dsw-alias-brand-primary);box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary)}.r-api-row-name{font-size:13px;line-height:19px;font-weight:600;overflow-wrap:anywhere}.r-api-url{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}.r-api-status{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-secondary)}.r-api-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}.r-api-dot.is-ok{background:var(--dsw-alias-state-success-primary)}.r-api-dot.is-missing{background:var(--dsw-alias-state-warn-primary)}
.r-api-detail{min-width:0}.r-api-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:18px;margin-bottom:12px}.r-api-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}.r-api-name{font-size:16px;line-height:24px;margin:0;font-weight:600;overflow-wrap:anywhere}.r-api-auth{margin-top:5px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}.r-api-section{margin-top:18px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:15px}.r-api-section-title{font-size:13px;line-height:20px;font-weight:600;margin:0 0 8px}.r-api-text{font-size:12px;line-height:19px;color:var(--dsw-alias-label-secondary);margin:0 0 10px;overflow-wrap:anywhere}.r-api-note{white-space:pre-wrap;overflow-wrap:anywhere;width:100%;min-height:132px;resize:vertical;display:block;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px 11px;line-height:20px;font-size:13px}.r-api-note[readonly]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}.r-api-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:10px}.r-api-muted{font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary)}.r-api-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;min-height:182px;padding:24px}.r-api-empty-title{font-size:14px;line-height:21px;font-weight:600}.r-api-empty .r-api-text{max-width:450px;margin-bottom:8px}.r-api-alert{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;font-size:12.5px;line-height:19px;margin-bottom:12px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}.r-api-alert.is-error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}.r-api-form{width:100%;max-width:520px}.r-api-form .r-api-actions{justify-content:flex-start;margin-top:15px}.r-api-field{display:block;margin-bottom:12px}.r-api-field-label{display:block;font-size:12px;font-weight:600;line-height:18px;margin-bottom:5px}.r-api-input{display:block;width:100%;height:34px;padding:6px 9px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;font-size:13px;line-height:19px}.r-api-form .r-api-text{margin-top:5px;margin-bottom:0;font-size:11.5px;line-height:18px}.r-api-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
@media(max-width:650px){.r-api-page{padding:20px 16px 36px}.r-api-layout{grid-template-columns:minmax(0,1fr)}.r-api-side{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr))}.r-api-side .r-api-label{grid-column:1/-1}.r-api-card{padding:15px}}
`

    function errorText(error) { return error instanceof Error ? error.message : String(error) }
    async function api(path, { method = 'GET', body, signal } = {}) {
      const headers = { accept: 'application/json' }
      if (method !== 'GET' && method !== 'HEAD') headers['x-dsh-rest-api'] = '1'
      if (body !== undefined) headers['content-type'] = 'application/json'
      const response = await fetch(new URL(`${API}${path}`, document.baseURI), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', signal })
      let data
      try { data = await response.json() } catch {}
      if (!response.ok || data?.ok !== true) throw new Error(data?.error?.message || `HTTP ${response.status}`)
      return data
    }
    const pathFor = id => `/connections/${encodeURIComponent(id)}`

    function SidebarIcon({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4' }))
    }

    function TextField({ label, value, onChange, placeholder, type = 'text', multiline, disabled, hint, name }) {
      const shared = { id: name, name, value, placeholder, required: type !== 'password', disabled, autoComplete: type === 'password' ? 'new-password' : 'off', onChange: event => onChange(event.target.value) }
      return h('label', { className: 'r-api-field' }, h('span', { className: 'r-api-field-label' }, label),
        multiline ? h('textarea', { ...shared, className: 'r-api-input r-api-note', rows: 6 }) : h('input', { ...shared, type, className: 'r-api-input' }), hint ? h('div', { className: 'r-api-text' }, hint) : null)
    }

    function ConnectionForm({ entry, onSaved, onCancel }) {
      const [name, setName] = useState(entry?.name || '')
      const [url, setUrl] = useState(entry?.baseUrl || '')
      const [auth, setAuth] = useState(entry?.auth || 'bearer')
      const [headerName, setHeaderName] = useState(entry?.headerName || '')
      const [username, setUsername] = useState(entry?.username || '')
      const [secret, setSecret] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const t = key => (document.documentElement.lang?.toLowerCase().startsWith('zh') ? zh : en)[key]
      async function submit(event) {
        event.preventDefault()
        if (busy) return
        const change = auth !== entry?.auth
        if (!name.trim()) return setError(t('requiredName'))
        if (!/^https?:\/\//i.test(url.trim())) return setError(t('requiredUrl'))
        if (auth === 'header' && !headerName.trim()) return setError(t('requiredHeader'))
        if (auth === 'basic' && (!username.trim() || username.includes(':'))) return setError(t('requiredUsername'))
        if (auth !== 'none' && !secret.trim() && (!entry?.credentialConfigured || change)) return setError(t('requiredSecret'))
        setError(''); setBusy(true)
        try {
          const data = { name: name.trim(), baseUrl: url.trim(), auth }
          if (auth === 'header') data.headerName = headerName.trim()
          if (auth === 'basic') data.username = username.trim()
          if (auth !== 'none' && secret.trim()) data.credential = secret.trim()
          if (entry && auth === 'none' && entry.auth !== 'none') data.clearCredential = true
          const result = await api(entry ? pathFor(entry.id) : '', { method: entry ? 'PUT' : 'POST', body: data })
          setSecret('')
          onSaved(result.connection)
        } catch (err) { setError(t('saveFailed') + errorText(err)) }
        finally { setBusy(false) }
      }
      return h('form', { className: 'r-api-form', onSubmit: submit }, error ? h('div', { className: 'r-api-alert is-error', role: 'alert' }, error) : null,
        h(TextField, { name: 'rest-name', label: t('name'), placeholder: t('namePlaceholder'), value: name, onChange: setName }),
        h(TextField, { name: 'rest-url', label: t('baseUrl'), type: 'url', placeholder: t('urlPlaceholder'), value: url, onChange: setUrl }),
        h('label', { className: 'r-api-field' }, h('span', { className: 'r-api-field-label' }, t('authMethod')), h('select', { className: 'r-api-input', name: 'rest-auth', value: auth, onChange: event => setAuth(event.target.value) },
          h('option', { value: 'bearer' }, t('authBearer')), h('option', { value: 'basic' }, t('authBasic')), h('option', { value: 'header' }, t('authHeader')), h('option', { value: 'none' }, t('authNone')))),
        auth === 'basic' ? h(TextField, { name: 'rest-username', label: t('username'), placeholder: t('usernamePlaceholder'), value: username, onChange: setUsername, hint: t('usernameHint') }) : null,
        auth === 'header' ? h(TextField, { name: 'rest-header', label: t('headerName'), placeholder: t('headerPlaceholder'), value: headerName, onChange: setHeaderName, hint: t('headerHint') }) : null,
        auth !== 'none' ? h(TextField, { name: 'rest-credential', label: t('credential'), type: 'password', value: secret, onChange: setSecret, hint: t('credentialHint'), placeholder: entry?.credentialConfigured && auth === entry.auth ? t('credentialHint') : 'API key / token' }) : null,
        h('div', { className: 'r-api-actions' }, h('button', { type: 'submit', className: 'r-api-btn r-api-primary', disabled: busy }, busy ? t('editing') : t('save')), h('button', { type: 'button', className: 'r-api-btn', disabled: busy, onClick: onCancel }, t('cancel'))))
    }

    function Page({ ctx }) {
      const [tick, setTick] = useState(0)
      const [entries, setEntries] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState(['', ''])
      const [selectedId, setSelectedId] = useState(null)
      const [form, setForm] = useState(null)
      const [note, setNote] = useState('')
      const [savedNote, setSavedNote] = useState(null)
      const [noteRefresh, refreshNote] = useState(0)
      const [noteLoading, setNoteLoading] = useState(false)
      const [noteBusy, setNoteBusy] = useState(false)
      const [noteError, setNoteError] = useState('')
      const [deleteId, setDeleteId] = useState(null)
      const requestId = useRef(0)
      const noteId = useRef(null)
      const selected = entries.find(entry => entry.id === selectedId) || null
      const noteLength = savedNote?.length ?? null
      const dirty = savedNote !== null && note !== savedNote
      const t = key => (document.documentElement.lang?.toLowerCase().startsWith('zh') ? zh : en)[key]
      const [noticeKey, noticeArg] = notice
      useEffect(() => ctx.locale.subscribe(() => setTick(value => value + 1)), [ctx])

      async function loadEntries(preferred, signal) {
        setLoading(true); setError('')
        try {
          const data = await api('', { signal })
          if (signal?.aborted) return
          setEntries(data.connections)
          const next = preferred || selectedId || data.connections[0]?.id || null
          setSelectedId(data.connections.some(entry => entry.id === next) ? next : data.connections[0]?.id || null)
        } catch (err) { if (!signal?.aborted) setError(t('loadFail') + errorText(err)) }
        finally { if (!signal?.aborted) setLoading(false) }
      }
      useEffect(() => { const ctrl = new AbortController(); loadEntries(null, ctrl.signal); return () => ctrl.abort() }, [])
      useEffect(() => {
        if (!selectedId || form) return
        const ctrl = new AbortController(); const id = ++requestId.current
        noteId.current = id
        setNote(''); setSavedNote(null); setNoteError(''); setNoteLoading(true)
        api(`${pathFor(selectedId)}/note`, { signal: ctrl.signal }).then(data => {
          if (requestId.current !== id) return
          setNote(data.note); setSavedNote(data.note)
        }).catch(err => { if (!ctrl.signal.aborted && requestId.current === id) setNoteError(t('loadFail') + errorText(err)) })
          .finally(() => { if (!ctrl.signal.aborted && requestId.current === id) setNoteLoading(false) })
        return () => { ctrl.abort(); requestId.current++ }
      }, [selectedId, form, noteRefresh])

      async function saveNote() {
        if (!selected || !dirty || noteBusy || noteId.current !== requestId.current) return
        const id = noteId.current
        setNoteBusy(true); setNoteError('')
        try {
          const data = await api(`${pathFor(selected.id)}/note`, { method: 'PUT', body: { content: note, expectedLength: noteLength } })
          if (id !== requestId.current) return
          setSavedNote(data.note); setNotice(['saved', ''])
        } catch (err) { setNoteError(t('saveFailed') + errorText(err)) }
        finally { setNoteBusy(false) }
      }
      async function remove(entry) {
        setError('')
        try {
          await api(pathFor(entry.id), { method: 'DELETE' })
          setDeleteId(null); setNotice(['deleted', entry.name])
          await loadEntries(entry.id === selectedId ? null : selectedId)
        } catch (err) { setDeleteId(null); setError(errorText(err)) }
      }
      async function copy() {
        try { await navigator.clipboard.writeText(note); setNotice(['copied', '']) } catch { setNotice(['copyFail', '']) }
      }
      const choose = id => {
        if (id === selectedId) return
        if (dirty && !window.confirm(t('dirty') + ' / Unsaved changes')) return
        setNotice(['', '']); setDeleteId(null); setForm(null); setSelectedId(id)
      }
      const openForm = (entry = null) => {
        if (dirty && !window.confirm(t('dirty'))) return
        setNotice(['', '']); setDeleteId(null); setForm(entry ?? { name: t('newEntry') })
      }
      const refresh = () => {
        if (dirty && !window.confirm(t('dirty'))) return
        loadEntries(selectedId)
        refreshNote(value => value + 1)
      }

      return h('div', { className: 'r-api-page', 'data-locale-tick': tick },
        h('header', { className: 'r-api-heading' }, h('div', {}, h('h1', {}, t('title')), h('p', { className: 'r-api-intro' }, t('intro'))),
          h('div', { className: 'r-api-actions' }, h('button', { type: 'button', className: 'r-api-btn', disabled: loading || !!form || noteBusy, onClick: refresh }, t('refresh')), h('button', { type: 'button', className: 'r-api-btn r-api-primary', disabled: loading || !!form || noteBusy, onClick: () => openForm() }, t('newEntry')))),
        error ? h('div', { className: 'r-api-alert is-error', role: 'alert' }, error) : null,
        noticeKey ? h('div', { className: 'r-api-muted', role: 'status', style: { marginBottom: '10px' } }, t(noticeKey).replace('{name}', noticeArg)) : null,
        loading && !entries.length ? h('div', { className: 'r-api-muted', role: 'status' }, t('loading')) : !entries.length && !form ? h('div', { className: 'r-api-card r-api-empty' }, h('div', { className: 'r-api-empty-title' }, t('noEntries')), h('p', { className: 'r-api-text' }, t('noEntriesHint')), h('button', { className: 'r-api-btn r-api-primary', type: 'button', onClick: () => openForm() }, t('newEntry')))
          : h('div', { className: 'r-api-layout' },
            entries.length ? h('nav', { className: 'r-api-side', 'aria-label': t('connections') }, h('div', { className: 'r-api-label' }, `${t('connections')} · ${entries.length}`), entries.map(entry => h('button', { key: entry.id, type: 'button', className: 'r-api-row', 'aria-current': !form && entry.id === selectedId, disabled: !!form || noteBusy, onClick: () => choose(entry.id) },
              h('span', { className: 'r-api-row-name' }, entry.name), h('span', { className: 'r-api-url' }, entry.baseUrl), h('span', { className: 'r-api-status' }, h('span', { className: `r-api-dot ${entry.auth === 'none' ? '' : entry.credentialConfigured ? 'is-ok' : 'is-missing'}` }), entry.auth === 'none' ? t('authNone') : entry.credentialConfigured ? t('hasCredential') : t('missingCredential'))))) : null,
            h('section', { className: 'r-api-detail', style: entries.length ? undefined : { gridColumn: '1 / -1' } }, form !== null ? h('div', { className: 'r-api-card' }, h('h2', { className: 'r-api-section-title', style: { fontSize: '15px' } }, form.name), h(ConnectionForm, { key: form.id || 'new', entry: form.id ? form : null, onCancel: () => setForm(null), onSaved: saved => { setForm(null); setNotice(['saved', '']); loadEntries(saved.id) } }))
              : selected ? h('div', { className: 'r-api-card' },
                h('div', { className: 'r-api-detail-head' }, h('div', {}, h('h2', { className: 'r-api-name' }, selected.name), h('div', { className: 'r-api-auth' }, `${selected.auth === 'none' ? t('authNone') : selected.auth === 'bearer' ? t('authBearer') : selected.auth === 'basic' ? `${t('authBasic')} · ${selected.username}` : `${t('authHeader')} · ${selected.headerName}`} · ${selected.auth === 'none' ? '' : selected.credentialConfigured ? t('hasCredential') : t('missingCredential')}`)), h('div', { className: 'r-api-actions' }, h('button', { type: 'button', className: 'r-api-btn', onClick: () => openForm(selected) }, selected.credentialConfigured || selected.auth === 'none' ? t('edit') : t('keyMissing')), h('button', { type: 'button', className: 'r-api-btn r-api-danger', onClick: () => setDeleteId(selected.id) }, t('delete')))),
                h('div', { className: 'r-api-url', style: { marginTop: '13px' } }, selected.baseUrl),
                deleteId === selected.id ? h('div', { className: 'r-api-alert', style: { marginTop: '14px' } }, t('deleteHint'), h('div', { className: 'r-api-actions' }, h('button', { type: 'button', className: 'r-api-btn r-api-danger', onClick: () => remove(selected) }, t('confirmDelete')), h('button', { type: 'button', className: 'r-api-btn', onClick: () => setDeleteId(null) }, t('cancel')))) : null,
                h('div', { className: 'r-api-section' }, h('h3', { className: 'r-api-section-title' }, t('note')), h('p', { className: 'r-api-text' }, t('noteHint')),
                  noteError ? h('div', { className: 'r-api-alert is-error', role: 'alert' }, noteError) : null,
                  h('textarea', { className: 'r-api-note', 'aria-label': `${t('note')} · ${selected.name}`, value: note, readOnly: noteLoading || noteLength === null, placeholder: noteLoading ? t('loading') : t('emptyNote'), onChange: event => { setNote(event.target.value); setNotice(['', '']) } }),
                  h('div', { className: 'r-api-footer' }, h('span', { className: 'r-api-muted', 'aria-live': 'polite' }, noteLength === null ? '' : dirty ? t('dirty') : t('synced')),
                    h('div', { className: 'r-api-actions' }, h('button', { type: 'button', className: 'r-api-btn', disabled: noteLoading || noteLength === null || !note, onClick: copy }, t('copy')), noteError ? h('button', { type: 'button', className: 'r-api-btn', onClick: () => { if (!dirty || window.confirm(t('dirty'))) refreshNote(value => value + 1) } }, t('reload')) : null,
                      h('button', { type: 'button', className: 'r-api-btn r-api-primary', disabled: !dirty || noteBusy || noteLoading || noteLength === null, onClick: saveNote }, noteBusy ? t('saving') : t('saveNote'))))))
              : h('div', { className: 'r-api-muted' }, t('loading')))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'rest-api: locale')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => { const style = document.createElement('style'); style.dataset.plugin = 'dsh-rest-api'; style.textContent = CSS; document.head.appendChild(style); return () => style.remove() }, 'rest-api: styles')
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({ name: 'plugins.tab', id: 'rest-api', order: 30, label: () => t('title') }, () => h(Page, { ctx })))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'rest-api', order: 30, label: () => t('title'),
        }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'rest-api' }, () =>
          h('div', { style: { height: '100%', minHeight: 0, overflow: 'auto' } }, h(Page, { ctx }))))
      },
    }
  },
})

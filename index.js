/**
 * Host half of the triad console bundle.
 *
 * It owns the three conversation backends behind one same-origin HTTP surface
 * and the quota reads shown above them:
 *
 * - Codex: one long-lived `codex app-server` child speaking JSON-RPC over stdio
 *   (thread/turn streaming plus `account/rateLimits/read`).
 * - Gemini: `agy -p ... --output-format stream-json` per turn, continued with
 *   `--conversation`, and `agy -p "/usage"` for the "Limit Remaining" rows.
 * - DSH: the Harness model route already selected for this profile through
 *   `ctx.llm.stream`, with the DeepSeek wallet balance from the signed-in
 *   account service.
 *
 * Every backend is optional at runtime: a missing executable, service, or
 * sign-in produces an `unavailable` quota section or a streamed error event,
 * never a failed route registration.
 */

import { isAbsolute } from 'node:path'
import { spawn } from 'node:child_process'

/** HTTP path owned by this bundle; no other route may claim it. */
const PREFIX = '/dsh-triad-console'

/** Codex app-server notifications that end the current turn. */
const TURN_TIMEOUT_MS = 15 * 60 * 1000


const LIMIT_ROW = 'Limit Remaining'

/**
 * Default plugin configuration, overridable from the bundle patch.
 * @returns the resolved configuration with every default applied.
 * @param config - row configuration supplied by the Loader.
 */
function resolveConfig(config) {
  const value = config ?? {}
  const positive = (candidate, fallback) => (Number.isFinite(candidate) && candidate > 0 ? candidate : fallback)
  return {
    codexCommand: typeof value.codexCommand === 'string' && value.codexCommand !== '' ? value.codexCommand : 'codex',
    agyCommand: typeof value.agyCommand === 'string' && value.agyCommand !== '' ? value.agyCommand : 'agy',
    allowHistory: value.allowHistory === true,
    codexWrite: value.codexWrite === true,
    quotaCacheMs: positive(value.quotaCacheMs, 60_000),
    turnTimeoutMs: positive(value.turnTimeoutMs, TURN_TIMEOUT_MS),
    maxTurns: positive(value.maxTurns, 24),
    usageTimeoutMs: positive(value.usageTimeoutMs, 30_000),
    accountLocale: typeof value.accountLocale === 'string' && value.accountLocale !== '' ? value.accountLocale : 'zh',
  }
}

/** A pull queue that turns backend callbacks into one async iterator. */
function createQueue() {
  const items = []
  let closed = false
  let failure = null
  let wake = null

  const notify = () => {
    const resolve = wake
    wake = null
    if (typeof resolve === 'function') resolve()
  }

  return {
    push(item) {
      if (closed) return
      items.push(item)
      notify()
    },
    close(error) {
      if (closed) return
      closed = true
      failure = error ?? null
      notify()
    },
    async *drain() {
      for (;;) {
        while (items.length > 0) yield items.shift()
        if (closed) {
          if (failure !== null) throw failure
          return
        }
        await new Promise((resolve) => { wake = resolve })
      }
    },
  }
}

/** Spawn a child with piped stdio and no shell. */
function launch(command, args, options) {
  return spawn(command, args, {
    cwd: options.cwd,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: process.env,
  })
}

/** Read `codex app-server` JSON-RPC, keeping one pending-request table. */
function createCodexBridge(config, version) {
  let child = null
  let ready = null
  let buffer = ''
  let nextId = 1
  const pending = new Map()
  const listeners = new Set()

  const fail = (error) => {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error) }
    pending.clear()
    for (const listener of [...listeners]) listener({ method: 'server-exit', params: { message: error.message } })
  }

  const settle = (message) => {
    if (message.id !== undefined && message.method === undefined && pending.has(message.id)) {
      const entry = pending.get(message.id)
      pending.delete(message.id)
      clearTimeout(entry.timer)
      if (message.error !== undefined) entry.reject(new Error(message.error.message ?? 'codex request failed'))
      else entry.resolve(message)
      return
    }
    if (message.method !== undefined) {
      if (message.id !== undefined) {
        // Server-initiated requests are outside this bundle's scope; answering
        // with a JSON-RPC error keeps the turn from waiting on this client.
        write({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'unsupported by the triad console' } })
        return
      }
      for (const listener of [...listeners]) listener(message)
    }
  }

  const onData = (chunk) => {
    buffer += chunk
    for (;;) {
      const index = buffer.indexOf('\n')
      if (index < 0) return
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line === '') continue
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      settle(message)
    }
  }

  function write(message) {
    if (child === null) return
    try {
      child.stdin.write(`${JSON.stringify(message)}\n`)
    } catch {
      // The exit handler reports the lost child to every waiter.
    }
  }

  function request(method, params, timeoutMs = 120_000) {
    if (child === null) return Promise.reject(new Error('codex app-server is not running'))
    const id = nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`codex ${method} timed out`))
      }, timeoutMs)
      pending.set(id, { resolve, reject, timer })
      write({ jsonrpc: '2.0', id, method, params })
    })
  }

  function start() {
    if (child !== null) return ready
    let spawned
    try {
      spawned = launch(config.codexCommand, ['app-server'], { cwd: undefined })
    } catch (error) {
      return Promise.reject(error)
    }
    child = spawned
    spawned.stdout.setEncoding('utf8')
    spawned.stdout.on('data', chunk => { if (child === spawned) onData(chunk) })
    spawned.stderr.setEncoding('utf8')
    spawned.stderr.on('data', () => {})
    spawned.stdin.on('error', () => {})
    spawned.on('error', (error) => {
      if (child !== spawned) return
      buffer = ''
      child = null
      ready = null
      fail(error)
    })
    spawned.on('close', (code, signal) => {
      if (child !== spawned) return
      child = null
      ready = null
      buffer = ''
      fail(new Error(`codex app-server exited (${code ?? signal ?? 'unknown'})`))
    })
    ready = request('initialize', { clientInfo: { name: 'dsh-triad-console', version } })
    ready = ready.then(() => write({ jsonrpc:'2.0', method:'initialized' })).catch(error => {
      if (child === spawned) { child = null; ready = null; buffer = ''; spawned.kill(); fail(error) }
      throw error
    })
    return ready
  }

  return {
    async quota() {
      await start()
      const result = await request('account/rateLimits/read', {}, 60_000)
      return result.result
    },
    async startThread(cwd) {
      await start()
      const result = await request('thread/start', {
        cwd,
        approvalPolicy: 'never',
        sandbox: config.codexWrite ? 'workspace-write' : 'read-only',
      })
      const threadId = result?.result?.thread?.id
      if (typeof threadId !== 'string' || threadId === '') throw new Error('codex returned no thread id')
      return threadId
    },
    async *sendTurn(threadId, text, signal) {
      const queue = createQueue()
      let turnId, interrupted = false
      const listener = (message) => {
        const params = message.params ?? {}
        if (message.method === 'server-exit') {
          queue.close(new Error(params.message ?? 'codex app-server exited'))
          return
        }
        if (params.threadId !== threadId) return
        if (message.method === 'turn/started') turnId ??= params.turn?.id
        const eventId = params.turn?.id ?? params.turnId
        if (turnId && eventId && eventId !== turnId) return
        if (message.method === 'item/agentMessage/delta') {
          if (typeof params.delta === 'string' && params.delta !== '') queue.push({ type: 'delta', text: params.delta })
          return
        }
        if (message.method === 'turn/completed') {
          const failure = params.turn?.error ?? (params.turn?.status && params.turn.status !== 'completed' ? {message:params.turn.status} : null)
          if (failure !== undefined && failure !== null) queue.close(new Error(failure.message ?? 'codex turn failed'))
          else {
            queue.push({ type: 'done', conversationId: threadId })
            queue.close()
          }
          return
        }
        if (message.method === 'error') queue.close(new Error(params.message ?? 'codex error'))
      }
      listeners.add(listener)
      const interrupt = () => {
        if (interrupted || !turnId || !child) return
        interrupted = true
        write({ jsonrpc:'2.0', id:nextId++, method:'turn/interrupt', params:{threadId,turnId} })
      }
      const abort = () => { queue.close(new Error('aborted')); interrupt() }
      const watchdog = setTimeout(() => { queue.close(new Error('codex turn timed out')); interrupt() }, config.turnTimeoutMs)
      signal?.addEventListener('abort', abort, {once:true})
      try {
        signal?.throwIfAborted()
        const started = await request('turn/start', { threadId, input: [{ type:'text', text, text_elements:[] }] }, Math.min(config.turnTimeoutMs, 120_000))
        turnId ??= started.result?.turn?.id
        if (signal?.aborted) abort()
        yield* queue.drain()
      } finally {
        clearTimeout(watchdog)
        listeners.delete(listener)
        if (signal !== undefined) signal.removeEventListener('abort', abort)
      }
    },
    async listThreads(limit) {
      await start()
      const result = await request('thread/list', { limit })
      const data = result?.result?.data
      if (!Array.isArray(data)) return []
      return data
        .filter((thread) => typeof thread?.id === 'string')
        .map((thread) => ({
          id: thread.id,
          name: typeof thread.name === 'string' && thread.name !== '' ? thread.name : null,
          preview: typeof thread.preview === 'string' ? thread.preview : '',
          cwd: typeof thread.cwd === 'string' ? thread.cwd : null,
          updatedAt: Number.isFinite(thread.updatedAt) ? thread.updatedAt : null,
        }))
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    },
    async readThread(threadId) {
      await start()
      const result = await request('thread/read', { threadId, includeTurns: true }, 60_000)
      const thread = result?.result?.thread
      const turns = Array.isArray(thread?.turns) ? thread.turns : []
      const rows = []
      for (const turn of turns) {
        const items = Array.isArray(turn?.items) ? turn.items : []
        for (const item of items) {
          if (item?.type === 'userMessage') {
            const text = (Array.isArray(item.content) ? item.content : [])
              .map((block) => (block?.type === 'text' && typeof block.text === 'string' ? block.text : ''))
              .join('')
              .trim()
            if (text !== '') rows.push({ role: 'user', text })
          } else if (item?.type === 'agentMessage' && typeof item.text === 'string' && item.text.trim() !== '') {
            rows.push({ role: 'assistant', text: item.text })
          }
        }
      }
      return {
        title: typeof thread?.name === 'string' && thread.name !== '' ? thread.name : (thread?.preview ?? ''),
        rows,
      }
    },
    dispose() {
      const running = child
      child = null
      ready = null
      if (running === null) return
      try {
        running.kill()
      } catch {
        // A process that already exited needs no teardown.
      }
    },
  }
}

/** Bridge for `agy` print mode: one child per turn, continued by conversation id. */
function createAgyBridge(config) {
  return {
    /**
     * Stream one user turn.
     * @param state - per-conversation state carrying the agy conversation id.
     * @param cwd - working directory shared with the other backends.
     * @param text - exact user message.
     * @param signal - cancellation from the HTTP caller.
     */
    async *sendTurn(state, cwd, text, signal) {
      const args = ['-p', text, '--output-format', 'stream-json']
      if (typeof state.agyConversationId === 'string' && state.agyConversationId !== '') {
        args.push('--conversation', state.agyConversationId)
      }
      const queue = createQueue()
      const child = launch(config.agyCommand, args, { cwd })
      let rest = ''
      child.stdin.end()
      child.on('error', (error) => queue.close(error))
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      const consume = (chunk) => {
        rest += chunk
        for (;;) {
          const index = rest.indexOf('\n')
          if (index < 0) return
          const line = rest.slice(0, index).trim()
          rest = rest.slice(index + 1)
          if (line === '') continue
          let event
          try {
            event = JSON.parse(line)
          } catch {
            continue
          }
          if (event.event === 'init') {
            if (typeof event.conversation_id === 'string') state.agyConversationId = event.conversation_id
            continue
          }
          if (event.event === 'step_update') {
            const update = event.step_update ?? {}
            if (update.step_type === 'agent_response' && typeof update.text_delta === 'string' && update.text_delta !== '') {
              queue.push({ type: 'delta', text: update.text_delta })
            }
            continue
          }
          if (event.event === 'result') {
            if (typeof event.result?.conversation_id === 'string') state.agyConversationId = event.result.conversation_id
            if (event.result?.status !== 'SUCCESS') {
              queue.close(new Error(`agy ${event.result?.status ?? 'failed'}`))
              continue
            }
            queue.push({ type: 'done', conversationId: state.agyConversationId ?? null })
            queue.close()
          }
        }
      }
      child.stdout.on('data', consume)
      child.stderr.resume()
      child.on('close', (code) => {
        if (rest.trim()) consume('\n')
        queue.close(new Error(code ? 'agy exited (' + code + ')' : 'agy stream ended without a result'))
      })
      const abort = () => {
        queue.close(new Error('aborted'))
        try {
          child.kill()
        } catch {
          // Already exited.
        }
      }
      const timer = setTimeout(() => { queue.close(new Error('agy timed out')); abort() }, config.turnTimeoutMs)
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) abort()
      try {
        yield* queue.drain()
      } finally {
        clearTimeout(timer)
        if (signal !== undefined) signal.removeEventListener('abort', abort)
        try {
          child.kill()
        } catch {
          // Already exited.
        }
      }
    },
    /**
     * Read the rows of `agy -p "/usage"` that report a remaining limit.
     * @param cwd - directory the print-mode child runs in.
     * @returns the matching rows, split on the reported tab separators.
     */
    async usage(cwd) {
      const child = launch(config.agyCommand, ['-p', '/usage'], { cwd })
      let stdout = ''
      child.stdin.end()
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', (chunk) => { stdout += chunk })
      child.stderr.resume()
      const timeout = setTimeout(() => {
        try {
          child.kill()
        } catch {
          // Already exited.
        }
      }, config.usageTimeoutMs)
      const code = await new Promise((resolve) => {
        child.on('error', () => resolve(-1))
        child.on('close', (exitCode) => resolve(exitCode ?? -1))
      })
      clearTimeout(timeout)
      const rows = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '' && line.includes(LIMIT_ROW))
        .map((line) => line.split(/\t+/).map((cell) => cell.trim()).filter((cell) => cell !== ''))
      if (rows.length === 0) {
        const detail = `agy exited (${code})`
        throw new Error(detail)
      }
      return rows
    },
  }
}

/** Format a unix-seconds instant for the header, using the Host's local zone. */
function toIsoTime(seconds) {
  if (!Number.isFinite(seconds)) return null
  const d=new Date(seconds*1000)
  return Number.isFinite(+d) ? d.toISOString() : null
}

/**
 * Host plugin body: own the three conversation backends and the quota reads,
 * and serve them on this bundle's own route prefix.
 * @param ctx - Host context carrying the Web server plus optional `connection`,
 * `agents`, `workingDirectory`, `agentDefaultModel`, `llm`, and `deepseekAccount`
 * services; an absent optional service degrades its own column to unavailable.
 * @param config - row configuration; see {@link resolveConfig} for the fields.
 */
export function apply(ctx, config) {
  const settings = resolveConfig(config)
  const version = '1.1.1'
  const codex = createCodexBridge(settings, version)
  const agy = createAgyBridge(settings)
  /** Per-Session conversation state: the Codex thread, the agy conversation, DSH messages. */
  const sessions = new Map()
  const quotaCache = { at: 0, value: null }

  const stateOf = (sessionId) => {
    let state = sessions.get(sessionId)
    if (state === undefined) {
      state = {
        codexThreadId: null,
        codexCwd: null,
        agyConversationId: null,
        dshMessages: [],
      }
      sessions.set(sessionId, state)
    }
    return state
  }

  const running = new Map()
  const resolveCwd = async (sessionId) => {
    const live = ctx.get('agents')?.get(sessionId)?.session?.header
    const header = live ?? (await ctx.get('sessionQuery')?.listSessions())?.find(r => r.header?.id === sessionId)?.header
    if (typeof header?.cwd !== 'string' || !isAbsolute(header.cwd)) throw new Error('Session workspace unavailable')
    return header.cwd
  }

  const modelSelection = () => {
    try {
      return ctx.get('agentDefaultModel')?.currentSelection?.() ?? null
    } catch {
      return null
    }
  }

  /** Codex quota section: 5 hour and weekly windows plus available reset credits. */
  const readCodexQuota = async () => {
    const result = await codex.quota()
    const limits = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits ?? null
    if (limits === null) return { available: false, reason: 'Codex 未返回额度' }
    const window = (value) => (value === null || value === undefined ? null : {
      usedPercent: Number.isFinite(value.usedPercent) ? value.usedPercent : null,
      resetsAt: toIsoTime(value.resetsAt),
      windowDurationMins: Number.isFinite(value.windowDurationMins) ? value.windowDurationMins : null,
    })
    const credits = result?.rateLimitResetCredits
    return {
      available: true,
      planType: typeof limits.planType === 'string' ? limits.planType : null,
      primary: window(limits.primary),
      secondary: window(limits.secondary),
      resetCreditsAvailable: Number.isFinite(credits?.availableCount) ? credits.availableCount : null,
    }
  }

  /** Gemini quota section: the raw `Limit Remaining` rows from `agy -p "/usage"`. */
  const readAgyQuota = async (cwd) => {
    const rows = await agy.usage(cwd)
    return { available: true, rows }
  }

  // Only the authenticated wallet service is queried. Never read credentials or
  // pass a login-wallet amount off as the selected API provider's balance.
  const readDshQuota = async (selection) => {
    const missing=hint=>({available:false,hint})
    if(['deepseek-official','deepseek'].includes(selection?.provider))return missing('apiBilling')
    if(selection?.provider!=='deepseek-account')return missing('provider')
    const account=ctx.get('deepseekAccount')
    if(!account?.getBalance)return missing('walletLogin')
    let timer
    try{
      const r=await Promise.race([
        account.getBalance({version,locale:settings.accountLocale,timezoneOffsetSeconds:-new Date().getTimezoneOffset()*60}),
        new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'timeout'}),9000)})
      ])
      if(!r)return missing('walletLogin')
      if(r.status!=='ready'||!Array.isArray(r.value))return missing('walletFailed')
      const wallets=r.value.filter(w=>['CNY','USD'].includes(w?.currency)&&typeof w.balance==='string'&&/^-?\d+(\.\d+)?$/.test(w.balance))
        .slice(0,4).map(({currency,balance})=>({currency,balance}))
      return wallets.length?{available:true,wallets}:missing('walletFailed')
    }catch{return missing('walletFailed')}finally{clearTimeout(timer)}
  }

  const unavailable = (reason) => ({ available: false, reason })

  const readQuota = async (refresh) => {
    const now = Date.now()
    const selection=modelSelection()
    const key=JSON.stringify([selection?.provider,selection?.model])
    const cached=key===quotaCache.key?quotaCache.value:null
    if (refresh !== true && cached !== null && now - quotaCache.at < settings.quotaCacheMs) return cached
    const [codexSection, agySection, dshSection] = await Promise.all([
      readCodexQuota().catch(() => unavailable('Check Codex CLI login')),
      readAgyQuota(process.cwd()).catch(() => unavailable('Check agy CLI login')),
      readDshQuota(selection).catch(() => ({available:false,hint:'walletFailed'})),
    ])
    const value = {
      readAt: new Date(now).toISOString(),
      codex: codexSection,
      agy: agySection,
      dsh: dshSection,
    }
    quotaCache.key = key
    quotaCache.at = now
    quotaCache.value = value
    return value
  }

  const runChat = (sessionId, source, text, signal, cwd) => {
    const state = stateOf(sessionId)
    signal.throwIfAborted()
    if (state.cwd && state.cwd !== cwd) { state.agyConversationId = null; state.dshMessages = [] }
    state.cwd = cwd
    if (source === 'codex') {
      return (async function* chat() {
        if (state.codexThreadId === null || state.codexCwd !== cwd) {
          state.codexThreadId = await codex.startThread(cwd)
          state.codexCwd = cwd
          yield { type: 'conversation', conversationId: state.codexThreadId }
        }
        try { yield* codex.sendTurn(state.codexThreadId, text, signal) }
        catch (err) {
          if (/app-server|thread not found/i.test(errorMessage(err))) state.codexThreadId = null
          throw err
        }
      })()
    }
    if (source === 'agy') {
      return agy.sendTurn(state, cwd, text, signal)
    }
    if (source === 'dsh') {
      return dshChat(ctx, settings, state, text, signal, modelSelection)
    }
    throw new Error(`unknown source: ${source}`)
  }

  const routes = [
    { kind:'prefix', path:PREFIX+'/info', handler:(req,res) => guard(ctx,req,res,PREFIX+'/info', async url => {
      if (req.method !== 'GET') return respond(res,405,{error:'method not allowed'})
      const cwd = await resolveCwd(url.searchParams.get('sessionId')).catch(() => null)
      respond(res,200,{cwd,history:settings.allowHistory,write:settings.codexWrite})
    }) },
    {
      kind: 'prefix',
      path: `${PREFIX}/quota`,
      handler: (req, res) => guard(ctx, req, res, `${PREFIX}/quota`, async (url) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return respond(res, 405, { error: 'method not allowed' })
        if (req.method === 'HEAD') return respond(res,200,{})
        const value = await readQuota(url.searchParams.get('refresh') === '1')
        const sessionId = url.searchParams.get('sessionId') ?? ''
        respond(res, 200, { ...value, cwd: await resolveCwd(sessionId).catch(() => null) })
      }),
    },
    {
      kind: 'prefix',
      path: `${PREFIX}/chat`,
      handler: (req, res) => guard(ctx, req, res, `${PREFIX}/chat`, async () => {
        if (req.method !== 'POST') return respond(res, 405, { error: 'method not allowed' })
        const body = await readJson(req)
        const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
        const source = body?.source
        const text = typeof body?.text === 'string' ? body.text.trim() : ''
        if (sessionId === '' || text === '') return respond(res, 400, { error: 'sessionId and text are required' })
        if (source !== 'codex' && source !== 'agy' && source !== 'dsh') {
          return respond(res, 400, { error: 'source must be codex, agy, or dsh' })
        }
        const key = source + ':' + sessionId
        const cwd = await resolveCwd(sessionId).catch(() => null)
        if (!cwd) return respond(res,409,{error:'Session workspace unavailable'})
        if (req.aborted || res.destroyed) return
        if (running.has(key)) return respond(res,409,{error:'This agent is already running'})
        const controller = new AbortController()
        running.set(key, controller)
        const abort = () => controller.abort()
        req.once('aborted', abort)
        res.once('close', abort)
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })
        const send = (event) => {
          if (res.writableEnded || res.destroyed) return
          res.write(`data: ${JSON.stringify(event)}\n\n`)
        }
        try {
          for await (const event of runChat(sessionId, source, text, controller.signal, cwd)) send(event)
        } catch (error) {
          send({ type: 'error', message: errorMessage(error) })
        } finally {
          running.delete(key)
          req.off('aborted', abort)
          res.off('close', abort)
          if (!res.writableEnded && !res.destroyed) res.end()
        }
      }),
    },
    {
      kind: 'prefix',
      path: `${PREFIX}/history`,
      handler: (req, res) => guard(ctx, req, res, `${PREFIX}/history`, async (url) => {
        if (req.method !== 'GET') return respond(res, 405, { error: 'method not allowed' })
        if (!settings.allowHistory) return respond(res,403,{error:'Codex history disabled'})
        const source = url.searchParams.get('source') ?? 'codex'
        if (source !== 'codex') {
          return respond(res, 200, { available: false, reason: '该来源未提供只读历史接口' })
        }
        const threadId = url.searchParams.get('threadId')
        try {
          if (threadId === null || threadId === '') {
            const limit = Number.parseInt(url.searchParams.get('limit') ?? '10', 10)
            const items = await codex.listThreads(Number.isFinite(limit) && limit > 0 ? Math.min(limit, 30) : 10)
            return respond(res, 200, { available: true, items })
          }
          const thread = await codex.readThread(threadId)
          return respond(res, 200, { available: true, thread })
        } catch (error) {
          return respond(res, 200, { available: false, reason: errorMessage(error) })
        }
      }),
    },
    {
      kind: 'prefix',
      path: `${PREFIX}/reset`,
      handler: (req, res) => guard(ctx, req, res, `${PREFIX}/reset`, async () => {
        if (req.method !== 'POST') return respond(res, 405, { error: 'method not allowed' })
        const body = await readJson(req)
        const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
        const source = body?.source
        if (sessionId === '') return respond(res, 400, { error: 'sessionId is required' })
        if (running.has(source + ':' + sessionId)) return respond(res,409,{error:'Stop this agent before resetting'})
        const state = sessions.get(sessionId)
        if (!state) return respond(res,200,{ok:true})
        if (source === 'codex') {
          state.codexThreadId = null
          state.codexCwd = null
        } else if (source === 'agy') {
          state.agyConversationId = null
        } else if (source === 'dsh') {
          state.dshMessages = []
        } else {
          return respond(res, 400, { error: 'source must be codex, agy, or dsh' })
        }
        return respond(res, 200, { ok: true })
      }),
    },
  ]

  ctx.inject(['webServer'], (scoped) => {
    for (const route of routes) {
      scoped.effect(() => scoped.webServer.register(route), `dsh-triad-console: ${route.path}`)
    }
  })

  ctx.effect(() => () => {
    for (const controller of running.values()) controller.abort()
    codex.dispose()
    sessions.clear()
    quotaCache.value = null
  }, 'dsh-triad-console: backends')
}

/** DSH column: the model route this profile already selected, streaming. */
async function* dshChat(ctx, settings, state, text, signal, modelSelection) {
  const llm = ctx.get('llm')
  if (llm === undefined || typeof llm.stream !== 'function') throw new Error('llm 服务不可用')
  const selection = modelSelection()
  if (selection === null) throw new Error('未配置默认模型')
  const nextUser = {
    id: `triad-user-${state.dshMessages.length + 1}`,
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text }],
  }
  const messages = [...state.dshMessages, nextUser]
  let complete = false
  let answer = ''
  const stream = llm.stream({
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
    messages,
    signal,
  })
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') {
      answer += chunk.text
      yield { type: 'delta', text: chunk.text }
    } else if (chunk.type === 'finish') {
      if (chunk.reason.kind === 'error') throw new Error(chunk.reason.failure.message)
      complete = true
      if (chunk.reason.kind === 'aborted') throw new Error('已中止')
    }
  }
  signal.throwIfAborted()
  if (!complete) throw new Error('Incomplete DSH stream')
  const push = (message) => {
    state.dshMessages.push(message)
  }
  push(nextUser)
  push({
    id: `triad-assistant-${state.dshMessages.length + 1}`,
    role: 'assistant',
    source: { kind: 'model', provider: selection.provider, model: selection.model },
    content: [{ type: 'text', text: answer }],
  })
  while (state.dshMessages.length > settings.maxTurns * 2) state.dshMessages.shift()
  yield { type: 'done' }
}

function errorMessage(error) {
  if (error instanceof Error && error.message !== '') return error.message
  return String(error)
}

/** Apply the browser-request admission check the Host's routes share. */
function guard(ctx, req, res, path, fallback) {
  let url
  try {
    url = new URL(req.url ?? '/', 'http://triad.invalid')
    if (url.pathname !== path) return respond(res,404,{error:'not found'})
    const site = req.headers['sec-fetch-site']
    if (site && site !== 'same-origin') return respond(res,403,{error:'same origin required'})
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return respond(res,403,{error:'origin mismatch'})
    if (req.method === 'POST' && req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return respond(res,415,{error:'JSON required'})
    const connection = ctx.get('connection')
    if (typeof connection?.authorizeIndex !== 'function') return respond(res,503,{error:'Authentication unavailable'})
    if (connection.authorizeIndex(req,res) !== true) {
      if (!res.headersSent && !res.writableEnded) respond(res,401,{error:'Sign in to DSH'})
      return
    }
  } catch { return respond(res,403,{error:'Access denied'}) }
  return Promise.resolve(fallback(url)).catch((error) => {
    respond(res, 500, { error: errorMessage(error) })
  })
}

function respond(res, status, value) {
  if (res.writableEnded || res.headersSent) {
    if (!res.writableEnded) res.end()
    return
  }
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '', overflow = false
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      if (overflow) return
      raw += chunk
      if (raw.length > 1_000_000) {
        overflow = true
        raw = ''
        resolve(null)
      }
    })
    req.on('end', () => {
      try {
        resolve(raw === '' ? null : JSON.parse(raw))
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

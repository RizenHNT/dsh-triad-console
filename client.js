/**
 * Client half of the triad console bundle: one `conversation.view` entry that
 * shows Codex, DSH, and Gemini (agy) side by side for the current Session.
 *
 * Each column keeps its own multi-turn conversation; the Host half owns the
 * Codex app-server thread, the agy conversation id, and the DSH message
 * history, so switching tabs and returning keeps them continuous. The header
 * opens the quota route on request, which reports `unavailable` instead of failing
 * when a backend cannot answer.
 */

window.__ModuleLoader__.load({
  id: 'dsh-triad-console',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'dshTriadConsole'
    const BASE = '/dsh-triad-console'

    const EN = {
      'view.label': 'Triad console',
      'header.title': 'Triad console',
      'usage':'Quota', 'hide':'Hide', 'resetConfirm':'Start over in this column? Its context will be cleared.', 'missing':'Session workspace unavailable', 'pending':'Connecting…', 'codexIntro':'Ask about the code in this workspace.', 'agyIntro':'Send a task to your installed agy CLI.', 'dshIntro':'Use the default DSH model.', 'readOnly':'Read only', 'write':'Workspace write',
      'source.codex': 'Codex',
      'source.dsh': 'DSH',
      'source.agy': 'Gemini (agy)',
      'quota.codex': 'Codex quota',
      'quota.dsh': 'DeepSeek wallet',
      'quota.agy': 'Gemini quota',
      'quota.fiveHour': '5 hour',
      'quota.weekly': 'weekly',
      'quota.resetCredits': 'reset credits',
      'quota.remaining': 'remaining',
      'quota.snapshot': 'Checked',
      'quota.walletLogin': 'Sign in to DeepSeek in DSH to see your wallet.',
      'quota.apiBilling': 'API billing is separate. Check the DeepSeek platform.',
      'quota.provider': 'Check the billing page of your selected provider.',
      'quota.walletFailed': 'Wallet unavailable. Refresh to retry.',
      'quota.resetsAt': 'resets',
      'quota.refresh': 'Refresh quota',
      'quota.loading': 'Reading…',
      'quota.unavailable': 'unavailable',
      'quota.empty': 'no data',
      'composer.placeholder': 'Message {source}…',
      'composer.send': 'Send',
      'composer.stop': 'Stop',
      'column.reset': 'New conversation',
      'column.history': 'History (read only)',
      'column.historyClose': 'Close history',
      'history.loading': 'Reading…',
      'history.empty': 'No readable history.',
      'history.unavailable': 'This source exposes no read-only history interface.',
      'history.readOnly': 'read only',
      'thread.empty': 'No messages yet.',
      'thread.working': 'Generating…',
      'thread.aborted': 'Stopped.',
      'thread.error': 'Failed',
      'thread.dshModel': 'model',
      'thread.agyConversation': 'conversation',
      'column.dshNote': 'Separate context',
      'error.bridge': 'The Host route answered with',
    }

    const ZH = {
      'view.label': '三方对话台',
      'header.title': '三方对话台',
      'usage':'额度', 'hide':'收起', 'resetConfirm':'在此栏新建对话？仅清空当前栏的上下文。', 'missing':'无法确认当前会话的工作目录', 'pending':'连接中…', 'codexIntro':'询问当前工作区的代码和实现。', 'agyIntro':'将任务交给本机的 agy 命令行。', 'dshIntro':'使用当前 DSH 默认模型对话。', 'readOnly':'只读', 'write':'工作区内修改',
      'source.codex': 'Codex',
      'source.dsh': 'DSH',
      'source.agy': 'Gemini（agy）',
      'quota.codex': 'Codex 额度',
      'quota.dsh': 'DeepSeek 登录钱包',
      'quota.agy': 'Gemini 额度',
      'quota.fiveHour': '5 小时',
      'quota.weekly': '每周',
      'quota.resetCredits': '重置券',
      'quota.remaining': '剩余',
      'quota.snapshot': '查询时间',
      'quota.walletLogin': '请在 DSH 登录 DeepSeek 后查看钱包。',
      'quota.apiBilling': 'API 单独计费，请到 DeepSeek 开放平台查看余额。',
      'quota.provider': '请到当前服务商的计费页面查看余额。',
      'quota.walletFailed': '钱包连接失败，请刷新重试。',
      'quota.resetsAt': '重置',
      'quota.refresh': '刷新额度',
      'quota.loading': '读取中…',
      'quota.unavailable': '不可用',
      'quota.empty': '暂无数据',
      'composer.placeholder': '向 {source} 输入消息…',
      'composer.send': '发送',
      'composer.stop': '停止',
      'column.reset': '新建对话',
      'column.history': '历史（只读）',
      'column.historyClose': '收起历史',
      'history.loading': '读取中…',
      'history.empty': '没有可展示的历史会话。',
      'history.unavailable': '该来源未提供只读历史接口。',
      'history.readOnly': '只读',
      'thread.empty': '还没有消息。',
      'thread.working': '生成中…',
      'thread.aborted': '已停止。',
      'thread.error': '失败',
      'thread.dshModel': '模型',
      'thread.agyConversation': '会话',
      'column.dshNote': '独立上下文',
      'error.bridge': 'Host 路由返回',
    }

    let sequence = 0
    const nextId = () => {
      sequence += 1
      return `triad-${Date.now().toString(36)}-${sequence}`
    }

    const style = {
      root: 'dsh-triad-root',
      header: 'dsh-triad-header',
      title: 'dsh-triad-title',
      hint: 'dsh-triad-hint',
      quotaRow: 'dsh-triad-quota',
      quotaCard: 'dsh-triad-quota-card',
      quotaLabel: 'dsh-triad-quota-label',
      quotaValue: 'dsh-triad-quota-value',
      quotaLine: 'dsh-triad-quota-line',
      columns: 'dsh-triad-columns',
      column: 'dsh-triad-column',
      columnHead: 'dsh-triad-column-head',
      columnName: 'dsh-triad-column-name',
      meta: 'dsh-triad-meta',
      actions: 'dsh-triad-actions',
      button: 'dsh-triad-button',
      buttonPrimary: 'dsh-triad-button-primary',
      composer: 'dsh-triad-composer',
      input: 'dsh-triad-input',
      scroll: 'dsh-triad-scroll',
      empty: 'dsh-triad-empty',
      message: 'dsh-triad-message',
      messageUser: 'dsh-triad-message-user',
      messageAssistant: 'dsh-triad-message-assistant',
      messageError: 'dsh-triad-message-error',
      status: 'dsh-triad-status',
      history: 'dsh-triad-history',
      historyRow: 'dsh-triad-history-row',
      historyActive: 'dsh-triad-history-active',
      historyBody: 'dsh-triad-history-body',
    }

    const css = `
.dsh-triad-root {
  display: flex; flex-direction: column; box-sizing: border-box;
  height: 100%; min-height: 0; gap: 10px;
  padding: 10px 16px calc(var(--dsh-composer-height, 152px) + 8px);
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13, 13px/1.5 var(--dsw-font-family, system-ui));
  overflow: hidden;
}
.dsh-triad-header {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
  padding-bottom: 8px; border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-triad-title { font: var(--dsw-font-s-14, 600 14px/1.4 var(--dsw-font-family, system-ui)); }
.dsh-triad-hint { color: var(--dsw-alias-label-secondary); font: var(--dsw-font-xxs-12, 12px/1.5 var(--dsw-font-family, system-ui)); }
.dsh-triad-quota { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.dsh-triad-quota-card {
  display: flex; flex-direction: column; gap: 2px; min-width: 132px;
  padding: 4px 8px; border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
}
.dsh-triad-quota-label { color: var(--dsw-alias-label-secondary); font: var(--dsw-font-xxs-12, 12px/1.4 var(--dsw-font-family, system-ui)); }
.dsh-triad-quota-value { white-space: pre-wrap; }
.dsh-triad-quota-line { color: var(--dsw-alias-label-secondary); }
.dsh-triad-columns { display: flex; flex: 1; min-height: 0; gap: 10px; }
.dsh-triad-column {
  display: flex; flex: 1 1 0; flex-direction: column; min-width: 0; min-height: 0; gap: 8px;
  padding: 8px; border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
}
.dsh-triad-column-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-triad-column-name { font: var(--dsw-font-s-14, 600 14px/1.4 var(--dsw-font-family, system-ui)); }
.dsh-triad-meta {
  color: var(--dsw-alias-label-secondary); font: var(--dsw-font-xxs-12, 12px/1.4 var(--dsw-font-family, system-ui));
  max-width: 42%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dsh-triad-actions { display: flex; gap: 6px; margin-left: auto; }
.dsh-triad-button {
  padding: 2px 8px; cursor: pointer; color: var(--dsw-alias-label-secondary);
  background: transparent; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xs, 4px);
  font: var(--dsw-font-xxs-12, 12px/1.5 var(--dsw-font-family, system-ui));
}
.dsh-triad-button:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.dsh-triad-button:disabled { cursor: default; opacity: 0.5; }
.dsh-triad-button-primary {
  color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}
.dsh-triad-button-primary:hover { color: var(--dsw-alias-bg-base); opacity: 0.9; }
.dsh-triad-composer { display: flex; gap: 6px; align-items: flex-end; }
.dsh-triad-input {
  flex: 1; min-width: 0; min-height: 34px; max-height: 108px; resize: vertical;
  box-sizing: border-box; padding: 6px 8px;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm, 8px);
  font: var(--dsw-font-xs-13, 13px/1.5 var(--dsw-font-family, system-ui));
}
.dsh-triad-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.dsh-triad-scroll {
  display: flex; flex: 1; flex-direction: column; gap: 6px;
  min-height: 0; overflow-y: auto; padding-right: 2px;
}
.dsh-triad-empty { color: var(--dsw-alias-label-secondary); }
.dsh-triad-message {
  white-space: pre-wrap; word-break: break-word;
  padding: 6px 8px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid transparent;
}
.dsh-triad-message-user { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.dsh-triad-message-assistant { background: var(--dsw-alias-bg-base); border-color: var(--dsw-alias-border-l1); }
.dsh-triad-message-error { color: var(--dsw-alias-state-error-primary); }
.dsh-triad-status { color: var(--dsw-alias-label-secondary); font: var(--dsw-font-xxs-12, 12px/1.5 var(--dsw-font-family, system-ui)); }
.dsh-triad-history {
  display: flex; flex-direction: column; gap: 4px; max-height: 38%;
  overflow-y: auto; padding: 6px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px dashed var(--dsw-alias-border-l2);
}
.dsh-triad-history-row {
  display: block; width: 100%; text-align: left; cursor: pointer;
  padding: 4px 6px; border-radius: var(--dsw-radius-xs, 4px);
  color: var(--dsw-alias-label-secondary); background: transparent;
  border: 1px solid transparent;
  font: var(--dsw-font-xxs-12, 12px/1.5 var(--dsw-font-family, system-ui));
}
.dsh-triad-history-row:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.dsh-triad-history-active { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.dsh-triad-history-body { display: flex; flex-direction: column; gap: 6px; }
.dsh-triad-root {container: triad / inline-size; min-width:0; gap:8px; padding:10px 12px max(env(safe-area-inset-bottom),8px); overflow:auto; overscroll-behavior:contain;}
.dsh-triad-columns {min-height:178px}
.dsh-triad-column {--tri-channel:#35c9ff; position:relative; overflow:hidden;border-radius:4px; border-top:2px solid var(--tri-channel);padding:10px;}
.dsh-triad-column[data-source=dsh] {--tri-channel:#8c91ff}
.dsh-triad-column[data-source=agy] {--tri-channel:#21cba7}
.dsh-triad-column-name::before {content:'';display:inline-block;width:8px;height:8px;background:var(--tri-channel);margin:0 7px 1px 0}
.dsh-triad-header {flex:none; padding-bottom:0;border:none; gap:8px; flex-wrap:nowrap;}
.dsh-triad-header .dsh-triad-meta {flex:1;max-width:none;min-width:0;direction:rtl;text-align:left}
.dsh-triad-header .dsh-triad-button {margin-left:auto}
.dsh-triad-button {min-height:32px;flex:none;border-radius:3px; padding:4px 10px;white-space:nowrap;cursor:pointer}
.dsh-triad-input {border-radius:3px;min-height:48px;box-shadow:none;letter-spacing:normal;text-shadow:none;line-height:1.5;font-family:system-ui,sans-serif}
.dsh-triad-composer {align-items:stretch}
.dsh-triad-quota {margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));overflow:auto;max-height:30%;flex-shrink:0}
.dsh-triad-quota-card {min-width:0; border-radius:2px;overflow-wrap:anywhere}
.dsh-triad-switch {display:none}
.dsh-triad-scroll {overflow:auto; overscroll-behavior:contain; min-width:0}
.dsh-triad-message {overflow-wrap:anywhere;flex:none;user-select:text;font:14px/1.65 system-ui,sans-serif}
.dsh-triad-empty {align-self:center;text-align:center;margin:auto;font-size:13px;max-width:28em;padding:0 12px}
.dsh-triad-empty b {display:block;color:var(--dsw-alias-label-primary);font-size:15px;margin:12px 0 6px}
.dsh-triad-empty::before {content:'';display:block;margin:auto;width:36px;height:28px;background:var(--tri-channel);clip-path:polygon(0 10%,22% 10%,22% 23%,34% 23%,34% 36%,46% 36%,46% 61%,34% 61%,34% 74%,22% 74%,22% 87%,0 87%,0 74%,12% 74%,12% 61%,23% 61%,23% 36%,12% 36%,12% 23%,0 23%,0 10%,0 100%,51% 100%,51% 75%,100% 75%,100% 93%,51% 93%,51% 100%,0 100%)}
.dsh-triad-status {overflow-wrap:anywhere}
.dsh-triad-history {max-height:50%;overflow:auto}
.dsh-triad-root button:focus-visible,.dsh-triad-input:focus {outline:2px solid var(--tri-channel,#56ceff);outline-offset:1px}
body[data-dsh-arcade] .dsh-triad-column {background:linear-gradient(172deg,#143564c9,#0e203d 60%);box-shadow:inset 0 1px 15px #2739a119}
body[data-dsh-arcade] .dsh-triad-column:has(.dsh-triad-empty) .dsh-triad-scroll {background:radial-gradient(#65c5ff3d 1px,transparent 1px) center/16px 16px; mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent)}
body[data-dsh-arcade] .dsh-triad-column-name {color:var(--tri-channel)}
body[data-dsh-arcade] .dsh-triad-input {background:#101f39;color:#e5f4ff;border-color:#376b98}
body[data-dsh-arcade] .dsh-triad-button {background:#1b3b61;color:#d8eeff;border-color:#366080}
body[data-dsh-arcade] .dsh-triad-button-primary {background:var(--tri-channel);color:#071836}
body[data-dsh-arcade] .dsh-triad-button:hover:enabled {border-color:#9ae5ff}
body[data-dsh-arcade] .dsh-triad-empty {color:#b4cbe9}
body[data-dsh-arcade] .dsh-triad-empty::before {filter:drop-shadow(0 0 7px var(--tri-channel))}
@container triad (max-width:870px) {
  .dsh-triad-switch {display:flex;gap:4px}
  .dsh-triad-switch button {flex:1;min-width:0;margin:0;padding:4px;font-weight:600}
  .dsh-triad-switch button[aria-pressed=true] {box-shadow:inset 0 -3px #46caff;background-color:#368cff33}
  .dsh-triad-column[data-current=false] {display:none}
  .dsh-triad-quota {grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr))}
  .dsh-triad-button {min-height:40px}
  .dsh-triad-input {font-size:16px;resize:none}
  .dsh-triad-column-head {gap:4px}
  .dsh-triad-column-head .dsh-triad-column-name {display:none}
  .dsh-triad-column {padding:6px}
  .dsh-triad-column .dsh-triad-meta {max-width:35%}
}
@container triad (max-width:400px) {
  .dsh-triad-column .dsh-triad-meta {display:none}
  .dsh-triad-title {display:none}
  .dsh-triad-button {padding:4px 7px}
}
@media(max-height:540px) {
  .dsh-triad-root {gap:4px;padding:4px 6px}
  .dsh-triad-column {gap:4px}
  .dsh-triad-empty::before {display:none}
  .dsh-triad-empty b {margin:2px}
}
@media(prefers-reduced-motion:no-preference) {
  body[data-dsh-arcade] .dsh-triad-column:has(.dsh-triad-empty) .dsh-triad-scroll {animation:triad-pixels 14s linear infinite}
  @keyframes triad-pixels {to{background-position:calc(50% + 32px) calc(50% - 16px)}}
}
/* The native composer stays mounted with its draft. Keep pending actions visible. */
[data-conversation-content]:has(.dsh-triad-root):not(:has([data-chat-running],[data-approval-key],[data-approval],[data-pending-steering],[data-takeover],[data-permission-request],[role="alertdialog"],[data-composer-dock]:not(:empty) [data-pending])) [data-conversation-scroll] > [data-composer-seat]:not(:has([data-conversation-composer-overlay],[role="alert"],[role="dialog"])) { display:none }
[data-conversation-scroll]:has(.dsh-triad-root) [class*="_viewArea"] {flex:1 1 0!important;min-height:0!important}
.dsh-triad-root {flex:1; height:auto; min-width:0; padding-bottom:max(10px,env(safe-area-inset-bottom))}
.dsh-triad-header .dsh-triad-meta {direction:ltr; text-overflow:ellipsis}
.dsh-triad-column:has(.dsh-triad-empty) .dsh-triad-scroll {min-height:0}
.dsh-triad-column .dsh-triad-empty {flex:none}
.dsh-triad-column-head:has(.dsh-triad-actions:only-child) {justify-content:flex-end}
body[data-dsh-arcade] .dsh-triad-root .dsh-triad-button-primary {color:#0b203c;font-weight:600}
body[data-dsh-arcade] .dsh-triad-root .dsh-triad-button-primary:disabled {background:#24476d;color:#9eb7d8;opacity:1}
body[data-dsh-arcade] .dsh-triad-switch button[aria-pressed=true] {background:#25517e;color:white}
body[data-dsh-arcade] .dsh-triad-switch button[aria-pressed=true]::before {content:'▶';margin-right:5px;color:#79ebff;font-size:10px}
@media(max-height:540px){.dsh-triad-root .dsh-triad-columns{min-height:155px}.dsh-triad-input{height:46px;min-height:46px}}

`

    /** Fill `{name}` placeholders in one translated string. */
    function format(text, values) {
      if (values === undefined) return text
      return text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
    }

    async function readJsonResponse(response) {
      const text = await response.text()
      if (text === '') return null
      try {
        return JSON.parse(text)
      } catch {
        return null
      }
    }

    async function getJson(path, signal) {
      const response = await fetch(path, { method: 'GET', credentials: 'same-origin', signal })
      const value = await readJsonResponse(response)
      if (!response.ok) {
        const reason = value !== null && typeof value.error === 'string' ? value.error : `HTTP ${response.status}`
        throw new Error(reason)
      }
      return value
    }

    async function postJson(path, body, signal) {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
      const value = await readJsonResponse(response)
      if (!response.ok) {
        const reason = value !== null && typeof value.error === 'string' ? value.error : `HTTP ${response.status}`
        throw new Error(reason)
      }
      return value
    }

    /** Read one server-sent-event chat stream and report each decoded frame. */
    async function streamChat(request, onEvent) {
      const response = await fetch(`${BASE}/chat`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request.payload),
        signal: request.signal,
      })
      if (!response.ok || response.body === null) {
        const value = await readJsonResponse(response)
        const reason = value !== null && typeof value.error === 'string' ? value.error : `HTTP ${response.status}`
        throw new Error(reason)
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let complete = false
      let rest = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        rest += decoder.decode(value, { stream: true })
        for (;;) {
          const index = rest.indexOf('\n\n')
          if (index < 0) break
          const frame = rest.slice(0, index)
          rest = rest.slice(index + 2)
          const line = frame.split('\n').find((entry) => entry.startsWith('data:'))
          if (line === undefined) continue
          let event
          try {
            event = JSON.parse(line.slice(5).trim())
          } catch {
            continue
          }
          if (event.type === 'error') throw new Error(event.message)
          if (event.type === 'done') complete = true
          onEvent(event)
        }
      }
      if (!complete) throw new Error('Incomplete stream')
    }

    function timeLabel(iso) {
      if (typeof iso !== 'string' || iso === '') return null
      const value = new Date(iso)
      if (Number.isNaN(value.getTime())) return null
      return value.toLocaleString(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
    }

    /** One quota card: label plus rendered rows, with `unavailable` instead of an error. */
    function QuotaCard(props) {
      const { t, label, children } = props
      return h('div', { className: style.quotaCard },
        h('span', { className: style.quotaLabel }, label),
        h('span', { className: style.quotaValue }, children))
    }

    function CodexQuota(props) {
      const { t, section } = props
      if (section === undefined || section === null) return h('span', null, t('quota.loading'))
      if (section.available !== true) {
        return h('span', null, `${t('quota.unavailable')}${section.reason ? ` · ${section.reason}` : ''}`)
      }
      const window = (value) => {
        if (value === null || value === undefined) return t('quota.empty')
        const left = Number.isFinite(value.usedPercent) ? Math.round(Math.max(0,Math.min(100,100-value.usedPercent))*10)/10 : null
        const percent = left === null ? t('quota.empty') : t('quota.remaining')+' '+left+'%'
        const reset = timeLabel(value.resetsAt)
        return reset === null ? percent : `${percent} · ${t('quota.resetsAt')} ${reset}`
      }
      const credits = section.resetCreditsAvailable
      const period=(mins, fallback)=>[section.primary,section.secondary].find(item=>item?.windowDurationMins===mins) ??
        (fallback?.windowDurationMins == null ? fallback : null)
      return h('span', null,
        h('span', { className: style.quotaLine }, `${t('quota.fiveHour')} ${window(period(300,section.primary))}`),
        h('br'),
        h('span', { className: style.quotaLine }, `${t('quota.weekly')} ${window(period(10080,section.secondary))}`),
        credits == null ? null : h('span',{className:style.quotaLine},h('br'),t('quota.resetCredits')+' '+credits))
    }

    function AgyQuota(props) {
      const { t, section } = props
      if (section === undefined || section === null) return h('span', null, t('quota.loading'))
      if (section.available !== true) {
        return h('span', null, `${t('quota.unavailable')}${section.reason ? ` · ${section.reason}` : ''}`)
      }
      const rows = Array.isArray(section.rows) ? section.rows : []
      if (rows.length === 0) return h('span', null, t('quota.empty'))
      return h('span', null, rows.slice(0, 3).map((row, index) => h('span', {
        key: `agy-${index}`,
        className: style.quotaLine,
      }, `${row.join(' · ')}${index === rows.length - 1 ? '' : '\n'}`)))
    }

    function DshQuota(props) {
      const { t, section } = props
      if (section === undefined || section === null) return h('span', null, t('quota.loading'))
      const model = section.model?.model ?? null
      if (['walletLogin','apiBilling','provider','walletFailed'].includes(section.hint)) return h('span',null,t('quota.'+section.hint))
      if (section.available !== true) {
        return h('span', null,
          h('span', { className: style.quotaLine }, `${t('quota.unavailable')}${section.reason ? ` · ${section.reason}` : ''}`),
          model === null ? null : h('span', { className: style.quotaLine }, ` · ${t('thread.dshModel')} ${model}`))
      }
      const wallets = Array.isArray(section.wallets) ? section.wallets : []
      return h('span', null,
        wallets.map((wallet, index) => h('span', {
          key: `wallet-${index}`,
          className: style.quotaLine,
        }, `${wallet.currency} ${wallet.balance}${index === wallets.length - 1 ? '' : '\n'}`)),
        model === null ? null : h('span', { className: style.quotaLine }, ` · ${t('thread.dshModel')} ${model}`))
    }

    /** Read-only Codex history: list rows, then one thread transcript. */
    function HistoryPanel(props) {
      const { t, items, reason, thread, loading, activeId, onOpen, onClose } = props
      if (loading) return h('div', { className: style.history }, h('span', { className: style.status }, t('history.loading')))
      if (reason !== null) {
        return h('div', { className: style.history },
          h('span', { className: style.status }, `${t('history.unavailable')} ${reason === '' ? '' : `· ${reason}`}`))
      }
      if (thread !== null && thread !== undefined) {
        const rows = Array.isArray(thread.rows) ? thread.rows : []
        return h('div', { className: style.history },
          h('div', { className: style.columnHead },
            h('span', { className: style.meta }, `${thread.title} · ${t('history.readOnly')}`),
            h('div', { className: style.actions }, h('button', {
              type: 'button', className: style.button, onClick: onClose,
            }, t('column.historyClose')))),
          h('div', { className: style.historyBody },
            rows.length === 0
              ? h('span', { className: style.status }, t('history.empty'))
              : rows.slice(-40).map((row, index) => h('div', {
                key: `row-${index}`,
                className: `${style.message} ${row.role === 'user' ? style.messageUser : style.messageAssistant}`,
              }, row.text))))
      }
      const list = Array.isArray(items) ? items : []
      if (list.length === 0) return h('div', { className: style.history }, h('span', { className: style.status }, t('history.empty')))
      return h('div', { className: style.history }, list.map((item) => h('button', {
        key: item.id,
        type: 'button',
        className: `${style.historyRow}${item.id === activeId ? ` ${style.historyActive}` : ''}`,
        onClick: () => onOpen(item.id),
        title: item.id,
      }, `${item.name !== null && item.name !== undefined && item.name !== '' ? item.name : (item.preview || item.id)}${item.updatedAt === null ? '' : ` · ${timeLabel(new Date(item.updatedAt * 1000).toISOString())}`}`)))
    }

    /** One source column: composer, transcript, and the per-source actions. */
    function Column(props) {
      const {
        t, sessionId, source, title, note, messages, draft, busy, disabled, error,
        onChangeDraft, onSend, onStop, onReset, onToggleHistory, historyOpen,
        historyItems, historyReason, historyThread, historyLoading, historyActive,
        onOpenHistory, onCloseHistory, allowHistory, metaNote,
      } = props
      const listRef = React.useRef(null)
      const pinned = React.useRef(true)

      React.useEffect(() => {
        const node = listRef.current
        if (node !== null && pinned.current && node.clientHeight) node.scrollTop = node.scrollHeight
      }, [messages, props.current])

      const onKeyDown = (event) => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229 || event.repeat || window.matchMedia('(pointer:coarse)').matches) return
        event.preventDefault()
        onSend()
      }

      const head = h('div', { className: style.columnHead },
        h('span', { className: style.columnName }, title),
        note === null || note === undefined ? null : h('span', { className: style.meta }, note),
        metaNote === null || metaNote === undefined ? null : h('span', { className: style.meta }, metaNote),
        h('div', { className: style.actions },
          allowHistory
            ? h('button', {
              type: 'button', className: style.button, onClick: onToggleHistory,
            }, historyOpen ? t('column.historyClose') : t('column.history'))
            : null,
          h('button', { type: 'button', className: style.button, disabled: busy || disabled, onClick: onReset }, t('column.reset'))))

      const composer = h('div', { className: style.composer },
        h('textarea', {
          className: style.input,
          value: draft,
          rows: 2,
          placeholder: format(t('composer.placeholder'), { source: title }),
          'aria-label': format(t('composer.placeholder'), { source: title }),
          onChange: (event) => onChangeDraft(event.target.value),
          onKeyDown,
        }),
        busy
          ? h('button', { type: 'button', className: style.button, onClick: onStop }, t('composer.stop'))
          : h('button', {
            type: 'button',
            className: `${style.button} ${style.buttonPrimary}`,
            disabled: disabled || draft.trim() === '',
            onClick: onSend,
          }, t('composer.send')))

      const transcript = h('div', { className: style.scroll, ref: listRef, onScroll: ({currentTarget:n}) => { pinned.current = n.scrollHeight - n.scrollTop - n.clientHeight < 44 } },
        messages.length === 0 ? h('div', { className: style.empty }, h('b',null,title), t(source+'Intro')) : null,
        messages.map((message) => h('div', {
          key: message.id,
          className: [
            style.message,
            message.role === 'user' ? style.messageUser : style.messageAssistant,
            message.error === true ? style.messageError : '',
          ].filter((entry) => entry !== '').join(' '),
        }, message.text === '' && message.streaming === true ? t('thread.working') : message.text)),
        busy && messages.at(-1)?.text ? h('span', { className: style.status }, t('thread.working')) : null,
        error === null || error === undefined ? null : h('span', { className: style.status }, `${t('thread.error')} · ${error}`))

      return h('section', { className: style.column, 'data-current':String(props.current), 'data-source':source, 'aria-label':title },
        head,
        historyOpen
          ? h(HistoryPanel, {
            t,
            items: historyItems,
            reason: historyReason,
            thread: historyThread,
            loading: historyLoading,
            activeId: historyActive,
            onOpen: onOpenHistory,
            onClose: onCloseHistory,
          })
          : null,
        transcript,
        composer)
    }

    /** The tab itself: quota header plus the three source columns. */
    const cache = new Map()
    function TriadView(props) {
      const { t, sessionId } = props
      const [info, setInfo] = React.useState(null)
      const [current, setCurrent] = React.useState(cache.get(sessionId)?.current ?? 'codex')
      const [showQuota, setShowQuota] = React.useState(false)
      const [resetting, setResetting] = React.useState({})
      const [quota, setQuota] = React.useState(null)
      const [quotaError, setQuotaError] = React.useState(null)
      const [refreshing, setRefreshing] = React.useState(false)
      const [threads, setThreads] = React.useState(cache.get(sessionId)?.threads ?? { codex: [], dsh: [], agy: [] })
      const [drafts, setDrafts] = React.useState(cache.get(sessionId)?.drafts ?? { codex: '', dsh: '', agy: '' })
      const [busy, setBusy] = React.useState({ codex: false, dsh: false, agy: false })
      const [errors, setErrors] = React.useState({ codex: null, dsh: null, agy: null })
      const [historyOpen, setHistoryOpen] = React.useState(false)
      const [historyItems, setHistoryItems] = React.useState([])
      const [historyReason, setHistoryReason] = React.useState(null)
      const [historyThread, setHistoryThread] = React.useState(null)
      const [historyLoading, setHistoryLoading] = React.useState(false)
      const [historyActive, setHistoryActive] = React.useState(null)
      const controllers = React.useRef({})
      const [aliases, setAliases] = React.useState({ codex: null, agy: null })

      React.useEffect(() => {
        cache.delete(sessionId)
        cache.set(sessionId, {drafts, current, threads:Object.fromEntries(Object.entries(threads).map(([source,rows]) => [source,rows.slice(-100).map(m => m.streaming ? {...m,streaming:false,text:m.text || t('thread.aborted')} : m)]))})
        if (cache.size > 20) cache.delete(cache.keys().next().value)
      }, [sessionId,drafts,current,threads])
      React.useEffect(() => {
        const ctrl = new AbortController()
        getJson(BASE+'/info?sessionId='+encodeURIComponent(sessionId),ctrl.signal)
          .then(value => setInfo(value ?? {}))
          .catch(() => { if (!ctrl.signal.aborted) setInfo({}) })
        return () => ctrl.abort()
      }, [sessionId])
      const loadQuota = React.useCallback((refresh) => {
        const controller = new AbortController()
        controllers.current.quota?.abort()
        controllers.current.quota = controller
        setRefreshing(true)
        const query = `sessionId=${encodeURIComponent(sessionId)}${refresh === true ? '&refresh=1' : ''}`
        getJson(`${BASE}/quota?${query}`, controller.signal)
          .then((value) => {
            setQuota(value)
            setQuotaError(null)
          })
          .catch((error) => {
            if (controller.signal.aborted) return
            setQuotaError(String(error !== null && error !== undefined && error.message !== undefined ? error.message : error))
          })
          .finally(() => {
            if (!controller.signal.aborted) setRefreshing(false)
          })
        return controller
      }, [sessionId])

      React.useEffect(() => () => {
        for (const controller of Object.values(controllers.current)) {
          try {
            controller.abort()
          } catch {
            // Already settled.
          }
        }
        controllers.current = {}
      }, [])

      const patchThreads = (source, update) => {
        setThreads((current) => ({ ...current, [source]: update(current[source]) }))
      }

      const send = (source) => {
        const text = drafts[source].trim()
        if (text === '' || busy[source] || controllers.current[source] || !info?.cwd) return
        setDrafts((current) => ({ ...current, [source]: '' }))
        setErrors((current) => ({ ...current, [source]: null }))
        const assistantId = nextId()
        const userMessage = { id: nextId(), role: 'user', text }
        patchThreads(source, (list) => [...list, userMessage, { id: assistantId, role: 'assistant', text: '', streaming: true }])
        setBusy((current) => ({ ...current, [source]: true }))
        const controller = new AbortController()
        controllers.current[source] = controller
        const append = (delta) => {
          patchThreads(source, (list) => list.map((message) => (
            message.id === assistantId ? { ...message, text: message.text + delta } : message)))
        }
        streamChat({
          payload: { sessionId, source, text },
          signal: controller.signal,
        }, (event) => {
          if (event.type === 'delta') append(event.text)
          else if (event.type === 'conversation') setAliases((current) => ({ ...current, [source]: event.conversationId }))
          else if (event.type === 'done') {
            if (event.conversationId !== undefined && event.conversationId !== null) {
              setAliases((current) => ({ ...current, [source]: event.conversationId }))
            }
          } else if (event.type === 'error') {
            setErrors((current) => ({ ...current, [source]: event.message }))
          }
        }).catch((error) => {
          if (controller.signal.aborted) {
            patchThreads(source, (list) => list.map((message) => (
              message.id === assistantId && message.text === '' ? { ...message, text: t('thread.aborted') } : message)))
            return
          }
          setDrafts(current => current[source] ? current : {...current,[source]:text})
          const reason = error !== null && error !== undefined && error.message !== undefined ? error.message : String(error)
          setErrors((current) => ({ ...current, [source]: reason }))
          patchThreads(source, list => list.filter(message => message.id !== assistantId || message.text !== ''))
        }).finally(() => {
          setBusy((current) => ({ ...current, [source]: false }))
          patchThreads(source, (list) => list.map((message) => (
            message.id === assistantId ? { ...message, streaming: false } : message)))
          delete controllers.current[source]
        })
      }

      const stop = (source) => {
        const controller = controllers.current[source]
        if (controller === undefined) return
        controller.abort()
      }

      const reset = async (source) => {
        if (controllers.current[source] || !window.confirm(t('resetConfirm'))) return
        const ctrl = new AbortController()
        controllers.current[source] = ctrl
        setResetting(s => ({...s,[source]:true}))
        try {
          const value = await postJson(BASE+'/reset', {sessionId,source}, ctrl.signal)
          if (!value?.ok) throw new Error('Reset failed')
          setAliases(s => ({...s,[source]:null}))
          setErrors(s => ({...s,[source]:null}))
          patchThreads(source, () => [])
        } catch (err) { if (!ctrl.signal.aborted) setErrors(s => ({...s,[source]:err.message})) }
        finally { delete controllers.current[source]; setResetting(s => ({...s,[source]:false})) }
      }

      const openHistory = () => {
        controllers.current.history?.abort()
        const next = !historyOpen
        setHistoryOpen(next)
        if (!next) return
        controllers.current.history?.abort()
        const ctrl = controllers.current.history = new AbortController()
        setHistoryLoading(true)
        setHistoryThread(null)
        setHistoryReason(null)
        getJson(`${BASE}/history?source=codex&limit=10`,ctrl.signal)
          .then((value) => {
            if (value !== null && value.available === true) {
              setHistoryItems(Array.isArray(value.items) ? value.items : [])
              setHistoryReason(null)
            } else {
              setHistoryItems([])
              setHistoryReason(value !== null && typeof value.reason === 'string' ? value.reason : '')
            }
          })
          .catch(error => { if (!ctrl.signal.aborted) setHistoryReason(error.message) })
          .finally(() => { if (!ctrl.signal.aborted) setHistoryLoading(false) })
      }

      const openHistoryThread = (threadId) => {
        controllers.current.history?.abort()
        const ctrl = controllers.current.history = new AbortController()
        setHistoryLoading(true)
        setHistoryActive(threadId)
        getJson(`${BASE}/history?source=codex&threadId=${encodeURIComponent(threadId)}`,ctrl.signal)
          .then((value) => {
            if (value !== null && value.available === true) setHistoryThread(value.thread ?? null)
            else setHistoryReason(value !== null && typeof value.reason === 'string' ? value.reason : '')
          })
          .catch(error => { if (!ctrl.signal.aborted) setHistoryReason(error.message) })
          .finally(() => { if (!ctrl.signal.aborted) setHistoryLoading(false) })
      }

      const closeHistoryThread = () => {
        controllers.current.history?.abort()
        setHistoryLoading(false)
        setHistoryThread(null)
        setHistoryActive(null)
      }

      const codexSection = quota === null ? null : quota.codex
      const dshSection = quota === null ? null : quota.dsh
      const agySection = quota === null ? null : quota.agy
      const cwd = info?.cwd || (info ? t('missing') : t('pending'))
      const header = h('header',{className:style.header},
        h('strong',{className:style.title},t('header.title')),
        h('span',{className:style.meta,title:cwd},h('bdi',null,info?.cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() || cwd : cwd)),
        h('button',{type:'button',className:style.button,'aria-expanded':showQuota,onClick:()=>{
          if (!showQuota && !refreshing) loadQuota(false)
          setShowQuota(v => !v)
        }},showQuota?t('hide'):t('usage')))
      const usage = showQuota && h('div',{className:style.quotaRow},
        h(QuotaCard,{t,label:t('quota.codex')},h(CodexQuota,{t,section:codexSection})),
        h(QuotaCard,{t,label:t('quota.dsh')},h(DshQuota,{t,section:dshSection})),
        h(QuotaCard,{t,label:t('quota.agy')},h(AgyQuota,{t,section:agySection})),
        h('button',{type:'button',className:style.button,disabled:refreshing,onClick:()=>loadQuota(true)},refreshing?t('quota.loading'):t('quota.refresh')),
        quota?.readAt && h('span',{className:style.status},t('quota.snapshot')+' '+timeLabel(quota.readAt)),
        quotaError && h('span',{className:style.status,role:'alert'},quotaError))
      const picker = h('div',{className:'dsh-triad-switch',role:'group','aria-label':t('header.title')},
        ['codex','dsh','agy'].map(source => h('button',{type:'button',key:source,className:style.button,
          'aria-pressed':current===source,onClick:()=>setCurrent(source)},
          source==='agy'?'Gemini':t('source.'+source),busy[source]?' •':errors[source]?' !':drafts[source]?' ✎':'')))

      const column = (source, title, note, allowHistory) => {
        const alias = aliases[source]
        return h(Column, {
          key: source,
          t,
          sessionId,
          source,
          title,
          note,
          metaNote: typeof alias === 'string' && alias !== '' ? `${source === 'agy' ? t('thread.agyConversation') : 'thread'} ${alias.slice(0, 8)}` : null,
          messages: threads[source],
          draft: drafts[source],
          busy: busy[source],
          current:current===source,
          disabled:!info?.cwd || !!resetting[source],
          error: errors[source],
          onChangeDraft: (value) => setDrafts((current) => ({ ...current, [source]: value })),
          onSend: () => send(source),
          onStop: () => stop(source),
          onReset: () => reset(source),
          onToggleHistory: openHistory,
          historyOpen: allowHistory && historyOpen,
          historyItems,
          historyReason,
          historyThread,
          historyLoading,
          historyActive,
          onOpenHistory: openHistoryThread,
          onCloseHistory: closeHistoryThread,
          allowHistory,
        })
      }

      return h('div', { className: style.root },
        h('style', null, css),
        header, usage, picker,
        h('div', { className: style.columns },
          column('codex', t('source.codex'), info?.write?t('write'):t('readOnly'), info?.history === true),
          column('dsh', t('source.dsh'), t('column.dshNote'), false),
          column('agy', t('source.agy'), null, false)))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'dsh-triad-console: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'dsh-triad-console:triad',
          order: 45,
          label: () => t('view.label'),
        }, (props) => h(TriadView, { key:props.sessionId, t, sessionId: props.sessionId })))
      },
    }
  },
})

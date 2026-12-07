/**
 * dsh-purge — browser half.
 *
 * The registry id MUST be the full package name: the client module loader looks
 * the factory up by package name, so a bare `dsh-purge` never matches and the
 * plugin silently fails to activate (see Issue #1).
 *
 * The session "..." menu entries are the same two slot rows as 1.0.2 (same ids,
 * same order, same labels). Only the dialog changed: one overlay is created when
 * the user confirms, it morphs in place (confirm → progress → result), and it is
 * destroyed exactly once. Nothing is unmounted and rebuilt, and a session delete
 * never reloads the page, so the screen no longer flashes.
 */
window.__ModuleLoader__.load({
  id: '@manbaout-08/dsh-purge',
  factory(require) {
    'use strict'

    const react = require('react')
    const h = react.createElement

    let MenuItemButton = null
    try {
      MenuItemButton = require('@deepseek-ai/dsh-client-ui-primitives').MenuItemButton
    } catch {
      MenuItemButton = null
    }

    /* ── host bridge ─────────────────────────────────────────────────── */

    function candidates(name) {
      const list = []
      try { list.push(new URL(name, document.baseURI).href) } catch { /* baseURI unusable */ }
      list.push('/' + name)
      try { list.push(new URL('/' + name, window.location.origin).href) } catch { /* no origin */ }
      return list.filter((item, index) => list.indexOf(item) === index)
    }

    function parse(response) {
      return response.text().then((text) => {
        let data = null
        try { data = JSON.parse(text) } catch { /* not json */ }
        if (data === null) {
          const fault = new Error(response.ok ? '宿主返回了无法解析的内容' : 'HTTP ' + response.status)
          fault.status = response.status
          throw fault
        }
        return data
      })
    }

    async function post(name, payload) {
      for (const url of candidates(name)) {
        let response
        try {
          response = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            credentials: 'same-origin',
            cache: 'no-store',
          })
        } catch {
          continue
        }
        if (response.status === 404 || response.status === 405) continue
        return await parse(response)
      }
      throw new Error('宿主桥接未就绪，请重启 DSH 后重试')
    }

    /* ── styles ──────────────────────────────────────────────────────── */

    const STYLE_ID = 'dsh-purge-ui-style'
    const CSS = `
.dpg-mask{
  position:fixed; inset:0; z-index:2147483000;
  display:flex; align-items:center; justify-content:center;
  padding:24px; box-sizing:border-box;
  background:rgba(6,8,12,.42);
  -webkit-backdrop-filter:blur(3px); backdrop-filter:blur(3px);
  animation:dpg-fade .16s ease-out both;
  -webkit-tap-highlight-color:transparent;
}
.dpg-mask.is-leaving{ animation:dpg-fade .18s ease-in reverse both; }
.dpg-card{
  position:relative; overflow:hidden;
  width:min(380px,100%); box-sizing:border-box;
  padding:22px 22px 16px; border-radius:16px;
  background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-1,#202127));
  color:var(--dsw-alias-label-primary,#f3f4f6);
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));
  box-shadow:0 24px 60px rgba(0,0,0,.45);
  animation:dpg-rise .22s cubic-bezier(.22,.85,.3,1) both;
  font-family:inherit;
}
.dpg-head{ display:flex; align-items:flex-start; gap:10px; }
.dpg-glyph{
  position:relative; flex:none; width:26px; height:26px; margin-top:-2px;
  display:flex; align-items:center; justify-content:center;
  border-radius:50%; line-height:0;
  background:rgba(240,180,60,.16); color:#e8b34a;
  transition:background-color .24s ease,color .24s ease;
}
.dpg-glyph > svg{ display:block; width:14px; height:14px; }
.dpg-glyph.is-busy > svg{ animation:dpg-pulse 1.3s ease-in-out infinite; }
.dpg-glyph.is-ok{ background:rgba(60,190,130,.18); color:#3fc08a; }
.dpg-glyph.is-bad{ background:rgba(240,90,90,.18); color:#f26a6a; }
/* the tick / cross draw themselves in instead of appearing */
.dpg-glyph.is-ok > svg path,
.dpg-glyph.is-bad > svg path{
  stroke-dasharray:1; stroke-dashoffset:1;
  animation:dpg-draw .3s cubic-bezier(.22,.85,.3,1) both;
}
.dpg-glyph.is-bad > svg path:nth-child(2){ animation-delay:.1s; }
.dpg-ring{
  position:absolute; left:0; top:0; width:26px; height:26px;
  border-radius:50%; border:1.5px solid currentColor;
  pointer-events:none; box-sizing:border-box;
}
.dpg-title{
  font-size:15px; font-weight:600; letter-spacing:.2px;
  line-height:1.5; flex:1;
}
.dpg-bar{
  position:absolute; left:0; right:0; top:0; height:2px;
  overflow:hidden; opacity:0; pointer-events:none;
  transition:opacity .22s ease;
}
.dpg-bar.on{ opacity:1; }
.dpg-bar i{
  position:absolute; top:0; left:-45%; height:100%; width:45%;
  background:linear-gradient(90deg,rgba(90,140,255,0),rgba(120,165,255,.95),rgba(90,140,255,0));
  animation:dpg-slide 1.15s ease-in-out infinite;
}
.dpg-body{
  margin:10px 0 0; padding-left:36px; min-height:52px;
  font-size:13px; line-height:1.72;
  color:var(--dsw-alias-label-secondary,rgba(235,238,245,.72));
  white-space:pre-wrap; word-break:break-word;
}
.dpg-foot{ display:flex; justify-content:flex-end; gap:8px; margin-top:14px; min-height:36px; align-items:center; }
.dpg-btn{
  min-width:84px; height:36px; padding:0 16px;
  border-radius:9px; border:1px solid transparent;
  font-size:13px; font-family:inherit; font-weight:500;
  cursor:pointer; outline:none;
  -webkit-tap-highlight-color:transparent; touch-action:manipulation;
  transition:background-color .14s ease,opacity .14s ease,border-color .14s ease;
}
.dpg-btn.is-ghost{
  background:transparent; color:var(--dsw-alias-label-secondary,rgba(235,238,245,.72));
  border-color:var(--dsw-alias-border-l2,rgba(255,255,255,.14));
}
.dpg-btn.is-ghost:hover{ background:rgba(128,128,128,.12); }
.dpg-btn.is-danger{ background:var(--dsw-alias-state-error-primary,#e5484d); color:#fff; }
.dpg-btn.is-danger:hover{ filter:brightness(1.08); }
.dpg-btn.is-primary{ background:rgba(90,140,255,.92); color:#fff; }
.dpg-btn.is-primary:hover{ background:rgba(104,152,255,1); }
.dpg-btn:disabled{ opacity:.45; cursor:default; }
@keyframes dpg-fade{ from{opacity:0} to{opacity:1} }
@keyframes dpg-rise{ from{opacity:0; transform:translateY(8px) scale(.985)} to{opacity:1; transform:none} }
@keyframes dpg-slide{ 0%{left:-45%} 100%{left:100%} }
@keyframes dpg-pulse{ 0%,100%{opacity:.55} 50%{opacity:1} }
@keyframes dpg-draw{ to{ stroke-dashoffset:0 } }
@media (max-width:520px){
  .dpg-mask{ padding:16px; align-items:flex-end; }
  .dpg-card{ width:100%; border-radius:18px; padding:20px 18px 14px; }
  .dpg-body{ font-size:13.5px; padding-left:34px; }
  .dpg-foot{ gap:10px; }
  .dpg-btn{ flex:1; height:42px; min-width:0; }
}
@media (prefers-reduced-motion:reduce){
  .dpg-mask,.dpg-mask.is-leaving,.dpg-card,.dpg-glyph.is-busy,.dpg-bar i{ animation:none !important; }
  .dpg-glyph.is-ok > svg path,.dpg-glyph.is-bad > svg path{ animation:none !important; stroke-dashoffset:0 !important; }
}
`

    function ensureStyle() {
      if (document.getElementById(STYLE_ID) !== null) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }

    /* ── the single-overlay dialog ───────────────────────────────────── */

    let mounted = null

    function button(label, variant) {
      const node = document.createElement('button')
      node.type = 'button'
      node.className = 'dpg-btn ' + (variant ?? 'is-ghost')
      node.textContent = label
      return node
    }

    const SVG_NS = 'http://www.w3.org/2000/svg'

    /** Inline vector marks so the glyph is pixel-centred, not font-dependent. */
    function makeIcon(kind) {
      const svg = document.createElementNS(SVG_NS, 'svg')
      svg.setAttribute('viewBox', '0 0 16 16')
      svg.setAttribute('aria-hidden', 'true')
      const draw = (tag, attrs) => {
        const node = document.createElementNS(SVG_NS, tag)
        for (const key of Object.keys(attrs)) node.setAttribute(key, attrs[key])
        if ('d' in attrs) {
          /* pathLength=1 lets the CSS draw-in use a plain 0→1 dash offset */
          if (typeof node.setAttributeNS === 'function') node.setAttributeNS(null, 'pathLength', '1')
          else node.setAttribute('pathLength', '1')
        }
        svg.append(node)
      }
      if (kind === 'ok') {
        draw('path', { d: 'M3.4 8.3 6.6 11.4 12.6 4.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
      } else if (kind === 'bad') {
        draw('path', { d: 'M4.7 4.7 11.3 11.3', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round' })
        draw('path', { d: 'M11.3 4.7 4.7 11.3', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round' })
      } else if (kind === 'busy') {
        draw('circle', { cx: '8', cy: '8', r: '3.2', fill: 'currentColor' })
      } else {
        draw('path', { d: 'M8 3.4 8 9.2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round' })
        draw('circle', { cx: '8', cy: '12.2', r: '1.05', fill: 'currentColor' })
      }
      return svg
    }

    function setGlyph(node, kind) {
      node.className = 'dpg-glyph' + (kind === 'warn' ? '' : ' is-' + kind)
      const icon = makeIcon(kind)
      if (typeof node.replaceChildren === 'function') node.replaceChildren(icon)
      else { node.textContent = ''; node.append(icon) }
    }

    /* ── motion helpers: every state change animates in place ───────── */

    function tween(node, frames, options) {
      if (node === null || typeof node.animate !== 'function') return null
      try { return node.animate(frames, options) } catch { return null }
    }

    /** Cross-fade a line of text so a state change never pops. */
    const swapTicket = new WeakMap()

    /**
     * @param commit optional writer; lets the caller wrap the text change (the
     * card height is measured and animated around it) instead of assigning it.
     */
    function swapText(node, text, commit) {
      if (node.textContent === text) return
      const ticket = (swapTicket.get(node) ?? 0) + 1
      swapTicket.set(node, ticket)
      /* a newer state supersedes the one still fading out */
      if (typeof node.getAnimations === 'function') {
        for (const anim of node.getAnimations()) anim.cancel()
      }
      const out = tween(node, [{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: 'ease-in', fill: 'forwards' })
      let done = false
      let fallback = 0
      const apply = () => {
        if (done || swapTicket.get(node) !== ticket) return
        done = true
        clearTimeout(fallback)
        if (typeof commit === 'function') commit(text)
        else node.textContent = text
        if (out !== null) out.cancel()
        tween(node, [{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
          { duration: 200, easing: 'cubic-bezier(.22,.85,.3,1)' })
      }
      /* the timer is the real guarantee: a throttled window (or a frozen
         animation clock) must never leave the old state on screen */
      fallback = setTimeout(apply, 160)
      if (out !== null && typeof out.finished === 'object') out.finished.then(apply, apply)
      else apply()
    }

    /**
     * Change the text and let the card grow / shrink into its new height in the
     * same beat, so a two-line result does not slam the card short.
     */
    function animateCardHeight(card, write) {
      const canMeasure = card !== null
        && typeof card.getBoundingClientRect === 'function'
        && card.style !== undefined
      const from = canMeasure ? card.getBoundingClientRect().height : 0
      if (!canMeasure || !(from > 0)) { write(); return }

      card.style.transition = 'none'
      card.style.height = from + 'px'
      write()
      card.style.height = 'auto'
      const to = card.getBoundingClientRect().height
      card.style.height = from + 'px'
      if (!(to > 0) || Math.abs(to - from) < 1) {
        card.style.height = ''
        card.style.transition = ''
        return
      }
      void card.offsetHeight
      card.style.transition = 'height .3s cubic-bezier(.22,.85,.3,1)'
      card.style.height = to + 'px'

      clearTimeout(card.__dpgHeight)
      card.__dpgHeight = setTimeout(() => {
        card.style.transition = ''
        card.style.height = ''
      }, 320)
    }

    /** Swap the mark, pulse the ring outward, and pop the circle. */
    function morphGlyph(node, kind) {
      setGlyph(node, kind)
      const ring = document.createElement('span')
      ring.className = 'dpg-ring'
      if (typeof node.append === 'function') node.append(ring)
      tween(ring, [{ transform: 'scale(.66)', opacity: 0.55 }, { transform: 'scale(1.9)', opacity: 0 }],
        { duration: 420, easing: 'cubic-bezier(.22,.85,.3,1)' })
      tween(node, [{ transform: 'scale(.88)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }],
        { duration: 360, easing: 'cubic-bezier(.34,1.3,.5,1)' })
      setTimeout(() => { try { ring.remove() } catch { /* already gone */ } }, 460)
    }

    /** Fade a control out, then drop it, so the footer never blinks empty. */
    function drop(node) {
      const out = tween(node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(3px)' }],
        { duration: 130, easing: 'ease-in', fill: 'forwards' })
      let gone = false
      let fallback = 0
      const kill = () => {
        if (gone) return
        gone = true
        clearTimeout(fallback)
        node.remove()
      }
      fallback = setTimeout(kill, 190)
      if (out !== null && typeof out.finished === 'object') out.finished.then(kill, kill)
      else kill()
    }

    /** Fade a freshly added control in. */
    function enter(node) {
      tween(node, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 220, easing: 'cubic-bezier(.22,.85,.3,1)' })
    }

    function openFlow(spec) {
      ensureStyle()
      if (mounted !== null) return false

      const mask = document.createElement('div')
      mask.className = 'dpg-mask'
      mask.setAttribute('role', 'dialog')
      mask.setAttribute('aria-modal', 'true')

      const card = document.createElement('div')
      card.className = 'dpg-card'

      const head = document.createElement('div')
      head.className = 'dpg-head'
      const glyph = document.createElement('span')
      setGlyph(glyph, 'warn')
      const title = document.createElement('div')
      title.className = 'dpg-title'
      title.textContent = spec.title
      head.append(glyph, title)

      const bar = document.createElement('div')
      bar.className = 'dpg-bar'
      bar.append(document.createElement('i'))

      const body = document.createElement('div')
      body.className = 'dpg-body'
      body.textContent = spec.message

      /* body is the only line count that changes, so the card height follows it */
      const writeBody = (text) => { animateCardHeight(card, () => { body.textContent = text }) }

      const foot = document.createElement('div')
      foot.className = 'dpg-foot'

      const info = spec.confirmText === null
      const cancel = button(info ? '知道了' : '取消', 'is-ghost')
      const confirm = info ? null : button(spec.confirmText ?? '彻底删除', 'is-danger')
      if (info) foot.append(cancel)
      else foot.append(cancel, confirm)

      card.append(bar, head, body, foot)
      mask.append(card)
      document.body.appendChild(mask)
      mounted = mask

      function close() {
        if (mounted !== mask) return
        mounted = null
        document.removeEventListener('keydown', onKey, true)
        mask.classList.add('is-leaving')
        setTimeout(() => { mask.remove() }, 200)
        if (typeof spec.onClose === 'function') spec.onClose()
      }

      function onKey(event) {
        if (event.key === 'Escape' && mounted === mask) {
          event.stopPropagation()
          close()
        }
      }
      document.addEventListener('keydown', onKey, true)
      cancel.addEventListener('click', close)
      mask.addEventListener('mousedown', (event) => { if (event.target === mask) close() })

      if (confirm !== null) confirm.addEventListener('click', () => {
        if (confirm.disabled) return
        confirm.disabled = true
        cancel.disabled = true
        drop(cancel)
        drop(confirm)

        bar.classList.add('on')
        morphGlyph(glyph, 'busy')
        swapText(title, spec.busyTitle ?? '正在删除…')
        swapText(body, spec.busyMessage ?? '正在清除磁盘上的文件，请不要关闭窗口。', writeBody)

        /* keep the progress state on screen long enough to read it, so even an
           instant delete plays as confirm → busy → done instead of a jolt */
        const startedAt = Date.now()

        const finish = (result) => {
          bar.classList.remove('on')
          const ok = result !== null && result.ok === true
          morphGlyph(glyph, ok ? 'ok' : 'bad')
          swapText(title, ok ? '已彻底删除' : '删除失败')
          swapText(body, (result !== null && typeof result.text === 'string' && result.text !== '')
            ? result.text
            : (ok ? '完成' : '未知错误'), writeBody)
          const done = button('完成', ok ? 'is-primary' : 'is-ghost')
          done.addEventListener('click', close)
          foot.append(done)
          enter(done)
          if (typeof spec.onSettled === 'function') spec.onSettled(ok)
        }

        const settle = (result) => {
          const rest = (typeof spec.minBusy === 'number' ? spec.minBusy : 420) - (Date.now() - startedAt)
          if (rest > 0) setTimeout(() => finish(result), rest)
          else finish(result)
        }

        Promise.resolve()
          .then(() => spec.run())
          .then((result) => { settle(result ?? { ok: true }) })
          .catch((error) => {
            settle({ ok: false, text: String(error && error.message ? error.message : error) })
          })
      })

      return true
    }

    /* ── deletion transport: host bridge first, command bridge second ── */

    let executeCommand = null

    /* The client Workspace service deletes a registration *and* drops it from
       the sidebar projection in the same frame (`remove(id, true)`), while the
       host's own `remove` follow frame can land a beat later. Deleting through
       it is what makes one click enough: the row is gone before the dialog has
       finished morphing into its result state. */
    let workspacesService = null

    function pickWorkspaceService(ctx) {
      try {
        const service = ctx.get('workspaces')
        return service !== undefined && typeof service.delete === 'function' ? service : null
      } catch {
        return null
      }
    }

    function normalizeCommand(res, line) {
      if (!res || res.ok !== true) {
        const code = res && res.error ? res.error.code : 'no-response'
        const msg = res && res.error ? res.error.message : '客户端没有收到宿主响应'
        return { ok: false, text: code + ' ' + msg + '\n命令：' + line }
      }
      if (res.value === undefined || res.value === null) return { ok: false, text: '宿主返回了空结果\n命令：' + line }
      return { ok: res.value.kind !== 'error', text: String(res.value.text ?? '') }
    }

    async function perform(kind, sessionId, title, mode) {
      const route = kind === 'session'
        ? 'dsh-purge/session'
        : (mode === 'ungrouped' ? 'dsh-purge/ungrouped' : 'dsh-purge/workspace')
      const payload = kind === 'session'
        ? { id: sessionId, title }
        : (mode === 'ungrouped' ? {} : { id: sessionId, title, by: 'session' })
      try {
        const data = await post(route, payload)
        if (data !== null && typeof data.ok === 'boolean') return data
      } catch { /* fall through to the command bridge */ }

      const line = kind === 'session' ? '/purge session ' + sessionId : '/purge workspace-of ' + sessionId
      if (executeCommand === null) throw new Error('宿主桥接未就绪，请重启 DSH 后重试')
      return normalizeCommand(await executeCommand(sessionId, line), line)
    }

    /**
     * Whole-workspace delete in two beats: the host clears the session files
     * first and tells us which workspace it belongs to, then the client
     * service drops the registration so the sidebar row leaves immediately.
     * If that service is missing (older client build) the one-shot host route
     * still does the whole job.
     */
    async function performWorkspaceGroup(sessionId, title) {
      if (workspacesService !== null) {
        let pre = null
        try {
          pre = await post('dsh-purge/workspace', { id: sessionId, title, by: 'session', filesOnly: true })
        } catch {
          pre = null
        }
        if (pre !== null && pre.ok === false) return pre
        if (pre !== null && typeof pre.workspaceId === 'string' && pre.workspaceId !== '') {
          try {
            await workspacesService.delete(pre.workspaceId)
            return { ok: true, text: String(pre.text ?? '') }
          } catch {
            /* the registration is still there; finish it the one-shot way */
          }
        }
      }
      return await perform('workspace', sessionId, title, 'group')
    }

    /* ── the two menu rows (same as 1.0.2) ───────────────────────────── */

    function workspaceFlow(sessionId, title) {
      return Promise.resolve()
        .then(() => post('dsh-purge/workspace-probe', { id: sessionId }))
        .catch(() => null)
        .then((probe) => {
          const count = probe !== null && typeof probe.count === 'number' ? probe.count : null

          if (probe !== null && probe.kind === 'ungrouped') {
            if (count === 0) {
              openFlow({
                title: '这里已经没有会话了',
                message: '「未分组」下已经没有会话了，没有需要删除的东西。',
                confirmText: null,
              })
              return
            }
            openFlow({
              title: '清空「未分组」？',
              message:
                '「' + title + '」现在不在任何工作区里，所以没有工作区可删。\n'
                + '「未分组」是 DSH 收留“不属于任何工作区的会话”的地方，目前有 '
                + (count === null ? '一些' : count + ' 个') + '。\n'
                + '继续会把' + (count === null ? '这些' : '这 ' + count + ' 个') + '会话全部从磁盘删除，不能恢复。',
              confirmText: '清空未分组',
              busyTitle: '正在清空…',
              busyMessage: '正在清除「未分组」里的会话…',
              run: () => perform('workspace', sessionId, title, 'ungrouped'),
            })
            return
          }

          const workspaceTitle = probe !== null && typeof probe.title === 'string' ? probe.title : ''
          openFlow({
            title: '彻底删除所在工作区？',
            message:
              (workspaceTitle === '' ? '「' + title + '」所在工作区里的' : '工作区「' + workspaceTitle + '」里的')
              + (count === null ? '全部会话' : ' ' + count + ' 个会话')
              + '都会被删除，不只是当前这一个。\n磁盘上的工程目录不受影响。\n此操作不可撤销。',
            confirmText: '删除整个工作区',
            busyTitle: '正在删除…',
            busyMessage: '正在清除工作区及其全部会话…',
            run: () => performWorkspaceGroup(sessionId, title),
          })
        })
    }

    function purge(kind, sessionId, displayTitle) {
      const title = displayTitle || sessionId
      if (kind === 'workspace') return workspaceFlow(sessionId, title)
      return Promise.resolve(openFlow({
        title: '彻底删除这个会话？',
        message: '「' + title + '」的会话日志文件与工作区里的注册记录会一并从磁盘删除。\n此操作不可撤销，也不会进回收站。',
        confirmText: '彻底删除',
        busyTitle: '正在删除…',
        busyMessage: '正在从注册表和磁盘上移除「' + title + '」…',
        run: () => perform('session', sessionId, title),
      }))
    }

    function Row(props) {
      const state = react.useState(false)
      const busy = state[0]
      const setBusy = state[1]
      const openState = props.useMenuOpenState
      const menu = openState ? openState() : [false, function () {}]
      const setMenuOpen = menu[1]

      function onSelect() {
        if (busy) return
        setMenuOpen(false)
        setBusy(true)
        Promise.resolve()
          .then(() => purge(props.kind, props.sessionId, props.title))
          .catch(function () {})
          .then(function () { setBusy(false) })
      }

      const label = busy ? props.label + '…' : props.label
      if (MenuItemButton) {
        return h(MenuItemButton, { separatorBefore: props.separatorBefore, onSelect: onSelect }, label)
      }
      return h(
        'button',
        {
          role: 'menuitem',
          type: 'button',
          onClick: onSelect,
          style: { display: 'block', width: '100%', textAlign: 'left' },
        },
        label,
      )
    }

    function makeRow(config) {
      return function PurgeMenuItem(props) {
        return h(Row, {
          kind: config.kind,
          label: config.label,
          separatorBefore: config.separatorBefore,
          sessionId: props.sessionId,
          title: props.displayTitle,
          useMenuOpenState: props.useMenuOpenState,
        })
      }
    }

    const DeleteSession = makeRow({ kind: 'session', label: '彻底删除会话', separatorBefore: true })
    const DeleteWorkspace = makeRow({ kind: 'workspace', label: '彻底删除所在工作区' })

    return {
      inject: ['slots', 'remote', 'remote.commands'],
      apply(ctx) {
        executeCommand = function (sessionId, line) {
          return ctx.remote.commands.execute(sessionId, line, [])
        }
        workspacesService = pickWorkspaceService(ctx)

        function register(id, order, Component) {
          ctx.slots.inject('sidebar.workspaces.session.menu.item', function () {
            return ctx.slots.register(
              { name: 'sidebar.workspaces.session.menu.item', id, order },
              Component,
            )
          })
        }

        register('dsh-purge.delete-session', 500, DeleteSession)
        register('dsh-purge.delete-workspace', 510, DeleteWorkspace)
      },
    }
  },
})

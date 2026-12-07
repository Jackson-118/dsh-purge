import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const name = 'dsh-purge'
export const inject = ['commands']

/* ── filesystem helpers ──────────────────────────────────────────────── */

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}
const registryFile = () => path.join(dshHome(), 'storages', 'workspace.json')
const sessionsRoot = () => path.join(dshHome(), 'sessions')
const projCacheDir = () => path.join(dshHome(), 'storages', 'session_projcache', 'sessions')

export async function loadRegistryFile() {
  return JSON.parse(await fs.readFile(registryFile(), 'utf8'))
}

export async function saveRegistryFile(data) {
  const target = registryFile()
  const tmp = `${target}.tmp-${process.pid}`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  await fs.rename(tmp, target)
}

/** Every on-disk directory belonging to a session id (normally exactly one). */
export async function sessionDirs(sessionId) {
  const root = sessionsRoot()
  let entries
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const found = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidate = path.join(root, entry.name, sessionId)
    try {
      if ((await fs.stat(candidate)).isDirectory()) found.push(candidate)
    } catch {
      /* not in this bucket */
    }
  }
  return found
}

/** Remove a session's log directory plus its projection cache entry. */
export async function removeSessionFiles(sessionId) {
  const dirs = await sessionDirs(sessionId)
  for (const dir of dirs) await fs.rm(dir, { recursive: true, force: true })
  try {
    await fs.rm(path.join(projCacheDir(), `${sessionId}.json`), { force: true })
  } catch {
    /* projection cache is optional */
  }
  return dirs.length
}

/**
 * The live WorkspaceRegistry (host service). Prefers the in-memory object so the
 * sidebar updates immediately; falls back to editing the JSON file otherwise.
 */
function liveRegistry(ctx) {
  if (ctx === undefined) return undefined
  for (const serviceName of ['workspace', 'workspaces', 'workspaceRegistry']) {
    try {
      const service = ctx.get(serviceName)
      if (service !== undefined && typeof service.delete === 'function') return service
    } catch {
      /* service absent in this composition */
    }
  }
  return undefined
}

function dropId(list, id) {
  return Array.isArray(list) ? list.filter((item) => item !== id) : []
}

function errorName(error) {
  return `${error?.name ?? ''} ${error?.code ?? ''} ${error?.message ?? ''}`
}

function isActiveError(error) {
  return /ActiveSession/i.test(errorName(error))
}

function isUnknownError(error) {
  return /UnknownSession|not found|ENOENT/i.test(errorName(error))
}

/* ── operations ──────────────────────────────────────────────────────── */

export async function purgeSession(sessionId, ctx) {
  const registry = liveRegistry(ctx)

  if (registry !== undefined) {
    // Archive FIRST. Idle sessions archive cleanly and the sidebar hides them
    // instantly. A session that is still running rejects: since the user just
    // confirmed a destructive delete, the second attempt stops the work.
    try {
      await registry.archiveSession(sessionId)
    } catch (error) {
      if (isActiveError(error)) {
        await registry.archiveSession(sessionId, { stopActivity: true })
      } else if (!isUnknownError(error)) {
        throw error
      }
    }
    try {
      await registry.detachSession(sessionId)
    } catch {
      /* session was never attached to a workspace */
    }
    const dirs = await removeSessionFiles(sessionId)
    return { kind: 'session', sessionId, dirs, via: 'registry', live: true }
  }

  const dirs = await removeSessionFiles(sessionId)

  // Fallback: no host service (tests / older builds) — edit the durable store.
  const data = await loadRegistryFile()
  for (const workspace of Object.values(data.tables?.workspaces ?? {})) {
    if (Array.isArray(workspace.sessionIds)) workspace.sessionIds = dropId(workspace.sessionIds, sessionId)
  }
  data.global ??= {}
  data.global.archivedSessionIds = dropId(data.global.archivedSessionIds, sessionId)
  data.global.pinnedSessionIds = dropId(data.global.pinnedSessionIds, sessionId)
  await saveRegistryFile(data)
  return { kind: 'session', sessionId, dirs, via: 'file', live: false }
}

export async function workspaceOfSession(sessionId) {
  const data = await loadRegistryFile()
  for (const [id, workspace] of Object.entries(data.tables?.workspaces ?? {})) {
    if (Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)) {
      return { id, workspace }
    }
  }
  return undefined
}

export async function purgeWorkspace(workspaceId, ctx, options = {}) {
  const data = await loadRegistryFile()
  const record = data.tables?.workspaces?.[workspaceId]
  if (record === undefined) return { kind: 'workspace', workspaceId, missing: true, sessions: 0, dirs: 0 }

  const sessionIds = Array.isArray(record.sessionIds) ? [...record.sessionIds] : []
  let dirs = 0
  for (const id of sessionIds) dirs += await removeSessionFiles(id)

  // Files-only pass: the client removes the registration itself right after
  // this returns, so its projection drops the row in the same frame.
  if (options.filesOnly === true) {
    return {
      kind: 'workspace', workspaceId, title: record.title, sessions: sessionIds.length,
      dirs, via: 'files', live: false, registry: false,
    }
  }

  const registry = liveRegistry(ctx)
  let via = 'file'
  if (registry !== undefined) {
    let removed = false
    try {
      removed = await registry.delete(workspaceId)
    } catch (error) {
      // The live registry refused; the durable store still has to agree, so
      // fall through to the file pass instead of reporting a false success.
      try { ctx?.logger?.warn?.(`dsh-purge: registry delete failed for ${workspaceId}: ${String(error)}`) } catch { /* no logger */ }
    }
    if (removed) {
      return { kind: 'workspace', workspaceId, title: record.title, sessions: sessionIds.length, dirs, via: 'registry', live: true }
    }
    // `delete` returns false when the live entity cache never held the id
    // (order/table divergence). Editing the file is then the only way to make
    // the row actually disappear — this is the "delete twice" bug.
    via = 'file-repair'
  }

  const fresh = await loadRegistryFile()
  const tables = fresh.tables ?? {}
  delete tables.workspaces[workspaceId]
  fresh.tables = tables
  fresh.global ??= {}
  fresh.global.workspaceIds = dropId(fresh.global.workspaceIds, workspaceId)
  fresh.global.archivedSessionIds = (fresh.global.archivedSessionIds ?? []).filter((id) => !sessionIds.includes(id))
  fresh.global.pinnedSessionIds = (fresh.global.pinnedSessionIds ?? []).filter((id) => !sessionIds.includes(id))
  if (fresh.global.defaultWorkspaceId === workspaceId) delete fresh.global.defaultWorkspaceId
  await saveRegistryFile(fresh)
  return { kind: 'workspace', workspaceId, title: record.title, sessions: sessionIds.length, dirs, via, live: false }
}

function usage() {
  return [
    '用法：',
    '  /purge session <sessionId>      彻底删除某个会话（日志目录 + 注册记录）',
    '  /purge workspace <workspaceId>  彻底删除某个工作区及其全部会话',
    '  /purge workspace-of <sessionId> 删除该会话所属的工作区',
    '  /purge here                     删除当前会话',
  ].join('\n')
}

/* ── HTTP bridge (used by the sidebar menu in the desktop / mobile client) ── */

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk })
    req.on('end', () => {
      try {
        resolve(raw === '' ? {} : JSON.parse(raw))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function handlePurgeRequest(kind, req, res, ctx) {
  try {
    const body = await readBody(req)
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (id === '') return sendJson(res, 400, { ok: false, text: '缺少要删除的目标 id' })

    if (kind === 'session') {
      const result = await purgeSession(id, ctx)
      const title = typeof body.title === 'string' && body.title.trim() !== '' ? body.title.trim() : id
      return sendJson(res, 200, {
        ok: true,
        text: `已从上到下删除「${title}」：注册记录已移除，磁盘上 ${result.dirs} 个日志目录已清空`,
        detail: result,
      })
    }

    let workspaceId = id
    if (body.by === 'session') {
      const owner = await workspaceOfSession(id)
      if (owner === undefined) {
        return sendJson(res, 200, { ok: false, text: '这个会话已经不在任何工作区里（在「未分组」下），没有可删的工作区。要清空「未分组」，请用菜单里的「清空未分组」；要删单个会话，请用「彻底删除会话」。' })
      }
      workspaceId = owner.id
    }

    // Two-phase delete: the client first asks for the files to go, then drops
    // the registration through its own Workspace service so the sidebar row
    // leaves the projection immediately instead of waiting for a follow frame.
    const filesOnly = body.filesOnly === true
    const result = await purgeWorkspace(workspaceId, ctx, { filesOnly })
    if (result.missing) return sendJson(res, 200, { ok: false, text: '这个工作区已经不存在了' })
    const title = result.title ?? workspaceId
    if (filesOnly) {
      return sendJson(res, 200, {
        ok: true,
        workspaceId,
        text: `已删除工作区「${title}」，连带 ${result.sessions} 个会话、${result.dirs} 个日志目录`,
        detail: result,
      })
    }
    return sendJson(res, 200, {
      ok: true,
      workspaceId,
      text: `已删除工作区「${title}」，连带 ${result.sessions} 个会话、${result.dirs} 个日志目录`,
      detail: result,
    })
  } catch (error) {
    return sendJson(res, 200, { ok: false, text: `删除失败：${error?.message ?? String(error)}` })
  }
}

/**
 * Sessions that exist on disk but belong to no workspace — exactly the ones DSH
 * lists under 「未分组」. `sessions.list()` is used when available because it
 * mirrors what the sidebar shows; otherwise the on-disk directories decide.
 */
export async function listUngroupedSessions(ctx) {
  const data = await loadRegistryFile()
  const grouped = new Set()
  for (const workspace of Object.values(data.tables?.workspaces ?? {})) {
    for (const id of workspace?.sessionIds ?? []) grouped.add(id)
  }

  const live = []
  if (ctx !== undefined) {
    try {
      const sessions = ctx.get('sessions')
      if (sessions !== undefined && typeof sessions.list === 'function') {
        for (const session of sessions.list()) {
          const id = session?.id ?? session?.sessionId ?? session?.meta?.id
          if (typeof id === 'string' && id !== '') live.push(id)
        }
      }
    } catch {
      /* service absent: fall back to disk */
    }
  }

  if (live.length > 0) return live.filter((id) => !grouped.has(id))

  const root = sessionsRoot()
  let buckets
  try {
    buckets = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const onDisk = []
  for (const bucket of buckets) {
    if (!bucket.isDirectory()) continue
    let entries
    try {
      entries = await fs.readdir(path.join(root, bucket.name), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !grouped.has(entry.name)) onDisk.push(entry.name)
    }
  }
  return onDisk
}

export async function purgeUngrouped(ctx) {
  const ids = await listUngroupedSessions(ctx)
  let dirs = 0
  let failed = 0
  for (const id of ids) {
    try {
      dirs += (await purgeSession(id, ctx)).dirs
    } catch {
      failed += 1
    }
  }
  return { kind: 'ungrouped', sessions: ids.length, dirs, failed }
}

async function handleProbe(req, res, ctx) {
  try {
    const body = await readBody(req)
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (id === '') return sendJson(res, 400, { ok: false, text: '缺少会话 id' })

    const owner = await workspaceOfSession(id)
    if (owner !== undefined) {
      return sendJson(res, 200, {
        ok: true,
        kind: 'workspace',
        id: owner.id,
        title: owner.workspace?.title ?? '',
        count: (owner.workspace?.sessionIds ?? []).length,
      })
    }

    const ids = await listUngroupedSessions(ctx)
    return sendJson(res, 200, { ok: true, kind: 'ungrouped', count: ids.length })
  } catch (error) {
    return sendJson(res, 200, { ok: false, text: `探测失败：${error?.message ?? String(error)}` })
  }
}

async function handleUngrouped(req, res, ctx) {
  try {
    const result = await purgeUngrouped(ctx)
    if (result.sessions === 0) return sendJson(res, 200, { ok: false, text: '「未分组」下已经没有会话了' })
    return sendJson(res, 200, {
      ok: true,
      text: `已清空「未分组」：${result.sessions} 个会话、磁盘上 ${result.dirs} 个日志目录已删除`
        + (result.failed > 0 ? `（${result.failed} 个删不掉，可能被占用或正在运行）` : ''),
      detail: result,
    })
  } catch (error) {
    return sendJson(res, 200, { ok: false, text: `删除失败：${error?.message ?? String(error)}` })
  }
}

const ROUTES = [
  { kind: 'session', path: '/dsh-purge/session' },
  { kind: 'workspace', path: '/dsh-purge/workspace' },
  { kind: 'probe', path: '/dsh-purge/workspace-probe' },
  { kind: 'ungrouped', path: '/dsh-purge/ungrouped' },
]

function registerRoutes(scope, web, root) {
  for (const route of ROUTES) {
    scope.effect(() => web.register({
      kind: 'exact',
      path: route.path,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, text: '只接受 POST' })
        if (route.kind === 'probe') return handleProbe(req, res, root)
        if (route.kind === 'ungrouped') return handleUngrouped(req, res, root)
        await handlePurgeRequest(route.kind, req, res, root)
      },
    }), `dsh-purge: route ${route.path}`)
  }
}

function mountRoutes(ctx) {
  // Canonical pattern in this composition: wait for the service, then register
  // inside the injected scope so the disposer is owned by that scope.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      registerRoutes(webCtx, webCtx.webServer, ctx)
    })
    return true
  }

  let web
  try {
    web = ctx.get('webServer')
  } catch {
    web = undefined
  }
  if (web === undefined || typeof web.register !== 'function') return false
  registerRoutes(ctx, web, ctx)
  return true
}

/* ── plugin ──────────────────────────────────────────────────────────── */

export function apply(ctx, config = {}) {
  if (config.enabled === false) return

  ctx.effect(() => ctx.commands.register({
    name: 'purge',
    description: '彻底删除会话或工作区（含磁盘文件，不可恢复）',
    input: { hint: 'session <id> | workspace <id> | workspace-of <id> | here' },
    handler: async ({ agent, rawInput }) => {
      const argv = String(rawInput ?? '').trim().split(/\s+/).filter(Boolean)
      const action = (argv[0] ?? '').toLowerCase()
      const currentSession = agent?.session?.id ?? agent?.sessionId

      try {
        if (action === 'session' && argv[1]) {
          const result = await purgeSession(argv[1], ctx)
          return { kind: 'success', text: `已彻底删除会话 ${result.sessionId}（日志目录 ${result.dirs} 个，通道 ${result.via}）` }
        }
        if (action === 'workspace' && argv[1]) {
          const result = await purgeWorkspace(argv[1], ctx)
          if (result.missing) return { kind: 'error', text: `找不到工作区 ${argv[1]}` }
          return { kind: 'success', text: `已彻底删除工作区「${result.title ?? result.workspaceId}」，连带 ${result.sessions} 个会话、${result.dirs} 个日志目录（通道 ${result.via}）` }
        }
        if (action === 'workspace-of' && argv[1]) {
          const owner = await workspaceOfSession(argv[1])
          if (owner === undefined) return { kind: 'error', text: `会话 ${argv[1]} 没有归属的工作区` }
          const result = await purgeWorkspace(owner.id, ctx)
          return { kind: 'success', text: `已彻底删除工作区「${result.title ?? owner.id}」，连带 ${result.sessions} 个会话、${result.dirs} 个日志目录（通道 ${result.via}）` }
        }
        if (action === 'here') {
          if (!currentSession) return { kind: 'error', text: '当前没有可删除的会话' }
          const result = await purgeSession(currentSession, ctx)
          return { kind: 'success', text: `当前会话已彻底删除（日志目录 ${result.dirs} 个，通道 ${result.via}）` }
        }
        return { kind: 'error', text: usage() }
      } catch (error) {
        return { kind: 'error', text: `删除失败：${error?.message ?? String(error)}` }
      }
    },
  }), 'dsh-purge: /purge command')

  // The HTTP bridge may appear slightly after activation; retry once before
  // giving up (the sidebar menu then falls back to the /purge command).
  if (mountRoutes(ctx) === false) {
    const timer = setTimeout(() => { try { mountRoutes(ctx) } catch { /* ignore */ } }, 1000)
    if (typeof timer?.unref === 'function') timer.unref()
  }
}

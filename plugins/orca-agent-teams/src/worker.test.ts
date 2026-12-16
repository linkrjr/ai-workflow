// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host.
import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import type { Snapshot } from './protocol'

const ctx = { workspaceId: 'ws-1', branch: 'feature/x', displayName: 'Main', terminals: [] }
const workspaces = [
  { id: 'ws-1', kind: 'worktree', name: 'Main', projectId: 'p1', project: 'App', path: '/a', branch: 'feature/x', hostId: 'local' },
  { id: 'ws-2', kind: 'worktree', name: 'Sidecar', projectId: 'p1', project: 'App', path: '/b', branch: 'side', hostId: 'local' },
  { id: 'ws-3', kind: 'worktree', name: 'Other', projectId: 'p2', project: 'Other', path: '/c', branch: 'o', hostId: 'local' }
]
const claude = (terminalId: string, state = 'working') => ({
  terminalId,
  title: 'Claude',
  agent: 'claude',
  state,
  stateStartedAt: 1000,
  sessionId: 's-' + terminalId,
  task: null
})

function hostWith(agentsByWorkspace: Record<string, unknown[]>, focused: unknown = ctx) {
  return mockHost({
    results: {
      'workspace.readContext': focused,
      'workspace.list': { workspaces, truncated: false },
      'agents.list': (params?: { workspaceId?: string }) => {
        const id = params?.workspaceId ?? 'ws-1'
        if (!(id in agentsByWorkspace)) throw hostError('action_failed', 'no such workspace')
        return { agents: agentsByWorkspace[id] }
      },
      'statusBar.update': { ok: true }
    }
  })
}

test('hides the status bar item until an agent runs', async () => {
  const host = hostWith({})
  const worker = await mountWorker(main, { host })
  assert.deepEqual(host.callsOf('statusBar.update'), [{ id: 'running', visible: false }])
  await worker.deactivate()
})

test('AC2: with no focused workspace the snapshot has no workspace', async () => {
  const worker = await mountWorker(main, { host: hostWith({}, null) })
  const snap = await worker.request('snapshot.get')
  assert.equal(snap.workspace, null)
  assert.deepEqual(snap.agents, [])
  await worker.deactivate()
})

test('AC3: a focused workspace with no agents anywhere has empty lists', async () => {
  const worker = await mountWorker(main, { host: hostWith({ 'ws-1': [], 'ws-2': [], 'ws-3': [] }) })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.workspace, { id: 'ws-1', name: 'Main', branch: 'feature/x', path: '/a', projectId: 'p1' })
  assert.deepEqual(snap.agents, [])
  assert.deepEqual(snap.workers, [])
  await worker.deactivate()
})

test('reads the focused agents and the project workers, not other projects', async () => {
  const host = hostWith({
    'ws-1': [claude('t1')],
    'ws-2': [claude('t2', 'blocked')],
    'ws-3': [claude('t3')]
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.agents.map((a) => a.terminalId), ['t1'])
  assert.deepEqual(
    snap.workers.map((w) => [w.terminalId, w.workspaceName, w.state]),
    [['t2', 'Sidecar', 'blocked']]
  )
  await worker.deactivate()
})

test('finds the focused workspace by name and branch when ids differ', async () => {
  const host = hostWith({ 'ws-1': [], 'ws-2': [claude('t2')] }, { ...ctx, workspaceId: 'other-id' })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.workers.map((w) => w.terminalId), ['t2'])
  await worker.deactivate()
})

test('AC33: Icons On and Log On are on by default', async () => {
  const worker = await mountWorker(main, { host: hostWith({ 'ws-1': [] }) })
  assert.deepEqual((await worker.request('snapshot.get')).settings, { icons: true, log: true })
  await worker.deactivate()
})

test('AC34: a setting changed in Orca reaches the open panel', async () => {
  const host = hostWith({ 'ws-1': [] })
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  const before = worker.posts.length
  host.respond('settings.get', { settings: { iconsOn: false } })
  const snap = await worker.request('snapshot.get')
  assert.equal(snap.settings.icons, false)
  assert.ok(worker.posts.length > before)
  const last = worker.posts.at(-1)?.payload as Snapshot
  assert.equal(last.settings.icons, false)
  assert.equal(last.settings.log, true)
  await worker.deactivate()
})

test('keeps the last data, marked stale, when Orca cannot list agents', async () => {
  const host = hostWith({ 'ws-1': [claude('t1')] })
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  host.respond('agents.list', () => {
    throw hostError('unavailable', 'Orca did not answer')
  })
  const snap = await worker.request('snapshot.get')
  assert.equal(snap.error?.code, 'unavailable')
  assert.deepEqual(snap.agents.map((a) => a.terminalId), ['t1'])
  assert.ok(snap.staleSince !== null)
  await worker.deactivate()
})

test('reports only host reads: no capability beyond the read ones is used', async () => {
  const host = hostWith({ 'ws-1': [], 'ws-2': [] })
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  const writes = host.calls.filter((c) => /sendText|create|launch|close|storage\.set|files|saveAs/.test(c.method))
  assert.deepEqual(writes, [])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

// ---- workers (AC20 to AC25) ----

const codex = (terminalId: string | null, over: Record<string, unknown> = {}) => ({
  terminalId,
  title: 'Codex',
  agent: 'codex',
  state: 'working',
  stateStartedAt: 5000,
  sessionId: null,
  task: { title: 'Fix the build' },
  ...over
})
const status = (terminalId: string, state: string, outcome?: string) => ({
  workspaceId: 'ws-2',
  paneKey: `pane-${terminalId}`,
  terminalId,
  state: state as 'working' | 'blocked' | 'waiting' | 'done',
  receivedAt: 1,
  ...(outcome ? { mainAgent: { state: 'done' as const, outcome: outcome as 'success', stateStartedAt: 1 } } : {})
})

test('AC20 and AC21: every agent of the project\'s other workspaces is a worker, a background one with no terminal too', async () => {
  const worker = await mountWorker(main, {
    host: hostWith({ 'ws-1': [], 'ws-2': [codex('t2'), codex(null, { title: 'Background' })], 'ws-3': [codex('t3')] })
  })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.workers.map((w) => [w.agent, w.workspaceName, w.task, w.state, w.terminalId]), [
    ['codex', 'Sidecar', 'Fix the build', 'working', 't2'],
    ['codex', 'Sidecar', 'Fix the build', 'working', null]
  ])
  assert.equal(snap.workers[0]?.stateStartedAt, 5000)
  assert.equal(snap.workers[0]?.transcript, null, 'Codex has no transcript detail')
  await worker.deactivate()
})

test('AC22: a Claude worker carries what its transcript says', async () => {
  const worker = await mountWorker(main, {
    host: hostWith({ 'ws-1': [], 'ws-2': [{ ...claude('t2'), sessionId: 'no-such-transcript' }] })
  })
  const w = (await worker.request('snapshot.get')).workers[0]
  assert.equal(w?.transcript?.status, 'waiting')
  await worker.deactivate()
})

test('AC23: Focus asks Orca to show the terminal of a listed agent, and nothing else', async () => {
  const host = hostWith({ 'ws-1': [claude('t1')], 'ws-2': [codex('t2')] })
  host.respond('terminal.focus', { focused: true })
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  assert.deepEqual(await worker.request('terminal.focus', { terminalId: 't2' }), { focused: true })
  assert.deepEqual(await worker.request('terminal.focus', { terminalId: 't1' }), { focused: true })
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't2' }, { terminalId: 't1' }])
  await assert.rejects(worker.request('terminal.focus', { terminalId: 'not-listed' }), /listed agent/)
  assert.equal(host.callsOf('terminal.focus').length, 2)
  assert.deepEqual(host.callsOf('terminal.sendText'), [])
  await worker.deactivate()
})

test('AC24: a worker Orca stops listing stays, with the outcome Orca reported', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [codex('t2')] }
  const worker = await mountWorker(main, { host: hostWith(agents) })
  assert.equal((await worker.request('snapshot.get')).workers.length, 1)
  await worker.emit('agent.status.changed', status('t2', 'done', 'failure'))
  agents['ws-2'] = []
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.workers, [])
  assert.equal(snap.finishedWorkers.length, 1)
  const row = snap.finishedWorkers[0]
  assert.deepEqual([row?.agent, row?.workspaceName, row?.task, row?.outcome], ['codex', 'Sidecar', 'Fix the build', 'failure'])
  await worker.deactivate()
})

test('AC24: without a reported outcome, a worker that was done succeeded and one still working was cancelled', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [codex('t2', { state: 'done' }), codex('t3')] }
  const worker = await mountWorker(main, { host: hostWith(agents) })
  await worker.request('snapshot.get')
  agents['ws-2'] = []
  const rows = (await worker.request('snapshot.get')).finishedWorkers
  assert.deepEqual(rows.map((r) => r.outcome).sort(), ['cancelled', 'success'])
  await worker.deactivate()
})

test('AC24: when Orca\'s agent list fails, nothing is called finished', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [codex('t2')] }
  const host = hostWith(agents)
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  host.respond('agents.list', () => {
    throw hostError('unavailable', 'down')
  })
  const snap = await worker.request('snapshot.get')
  assert.equal(snap.error?.code, 'unavailable')
  assert.deepEqual(snap.finishedWorkers, [])
  assert.equal(snap.workers.length, 1)
  await worker.deactivate()
})

test('AC25: "Clear finished" removes every finished row, and a restarted worker has none', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [codex('t2'), codex('t3')] }
  const host = hostWith(agents)
  const first = await mountWorker(main, { host })
  await first.request('snapshot.get')
  agents['ws-2'] = []
  assert.equal((await first.request('snapshot.get')).finishedWorkers.length, 2)
  const cleared = await first.request('workers.clearFinished')
  assert.deepEqual(cleared.finishedWorkers, [])
  assert.deepEqual((await first.request('snapshot.get')).finishedWorkers, [])

  agents['ws-2'] = [codex('t4')]
  await first.request('snapshot.get')
  agents['ws-2'] = []
  assert.equal((await first.request('snapshot.get')).finishedWorkers.length, 1)
  await first.deactivate()

  const restarted = await mountWorker(main, { host })
  assert.deepEqual((await restarted.request('snapshot.get')).finishedWorkers, [])
  await restarted.deactivate()
})

test('finished rows belong to their project: they leave with the focus and come back with it', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [codex('t2')], 'ws-3': [] }
  const host = hostWith(agents)
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  agents['ws-2'] = []
  assert.equal((await worker.request('snapshot.get')).finishedWorkers.length, 1)

  host.respond('workspace.readContext', { workspaceId: 'ws-3', branch: 'o', displayName: 'Other', terminals: [] })
  agents['ws-1'] = [] // still readable when it becomes a sibling
  const away = await worker.request('snapshot.get')
  assert.equal(away.workspace?.projectId, 'p2')
  assert.deepEqual(away.finishedWorkers, [])

  host.respond('workspace.readContext', ctx)
  assert.equal((await worker.request('snapshot.get')).finishedWorkers.length, 1)
  await worker.deactivate()
})

test('moving focus to a sibling workspace turns its workers into sessions, not finished rows', async () => {
  let focused = 'ws-1'
  const agents: Record<string, unknown[]> = { 'ws-1': [], 'ws-2': [claude('t2')] }
  const host = mockHost({
    results: {
      'workspace.readContext': () =>
        focused === 'ws-1' ? ctx : { workspaceId: 'ws-2', branch: 'side', displayName: 'Sidecar', terminals: [] },
      'workspace.list': { workspaces, truncated: false },
      'agents.list': (params?: { workspaceId?: string }) => ({ agents: agents[params?.workspaceId ?? focused] ?? [] }),
      'statusBar.update': { ok: true }
    }
  })
  const worker = await mountWorker(main, { host })
  assert.equal((await worker.request('snapshot.get')).workers.length, 1)
  focused = 'ws-2'
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.finishedWorkers, [])
  assert.equal(snap.agents.length, 1)
  await worker.deactivate()
})

// ---- status bar (AC30, AC31, AC36) ----

const lastBar = (host: ReturnType<typeof hostWith>) => host.callsOf('statusBar.update').at(-1) as Record<string, unknown>

test('AC30: the status bar item shows "<n> running" for the focused workspace and the project\'s workers, and hides again', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [claude('t1')], 'ws-2': [codex('t2'), codex('t3', { state: 'done' })], 'ws-3': [codex('t4')] }
  const host = hostWith(agents)
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  assert.deepEqual(
    { text: lastBar(host).text, visible: lastBar(host).visible, tone: lastBar(host).tone, icon: lastBar(host).icon },
    { text: '2 running', visible: true, tone: 'accent', icon: 'bot' }
  )
  agents['ws-1'] = []
  agents['ws-2'] = [codex('t3', { state: 'done' })]
  await worker.request('snapshot.get')
  assert.deepEqual(lastBar(host), { id: 'running', visible: false })
  await worker.deactivate()
})

test('AC31: while anyone needs the person it adds "· <m> needs you" with the warning tone', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [claude('t1', 'blocked')], 'ws-2': [codex('t2')] }
  const host = hostWith(agents)
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  assert.equal(lastBar(host).text, '2 running · 1 needs you')
  assert.equal(lastBar(host).tone, 'warning')
  assert.equal(lastBar(host).icon, 'bell')
  agents['ws-1'] = [claude('t1', 'working')]
  await worker.request('snapshot.get')
  assert.equal(lastBar(host).text, '2 running')
  assert.equal(lastBar(host).tone, 'accent')
  await worker.deactivate()
})

test('the item is only updated when it changes', async () => {
  const host = hostWith({ 'ws-1': [claude('t1')] })
  const worker = await mountWorker(main, { host })
  await worker.request('snapshot.get')
  const calls = host.callsOf('statusBar.update').length
  await worker.request('snapshot.get')
  await worker.request('snapshot.get')
  assert.equal(host.callsOf('statusBar.update').length, calls)
  await worker.deactivate()
})

test('AC36: the item keeps updating on its own, with no panel open', async () => {
  const agents: Record<string, unknown[]> = { 'ws-1': [] }
  const host = hostWith(agents)
  const worker = await mountWorker(main, { host })
  agents['ws-1'] = [claude('t1')]
  const started = Date.now()
  while (Date.now() - started < 2500 && lastBar(host).visible !== true) await new Promise((r) => setTimeout(r, 50))
  assert.equal(lastBar(host).text, '1 running')
  assert.ok(Date.now() - started < 2500)
  await worker.deactivate()
})

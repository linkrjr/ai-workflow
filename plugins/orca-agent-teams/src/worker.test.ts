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
  assert.deepEqual(snap.workspace, { id: 'ws-1', name: 'Main', branch: 'feature/x', path: '/a' })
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

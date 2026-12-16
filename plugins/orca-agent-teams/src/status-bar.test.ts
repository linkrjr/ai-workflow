import { assert, test } from 'orca/testing'
import type { OrcaAgent, Snapshot, WorkerAgent } from './protocol'
import { statusBarUpdate } from './status-bar'

const agent = (state: OrcaAgent['state'], over: Partial<OrcaAgent> = {}): OrcaAgent => ({
  terminalId: 't',
  title: 'Claude',
  agent: 'claude',
  state,
  stateStartedAt: 1,
  sessionId: null,
  task: null,
  ...over
})
const worker = (state: OrcaAgent['state'], over: Partial<WorkerAgent> = {}): WorkerAgent => ({
  ...agent(state, { terminalId: 'w', title: 'Codex', agent: 'codex' }),
  key: 'k',
  workspaceId: 'ws-2',
  workspaceName: 'Sidecar',
  transcript: null,
  ...over
})
const snap = (agents: OrcaAgent[], workers: WorkerAgent[] = []): Snapshot => ({
  workspace: { id: 'ws-1', name: 'Main', branch: 'b', path: '/a', projectId: 'p' },
  runMode: null,
  settings: { icons: true, log: true },
  agents,
  otherAgents: agents.filter((a) => a.agent !== 'claude'),
  sessions: [],
  workers,
  finishedWorkers: [],
  error: null,
  staleSince: null
})

test('AC30: hidden when nothing runs', () => {
  assert.deepEqual(statusBarUpdate(snap([])), { id: 'running', visible: false })
  assert.deepEqual(statusBarUpdate(snap([agent('done')], [worker('done')])), { id: 'running', visible: false })
  assert.deepEqual(statusBarUpdate({ ...snap([]), workspace: null }), { id: 'running', visible: false })
})

test('AC30: "<n> running" counts the focused workspace\'s agents and the project\'s workers', () => {
  const u = statusBarUpdate(snap([agent('working'), agent('done')], [worker('working'), worker('working', { key: 'k2' })]))
  assert.equal(u.visible, true)
  assert.equal(u.text, '3 running')
  assert.equal(u.icon, 'bot')
  assert.equal(u.tone, 'accent')
})

test('AC30: other agent kinds count too, not only Claude', () => {
  assert.equal(statusBarUpdate(snap([], [worker('working')])).text, '1 running')
})

test('AC31: while anyone needs the person it adds "· <m> needs you" and uses the warning tone', () => {
  const u = statusBarUpdate(snap([agent('blocked')], [worker('working'), worker('waiting', { key: 'k2' })]))
  assert.equal(u.text, '3 running · 2 needs you')
  assert.equal(u.tone, 'warning')
  assert.equal(u.icon, 'bell')
})

test('AC31: the tooltip names who needs the person, and says how to open the panel', () => {
  const u = statusBarUpdate(snap([agent('blocked', { title: 'Claude (api)' })], [worker('waiting', { workspaceName: 'Sidecar', title: null })]))
  assert.ok(u.tooltip?.includes('Claude (api)'))
  assert.ok(u.tooltip?.includes('Sidecar'))
  assert.ok(u.tooltip?.includes('Click to open Agent teams'))
})

test('AC32: the tooltip says to pick the Agent teams tab, also when nobody needs the person', () => {
  const u = statusBarUpdate(snap([agent('working')]))
  assert.ok(u.tooltip?.includes('1 running'))
  assert.ok(u.tooltip?.includes('Agent teams tab'))
})

test('the first agent running shows the item, and none running hides it again', () => {
  assert.equal(statusBarUpdate(snap([agent('working')])).visible, true)
  assert.equal(statusBarUpdate(snap([agent('done')])).visible, false)
})

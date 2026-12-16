import { assert, test } from 'orca/testing'
import { countNeedsYou, isNeedsYou, whoNeedsYou } from './needs'
import type { Snapshot, SubagentView } from './protocol'

const call = (label: string, at: number) => ({ label, at })
const sub = (id: string, current: { label: string; at: number } | null, status: SubagentView['status'] = 'running'): SubagentView => ({
  id,
  name: id,
  type: 'x',
  status,
  model: null,
  effort: null,
  steps: 0,
  tokens: [0, 0, 0, 0],
  cost: 0,
  current,
  spawnedAt: 1,
  endedAt: null,
  lastAt: 1,
  error: null,
  tasks: null
})

test('AC26: blocked and waiting both mean the agent needs the person; working and done do not', () => {
  assert.equal(isNeedsYou('blocked'), true)
  assert.equal(isNeedsYou('waiting'), true)
  assert.equal(isNeedsYou('working'), false)
  assert.equal(isNeedsYou('done'), false)
})

test('AC26: nobody in the session needs the person while the terminal is working or done', () => {
  assert.equal(whoNeedsYou('working', call('Bash → x', 1), [sub('a', call('Bash → y', 2))]), null)
  assert.equal(whoNeedsYou('done', null, []), null)
})

test('AC27: the lead is the one when its own call is the newest pending one', () => {
  assert.deepEqual(whoNeedsYou('blocked', call('Bash → rm -rf x', 9), [sub('a', call('Read → f', 5))]), {
    target: 'lead',
    call: 'Bash → rm -rf x'
  })
})

test('AC26 and AC27: a subagent is the one when it holds the newest pending call', () => {
  assert.deepEqual(whoNeedsYou('waiting', call('Agent → qa', 3), [sub('a', call('Edit → src/app.ts', 8)), sub('b', call('Read → f', 5))]), {
    target: 'a',
    call: 'Edit → src/app.ts'
  })
})

test('a finished subagent is never the one; with no pending call anywhere the lead is, with no call known', () => {
  assert.deepEqual(whoNeedsYou('blocked', null, [sub('a', null, 'completed'), sub('b', null)]), { target: 'lead', call: null })
})

const snap = (over: Partial<Snapshot>): Snapshot =>
  ({ workspace: null, runMode: null, settings: { icons: true, log: true }, agents: [], otherAgents: [], sessions: [], workers: [], finishedWorkers: [], error: null, staleSince: null, ...over }) as Snapshot

test('AC26: the count adds one per session that needs the person and each worker that does', () => {
  const session = (needs: boolean) =>
    ({ terminalId: 't', title: 't', sessionId: 's', state: 'blocked', stateStartedAt: 1, lastActiveAt: 1, needs: needs ? { target: 'lead', call: null } : null, transcript: { status: 'waiting' } }) as Snapshot['sessions'][number]
  const worker = (state: string) => ({ key: state, state }) as unknown as Snapshot['workers'][number]
  assert.equal(countNeedsYou(snap({ sessions: [session(true), session(false), session(true)], workers: [worker('blocked'), worker('working'), worker('waiting'), worker('done')] })), 4)
  assert.equal(countNeedsYou(snap({})), 0)
})

test('AC26: the count includes non-Claude agents of the focused workspace, so it agrees with the status bar', () => {
  const other = (state: string) => ({ terminalId: 't', title: 'Codex', agent: 'codex', state, stateStartedAt: 1, sessionId: null, task: null }) as unknown as Snapshot['otherAgents'][number]
  assert.equal(countNeedsYou(snap({ otherAgents: [other('blocked'), other('working'), other('waiting')] })), 2)
})

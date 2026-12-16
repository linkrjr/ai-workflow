import { assert, test } from 'orca/testing'
import type { WorkerAgent } from './protocol'
import { mapOutcome, WorkerTracker } from './workers'

const worker = (over: Partial<WorkerAgent> = {}): WorkerAgent => ({
  key: 'ws-2|t2',
  terminalId: 't2',
  title: 'Claude',
  agent: 'codex',
  state: 'working',
  stateStartedAt: 1000,
  sessionId: null,
  task: 'Fix the build',
  workspaceId: 'ws-2',
  workspaceName: 'Sidecar',
  transcript: null,
  ...over
})
const claudeWorker = (over: Partial<WorkerAgent> = {}) =>
  worker({
    agent: 'claude',
    transcript: {
      status: 'ok',
      lead: { model: 'SONNET 5.5', effort: null, steps: 3, tokens: [1, 2, 3, 4], cost: 0.5, current: null, taskStartedAt: null, lastAt: 9000, startedAt: 4000 },
      subagents: [],
      total: { tokens: [10, 20, 30, 40], cost: 1.25 },
      log: []
    },
    ...over
  })
const input = (workers: WorkerAgent[], over: Partial<Parameters<WorkerTracker['update']>[0]> = {}) => ({
  projectId: 'p1',
  focusedId: 'ws-1',
  workers,
  unread: new Set<string>(),
  now: 20_000,
  outcomeOf: () => undefined,
  ...over
})

test('mapOutcome: success, failure and cancellation as Orca reports them', () => {
  assert.equal(mapOutcome('success', 'done'), 'success')
  assert.equal(mapOutcome('failure', 'done'), 'failure')
  assert.equal(mapOutcome('cancellation', 'working'), 'cancelled')
  assert.equal(mapOutcome('interruption', 'working'), 'cancelled')
})

test('mapOutcome: without a clear outcome, a worker that ended done succeeded and any other was cancelled', () => {
  assert.equal(mapOutcome(undefined, 'done'), 'success')
  assert.equal(mapOutcome('unconfirmed', 'done'), 'success')
  assert.equal(mapOutcome('superseded', 'working'), 'cancelled')
  assert.equal(mapOutcome(undefined, 'blocked'), 'cancelled')
})

test('AC24: a worker Orca stops listing stays as a finished row with its final state and outcome', () => {
  const t = new WorkerTracker()
  t.update(input([worker({ state: 'working' })], { now: 5000 }))
  t.update(input([worker({ state: 'done' })], { now: 10_000 }))
  assert.deepEqual(t.finished('p1'), [])
  t.update(input([], { now: 20_000, outcomeOf: () => 'failure' }))
  const [row] = t.finished('p1')
  assert.equal(row?.agent, 'codex')
  assert.equal(row?.workspaceName, 'Sidecar')
  assert.equal(row?.task, 'Fix the build')
  assert.equal(row?.state, 'done')
  assert.equal(row?.outcome, 'failure')
  assert.equal(row?.startedAt, 5000)
  assert.equal(row?.endedAt, 20_000)
  assert.equal(row?.tokens, null)
})

test('AC24: a Claude worker keeps its final tokens and cost, and its duration comes from the transcript', () => {
  const t = new WorkerTracker()
  t.update(input([claudeWorker({ state: 'done' })]))
  t.update(input([], { outcomeOf: () => 'success' }))
  const [row] = t.finished('p1')
  assert.deepEqual(row?.tokens, [10, 20, 30, 40])
  assert.equal(row?.cost, 1.25)
  assert.equal(row?.model, 'SONNET 5.5')
  assert.equal(row?.startedAt, 4000)
  assert.equal(row?.endedAt, 9000)
  assert.equal(row?.outcome, 'success')
})

test('a worker whose workspace was unreadable this time is not called finished', () => {
  const t = new WorkerTracker()
  t.update(input([worker()]))
  t.update(input([], { unread: new Set(['ws-2']) }))
  assert.deepEqual(t.finished('p1'), [])
  t.update(input([worker()]))
  t.update(input([]))
  assert.equal(t.finished('p1').length, 1)
})

test('a worker whose workspace the person just focused is a session now, not a finished worker', () => {
  const t = new WorkerTracker()
  t.update(input([worker()]))
  t.update(input([], { focusedId: 'ws-2' }))
  assert.deepEqual(t.finished('p1'), [])
})

test('finished rows are newest first, and capped', () => {
  const t = new WorkerTracker()
  t.update(input([worker({ key: 'a', workspaceName: 'A' }), worker({ key: 'b', workspaceName: 'B' })], { now: 1 }))
  t.update(input([worker({ key: 'b', workspaceName: 'B' })], { now: 100 }))
  t.update(input([], { now: 200 }))
  assert.deepEqual(t.finished('p1').map((r) => r.workspaceName), ['B', 'A'])
  for (let i = 0; i < 60; i++) {
    t.update(input([worker({ key: `k${i}` })], { now: 300 + i }))
    t.update(input([], { now: 300 + i }))
  }
  assert.equal(t.finished('p1').length, 50)
})

test('AC25: clearing removes every finished row of the project, and only that project', () => {
  const t = new WorkerTracker()
  t.update(input([worker()]))
  t.update(input([]))
  t.update(input([worker({ key: 'x' })], { projectId: 'p2' }))
  t.update(input([], { projectId: 'p2' }))
  t.clear('p1')
  assert.deepEqual(t.finished('p1'), [])
  assert.equal(t.finished('p2').length, 1)
})

test('finished rows belong to their project and come back when the person returns to it', () => {
  const t = new WorkerTracker()
  t.update(input([worker()]))
  t.update(input([]))
  t.update(input([], { projectId: 'p2' }))
  assert.deepEqual(t.finished('p2'), [])
  assert.equal(t.finished('p1').length, 1)
  assert.deepEqual(t.finished(null), [])
})

test('moving to another project forgets the running workers of the old one without finishing them', () => {
  const t = new WorkerTracker()
  t.update(input([worker()]))
  t.update(input([], { projectId: 'p2' }))
  t.update(input([], { projectId: 'p1' }))
  assert.deepEqual(t.finished('p1'), [])
})

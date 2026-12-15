// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Snapshot } from './protocol'

const base: Snapshot = {
  workspace: { id: 'ws-1', name: 'Main', branch: 'feature/x' },
  settings: { icons: true, log: true },
  agents: [],
  sessions: [],
  workers: [],
  error: null,
  staleSince: null
}
const agent = {
  terminalId: 't1',
  title: 'Claude',
  agent: 'claude',
  state: 'working' as const,
  stateStartedAt: 1,
  sessionId: 's1',
  task: null
}

const open = (snapshot: Snapshot) => mount(panel, { host: mockHost({ requests: { 'snapshot.get': snapshot } }) })

test('AC1: the panel draws an "Agent teams" header', async () => {
  const view = await open(base)
  assert.ok(view.find({ text: 'AGENT TEAMS' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('AC2: with no focused workspace the panel shows "Open a workspace"', async () => {
  const view = await open({ ...base, workspace: null })
  assert.ok(view.find({ text: 'Open a workspace' }))
  assert.equal(view.find({ text: 'No agents running in this workspace' }), null)
  await view.unmount()
})

test('AC3: a workspace with no agents shows "No agents running in this workspace"', async () => {
  const view = await open(base)
  assert.ok(view.find({ text: 'No agents running in this workspace' }))
  assert.equal(view.find({ text: 'Open a workspace' }), null)
  assert.ok(view.find({ text: /Main · feature\/x/ }))
  await view.unmount()
})

test('no empty state once there is an agent', async () => {
  const view = await open({ ...base, agents: [agent] })
  assert.equal(view.find({ text: 'No agents running in this workspace' }), null)
  await view.unmount()
})

type Session = Snapshot['sessions'][number]
const session = (title: string, transcript: Session['transcript'], state: Session['state'] = 'working'): Session => ({
  terminalId: title,
  title,
  sessionId: `s-${title}`,
  state,
  stateStartedAt: 1,
  lastActiveAt: 1,
  transcript
})
const lead = {
  model: 'SONNET 5.5',
  effort: 'high',
  steps: 7,
  tokens: [100, 200, 3000, 40] as [number, number, number, number],
  cost: 0.8421,
  current: { label: 'Bash → npm test', at: 1 } as { label: string; at: number } | null,
  taskStartedAt: 1 as number | null,
  lastAt: 5000 as number | null
}
const subagent = (over: Partial<Extract<Session['transcript'], { status: 'ok' }>['subagents'][number]> = {}) => ({
  id: 'a1',
  name: 'backend',
  type: 'ai-workflow:backend-engineer',
  status: 'running' as const,
  model: 'HAIKU 4.5',
  effort: 'low',
  steps: 3,
  tokens: [10, 20, 30, 40] as [number, number, number, number],
  cost: 0.01,
  current: { label: 'Bash → npm test', at: 1 } as { label: string; at: number } | null,
  spawnedAt: 1000,
  endedAt: null as number | null,
  lastAt: 1000,
  error: null as string | null,
  ...over
})
const ok = (subagents: ReturnType<typeof subagent>[] = [], over: Partial<typeof lead> = {}): Session['transcript'] => ({
  status: 'ok',
  lead: { ...lead, ...over },
  subagents,
  total: { tokens: [110, 220, 3030, 80], cost: 0.9 }
})

test('AC10: a section whose transcript is not found shows "Waiting for transcript…"', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [session('Claude A', { status: 'waiting' })]
  })
  assert.ok(view.find({ text: /Claude A/ }))
  assert.ok(view.find({ type: 'Spinner' }))
  assert.equal(view.find({ text: 'Open a workspace' }), null)
  await view.post('snapshot.changed', {
    ...base,
    agents: [agent],
    sessions: [session('Claude A', ok())]
  })
  assert.equal(view.find({ type: 'Spinner' }), null)
  assert.ok(view.find({ text: /SONNET 5\.5 · high · 7 steps/ }))
  await view.unmount()
})

test('AC13: the lead shows its tokens and cost; AC16: the masked call is shown as given', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [session('Claude A', ok([], { current: { label: 'Bash → API_KEY=••• npm test', at: 1 } }))]
  })
  assert.ok(view.find({ text: /3\.3k tokens · \$0\.84/ }))
  assert.ok(view.find({ text: 'Bash → API_KEY=••• npm test' }))
  await view.unmount()
})

test('AC14: the section header carries the total of tokens and cost', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [session('Claude A', ok([subagent()]))] })
  assert.ok(view.find({ text: /3\.4k tokens · \$0\.90/ }))
  await view.unmount()
})

test('AC5: the lead box shows status, model, effort, steps and the current tool', async () => {
  for (const [state, label] of [['working', 'Working'], ['done', 'Idle'], ['blocked', 'Needs you'], ['waiting', 'Needs you']] as const) {
    const view = await open({ ...base, agents: [agent], sessions: [session('Claude A', ok(), state)] })
    assert.ok(view.find({ type: 'Badge', text: label }), `lead badge ${label} for ${state}`)
    assert.ok(view.find({ text: /SONNET 5\.5 · high · 7 steps/ }))
    assert.ok(view.find({ text: 'Bash → npm test' }))
    await view.unmount()
  }
})

test('AC5: a working lead shows its task running; an idle one how long the task took', async () => {
  const working = await open({ ...base, agents: [agent], sessions: [session('A', ok([], { taskStartedAt: 1000, lastAt: 66_000 }))] })
  assert.ok(working.find({ type: 'RelativeTime' }))
  assert.ok(working.find({ text: /task/ }))
  await working.unmount()
  const idle = await open({ ...base, agents: [agent], sessions: [session('A', ok([], { taskStartedAt: 1000, lastAt: 66_000, current: null }), 'done')] })
  assert.ok(idle.find({ text: /took 1m05s/ }))
  await idle.unmount()
})

test('AC6: every subagent has a box under the lead with name, type, status and its current call', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [
      session(
        'Claude A',
        ok([
          subagent({ id: 'a1', name: 'backend', current: { label: 'Bash → npm test', at: 1 } }),
          subagent({ id: 'a2', name: 'reviewer', type: 'ai-workflow:code-reviewer', status: 'completed', spawnedAt: 1000, endedAt: 126_000, current: null }),
          subagent({ id: 'a3', name: 'qa', status: 'failed', spawnedAt: 1000, endedAt: 2000, current: null }),
          subagent({ id: 'a4', name: 'stuck', status: 'killed', spawnedAt: 1000, endedAt: 3000, current: null })
        ])
      )
    ]
  })
  for (const name of ['backend', 'reviewer', 'qa', 'stuck']) assert.ok(view.find({ type: 'Text', text: name }), name)
  assert.ok(view.find({ text: 'ai-workflow:code-reviewer' }))
  assert.deepEqual(
    view.findAll({ type: 'Badge' }).map((b) => b.text),
    ['Working', 'Running', 'Completed', 'Failed', 'Killed']
  )
  assert.ok(view.find({ text: /took 2m05s/ }), 'a finished subagent keeps its duration')
  assert.ok(view.find({ text: /HAIKU 4\.5 · low · 3 steps/ }))
  assert.ok(view.find({ text: 'Bash → npm test' }))
  await view.unmount()
})

test('AC13: expanding a box shows tokens by kind and cost', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [session('A', ok())] })
  await view.toggle({ text: /3\.3k tokens · \$0\.84/ })
  const kv = view.find({ type: 'KeyValue' })
  assert.ok(kv)
  for (const label of ['In', 'Out', 'Cache read', 'Cache write', 'Cost']) assert.ok(kv?.text.includes(label), label)
  assert.ok(kv?.text.includes('$0.84'))
  await view.unmount()
})

test('AC4: sections show in the order the worker sends them, each collapsible', async () => {
  const view = await open({
    ...base,
    agents: [agent, { ...agent, terminalId: 't2' }],
    sessions: [session('Newest', ok()), session('Older', ok())]
  })
  const drawn = JSON.stringify(view.tree())
  assert.ok(drawn.indexOf('Newest') >= 0 && drawn.indexOf('Newest') < drawn.indexOf('Older'))
  // Each section is a Collapsible, open by default (the spec's "every section starts expanded").
  assert.equal(view.findAll({ text: /Lead/ }).length >= 2, true)
  await view.unmount()
})

test('AC8: a subagent update replaces its box in place; no box of a vanished session stays (AC9)', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [session('Alpha', ok([subagent()]))] })
  assert.ok(view.find({ type: 'Badge', text: 'Running' }))
  await view.post('snapshot.changed', { ...base, agents: [agent], sessions: [session('Alpha', ok([subagent({ status: 'completed', endedAt: 5000, current: null })]))] })
  assert.equal(view.find({ type: 'Badge', text: 'Running' }), null)
  assert.ok(view.find({ type: 'Badge', text: 'Completed' }))
  assert.ok(JSON.stringify(view.tree()).includes('Alpha'))
  await view.post('snapshot.changed', base)
  assert.equal(JSON.stringify(view.tree()).includes('Alpha'), false)
  assert.ok(view.find({ text: 'No agents running in this workspace' }))
  await view.unmount()
})

test('AC11: an unreadable transcript is an inline error in its own section, a sibling stays live', async () => {
  const view = await open({
    ...base,
    agents: [agent, { ...agent, terminalId: 't2' }],
    sessions: [
      session('Claude A', { status: 'error', message: "Can't parse the transcript: a row is not valid JSON" }),
      session('Claude B', ok())
    ]
  })
  assert.ok(view.find({ text: /Can't read this transcript/ }))
  assert.ok(view.find({ text: /not valid JSON/ }))
  assert.ok(view.find({ text: /SONNET 5\.5 · high · 7 steps/ }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('AC34: a toggle changes the open panel without a reload', async () => {
  const view = await open(base)
  assert.ok(view.find({ type: 'Image' }))
  await view.post('snapshot.changed', { ...base, settings: { icons: false, log: true } })
  assert.equal(view.find({ type: 'Image' }), null)
  await view.post('snapshot.changed', base)
  assert.ok(view.find({ type: 'Image' }))
  await view.unmount()
})

test('shows "Can\'t read Orca\'s agents" with Retry when the worker fails first', async () => {
  let fail = true
  const host = mockHost({
    requests: {
      'snapshot.get': () => {
        if (fail) throw hostError('unavailable', 'Orca did not answer')
        return base
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: /Can't read Orca's agents/ }))
  fail = false
  await view.press({ text: 'Retry' })
  assert.equal(view.find({ text: /Can't read Orca's agents/ }), null)
  assert.ok(view.find({ text: 'No agents running in this workspace' }))
  await view.unmount()
})

test('keeps the last data when Orca\'s agent list is lost', async () => {
  const view = await open({ ...base, agents: [agent] })
  await view.post('snapshot.changed', {
    ...base,
    agents: [agent],
    error: { code: 'unavailable', message: 'x' },
    staleSince: 5
  })
  assert.ok(view.find({ text: /Showing what we last saw/ }))
  assert.ok(view.find({ text: /Main · feature\/x/ }))
  await view.unmount()
})

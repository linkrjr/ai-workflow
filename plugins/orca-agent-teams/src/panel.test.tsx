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

const session = (title: string, transcript: Snapshot['sessions'][number]['transcript']) => ({
  terminalId: title,
  title,
  sessionId: `s-${title}`,
  state: 'working' as const,
  stateStartedAt: 1,
  transcript
})
const lead = {
  model: 'SONNET 5.5',
  effort: 'high',
  steps: 7,
  tokens: [100, 200, 3000, 40] as [number, number, number, number],
  cost: 0.8421,
  current: { label: 'Bash → npm test', at: 1 }
}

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
    sessions: [session('Claude A', { status: 'ok', lead })]
  })
  assert.equal(view.find({ type: 'Spinner' }), null)
  assert.ok(view.find({ text: /SONNET 5\.5 · high · 7 steps/ }))
  await view.unmount()
})

test('AC13: the lead shows its tokens and cost; AC16: the masked call is shown as given', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [
      session('Claude A', { status: 'ok', lead: { ...lead, current: { label: 'Bash → API_KEY=••• npm test', at: 1 } } })
    ]
  })
  assert.ok(view.find({ text: /3\.3k tokens · \$0\.84/ }))
  assert.ok(view.find({ text: 'Bash → API_KEY=••• npm test' }))
  await view.unmount()
})

test('AC11: an unreadable transcript is an inline error in its own section, a sibling stays live', async () => {
  const view = await open({
    ...base,
    agents: [agent, { ...agent, terminalId: 't2' }],
    sessions: [
      session('Claude A', { status: 'error', message: "Can't parse the transcript: a row is not valid JSON" }),
      session('Claude B', { status: 'ok', lead })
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

// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Snapshot } from './protocol'

const base: Snapshot = {
  workspace: { id: 'ws-1', name: 'Main', branch: 'feature/x' },
  settings: { icons: true, log: true },
  agents: [],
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

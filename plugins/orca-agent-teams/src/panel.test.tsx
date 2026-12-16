// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import { formatClock } from './format'
import * as panel from './panel'
import type { LogEntry, Snapshot } from './protocol'

const base: Snapshot = {
  workspace: { id: 'ws-1', name: 'Main', branch: 'feature/x', path: '/repo', projectId: 'p1' },
  runMode: null,
  settings: { icons: true, log: true },
  agents: [],
  otherAgents: [],
  sessions: [],
  workers: [],
  finishedWorkers: [],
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
const session = (
  title: string,
  transcript: Session['transcript'],
  state: Session['state'] = 'working',
  needs: Session['needs'] = null
): Session => ({
  terminalId: `term-${title}`,
  title,
  sessionId: `s-${title}`,
  state,
  stateStartedAt: 1,
  lastActiveAt: 1,
  needs,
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
  lastAt: 5000 as number | null,
  startedAt: 1 as number | null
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
  tasks: null as { done: number; planned: number } | null,
  ...over
})
const ok = (
  subagents: ReturnType<typeof subagent>[] = [],
  over: Partial<typeof lead> = {},
  log: LogEntry[] = []
): Session['transcript'] => ({
  status: 'ok',
  lead: { ...lead, ...over },
  subagents,
  total: { tokens: [110, 220, 3030, 80], cost: 0.9 },
  log
})
const entry = (at: number, who: string, kind: LogEntry['kind'], text: string, isError = false): LogEntry => ({ at, who, kind, text, isError })
const LOG = [
  entry(Date.UTC(2026, 0, 1, 10, 0, 1), 'backend', 'spawned', 'spawned'),
  entry(Date.UTC(2026, 0, 1, 10, 0, 5), 'backend', 'call', 'Bash → npm test  ✗', true),
  entry(Date.UTC(2026, 0, 1, 10, 1, 5), 'backend', 'call', 'Bash → API_KEY=••• npm run build'),
  entry(Date.UTC(2026, 0, 1, 10, 2, 5), 'backend', 'done', 'done · 2m04s')
]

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

const withLog = (settings = base.settings): Snapshot => ({
  ...base,
  settings,
  agents: [agent],
  sessions: [session('Claude A', ok([], {}, LOG))]
})

test('AC15: with Log On a section has a collapsible session log of its events', async () => {
  const view = await open(withLog())
  assert.ok(view.find({ type: 'Collapsible', text: /Session log/ }) ?? view.find({ text: /Session log/ }))
  assert.ok(view.find({ text: /4 events/ }))
  await view.toggle({ text: /Session log/ })
  const text = view.findAll({ type: 'Text' }).map((t) => t.text)
  for (const e of LOG) {
    // the finder folds runs of spaces
    assert.ok(text.includes(e.text.replace(/\s+/g, ' ')), e.text)
    assert.ok(text.includes(formatClock(e.at)), `time of ${e.text}`)
  }
  assert.ok(text.includes('backend'))
  assert.ok(text.some((t) => t.includes('✗')))
  assert.equal(text.some((t) => t.includes('npm run build') && !t.includes('•••')), false)
  await view.unmount()
})

test('AC15: failed and killed lines are red, done is green', async () => {
  const view = await open(withLog())
  await view.toggle({ text: /Session log/ })
  const tone = (t: string) => view.find({ type: 'Text', text: t })?.props.tone
  assert.equal(tone('Bash → npm test  ✗'), 'danger')
  assert.equal(tone('done · 2m04s'), 'success')
  await view.unmount()
})

test('AC15: the log stays as the person left it, open or closed', async () => {
  const first = await open(withLog())
  assert.equal(first.find({ text: 'done · 2m04s' }), null)
  await first.toggle({ text: /Session log/ })
  assert.ok(first.find({ text: 'done · 2m04s' }))
  assert.equal(first.persisted.plugin.logOpen, true)
  await first.unmount()
  const again = await mount(panel, {
    host: mockHost({ requests: { 'snapshot.get': withLog() } }),
    persisted: { plugin: { logOpen: true } }
  })
  assert.ok(again.find({ text: 'done · 2m04s' }))
  await again.unmount()
})

test('AC15 and AC34: with Log Off the log row is omitted, and a toggle updates the open panel', async () => {
  const view = await open(withLog({ icons: true, log: false }))
  assert.equal(view.find({ text: /Session log/ }), null)
  await view.post('snapshot.changed', withLog())
  assert.ok(view.find({ text: /Session log/ }))
  await view.post('snapshot.changed', withLog({ icons: true, log: false }))
  assert.equal(view.find({ text: /Session log/ }), null)
  await view.unmount()
})

test('AC17: the section header shows the run mode, and nothing when /orchestrator left no run state', async () => {
  for (const mode of ['team mode', 'fallback mode', 'per-task flow'] as const) {
    const view = await open({ ...base, runMode: mode, agents: [agent], sessions: [session('Claude A', ok())] })
    assert.ok(view.find({ text: new RegExp(`${mode} · 3\\.4k tokens`) }), mode)
    await view.unmount()
  }
  const none = await open({ ...base, agents: [agent], sessions: [session('Claude A', ok())] })
  assert.equal(none.find({ text: /team mode|fallback mode|per-task flow/ }), null)
  await none.unmount()
})

test('AC17: the run mode shows on a section still waiting for its transcript too', async () => {
  const view = await open({ ...base, runMode: 'team mode', agents: [agent], sessions: [session('Claude A', { status: 'waiting' })] })
  assert.ok(view.find({ text: /team mode/ }))
  await view.unmount()
})

test('AC18: an engineer\'s box shows tasks done of planned, with a progress bar', async () => {
  const view = await open({
    ...base,
    runMode: 'team mode',
    agents: [agent],
    sessions: [session('Claude A', ok([subagent({ tasks: { done: 2, planned: 4 } }), subagent({ id: 'a2', name: 'qa', tasks: null })]))]
  })
  assert.equal(view.findAll({ text: 'Tasks 2 of 4 done' }).length, 1)
  assert.equal(view.findAll({ type: 'Progress' }).length, 1)
  assert.equal(view.find({ type: 'Progress' })?.props.value, 50)
  await view.unmount()
})

test('AC19: with Icons On an ai-workflow agent\'s box shows its icon; other plugins\' agents and the lead show none', async () => {
  const snap = (icons: boolean): Snapshot => ({
    ...base,
    settings: { icons, log: true },
    agents: [agent],
    sessions: [
      session(
        'Claude A',
        ok([
          subagent({ id: 'a1', name: 'designer', type: 'ai-workflow:designer' }),
          subagent({ id: 'a2', name: 'helper', type: 'other-plugin:helper' }),
          subagent({ id: 'a3', name: 'plain', type: 'general-purpose' })
        ])
      )
    ]
  })
  const on = await open(snap(true))
  const srcs = on.findAll({ type: 'Image' }).map((i) => i.props.src)
  assert.deepEqual(srcs, ['assets/icons/team.png', 'assets/icons/designer.png'])
  assert.deepEqual(on.errors, [])
  await on.post('snapshot.changed', snap(false))
  assert.equal(on.findAll({ type: 'Image' }).length, 0)
  await on.unmount()
})

// ---- Workers (AC20 to AC25) ----

type WorkerRow = Snapshot['workers'][number]
type Finished = Snapshot['finishedWorkers'][number]
const worker = (over: Partial<WorkerRow> = {}): WorkerRow => ({
  key: 'ws-2|t2',
  terminalId: 't2',
  title: 'Codex',
  agent: 'codex',
  state: 'working',
  stateStartedAt: Date.now() - 125_000,
  sessionId: null,
  task: 'Fix the build',
  workspaceId: 'ws-2',
  workspaceName: 'Sidecar',
  transcript: null,
  ...over
})
const finished = (over: Partial<Finished> = {}): Finished => ({
  key: 'ws-3|t3',
  agent: 'codex',
  workspaceName: 'Old branch',
  task: 'Migrate the schema',
  state: 'done',
  outcome: 'success',
  startedAt: 1000,
  endedAt: 126_000,
  model: null,
  tokens: null,
  cost: null,
  ...over
})
const withWorkers = (workers: WorkerRow[], done: Finished[] = []): Snapshot => ({ ...base, agents: [agent], workers, finishedWorkers: done })

test('AC20 and AC21: a worker row shows kind, workspace, task title, state and time in that state', async () => {
  const view = await open(withWorkers([worker()]))
  assert.ok(view.find({ type: 'Heading', text: 'Workers' }))
  assert.ok(view.find({ type: 'Text', text: 'codex' }))
  assert.ok(view.find({ type: 'Text', text: 'Sidecar' }))
  assert.ok(view.find({ type: 'Text', text: 'Fix the build' }))
  assert.ok(view.find({ type: 'Badge', text: 'Working' }))
  assert.ok(view.find({ type: 'RelativeTime' }))
  assert.ok(view.find({ text: /Working for/ }))
  assert.ok(view.find({ text: /1 running · 0 finished/ }))
  await view.unmount()
})

test('AC21: a worker with no task title shows none', async () => {
  const view = await open(withWorkers([worker({ task: null })]))
  assert.equal(view.find({ text: 'Fix the build' }), null)
  assert.ok(view.find({ type: 'Text', text: 'Sidecar' }))
  await view.unmount()
})

test('AC20: with only workers in the project the panel still lists them, after the no-agents note', async () => {
  const view = await open({ ...base, agents: [], workers: [worker()] })
  assert.equal(view.find({ text: 'No agents running in this workspace' }), null)
  assert.ok(view.find({ type: 'Heading', text: 'Workers' }))
  await view.unmount()
})

test('AC22: a Claude worker also shows its model, tokens, cost and current tool; Codex only the AC21 fields', async () => {
  const transcript: WorkerRow['transcript'] = {
    status: 'ok',
    lead: { ...lead, model: 'OPUS 5.5', current: { label: 'Bash → npm test', at: 1 } },
    subagents: [],
    total: { tokens: [1000, 2000, 30_000, 4000], cost: 1.5 },
    log: []
  }
  const view = await open(
    withWorkers([worker({ key: 'c', agent: 'claude', transcript }), worker({ key: 'x', agent: 'codex', terminalId: 't9' })])
  )
  assert.ok(view.find({ text: 'OPUS 5.5 · 37.0k tokens · $1.50' }))
  assert.equal(view.findAll({ type: 'Code', text: 'Bash → npm test' }).length, 1)
  assert.equal(view.findAll({ text: /tokens/ }).length, 1)
  await view.unmount()
})

test('AC22: a Claude worker whose transcript is missing or unreadable says so in its row only', async () => {
  const view = await open(
    withWorkers([
      worker({ key: 'a', agent: 'claude', transcript: { status: 'waiting' } }),
      worker({ key: 'b', agent: 'claude', transcript: { status: 'error', message: "Can't parse the transcript" } })
    ])
  )
  assert.ok(view.find({ text: 'Waiting for transcript…' }))
  assert.ok(view.find({ text: "Can't parse the transcript" }))
  await view.unmount()
})

test('AC23: Focus shows only when Orca gives the worker a terminal, and asks the worker to focus it', async () => {
  const asked: string[] = []
  const host = mockHost({
    requests: {
      'snapshot.get': withWorkers([worker({ key: 'a', terminalId: 't2' }), worker({ key: 'b', terminalId: null, workspaceName: 'Background' })]),
      'terminal.focus': ({ terminalId }) => {
        asked.push(terminalId)
        return { focused: true }
      }
    }
  })
  const view = await mount(panel, { host })
  assert.equal(view.findAll({ type: 'Button', text: 'Focus' }).length, 1)
  await view.press({ type: 'Button', text: 'Focus' })
  assert.deepEqual(asked, ['t2'])
  assert.equal(view.find({ text: /focus the terminal|move to that terminal/i }), null)
  await view.unmount()
})

test('AC23: when Focus fails the row says so, inline', async () => {
  const host = mockHost({
    requests: {
      'snapshot.get': withWorkers([worker()]),
      'terminal.focus': () => {
        throw hostError('action_failed', 'Terminal is gone')
      }
    }
  })
  const view = await mount(panel, { host })
  await view.press({ type: 'Button', text: 'Focus' })
  assert.ok(view.find({ text: 'Terminal is gone' }))
  await view.unmount()
})

test('AC24: a finished worker keeps its row with outcome, duration, tokens and cost, below the running ones', async () => {
  const view = await open(
    withWorkers(
      [worker()],
      [
        finished({ outcome: 'success' }),
        finished({ key: 'f', outcome: 'failure', agent: 'claude', model: 'SONNET 5.5', tokens: [100, 200, 3000, 400], cost: 0.42, workspaceName: 'Broken' }),
        finished({ key: 'c', outcome: 'cancelled', workspaceName: 'Stopped' })
      ]
    )
  )
  assert.deepEqual(
    view.findAll({ type: 'Badge' }).map((b) => b.text),
    ['Working', 'Success', 'Failure', 'Cancelled']
  )
  assert.ok(view.find({ text: /took 2m05s/ }))
  assert.ok(view.find({ text: /3\.7k tokens · \$0\.42/ }))
  assert.ok(view.find({ text: /1 running · 3 finished/ }))
  assert.deepEqual(
    view.findAll({ type: 'Text' }).map((t) => t.text).filter((t) => ['Sidecar', 'Old branch', 'Broken', 'Stopped'].includes(t)),
    ['Sidecar', 'Old branch', 'Broken', 'Stopped']
  )
  await view.unmount()
})

test('AC25: "Clear finished" shows only with finished rows, and removes them all', async () => {
  const none = await open(withWorkers([worker()]))
  assert.equal(none.find({ type: 'Button', text: 'Clear finished' }), null)
  await none.unmount()

  let cleared = 0
  const host = mockHost({
    requests: {
      'snapshot.get': withWorkers([worker()], [finished(), finished({ key: 'b' })]),
      'workers.clearFinished': () => {
        cleared++
        return withWorkers([worker()])
      }
    }
  })
  const view = await mount(panel, { host })
  assert.equal(view.findAll({ type: 'Badge', text: 'Success' }).length, 2)
  await view.press({ type: 'Button', text: 'Clear finished' })
  assert.equal(cleared, 1)
  assert.equal(view.find({ type: 'Badge', text: 'Success' }), null)
  assert.equal(view.find({ type: 'Button', text: 'Clear finished' }), null)
  assert.ok(view.find({ type: 'Badge', text: 'Working' }))
  await view.unmount()
})

test('with nothing running, finished rows still show under the "No agents" note', async () => {
  const view = await open({ ...base, finishedWorkers: [finished()] })
  assert.ok(view.find({ text: 'No agents running in this workspace' }))
  assert.ok(view.find({ type: 'Badge', text: 'Success' }))
  await view.unmount()
})

// ---- Needs you and Focus (AC26 to AC29) ----

const needsLead = (call: string | null) => session('Claude A', ok(), 'blocked', { target: 'lead', call })
const focusHost = (snapshot: Snapshot, focused: string[] = [], result = { focused: true }) =>
  mockHost({
    requests: {
      'snapshot.get': snapshot,
      'terminal.focus': ({ terminalId }) => {
        focused.push(terminalId)
        return result
      }
    }
  })

/** How many boxes are drawn yellow (a warning background); finders only return innermost boxes. */
const yellowBoxes = (view: { tree(): unknown }): number => (JSON.stringify(view.tree()).match(/"background":"warning"/g) ?? []).length

test('AC26 and AC27: a lead that needs the person turns yellow, says so, and shows the pending call', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [needsLead('Bash → rm -rf build')] })
  assert.equal(yellowBoxes(view), 1)
  assert.ok(JSON.stringify(view.tree()).includes('"border":"warning"'))
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  assert.ok(view.find({ type: 'Code', text: 'Bash → rm -rf build' }))
  assert.ok(view.find({ text: 'Answer there. This panel never approves.' }))
  await view.unmount()
})

test('AC27: when the transcript has no pending call the box says it is waiting in the terminal', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [needsLead(null)] })
  assert.ok(view.find({ text: 'Waiting for your answer in the terminal.' }))
  assert.equal(view.find({ type: 'Code' }), null)
  await view.unmount()
})

test('AC26: only the subagent that holds the call is yellow; the lead and the others are not', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [
      session('Claude A', ok([subagent({ id: 'a1', name: 'backend' }), subagent({ id: 'a2', name: 'qa', current: { label: 'Edit → src/app.ts', at: 5 } })]), 'blocked', {
        target: 'a2',
        call: 'Edit → src/app.ts'
      })
    ]
  })
  assert.equal(yellowBoxes(view), 1)
  assert.equal(view.findAll({ type: 'Badge', text: 'Needs you' }).length, 1)
  assert.ok(view.find({ type: 'Code', text: 'Edit → src/app.ts' }))
  await view.unmount()
})

test('AC26: the header counts who needs the person, and a section keeps a ⚠ in its title', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [needsLead('Bash → x'), session('Claude B', ok())],
    workers: [worker({ key: 'w', state: 'blocked' })]
  })
  assert.ok(view.find({ type: 'Badge', text: '2 need you' }))
  assert.ok(JSON.stringify(view.tree()).includes('⚠ Claude A'))
  assert.equal(JSON.stringify(view.tree()).includes('⚠ Claude B'), false)
  assert.ok(view.find({ text: /1 needs you/ }))
  await view.unmount()
  const calm = await open({ ...base, agents: [agent], sessions: [session('Claude B', ok())] })
  assert.equal(calm.find({ text: /need you/ }), null)
  await calm.unmount()
})

test('AC26: a worker that needs the person is yellow too, with its pending call when it is Claude', async () => {
  const transcript: WorkerRow['transcript'] = {
    status: 'ok',
    lead: { ...lead, current: { label: 'Bash → git push', at: 1 } },
    subagents: [],
    total: { tokens: [1, 1, 1, 1], cost: 0.1 },
    log: []
  }
  const view = await open(withWorkers([worker({ state: 'waiting', agent: 'claude', transcript }), worker({ key: 'calm', workspaceName: 'Quiet' })]))
  assert.equal(yellowBoxes(view), 1)
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  assert.ok(view.find({ type: 'Code', text: 'Bash → git push' }))
  await view.unmount()
})

test('AC22: a Claude worker that needs the person keeps its model, tokens and cost, and adds the Needs you block', async () => {
  const transcript: WorkerRow['transcript'] = {
    status: 'ok',
    lead: { ...lead, model: 'OPUS 5.5', current: { label: 'Agent → Review the diff', at: 1 } },
    subagents: [subagent({ current: { label: 'Bash → git push', at: 9 } })],
    total: { tokens: [1000, 2000, 30_000, 4000], cost: 1.5 },
    log: []
  }
  const view = await open(withWorkers([worker({ state: 'waiting', agent: 'claude', transcript })]))
  assert.ok(view.find({ text: 'OPUS 5.5 · 37.0k tokens · $1.50' }))
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  assert.ok(view.find({ type: 'Button', text: 'Focus terminal' }))
  // the waiting call is shown once, in the Needs you block
  assert.equal(view.findAll({ type: 'Code' }).length, 1)
  assert.ok(view.find({ type: 'Code', text: 'Bash → git push' }))
  await view.unmount()
})

test('AC6: the name has its own line with the badge, and the type goes under it', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [session('A', ok([subagent({ name: 'backend-fix-r3', type: 'ai-workflow:backend-engineer' })]))]
  })
  const tree = JSON.stringify(view.tree())
  assert.ok(tree.indexOf('backend-fix-r3') < tree.indexOf('ai-workflow:backend-engineer'))
  const nameText = view.find({ type: 'Text', text: 'backend-fix-r3' })
  assert.ok(nameText)
  assert.equal(view.find({ type: 'Text', text: 'ai-workflow:backend-engineer' })?.props.truncate, true)
  await view.unmount()
})

test('AC27: a Claude worker whose subagent holds the waiting call shows that call, not the lead\'s Agent call', async () => {
  const transcript: WorkerRow['transcript'] = {
    status: 'ok',
    lead: { ...lead, current: { label: 'Agent → Review the diff', at: 1 } },
    subagents: [
      subagent({ id: 'a1', name: 'reviewer', current: { label: 'Bash → git push --force', at: 9 } }),
      subagent({ id: 'a2', name: 'done', status: 'completed', current: null })
    ],
    total: { tokens: [1, 1, 1, 1], cost: 0.1 },
    log: []
  }
  const view = await open(withWorkers([worker({ state: 'blocked', agent: 'claude', transcript })]))
  assert.ok(view.find({ type: 'Code', text: 'Bash → git push --force' }))
  assert.equal(view.find({ type: 'Code', text: 'Agent → Review the diff' }), null)
  await view.unmount()
})

test('AC28: the Focus terminal button jumps to the terminal where the person answers, and nothing else', async () => {
  const focused: string[] = []
  const snap: Snapshot = { ...base, agents: [agent], sessions: [needsLead('Bash → x')] }
  const view = await mount(panel, { host: focusHost(snap, focused) })
  const button = view.find({ type: 'Button', text: 'Focus terminal' })
  assert.ok(button)
  assert.equal(button?.props.variant, 'solid')
  assert.equal(button?.props.tone, 'warning')
  await view.press({ type: 'Button', text: 'Focus terminal' })
  assert.deepEqual(focused, ['term-Claude A'])
  assert.equal(view.findAll({ type: 'Button' }).some((b) => /approve|allow|deny|proceed|yes|no/i.test(b.text)), false)
  assert.deepEqual(view.host.callsOf('terminal.sendText'), [])
  await view.unmount()
})

test('AC28: a needs-you worker without a terminal has no Focus button', async () => {
  const view = await open(withWorkers([worker({ state: 'blocked', terminalId: null })]))
  assert.equal(view.find({ type: 'Button', text: /Focus/ }), null)
  assert.ok(view.find({ text: 'Answer there. This panel never approves.' }))
  await view.unmount()
})

test('AC28: when Focus fails the box says so, inline', async () => {
  const snap: Snapshot = { ...base, agents: [agent], sessions: [needsLead(null)] }
  const view = await mount(panel, { host: focusHost(snap, [], { focused: false }) })
  await view.press({ type: 'Button', text: 'Focus terminal' })
  assert.ok(view.find({ text: "Orca didn't move to that terminal." }))
  await view.unmount()
})

test('AC29: the yellow box and badge are gone as soon as the agent is working again', async () => {
  const view = await open({ ...base, agents: [agent], sessions: [needsLead('Bash → x')] })
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  await view.post('snapshot.changed', { ...base, agents: [agent], sessions: [session('Claude A', ok())] })
  assert.equal(view.find({ type: 'Badge', text: 'Needs you' }), null)
  assert.equal(yellowBoxes(view), 0)
  assert.equal(view.find({ type: 'Button', text: 'Focus terminal' }), null)
  assert.equal(view.find({ text: /need you/ }), null)
  await view.unmount()
})

test('a section whose transcript is not there yet still shows that its lead needs the person', async () => {
  const view = await open({
    ...base,
    agents: [agent],
    sessions: [session('Claude A', { status: 'waiting' }, 'blocked', { target: 'lead', call: null })]
  })
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  assert.ok(view.find({ type: 'Button', text: 'Focus terminal' }))
  assert.ok(view.find({ type: 'Spinner' }))
  await view.unmount()
})

// ---- non-Claude agents of the focused workspace ----

const codexHere = (over: Partial<Snapshot['otherAgents'][number]> = {}): Snapshot['otherAgents'][number] => ({
  terminalId: 'tc',
  title: 'Codex',
  agent: 'codex',
  state: 'working',
  stateStartedAt: Date.now() - 65_000,
  sessionId: null,
  task: 'Write the migration',
  ...over
})

test('a non-Claude agent of the focused workspace gets a row: kind, title, state and time in state', async () => {
  const other = codexHere()
  const view = await open({ ...base, agents: [other], otherAgents: [other] })
  assert.equal(view.find({ text: 'No agents running in this workspace' }), null)
  assert.ok(view.find({ type: 'Text', text: 'codex' }))
  assert.ok(view.find({ type: 'Text', text: 'Write the migration' }))
  assert.ok(view.find({ type: 'Badge', text: 'Working' }))
  assert.ok(view.find({ text: /Working for/ }))
  assert.ok(view.find({ type: 'RelativeTime' }))
  assert.equal(view.find({ text: /other agent\(s\)/ }), null)
  await view.unmount()
})

test('a non-Claude agent with a terminal has a Focus button that focuses it; one without has none', async () => {
  const focused: string[] = []
  const withTerminal = codexHere()
  const background = codexHere({ terminalId: null, title: 'Background' })
  const host = mockHost({
    requests: {
      'snapshot.get': { ...base, agents: [withTerminal, background], otherAgents: [withTerminal, background] },
      'terminal.focus': ({ terminalId }) => {
        focused.push(terminalId)
        return { focused: true }
      }
    }
  })
  const view = await mount(panel, { host })
  assert.equal(view.findAll({ type: 'Button', text: 'Focus' }).length, 1)
  await view.press({ type: 'Button', text: 'Focus' })
  assert.deepEqual(focused, ['tc'])
  await view.unmount()
})

test('AC26 and AC28: a non-Claude agent that needs the person is yellow, with Focus terminal, and is counted in the header', async () => {
  const other = codexHere({ state: 'blocked' })
  const view = await open({ ...base, agents: [other], otherAgents: [other] })
  assert.equal(yellowBoxes(view), 1)
  assert.ok(view.find({ type: 'Badge', text: 'Needs you' }))
  assert.ok(view.find({ type: 'Badge', text: '1 need you' }))
  assert.ok(view.find({ type: 'Button', text: 'Focus terminal' }))
  assert.ok(view.find({ text: 'Waiting for your answer in the terminal.' }))
  await view.unmount()
})

test('Claude agents of the focused workspace still get sections, not these rows', async () => {
  const other = codexHere()
  const view = await open({ ...base, agents: [agent, other], otherAgents: [other], sessions: [session('Claude A', ok())] })
  assert.equal(view.findAll({ type: 'Text', text: 'codex' }).length, 1)
  assert.ok(JSON.stringify(view.tree()).includes('Claude A'))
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

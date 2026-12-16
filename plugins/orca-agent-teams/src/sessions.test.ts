// A Claude terminal's section end to end: Orca's agent list -> transcript on disk -> snapshot.
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

const ctx = { workspaceId: 'ws-1', branch: 'main', displayName: 'Main', terminals: [] }
const claude = (terminalId: string, sessionId: string | null) => ({
  terminalId,
  title: `Claude ${terminalId}`,
  agent: 'claude',
  state: 'working',
  stateStartedAt: 1000,
  sessionId,
  task: null
})
const codex = { terminalId: 'tc', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 1000, sessionId: 'cx', task: null }

function hostWith(agents: unknown[]) {
  return mockHost({
    results: {
      'workspace.readContext': ctx,
      'workspace.list': { workspaces: [], truncated: false },
      'agents.list': { agents },
      'statusBar.update': { ok: true }
    }
  })
}

const sandbox = () => mkdtempSync(join(tmpdir(), 'agent-teams-'))
const message = (id: string, out: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: '2026-01-01T00:00:00Z',
    effort: 'high',
    message: {
      id,
      model: 'claude-sonnet-5-5',
      content: [{ type: 'tool_use', id: `c-${id}`, name: 'Bash', input: { command: 'DB_PASSWORD=hunter2 npm test' } }],
      stop_reason: 'tool_use',
      usage: { input_tokens: 100, output_tokens: out, cache_read_input_tokens: 1000, cache_creation_input_tokens: 40 }
    },
    ...extra
  }) + '\n'
const transcript = (configDir: string, sessionId: string, body: string) => {
  mkdirSync(join(configDir, 'projects', '-repo'), { recursive: true })
  const file = join(configDir, 'projects', '-repo', `${sessionId}.jsonl`)
  writeFileSync(file, body)
  return file
}
const launch = (worker: Awaited<ReturnType<typeof mountWorker>>, dir: string) =>
  worker.hooks.fire('agent.launch.before', {
    agent: 'claude',
    workspaceId: 'ws-1',
    workspaceKind: 'worktree',
    command: 'claude',
    env: { CLAUDE_CONFIG_DIR: dir }
  })

test('AC10: a Claude terminal whose transcript is not there yet is "waiting", and fills in once it appears', async () => {
  const dir = sandbox()
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 'sess-late')]) })
  await launch(worker, dir)
  const first = await worker.request('snapshot.get')
  assert.deepEqual(first.sessions.map((s) => s.transcript.status), ['waiting'])

  transcript(dir, 'sess-late', message('m1', 50))
  const second = await worker.request('snapshot.get')
  assert.equal(second.sessions[0]?.transcript.status, 'ok')
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC10: a Claude terminal with no session id yet is "waiting" too', async () => {
  const worker = await mountWorker(main, { host: hostWith([claude('t1', null)]) })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.sessions.map((s) => s.transcript.status), ['waiting'])
  await worker.deactivate()
})

test('AC12: finds the transcript in a CLAUDE_CONFIG_DIR seen at launch, also after the worker restarts', async () => {
  const dir = sandbox()
  transcript(dir, 'sess-cfg', message('m1', 50))
  const host = hostWith([claude('t1', 'sess-cfg')])
  const first = await mountWorker(main, { host })
  await launch(first, dir)
  assert.equal((await first.request('snapshot.get')).sessions[0]?.transcript.status, 'ok')
  assert.deepEqual(host.data().storage.configDirs, [dir])
  await first.deactivate()

  const second = await mountWorker(main, { host })
  assert.equal((await second.request('snapshot.get')).sessions[0]?.transcript.status, 'ok')
  await second.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC13 and AC16: the lead shows tokens by kind, its cost, and the running call with secrets masked', async () => {
  const dir = sandbox()
  transcript(dir, 's1', message('m1', 500) + message('m2', 700))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = (await worker.request('snapshot.get')).sessions[0]?.transcript
  assert.equal(t?.status, 'ok')
  if (t?.status !== 'ok') return
  assert.deepEqual(t.lead.tokens, [200, 1200, 2000, 80])
  assert.equal(t.lead.steps, 2)
  assert.equal(t.lead.model, 'SONNET 5.5')
  assert.equal(t.lead.effort, 'high')
  // sonnet 5.5: $2 in, $10 out, $0.2 cache read, $2.5 cache write per 1M tokens
  assert.ok(Math.abs(t.lead.cost - (200 * 2 + 1200 * 10 + 2000 * 0.2 + 80 * 2.5) / 1e6) < 1e-12)
  assert.equal(t.lead.current?.label, 'Bash → DB_PASSWORD=••• npm test')
  assert.equal(JSON.stringify(t).includes('hunter2'), false)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC7 and AC35 groundwork: new rows appended to the transcript show up on the next refresh', async () => {
  const dir = sandbox()
  const file = transcript(dir, 's1', message('m1', 10))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  await worker.request('snapshot.get')
  appendFileSync(file, message('m2', 10))
  const t = (await worker.request('snapshot.get')).sessions[0]?.transcript
  assert.equal(t?.status === 'ok' ? t.lead.steps : -1, 2)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC11: an unreadable transcript is an error in its own section; the others keep updating', async () => {
  const dir = sandbox()
  transcript(dir, 'bad', message('m1', 10) + '{"type":"assistant", oops\n')
  const good = transcript(dir, 'good', message('m1', 10))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 'bad'), claude('t2', 'good')]) })
  await launch(worker, dir)
  const one = await worker.request('snapshot.get')
  const of = (snap: typeof one, terminalId: string) => snap.sessions.find((s) => s.terminalId === terminalId)?.transcript
  assert.equal(of(one, 't1')?.status, 'error')
  assert.equal(of(one, 't2')?.status, 'ok')
  const err = of(one, 't1')
  assert.match(err?.status === 'error' ? err.message : '', /parse/i)

  appendFileSync(good, message('m2', 10))
  const two = await worker.request('snapshot.get')
  const ok = of(two, 't2')
  assert.equal(ok?.status === 'ok' ? ok.lead.steps : -1, 2)
  assert.equal(of(two, 't1')?.status, 'error')
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC11: the error clears once the transcript can be read again', async () => {
  const dir = sandbox()
  const file = transcript(dir, 'bad', '{"nope\n')
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 'bad')]) })
  await launch(worker, dir)
  assert.equal((await worker.request('snapshot.get')).sessions[0]?.transcript.status, 'error')
  writeFileSync(file, message('m1', 10))
  assert.equal((await worker.request('snapshot.get')).sessions[0]?.transcript.status, 'ok')
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

// ---- subagents (AC6 to AC9, AC14) ----

const sub = (
  configDir: string,
  sessionId: string,
  id: string,
  meta: Record<string, unknown>,
  rows: string
): string => {
  const dir = join(configDir, 'projects', '-repo', sessionId, 'subagents')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `agent-${id}.meta.json`), JSON.stringify(meta))
  const file = join(dir, `agent-${id}.jsonl`)
  writeFileSync(file, rows)
  return file
}
const reply = (id: string, s: number, stop: string, extra: Record<string, unknown> = {}, content: unknown[] = []) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(),
    effort: 'low',
    message: {
      id,
      model: 'claude-haiku-4-5',
      content,
      stop_reason: stop,
      usage: { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    },
    ...extra
  }) + '\n'
const bash = (id: string, command: string) => ({ type: 'tool_use', id, name: 'Bash', input: { command } })
const toolResult = (id: string, s: number, isError = false) =>
  JSON.stringify({
    type: 'user',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: isError }] }
  }) + '\n'
const leadRow = (id: string, s: number, content: unknown[], stop = 'tool_use') =>
  reply(id, s, stop, {}, content).replace('claude-haiku-4-5', 'claude-opus-5-5')

const sessionOf = async (worker: Awaited<ReturnType<typeof mountWorker>>) => {
  const t = (await worker.request('snapshot.get')).sessions[0]?.transcript
  if (t?.status !== 'ok') throw new Error(`transcript is ${t?.status}`)
  return t
}

test('AC6: each subagent gets a box with name, type, model, effort, steps and its current call', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, []))
  sub(dir, 's1', 'abackend-1', { name: 'backend', agentType: 'backend', spawnedAgentType: 'ai-workflow:backend-engineer', spawnDepth: 0 },
    reply('a1', 2, 'tool_use', {}, [bash('c1', 'npm test')]) + reply('a2', 3, 'tool_use', {}, [bash('c2', 'API_KEY=zz npm run build')]) + toolResult('c1', 4))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = await sessionOf(worker)
  assert.equal(t.subagents.length, 1)
  const s = t.subagents[0]!
  assert.equal(s.name, 'backend')
  assert.equal(s.type, 'ai-workflow:backend-engineer')
  assert.equal(s.status, 'running')
  assert.equal(s.model, 'HAIKU 4.5')
  assert.equal(s.effort, 'low')
  assert.equal(s.steps, 2)
  assert.equal(s.current?.label, 'Bash → API_KEY=••• npm run build')
  assert.equal(s.spawnedAt, Date.UTC(2026, 0, 1, 0, 0, 2))
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC6 and AC8: completed, failed and killed subagents keep their box with final status and duration', async () => {
  const dir = sandbox()
  transcript(
    dir,
    's1',
    leadRow('l1', 1, [{ type: 'tool_use', id: 'stop1', name: 'TaskStop', input: { task_id: 'gone' } }]) + toolResult('stop1', 30)
  )
  sub(dir, 's1', 'adone-1', { name: 'done' }, reply('d1', 10, 'end_turn') )
  sub(dir, 's1', 'abroke-1', { name: 'broke' }, reply('b1', 11, 'tool_use', {}, [bash('c1', 'x')]) + reply('b2', 12, 'stop_sequence', { isApiErrorMessage: true }).replace('claude-haiku-4-5', '<synthetic>'))
  sub(dir, 's1', 'agone-1', { name: 'gone' }, reply('g1', 13, 'tool_use', {}, [bash('c1', 'sleep 99')]))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = await sessionOf(worker)
  const by = Object.fromEntries(t.subagents.map((s) => [s.name, s]))
  assert.equal(by.done?.status, 'completed')
  assert.equal(by.done?.endedAt, Date.UTC(2026, 0, 1, 0, 0, 10))
  assert.equal(by.broke?.status, 'failed')
  assert.equal(by.gone?.status, 'killed')
  assert.equal(by.gone?.current, null)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC8: a finished subagent stays in the section while the lead terminal is open, then goes with it (AC9)', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, []))
  sub(dir, 's1', 'adone-1', { name: 'done' }, reply('d1', 10, 'end_turn'))
  const host = hostWith([claude('t1', 's1')])
  const worker = await mountWorker(main, { host })
  await launch(worker, dir)
  assert.equal((await sessionOf(worker)).subagents[0]?.status, 'completed')
  assert.equal((await sessionOf(worker)).subagents[0]?.status, 'completed')
  host.respond('agents.list', { agents: [] })
  assert.deepEqual((await worker.request('snapshot.get')).sessions, [])
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('subagents are listed in spawn order, and nested ones are left out', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, []))
  sub(dir, 's1', 'azzz-1', { name: 'first' }, reply('a1', 5, 'tool_use'))
  sub(dir, 's1', 'aaaa-1', { name: 'second' }, reply('a1', 9, 'tool_use'))
  sub(dir, 's1', 'anested-1', { name: 'nested', spawnDepth: 1 }, reply('a1', 6, 'tool_use'))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  assert.deepEqual((await sessionOf(worker)).subagents.map((s) => s.name), ['first', 'second'])
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC14: the section total adds the lead and every subagent, tokens and cost', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, [])) // opus 5.5: 1000 in, 1000 out
  sub(dir, 's1', 'a1-1', { name: 'one' }, reply('a1', 2, 'end_turn')) // haiku 4.5: 1000 in, 1000 out
  sub(dir, 's1', 'a2-1', { name: 'two' }, reply('a2', 3, 'end_turn'))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = await sessionOf(worker)
  assert.deepEqual(t.total.tokens, [3000, 3000, 0, 0])
  const opus = (1000 * 4 + 1000 * 20) / 1e6
  const haiku = (1000 * 1 + 1000 * 5) / 1e6
  assert.ok(Math.abs(t.total.cost - (opus + 2 * haiku)) < 1e-12)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC5: the lead reports the start of the current task from the person\'s latest prompt', async () => {
  const dir = sandbox()
  transcript(
    dir,
    's1',
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:07Z', message: { role: 'user', content: 'do it' } }) + '\n' + leadRow('l1', 9, [])
  )
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const lead = (await sessionOf(worker)).lead
  assert.equal(lead.taskStartedAt, Date.UTC(2026, 0, 1, 0, 0, 7))
  assert.equal(lead.lastAt, Date.UTC(2026, 0, 1, 0, 0, 9))
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC15 and AC16: the worker sends the last 10 events, masked, with ✗ for a failed call and the done duration', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, []))
  let rows = reply('a1', 10, 'tool_use', {}, [bash('c1', 'npm test')]) + toolResult('c1', 11, true)
  for (let i = 2; i <= 12; i++) rows += reply(`a${i}`, 10 + i, 'tool_use', {}, [bash(`c${i}`, `DB_PASSWORD=hunter2 echo ${i}`)]) + toolResult(`c${i}`, 10 + i)
  rows += reply('a99', 100, 'end_turn')
  sub(dir, 's1', 'abackend-1', { name: 'backend' }, rows)
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = await sessionOf(worker)
  assert.equal(t.log.length, 10)
  assert.equal(t.log.at(-1)?.text, 'done · 1m30s')
  assert.equal(t.log.at(-2)?.text, 'Bash → DB_PASSWORD=••• echo 12')
  assert.equal(JSON.stringify(t.log).includes('hunter2'), false)
  assert.ok(t.log.every((e) => e.who === 'backend'))

  const first = sub(dir, 's1', 'afirst-1', { name: 'first' }, reply('f1', 200, 'tool_use', {}, [bash('c1', 'false')]) + toolResult('c1', 201, true))
  assert.ok(first)
  const all = (await sessionOf(worker)).log
  assert.ok(all.some((e) => e.text === 'Bash → false  ✗' && e.isError))
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

// ---- team mode (AC17, AC18) ----

const hostInWorkspace = (path: string, agents: unknown[]) =>
  mockHost({
    results: {
      'workspace.readContext': ctx,
      'workspace.list': {
        workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'Main', projectId: 'p', project: 'P', path, branch: 'main', hostId: 'local' }],
        truncated: false
      },
      'agents.list': { agents },
      'statusBar.update': { ok: true }
    }
  })

test('AC17: the run mode comes from the newest tmp/team/*/state.md of the focused workspace', async () => {
  const ws = sandbox()
  mkdirSync(join(ws, 'tmp', 'team', 'run-1'), { recursive: true })
  const state = join(ws, 'tmp', 'team', 'run-1', 'state.md')
  const worker = await mountWorker(main, { host: hostInWorkspace(ws, []) })
  assert.equal((await worker.request('snapshot.get')).runMode, null)
  writeFileSync(state, 'Mode: team\n')
  assert.equal((await worker.request('snapshot.get')).runMode, 'team mode')
  writeFileSync(state, 'Mode: team, fallback\n')
  assert.equal((await worker.request('snapshot.get')).runMode, 'fallback mode')
  writeFileSync(state, 'Spec: x\n')
  assert.equal((await worker.request('snapshot.get')).runMode, 'per-task flow')
  await worker.deactivate()
  rmSync(ws, { recursive: true, force: true })
})

test('AC37: reading the run state never writes into the workspace', async () => {
  const ws = sandbox()
  mkdirSync(join(ws, 'tmp', 'team', 'run-1'), { recursive: true })
  writeFileSync(join(ws, 'tmp', 'team', 'run-1', 'state.md'), 'Mode: team\n')
  const worker = await mountWorker(main, { host: hostInWorkspace(ws, []) })
  await worker.request('snapshot.get')
  assert.deepEqual(readdirSync(join(ws, 'tmp', 'team')), ['run-1'])
  assert.deepEqual(readdirSync(join(ws, 'tmp', 'team', 'run-1')), ['state.md'])
  assert.deepEqual(readdirSync(ws), ['tmp'])
  await worker.deactivate()
  rmSync(ws, { recursive: true, force: true })
})

test('AC18: each engineer\'s box counts tasks done (its own completed TaskUpdates) of planned (the lead\'s TaskCreates)', async () => {
  const dir = sandbox()
  const create = (id: string, engineer: string) => ({ type: 'tool_use', id, name: 'TaskCreate', input: { subject: id, description: `Engineer: ${engineer}\nbuild it` } })
  transcript(
    dir,
    's1',
    leadRow('l1', 1, [create('t1', 'eng'), create('t2', 'eng'), create('t3', 'eng'), create('t4', 'other')]) +
      ['t1', 't2', 't3', 't4'].map((id) => toolResult(id, 2)).join('')
  )
  const update = (id: string, taskId: string, status: string) => ({ type: 'tool_use', id, name: 'TaskUpdate', input: { taskId, status } })
  sub(
    dir,
    's1',
    'aeng-1',
    { name: 'eng' },
    reply('e1', 3, 'tool_use', {}, [update('u1', '1', 'completed'), update('u2', '2', 'in_progress')]) + toolResult('u1', 4) + toolResult('u2', 4)
  )
  sub(dir, 's1', 'areviewer-1', { name: 'reviewer' }, reply('r1', 3, 'tool_use'))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  const t = await sessionOf(worker)
  const by = Object.fromEntries(t.subagents.map((s) => [s.name, s.tasks]))
  assert.deepEqual(by.eng, { done: 1, planned: 3 })
  assert.equal(by.reviewer, null)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC4: sections are ordered most recently active first', async () => {
  const dir = sandbox()
  transcript(dir, 'old', leadRow('l1', 100, []))
  transcript(dir, 'new', leadRow('l1', 500, []))
  const oldAgent = { ...claude('t-old', 'old'), stateStartedAt: 100_000 }
  const newAgent = { ...claude('t-new', 'new'), stateStartedAt: 100_000 }
  const worker = await mountWorker(main, { host: hostWith([oldAgent, newAgent]) })
  await launch(worker, dir)
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.sessions.map((s) => s.terminalId), ['t-new', 't-old'])
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC7 and AC35: a subagent spawned while the panel is open reaches it within 2 seconds, by itself', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, []))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  await worker.request('snapshot.get')
  const before = worker.posts.length
  sub(dir, 's1', 'anew-1', { name: 'fresh' }, reply('a1', 2, 'tool_use'))
  const spawned = Date.now()
  while (Date.now() - spawned < 2000 && worker.posts.length === before) await new Promise((r) => setTimeout(r, 50))
  const posted = worker.posts.at(-1)?.payload as { sessions: { transcript: { status: string; subagents?: { name: string }[] } }[] }
  assert.ok(Date.now() - spawned < 2000)
  assert.deepEqual(posted.sessions[0]?.transcript.subagents?.map((s) => s.name), ['fresh'])
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('only Claude agents get a session; Codex does not', async () => {
  const worker = await mountWorker(main, { host: hostWith([codex, claude('t1', 'sess-x')]) })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.sessions.map((s) => s.terminalId), ['t1'])
  assert.deepEqual(snap.otherAgents.map((a) => [a.terminalId, a.agent]), [['tc', 'codex']])
  await worker.deactivate()
})

test('AC37: the launch hook only observes: it hands the event on unchanged', async () => {
  const worker = await mountWorker(main, { host: hostWith([]) })
  const event = { agent: 'claude', workspaceId: 'ws-1', workspaceKind: 'worktree' as const, command: 'claude', env: { CLAUDE_CONFIG_DIR: '/x', A: 'b' } }
  const decision = await worker.hooks.fire('agent.launch.before', event)
  assert.deepEqual(decision, { kind: 'continue', event })
  await worker.deactivate()
})

// ---- needs you (AC26 to AC29) ----

const blocked = (terminalId: string, sessionId: string, state = 'blocked') => ({ ...claude(terminalId, sessionId), state })

test('AC26 and AC27: a blocked lead needs the person, and its pending call is shown with secrets masked', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, [bash('c1', 'DB_PASSWORD=hunter2 ./deploy.sh')]))
  const worker = await mountWorker(main, { host: hostWith([blocked('t1', 's1')]) })
  await launch(worker, dir)
  const s = (await worker.request('snapshot.get')).sessions[0]
  assert.deepEqual(s?.needs, { target: 'lead', call: 'Bash → DB_PASSWORD=••• ./deploy.sh' })
  assert.equal(JSON.stringify(s).includes('hunter2'), false)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC26: a subagent holding the newest pending call is the one that needs the person', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, [bash('c1', 'sleep 1')]))
  sub(dir, 's1', 'aqa-1', { name: 'qa' }, reply('q1', 5, 'tool_use', {}, [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: '/repo/src/app.ts' } }]))
  const worker = await mountWorker(main, { host: hostWith([blocked('t1', 's1', 'waiting')]) })
  await launch(worker, dir)
  assert.deepEqual((await worker.request('snapshot.get')).sessions[0]?.needs, { target: 'aqa-1', call: 'Edit → src/app.ts' })
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC26: a working terminal needs nobody', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, [bash('c1', 'ls')]))
  const worker = await mountWorker(main, { host: hostWith([claude('t1', 's1')]) })
  await launch(worker, dir)
  assert.equal((await worker.request('snapshot.get')).sessions[0]?.needs, null)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

test('AC29: the need clears within 2 seconds of the agent going back to working, with no request from the panel', async () => {
  const dir = sandbox()
  transcript(dir, 's1', leadRow('l1', 1, [bash('c1', 'ls')]))
  const agents = [blocked('t1', 's1')]
  const host = mockHost({
    results: {
      'workspace.readContext': ctx,
      'workspace.list': { workspaces: [], truncated: false },
      'agents.list': () => ({ agents }),
      'statusBar.update': { ok: true }
    }
  })
  const worker = await mountWorker(main, { host })
  await launch(worker, dir)
  assert.ok((await worker.request('snapshot.get')).sessions[0]?.needs)
  const before = worker.posts.length
  agents[0] = blocked('t1', 's1', 'working')
  const flipped = Date.now()
  while (Date.now() - flipped < 2000 && worker.posts.length === before) await new Promise((r) => setTimeout(r, 50))
  assert.ok(Date.now() - flipped < 2000)
  const posted = worker.posts.at(-1)?.payload as { sessions: { needs: unknown }[] }
  assert.equal(posted.sessions[0]?.needs, null)
  await worker.deactivate()
  rmSync(dir, { recursive: true, force: true })
})

// A Claude terminal's section end to end: Orca's agent list -> transcript on disk -> snapshot.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
  assert.deepEqual(one.sessions.map((s) => s.transcript.status), ['error', 'ok'])
  const err = one.sessions[0]?.transcript
  assert.match(err?.status === 'error' ? err.message : '', /parse/i)

  appendFileSync(good, message('m2', 10))
  const two = await worker.request('snapshot.get')
  const ok = two.sessions[1]?.transcript
  assert.equal(ok?.status === 'ok' ? ok.lead.steps : -1, 2)
  assert.equal(two.sessions[0]?.transcript.status, 'error')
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

test('only Claude agents get a session; Codex does not', async () => {
  const worker = await mountWorker(main, { host: hostWith([codex, claude('t1', 'sess-x')]) })
  const snap = await worker.request('snapshot.get')
  assert.deepEqual(snap.sessions.map((s) => s.terminalId), ['t1'])
  await worker.deactivate()
})

test('AC37: the launch hook only observes: it hands the event on unchanged', async () => {
  const worker = await mountWorker(main, { host: hostWith([]) })
  const event = { agent: 'claude', workspaceId: 'ws-1', workspaceKind: 'worktree' as const, command: 'claude', env: { CLAUDE_CONFIG_DIR: '/x', A: 'b' } }
  const decision = await worker.hooks.fire('agent.launch.before', event)
  assert.deepEqual(decision, { kind: 'continue', event })
  await worker.deactivate()
})

import { assert, test } from 'orca/testing'
import { buildLog } from './log'
import { feed, newTranscript } from './transcript'
import { subagentView } from './sessions'

const ts = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString()
const call = (t: ReturnType<typeof newTranscript>, id: string, s: number, command: string, result?: { s: number; isError: boolean }) => {
  feed(t, {
    type: 'assistant',
    timestamp: ts(s),
    message: { id: `m-${id}`, model: 'claude-haiku-4-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }], usage: {} }
  })
  if (result) {
    feed(t, {
      type: 'user',
      timestamp: ts(result.s),
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: result.isError }] }
    })
  }
}
const end = (t: ReturnType<typeof newTranscript>, s: number, stop = 'end_turn') =>
  feed(t, { type: 'assistant', timestamp: ts(s), message: { id: `end-${s}`, model: 'claude-haiku-4-5', stop_reason: stop, content: [], usage: {} } })
const sub = (name: string, t: ReturnType<typeof newTranscript>, stopped = false) => ({
  view: subagentView(`a-${name}`, { name }, t, stopped),
  t
})

test('AC15: logs a spawn, each tool call, and the done line with its duration', () => {
  const lead = newTranscript()
  const t = newTranscript()
  call(t, 'c1', 12, 'npm test', { s: 13, isError: false })
  end(t, 72)
  const log = buildLog(lead, [sub('backend', t)])
  assert.deepEqual(
    log.map((e) => [e.who, e.kind, e.text]),
    [
      ['backend', 'spawned', 'spawned'],
      ['backend', 'call', 'Bash → npm test'],
      ['backend', 'done', 'done · 1m00s']
    ]
  )
  assert.deepEqual(log.map((e) => e.at), [Date.UTC(2026, 0, 1, 0, 0, 12), Date.UTC(2026, 0, 1, 0, 0, 12), Date.UTC(2026, 0, 1, 0, 1, 12)])
})

test('AC15: a tool call that failed ends in ✗ and is an error line', () => {
  const t = newTranscript()
  call(t, 'c1', 5, 'npm test', { s: 6, isError: true })
  call(t, 'c2', 7, 'npm run build')
  const log = buildLog(newTranscript(), [sub('qa', t)])
  const calls = log.filter((e) => e.kind === 'call')
  assert.deepEqual(calls.map((e) => [e.text, e.isError]), [['Bash → npm test  ✗', true], ['Bash → npm run build', false]])
})

test('AC15: failed and killed subagents get their own line', () => {
  const broke = newTranscript()
  call(broke, 'c1', 5, 'x')
  feed(broke, { type: 'assistant', timestamp: ts(9), isApiErrorMessage: true, message: { id: 'e', model: '<synthetic>', content: [] } })
  const gone = newTranscript()
  call(gone, 'c1', 6, 'sleep 9')
  const log = buildLog(newTranscript(), [sub('broke', broke), sub('gone', gone, true)])
  assert.deepEqual(log.filter((e) => e.kind === 'failed' || e.kind === 'killed').map((e) => [e.who, e.kind, e.text, e.isError]), [
    ['gone', 'killed', 'killed', true],
    ['broke', 'failed', 'failed', true]
  ])
})

test('AC15: the lead\'s own tool calls are logged as the lead', () => {
  const lead = newTranscript()
  call(lead, 'c1', 3, 'git status')
  assert.deepEqual(buildLog(lead, []).map((e) => [e.who, e.text]), [['Lead', 'Bash → git status']])
})

test('AC15: keeps the last 10 entries, oldest first', () => {
  const t = newTranscript()
  for (let i = 1; i <= 14; i++) call(t, `c${i}`, i + 10, `echo ${i}`, { s: i + 10, isError: false })
  const log = buildLog(newTranscript(), [sub('busy', t)])
  assert.equal(log.length, 10)
  assert.equal(log.at(-1)?.text, 'Bash → echo 14')
  assert.equal(log[0]?.text, 'Bash → echo 5')
})

test('AC16: secrets are masked in log lines', () => {
  const t = newTranscript()
  call(t, 'c1', 5, 'GITHUB_TOKEN=ghp_abc gh pr list')
  const log = buildLog(newTranscript(), [sub('x', t)])
  assert.equal(log.some((e) => e.text.includes('ghp_abc')), false)
  assert.ok(log.some((e) => e.text === 'Bash → GITHUB_TOKEN=••• gh pr list'))
})

test('entries from several agents are merged by time', () => {
  const a = newTranscript()
  const b = newTranscript()
  call(a, 'c1', 10, 'a1')
  call(b, 'c1', 11, 'b1')
  call(a, 'c2', 12, 'a2')
  const log = buildLog(newTranscript(), [sub('A', a), sub('B', b)]).filter((e) => e.kind === 'call')
  assert.deepEqual(log.map((e) => e.who), ['A', 'B', 'A'])
})

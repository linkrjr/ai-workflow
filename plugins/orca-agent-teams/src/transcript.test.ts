import { assert, test } from 'orca/testing'
import { cost, currentCall, feed, newTranscript } from './transcript'

let n = 0
const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString()
const usage = (i: number, o: number, r: number, w: number) => ({
  input_tokens: i,
  output_tokens: o,
  cache_read_input_tokens: r,
  cache_creation_input_tokens: w
})
const assistant = (
  id: string,
  content: unknown[],
  extra: { model?: string; u?: ReturnType<typeof usage>; stop?: string; effort?: string; s?: number } = {}
) => ({
  type: 'assistant',
  uuid: `u${n++}`,
  timestamp: at(extra.s ?? 1),
  effort: extra.effort ?? 'medium',
  message: {
    id,
    model: extra.model ?? 'claude-sonnet-5-5',
    role: 'assistant',
    content,
    stop_reason: extra.stop ?? 'tool_use',
    usage: extra.u ?? usage(10, 20, 100, 5)
  }
})
const toolUse = (id: string, name: string, input: Record<string, unknown>) => ({ type: 'tool_use', id, name, input })
const result = (id: string, isError = false, s = 2) => ({
  type: 'user',
  timestamp: at(s),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: isError }] }
})

test('AC13: tokens by kind are summed once per message, however many rows carry its usage', () => {
  const t = newTranscript()
  // One API message written as three rows (thinking, two tool calls) repeats the same usage.
  feed(t, assistant('m1', [{ type: 'thinking' }], { u: usage(2, 465, 24457, 7000) }))
  feed(t, assistant('m1', [toolUse('c1', 'Bash', { command: 'ls' })], { u: usage(2, 465, 24457, 7000) }))
  feed(t, assistant('m1', [toolUse('c2', 'Bash', { command: 'pwd' })], { u: usage(2, 465, 24457, 7000) }))
  feed(t, assistant('m2', [{ type: 'text', text: 'done' }], { u: usage(3, 35, 100, 0), stop: 'end_turn' }))
  assert.deepEqual(t.tokens, [5, 500, 24557, 7000])
  assert.equal(t.steps, 2)
})

test('a later row of the same message with larger usage only adds the difference', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [{ type: 'text' }], { u: usage(2, 10, 100, 0) }))
  feed(t, assistant('m1', [{ type: 'text' }], { u: usage(2, 40, 100, 0) }))
  assert.deepEqual(t.tokens, [2, 40, 100, 0])
  assert.equal(t.steps, 1)
})

test('AC13: cost per model from the pane price table; an unknown model costs $0', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [], { model: 'claude-sonnet-5-5', u: usage(1_000_000, 1_000_000, 0, 0) }))
  feed(t, assistant('m2', [], { model: 'claude-opus-5-5', u: usage(1_000_000, 0, 0, 0) }))
  feed(t, assistant('m3', [], { model: 'mystery-model', u: usage(9_000_000, 9_000_000, 0, 0) }))
  assert.equal(cost(t), 12 + 4)
  assert.equal(t.model, 'MYSTERY MODEL')
})

test('keeps the latest model and effort, and the first and last time', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [], { model: 'claude-opus-5-5', effort: 'high', s: 5 }))
  feed(t, assistant('m2', [], { model: 'claude-opus-5-5[1m]', effort: 'low', s: 9 }))
  assert.equal(t.model, 'OPUS 5.5')
  assert.equal(t.effort, 'low')
  assert.equal(t.firstAt, Date.parse(at(5)))
  assert.equal(t.lastAt, Date.parse(at(9)))
})

test('ignores synthetic assistant rows', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [], { model: '<synthetic>', u: usage(0, 0, 0, 0) }))
  assert.equal(t.steps, 0)
  assert.equal(t.model, null)
})

test('tracks tool calls and their results; the current call is the newest without a result', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [toolUse('c1', 'Read', { file_path: '/a/b/c.ts' }), toolUse('c2', 'Bash', { command: 'npm test' })]))
  assert.equal(currentCall(t)?.label, 'Bash → npm test')
  feed(t, result('c2'))
  assert.equal(currentCall(t)?.label, 'Read → b/c.ts')
  feed(t, result('c1', true))
  assert.equal(currentCall(t), null)
  assert.equal(t.results.c1?.isError, true)
  assert.equal(t.results.c2?.isError, false)
})

test('AC16: call labels have secrets masked', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [toolUse('c1', 'Bash', { command: 'API_TOKEN=abc curl x' })]))
  assert.equal(currentCall(t)?.label, 'Bash → API_TOKEN=••• curl x')
})

test('keeps the input of task and agent calls, and nothing else', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [toolUse('c1', 'TaskCreate', { description: 'Engineer: eng\nbuild' }), toolUse('c2', 'Write', { content: 'big' })]))
  assert.deepEqual(t.taskCalls.map((c) => [c.tool, c.input]), [['TaskCreate', { description: 'Engineer: eng\nbuild' }]])
  assert.equal(t.calls.length, 2)
  assert.equal('input' in (t.calls[1] as object), false)
})

const prompt = (content: unknown, s: number, extra: Record<string, unknown> = {}) => ({
  type: 'user',
  timestamp: at(s),
  message: { role: 'user', content },
  ...extra
})

test('AC5: the current task starts at the person\'s latest prompt', () => {
  const t = newTranscript()
  feed(t, prompt('first', 10))
  feed(t, assistant('m1', [toolUse('c1', 'Bash', { command: 'ls' })], { s: 11 }))
  feed(t, result('c1', false, 12))
  assert.equal(t.promptAt, Date.parse(at(10)))
  feed(t, prompt([{ type: 'text', text: 'second' }], 20))
  assert.equal(t.promptAt, Date.parse(at(20)))
})

test('AC5: tool results, meta rows and engine-tagged messages do not start a task', () => {
  const t = newTranscript()
  feed(t, prompt('real', 10))
  feed(t, result('c1', false, 12))
  feed(t, prompt('caveat', 13, { isMeta: true }))
  feed(t, prompt('<task-notification>done</task-notification>', 14))
  feed(t, prompt('<teammate-message teammate_id="x">hi</teammate-message>', 15))
  assert.equal(t.promptAt, Date.parse(at(10)))
})

test('an API error row marks the agent failed until it answers again', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [toolUse('c1', 'Bash', { command: 'ls' })]))
  assert.equal(t.failed, false)
  feed(t, { ...assistant('m2', [], { model: '<synthetic>' }), isApiErrorMessage: true })
  assert.equal(t.failed, true)
  feed(t, assistant('m3', [], { stop: 'end_turn' }))
  assert.equal(t.failed, false)
})

test('a refusal stop is a failure', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [], { stop: 'refusal' }))
  assert.equal(t.failed, true)
})

test('an interrupted turn is recorded', () => {
  const t = newTranscript()
  feed(t, assistant('m1', [toolUse('c1', 'Bash', { command: 'sleep 9' })]))
  feed(t, prompt([{ type: 'text', text: '[Request interrupted by user for tool use]' }], 5))
  assert.equal(t.interrupted, true)
  feed(t, assistant('m2', [], { s: 6 }))
  assert.equal(t.interrupted, false)
})

test('a user text row and unknown row types change nothing', () => {
  const t = newTranscript()
  feed(t, { type: 'user', timestamp: at(1), message: { role: 'user', content: 'hello' } })
  feed(t, { type: 'attachment', timestamp: at(2) })
  feed(t, { type: 'permission-mode', permissionMode: 'auto' })
  assert.equal(t.steps, 0)
  assert.equal(t.calls.length, 0)
})

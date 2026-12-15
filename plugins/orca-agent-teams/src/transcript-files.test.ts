import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { configRoots, findTranscript, listSubagents, TranscriptReader } from './transcript-files'

const sandbox = (): string => mkdtempSync(join(tmpdir(), 'agent-teams-'))
const row = (id: string, out: number) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: '2026-01-01T00:00:00Z',
    message: { id, model: 'claude-sonnet-5-5', content: [], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: out } }
  }) + '\n'

test('AC12: configRoots lists ~/.claude/projects, every ~/.claude/*/projects and each CLAUDE_CONFIG_DIR seen', () => {
  const home = sandbox()
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true })
  mkdirSync(join(home, '.claude', 'personal', 'projects'), { recursive: true })
  mkdirSync(join(home, '.claude', 'work', 'projects'), { recursive: true })
  mkdirSync(join(home, '.claude', 'state'), { recursive: true }) // no projects folder inside
  writeFileSync(join(home, '.claude', 'settings.json'), '{}') // a file, not a folder
  const roots = configRoots(home, ['/custom/claude', '/custom/claude/'])
  assert.deepEqual(roots, [
    join(home, '.claude', 'projects'),
    join(home, '.claude', 'personal', 'projects'),
    join(home, '.claude', 'work', 'projects'),
    '/custom/claude/projects'
  ])
  rmSync(home, { recursive: true, force: true })
})

test('configRoots tolerates a missing ~/.claude', () => {
  const home = sandbox()
  assert.deepEqual(configRoots(home, []), [])
  rmSync(home, { recursive: true, force: true })
})

test('AC12: findTranscript finds a session by id under any root and any project folder', () => {
  const a = sandbox()
  const b = sandbox()
  mkdirSync(join(a, '-Users-x-proj'), { recursive: true })
  mkdirSync(join(b, '-Users-y-other'), { recursive: true })
  writeFileSync(join(b, '-Users-y-other', 'sess-2.jsonl'), '')
  assert.equal(findTranscript('sess-2', [a, b]), join(b, '-Users-y-other', 'sess-2.jsonl'))
  assert.equal(findTranscript('sess-1', [a, b]), null)
  assert.equal(findTranscript('sess-2', ['/does/not/exist']), null)
  rmSync(a, { recursive: true, force: true })
  rmSync(b, { recursive: true, force: true })
})

test('findTranscript refuses a session id that is a path', () => {
  const a = sandbox()
  mkdirSync(join(a, 'p'), { recursive: true })
  writeFileSync(join(a, 'p', 'secret.jsonl'), '')
  assert.equal(findTranscript('../p/secret', [a]), null)
  assert.equal(findTranscript('', [a]), null)
  rmSync(a, { recursive: true, force: true })
})

test('AC7: lists a session\'s subagent transcripts with their meta, and nothing before they exist', () => {
  const dir = sandbox()
  const lead = join(dir, 'proj', 'sess-1.jsonl')
  mkdirSync(join(dir, 'proj'), { recursive: true })
  writeFileSync(lead, '')
  assert.deepEqual(listSubagents(lead), [])
  mkdirSync(join(dir, 'proj', 'sess-1', 'subagents'), { recursive: true })
  writeFileSync(join(dir, 'proj', 'sess-1', 'subagents', 'agent-aeng-abc.jsonl'), '')
  writeFileSync(join(dir, 'proj', 'sess-1', 'subagents', 'agent-aeng-abc.meta.json'), '{"name":"eng","agentType":"eng","spawnDepth":0}')
  writeFileSync(join(dir, 'proj', 'sess-1', 'subagents', 'agent-bad-1.jsonl'), '')
  writeFileSync(join(dir, 'proj', 'sess-1', 'subagents', 'agent-bad-1.meta.json'), 'not json')
  writeFileSync(join(dir, 'proj', 'sess-1', 'subagents', 'notes.txt'), '')
  const found = listSubagents(lead)
  assert.deepEqual(found.map((s) => s.id), ['aeng-abc', 'bad-1'])
  assert.deepEqual(found.find((s) => s.id === 'aeng-abc')?.meta, { name: 'eng', agentType: 'eng', spawnDepth: 0 })
  assert.deepEqual(found.find((s) => s.id === 'bad-1')?.meta, {})
  rmSync(dir, { recursive: true, force: true })
})

test('the reader reads only what was appended since the last poll', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  writeFileSync(file, row('m1', 5))
  const reader = new TranscriptReader(file)
  assert.equal(reader.poll().steps, 1)
  appendFileSync(file, row('m2', 7))
  const t = reader.poll()
  assert.equal(t.steps, 2)
  assert.deepEqual(t.tokens, [2, 12, 0, 0])
  assert.equal(reader.poll().steps, 2) // nothing new
  rmSync(dir, { recursive: true, force: true })
})

test('the reader waits for a half-written last line', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  const full = row('m1', 5)
  writeFileSync(file, full.slice(0, 40))
  const reader = new TranscriptReader(file)
  assert.equal(reader.poll().steps, 0)
  appendFileSync(file, full.slice(40))
  assert.equal(reader.poll().steps, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('the reader handles multi-byte characters split across reads', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  const text = JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { content: 'ação •••' } }) + '\n'
  writeFileSync(file, text.slice(0, 70))
  const reader = new TranscriptReader(file)
  reader.poll()
  appendFileSync(file, text.slice(70) + row('m1', 1))
  assert.equal(reader.poll().steps, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('AC11: an unparsable row is an error, and the reader recovers once the file is fixed', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  writeFileSync(file, row('m1', 5) + '{"type": "assistant", broken\n')
  const reader = new TranscriptReader(file)
  assert.throws(() => reader.poll(), /parse/i)
  assert.throws(() => reader.poll(), /parse/i)
  writeFileSync(file, row('m1', 5) + row('m2', 6))
  assert.equal(reader.poll().steps, 2)
  rmSync(dir, { recursive: true, force: true })
})

test('AC11: a file that cannot be read is an error', () => {
  const reader = new TranscriptReader('/does/not/exist.jsonl')
  assert.throws(() => reader.poll(), /read/i)
})

test('a transcript rewritten shorter is read again from the start', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  writeFileSync(file, row('m1', 5) + row('m2', 5))
  const reader = new TranscriptReader(file)
  assert.equal(reader.poll().steps, 2)
  writeFileSync(file, row('m9', 1))
  assert.equal(reader.poll().steps, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('skips the large api-request rows without parsing them', () => {
  const dir = sandbox()
  const file = join(dir, 's.jsonl')
  writeFileSync(file, '{"type":"api-request-blob", not json at all\n' + row('m1', 5))
  const reader = new TranscriptReader(file)
  assert.equal(reader.poll().steps, 1)
  rmSync(dir, { recursive: true, force: true })
})

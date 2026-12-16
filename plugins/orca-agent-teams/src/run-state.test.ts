import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { readRunMode } from './run-state'

const workspace = () => mkdtempSync(join(tmpdir(), 'agent-teams-ws-'))
const state = (ws: string, run: string, text: string) => {
  mkdirSync(join(ws, 'tmp', 'team', run), { recursive: true })
  writeFileSync(join(ws, 'tmp', 'team', run, 'state.md'), text)
}

test('AC17: no tmp/team means no run mode', () => {
  const ws = workspace()
  assert.equal(readRunMode(ws), null)
  mkdirSync(join(ws, 'tmp', 'team', 'empty-run'), { recursive: true })
  assert.equal(readRunMode(ws), null)
  rmSync(ws, { recursive: true, force: true })
})

test('AC17: "Mode: team" is team mode, "Mode: team, fallback" is fallback mode, no Mode line is the per-task flow', () => {
  const ws = workspace()
  state(ws, 'a', '# Run\nMode: team\nSpec: x\n')
  assert.equal(readRunMode(ws), 'team mode')
  state(ws, 'a', '# Run\nMode: team, fallback\n')
  assert.equal(readRunMode(ws), 'fallback mode')
  state(ws, 'a', '# Run\nSpec: x\n')
  assert.equal(readRunMode(ws), 'per-task flow')
  rmSync(ws, { recursive: true, force: true })
})

test('AC17: the newest state.md wins when several runs left one', async () => {
  const ws = workspace()
  state(ws, 'old', 'Mode: team\n')
  await new Promise((r) => setTimeout(r, 20))
  state(ws, 'new', 'Mode: team, fallback\n')
  assert.equal(readRunMode(ws), 'fallback mode')
  rmSync(ws, { recursive: true, force: true })
})

test('a path that does not exist, or is empty, has no run mode', () => {
  assert.equal(readRunMode('/does/not/exist'), null)
  assert.equal(readRunMode(''), null)
})

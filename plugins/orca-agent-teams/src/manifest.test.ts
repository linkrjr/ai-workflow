// The manifest is part of the behaviour: the panel, the two settings and what the plugin may do.
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'

type Manifest = {
  contributes: {
    panels: { title: string; ui: string }[]
    settings: { key: string; title: string; type: string; default: unknown }[]
    statusBarItems: { id: string; command: string; tooltip: string }[]
    commands: { id: string; action?: string }[]
  }
  capabilities: { kind: string }[]
}
const manifest: Manifest = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))

test('AC1: contributes an "Agent teams" components panel', () => {
  assert.deepEqual(
    manifest.contributes.panels.map((p) => [p.title, p.ui]),
    [['Agent teams', 'components']]
  )
})

test('AC33: two boolean settings, "Icons On" and "Log On", both on by default', () => {
  assert.deepEqual(
    manifest.contributes.settings.map((s) => [s.title, s.type, s.default]),
    [
      ['Icons On', 'boolean', true],
      ['Log On', 'boolean', true]
    ]
  )
})

test('declares the status bar item the worker updates', () => {
  assert.deepEqual(manifest.contributes.statusBarItems.map((s) => s.id), ['running'])
})

test('AC32: clicking the status bar item runs Orca\'s right sidebar action, and the tooltip names the tab to pick', () => {
  const item = manifest.contributes.statusBarItems[0]!
  const command = manifest.contributes.commands.find((c) => c.id === item.command)
  assert.equal(command?.action, 'sidebar.right.toggle')
  assert.ok(item.tooltip.includes('Agent teams tab'))
})

test('AC37: asks only for read access, its own storage and settings, and terminal focus (workspace:write)', () => {
  const kinds = manifest.capabilities.map((c) => c.kind).sort()
  assert.deepEqual(kinds, ['agent:read', 'settings:own', 'storage:own', 'workspace:read', 'workspace:write'])
})

import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { agentIcon, TEAM_ICON } from './icons'

test('AC19: ai-workflow agents have their own icon, taken from the type', () => {
  assert.equal(agentIcon('ai-workflow:designer'), 'assets/icons/designer.png')
  assert.equal(agentIcon('ai-workflow:code-reviewer'), 'assets/icons/code-reviewer.png')
  assert.equal(agentIcon('ai-workflow:qa-tester'), 'assets/icons/qa-tester.png')
  assert.equal(agentIcon('ai-workflow:frontend-engineer'), 'assets/icons/frontend-engineer.png')
  assert.equal(agentIcon('ai-workflow:ticket-reviewer'), 'assets/icons/ticket-reviewer.png')
  assert.equal(agentIcon('ai-workflow:writer'), 'assets/icons/writer.png')
})

test('AC19: the fullstack engineer uses the backend icon, as in the pane', () => {
  assert.equal(agentIcon('ai-workflow:fullstack-engineer'), 'assets/icons/backend-engineer.png')
  assert.equal(agentIcon('ai-workflow:backend-engineer'), 'assets/icons/backend-engineer.png')
})

test('AC19: agents from other plugins, and unknown ai-workflow ones, show no icon', () => {
  assert.equal(agentIcon('other-plugin:designer'), undefined)
  assert.equal(agentIcon('designer'), undefined)
  assert.equal(agentIcon('general-purpose'), undefined)
  assert.equal(agentIcon('ai-workflow:unknown-thing'), undefined)
  assert.equal(agentIcon('ai-workflow:'), undefined)
})

test('every icon file the plugin names is shipped in assets/icons', () => {
  for (const type of ['designer', 'code-reviewer', 'qa-tester', 'frontend-engineer', 'backend-engineer', 'ticket-reviewer', 'writer']) {
    const path = agentIcon(`ai-workflow:${type}`)!
    assert.ok(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').length > 0, path)
  }
  assert.ok(readFileSync(new URL(`../${TEAM_ICON}`, import.meta.url), 'utf8').length > 0)
})

// `orca plugin check` renders the panel once per scenario, each with the worker on a fresh
// host. Seed what the worker reads so check shows more than the first state.
import { defineCheck } from 'orca/testing'

const workspace = { workspaceId: 'ws-1', branch: 'main', displayName: 'Main', terminals: [] }

export default defineCheck({
  'no workspace': { results: { 'workspace.readContext': null, 'statusBar.update': { ok: true } } },
  'claude waiting for its transcript': {
    results: {
      'workspace.readContext': workspace,
      'agents.list': {
        agents: [
          { terminalId: 't1', title: 'Claude', agent: 'claude', state: 'working', stateStartedAt: 1, sessionId: 'no-such-session' }
        ]
      },
      'workspace.list': { workspaces: [], truncated: false },
      'statusBar.update': { ok: true }
    }
  },
  'no agents': {
    results: {
      'workspace.readContext': workspace,
      'agents.list': { agents: [] },
      'workspace.list': { workspaces: [], truncated: false },
      'statusBar.update': { ok: true }
    }
  }
})

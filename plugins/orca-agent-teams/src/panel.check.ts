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
  'a worker in another workspace': {
    results: {
      'workspace.readContext': workspace,
      'agents.list': (params?: { workspaceId?: string }) => ({
        agents: params?.workspaceId
          ? [{ terminalId: 't2', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 1, sessionId: null, task: { title: 'Fix the build' } }]
          : []
      }),
      'workspace.list': {
        workspaces: [
          { id: 'ws-1', kind: 'worktree', name: 'Main', projectId: 'p', project: 'P', path: '/a', branch: 'main', hostId: 'local' },
          { id: 'ws-2', kind: 'worktree', name: 'Sidecar', projectId: 'p', project: 'P', path: '/b', branch: 'side', hostId: 'local' }
        ],
        truncated: false
      },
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

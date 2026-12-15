// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export {}

/** One agent as `agents.list` reports it. */
export type OrcaAgent = {
  terminalId: string | null
  title: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  sessionId: string | null
  task: string | null
}

/** An agent running in another workspace of the focused workspace's project. */
export type WorkerAgent = OrcaAgent & { workspaceId: string; workspaceName: string }

export type Settings = { icons: boolean; log: boolean }

/** Everything the panel draws, rebuilt by the worker every 2 seconds and on Orca's events. */
export type Snapshot = {
  /** The focused workspace; null when none is focused. */
  workspace: { id: string | null; name: string; branch: string } | null
  settings: Settings
  /** Agents in the focused workspace. */
  agents: OrcaAgent[]
  /** Agents in the project's other workspaces. */
  workers: WorkerAgent[]
  /** Set when Orca's agent list could not be read; `at` of the last good data is `staleSince`. */
  error: { code: string; message: string } | null
  staleSince: number | null
}

declare module 'orca' {
  interface PluginRequests {
    /** Rebuilds the snapshot now and answers it. */
    'snapshot.get': { output: Snapshot }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel when the snapshot changed. */
    'snapshot.changed': Snapshot
  }
}

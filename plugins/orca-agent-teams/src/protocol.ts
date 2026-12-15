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

/** What a Claude lead's transcript says. */
export type LeadView = {
  /** Short model name such as "OPUS 5.5". */
  model: string | null
  effort: string | null
  steps: number
  /** [in, out, cache read, cache write] */
  tokens: [number, number, number, number]
  /** Dollars, from the same price table as the Claude Code pane. */
  cost: number
  /** The tool call running now, secrets masked. */
  current: { label: string; at: number } | null
}

export type TranscriptView =
  | { status: 'waiting' }
  | { status: 'error'; message: string }
  | { status: 'ok'; lead: LeadView }

/** One Claude terminal of the focused workspace. */
export type SessionView = {
  terminalId: string | null
  title: string | null
  sessionId: string | null
  state: OrcaAgent['state']
  stateStartedAt: number
  transcript: TranscriptView
}

/** Everything the panel draws, rebuilt by the worker every 2 seconds and on Orca's events. */
export type Snapshot = {
  /** The focused workspace; null when none is focused. */
  workspace: { id: string | null; name: string; branch: string } | null
  settings: Settings
  /** Agents in the focused workspace. */
  agents: OrcaAgent[]
  /** One per Claude agent in `agents`. */
  sessions: SessionView[]
  /** Agents in the project's other workspaces. */
  workers: WorkerAgent[]
  /** Set when Orca's agent list could not be read; `staleSince` is when the data went stale. */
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

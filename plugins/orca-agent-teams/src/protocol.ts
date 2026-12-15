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
  tokens: Tokens4
  /** Dollars, from the same price table as the Claude Code pane. */
  cost: number
  /** The tool call running now, secrets masked. */
  current: { label: string; at: number } | null
  /** When the person's latest prompt started the current task. */
  taskStartedAt: number | null
  /** The newest row of the transcript. */
  lastAt: number | null
}

export type Tokens4 = [number, number, number, number]

/** An in-process subagent of a lead. */
export type SubagentView = {
  id: string
  name: string
  type: string
  status: 'running' | 'completed' | 'failed' | 'killed'
  model: string | null
  effort: string | null
  steps: number
  tokens: Tokens4
  cost: number
  current: { label: string; at: number } | null
  /** First row of its transcript, null until it has one. */
  spawnedAt: number | null
  /** Last row of its transcript once it is no longer running. */
  endedAt: number | null
  /** The newest row of its transcript. */
  lastAt: number | null
  /** Set when its transcript can't be read. */
  error: string | null
  /** Team mode: tasks it marked completed vs tasks the lead created for it; null when none planned. */
  tasks: { done: number; planned: number } | null
}

/** One line of the session log. */
export type LogEntry = {
  at: number
  /** "Lead" or the subagent's name, shortened. */
  who: string
  kind: 'spawned' | 'call' | 'done' | 'failed' | 'killed'
  text: string
  isError: boolean
}

export type TranscriptView =
  | { status: 'waiting' }
  | { status: 'error'; message: string }
  | {
      status: 'ok'
      lead: LeadView
      /** In spawn order, finished ones included. */
      subagents: SubagentView[]
      /** Across the lead and its subagents. */
      total: { tokens: Tokens4; cost: number }
      /** The last 10 events of the lead and its subagents, oldest first. */
      log: LogEntry[]
    }

/** One Claude terminal of the focused workspace. */
export type SessionView = {
  terminalId: string | null
  title: string | null
  sessionId: string | null
  state: OrcaAgent['state']
  stateStartedAt: number
  /** The newest of the transcripts' last rows and Orca's last state change. */
  lastActiveAt: number
  transcript: TranscriptView
}

/** Everything the panel draws, rebuilt by the worker every second and on Orca's events. */
export type Snapshot = {
  /** The focused workspace; null when none is focused. */
  workspace: { id: string | null; name: string; branch: string; path: string | null } | null
  /** What /orchestrator left in the workspace's tmp/team, if anything. */
  runMode: 'team mode' | 'fallback mode' | 'per-task flow' | null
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

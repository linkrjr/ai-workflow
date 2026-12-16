// Reads what Orca knows: the focused workspace, its agents, and the agents of the project's
// other workspaces. Read-only: it only calls list and read methods.
import type { HostApi } from 'orca/host'
import type { OrcaAgent, Settings, Snapshot, WorkerAgent } from './protocol'

type Host = HostApi<'worker'>
type RawAgent = {
  terminalId: string | null
  title: string | null
  agent: string | null
  state: OrcaAgent['state']
  stateStartedAt: number
  sessionId?: string | null
  task?: { title: string } | null
}

export const DEFAULT_SETTINGS: Settings = { icons: true, log: true }

/** Both toggles are on unless the person turned them off. */
export function readSettings(raw: Record<string, unknown>): Settings {
  return { icons: raw.iconsOn !== false, log: raw.logOn !== false }
}

/** Orca names each agent kind; Claude's is "claude". */
export const isClaude = (agent: { agent: string | null }): boolean => /claude/i.test(agent.agent ?? '')

export function toAgent(raw: RawAgent): OrcaAgent {
  return {
    terminalId: raw.terminalId ?? null,
    title: raw.title ?? null,
    agent: raw.agent ?? null,
    state: raw.state,
    stateStartedAt: raw.stateStartedAt,
    sessionId: raw.sessionId ?? null,
    task: raw.task?.title ?? null
  }
}

export function emptySnapshot(settings: Settings): Snapshot {
  return {
    workspace: null,
    runMode: null,
    settings,
    agents: [],
    otherAgents: [],
    sessions: [],
    workers: [],
    finishedWorkers: [],
    error: null,
    staleSince: null
  }
}

type ListedWorkspace = {
  id: string
  name: string
  path: string
  project?: string | null
  projectId?: string | null
  branch: string | null
}

/** The focused workspace's row in `workspace.list`: by id, else by name and branch. */
export function findFocused(
  list: ListedWorkspace[],
  ctx: { workspaceId?: string; displayName: string; branch: string }
): ListedWorkspace | undefined {
  return (
    (ctx.workspaceId ? list.find((w) => w.id === ctx.workspaceId) : undefined) ??
    list.find((w) => w.name === ctx.displayName && w.branch === ctx.branch)
  )
}

/** Workspaces of the focused one's project, the focused one left out. */
export function siblingsOf(list: ListedWorkspace[], focused: ListedWorkspace): ListedWorkspace[] {
  const sameProject = (w: ListedWorkspace): boolean =>
    focused.projectId ? w.projectId === focused.projectId : !!focused.project && w.project === focused.project
  return list.filter((w) => w.id !== focused.id && sameProject(w))
}

/** Identity of a worker while Orca lists it: its terminal, else its session, else its title. */
export const workerKey = (workspaceId: string, a: OrcaAgent): string =>
  `${workspaceId}|${a.terminalId ?? (a.sessionId ? `s:${a.sessionId}` : `${a.agent ?? ''}:${a.title ?? ''}`)}`

export type OrcaRead = {
  snapshot: Snapshot
  /** Workspaces whose agents could not be read this time; their workers are unknown, not gone. */
  unread: ReadonlySet<string>
}

/** Rebuilds the snapshot from Orca. Rejects when the focused workspace's agents can't be read. */
export async function readOrcaState(host: Host, settings: Settings): Promise<OrcaRead> {
  const ctx = await host.call('workspace.readContext')
  if (!ctx) return { snapshot: emptySnapshot(settings), unread: new Set() }

  const agents = (await host.call('agents.list')).agents.map(toAgent)
  const { workspaces } = await host.call('workspace.list')
  const focused = findFocused(workspaces, ctx)

  const workers: WorkerAgent[] = []
  const unread = new Set<string>()
  if (focused) {
    const rows = await Promise.all(
      siblingsOf(workspaces, focused).map(async (w) => {
        try {
          const found = (await host.call('agents.list', { workspaceId: w.id })).agents
          return found.map((a): WorkerAgent => {
            const agent = toAgent(a)
            return { ...agent, key: workerKey(w.id, agent), workspaceId: w.id, workspaceName: w.name, transcript: null }
          })
        } catch {
          // Removed since workspace.list, or Orca did not answer: do not call its workers gone.
          unread.add(w.id)
          return []
        }
      })
    )
    for (const r of rows) workers.push(...r)
  }

  const snapshot: Snapshot = {
    workspace: {
      id: focused?.id ?? ctx.workspaceId ?? null,
      name: ctx.displayName,
      branch: ctx.branch,
      path: focused?.path ?? null,
      projectId: focused ? (focused.projectId ?? focused.project ?? null) : null
    },
    runMode: null,
    settings,
    agents,
    otherAgents: agents.filter((a) => !isClaude(a)),
    sessions: [],
    workers,
    finishedWorkers: [],
    error: null,
    staleSince: null
  }
  return { snapshot, unread }
}

// Keeps track of the project's workers between refreshes, so a worker Orca stops listing leaves
// a finished row behind. In memory only: a restart (or "Clear finished") removes the rows.
import type { FinishedWorker, OrcaAgent, WorkerAgent } from './protocol'

export type Outcome = FinishedWorker['outcome']

const FINISHED_LIMIT = 50

/**
 * Orca's outcome as a row shows it. When Orca gave none we can use: a worker that ended in the
 * `done` state succeeded, one that vanished while working or waiting was cancelled.
 */
export function mapOutcome(raw: string | undefined, lastState: OrcaAgent['state']): Outcome {
  if (raw === 'success') return 'success'
  if (raw === 'failure') return 'failure'
  if (raw === 'cancellation' || raw === 'interruption') return 'cancelled'
  return lastState === 'done' ? 'success' : 'cancelled'
}

type Seen = { worker: WorkerAgent; firstSeenAt: number }

export class WorkerTracker {
  private projectId: string | null = null
  private running = new Map<string, Seen>()
  private done = new Map<string, FinishedWorker[]>()

  /** Folds one refresh in: what is listed now, and what has just disappeared. */
  update(i: {
    projectId: string | null
    /** The focused workspace: a worker of it that was listed before has become a session. */
    focusedId: string | null
    workers: readonly WorkerAgent[]
    /** Workspaces whose agents could not be read: their workers are unknown, not gone. */
    unread: ReadonlySet<string>
    now: number
    /** Orca's reported outcome for a worker, when an event gave one. */
    outcomeOf: (w: WorkerAgent) => string | undefined
  }): void {
    if (i.projectId !== this.projectId) {
      this.projectId = i.projectId
      this.running.clear()
    }
    if (i.projectId === null) return
    const now = new Set(i.workers.map((w) => w.key))
    for (const [key, seen] of [...this.running]) {
      if (now.has(key)) continue
      const w = seen.worker
      if (w.workspaceId === i.focusedId) this.running.delete(key)
      else if (!i.unread.has(w.workspaceId)) {
        this.running.delete(key)
        this.finish(i.projectId, seen, i.now, i.outcomeOf(w))
      }
    }
    for (const w of i.workers) {
      this.running.set(w.key, { worker: w, firstSeenAt: this.running.get(w.key)?.firstSeenAt ?? i.now })
    }
  }

  private finish(projectId: string, seen: Seen, now: number, raw: string | undefined): void {
    const w = seen.worker
    const t = w.transcript?.status === 'ok' ? w.transcript : null
    const row: FinishedWorker = {
      key: w.key,
      agent: w.agent,
      workspaceName: w.workspaceName,
      task: w.task,
      state: w.state,
      outcome: mapOutcome(raw, w.state),
      startedAt: t?.lead.startedAt ?? seen.firstSeenAt,
      endedAt: t?.lead.lastAt ?? now,
      model: t?.lead.model ?? null,
      tokens: t ? t.total.tokens : null,
      cost: t ? t.total.cost : null
    }
    this.done.set(projectId, [row, ...(this.done.get(projectId) ?? [])].slice(0, FINISHED_LIMIT))
  }

  /** The project's finished workers, newest first. */
  finished(projectId: string | null): FinishedWorker[] {
    return projectId === null ? [] : [...(this.done.get(projectId) ?? [])]
  }

  clear(projectId: string | null): void {
    if (projectId !== null) this.done.delete(projectId)
  }
}

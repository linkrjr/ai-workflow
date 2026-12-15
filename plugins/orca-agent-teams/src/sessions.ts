// One transcript reader per Claude session (and per subagent of it), and what the panel shows.
import { emptyTokens } from './format'
import { buildLog } from './log'
import { whoNeedsYou } from './needs'
import { plannedByEngineer, tasksDone } from './tasks'
import { cost, currentCall, newTranscript, type TranscriptState } from './transcript'
import {
  findTranscript,
  listSubagents,
  TranscriptError,
  TranscriptReader,
  type SubagentMeta
} from './transcript-files'
import type { LeadView, OrcaAgent, SessionView, SubagentView, Tokens4, TranscriptView } from './protocol'

type Subs = Map<string, { reader: TranscriptReader; meta: SubagentMeta }>
type Entry = { reader: TranscriptReader; subs: Subs }

const current = (t: TranscriptState): { label: string; at: number } | null => {
  const c = currentCall(t)
  return c ? { label: c.label, at: c.at } : null
}

export function leadView(t: TranscriptState): LeadView {
  return {
    model: t.model,
    effort: t.effort,
    steps: t.steps,
    tokens: [...t.tokens],
    cost: cost(t),
    current: current(t),
    taskStartedAt: t.promptAt,
    lastAt: t.lastAt,
    startedAt: t.firstAt
  }
}

/** Whether the lead stopped this subagent (TaskStop with its name or id, answered without error). */
function isStopped(lead: TranscriptState, id: string, name: string): boolean {
  return lead.taskCalls.some(
    (c) =>
      c.tool === 'TaskStop' &&
      (c.input?.task_id === name || c.input?.task_id === id) &&
      lead.results[c.id]?.isError === false
  )
}

/** running until the agent answered; failed on an API error or refusal; killed when stopped. */
export function subagentStatus(t: TranscriptState, stopped: boolean): SubagentView['status'] {
  if (stopped || t.interrupted) return 'killed'
  if (t.failed) return 'failed'
  if (t.lastStop === 'end_turn' && !currentCall(t)) return 'completed'
  return 'running'
}

/** `planned` is the lead's task count per engineer name (team mode); an agent it names a task for gets task counts. */
export function subagentView(
  id: string,
  meta: SubagentMeta,
  t: TranscriptState,
  stopped: boolean,
  planned: Record<string, number> = {}
): SubagentView {
  const status = subagentStatus(t, stopped)
  const name = meta.name || meta.description || meta.agentType || id
  return {
    id,
    name,
    tasks: planned[name] === undefined ? null : { done: tasksDone(t), planned: planned[name] },
    type: meta.spawnedAgentType || meta.customAgentType || meta.agentType || 'agent',
    status,
    model: t.model,
    effort: t.effort,
    steps: t.steps,
    tokens: [...t.tokens],
    cost: cost(t),
    current: status === 'running' ? current(t) : null,
    spawnedAt: t.firstAt,
    endedAt: status === 'running' ? null : t.lastAt,
    lastAt: t.lastAt,
    error: null
  }
}

const sum = (a: Tokens4, b: readonly number[]): Tokens4 => a.map((n, i) => n + (b[i] ?? 0)) as Tokens4

export class Sessions {
  private entries = new Map<string, Entry>()

  /** `roots` is asked again on every search, so a CLAUDE_CONFIG_DIR seen later is found too. */
  constructor(private roots: () => string[]) {}

  /** What the transcript of `sessionId` shows now: waiting, an error, or the lead and its subagents. */
  transcript(sessionId: string | null): TranscriptView {
    if (!sessionId) return { status: 'waiting' }
    let entry = this.entries.get(sessionId)
    if (!entry) {
      const path = findTranscript(sessionId, this.roots())
      if (!path) return { status: 'waiting' }
      entry = { reader: new TranscriptReader(path), subs: new Map() }
      this.entries.set(sessionId, entry)
    }
    try {
      const lead = entry.reader.poll()
      const sources = this.subagents(entry, lead)
      const subagents = sources.map((s) => s.view)
      const total = subagents.reduce(
        (acc, s) => ({ tokens: sum(acc.tokens, s.tokens), cost: acc.cost + s.cost }),
        { tokens: sum(emptyTokens(), lead.tokens), cost: cost(lead) }
      )
      return { status: 'ok', lead: leadView(lead), subagents, total, log: buildLog(lead, sources) }
    } catch (error) {
      // Start from a fresh search next time: the file may be gone, or moved.
      this.entries.delete(sessionId)
      const message = error instanceof TranscriptError ? error.message : `Can't read the transcript: ${String(error)}`
      return { status: 'error', message }
    }
  }

  /** Every in-process subagent the lead has spawned, in spawn order. One unreadable one is its own error. */
  private subagents(entry: Entry, lead: TranscriptState): { view: SubagentView; t: TranscriptState }[] {
    const found = listSubagents(entry.reader.path).filter((s) => !(Number(s.meta.spawnDepth) > 0))
    for (const gone of [...entry.subs.keys()]) if (!found.some((s) => s.id === gone)) entry.subs.delete(gone)
    const planned = plannedByEngineer(lead)
    const views = found.map((s) => {
      let sub = entry.subs.get(s.id)
      if (!sub) entry.subs.set(s.id, (sub = { reader: new TranscriptReader(s.file), meta: s.meta }))
      // The meta file may be written just after the transcript: keep looking until it has a name.
      if (!sub.meta.name && !sub.meta.agentType) sub.meta = s.meta
      try {
        const t = sub.reader.poll()
        const name = sub.meta.name || sub.meta.description || sub.meta.agentType || s.id
        return { view: subagentView(s.id, sub.meta, t, isStopped(lead, s.id, name), planned), t }
      } catch (error) {
        entry.subs.delete(s.id)
        const t = newTranscript()
        const failed = subagentView(s.id, sub.meta, t, false)
        return { view: { ...failed, status: 'failed' as const, error: error instanceof Error ? error.message : String(error) }, t }
      }
    })
    // Spawn order: the first row of each transcript; one with no row yet goes last.
    return views.sort(
      (a, b) => (a.view.spawnedAt ?? Infinity) - (b.view.spawnedAt ?? Infinity) || a.view.id.localeCompare(b.view.id)
    )
  }

  session(agent: OrcaAgent): SessionView {
    const transcript = this.transcript(agent.sessionId)
    const seen =
      transcript.status === 'ok'
        ? [transcript.lead.lastAt, ...transcript.subagents.map((s) => s.lastAt)]
        : []
    return {
      terminalId: agent.terminalId,
      title: agent.title,
      sessionId: agent.sessionId,
      state: agent.state,
      stateStartedAt: agent.stateStartedAt,
      lastActiveAt: Math.max(agent.stateStartedAt, ...seen.map((n) => n ?? 0)),
      needs:
        transcript.status === 'ok'
          ? whoNeedsYou(agent.state, transcript.lead.current, transcript.subagents)
          : whoNeedsYou(agent.state, null, []),
      transcript
    }
  }

  /** Forgets the sessions that are no longer listed. */
  keep(sessionIds: ReadonlySet<string>): void {
    for (const id of this.entries.keys()) if (!sessionIds.has(id)) this.entries.delete(id)
  }
}

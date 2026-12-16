// Who needs the person. Orca says a terminal's agent is `blocked` or `waiting`; for a Claude
// terminal the transcript says which of its agents (the lead or a subagent) holds the call that
// waits for an answer. The panel only points at the terminal: it never answers anything.
import type { OrcaAgent, Snapshot, SubagentView } from './protocol'

/** `blocked` and `waiting` both mean the agent needs a person; which one appears depends on the agent. */
export const isNeedsYou = (state: OrcaAgent['state']): boolean => state === 'blocked' || state === 'waiting'

type Call = { label: string; at: number } | null

/**
 * In a terminal Orca reports as needing the person: the agent with the newest tool call that has
 * no result yet (a permission prompt or a question holds exactly that), with that call. With none
 * known it is the lead, with no call.
 */
export function whoNeedsYou(
  state: OrcaAgent['state'],
  lead: Call,
  subagents: readonly Pick<SubagentView, 'id' | 'status' | 'current'>[]
): { target: string; call: string | null } | null {
  if (!isNeedsYou(state)) return null
  let best: { target: string; call: { label: string; at: number } } | null = lead ? { target: 'lead', call: lead } : null
  for (const s of subagents) {
    if (s.status === 'running' && s.current && (!best || s.current.at > best.call.at)) best = { target: s.id, call: s.current }
  }
  return best ? { target: best.target, call: best.call.label } : { target: 'lead', call: null }
}

/**
 * How many agents need the person: one per session that has someone, and each other agent of the
 * focused workspace and each worker that does. The status bar counts the same agents.
 */
export function countNeedsYou(s: Pick<Snapshot, 'sessions' | 'workers' | 'otherAgents'>): number {
  return (
    s.sessions.filter((x) => x.needs).length +
    s.otherAgents.filter((a) => isNeedsYou(a.state)).length +
    s.workers.filter((w) => isNeedsYou(w.state)).length
  )
}

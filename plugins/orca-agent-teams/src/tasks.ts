// Team mode's task counts, by the Claude Code pane's rules (plugins/ai-workflow/hooks/register.tsx):
// the lead's TaskCreate calls say which engineer owns a task (`Engineer: <name>` in the
// description); an engineer's tasks are done when its own TaskUpdate calls mark them completed.
import type { TranscriptState } from './transcript'

/** The engineer a task description names, or undefined. */
export const engineerOf = (description: unknown): string | undefined =>
  /^Engineer:\s*(\S+)/m.exec(String(description ?? ''))?.[1]

const isOk = (t: TranscriptState, id: string): boolean => t.results[id]?.isError === false

/** Tasks the lead created for each engineer, by engineer name. */
export function plannedByEngineer(lead: TranscriptState): Record<string, number> {
  const planned: Record<string, number> = {}
  for (const c of lead.taskCalls) {
    if (c.tool !== 'TaskCreate' || !isOk(lead, c.id)) continue
    const name = engineerOf(c.input?.description)
    if (name) planned[name] = (planned[name] ?? 0) + 1
  }
  return planned
}

/** How many distinct tasks this agent marked completed (a refused completion does not count). */
export function tasksDone(t: TranscriptState): number {
  const done = new Set<string>()
  for (const c of t.taskCalls) {
    const id = String(c.input?.taskId ?? '')
    if (c.tool === 'TaskUpdate' && c.input?.status === 'completed' && id && isOk(t, c.id)) done.add(id)
  }
  return done.size
}

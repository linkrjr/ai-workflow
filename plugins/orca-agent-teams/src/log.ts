// The session log: the last events of a session's lead and subagents, read from their transcripts.
import { formatDuration, shorten } from './format'
import type { LogEntry, SubagentView } from './protocol'
import type { TranscriptState } from './transcript'

export const LOG_ROWS = 10

type Source = { view: SubagentView; t: TranscriptState }

const calls = (who: string, t: TranscriptState): LogEntry[] =>
  t.calls.slice(-LOG_ROWS).map((c) => {
    const failed = t.results[c.id]?.isError === true
    return { at: c.at, who, kind: 'call', text: failed ? `${c.label}  ✗` : c.label, isError: failed }
  })

/** Spawned, each tool call, then done (with its duration), failed or killed; newest last. */
export function buildLog(lead: TranscriptState, subs: readonly Source[]): LogEntry[] {
  const all: LogEntry[] = calls('Lead', lead)
  for (const { view, t } of subs) {
    const who = shorten(view.name, 12)
    if (view.spawnedAt !== null) all.push({ at: view.spawnedAt, who, kind: 'spawned', text: 'spawned', isError: false })
    all.push(...calls(who, t))
    if (view.status !== 'running' && view.endedAt !== null) {
      const took = formatDuration(view.endedAt - (view.spawnedAt ?? view.endedAt))
      all.push(
        view.status === 'completed'
          ? { at: view.endedAt, who, kind: 'done', text: `done · ${took}`, isError: false }
          : { at: view.endedAt, who, kind: view.status, text: view.status, isError: true }
      )
    }
  }
  // Stable: entries at the same time keep their order (a spawn before the call it made).
  return all
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.at - b.e.at || a.i - b.i)
    .map(({ e }) => e)
    .slice(-LOG_ROWS)
}

// One transcript reader per Claude session id, and what the panel shows from it.
import { cost, currentCall } from './transcript'
import { findTranscript, TranscriptError, TranscriptReader } from './transcript-files'
import type { OrcaAgent, SessionView, TranscriptView } from './protocol'

export class Sessions {
  private readers = new Map<string, TranscriptReader>()

  /** `roots` is asked again on every search, so a CLAUDE_CONFIG_DIR seen later is found too. */
  constructor(private roots: () => string[]) {}

  /** What the transcript of `sessionId` shows now: waiting, an error, or the lead's numbers. */
  transcript(sessionId: string | null): TranscriptView {
    if (!sessionId) return { status: 'waiting' }
    let reader = this.readers.get(sessionId)
    if (!reader) {
      const path = findTranscript(sessionId, this.roots())
      if (!path) return { status: 'waiting' }
      reader = new TranscriptReader(path)
      this.readers.set(sessionId, reader)
    }
    try {
      const t = reader.poll()
      const current = currentCall(t)
      return {
        status: 'ok',
        lead: {
          model: t.model,
          effort: t.effort,
          steps: t.steps,
          tokens: [...t.tokens],
          cost: cost(t),
          current: current ? { label: current.label, at: current.at } : null
        }
      }
    } catch (error) {
      // Start from a fresh search next time: the file may be gone, or moved.
      this.readers.delete(sessionId)
      const message = error instanceof TranscriptError ? error.message : `Can't read the transcript: ${String(error)}`
      return { status: 'error', message }
    }
  }

  session(agent: OrcaAgent): SessionView {
    return {
      terminalId: agent.terminalId,
      title: agent.title,
      sessionId: agent.sessionId,
      state: agent.state,
      stateStartedAt: agent.stateStartedAt,
      transcript: this.transcript(agent.sessionId)
    }
  }

  /** Forgets the sessions that are no longer listed. */
  keep(sessionIds: ReadonlySet<string>): void {
    for (const id of this.readers.keys()) if (!sessionIds.has(id)) this.readers.delete(id)
  }
}

// Folds a Claude transcript (JSONL, one row per content block) into what the panel shows.
// Pure: no file access. Read-only by construction; nothing here writes anything.
import { costOf, describeCall, emptyTokens, shortName, type Tokens } from './format'

export type Call = { id: string; tool: string; label: string; at: number; input?: Record<string, unknown> }
export type Result = { isError: boolean; at: number }

export type TranscriptState = {
  /** Short name of the newest assistant message's model, e.g. "OPUS 5.5". */
  model: string | null
  effort: string | null
  /** API messages the agent has made. */
  steps: number
  tokens: Tokens
  byModel: Record<string, Tokens>
  firstAt: number | null
  lastAt: number | null
  /** `stop_reason` of the newest assistant message: "end_turn" once the agent answered. */
  lastStop: string | null
  /** When the person last gave this agent a prompt: where "time on the current task" starts. */
  promptAt: number | null
  /** The newest turn ended in an API error or a refusal. */
  failed: boolean
  /** The newest turn was cut short by the person ("[Request interrupted by user]"). */
  interrupted: boolean
  /** Every tool call, oldest first; the newest 500 only. */
  calls: Call[]
  /** Task and agent tool calls keep their input and are never dropped. */
  taskCalls: Call[]
  /** Tool results by call id. */
  results: Record<string, Result>
  /** Tokens already counted for each message id. */
  counted: Record<string, Tokens>
}

const CALL_LIMIT = 500
const KEEP_INPUT = new Set(['TaskCreate', 'TaskUpdate', 'TaskStop', 'Agent', 'Task', 'SendMessage'])

export const newTranscript = (): TranscriptState => ({
  model: null,
  effort: null,
  steps: 0,
  tokens: emptyTokens(),
  byModel: {},
  firstAt: null,
  lastAt: null,
  lastStop: null,
  promptAt: null,
  failed: false,
  interrupted: false,
  calls: [],
  taskCalls: [],
  results: {},
  counted: {}
})

type Row = Record<string, any>

const time = (row: Row): number | null => {
  const t = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN
  return Number.isNaN(t) ? null : t
}

const touch = (t: TranscriptState, at: number | null): void => {
  if (at === null) return
  t.firstAt ??= at
  t.lastAt = Math.max(t.lastAt ?? at, at)
}

/** Total dollars over every model the transcript used. */
export const cost = (t: TranscriptState): number =>
  Object.entries(t.byModel).reduce((sum, [model, tokens]) => sum + costOf(tokens, model), 0)

/** The newest tool call that has not got its result yet. */
export function currentCall(t: TranscriptState): Call | null {
  for (let i = t.calls.length - 1; i >= 0; i--) {
    const call = t.calls[i]!
    if (!(call.id in t.results)) return call
  }
  return null
}

function countUsage(t: TranscriptState, id: string, model: string, usage: Row | undefined): void {
  const now: Tokens = [
    Number(usage?.input_tokens) || 0,
    Number(usage?.output_tokens) || 0,
    Number(usage?.cache_read_input_tokens) || 0,
    Number(usage?.cache_creation_input_tokens) || 0
  ]
  const before = t.counted[id]
  if (!before) t.steps++
  const by = (t.byModel[model] ??= emptyTokens())
  const seen = before ?? emptyTokens()
  for (let i = 0; i < 4; i++) {
    const add = Math.max(0, now[i]! - seen[i]!)
    t.tokens[i]! += add
    by[i]! += add
  }
  t.counted[id] = now.map((n, i) => Math.max(n, seen[i]!)) as Tokens
}

/** Applies one parsed transcript row. Rows it does not know are ignored. */
export function feed(t: TranscriptState, row: Row): void {
  if (row.type === 'assistant' && row.message && typeof row.message === 'object') {
    const msg = row.message as Row
    const at = time(row)
    touch(t, at)
    if (msg.model === '<synthetic>') {
      // Claude Code writes its own error notices as synthetic assistant rows.
      if (row.isApiErrorMessage === true) t.failed = true
      return
    }
    t.failed = msg.stop_reason === 'refusal'
    t.interrupted = false
    const model = shortName(String(msg.model ?? ''))
    if (msg.model) t.model = model
    if (typeof row.effort === 'string') t.effort = row.effort
    if (typeof msg.stop_reason === 'string') t.lastStop = msg.stop_reason
    if (typeof msg.id === 'string') countUsage(t, msg.id, model, msg.usage)
    for (const block of Array.isArray(msg.content) ? (msg.content as Row[]) : []) {
      if (block?.type !== 'tool_use' || typeof block.id !== 'string') continue
      if (t.calls.some((c) => c.id === block.id)) continue
      const input = (block.input && typeof block.input === 'object' ? block.input : {}) as Record<string, unknown>
      const tool = String(block.name)
      const call: Call = { id: block.id, tool, label: describeCall(tool, input), at: at ?? 0 }
      t.calls.push(call)
      if (KEEP_INPUT.has(tool)) t.taskCalls.push({ ...call, input })
      if (t.calls.length > CALL_LIMIT) {
        const dropped = t.calls.shift()!
        if (!t.taskCalls.some((c) => c.id === dropped.id)) delete t.results[dropped.id]
      }
    }
    return
  }
  if (row.type === 'user' && row.message) {
    const at = time(row)
    touch(t, at)
    const content: unknown = row.message.content
    const blocks: Row[] = Array.isArray(content) ? content : typeof content === 'string' ? [{ type: 'text', text: content }] : []
    let text = ''
    for (const block of blocks) {
      if (block?.type === 'tool_result' && typeof block.tool_use_id === 'string') {
        t.results[block.tool_use_id] = { isError: block.is_error === true, at: at ?? 0 }
      } else if (block?.type === 'text' && typeof block.text === 'string') {
        text += block.text
      }
    }
    if (!text.trim()) return
    if (text.startsWith('[Request interrupted by user')) t.interrupted = true
    // A prompt of the person's starts a task; a tagged message (a teammate's, a notification) is the
    // engine's and continues it.
    else if (row.isMeta !== true && !/^\s*<[a-z][\w-]*/i.test(text) && at !== null) t.promptAt = at
  }
}

// Prices, cost math, secret masking and tool-call text. Ported from the Claude Code agent teams
// pane (plugins/ai-workflow/hooks/register.tsx) so both show the same numbers; keep them in step.

/** [in, out, cache read, cache write] */
export type Tokens = [number, number, number, number]

export const KINDS = ['in', 'out', 'cache read', 'cache write'] as const

export const emptyTokens = (): Tokens => [0, 0, 0, 0]

// "claude-opus-5-5[1m]" or "Opus 5.5" -> "OPUS 5.5"
export const shortName = (model: string): string => {
  const s = model.replace(/\[.*\]/, '').replace(/^claude-/, '')
  const m = s.match(/^([a-z]+)-(\d+)-(\d+)/i)
  return (m ? `${m[1]} ${m[2]}.${m[3]}` : s.replace(/-/g, ' ')).toUpperCase()
}

// $ per 1M tokens: [input, output, cache read]; cache write is 1.25x input.
// Hard-coded list prices (2026-10-06), unknown models cost 0; update when prices move.
const PRICES: Record<string, [number, number, number]> = {
  'FABLE 5.1': [10, 50, 0.25],
  'FABLE 5': [10, 50, 1],
  'OPUS 5.5': [4, 20, 0.2],
  'OPUS 5': [5, 25, 0.5],
  'OPUS 4.8': [5, 25, 0.5],
  'OPUS 4.7': [5, 25, 0.5],
  'OPUS 4.6': [5, 25, 0.5],
  'SONNET 5.5': [2, 10, 0.2],
  'SONNET 5': [2, 10, 0.2],
  'SONNET 4.6': [3, 15, 0.3],
  'HAIKU 5.5': [0.1, 0.5, 0.01],
  'HAIKU 4.5': [1, 5, 0.1]
}

const rates = (model: string): number[] => {
  const [inp, out, cached] = PRICES[model] ?? [0, 0, 0]
  return [inp, out, cached, inp * 1.25]
}

const formatRate = (r: number): string => `$${+r.toFixed(3)}/M`

export const formatTokens = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`

/** Dollars for `tokens` of `model` (a short name such as "OPUS 5.5"); 0 when the model is unknown. */
export const costOf = (tokens: readonly number[], model: string): number => {
  const r = rates(model)
  return tokens.reduce((sum, n, i) => sum + (n * (r[i] ?? 0)) / 1e6, 0)
}

// "2.0k (1.0k in / 1.0k out)", zero kinds left out
export const tokenLine = (tokens: readonly number[]): string => {
  const total = tokens.reduce((a, b) => a + b, 0)
  const parts = tokens.flatMap((n, i) => (n ? [`${formatTokens(n)} ${KINDS[i]}`] : []))
  return parts.length ? `${formatTokens(total)} (${parts.join(' / ')})` : '0'
}

// "$0.0120 (1.0k×$2/M + 1.0k×$10/M)", zero kinds left out
export const costLine = (tokens: readonly number[], model: string): string => {
  const r = rates(model)
  const parts = tokens.flatMap((n, i) => (n ? [`${formatTokens(n)}×${formatRate(r[i] ?? 0)}`] : []))
  return parts.length ? `$${costOf(tokens, model).toFixed(4)} (${parts.join(' + ')})` : '$0.0000'
}

export const formatMoney = (n: number): string => `$${n.toFixed(2)}`

export const formatDuration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  if (s < 60) return `${s}s`
  return m < 60 ? `${m}m${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

export const formatClock = (ms: number): string => new Date(ms).toTimeString().slice(0, 8)

export const shorten = (s: string, n: number): string => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one
}

// Values of secret-looking variables (names with KEY, TOKEN, SECRET, PASSWORD or SESSION) hidden.
export const mask = (s: string): string =>
  s.replace(/\b(\w*(?:KEY|TOKEN|SECRET|PASSWORD|SESSION)\w*=)\S+/gi, '$1•••')

// "Edit → todo-app/app.js", "Bash → npm test"; values of secret-looking variables masked.
export const describeCall = (tool: string, input: Record<string, unknown>): string => {
  const str = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '')
  const path = str('file_path').split(/[\\/]/).slice(-2).join('/')
  const what = str('command') || path || str('pattern') || str('url') || str('description')
  return mask(what ? `${tool} → ${what}` : tool)
}

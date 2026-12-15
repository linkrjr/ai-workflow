// The orchestrator's run mode, read from the workspace's tmp/team/<run>/state.md (read-only).
// Same rules as the Claude Code pane: the newest state.md wins; `Mode: team` is team mode,
// `Mode: team, fallback` the fallback, no Mode line the per-task flow.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'

export type RunMode = 'team mode' | 'fallback mode' | 'per-task flow'

export function readRunMode(workspacePath: string): RunMode | null {
  if (!workspacePath) return null
  const root = `${workspacePath.replace(/\/+$/, '')}/tmp/team`
  try {
    let newest: { path: string; at: number } | undefined
    for (const name of readdirSync(root)) {
      const path = `${root}/${name}/state.md`
      if (!existsSync(path)) continue
      const at = statSync(path).mtimeMs
      if (!newest || at > newest.at) newest = { path, at }
    }
    if (!newest) return null
    const line = readFileSync(newest.path, 'utf8').split('\n').find((l) => l.startsWith('Mode:'))
    return !line ? 'per-task flow' : line.includes('fallback') ? 'fallback mode' : 'team mode'
  } catch {
    return null // no run state here
  }
}

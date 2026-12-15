// The plugin's worker. It runs while the plugin is enabled (it owns a status bar item), reads
// Orca's state every second, and tells every open panel when what it shows changed.
// It never writes to a transcript, to tmp/team or to any file in a workspace.
import { homedir } from 'node:os'
import type { OrcaWorkerApi } from 'orca/worker'
import { DEFAULT_SETTINGS, emptySnapshot, isClaude, readOrcaState, readSettings } from './orca-state'
import type { Snapshot } from './protocol'
import { readRunMode } from './run-state'
import { Sessions } from './sessions'
import { configRoots } from './transcript-files'

// Every second: a subagent spawned, or a state change, shows within the 2 seconds AC7 and AC35 allow.
const REFRESH_MS = 1000
const CONFIG_DIRS = 'configDirs'

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  let last: Snapshot = emptySnapshot(DEFAULT_SETTINGS)
  let inFlight: Promise<Snapshot> | null = null

  // Every CLAUDE_CONFIG_DIR Orca launched an agent with, kept across restarts: their transcripts
  // live in <dir>/projects.
  const stored = await orca.storage.get(CONFIG_DIRS)
  const configDirs = new Set<string>(Array.isArray(stored) ? stored.filter((d): d is string => typeof d === 'string') : [])
  const sessions = new Sessions(() => configRoots(homedir(), configDirs))

  async function build(): Promise<Snapshot> {
    const settings = readSettings(await orca.settings.get())
    try {
      const state = await readOrcaState(orca.host, settings)
      const claude = state.agents.filter(isClaude)
      sessions.keep(new Set(claude.flatMap((a) => (a.sessionId ? [a.sessionId] : []))))
      // Most recently active first; a tie keeps Orca's order.
      const views = claude.map((a) => sessions.session(a)).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      const path = state.workspace?.path
      return { ...state, sessions: views, runMode: path ? readRunMode(path) : null }
    } catch (error) {
      // Orca's agent list failed: keep the last data, mark it stale, and say why.
      const code = (error as { code?: string }).code ?? 'unavailable'
      return {
        ...last,
        settings,
        error: { code, message: error instanceof Error ? error.message : String(error) },
        staleSince: last.staleSince ?? Date.now()
      }
    }
  }

  /** One refresh at a time; posts to the panels only when something changed. */
  function refresh(): Promise<Snapshot> {
    inFlight ??= build()
      .then((next) => {
        if (JSON.stringify(next) !== JSON.stringify(last)) {
          last = next
          orca.panels.post('snapshot.changed', next)
        }
        return last
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  orca.panels.handle('snapshot.get', refresh)
  const subscriptions = [
    orca.hooks.on('agent.launch.before', (event, next) => {
      const dir = event.env.CLAUDE_CONFIG_DIR
      if (dir && !configDirs.has(dir)) {
        configDirs.add(dir)
        void orca.storage.set(CONFIG_DIRS, [...configDirs])
      }
      return next(event)
    }),
    orca.events.on('workspace.changed', () => void refresh()),
    orca.events.on('agent.status.changed', () => void refresh()),
    // A toggle in Orca's Settings reaches the open panel without a reload.
    orca.settings.onDidChange(() => void refresh())
  ]

  void orca.host.call('statusBar.update', { id: 'running', visible: false })
  const timer = setInterval(() => void refresh(), REFRESH_MS)
  // Orca's connection keeps the worker alive; the timer alone must not.
  ;(timer as { unref?: () => void }).unref?.()

  stop = () => {
    clearInterval(timer)
    for (const s of subscriptions) s.dispose()
  }
}

let stop: (() => void) | null = null

/** Orca calls it before the worker stops; the timer must not keep the process alive. */
export function deactivate(): void {
  stop?.()
  stop = null
}

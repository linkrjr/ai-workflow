// The plugin's worker. It runs while the plugin is enabled (it owns a status bar item), reads
// Orca's state every second, and tells every open panel when what it shows changed.
// It never writes to a transcript, to tmp/team or to any file in a workspace.
import { homedir } from 'node:os'
import type { OrcaWorkerApi } from 'orca/worker'
import { DEFAULT_SETTINGS, emptySnapshot, isClaude, readOrcaState, readSettings } from './orca-state'
import type { Snapshot } from './protocol'
import { readRunMode } from './run-state'
import { STATUS_ITEM, statusBarUpdate } from './status-bar'
import { WorkerTracker } from './workers'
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
  const tracker = new WorkerTracker()
  // How Orca says each agent's last run ended, by terminal or session, from agent.status.changed.
  const outcomes = new Map<string, string>()

  async function build(): Promise<Snapshot> {
    const settings = readSettings(await orca.settings.get())
    try {
      const { snapshot: state, unread } = await readOrcaState(orca.host, settings)
      const claude = state.agents.filter(isClaude)
      const claudeWorkers = state.workers.filter(isClaude)
      const ids = [...claude, ...claudeWorkers].flatMap((a) => (a.sessionId ? [a.sessionId] : []))
      sessions.keep(new Set(ids))
      // Most recently active first; a tie keeps Orca's order.
      const views = claude.map((a) => sessions.session(a)).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      // A Claude worker shows what its transcript says; any other agent only what Orca says.
      const workers = state.workers.map((w) => (isClaude(w) ? { ...w, transcript: sessions.transcript(w.sessionId) } : w))
      const projectId = state.workspace?.projectId ?? null
      tracker.update({
        projectId,
        focusedId: state.workspace?.id ?? null,
        workers,
        unread,
        now: Date.now(),
        outcomeOf: (w) => outcomes.get(w.terminalId ? `t:${w.terminalId}` : `s:${w.sessionId}`)
      })
      const path = state.workspace?.path
      return {
        ...state,
        workers,
        finishedWorkers: tracker.finished(projectId),
        sessions: views,
        runMode: path ? readRunMode(path) : null
      }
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

  // The status bar item follows the snapshot whether or not a panel is open (it starts hidden).
  let shown = JSON.stringify({ id: STATUS_ITEM, visible: false })
  function updateStatusBar(s: Snapshot): void {
    const update = statusBarUpdate(s)
    const next = JSON.stringify(update)
    if (next === shown) return
    shown = next
    orca.host.call('statusBar.update', update).catch((error: unknown) => {
      shown = '' // try again on the next refresh
      orca.log(`statusBar.update failed: ${String(error)}`)
    })
  }

  function start(): Promise<Snapshot> {
    inFlight = build()
      .then((next) => {
        if (JSON.stringify(next) !== JSON.stringify(last)) {
          last = next
          orca.panels.post('snapshot.changed', next)
        }
        updateStatusBar(last)
        return last
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  /**
   * One refresh at a time; posts to the panels only when something changed. A call made while one
   * runs gets the next one (what it read may predate the call), and callers share that one.
   */
  let queued: Promise<Snapshot> | null = null
  function refresh(): Promise<Snapshot> {
    if (!inFlight) return start()
    queued ??= inFlight.then(() => {
      queued = null
      return start()
    })
    return queued
  }

  orca.panels.handle('snapshot.get', refresh)
  orca.panels.handle('workers.clearFinished', async () => {
    tracker.clear(last.workspace?.projectId ?? null)
    return refresh()
  })
  // Focus only moves the person to a terminal of an agent Orca listed. It never types into it,
  // approves or denies anything.
  orca.panels.handle('terminal.focus', async ({ terminalId }) => {
    const listed = [...last.agents, ...last.workers].some((a) => a.terminalId === terminalId)
    if (!listed) throw Object.assign(new Error('Not a terminal of a listed agent'), { code: 'invalid_params' })
    const { focused } = await orca.host.call('terminal.focus', { terminalId })
    return { focused }
  })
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
    orca.events.on('agent.status.changed', (e) => {
      const keys = [e.terminalId ? `t:${e.terminalId}` : '', e.sessionId ? `s:${e.sessionId}` : ''].filter(Boolean)
      const outcome = e.mainAgent?.outcome
      for (const key of keys) {
        if (outcome) outcomes.set(key, outcome)
        else if (e.state === 'working') outcomes.delete(key) // a new run: the old outcome is stale
      }
      void refresh()
    }),
    // A toggle in Orca's Settings reaches the open panel without a reload.
    orca.settings.onDidChange(() => void refresh())
  ]

  orca.host.call('statusBar.update', { id: STATUS_ITEM, visible: false }).catch(() => {})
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

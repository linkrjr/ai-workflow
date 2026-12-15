// The plugin's worker. It runs while the plugin is enabled (it owns a status bar item), reads
// Orca's state every 2 seconds, and tells every open panel when what it shows changed.
// It never writes to a transcript, to tmp/team or to any file in a workspace.
import type { OrcaWorkerApi } from 'orca/worker'
import { DEFAULT_SETTINGS, emptySnapshot, readOrcaState, readSettings } from './orca-state'
import type { Snapshot } from './protocol'

const REFRESH_MS = 2000

export default function activate(orca: OrcaWorkerApi): void {
  let last: Snapshot = emptySnapshot(DEFAULT_SETTINGS)
  let inFlight: Promise<Snapshot> | null = null

  async function build(): Promise<Snapshot> {
    const settings = readSettings(await orca.settings.get())
    try {
      return await readOrcaState(orca.host, settings)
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
    orca.events.on('workspace.changed', () => void refresh()),
    orca.events.on('agent.status.changed', () => void refresh()),
    // A toggle in Orca's Settings reaches the open panel without a reload.
    orca.settings.onDidChange(() => void refresh())
  ]

  void orca.host.call('statusBar.update', { id: 'running', visible: false })
  const timer = setInterval(() => void refresh(), REFRESH_MS)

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

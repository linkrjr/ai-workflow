// The status bar item: "<n> running", plus "· <m> needs you" in the warning tone while anyone needs
// the person. It counts every agent kind in the focused workspace and the project's workers.
import { isNeedsYou } from './needs'
import type { OrcaAgent, Snapshot } from './protocol'

export const STATUS_ITEM = 'running'

export type StatusUpdate = {
  id: string
  visible: boolean
  text?: string
  icon?: 'bot' | 'bell'
  tone?: 'accent' | 'warning'
  tooltip?: string
}

const isRunning = (a: Pick<OrcaAgent, 'state'>): boolean => a.state !== 'done'

const who = (a: { title: string | null; agent: string | null }, where: string | null): string =>
  `${a.title ?? a.agent ?? 'agent'}${where ? ` (${where})` : ''}`

export function statusBarUpdate(s: Snapshot): StatusUpdate {
  if (!s.workspace) return { id: STATUS_ITEM, visible: false }
  const here = s.agents.filter(isRunning)
  const there = s.workers.filter(isRunning)
  const running = here.length + there.length
  if (running === 0) return { id: STATUS_ITEM, visible: false }

  const waiting = [
    ...here.filter((a) => isNeedsYou(a.state)).map((a) => who(a, s.workspace?.name ?? null)),
    ...there.filter((a) => isNeedsYou(a.state)).map((a) => who(a, a.workspaceName))
  ]
  // The click only toggles Orca's right sidebar (no host call opens one panel), so say which tab.
  const open = 'Click to open Agent teams: pick the Agent teams tab in the right sidebar.'
  if (waiting.length === 0) {
    return {
      id: STATUS_ITEM,
      visible: true,
      text: `${running} running`,
      icon: 'bot',
      tone: 'accent',
      tooltip: `${running} running in this workspace and the project's workers. ${open}`
    }
  }
  return {
    id: STATUS_ITEM,
    visible: true,
    text: `${running} running · ${waiting.length} needs you`,
    icon: 'bell',
    tone: 'warning',
    tooltip: `Needs you: ${waiting.join(', ')}. ${open}`
  }
}

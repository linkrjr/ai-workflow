// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Collapsible,
  EmptyState,
  Heading,
  Image,
  KeyValue,
  plugin,
  Progress,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Spinner,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { formatClock, formatDuration, formatMoney, formatTokens } from './format'
import { agentIcon, TEAM_ICON } from './icons'
import { countNeedsYou, isNeedsYou, whoNeedsYou } from './needs'
import type { FinishedWorker, LogEntry, SessionView, Snapshot, TranscriptView, WorkerAgent } from './protocol'

/** What the worker last reported; null until it answers. */
const snapshot = atom<Snapshot | null>(null)
/** Set when the worker itself could not be asked. */
const unreachable = atom<string | null>(null)

async function load(): Promise<void> {
  try {
    set(snapshot, await plugin.request('snapshot.get'))
    set(unreachable, null)
  } catch (error) {
    set(unreachable, error instanceof Error ? error.message : 'Orca did not answer')
  }
}

/** Runs once before the first render; what it pushes to `subscriptions` ends with the panel. */
export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('snapshot.changed', (next) => {
      set(snapshot, next)
      set(unreachable, null)
    })
  )
  void load()
}

function Header({ data }: { data: Snapshot }) {
  const waiting = countNeedsYou(data)
  return (
    <Row gap="sm" align="center" justify="between">
      <Row gap="sm" align="center">
        {data.settings.icons ? <Image src={TEAM_ICON} alt="" size="xs" /> : null}
        <Heading level={3}>AGENT TEAMS</Heading>
        {data.workspace ? (
          <Text muted size="xs" truncate>
            {data.workspace.name} · {data.workspace.branch}
          </Text>
        ) : null}
      </Row>
      {waiting > 0 ? <Badge tone="warning">{waiting} need you</Badge> : null}
    </Row>
  )
}

const sumTokens = (tokens: readonly number[]): number => tokens.reduce((a, b) => a + b, 0)

type BoxProps = {
  name: string
  type: string
  badge: { label: string; tone: 'warning' | 'success' | 'danger' | 'neutral' }
  /** "model · effort · N steps", without the time. */
  facts: string
  /** The running time, live: shown as "<label> <time>". */
  running?: { label: string; since: number }
  /** A finished agent's duration, as plain text. */
  took?: string
  current: { label: string; at: number } | null
  tokens: readonly number[]
  cost: number
  isLead: boolean
  note?: string
  /** Icons On: an ai-workflow agent's icon file. */
  icon?: string
  /** Team mode: tasks done of planned. */
  tasks?: { done: number; planned: number } | null
  /** This agent is blocked or waiting on the person: its pending call, and the terminal to answer in. */
  needs?: { call: string | null; terminalId: string | null }
}

/** The lead's box and each subagent's: name, status, model, steps, current call, time, tokens. */
function AgentBox(p: BoxProps) {
  const [inp, out, cacheRead, cacheWrite] = p.tokens
  return (
    <Box
      border={p.needs ? 'warning' : p.isLead ? 'accent' : true}
      background={p.needs ? 'warning' : undefined}
      padding="sm"
      gap="xs"
    >
      {/* Name and badge share the first line; the type goes on its own, so the name keeps its room at sidebar width. */}
      <Row justify="between" align="center" gap="sm">
        <Box direction="row" gap="xs" align="center" grow>
          {p.icon ? <Image src={p.icon} alt="" size="xs" /> : null}
          <Text weight="semibold" truncate>
            {p.name}
          </Text>
        </Box>
        <Badge tone={p.needs ? 'warning' : p.badge.tone}>{p.needs ? 'Needs you' : p.badge.label}</Badge>
      </Row>
      <Text muted size="xs" truncate>
        {p.type}
      </Text>
      <Text muted size="xs">
        {p.facts}
        {p.running ? (
          <>
            {' · '}
            {p.running.label} <RelativeTime at={p.running.since} format="duration" />
          </>
        ) : null}
        {p.took ? ` · took ${p.took}` : ''}
      </Text>
      {p.needs ? (
        <NeedsYou call={p.needs.call} terminalId={p.needs.terminalId} />
      ) : p.current ? (
        <Row gap="xs" align="center" wrap>
          <Code>{p.current.label}</Code>
          <Text muted size="xs">
            for <RelativeTime at={p.current.at} format="duration" />
          </Text>
        </Row>
      ) : null}
      {p.tasks ? (
        <Stack gap="xs">
          <Text muted size="xs">
            Tasks {p.tasks.done} of {p.tasks.planned} done
          </Text>
          <Progress
            label="Tasks done"
            labelHidden
            value={p.tasks.planned > 0 ? Math.min(100, Math.round((p.tasks.done / p.tasks.planned) * 100)) : 0}
          />
        </Stack>
      ) : null}
      {p.note ? (
        <Text size="xs" tone="danger">
          {p.note}
        </Text>
      ) : null}
      <Collapsible title={`${formatTokens(sumTokens(p.tokens))} tokens · ${formatMoney(p.cost)}`}>
        <KeyValue
          items={[
            { label: 'In', value: formatTokens(inp ?? 0) },
            { label: 'Out', value: formatTokens(out ?? 0) },
            { label: 'Cache read', value: formatTokens(cacheRead ?? 0) },
            { label: 'Cache write', value: formatTokens(cacheWrite ?? 0) },
            { label: 'Cost', value: formatMoney(p.cost) }
          ]}
        />
      </Collapsible>
    </Box>
  )
}

const facts = (model: string | null, effort: string | null, steps: number): string =>
  [model, effort, `${steps} steps`].filter(Boolean).join(' · ')

const SUB_TONE = { running: 'warning', completed: 'success', failed: 'danger', killed: 'danger' } as const
const SUB_LABEL = { running: 'Running', completed: 'Completed', failed: 'Failed', killed: 'Killed' } as const

/**
 * The lead's status in words, from what Orca says the terminal is doing. When the person is
 * needed by a subagent, the lead itself is just working (waiting on it).
 */
const leadStatus = (state: SessionView['state'], subagentNeedsYou: boolean): BoxProps['badge'] =>
  state === 'working' || subagentNeedsYou
    ? { label: 'Working', tone: 'warning' }
    : state === 'done'
      ? { label: 'Idle', tone: 'neutral' }
      : { label: 'Needs you', tone: 'warning' }

/** Whether the session logs are open, as the person last left them (kept across panel runs). */
const logOpen = atom('logOpen', false, { persist: 'plugin' })

const LOG_TONE = { spawned: undefined, call: undefined, done: 'success', failed: 'danger', killed: 'danger' } as const

/** The last events of a session: time, who, what. */
function SessionLog({ log }: { log: readonly LogEntry[] }) {
  return (
    <Collapsible
      title="Session log"
      description={`${log.length} events`}
      open={read(logOpen)}
      onChange={(open) => set(logOpen, open)}
    >
      <Stack gap="xs">
        {log.map((e, i) => (
          <Box key={`${e.at}-${i}`} direction="row" gap="sm" align="start">
            <Box width={64} shrink={false}>
              <Text muted size="xs">
                {formatClock(e.at)}
              </Text>
            </Box>
            <Box width={72} shrink={false}>
              <Text weight="semibold" size="xs" truncate>
                {e.who}
              </Text>
            </Box>
            <Box grow>
              <Text size="xs" tone={e.isError ? 'danger' : LOG_TONE[e.kind]}>
                {e.text}
              </Text>
            </Box>
          </Box>
        ))}
      </Stack>
    </Collapsible>
  )
}

/** One Claude terminal: a collapsible with the lead box, then the subagent boxes in spawn order. */
function Section({
  session,
  showLog,
  showIcons,
  runMode
}: {
  session: SessionView
  showLog: boolean
  showIcons: boolean
  runMode: Snapshot['runMode']
}) {
  const t = session.transcript
  // A ⚠ in the title survives collapsing the section.
  const title = `${session.needs ? '⚠ ' : ''}${session.title ?? 'Claude'}`
  const needsTag = session.needs ? '1 needs you' : null
  const focus = session.terminalId
  if (t.status !== 'ok') {
    return (
      <Collapsible title={title} description={[runMode, needsTag].filter(Boolean).join(' · ') || undefined} defaultOpen>
        {session.needs ? (
          <Box border="warning" background="warning" padding="sm" gap="xs">
            <Row justify="between" align="center">
              <Text weight="semibold">Lead</Text>
              <Badge tone="warning">Needs you</Badge>
            </Row>
            <NeedsYou call={null} terminalId={focus} />
          </Box>
        ) : null}
        {t.status === 'waiting' ? (
          <Stack gap="sm">
            <Spinner label="Waiting for transcript…" />
            <Skeleton shape="text" lines={2} label="Waiting for transcript" />
          </Stack>
        ) : (
          <Callout tone="danger" title="Can't read this transcript">
            <Text size="sm">{t.message}</Text>
          </Callout>
        )}
      </Collapsible>
    )
  }
  const { lead } = t
  const isWorking = session.state === 'working'
  const taskTime =
    lead.taskStartedAt === null
      ? undefined
      : isWorking
        ? { label: 'task', since: lead.taskStartedAt }
        : undefined
  const took =
    !isWorking && lead.taskStartedAt !== null && lead.lastAt !== null
      ? formatDuration(lead.lastAt - lead.taskStartedAt)
      : undefined
  return (
    <Collapsible
      title={title}
      description={[runMode, `${formatTokens(sumTokens(t.total.tokens))} tokens · ${formatMoney(t.total.cost)}`, needsTag]
        .filter(Boolean)
        .join(' · ')}
      defaultOpen
    >
      <Stack gap="sm">
        <AgentBox
          isLead
          name="Lead"
          type="Claude"
          badge={leadStatus(session.state, session.needs !== null && session.needs.target !== 'lead')}
          facts={facts(lead.model, lead.effort, lead.steps)}
          running={taskTime}
          took={took}
          current={lead.current}
          tokens={lead.tokens}
          cost={lead.cost}
          needs={session.needs?.target === 'lead' ? { call: session.needs.call, terminalId: focus } : undefined}
        />
        {t.subagents.map((s) => (
          <AgentBox
            key={s.id}
            isLead={false}
            name={s.name}
            type={s.type}
            badge={{ label: SUB_LABEL[s.status], tone: SUB_TONE[s.status] }}
            facts={facts(s.model, s.effort, s.steps)}
            running={s.status === 'running' && s.spawnedAt !== null ? { label: 'running', since: s.spawnedAt } : undefined}
            took={s.status !== 'running' && s.spawnedAt !== null && s.endedAt !== null ? formatDuration(s.endedAt - s.spawnedAt) : undefined}
            current={s.current}
            tokens={s.tokens}
            cost={s.cost}
            note={s.error ?? undefined}
            icon={showIcons ? agentIcon(s.type) : undefined}
            tasks={s.tasks}
            needs={session.needs?.target === s.id ? { call: session.needs.call, terminalId: focus } : undefined}
          />
        ))}
        {showLog ? <SessionLog log={t.log} /> : null}
      </Stack>
    </Collapsible>
  )
}

/** The terminal whose Focus failed, and why; shown under that button. */
const focusFailed = atom<{ terminalId: string; message: string } | null>(null)

/** Shows and focuses a terminal. The panel never types into it or answers anything there. */
async function focusTerminal(terminalId: string): Promise<void> {
  try {
    const { focused } = await plugin.request('terminal.focus', { terminalId })
    set(focusFailed, focused ? null : { terminalId, message: "Orca didn't move to that terminal." })
  } catch (error) {
    set(focusFailed, { terminalId, message: error instanceof Error ? error.message : "Couldn't focus the terminal." })
  }
}

/** What an agent that needs the person shows: its pending call, a Focus button, and a reminder. */
function NeedsYou({ call, terminalId }: { call: string | null; terminalId: string | null }) {
  return (
    <Stack gap="xs">
      {call ? (
        <Code block>{call}</Code>
      ) : (
        <Text muted size="xs">
          Waiting for your answer in the terminal.
        </Text>
      )}
      {terminalId ? <FocusButton terminalId={terminalId} needsYou /> : null}
      <Text muted size="xs">
        Answer there. This panel never approves.
      </Text>
    </Stack>
  )
}

function FocusButton({ terminalId, needsYou }: { terminalId: string; needsYou?: boolean }) {
  const failure = read(focusFailed)
  return (
    <Stack gap="xs">
      <Button
        size="xs"
        icon="terminal"
        variant={needsYou ? 'solid' : undefined}
        tone={needsYou ? 'warning' : undefined}
        onPress={() => focusTerminal(terminalId)}
      >
        {needsYou ? 'Focus terminal' : 'Focus'}
      </Button>
      {failure?.terminalId === terminalId ? (
        <Text size="xs" tone="danger">
          {failure.message}
        </Text>
      ) : null}
    </Stack>
  )
}

const WORKER_STATE = {
  working: { label: 'Working', tone: 'warning' },
  blocked: { label: 'Needs you', tone: 'warning' },
  waiting: { label: 'Needs you', tone: 'warning' },
  done: { label: 'Done', tone: 'neutral' }
} as const
const OUTCOME = {
  success: { label: 'Success', tone: 'success' },
  failure: { label: 'Failure', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' }
} as const

/** A Claude worker's model, tokens, cost and current tool; what its transcript says. */
function ClaudeFacts({ transcript, showCurrent = true }: { transcript: TranscriptView; showCurrent?: boolean }) {
  if (transcript.status === 'waiting') {
    return (
      <Text muted size="xs">
        Waiting for transcript…
      </Text>
    )
  }
  if (transcript.status === 'error') {
    return (
      <Text size="xs" tone="danger">
        {transcript.message}
      </Text>
    )
  }
  return (
    <Stack gap="xs">
      <Text muted size="xs">
        {[transcript.lead.model, `${formatTokens(sumTokens(transcript.total.tokens))} tokens`, formatMoney(transcript.total.cost)]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {showCurrent && transcript.lead.current ? <Code>{transcript.lead.current.label}</Code> : null}
    </Stack>
  )
}

function WorkerRow({ w }: { w: WorkerAgent }) {
  const state = WORKER_STATE[w.state]
  const needs = isNeedsYou(w.state)
  // What a Claude worker is waiting on, when its transcript has it.
  // Same rule as a session: the newest unanswered call of the lead or a running subagent.
  const pending =
    w.transcript?.status === 'ok'
      ? (whoNeedsYou(w.state, w.transcript.lead.current, w.transcript.subagents)?.call ?? null)
      : null
  return (
    <Box border={needs ? 'warning' : true} background={needs ? 'warning' : undefined} padding="sm" gap="xs">
      <Row justify="between" align="center" gap="sm">
        <Box grow>
          <Text weight="semibold" truncate>
            {w.agent ?? 'agent'}
          </Text>
        </Box>
        <Badge tone={state.tone}>{state.label}</Badge>
      </Row>
      <Text muted size="xs" truncate>
        {w.workspaceName}
      </Text>
      {w.task ? (
        <Text size="xs" truncate>
          {w.task}
        </Text>
      ) : null}
      <Text muted size="xs">
        {needs ? 'Waiting' : state.label} for <RelativeTime at={w.stateStartedAt} format="duration" />
      </Text>
      {/* A Claude worker keeps its facts when it needs the person; the waiting call is shown below them. */}
      {w.transcript ? <ClaudeFacts transcript={w.transcript} showCurrent={!needs} /> : null}
      {needs ? (
        <NeedsYou call={pending} terminalId={w.terminalId} />
      ) : w.terminalId ? (
        <FocusButton terminalId={w.terminalId} />
      ) : null}
    </Box>
  )
}

function FinishedRow({ w }: { w: FinishedWorker }) {
  const outcome = OUTCOME[w.outcome]
  return (
    <Box border padding="sm" gap="xs" background="muted">
      <Row justify="between" align="center" gap="sm">
        <Box grow>
          <Text weight="semibold" truncate>
            {w.agent ?? 'agent'}
          </Text>
        </Box>
        <Badge tone={outcome.tone}>{outcome.label}</Badge>
      </Row>
      <Text muted size="xs" truncate>
        {w.workspaceName}
      </Text>
      {w.task ? (
        <Text size="xs" truncate>
          {w.task}
        </Text>
      ) : null}
      <Text muted size="xs">
        {[
          `Ended ${WORKER_STATE[w.state].label === 'Needs you' ? 'waiting' : w.state}`,
          `took ${formatDuration(w.endedAt - w.startedAt)}`,
          w.tokens ? `${formatTokens(sumTokens(w.tokens))} tokens` : null,
          w.cost !== null ? formatMoney(w.cost) : null
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </Box>
  )
}

/** Agents in the project's other workspaces: running ones, then the finished ones. */
function WorkersSection({ workers, finished }: { workers: readonly WorkerAgent[]; finished: readonly FinishedWorker[] }) {
  const running = [...workers].sort((a, b) => b.stateStartedAt - a.stateStartedAt)
  return (
    <Stack gap="sm">
      <Row justify="between" align="center" gap="sm">
        <Row gap="sm" align="center">
          <Heading level={3}>Workers</Heading>
          <Text muted size="xs">
            {running.length} running · {finished.length} finished
          </Text>
        </Row>
        {finished.length > 0 ? (
          <Button variant="ghost" size="xs" icon="delete" onPress={clearFinished}>
            Clear finished
          </Button>
        ) : null}
      </Row>
      {running.map((w) => (
        <WorkerRow key={w.key} w={w} />
      ))}
      {finished.map((w) => (
        <FinishedRow key={`done-${w.key}-${w.endedAt}`} w={w} />
      ))}
    </Stack>
  )
}

async function clearFinished(): Promise<void> {
  try {
    set(snapshot, await plugin.request('workers.clearFinished'))
  } catch {
    // the next snapshot from the worker brings the real state
  }
}

function Unavailable({ message, stale }: { message: string; stale: boolean }) {
  return (
    <Callout tone="danger" title="Can't read Orca's agents">
      <Stack gap="sm">
        <Text size="sm">{stale ? 'Showing what we last saw.' : message}</Text>
        <Button size="xs" icon="refresh" onPress={load}>
          Retry
        </Button>
      </Stack>
    </Callout>
  )
}

export default function Panel() {
  const data = read(snapshot)
  const failure = read(unreachable)

  if (!data) {
    if (failure) return <Unavailable message={failure} stale={false} />
    return (
      <Stack gap="sm">
        <Skeleton shape="text" lines={3} label="Loading agents" />
      </Stack>
    )
  }

  const hasData = data.workspace !== null
  const broken = data.error !== null || failure !== null
  const body = !data.workspace ? (
    broken ? null : <EmptyState title="Open a workspace" />
  ) : (
    <Stack gap="md">
      {data.agents.length === 0 && data.workers.length === 0 ? (
        <EmptyState title="No agents running in this workspace" />
      ) : (
        <Stack gap="sm">
          {data.sessions.map((s) => (
            <Section
              key={s.terminalId ?? s.sessionId ?? s.title ?? ''}
              session={s}
              showLog={data.settings.log}
              showIcons={data.settings.icons}
              runMode={data.runMode}
            />
          ))}
          {/* Codex and other agents of this workspace: a row like a worker's, no transcript detail. */}
          {data.otherAgents.map((a, i) => (
            <WorkerRow
              key={a.terminalId ?? `${a.agent}-${i}`}
              w={{
                ...a,
                key: a.terminalId ?? `${a.agent}-${i}`,
                workspaceId: data.workspace?.id ?? '',
                workspaceName: data.workspace?.name ?? '',
                transcript: null
              }}
            />
          ))}
        </Stack>
      )}
      {data.workers.length > 0 || data.finishedWorkers.length > 0 ? (
        <WorkersSection workers={data.workers} finished={data.finishedWorkers} />
      ) : null}
    </Stack>
  )

  return (
    <Stack gap="md">
      <Header data={data} />
      {broken ? (
        <Unavailable message={data.error?.message ?? failure ?? 'Orca did not answer'} stale={hasData} />
      ) : null}
      {body}
    </Stack>
  )
}

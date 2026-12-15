// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Button,
  Callout,
  EmptyState,
  Heading,
  Image,
  plugin,
  read,
  Row,
  set,
  Skeleton,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import type { Snapshot } from './protocol'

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
  return (
    <Row gap="sm" align="center">
      {data.settings.icons ? <Image src="assets/icons/team.png" alt="" size="xs" /> : null}
      <Heading level={3}>AGENT TEAMS</Heading>
      {data.workspace ? (
        <Text muted size="xs" truncate>
          {data.workspace.name} · {data.workspace.branch}
        </Text>
      ) : null}
    </Row>
  )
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
  ) : data.agents.length === 0 && data.workers.length === 0 ? (
    <EmptyState title="No agents running in this workspace" />
  ) : (
    <Badge tone="neutral">
      {data.agents.length + data.workers.length} agents
    </Badge>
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

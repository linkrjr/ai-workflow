# Agent teams (Orca plugin)

A right-sidebar panel for Orca that shows every Claude session in the focused workspace (lead, subagents, tokens, cost) and the agents running in the project's other workspaces, and flags who needs you. A status bar item counts running agents even while the panel is closed.

- `src/worker.ts` runs while the plugin is enabled. It reads Orca's state every 2 seconds (`src/orca-state.ts`), drives the status bar item and tells open panels what changed.
- `src/panel.tsx` draws the snapshot with Orca's components. `src/protocol.ts` types what the two exchange.
- Settings: **Icons On** and **Log On**, both on by default (Orca's Settings, under this plugin).
- The plugin only reads: it never writes transcripts, `tmp/team` or any workspace file, and never approves, denies, launches or stops an agent. `workspace:write` is requested only because Orca's `terminal.focus` needs it.

## Develop

```sh
orca plugin types .        # writes .orca/types (gitignored)
orca plugin test . && orca plugin check . && tsc --noEmit -p .
orca plugin dev watch .    # loads this folder into Orca and prints its logs and reloads
```

Orca's plugin reference: https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md

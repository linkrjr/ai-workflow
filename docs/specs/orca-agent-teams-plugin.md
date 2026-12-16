# Orca agent teams plugin

Type: FEATURE
Tech stack: Orca plugin in TypeScript (trusted-worker plus a components panel, no build step), tested with `orca plugin test` and `orca plugin check`, type-checked with tsc against the typings from `orca plugin types`. It lives in its own folder under `plugins/` in this repo.

## Problem
The agent teams pane only exists inside a Claude Code session, so it shows one session's lead and its in-process subagents. In Orca, work is spread across several Claude terminals and background worker agents in other workspaces, and there is no single place to see who is running, what each costs, and who is waiting on the person. This plugin brings the agent teams view to Orca's right sidebar, covering every agent Orca runs for the project.

## User stories
- As a person running Claude in Orca, I can see every Claude session in the focused workspace with its lead and subagents, so I know what each agent is doing without switching terminals.
- As a person dispatching Orca workers, I can see every worker in the project's other workspaces, including ones running in the background, so I know their progress and cost.
- As a person, I can spot at a glance, in the panel and in the status bar, that an agent needs me, and jump to its terminal to answer it.
- As a person running /orchestrator in team mode, I can see the run mode and each engineer's tasks done vs planned.

## Acceptance criteria
### Panel and sessions
- AC1: The plugin adds an "Agent teams" panel to Orca's right sidebar.
- AC2: With no focused workspace, the panel shows "Open a workspace".
- AC3: With a focused workspace and no agents in it or in workers of its project, the panel shows "No agents running in this workspace".
- AC4: Every Claude terminal in the focused workspace has its own collapsible section, ordered most recently active first.
- AC5: A section's lead box shows the lead's status (working / idle / needs you), model, effort, steps, current tool and time on the current task.
- AC6: Each in-process subagent of that session has a box under the lead box. The box shows name, agent type, status (running / completed / failed / killed / needs you), model, effort, steps, its current tool call (for example "Bash → npm test") and running time.
- AC7: A subagent spawned in a session appears in that section within 2 seconds of its spawn, while the panel is open.
- AC8: A finished subagent stays in its lead's section with its final status and duration for as long as the lead's terminal is open.
- AC9: When a lead's terminal closes, its section disappears.
- AC10: A Claude terminal whose transcript isn't found yet shows "Waiting for transcript…" in its section, and the section fills in once the transcript appears.
- AC11: A transcript that can't be read or parsed shows an inline error note in its own section, and every other section keeps updating.
- AC12: The plugin finds a session's transcript by its session id in `~/.claude/projects`, in every `~/.claude/*/projects` and in any `CLAUDE_CONFIG_DIR` seen when Orca launches an agent.

### Tokens, cost and log
- AC13: Each agent box shows tokens by kind (in, out, cache read, cache write) and its cost from the same price table as the Claude Code agent teams pane. A model missing from the table costs $0.
- AC14: Each section shows a total of tokens and cost across its lead and subagents.
- AC15: With Log On, each section has a collapsible session log of its last 10 events: subagent spawned, tool call (with ✗ when it failed), done with duration, failed, killed. Each entry shows the time and which agent it belongs to.
- AC16: Values of secret-looking variables (names containing KEY, TOKEN, SECRET, PASSWORD or SESSION) are shown as `•••` in every tool call, log line and pending call the panel shows.

### Team mode
- AC17: When the workspace has a run state from /orchestrator, the section header shows the run mode: "team mode", "fallback mode" or "per-task flow", using the same rules as the Claude Code pane.
- AC18: In team mode, each engineer's box shows tasks done vs planned. Planned counts the lead's task-create calls naming that engineer; done counts that engineer's tasks marked completed.
- AC19: With Icons On, each ai-workflow agent's box shows its icon, and the panel header shows the team icon. Agents from other plugins show no icon.

### Workers
- AC20: A Workers section lists every agent running in another workspace of the same project as the focused workspace, including agents launched in the background whose terminal was never on screen.
- AC21: Each worker row shows agent kind, workspace name, task title (when Orca gives one), state and time in that state.
- AC22: A Claude worker's row also shows model, tokens, cost and current tool, read from its transcript. Other agents (for example Codex) show only the fields in AC21.
- AC23: A worker row has a Focus button that shows and focuses its terminal, but only when Orca gives the worker a terminal.
- AC24: When a worker finishes and Orca stops listing it, its row stays with its final state, outcome (success / failure / cancelled), duration, tokens and cost.
- AC25: A "Clear finished" button removes every finished worker row. Finished rows are also gone after Orca restarts.

### Needs you
- AC26: When any agent (lead, subagent or worker) is blocked or waiting on the person, its box or row turns yellow with a "Needs you" badge.
- AC27: The "Needs you" box shows the pending tool call (tool and command, file, URL or pattern), when the transcript has it.
- AC28: The "Needs you" box has a Focus button that jumps to the terminal where the person answers. The panel itself never approves or denies anything.
- AC29: The "Needs you" state clears within 2 seconds of the agent going back to working or finishing.

### Status bar
- AC30: While at least one agent is running in the focused workspace or the project's workers, a status bar item shows "<n> running". It is hidden when none is.
- AC31: While any agent needs the person, the status bar item adds "· <m> needs you" and uses the warning tone.
- AC32: Clicking the status bar item opens the Agent teams panel.

### Settings
- AC33: Orca's Settings has two toggles for the plugin, "Icons On" and "Log On", both on by default.
- AC34: Changing either toggle updates the open panel without reloading it.

### Refresh
- AC35: While the panel is open, what it shows is at most 2 seconds behind the transcripts and Orca's agent states.
- AC36: The status bar item keeps updating while the panel is closed.

### Unchanged
- AC37: The plugin never writes to transcripts, to `tmp/team`, or to any file in the workspace.
- AC38: With both this plugin and the Claude Code ai-workflow mod active, the Claude Code mod and its pane behave exactly as before.

## Detailed behaviour
**Panel layout, top to bottom:**
1. A header with the team icon (Icons On), "AGENT TEAMS", the focused workspace's name and branch, and a "needs you" count when it isn't zero.
2. One section per Claude terminal in the focused workspace, most recently active first. Each section has:
   - a collapsible header with the terminal title, the run mode (team mode / fallback mode / per-task flow, only when /orchestrator left a run state) and the section total of tokens and cost
   - the lead box
   - the subagent boxes, in spawn order
   - the session log (Log On), collapsed or expanded as the person last left it
3. The Workers section: one row per worker, running ones first and then finished ones, each group newest first, with "Clear finished" in its header when any finished row exists.

**Agent box contents:**
- icon (Icons On), name and type
- status badge: yellow while running or needing you, green when completed, red when failed or killed
- model and effort
- steps
- current tool call and how long it has been running
- tokens and cost, with the breakdown by kind shown on expanding the box
- in team mode, tasks done/planned

**States:**
- **No focused workspace:** "Open a workspace".
- **No agents:** "No agents running in this workspace".
- **Session found, transcript not yet found:** "Waiting for transcript…" in that section.
- **Transcript unreadable:** an inline error note in that section. Other sections keep updating.
- **Orca's agent list unavailable:** a callout "Can't read Orca's agents", with Retry. The last data shown stays, marked stale.
- **Needs you:** yellow box or row, a "Needs you" badge, the pending tool call when known, and a Focus button.

**Changing the focused workspace:** the sessions switch to the new workspace, and the Workers section switches to the new workspace's project. Finished worker rows belong to their project and come back when the person returns to it.

**Status bar item:** "<n> running", plus "· <m> needs you" with the warning tone while anyone needs the person. It counts agents in the focused workspace and the project's workers. It is hidden when n is 0 and nobody needs the person. Clicking it opens the panel.

## Access and permissions
- Anyone using Orca on this machine who installs and enables the plugin.
- The plugin asks Orca for read access to workspaces and agents, its own storage and settings, and terminal focus. It reads Claude transcripts on local disk and run state files in the workspace. It never writes to either.
- It cannot and does not approve, deny, launch, stop or resume agents, and never sends text to a terminal.

## Business rules
- The price table, how costs are computed, how secrets are masked and how tool calls are described match the Claude Code agent teams pane.
- Session log: the last 10 entries per section.
- Refresh: at most 2 seconds behind while the panel is open. The status bar keeps updating while the panel is closed.
- Defaults: Icons On and Log On are both on. Every section starts expanded.
- A worker is an agent Orca lists in a workspace of the same project as the focused workspace, other than the focused workspace itself.
- Finished worker rows are kept in memory only. Orca restarts and "Clear finished" remove them.

## Scope
- **In scope:**
  - the Orca panel
  - the status bar item
  - the two settings
  - transcript reading for Claude leads, subagents and workers
  - Orca agent state for every agent kind
  - Focus buttons
- **Out of scope:**
  - answering permission prompts from the panel
  - the task gate
  - the `usage`, `compact` and `permission_mode` tools
  - launching, stopping or resuming agents
  - agents on SSH or WSL hosts
  - workers from other projects
  - agents Orca never ran in a pane (`claude -p` from a script, sessions in another terminal app)
  - transcript detail for agents other than Claude
- **Must stay unchanged:**
  - the Claude Code ai-workflow mod and its agent teams pane
  - the transcripts and `tmp/team` run state files, which are read only
  - the pomodoro plugin

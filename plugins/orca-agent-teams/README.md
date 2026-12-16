# Agent teams (Orca plugin)

An Orca plugin that adds an **Agent teams** panel to the right sidebar. It shows the Claude sessions of the focused workspace (the lead of each, its subagents, tokens and cost), the agents running in the project's other workspaces, and which agent needs you. A status bar item counts running agents while the panel is closed.

This is an Orca plugin, not a Claude Code plugin: it is not listed in the repo's `.claude-plugin/marketplace.json`.

## What it shows

- **Panel, with no workspace focused:** "Open a workspace".
- **Panel, with no agents:** "No agents running in this workspace".
- **One section per Claude terminal** of the focused workspace, most recently active first. Each has a box for the lead and one per in-process subagent, with status (running, completed, failed, killed, or needs you), model, effort, steps, the current tool call and the running time. Subagents stay listed with their final status until the lead's terminal closes.
- **Tokens and cost**, by kind (in, out, cache read, cache write), per agent and per section.
- **Team mode:** the section header shows the run mode from `/orchestrator` (team mode, fallback mode or per-task flow), and each engineer's box shows tasks done of planned.
- **Session log** (with Log On): the last 10 events of a section, with the time and the agent each belongs to. A failed call is marked with ✗.
- **Workers:** every agent running in another workspace of the same project, including background agents. Each row shows the agent kind, workspace, task title, state and time in that state. A Claude worker also shows model, tokens, cost and current tool. Finished workers keep their row with the outcome (success, failure or cancelled) and duration until Orca restarts or you press **Clear finished**.
- **Needs you:** an agent that is blocked or waiting on you turns yellow and shows its pending call when the transcript has it. **Focus** moves you to its terminal, where you answer. The panel never answers, approves or denies anything.
- **Non-Claude agents** in the focused workspace (for example Codex) get a row like a worker's, without transcript detail.
- **Secrets:** values of variables whose names contain KEY, TOKEN, SECRET, PASSWORD or SESSION are shown as `•••`.

Agents from the ai-workflow plugin show their icon in the box when Icons On is on. Agents from other plugins show none.

## Requirements

- Orca 1.4.259 or later (`engines.orca` in `orca-plugin.json`).
- Claude Code sessions, for the transcript detail. Other agents still appear, with the fields Orca reports.

## Install and load

Orca can't install a plugin from a repo subfolder by URL, so this repo is its own Orca catalog (`orca-catalog.json` at the root). Add the catalog once, then install from it:

```sh
orca plugin catalog add linkrjr/ai-workflow     # approve with the --approve token it prints
orca plugin install linkrjr.agent-teams         # approve with the --approve token it prints
orca plugin open linkrjr.agent-teams
```

From a checkout of this repo, for development:

```sh
orca plugin dev load plugins/orca-agent-teams   # development folder, reloads on file changes
orca plugin dev watch plugins/orca-agent-teams  # the same, and streams logs until Ctrl-C
orca plugin open local.agent-teams
```

A folder install (`orca plugin install plugins/orca-agent-teams`, a path on the Orca host) also works; it is keyed `local.agent-teams`.

To release a new version: bump `version` in `orca-plugin.json`, merge it to `main`, run `orca plugin release-entry plugins/orca-agent-teams` on `main`, and add the printed entry at the front of this plugin's `releases` in the root `orca-catalog.json`. Merge with a merge commit, not a squash, so the pinned commit stays on `main`.

Orca asks you to approve the plugin before it runs code. It asks for these capabilities:

- `workspace:read`, `agent:read`: read the focused workspace and its agents.
- `storage:own`, `settings:own`: the plugin's own storage and its two settings.
- `workspace:write`: needed only by `terminal.focus`, which the Focus buttons use. The plugin calls no other write method.

Approve with the fingerprint Orca prints (`--approve <fingerprint>`) only if you are happy with that list.

## Settings

Both are in Orca's Settings, under this plugin, and both are on by default:

| Setting | Effect |
|---|---|
| **Icons On** | Team icon in the panel header, and the icon of each ai-workflow agent in its box. |
| **Log On** | The collapsible session log in each section. |

Changing either updates the open panel without a reload.

## Status bar item

The item shows `<n> running` while any agent in the focused workspace or the project's workers is running, and `· <m> needs you` in the warning tone while any of them needs you. It is hidden when nothing is running.

Clicking it runs Orca's built-in `sidebar.right.toggle` action, which toggles the right sidebar. Orca's plugin API cannot open one specific panel, so pick the **Agent teams** tab there. The item's tooltip says so.

## Where transcripts are read from

Claude writes each session's transcript as `<session id>.jsonl`, with subagent transcripts in `<session id>/subagents/`. The plugin looks for a session's file in every one of these `projects` folders:

- `~/.claude/projects`
- `~/.claude/<name>/projects` for each other folder in `~/.claude`
- `<CLAUDE_CONFIG_DIR>/projects` for each `CLAUDE_CONFIG_DIR` Orca launched an agent with while the plugin was running. These are kept in the plugin's storage, so they are still searched after a restart.

Team mode reads `tmp/team/<run>/state.md` in the workspace, newest file first.

A terminal whose transcript is not found yet shows "Waiting for transcript…". A transcript that can't be read or parsed shows an error in its own section; the other sections keep updating.

## Read-only

The plugin opens transcripts and run state for reading only. It never writes to a transcript, to `tmp/team`, or to any file in a workspace. It does not type into a terminal, and it does not launch, stop or resume an agent.

## Refresh

The worker re-reads Orca's agent state and the transcripts every second, and also on Orca's workspace and agent-status events. The panel is at most about two seconds behind. The status bar item updates while the panel is closed.

## Develop

Run these from `plugins/orca-agent-teams`:

```sh
orca plugin types .                                           # writes .orca/types (gitignored); needed once, and after a fresh clone
orca plugin test . && orca plugin check . && tsc --noEmit -p .
```

`orca plugin test` and `orca plugin check` run the plugin's code on this machine, unsandboxed, so run them only on code you trust.

Where things live in `src/`:

| File | Holds |
|---|---|
| `worker.ts` | The worker: refresh timer, status bar item, settings, Focus, Clear finished. |
| `orca-state.ts` | Reads the focused workspace, its agents and the project's worker agents from Orca. |
| `sessions.ts`, `transcript.ts`, `transcript-files.ts` | Finding and reading transcripts, and the lead and subagent views. |
| `workers.ts` | Keeps finished worker rows between refreshes. |
| `needs.ts`, `status-bar.ts`, `log.ts`, `tasks.ts`, `run-state.ts` | Needs-you state, the status bar text, the session log, team-mode task counts and run mode. |
| `format.ts`, `icons.ts` | Prices and cost math, secret masking, tool-call text, agent icons. |
| `protocol.ts` | The types the worker and the panel exchange. |
| `panel.tsx` | The panel. |

`format.ts` holds the price table, dated in a comment, and its cost math is copied from `plugins/ai-workflow/hooks/register.tsx`. The plugin does not import from `plugins/ai-workflow`. When prices or those rules change in the Claude Code pane, change both copies. A model missing from the table costs $0.

Orca's plugin reference: https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md

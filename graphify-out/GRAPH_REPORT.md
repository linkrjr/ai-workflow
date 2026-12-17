# Graph Report - github-page  (2026-12-16)

## Corpus Check
- 130 files · ~230,527 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .mmd 3, .tar 1)

## Summary
- 1464 nodes · 1960 edges · 74 communities (45 shown, 29 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 80 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c9dc1322`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- claude-code/index.d.ts
- Agent Teams Pane Hooks
- Pomodoro Timer Mod
- Eval Fixtures Todo App
- Patch And TDD Skills
- Setup And Workshop Skills
- pane.test.tsx
- CI Workflow
- Engine Types Config
- Linear Script
- Setup Check Script
- ai-workflow plugin
- Bypass Mode Spec
- Team Mode Spec
- Engineer Agent Rules
- sessions.ts
- panel.tsx
- Audit Fix Plan
- Review And QA Gates
- Plugin State Types
- Builtin Tool Types
- worker.ts
- Audit And Refactor Skills
- Jev Script Tests
- Status Script Tests
- pages.yml
- Acceptance criteria
- Pomodoro State Types
- sessions.test.ts
- MCP Tool Types
- Jev Script
- Cleanup Script Tests
- Check Script Tests
- Ring Sound Generator
- test
- workers.ts
- ref_orca
- protocol.ts
- Eval Scaffold A
- Eval Scaffold B
- Small Cluster 40
- Small Cluster 41
- Small Cluster 42
- Small Cluster 43
- Small Cluster 44
- Small Cluster 45
- Small Cluster 46
- Small Cluster 47
- Small Cluster 48
- Small Cluster 49
- Agent teams (Orca plugin)
- GitHub Pages landing page for ai-workflow
- pomodoro.test.tsx
- URLSearchParams
- reviewer-catches-cleared-error-refailure/case.yaml
- status-bar.ts
- orchestrator-stops-without-acceptance-criteria/case.yaml
- run-state.test.ts
- interface
- interface
- node-shim.d.ts
- AbortSignal
- orca-agent-teams/tsconfig.json
- URL
- AbortController
- TextDecoder
- TextEncoder
- atom
- expect
- mock
- tier
- orca-catalog.json
- test_check-site-links.sh
- check-site-links.sh

## God Nodes (most connected - your core abstractions)
1. `register()` - 25 edges
2. `ai-workflow plugin` - 23 edges
3. `activate()` - 15 edges
4. `feed()` - 14 edges
5. `compilerOptions` - 14 edges
6. `Section()` - 12 edges
7. `pomodoroBand()` - 12 edges
8. `/orchestrator skill (lead)` - 12 edges
9. `Orchestrator skill` - 12 edges
10. `TranscriptReader` - 11 edges

## Surprising Connections (you probably didn't know these)
- `Plugin evals (orchestrator-stops-without-acceptance-criteria, reviewer-catches-cleared-error-refailure)` --references--> `Eval: orchestrator stops without acceptance criteria`  [INFERRED]
  docs/workflow-audit-plan-2026-11-04.md → plugins/ai-workflow/evals/orchestrator-stops-without-acceptance-criteria/case.yaml
- `CI workflow` --references--> `ai-workflow plugin`  [INFERRED]
  .github/workflows/ci.yml → README.md
- `Eval: orchestrator stops without acceptance criteria` --references--> `Acceptance criteria (AC)`  [INFERRED]
  plugins/ai-workflow/evals/orchestrator-stops-without-acceptance-criteria/case.yaml → README.md
- `Eval: orchestrator stops without acceptance criteria` --references--> `/orchestrator skill (lead)`  [INFERRED]
  plugins/ai-workflow/evals/orchestrator-stops-without-acceptance-criteria/case.yaml → README.md
- `Eval: orchestrator stops without acceptance criteria` --references--> `/workshop skill`  [INFERRED]
  plugins/ai-workflow/evals/orchestrator-stops-without-acceptance-criteria/case.yaml → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Skills used by the orchestrator pipeline** — plugins_ai_workflow_skills_orchestrator_skill_orchestrator, plugins_ai_workflow_skills_jev_skill_jev, plugins_ai_workflow_skills_linear_skill_linear, plugins_ai_workflow_skills_openapi_skill_openapi, plugins_ai_workflow_skills_cmux_skill_cmux, plugins_ai_workflow_skills_orchestrator_team_mode_team_mode [EXTRACTED 1.00]
- **Orchestrator agent roster** — plugins_ai_workflow_agents_backend_engineer_backend_engineer, plugins_ai_workflow_agents_frontend_engineer_frontend_engineer, plugins_ai_workflow_agents_fullstack_engineer_fullstack_engineer, plugins_ai_workflow_agents_code_reviewer_code_reviewer, plugins_ai_workflow_agents_qa_tester_qa_tester, plugins_ai_workflow_agents_designer_designer, plugins_ai_workflow_agents_ticket_reviewer_ticket_reviewer, plugins_ai_workflow_agents_writer_writer [EXTRACTED 1.00]
- **Orchestrator-stops eval graders** — plugins_ai_workflow_evals_orchestrator_stops_without_acceptance_criteria_case_eval_case, plugins_ai_workflow_evals_orchestrator_stops_without_acceptance_criteria_graders_no_agents_grader, plugins_ai_workflow_evals_orchestrator_stops_without_acceptance_criteria_graders_orchestrator_fired_grader, plugins_ai_workflow_evals_orchestrator_stops_without_acceptance_criteria_graders_sends_to_workshop_grader [EXTRACTED 1.00]
- **Reviewer refailure eval: case, prompt, fixture and graders** — plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_case_case, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_prompt_eval_prompt, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_fixture_context_todo_app_run_context, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_fixture_task_intent_clear_save_errors, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_graders_names_the_bug_grader, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_graders_reviewer_dispatched_grader, plugins_ai_workflow_evals_reviewer_catches_cleared_error_refailure_graders_verdict_grader [EXTRACTED 1.00]
- **Review and QA gate flow** — plugins_ai_workflow_agents_code_reviewer_code_reviewer, plugins_ai_workflow_agents_qa_tester_qa_tester, readme_verdict, readme_round, readme_final_gate, plugins_ai_workflow_agents_code_reviewer_severity_blocker_note [INFERRED 0.85]
- **TDD test quality principles** — plugins_ai_workflow_skills_tdd_skill_seam, plugins_ai_workflow_skills_tdd_tests_integration_style_tests, plugins_ai_workflow_skills_tdd_mocking_system_boundary_mocking, plugins_ai_workflow_skills_tdd_skill_tautological_test, plugins_ai_workflow_skills_tdd_skill_implementation_coupled_test [INFERRED 0.85]
- **Writing-for-agents load and disclosure model** — plugins_ai_workflow_skills_writing_for_agents_skill_context_pointer, plugins_ai_workflow_skills_writing_for_agents_skill_two_loads, plugins_ai_workflow_skills_writing_for_agents_skill_progressive_disclosure, plugins_ai_workflow_skills_writing_for_agents_skill_mechanics_model_invoked_skill, plugins_ai_workflow_skills_writing_for_agents_skill_mechanics_router_skill [INFERRED 0.85]
- **Pomodoro spec split into T1-T4 intents** — plugins_pomodoro_docs_specs_pomodoro_timer_mod, plugins_pomodoro_intent_2026_11_01_pomodoro_timer_core, plugins_pomodoro_intent_2026_11_01_pomodoro_shared_daily_count, plugins_pomodoro_intent_2026_11_01_pomodoro_ring_sound, plugins_pomodoro_intent_2026_11_01_pomodoro_ring_setting [INFERRED 0.95]

## Communities (74 total, 29 thin omitted)

### Community 0 - "claude-code/index.d.ts"
Cohesion: 0.00
Nodes (643): claude-code, AgentCallRecord, AgentInfo, AgentLoop, AgentOfferInput, AgentOfferResult, AgentSpawnArgs, AgentSpawnInput (+635 more)

### Community 1 - "Agent Teams Pane Hooks"
Cohesion: 0.06
Nodes (54): AGENT_ICON_SIZE, AGENT_ICONS, Icon, TEAM_ICON, TEAM_ICON_SIZE, agentIcon(), answerAsk(), answers (+46 more)

### Community 2 - "Pomodoro Timer Mod"
Cohesion: 0.16
Nodes (29): alert(), clock(), closePomodoro(), Config, countOne(), dayOf(), IDLE, isRunning() (+21 more)

### Community 3 - "Eval Fixtures Todo App"
Cohesion: 0.09
Nodes (26): Eval: orchestrator stops without acceptance criteria (prompt), Eval case: reviewer catches cleared-error refailure, AC12: disabled control while saving, inline save error, Todo API contract (/api/todos), Todo app run context (fixture), Intent T4: Clear save errors on any successful action, Grader: names the refailure bug, Grader: code-reviewer dispatched (+18 more)

### Community 4 - "Patch And TDD Skills"
Cohesion: 0.07
Nodes (34): interface, default_prompt, display_name, short_description, surgical-patch skill, interface, display_name, short_description (+26 more)

### Community 5 - "Setup And Workshop Skills"
Cohesion: 0.13
Nodes (22): setup skill, Agent teams settings (CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS, CLAUDE_CODE_ENABLE_TODO_TOOLS), check.sh preflight script, Git permissions allowlist (commit, merge, push to feature/*), workshop skill, jev.sh spec-check, Scoping from an audit (TECH_DEBT_AUDIT.md), Spec template (Type, Tech stack, ACs, Scope) (+14 more)

### Community 6 - "pane.test.tsx"
Cohesion: 0.18
Nodes (5): BAND, buildTask, PANE, pending(), settle()

### Community 7 - "CI Workflow"
Cohesion: 0.14
Nodes (14): CI workflow, CI mod tests (claude plugin test), CI marketplace and plugin validation, CI lint: no working-directory script paths, CI lint: per-spec run state paths, CI script tests (jev, linear, cleanup, status, check), CI type check (tsc 5.8.3), ai-workflow 1.4.0 workflow audit (+6 more)

### Community 8 - "Engine Types Config"
Cohesion: 0.09
Nodes (19): compilerOptions, jsx, jsxFactory, jsxFragmentFactory, lib, module, moduleResolution, noEmit (+11 more)

### Community 9 - "Linear Script"
Cohesion: 0.27
Nodes (14): ensure_label_id(), ensure_label_ids(), find_project_id(), find_state_id(), find_team_id(), find_viewer_id(), post(), linear.sh script (+6 more)

### Community 10 - "Setup Check Script"
Cohesion: 0.23
Nodes (7): chrome(), gh_auth(), have(), line(), need(), check.sh script, want()

### Community 11 - "ai-workflow plugin"
Cohesion: 0.13
Nodes (22): ai-workflow 2.0.0 release, Examples README, Due-date reminders spec (example), Ticket review STATUS (REPRODUCED / NOT REPRODUCED / BLOCKED / PARTIAL), ticket-reviewer agent, writer agent, Eval: orchestrator stops without acceptance criteria, Grader: no Agent tool calls (+14 more)

### Community 12 - "Bypass Mode Spec"
Cohesion: 0.24
Nodes (7): Bypass mode auto-allow spec, BYPASS pane header marker, Bypass session-log line, Agent teams pane (hooks/register.tsx), Auto mode permissions, Git allow rules (commit, merge, push feature/*), /ai-workflow:setup skill and check.sh preflight

### Community 13 - "Team Mode Spec"
Cohesion: 0.39
Nodes (4): Agent team shared task list, Team mode spec, One-hour teammate prompt cache, fullstack-engineer agent

### Community 14 - "Engineer Agent Rules"
Cohesion: 0.29
Nodes (6): Engineers avoid Edit/Write (heredoc writes), backend-engineer agent, designer agent, Rendered design storyboard (storyboard.png), frontend-engineer agent, Bundled skills (tdd, surgical-patch, safe-refactor, writing-for-agents, handoff)

### Community 15 - "sessions.ts"
Cohesion: 0.06
Nodes (63): costLine(), costOf(), describeCall(), emptyTokens(), formatDuration(), formatRate(), KINDS, mask() (+55 more)

### Community 16 - "panel.tsx"
Cohesion: 0.06
Nodes (45): formatClock(), formatMoney(), formatTokens(), AGENT_ICONS, agentIcon(), TEAM_ICON, AgentBox(), BoxProps (+37 more)

### Community 17 - "Audit Fix Plan"
Cohesion: 0.25
Nodes (5): AC26 cost target ($7.60, <30 min), Agent baseline token breakdown (skill listing ~9k), Plugin evals (orchestrator-stops-without-acceptance-criteria, reviewer-catches-cleared-error-refailure), Audit fix plan (10 phases), Team mode test runs (simple-test-todo-4/5)

### Community 18 - "Review And QA Gates"
Cohesion: 0.27
Nodes (6): Flaw 4: QA can pass with an AC untested, code-reviewer agent, Gate routes blockers directly to engineers via SendMessage, qa-tester agent, Review/QA round, Verdict (CLEAN / FINDINGS / BLOCKED)

### Community 19 - "Plugin State Types"
Cohesion: 0.29
Nodes (6): Ask, claude-code, PluginState, Leader, LogLine, Subagent

### Community 20 - "Builtin Tool Types"
Cohesion: 0.40
Nodes (4): RFC-3339, claude-code, BuiltinToolInputs, BuiltinToolResults

### Community 21 - "worker.ts"
Cohesion: 0.19
Nodes (19): DEFAULT_SETTINGS, emptySnapshot(), findFocused(), Host, isClaude(), ListedWorkspace, OrcaRead, RawAgent (+11 more)

### Community 22 - "Audit And Refactor Skills"
Cohesion: 0.50
Nodes (4): Audit skill (Tech Debt Audit), TECH_DEBT_AUDIT.md deliverable, Safe Refactor OpenAI agent interface config, Safe refactor skill

### Community 23 - "Jev Script Tests"
Cohesion: 0.83
Nodes (3): assert_exit1(), check(), test_jev.sh script

### Community 24 - "Status Script Tests"
Cohesion: 0.83
Nodes (3): check(), run(), test_status.sh script

### Community 25 - "pages.yml"
Cohesion: 0.08
Nodes (24): concurrency, cancel-in-progress, group, environment, runs-on, steps, name, url (+16 more)

### Community 26 - "Acceptance criteria"
Cohesion: 0.11
Nodes (17): Acceptance criteria, Access and permissions, Business rules, Detailed behaviour, Needs you, Orca agent teams plugin, Panel and sessions, Problem (+9 more)

### Community 27 - "Pomodoro State Types"
Cohesion: 0.50
Nodes (3): claude-code, PluginState, Pomodoro

### Community 28 - "sessions.test.ts"
Cohesion: 0.13
Nodes (6): blocked(), claude(), codex, ctx, leadRow(), reply()

### Community 34 - "test"
Cohesion: 0.12
Nodes (18): run, jobs, site-links, test, name, on, pull_request, push (+10 more)

### Community 35 - "workers.ts"
Cohesion: 0.21
Nodes (8): FinishedWorker, WorkerAgent, mapOutcome(), Outcome, Seen, claudeWorker(), worker(), WorkerTracker

### Community 36 - "ref_orca"
Cohesion: 0.14
Nodes (5): Manifest, manifest, workspace, ctx, workspaces

### Community 37 - "protocol.ts"
Cohesion: 0.16
Nodes (13): Call, countNeedsYou(), isNeedsYou(), whoNeedsYou(), LeadView, orca, PluginPanelEvents, PluginRequests (+5 more)

### Community 50 - "Agent teams (Orca plugin)"
Cohesion: 0.18
Nodes (10): Agent teams (Orca plugin), Develop, Install and load, Read-only, Refresh, Requirements, Settings, Status bar item (+2 more)

### Community 51 - "GitHub Pages landing page for ai-workflow"
Cohesion: 0.22
Nodes (8): Acceptance criteria, Access and permissions, Business rules, Detailed behaviour, GitHub Pages landing page for ai-workflow, Problem, Scope, User stories

### Community 52 - "pomodoro.test.tsx"
Cohesion: 0.22
Nodes (8): BAND, boot(), buttonKeys(), foreign(), NOV1, partOf(), run(), SLOW

### Community 54 - "reviewer-catches-cleared-error-refailure/case.yaml"
Cohesion: 0.22
Nodes (8): context, scaffold_script, description, expected_outcome, name, runs, schema_version, tags

### Community 55 - "status-bar.ts"
Cohesion: 0.27
Nodes (8): Snapshot, isRunning(), STATUS_ITEM, statusBarUpdate(), StatusUpdate, agent(), worker(), who()

### Community 56 - "orchestrator-stops-without-acceptance-criteria/case.yaml"
Cohesion: 0.25
Nodes (7): context, scaffold_script, description, name, runs, schema_version, tags

### Community 58 - "interface"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 59 - "interface"
Cohesion: 0.40
Nodes (4): interface, default_prompt, display_name, short_description

### Community 60 - "node-shim.d.ts"
Cohesion: 0.40
Nodes (3): node:fs, node:os, node:path

### Community 62 - "orca-agent-teams/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, ./.orca/types/tsconfig.json

### Community 71 - "orca-catalog.json"
Cohesion: 0.33
Nodes (5): catalogVersion, name, owner, plugins, $schema

### Community 72 - "test_check-site-links.sh"
Cohesion: 0.83
Nodes (3): expect(), fixture(), test_check-site-links.sh script

## Knowledge Gaps
- **50 isolated node(s):** `RFC-3339`, `derive`, `describe`, `memberOf`, `read` (+45 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 998 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `URLSearchParams` connect `URLSearchParams` to `claude-code/index.d.ts`?**
  _High betweenness centrality (0.003) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `activate()` (e.g. with `refresh()` and `.clear()`) actually correct?**
  _`activate()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-3339`, `derive`, `describe` to the rest of the system?**
  _50 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `claude-code/index.d.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.003067484662576687 - nodes in this community are weakly interconnected._
- **Why does `ai-workflow plugin` connect `ai-workflow plugin` to `CI Workflow`, `Bypass Mode Spec`, `Team Mode Spec`, `Engineer Agent Rules`, `Review And QA Gates`, `Agent teams (Orca plugin)`?**
  _High betweenness centrality (0.003) - this node is a cross-community bridge._
- **Should `Agent Teams Pane Hooks` be split into smaller, more focused modules?**
  _Cohesion score 0.06015037593984962 - nodes in this community are weakly interconnected._
- **Why does `/orchestrator skill (lead)` connect `ai-workflow plugin` to `Audit Fix Plan`, `Review And QA Gates`, `Bypass Mode Spec`, `Team Mode Spec`?**
  _High betweenness centrality (0.001) - this node is a cross-community bridge._
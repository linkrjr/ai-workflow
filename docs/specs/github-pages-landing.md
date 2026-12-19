# GitHub Pages landing page for ai-workflow

Type: FEATURE
Tech stack: Plain static HTML + CSS (no build step; the only JavaScript is the GoatCounter visit counter), published to GitHub Pages by a GitHub Actions workflow; link check runs in the existing GitHub Actions CI with bash.

## Problem
The ai-workflow marketplace is only discoverable through its long README on GitHub. A short public landing page at https://linkrjr.github.io/ai-workflow/ gives new users a one-screen pitch of the /workshop → /orchestrator pipeline and the exact commands to install it.

## User stories
- As a developer evaluating Claude Code plugins, I can open one page and understand what ai-workflow does and how its pipeline runs, so that I can decide whether to install it.
- As a new user, I can copy the install commands from the page, so that I can get started without reading the full README.
- As a visitor, I can see that the marketplace also offers pomodoro and orca-agent-teams, so that I can find them.
- As the maintainer, I get a failing CI check when the page links to a repo file or local asset that no longer exists, so that the page doesn't silently break.

## Acceptance criteria
- AC1: After a push to main that changes the site folder, a Pages workflow publishes the page and it is served at https://linkrjr.github.io/ai-workflow/.
- AC2: The Pages workflow can also be started manually, and does not run on pushes to main that leave the site folder unchanged.
- AC3: The page has, in this order: a hero (name, one-sentence pitch, links to the GitHub repo and to Install), a "How it works" section showing /workshop → /orchestrator and the orchestrator stages (Prepare → Design → Implement → Review/QA → Document → Report), an "Agents" section listing ticket-reviewer, designer, backend-engineer, frontend-engineer, fullstack-engineer, code-reviewer, qa-tester and writer with one line each, an "Other commands" section covering /audit, /openapi and /ai-workflow:setup, an "Install" section, an "Also in this marketplace" section, and a footer.
- AC4: The Install section shows exactly these three commands as copyable text in a code block: `/plugin marketplace add linkrjr/ai-workflow`, `/plugin install ai-workflow@ai-workflow`, `/ai-workflow:setup`, followed by a link to the README's setup section.
- AC5: "Also in this marketplace" lists pomodoro (one line, with its install command `/plugin install pomodoro@ai-workflow`) and orca-agent-teams (one line, noting it is an Orca plugin, linking to its README on GitHub).
- AC6: The footer shows the MIT licence and the owner name, and links to the GitHub repo.
- AC7: The page loads no web fonts and no resource from any other origin (no CDN), except the GoatCounter visit-count script (gc.zgo.at, reporting to ai-workflow.goatcounter.com); every other asset is served from the site itself.
- AC8: The page uses a light theme when the visitor's system is in light mode and a dark theme when it is in dark mode; text meets WCAG AA contrast (4.5:1 for body text) in both.
- AC9: The page is readable without horizontal scrolling at 360 px viewport width and at desktop widths; long command lines in code blocks scroll inside their block instead of widening the page.
- AC10: The page shows no plugin version number.
- AC11: The page has a title, a meta description and a favicon served from the site.
- AC12: A CI check fails when any link on the page to a file in this repo (on GitHub) or to a local asset points to a path that does not exist in the repo, and passes otherwise; it runs on pull requests and pushes to main.
- AC13: The README has one line near its top linking to https://linkrjr.github.io/ai-workflow/.
- AC14: The plugin's declared homepage still points to the GitHub repo, and no existing CI step, spec, audit or plugin file is changed apart from the README link line and the new CI check.

## Detailed behaviour
One static page, no navigation beyond in-page anchors (the hero's Install link jumps to the Install section).

- Hero: product name "ai-workflow", a one-sentence pitch (turn a feature idea into shipped, reviewed, documented code with Claude Code), a "View on GitHub" link and an "Install" anchor link.
- How it works: two steps — /workshop interviews you into an approved spec; /orchestrator runs that spec through a lead and subagents — then the stage sequence Prepare → Design → Implement → Review/QA → Document → Report, with a note that code review and QA are mandatory gates and Jev signals are optional and advisory.
- Agents: one line per agent describing its role, matching the README's descriptions.
- Other commands: /audit (tech-debt audit), /openapi (OpenAPI spec for public endpoints), /ai-workflow:setup (checks and installs prerequisites).
- Install: the three commands (AC4) and a README link for prerequisites.
- Also in this marketplace: pomodoro and orca-agent-teams (AC5).
- Footer: licence, owner, repo link.

States: the page is static, so there are no loading or empty states. If GitHub Pages is not enabled for the repo, the workflow run fails and nothing is published; enabling Pages (source: GitHub Actions) is a one-time maintainer step documented in the pull request.

## Access and permissions
The page is public and read-only. Only pushes to main (or a maintainer's manual run) publish it.

## Business rules
- Content is written by hand from the README; the page carries no version number so it does not go stale on releases.
- No JavaScript of its own, so there is no copy-to-clipboard button; commands are selectable text.
- The link check covers repo-file links and local assets only; it does not fetch external URLs.

## Scope
- In scope: the landing page and its assets in a new top-level site folder, the Pages deploy workflow, the CI link check, one README link line.
- Out of scope: multi-page docs, rendering the README, search, a theme toggle, copy buttons, analytics beyond the GoatCounter visit count, a custom domain, changing plugin.json's homepage, enabling Pages in repo settings (manual maintainer step).
- Must stay unchanged: plugin and marketplace manifests, existing CI steps, everything under docs/ (specs and audits must not be published), all plugin code and prompts.

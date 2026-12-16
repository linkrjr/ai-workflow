// Icons of the ai-workflow agents (PNGs copied from plugins/ai-workflow/assets/icons).
// Only that plugin's agents have one; an agent from another plugin shows none.
export const TEAM_ICON = 'assets/icons/team.png'

const AGENT_ICONS: Record<string, string> = {
  'ticket-reviewer': 'ticket-reviewer.png',
  designer: 'designer.png',
  'backend-engineer': 'backend-engineer.png',
  // no icon of its own yet: the backend one, as in the Claude Code pane
  'fullstack-engineer': 'backend-engineer.png',
  'frontend-engineer': 'frontend-engineer.png',
  'code-reviewer': 'code-reviewer.png',
  'qa-tester': 'qa-tester.png',
  writer: 'writer.png'
}

/** The icon of an `ai-workflow:<name>` agent type, or undefined. */
export function agentIcon(type: string): string | undefined {
  if (!type.startsWith('ai-workflow:')) return undefined
  const file = AGENT_ICONS[type.slice('ai-workflow:'.length)]
  return file ? `assets/icons/${file}` : undefined
}

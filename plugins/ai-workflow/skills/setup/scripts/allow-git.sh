#!/usr/bin/env bash
# The git allow rules the orchestrator's agents need, so they don't stop for a permission prompt
# on every commit, fetch, worktree or push.
#   allow-git.sh --global    add them to the user settings, for every project
#                            (${CLAUDE_CONFIG_DIR:-~/.claude}/settings.json)
#   allow-git.sh --project   add them to .claude/settings.local.json in the current folder
#   allow-git.sh --check     exit 0 when every rule is already in one of those files (or .claude/settings.json)
#   allow-git.sh --list      print the rules
# Keeps everything already in the file. Force pushes stay denied.
set -euo pipefail

cfg="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"

allow=(
  'Bash(git add *)'
  'Bash(git commit *)'
  'Bash(git merge *)'
  'Bash(git fetch *)'
  'Bash(git pull --ff-only*)'
  'Bash(git switch *)'
  'Bash(git worktree *)'
  'Bash(git push)'
  'Bash(git push -u origin feature/*)'
  'Bash(git push -u origin task/*)'
  'Bash(git push -u origin team/*)'
  'Bash(git push origin HEAD:feature/*)'
  'Bash(git push origin HEAD:task/*)'
  'Bash(git push origin --delete team/*)'
  'Bash(git -C * fetch *)'
  'Bash(git -C * worktree *)'
  'Bash(git -C * show *)'
)
# A trailing * also matches extra flags, so these keep force pushes out of the rules above.
deny=(
  'Bash(git push* --force)'
  'Bash(git push* --force *)'
  'Bash(git push* -f)'
  'Bash(git push* -f *)'
  'Bash(git push* +*)'
)

files=("$cfg/settings.json" .claude/settings.json .claude/settings.local.json)

case "${1:-}" in
  --list) printf 'allow %s\n' "${allow[@]}"; printf 'deny  %s\n' "${deny[@]}" ;;
  --check)
    for r in "${allow[@]}"; do grep -qsF "\"$r\"" "${files[@]}" || exit 1; done ;;
  --global | --project)
    command -v jq >/dev/null || { echo "allow-git.sh: needs jq" >&2; exit 1; }
    if [[ $1 == --global ]]; then f="$cfg/settings.json"; else f=.claude/settings.local.json; fi
    mkdir -p "$(dirname "$f")"
    [[ -s $f ]] || echo '{}' > "$f"
    tmp=$(mktemp)
    jq '
      def add($xs): reduce $xs[] as $x (. // []; if index([$x]) then . else . + [$x] end);
      ($ARGS.positional | index("::deny::")) as $i
      | .permissions.allow |= add($ARGS.positional[:$i])
      | .permissions.deny  |= add($ARGS.positional[$i+1:])
    ' "$f" --args "${allow[@]}" ::deny:: "${deny[@]}" > "$tmp"
    cat "$tmp" > "$f" && rm -f "$tmp" # keeps a symlinked settings file a symlink
    echo "git rules written to $f" ;;
  *) echo "usage: allow-git.sh --global|--project|--check|--list" >&2; exit 2 ;;
esac

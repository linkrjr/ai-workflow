#!/usr/bin/env bash
# Tests check-site-links.sh against throwaway repo layouts.
set -u

script=$(cd "$(dirname "$0")" && pwd)/check-site-links.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0
R=https://github.com/linkrjr/ai-workflow

# fixture <name> <html>: a fake repo with the files the good page points to.
fixture() {
  mkdir -p "$tmp/$1/site" "$tmp/$1/plugins/orca-agent-teams"
  touch "$tmp/$1/README.md" "$tmp/$1/plugins/orca-agent-teams/README.md" \
        "$tmp/$1/site/style.css" "$tmp/$1/site/favicon.svg"
  printf '%s\n' "$2" > "$tmp/$1/site/index.html"
}

# expect <name> <0|1> <html>
expect() {
  fixture "$1" "$3"
  out=$(cd "$tmp/$1" && bash "$script" 2>&1)
  code=$?
  if [ "$code" -ne "$2" ]; then
    echo "FAIL: $1 (exit $code, wanted $2)"; echo "$out"; fails=1
  else
    echo "ok: $1"
  fi
  if [ "$2" -eq 1 ] && ! printf '%s' "$out" | grep -q 'BROKEN'; then
    echo "FAIL: $1 did not list the broken link"; echo "$out"; fails=1
  fi
}

good="<link rel=\"stylesheet\" href=\"style.css\"><link rel=\"icon\" href=\"favicon.svg\">
<a href=\"$R\">repo</a>
<a href=\"$R/blob/main/README.md#setup--prerequisites\">setup</a>
<a href=\"$R/blob/main/plugins/orca-agent-teams/README.md\">orca</a>
<a href=\"$R/tree/main/plugins/orca-agent-teams\">dir</a>
<a href=\"#install\">in page</a>
<a href=\"https://example.com/not-checked\">external</a>
<a href=\"mailto:a@b.c\">mail</a>"

expect good 0 "$good"
expect broken-repo-file 1 "$good
<a href=\"$R/blob/main/docs/missing.md\">x</a>"
expect broken-tree 1 "$good
<a href=\"$R/tree/main/plugins/nope\">x</a>"
expect broken-asset 1 "$good
<img src=\"missing.png\">"
expect broken-css 1 "<link rel=\"stylesheet\" href=\"gone.css\">"

# No html in site/: nothing to check, passes.
mkdir -p "$tmp/empty/site"
if (cd "$tmp/empty" && bash "$script" >/dev/null 2>&1); then echo "ok: empty site"; else echo "FAIL: empty site"; fails=1; fi

exit $fails

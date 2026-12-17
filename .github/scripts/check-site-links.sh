#!/usr/bin/env bash
# Checks the links in site/*.html. Run from the repo root.
#  - https://github.com/linkrjr/ai-workflow/(blob|tree)/<ref>/<path>: <path> must exist in the repo.
#  - relative links (no scheme, not //, # or mailto:): the file must exist under site/.
#  - every other URL is ignored and never fetched.
# Exits 1 and lists each broken link, 0 otherwise.
site=site
repo_url='https://github.com/linkrjr/ai-workflow'
broken=0

shopt -s nullglob
pages=("$site"/*.html)

for page in "${pages[@]}"; do
  while IFS= read -r link; do
    link=${link#*=}
    link=${link:1:${#link}-2}
    # HTML escapes & in attribute values, so the URL has to be unescaped before it is compared.
    link=${link//&amp;/&}

    case $link in
      "$repo_url"/blob/*|"$repo_url"/tree/*)
        rest=${link#"$repo_url"/}   # blob/<ref>/<path>[?q][#anchor]
        rest=${rest#*/}             # <ref>/<path>...
        path=${rest#*/}
        [ "$path" = "$rest" ] && continue   # no path after the ref: nothing to check
        path=${path%%#*}
        path=${path%%\?*}
        [ -z "$path" ] && continue
        if [ ! -e "$path" ]; then
          echo "BROKEN: $page: $link (no such path in the repo: $path)"
          broken=1
        fi
        ;;
      "" | \#* | //* | mailto:*) ;;
      [a-zA-Z]*:*) ;;               # any other scheme (https:, http:, data:, ...)
      *)
        path=${link%%#*}
        path=${path%%\?*}
        path=${path#/}
        [ -z "$path" ] && continue
        if [ ! -e "$site/$path" ]; then
          echo "BROKEN: $page: $link (no such file under $site/: $path)"
          broken=1
        fi
        ;;
    esac
  done < <(grep -oE "(href|src)=(\"[^\"]*\"|'[^']*')" "$page")
done

if [ "$broken" -ne 0 ]; then
  echo "Site link check failed."
  exit 1
fi
echo "Site link check passed (${#pages[@]} page(s))."

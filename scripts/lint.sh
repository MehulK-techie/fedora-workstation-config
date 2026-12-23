#!/usr/bin/env bash
# Syntax-check and lint every script in the repo (used by `just check` and CI).
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Every script in bin/ and assets/libexec/, sorted by its shebang, so a new
# one is checked without being listed here.
shopt -s nullglob
SHELL_FILES=(*.sh scripts/*.sh docs/overview/*.sh browser/*/*.sh core/*.sh profiles/hardware/*.sh apps/*.sh apps/*/install.sh tests/shell/*.sh)
PYTHON_FILES=(lib/mkworkstation/*.py apps/common/mkcommon/*.py tests/*.py tests/gui/*.py tests/shell/*.py scripts/*.py docs/overview/*.py)
for f in bin/* assets/libexec/*; do
    [[ -f "$f" ]] || continue
    case "$(head -n 1 "$f")" in
        *python3*) PYTHON_FILES+=("$f") ;;
        *bash*) SHELL_FILES+=("$f") ;;
    esac
done

for f in "${SHELL_FILES[@]}"; do
    bash -n "$f"
done
# -x -P SCRIPTDIR: follow the files a script sources (core/lib.sh) from its own folder
shellcheck -x -P SCRIPTDIR "${SHELL_FILES[@]}"

for f in "${PYTHON_FILES[@]}"; do
    python3 -c 'import ast, sys; ast.parse(open(sys.argv[1]).read(), sys.argv[1])' "$f"
done

# Python: real errors only (undefined names, unused imports and variables, syntax), where ruff is
# installed (CI installs it; locally: pipx install ruff).
if command -v ruff > /dev/null; then
    ruff check --no-cache --quiet --select F,E9 "${PYTHON_FILES[@]}"
fi

# GNOME Shell extensions: every .js file parses as an ES module (node --check; GJS's gi://
# imports aren't resolved, only the syntax is checked). Skipped where node isn't installed.
JS_COUNT=0
if command -v node > /dev/null; then
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    while IFS= read -r -d '' f; do
        cp "$f" "$tmp/check.mjs"
        node --check "$tmp/check.mjs" 2> "$tmp/err" || { echo "$f:" >&2; cat "$tmp/err" >&2; exit 1; }
        JS_COUNT=$((JS_COUNT + 1))
    done < <(find extensions -name '*.js' -print0)
fi

echo "✔ All ${#SHELL_FILES[@]} shell, ${#PYTHON_FILES[@]} Python and $JS_COUNT JavaScript files passed."

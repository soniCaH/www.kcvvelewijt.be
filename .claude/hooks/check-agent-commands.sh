#!/bin/bash
# Refuse the shell commands the repo's prose rules forbid an agent (#4009): R65, R71, R72, R178, R196, R197,
# R204, R205, R206. The rules are in check-agent-commands.py beside this file (its header lists them and the
# known gaps); this shim only skips the calls that cannot hold a rule and runs the Python.
#
# This hook runs on every Bash call of every session, so it FAILS OPEN: without python3, or when the Python
# crashes, it warns on stderr and lets the command through. A refusal is the Python's exit 2 and its message.
# Tested in apps/web/test/hooks/check-agent-commands.test.ts. `check-branch.sh` is the branch guard beside it.
set -uo pipefail

IFS= read -r -d '' INPUT

# Fast path: a command that holds none of the words any rule reads. A word must stand alone, so `github` or
# `light` do not count. The raw JSON writes a newline as `\n`: that and the quote characters are cleared first.
WORD='(gh|git|kill|kill-port|pkill|killall|fuser|prettier|sanity|next|turbo|pnpm|npm|npx|yarn|corepack|node|vr-docker|ALLOW_MAIN_COMMIT|VR_FULL_RUN)'
# The payload is JSON: `\\` is one backslash the shell reads, `\n` a newline. Both are set apart first, then the
# characters the shell drops are cleared (quotes, backslashes, `$` of `$'x'`), so `g''it`, `g$'i't` and `n\ext`
# read as the words they run, and a backslash before a newline joins the lines.
BS=$'\001'
SEEN=${INPUT//\\\\/$BS}
SEEN=${SEEN//"$BS"\\n/}
SEEN=${SEEN//\\[nrt]/ }
SEEN=${SEEN//[\'\"\\\$$BS]/}
[[ $SEEN =~ (^|[^[:alnum:]_])${WORD}([^[:alnum:]_-]|$) || $SEEN =~ vr: || $SEEN =~ (^|[^0-9])3000([^0-9]|$) ]] || exit 0

if ! command -v python3 >/dev/null 2>&1; then
  echo 'warning: the agent-command guard could not run (python3 not found); the command was not checked.' >&2
  exit 0
fi

printf '%s' "$INPUT" | python3 "${BASH_SOURCE[0]%/*}/check-agent-commands.py"
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 2 ]; then
  echo "warning: the agent-command guard crashed (exit $status); the command was not checked." >&2
  exit 0
fi
exit "$status"

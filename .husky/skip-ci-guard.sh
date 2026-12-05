#!/usr/bin/env bash
# Refuse a commit message that skips CI when the commit changes VR baselines (R70, #3973).
#
# GitHub CI has to run on a baseline commit, to verify the new baselines. When the newest commit of a
# pull request says `[skip ci]`, GitHub skips every pull_request workflow, the pull request job
# included, so that case can only be caught here, before the commit exists. The pull request job
# (scripts/check-pr-rules.mjs) still reads the older commits. Gap, one line: a commit made outside
# the hooks (`--no-verify`, the GitHub web editor) is not seen.
#
# Usage: skip-ci-guard.sh <commit message file>   (reads the staged files of the current repository)
set -uo pipefail

MESSAGE_FILE=${1:?usage: skip-ci-guard.sh <commit message file>}

# No `grep -q`: it can exit on the first match while `git diff` is still writing, and `pipefail` then
# reads the broken pipe as no match (a long staged list).
if git diff --cached --name-only | grep '^apps/web/test/vr/__snapshots__/' >/dev/null &&
  grep -Eiq '\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:[[:space:]]*true' "$MESSAGE_FILE"; then
  cat >&2 <<'MSG'

🚫 BLOCKED: this commit changes VR baselines and its message skips CI.

   Remove the skip marker ([skip ci], [ci skip], [no ci], [skip actions], skip-checks: true):
   visual regression must run to verify the new baselines.

MSG
  exit 1
fi

exit 0

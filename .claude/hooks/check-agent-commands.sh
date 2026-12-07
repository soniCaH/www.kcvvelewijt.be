#!/bin/bash
# Refuse the shell commands the repo's prose rules forbid an agent (#4009). One hook, nine rules,
# because they share one parse: a Bash tool call is read as JSON, split into commands (quote-aware,
# `bash -c` unwrapped, heredoc bodies set aside) and each command is held against the rules below.
# A refusal is exit 2 with the rule and the right way on stderr; Claude Code shows that to the agent.
#
#   R65  `gh issue list` / `gh pr list` carry `--limit`
#   R71  `git add -A` / `git add .`: stage by path
#   R72  never `ALLOW_MAIN_COMMIT=1` or `VR_FULL_RUN=1` (check-branch.sh lets the first through
#        for a human on purpose, so it cannot hold this rule)
#   R178 a commit message line never starts with `#` (-m, -F file, heredoc)
#   R196 a VR scoping pattern never holds `|`
#   R197 never a blanket checkout/restore/clean of `test/vr/__snapshots__/`
#   R204 never `pkill`/`killall`, never kill or start a server on port 3000
#   R205 never `sanity migration run` unless it says `--dry-run`
#   R206 never `prettier --write` on a wide glob or folder over `docs/design/mockups/`
#
# Tested in apps/web/test/hooks/check-agent-commands.test.ts: each rule refuses a sample and lets a
# safe command through. `.claude/hooks/check-branch.sh` is the branch guard beside it.
#
# Known gaps: a command built from a variable, a command substitution inside a double quote, `eval`,
# a `cd` inside a subshell, and a commit message written by a command run earlier in the same call.
# A rule whose shape cannot be told from a safe command by reading the text does not live here.
set -uo pipefail

IFS= read -r -d '' INPUT

# Fast path: the words any rule reads. Most Bash calls (`ls`, `cat`) hold none of them.
[[ $INPUT =~ (gh|git|kill|fuser|prettier|sanity|vr:|vr-docker|ALLOW_MAIN_COMMIT|VR_FULL_RUN|3000) ]] || exit 0

if ! command -v python3 >/dev/null 2>&1; then
  echo 'BLOCKED: the agent-command guard could not run (python3 not found).' >&2
  exit 2
fi

IFS= read -r -d '' PY <<'PYEOF'
import json, os, re, shlex, sys

def refuse(rule, message):
    sys.stderr.write("BLOCKED (%s): %s See docs/agents/prose-rules-ledger.md.\n" % (rule, message))
    sys.exit(2)

try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)  # not a payload we understand

command = (data.get("tool_input") or {}).get("command") or ""
session_cwd = data.get("cwd") or os.getcwd()

HEREDOC = re.compile(r"(?<!<)<<-?\s*(['\"]?)([A-Za-z_]\w*)\1")
ANSI_C = re.compile(r"\$'((?:\\.|[^'\\])*)'")
ASSIGNMENT = re.compile(r"^[A-Za-z_]\w*=")
WRAPPERS = ("env", "command", "sudo", "time", "nohup", "exec", "builtin")
SHELLS = ("bash", "sh", "zsh")
RUNNERS = ("pnpm", "npm", "npx", "yarn", "corepack", "node")
SERVERS = RUNNERS + ("next", "vite", "storybook", "http-server", "serve", "wrangler")
MOCKUPS = "docs/design/mockups"
SNAPSHOTS = "__snapshots__"
PORT = re.compile(r"(?<!\d)3000(?!\d)")

def pull_heredocs(text):
    """The command without its heredoc bodies, and the bodies with the line that opened each."""
    lines, out, bodies, i = text.split("\n"), [], [], 0
    while i < len(lines):
        line = lines[i]
        out.append(line)
        i += 1
        for m in HEREDOC.finditer(line):
            body = []
            while i < len(lines) and lines[i].strip() != m.group(2):
                body.append(lines[i])
                i += 1
            i += 1
            bodies.append((line, "\n".join(body)))
    return "\n".join(out), bodies

def decode_ansi_c(match):
    decoded = match.group(1).encode().decode("unicode_escape", errors="replace")
    return "'" + decoded.replace("'", "'\\''") + "'"

def split_segments(text):
    """Split on unquoted ; & | ( ) and newline, so `cd x && git add .` and `$(lsof -ti:3000)` read as commands."""
    segments, current, quote, i = [], [], None, 0
    while i < len(text):
        c = text[i]
        if quote:
            current.append(c)
            if c == "\\" and quote == '"' and i + 1 < len(text):
                current.append(text[i + 1])
                i += 1
            elif c == quote:
                quote = None
        elif c == "\\" and i + 1 < len(text):
            current.extend((c, text[i + 1]))
            i += 1
        elif c in "\"'":
            quote = c
            current.append(c)
        elif c in ";&|()\n":
            segments.append("".join(current))
            current = []
        else:
            current.append(c)
        i += 1
    segments.append("".join(current))
    return [s.strip() for s in segments if s.strip() and not s.strip().startswith("#")]

def tokenize(segment):
    try:
        return shlex.split(segment)
    except ValueError:
        return segment.split()

def lead(tokens):
    """(VAR=x assignments before the command, the command and its arguments)."""
    env, i = [], 0
    while i < len(tokens):
        if ASSIGNMENT.match(tokens[i]):
            env.append(tokens[i])
        elif tokens[i] not in WRAPPERS:
            break
        i += 1
    return env, tokens[i:]

def git_sub(cmd):
    if not cmd or os.path.basename(cmd[0]) != "git":
        return None, []
    i = 1
    while i < len(cmd):
        if cmd[i] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"):
            i += 2
        elif cmd[i].startswith("-"):
            i += 1
        else:
            return cmd[i], cmd[i + 1:]
    return None, []

def glob_regex(pattern):
    out, i = "", 0
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**/", i):
            out, i = out + "(?:.*/)?", i + 3
            continue
        if c == "*":
            out += ".*" if pattern.startswith("**", i) else "[^/]*"
            i += 2 if pattern.startswith("**", i) else 1
            continue
        if c == "?":
            out += "[^/]"
        elif c == "{":
            end = pattern.find("}", i)
            if end > 0:
                out += "(?:" + "|".join(re.escape(p) for p in pattern[i + 1:end].split(",")) + ")"
                i = end
            else:
                out += re.escape(c)
        else:
            out += re.escape(c)
        i += 1
    return re.compile("^" + out + "$")

def covers_mockups(token):
    """True when a prettier path argument reaches more than the file you named under the mockups."""
    path = re.sub(r"^(\./)+", "", token).rstrip("/") or "."
    if any(ch in path for ch in "*?{["):
        probes = [MOCKUPS + p for p in ("/a.md", "/a/index.html", "/a/b.html", "/a/x-locked.md", "/a/b/c.md")]
        return any(glob_regex(path).match(p) for p in probes)
    if re.search(r"\.[A-Za-z0-9]+$", os.path.basename(path)):
        return False  # a file
    return path == "." or MOCKUPS == path or MOCKUPS.startswith(path + "/") or path.startswith(MOCKUPS + "/")

class Scan:
    def __init__(self):
        self.kills = False
        self.port_source = False
        self.messages = []

def check_git_commit(args, cwd, scan):
    i = 0
    while i < len(args):
        a = args[i]
        value = None
        if a in ("-m", "--message", "-F", "--file") or re.fullmatch(r"-[A-Za-z]*[mF]", a):
            value = args[i + 1] if i + 1 < len(args) else None
            i += 1
        elif a.startswith("--message=") or a.startswith("--file="):
            value = a.split("=", 1)[1]
        elif re.fullmatch(r"-[A-Za-z]*m.+", a):
            value = a[a.index("m") + 1:]
        if value is not None:
            if re.search(r"(?:^-[A-Za-z]*F$|^--file)", a):
                try:
                    with open(os.path.join(cwd, os.path.expanduser(value))) as handle:
                        scan.messages.append(handle.read())
                except OSError:
                    pass  # `-F -` (stdin, a heredoc) or a file this call writes: nothing to read yet
            else:
                scan.messages.append(value)
        i += 1

def analyze(text, cwd, scan, depth=0):
    text, bodies = pull_heredocs(text)
    for host, body in bodies:
        if re.search(r"\bgit\b.*\bcommit\b", host):
            scan.messages.append(body)
    text = ANSI_C.sub(decode_ansi_c, text.replace("\\\n", " "))
    for segment in split_segments(text):
        env, cmd = lead(tokenize(segment))
        if not cmd:
            continue
        word = os.path.basename(cmd[0])
        if word == "cd" and len(cmd) > 1:
            cwd = os.path.join(cwd, os.path.expanduser(cmd[1]))
            continue
        if word in SHELLS and depth < 3:
            flags = [k for k, t in enumerate(cmd[1:], 1) if re.fullmatch(r"-[A-Za-z]*c", t)]
            if flags and flags[0] + 1 < len(cmd):
                analyze(cmd[flags[0] + 1], cwd, scan, depth + 1)
                continue

        # R72: an agent never sets the human escape hatches.
        assigned = env + (cmd[1:] if word in ("export", "declare", "typeset", "local") else [])
        for item in assigned:
            if item in ("ALLOW_MAIN_COMMIT=1", "VR_FULL_RUN=1"):
                name = item.split("=")[0]
                refuse("R72", "%s=1 is a human escape hatch, never an agent one. A blocked commit on main "
                       "needs a worktree (~/personal-skills/ralph-afk/scripts/new-worktree.sh <N>); a refused "
                       "unscoped VR run needs a scoped one (`pnpm --filter @kcvv/web run vr:update:story -- <prefix>`)." % name)

        # R65: gh issue list / gh pr list always get --limit.
        if word == "gh" and len(cmd) > 2 and cmd[1] in ("issue", "pr") and cmd[2] in ("list", "ls"):
            if not any(t in ("--limit", "-L") or t.startswith("--limit=") or re.fullmatch(r"-L\d+", t) for t in cmd):
                refuse("R65", "`gh %s list` always gets `--limit` (gh returns 30 and says nothing). "
                       "Add e.g. `--limit 100`." % cmd[1])

        sub, args = git_sub(cmd)
        if sub == "add" and any(a in ("-A", "--all", ".", "./", "*", ":/") or re.fullmatch(r"-[A-Za-z]*A[A-Za-z]*", a) for a in args):
            refuse("R71", "never `git add -A` or `git add .`: other sessions share the clone and a sweep "
                   "commits their files. Stage by path: `git add path/to/file`.")
        if sub in ("checkout", "restore", "clean", "rm") and any(
            a.rstrip("/") == SNAPSHOTS or a.rstrip("/").endswith("/" + SNAPSHOTS) for a in args
        ):
            refuse("R197", "never a blanket %s of `test/vr/__snapshots__/`: it also throws away baselines you "
                   "updated earlier on the branch. Discard by prefix: "
                   "`git checkout -- \"test/vr/__snapshots__/<story-id-prefix>--\"*`." % sub)
        if sub == "commit":
            check_git_commit(args, cwd, scan)

        # R196: a VR scoping pattern never holds `|` (the container reads it as a shell pipe).
        vr_script = any(re.fullmatch(r"vr:(?:check|update(?::single|:story)?)", t) or t.endswith("vr-docker.mjs") for t in cmd)
        if word in RUNNERS and vr_script and any("|" in t for t in cmd):
            refuse("R196", "a VR scoping pattern never contains `|`: the arguments end up in a shell string in the "
                   "container and the run dies with exit 127. Pass several prefixes as separate words: "
                   "`vr:update:story -- <prefix-a> <prefix-b>`.")

        # R204: never pkill, never kill or start a server on port 3000.
        if word in ("pkill", "killall") or (word == "xargs" and any(t in ("pkill", "killall") for t in cmd[1:3])):
            refuse("R204", "an agent never runs `pkill`: it kills Kevin's servers too. Stop only the PID you "
                   "started (`kill <pid>`).")
        if word in ("kill", "kill-port") or "kill-port" in cmd[:3] or (word == "xargs" and "kill" in cmd[1:3]) \
                or (word == "fuser" and any(re.fullmatch(r"-[A-Za-z]*k[A-Za-z]*", t) for t in cmd[1:])):
            scan.kills = True
        if word in ("lsof", "fuser", "ss", "netstat", "kill-port") and any(PORT.search(t) for t in cmd[1:]):
            scan.port_source = True
        if "kill-port" in cmd[:3] and any(PORT.search(t) for t in cmd):
            scan.kills = scan.port_source = True
        if word in SERVERS:
            on_3000 = any(item == "PORT=3000" for item in env) or any(
                (t in ("-p", "--port") and k + 1 < len(cmd) and cmd[k + 1] == "3000") or t in ("--port=3000", "-p=3000")
                for k, t in enumerate(cmd)
            )
            if on_3000:
                refuse("R204", "port 3000 is Kevin's: never start or reuse a server on it. "
                       "Use `next start -p 3100` from your worktree and stop only that PID.")

        # R205: an agent never runs a content migration against a dataset.
        if any("sanity" in t for t in cmd) and any(
            cmd[k] == "migration" and cmd[k + 1:k + 2] == ["run"] for k in range(len(cmd))
        ):
            if "--no-dry-run" in cmd or "--dry-run" not in cmd:
                refuse("R205", "an agent never runs a content migration against a dataset; Kevin does. Run it "
                       "with an explicit `--dry-run`, and file the real run as a `ready-for-human` issue.")

        # R206: prettier --write never gets a wide glob over the mockups.
        if any(os.path.basename(t) == "prettier" for t in cmd) and any(t in ("--write", "-w") or t.startswith("--write=") for t in cmd):
            targets = [t for t in cmd if not t.startswith("-") and os.path.basename(t) != "prettier" and t not in RUNNERS + ("exec", "dlx", "find", "xargs", "-exec", "{}", "+", "\\;")]
            if any(covers_mockups(t) for t in targets) or (word == "xargs" and MOCKUPS in command):
                refuse("R206", "never `prettier --write` on a wide glob or folder over `docs/design/mockups/`: "
                       "those files are not prettier-clean and one run rewrote ~250 of them. "
                       "Pass the files you added.")

analysis = Scan()
analyze(command, session_cwd, analysis)

if analysis.kills and analysis.port_source:
    refuse("R204", "port 3000 is Kevin's: never kill a server on it. Stop only the PID you started "
           "(a worktree server runs on 3100).")
for message in analysis.messages:
    if any(line.startswith("#") for line in message.split("\n")):
        refuse("R178", "a commit message line never starts with `#`: `-e` and `--cleanup=strip` drop it. "
               "Write `Issue #N ...`, not a line that opens with `#N`.")
sys.exit(0)
PYEOF

printf '%s' "$INPUT" | python3 -c "$PY"
exit $?

#!/usr/bin/env python3
"""The rules behind `check-agent-commands.sh` (#4009): read a Bash tool call as JSON, split the command into
commands (quote-aware, comments and heredoc bodies set aside, `bash -c` unwrapped) and hold each one against
the nine rules below. A refusal is exit 2 with the rule and the right way on stderr. Any other failure of this
file must never block a command: it warns and exits 0.

  R65  `gh issue list` / `gh pr list` carry `--limit`
  R71  `git add -A` / `git add .`: stage by path
  R72  never `ALLOW_MAIN_COMMIT=1` or `VR_FULL_RUN=1`
  R178 a commit message line never starts with `#` (-m, -F file, heredoc)
  R196 a VR scoping pattern never holds `|`
  R197 never a blanket checkout/restore/clean of `test/vr/__snapshots__/`
  R204 never `pkill`/`killall`, never kill a server found by port 3000, never start the web server on 3000
  R205 never `sanity migration run` unless it says `--dry-run`
  R206 never `prettier --write` on a wide glob or folder over `docs/design/mockups/`

Known gaps: a command built from a variable, a command substitution inside a double quote, `eval`, a `cd` in a
subshell, a commit message written by a command the same call has not run yet, a heredoc fed to a shell.
Known false refusal: `... | grep -v docs/design/mockups | xargs prettier --write` (R206 reads the path in the
command, not what the pipe carries). The right way is to pass the files you added.
"""
import json
import os
import re
import shlex
import sys


def refuse(rule, message):
    sys.stderr.write("BLOCKED (%s): %s See docs/agents/prose-rules-ledger.md.\n" % (rule, message))
    sys.exit(2)


HEREDOC = re.compile(r"(?<!<)<<-?\s*(['\"]?)([A-Za-z_]\w*)\1")
PLACEHOLDER = re.compile(r"<<HEREDOC_(\d+)")
ANSI_C = re.compile(r"\$'((?:\\.|[^'\\])*)'")
ASSIGNMENT = re.compile(r"^[A-Za-z_]\w*=")
WRAPPERS = ("env", "command", "sudo", "time", "nohup", "exec", "builtin")
SHELLS = ("bash", "sh", "zsh")
PACKAGE_RUNNERS = ("pnpm", "npm", "yarn", "npx", "corepack")
RUNNERS = PACKAGE_RUNNERS + ("node",)
SERVERS = RUNNERS + ("next", "vite", "storybook", "http-server", "serve", "wrangler", "turbo")
MOCKUPS = "docs/design/mockups"
SNAPSHOTS = "apps/web/test/vr/__snapshots__"
PORT = re.compile(r"(?<!\d)3000(?!\d)")


class State:
    """What one call has shown so far: the commit messages to read and the files it writes itself."""

    def __init__(self):
        self.messages = []
        self.written = set()


# --- reading the command -------------------------------------------------------------------------------


def pull_heredocs(text):
    """The command with each heredoc operator replaced by `<<HEREDOC_n`, its body lines taken out, and the bodies."""
    lines, out, bodies, i = text.split("\n"), [], [], 0
    while i < len(lines):
        line = lines[i]
        i += 1
        pieces, last = [], 0
        for m in HEREDOC.finditer(line):
            end = next((j for j in range(i, len(lines)) if lines[j].strip() == m.group(2)), None)
            if end is None:
                continue  # no terminator: not a heredoc
            bodies.append("\n".join(lines[i:end]))
            i = end + 1
            pieces += [line[last:m.start()], "<<HEREDOC_%d" % (len(bodies) - 1)]
            last = m.end()
        out.append("".join(pieces) + line[last:])
    return "\n".join(out), bodies


def decode_ansi_c(match):
    decoded = match.group(1).encode().decode("unicode_escape", errors="replace")
    return "'" + decoded.replace("'", "'\\''") + "'"


def strip_comments(text):
    """Drop `# ...` to the end of the line, outside quotes: an apostrophe in a comment opens no quote."""
    out, quote, i = [], None, 0
    while i < len(text):
        c = text[i]
        if quote:
            out.append(c)
            if c == "\\" and quote == '"' and i + 1 < len(text):
                out.append(text[i + 1])
                i += 1
            elif c == quote:
                quote = None
        elif c == "\\" and i + 1 < len(text):
            out += [c, text[i + 1]]
            i += 1
        elif c in "\"'":
            quote = c
            out.append(c)
        elif c == "#" and (not out or out[-1] in " \t\n;&|()"):
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        else:
            out.append(c)
        i += 1
    return "".join(out)


def split_quoted(text, seps, pipe_needs_pair=False):
    """Split on unquoted separator characters. `>|` and `&>` are redirects, not separators."""
    parts, current, quote, i = [], [], None, 0
    while i < len(text):
        c = text[i]
        nxt = text[i + 1] if i + 1 < len(text) else ""
        prev = text[i - 1] if i else ""
        if quote:
            current.append(c)
            if c == "\\" and quote == '"' and nxt:
                current.append(nxt)
                i += 1
            elif c == quote:
                quote = None
        elif c == "\\" and nxt:
            current += [c, nxt]
            i += 1
        elif c in "\"'":
            quote = c
            current.append(c)
        elif c == "|" and (prev == ">" or (pipe_needs_pair and "|" not in (prev, nxt))):
            current.append(c)
        elif c == "&" and (prev == ">" or nxt == ">"):
            current.append(c)
        elif c in seps:
            parts.append("".join(current))
            current = []
        else:
            current.append(c)
        i += 1
    parts.append("".join(current))
    return [p.strip() for p in parts if p.strip()]


def units(text):
    """The commands joined by ; && || & or a newline: the pipelines, which keep their pipes."""
    return split_quoted(text, ";&|\n", pipe_needs_pair=True)


def segments(unit):
    return split_quoted(unit, ";&|()\n")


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


def skip_flags(cmd, start, with_value):
    """(positional arguments from `start`, the values of the flags in `with_value`); a flag may be `--f=v`."""
    positional, values, i = [], [], start
    while i < len(cmd):
        t = cmd[i]
        if t.split("=")[0] in with_value:
            if "=" in t:
                values.append(t.split("=", 1)[1])
            elif i + 1 < len(cmd):
                values.append(cmd[i + 1])
                i += 1
        elif not t.startswith("-"):
            positional.append(t)
        i += 1
    return positional, values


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


def collect_writes(cmd, written):
    """The files a command writes by redirect or `tee`: a commit message it writes is not on disk yet."""
    for k, t in enumerate(cmd):
        if t in (">", ">>", ">|") and k + 1 < len(cmd):
            written.add(cmd[k + 1])
        elif re.match(r"^\d?>[>|]?.+", t):
            written.add(re.sub(r"^\d?>[>|]?", "", t))
    if cmd and os.path.basename(cmd[0]) == "tee":
        written.update(t for t in cmd[1:] if not t.startswith("-"))


# --- the rules -----------------------------------------------------------------------------------------


def rule_r72(env, cmd, word):
    assigned = env + (cmd[1:] if word in ("export", "declare", "typeset", "local") else [])
    for item in assigned:
        if item in ("ALLOW_MAIN_COMMIT=1", "VR_FULL_RUN=1"):
            refuse("R72", "%s=1 is a human escape hatch, never an agent one. A blocked commit on main "
                   "needs a worktree (~/personal-skills/ralph-afk/scripts/new-worktree.sh <N>); a refused "
                   "unscoped VR run needs a scoped one (`pnpm --filter @kcvv/web run vr:update:story -- <prefix>`)."
                   % item.split("=")[0])


def rule_r65(word, cmd):
    if word != "gh":
        return
    positional, _ = skip_flags(cmd, 1, ("-R", "--repo", "--hostname"))
    if len(positional) > 1 and positional[0] in ("issue", "pr") and positional[1] in ("list", "ls"):
        if not any(t in ("--limit", "-L") or t.startswith("--limit=") or re.fullmatch(r"-L\d+", t) for t in cmd):
            refuse("R65", "`gh %s list` always gets `--limit` (gh returns 30 and says nothing). "
                   "Add e.g. `--limit 100`." % positional[0])


def rule_r71(sub, args):
    if sub == "add" and any(a in ("-A", "--all", ".", "./", "*", ":/") or re.fullmatch(r"-[A-Za-z]*A[A-Za-z]*", a) for a in args):
        refuse("R71", "never `git add -A` or `git add .`: other sessions share the clone and a sweep "
               "commits their files. Stage by path: `git add path/to/file`.")


def covers_snapshots(arg):
    """True when a git path argument is the snapshots folder, a glob over it, or a parent of it."""
    cut = re.search(r"[*?\[{]", arg)
    literal = re.sub(r"^(\./)+", "", arg[:cut.start()] if cut else arg)
    parts = [p for p in literal.split("/") if p]
    if not parts or parts == ["."]:
        return True  # `.`, or a glob from the root
    full = SNAPSHOTS.split("/")
    if parts[-1] == full[-1]:
        return True  # the folder, or a glob over it
    # A parent: its components are a run of the folder's path that stops short of the folder. A story
    # prefix under the folder ends in a component the path does not have.
    return any(full[k:k + len(parts)] == parts for k in range(len(full) - len(parts)))


def rule_r197(sub, args):
    if sub not in ("checkout", "restore", "clean", "rm"):
        return
    paths = args[args.index("--") + 1:] if "--" in args else [a for a in args if not a.startswith("-")]
    if any(covers_snapshots(a) for a in paths):
        refuse("R197", "never a blanket %s of `test/vr/__snapshots__/`: it also throws away baselines you "
               "updated earlier on the branch. Discard by prefix: "
               "`git checkout -- \"test/vr/__snapshots__/<story-id-prefix>--\"*`." % sub)


def rule_r178_collect(sub, args, cwd, state, bodies):
    """Gather the message of a `git commit`: -m values, a -F file, and the heredocs this commit reads."""
    if sub != "commit":
        return
    for t in args:
        for n in PLACEHOLDER.findall(t):
            state.messages.append(bodies[int(n)])
    i = 0
    while i < len(args):
        a, value, is_file = args[i], None, False
        if a in ("-m", "--message", "-F", "--file") or re.fullmatch(r"-[A-Za-z]*[mF]", a):
            value = args[i + 1] if i + 1 < len(args) else None
            is_file = a.endswith("F") or a == "--file"
            i += 1
        elif a.startswith("--message="):
            value = a.split("=", 1)[1]
        elif a.startswith("--file="):
            value, is_file = a.split("=", 1)[1], True
        elif re.fullmatch(r"-[A-Za-z]*m.+", a):
            value = a[a.index("m") + 1:]
        i += 1
        if value is None:
            continue
        if not is_file:
            state.messages.append(value)
        elif value not in state.written:  # a file this call writes first is not on disk to read yet
            try:
                with open(os.path.join(cwd, os.path.expanduser(value))) as handle:
                    state.messages.append(handle.read())
            except OSError:
                pass  # `-F -` (stdin) or a missing file: nothing to read


def rule_r178_check(state):
    for message in state.messages:
        if any(line.startswith("#") for line in message.split("\n")):
            refuse("R178", "a commit message line never starts with `#`: `-e` and `--cleanup=strip` drop it. "
                   "Write `Issue #N ...`, not a line that opens with `#N`.")


def rule_r196(word, cmd):
    vr_script = any(re.fullmatch(r"vr:(?:check|update(?::single|:story)?)", t) or t.endswith("vr-docker.mjs") for t in cmd)
    if word in RUNNERS and vr_script and any("|" in t for t in cmd):
        refuse("R196", "a VR scoping pattern never contains `|`: the arguments end up in a shell string in the "
               "container and the run dies with exit 127. Pass several prefixes as separate words: "
               "`vr:update:story -- <prefix-a> <prefix-b>`.")


def kill_flags(word, cmd):
    """(this command kills, this command names port 3000 as where to look)."""
    kills = (word in ("kill", "kill-port") or "kill-port" in cmd[:3] or (word == "xargs" and "kill" in cmd[1:3])
             or (word == "fuser" and any(re.fullmatch(r"-[A-Za-z]*k[A-Za-z]*", t) for t in cmd[1:])))
    source = ((word in ("lsof", "fuser", "ss", "netstat", "kill-port") or "kill-port" in cmd[:3])
              and any(PORT.search(t) for t in cmd[1:]))
    return kills, source


def rule_r204_pkill(word, cmd):
    if word in ("pkill", "killall") or (word == "xargs" and any(t in ("pkill", "killall") for t in cmd[1:3])):
        refuse("R204", "an agent never runs `pkill`: it kills Kevin's servers too. Stop only the PID you "
               "started (`kill <pid>`).")


def rule_r204_kill_by_port(unit_kills, unit_sources):
    if unit_kills and unit_sources:
        refuse("R204", "port 3000 is Kevin's: never kill a server found by its port. Stop only the PID you "
               "started (a worktree server runs on 3100).")


def port_of(env, cmd):
    for item in env:
        if item.startswith("PORT="):
            return item[5:]
    for k, t in enumerate(cmd):
        if t in ("-p", "--port") and k + 1 < len(cmd):
            return cmd[k + 1]
        if t.startswith(("--port=", "-p=")):
            return t.split("=", 1)[1]
    return None


def starts_web_server(cmd):
    """True when the command starts the web app's dev or start server: `next dev`, `pnpm dev`, `pnpm --filter @kcvv/web start`."""
    word = os.path.basename(cmd[0])
    if word == "corepack" and len(cmd) > 1:
        return starts_web_server(cmd[1:])
    if word not in ("pnpm", "npm", "yarn", "npx", "next", "turbo"):
        return False
    positional, filters = skip_flags(cmd, 1, ("--filter", "-F", "-C", "--dir"))
    if word in ("next", "turbo"):
        positional = [word] + positional
    if positional and positional[0] in ("run", "exec", "dlx"):
        positional = positional[1:]
    if not positional:
        return False
    if positional[0] == "next":
        return positional[1:2] in (["dev"], ["start"])
    if positional[0] == "turbo":
        rest = positional[1:]
        rest = rest[1:] if rest[:1] == ["run"] else rest
        positional = rest
    if positional[0] not in ("dev", "start"):
        return False
    return not filters or any("web" in f for f in filters)


def rule_r204_server(env, cmd, word):
    port = port_of(env, cmd)
    if starts_web_server(cmd) and (port is None or port == "3000"):
        refuse("R204", "`next dev`, `next start` and `pnpm dev` start on port 3000 when no other port is given, and "
               "3000 is Kevin's. Use `next start -p 3100` from your worktree and stop only that PID.")
    if word in SERVERS and port == "3000":
        refuse("R204", "port 3000 is Kevin's: never start or reuse a server on it. "
               "Use `next start -p 3100` from your worktree and stop only that PID.")


def rule_r205(cmd):
    if any("sanity" in t for t in cmd) and any(cmd[k] == "migration" and cmd[k + 1:k + 2] == ["run"] for k in range(len(cmd))):
        if "--no-dry-run" in cmd or "--dry-run" not in cmd:
            refuse("R205", "an agent never runs a content migration against a dataset; Kevin does. Run it "
                   "with an explicit `--dry-run`, and file the real run as a `ready-for-human` issue.")


def glob_regex(pattern):
    out, i = "", 0
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**/", i):
            out, i = out + "(?:.*/)?", i + 3
            continue
        if c == "*":
            double = pattern.startswith("**", i)
            out += ".*" if double else "[^/]*"
            i += 2 if double else 1
            continue
        if c == "?":
            out += "[^/]"
        elif c == "{" and pattern.find("}", i) > 0:
            end = pattern.find("}", i)
            out += "(?:" + "|".join(re.escape(p) for p in pattern[i + 1:end].split(",")) + ")"
            i = end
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


def rule_r206(word, cmd, command):
    if not (any(os.path.basename(t) == "prettier" for t in cmd) and any(t in ("--write", "-w") or t.startswith("--write=") for t in cmd)):
        return
    skipped = RUNNERS + ("exec", "dlx", "find", "xargs", "-exec", "{}", "+", "\\;")
    targets = [t for t in cmd if not t.startswith("-") and os.path.basename(t) != "prettier" and t not in skipped]
    if any(covers_mockups(t) for t in targets) or (word == "xargs" and MOCKUPS in command):
        refuse("R206", "never `prettier --write` on a wide glob or folder over `docs/design/mockups/`: "
               "those files are not prettier-clean and one run rewrote ~250 of them. "
               "Pass the files you added.")


# --- walking the command -------------------------------------------------------------------------------


def analyze(command, cwd, state, depth=0):
    text, bodies = pull_heredocs(command)
    text = strip_comments(ANSI_C.sub(decode_ansi_c, text.replace("\\\n", " ")))
    for unit in units(text):
        kills = sources = False
        for segment in segments(unit):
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
                    analyze(cmd[flags[0] + 1], cwd, state, depth + 1)
                    continue
            rule_r72(env, cmd, word)
            rule_r65(word, cmd)
            sub, args = git_sub(cmd)
            rule_r71(sub, args)
            rule_r197(sub, args)
            rule_r178_collect(sub, args, cwd, state, bodies)
            rule_r196(word, cmd)
            rule_r204_pkill(word, cmd)
            rule_r204_server(env, cmd, word)
            kill, source = kill_flags(word, cmd)
            kills, sources = kills or kill, sources or source
            rule_r205(cmd)
            rule_r206(word, cmd, command)
            collect_writes(cmd, state.written)
        rule_r204_kill_by_port(kills, sources)


def main():
    try:
        data = json.load(sys.stdin)
    except Exception:
        return  # not a payload we understand
    command = (data.get("tool_input") or {}).get("command") or ""
    state = State()
    analyze(command, data.get("cwd") or os.getcwd(), state)
    rule_r178_check(state)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # a bug here must never block a command
        sys.stderr.write("warning: the agent-command guard failed (%s: %s); the command was not checked.\n"
                         % (type(error).__name__, error))
    sys.exit(0)

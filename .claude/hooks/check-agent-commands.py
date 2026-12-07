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
R71 reads `-A`, `--all`, `.`, `./`, `./*`, `*`, `..` and `:/`; a path list that expands to the whole tree some other
way (`git add $(ls)`) is not read. R197 reads a one-word argument of `git checkout` as a branch, so `git checkout vr`
is allowed. R204 cannot see a server that is merely reused: it refuses starting one on 3000 and killing one by its
port. A `bash` heredoc (`bash <<EOF`) is not analysed. A shell function or alias that wraps a refused command is not read.
Known false refusal: `... | grep -v docs/design/mockups | xargs prettier --write` (R206 reads the path in the
command, not what the pipe carries). The right way is to pass the files you added.
"""
import json
import os
import re
import shlex
import stat
import subprocess
import sys


def refuse(rule, message):
    sys.stderr.write("BLOCKED (%s): %s See docs/agents/prose-rules-ledger.md.\n" % (rule, message))
    sys.exit(2)


HEREDOC = re.compile(r"(?<!<)<<-?\s*(['\"]?)([A-Za-z_]\w*)\1")
PLACEHOLDER = re.compile(r"<<HEREDOC_(\d+)")
ANSI_C = re.compile(r"\$'((?:\\.|[^'\\])*)'")
ASSIGNMENT = re.compile(r"^[A-Za-z_]\w*=")
WRAPPERS = ("env", "command", "sudo", "time", "nohup", "exec", "builtin")
CONTROL = ("if", "then", "else", "elif", "while", "until", "do", "!", "{")  # a control word is not the command
SHELLS = ("bash", "sh", "zsh")
PACKAGE_RUNNERS = ("pnpm", "npm", "yarn", "npx", "corepack")
RUNNERS = PACKAGE_RUNNERS + ("node",)
SERVERS = RUNNERS + ("next", "vite", "storybook", "http-server", "serve", "wrangler", "turbo")
MOCKUPS = "docs/design/mockups"
NOT_WEB_WORKSPACES = ("apps/api", "apps/studio", "apps/studio-staging", "packages/", "scripts/")
SNAPSHOTS = "apps/web/test/vr/__snapshots__"
PORT = re.compile(r"(?<!\d)3000(?!\d)")


class State:
    """What one call has shown so far: the commit messages to read and the files it writes itself."""

    def __init__(self):
        self.messages = []
        self.written = set()


# --- reading the command -------------------------------------------------------------------------------


def pull_heredocs(text):
    """The command with each heredoc operator replaced by `<<HEREDOC_n`, its body lines taken out, and the bodies.

    An operator counts only where the shell reads one: outside quotes and comments, but inside a `$( )` even
    when that sits in double quotes (`-m "$(cat <<'EOF' ...)"`). An operator with no terminator line is text."""
    out, bodies, resume, stack, i, n = [], [], {}, ["cmd"], 0, len(text)
    prev = "\n"
    while i < n:
        c, where = text[i], stack[-1]
        if where == "sq":
            if c == "'":
                stack.pop()
        elif where == "dq":
            if c == "\\" and i + 1 < n:
                out.append(text[i:i + 2])
                i += 2
                continue
            if c == '"':
                stack.pop()
            elif text.startswith("$(", i):
                stack.append("sub")
                out.append("$(")
                i += 2
                continue
        else:  # a command, at the top or inside $( )
            if c == "\\" and i + 1 < n:
                out.append(text[i:i + 2])
                prev = text[i + 1]
                i += 2
                continue
            if c in "'\"":
                stack.append("sq" if c == "'" else "dq")
            elif c == "#" and prev in " \t\n;&|()":
                end = text.find("\n", i)
                end = n if end < 0 else end
                out.append(text[i:end])
                i = end
                continue
            elif c == ")" and where == "sub":
                stack.pop()
            elif text.startswith("$(", i):
                stack.append("sub")
                out.append("$(")
                i += 2
                continue
            elif c == "\n" and i in resume:
                out.append(c)
                i = resume[i]
                prev = "\n"
                continue
            elif c == "<" and text.startswith("<<", i) and not text.startswith("<<<", i) and prev != "<":
                m = HEREDOC.match(text, i)
                nl = text.find("\n", m.end()) if m else -1
                if m and nl >= 0:
                    pos = resume.get(nl, nl + 1)
                    first = pos
                    while pos <= n:
                        end = text.find("\n", pos)
                        end = n if end < 0 else end
                        if text[pos:end].strip() == m.group(2):
                            bodies.append(text[first:max(first, pos - 1)])
                            resume[nl] = min(end + 1, n)
                            out.append("<<HEREDOC_%d" % (len(bodies) - 1))
                            i = m.end()
                            prev = ">"
                            break
                        pos = end + 1
                    else:
                        m = None
                    if m and out and out[-1].startswith("<<HEREDOC_"):
                        continue
        out.append(c)
        prev = c
        i += 1
    return "".join(out), bodies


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


def split_quoted(text, seps, pipe_needs_pair=False, with_sep=False):
    """Split on unquoted separator characters. `>|` and `&>` are redirects, not separators.

    With `with_sep`, each part comes with the separator characters that stood before it (`||`, `&&`, ...)."""
    parts, current, quote, i, sep = [], [], None, 0, ""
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
            part = "".join(current).strip()
            if part:
                parts.append((part, sep))
                sep = ""
            current = []
            sep += c
        else:
            current.append(c)
        i += 1
    part = "".join(current).strip()
    if part:
        parts.append((part, sep))
    return parts if with_sep else [p for p, _ in parts]


def units(text):
    """The commands joined by ; && || & or a newline, with the separator before each: the pipelines keep their pipes."""
    return split_quoted(text, ";&|\n", pipe_needs_pair=True, with_sep=True)


def segments(unit):
    return split_quoted(unit, ";&|()\n")


def tokenize(segment):
    try:
        return shlex.split(segment)
    except ValueError:
        return segment.split()


def lead(tokens):
    """(VAR=x assignments before the command, the command and its arguments)."""
    env, i, after_env = [], 0, False
    while i < len(tokens):
        t = tokens[i]
        if after_env and t.startswith("-") and not ASSIGNMENT.match(t):
            # `env -u NAME`, `env -i`, `env --`: its options are not the command
            i += 2 if t in ("-u", "--unset", "-C", "--chdir", "-S", "--split-string") else 1
            continue
        if ASSIGNMENT.match(t):
            env.append(t)
        elif t not in WRAPPERS + CONTROL:
            break
        after_env = t == "env"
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


def git_dir(cmd, cwd):
    """The directory a git command runs in: the session's, moved by each `-C <dir>`."""
    for k, t in enumerate(cmd[:-1]):
        if t == "-C":
            cwd = os.path.join(cwd, os.path.expanduser(cmd[k + 1]))
    return cwd


def absolute(path, cwd):
    return os.path.normpath(os.path.join(cwd, os.path.expanduser(path)))


def collect_writes(cmd, written, cwd):
    """The files a command writes by redirect or `tee`: a commit message it writes is not on disk yet."""
    for k, t in enumerate(cmd):
        if t in (">", ">>", ">|") and k + 1 < len(cmd):
            written.add(absolute(cmd[k + 1], cwd))
        elif re.match(r"^\d?>[>|]?.+", t):
            written.add(absolute(re.sub(r"^\d?>[>|]?", "", t), cwd))
    if cmd and os.path.basename(cmd[0]) == "tee":
        written.update(absolute(t, cwd) for t in cmd[1:] if not t.startswith("-"))


_ROOTS = {}


def repo_root(cwd):
    """The git work tree that holds `cwd`, or None."""
    if cwd not in _ROOTS:
        try:
            out = subprocess.run(["git", "-C", cwd, "rev-parse", "--show-toplevel"], capture_output=True,
                                 text=True, timeout=3).stdout.strip()
        except Exception:
            out = ""
        _ROOTS[cwd] = os.path.realpath(out) if out else None
    return _ROOTS[cwd]


def repo_relative(path, cwd):
    """`path` (absolute or relative to `cwd`) as a path from the repo root, or None when there is no repo or it is outside."""
    root = repo_root(cwd)
    if root is None:
        return None
    rel = os.path.relpath(os.path.realpath(absolute(path, cwd)), root)
    return None if rel.startswith("..") else rel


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
    if sub == "add" and any(a in ("-u", "--update") or re.fullmatch(r"-[A-Za-z]*u[A-Za-z]*", a) for a in args) and not [
        a for a in args if not a.startswith("-")
    ]:
        # `git add -u` with no path stages every tracked change in the tree
        refuse("R71", "never `git add -u` with no path: it stages every tracked change, other sessions' included. "
               "Stage by path: `git add -u path/to/dir` or `git add path/to/file`.")
    if sub == "add" and any(a in ("-A", "--all", ".", "./", "./.", "*", "./*", ":/", "..", "../") or re.fullmatch(r"-[A-Za-z]*A[A-Za-z]*", a) for a in args):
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


def rule_r197(sub, args, cwd):
    if sub not in ("checkout", "restore", "clean", "rm"):
        return
    if "--" in args:
        paths = args[args.index("--") + 1:]
    else:
        paths = [a for a in args if not a.startswith("-")]
        if sub == "checkout":
            # Without `--` a bare word is a branch (`git checkout web`); only a path-shaped argument is read.
            paths = [a for a in paths if a in (".", "./") or "/" in a or re.search(r"[*?\[{]", a)]
    blanket = any(covers_snapshots(a) for a in paths)
    if sub == "clean" and not paths and not any(a in ("-n", "--dry-run") or re.fullmatch(r"-[A-Za-z]*n[A-Za-z]*", a) for a in args):
        # `git clean -fd` with no path cleans the whole directory it runs in.
        rel = repo_relative(".", cwd)
        blanket = rel is not None and covers_snapshots(rel)
    if blanket:
        refuse("R197", "never a blanket %s of `test/vr/__snapshots__/`: it also throws away baselines you "
               "updated earlier on the branch. Discard by prefix: "
               "`git checkout -- \"test/vr/__snapshots__/<story-id-prefix>--\"*`." % sub)


def rule_r178_collect(sub, args, cwd, state, bodies):  # cwd: where git runs (-C included)
    """Gather the message of a `git commit`: -m values, a -F file, and the heredocs this commit reads."""
    if sub != "commit":
        return
    for t in args:
        for n in PLACEHOLDER.findall(t):
            if int(n) < len(bodies):  # a literal `<<HEREDOC_0` in a message is text
                state.messages.append(bodies[int(n)])
    i = 0
    while i < len(args):
        a, value, is_file = args[i], None, False
        attached = re.fullmatch(r"-([A-Za-z]*?)([mF])(.+)", a)
        if a in ("-m", "--message", "-F", "--file") or re.fullmatch(r"-[A-Za-z]*[mF]", a):
            value = args[i + 1] if i + 1 < len(args) else None
            is_file = a.endswith("F") or a == "--file"
            i += 1
        elif a.startswith("--message="):
            value = a.split("=", 1)[1]
        elif a.startswith("--file="):
            value, is_file = a.split("=", 1)[1], True
        elif attached:  # `-mtext` and `-Ffile`: whichever of m and F comes first in the bundle
            value, is_file = attached.group(3), attached.group(2) == "F"
        i += 1
        if value is None:
            continue
        if not is_file:
            state.messages.append(value)
        elif absolute(value, cwd) not in state.written:  # a file this call writes first is not on disk to read yet
            text = read_regular_file(absolute(value, cwd))
            if text is not None:
                state.messages.append(text)


def read_regular_file(path):
    """The text of a regular file, or None. Opened without blocking and checked after: a FIFO, a device or
    `/dev/stdin` must never hold the hook, which runs before every Bash call."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            return None
        return os.read(fd, 1 << 20).decode("utf-8", errors="replace")
    except OSError:
        return None
    finally:
        os.close(fd)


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


XARGS_VALUE_FLAGS = ("-n", "-P", "-I", "-L", "-s", "-E", "-d", "-a", "--max-args", "--max-procs", "--replace", "--delimiter")


def xargs_program(cmd):
    """The program `xargs` runs, past its own options and their values (`-n 1`, `-P 4`, `-I {}`)."""
    i = 1
    while i < len(cmd) and cmd[i].startswith("-"):
        i += 2 if cmd[i] in XARGS_VALUE_FLAGS else 1
    return cmd[i:]


def effective_word(word, cmd):
    """The program a command runs: `xargs` runs the one after its options."""
    if word == "xargs":
        inner = xargs_program(cmd)
        return os.path.basename(inner[0]) if inner else ""
    return word


def kill_flags(word, cmd):
    """(this command kills, this command names port 3000 as where to look)."""
    kills = (effective_word(word, cmd) in ("kill", "kill-port") or "kill-port" in cmd[:3]
             or (word == "fuser" and any(re.fullmatch(r"-[A-Za-z]*k[A-Za-z]*", t) for t in cmd[1:])))
    source = ((word in ("lsof", "fuser", "ss", "netstat", "kill-port") or "kill-port" in cmd[:3])
              and any(PORT.search(t) for t in cmd[1:]))
    return kills, source


def rule_r204_pkill(word, cmd):
    if effective_word(word, cmd) in ("pkill", "killall"):
        refuse("R204", "an agent never runs `pkill`: it kills Kevin's servers too. Stop only the PID you "
               "started (`kill <pid>`).")


def rule_r204_kill_by_port(unit_kills, unit_sources):
    if unit_kills and unit_sources:
        refuse("R204", "port 3000 is Kevin's: never kill a server found by its port. Stop only the PID you "
               "started (a worktree server runs on 3100).")


def port_of(env, cmd):
    """The port a server is given: a flag beats `PORT=`, as it does in Next.js."""
    for k, t in enumerate(cmd):
        if t in ("-p", "--port") and k + 1 < len(cmd):
            return cmd[k + 1]
        if t.startswith(("--port=", "-p=")):
            return t.split("=", 1)[1]
    for item in env:
        if item.startswith("PORT="):
            return item[5:]
    return None


def starts_web_server(cmd, cwd):
    """True when the command starts the web app's dev or start server: `next dev`, `pnpm dev`, `pnpm --filter @kcvv/web start`."""
    word = os.path.basename(cmd[0])
    if word == "corepack" and len(cmd) > 1:
        return starts_web_server(cmd[1:], cwd)
    if word not in ("pnpm", "npm", "yarn", "npx", "next", "turbo"):
        return False
    positional, _ = skip_flags(cmd, 1, ("--filter", "-F", "-C", "--dir"))
    _, filters = skip_flags(cmd, 1, ("--filter", "-F"))
    _, dirs = skip_flags(cmd, 1, ("-C", "--dir"))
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
    if filters:
        return any("web" in f for f in filters)
    # No filter: the workspace the command runs in decides. The root and `apps/web` run the web app.
    where = repo_relative(dirs[-1] if dirs else ".", cwd)
    return where is None or not where.startswith(NOT_WEB_WORKSPACES)


def rule_r204_server(env, cmd, word, cwd):
    port = port_of(env, cmd)
    if starts_web_server(cmd, cwd) and (port is None or port == "3000"):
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


def glob_body(pattern):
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
        elif c == "[" and pattern.find("]", i + 2) > 0:
            end = pattern.find("]", i + 2)
            body = pattern[i + 1:end].replace("\\", "\\\\")
            out += "[" + ("^" + body[1:] if body[:1] in ("!", "^") else body) + "]"
            i = end
        elif c == "{" and pattern.find("}", i) > 0:
            end = pattern.find("}", i)
            out += "(?:" + "|".join(glob_body(p) for p in pattern[i + 1:end].split(",")) + ")"
            i = end
        else:
            out += re.escape(c)
        i += 1
    return out


def glob_regex(pattern):
    """A glob as a regex over repo-relative paths: `*` stays in a folder, `**` crosses, `[a-z]` and `[!x]` are
    classes, `{a*,*b}` alternatives keep their operators."""
    return re.compile("^" + glob_body(pattern) + "$")


_MOCKUP_NODES = {}


def mockup_nodes(root):
    """(the tracked files under the mockups, and those files plus every folder above one of them)."""
    if root not in _MOCKUP_NODES:
        try:
            out = subprocess.run(["git", "-C", root, "ls-files", "-z", "--", MOCKUPS], capture_output=True,
                                 text=True, timeout=5).stdout
        except Exception:
            out = ""
        files = {f for f in out.split("\0") if f}
        if not files:  # no list to read: stand in for one
            files = {MOCKUPS + p for p in ("/a.md", "/a/index.html", "/a/x-locked.md", "/a/b/c.md")}
        nodes = set(files)
        for f in files:
            while "/" in f:
                f = f.rsplit("/", 1)[0]
                nodes.add(f)
        _MOCKUP_NODES[root] = (files, nodes)
    return _MOCKUP_NODES[root]


def covers_mockups(token, cwd):
    """True when a prettier path argument reaches more than the one file you named under the mockups.

    A glob is matched against the tracked mockup files and the folders above them, since the shell hands a
    matching folder to prettier, which formats all of it. A path is read from the directory the command runs in."""
    root = repo_root(cwd)
    rel = repo_relative(token, cwd) if root else os.path.normpath(token)
    if rel is None:
        return False
    if rel == ".":
        return True
    files, nodes = mockup_nodes(root or cwd)
    if re.search(r"[*?\[{]", rel):
        return any(glob_regex(rel).match(n) for n in nodes)
    if rel in files:
        return False  # a file
    if rel in nodes:
        return True  # a folder over the mockups
    if re.search(r"\.[A-Za-z0-9]+$", os.path.basename(rel)):
        return False  # a file this repo does not track yet
    return rel == MOCKUPS or MOCKUPS.startswith(rel + "/") or rel.startswith(MOCKUPS + "/")


def rule_r206(word, cmd, command, cwd):
    if not (any(os.path.basename(t) == "prettier" for t in cmd) and any(t in ("--write", "-w") or t.startswith("--write=") for t in cmd)):
        return
    skipped = RUNNERS + ("exec", "dlx", "find", "xargs", "-exec", "{}", "+", "\\;")
    targets = [t for t in cmd if not t.startswith("-") and os.path.basename(t) != "prettier" and t not in skipped]
    if any(covers_mockups(t, cwd) for t in targets) or (word == "xargs" and MOCKUPS in command):
        refuse("R206", "never `prettier --write` on a wide glob or folder over `docs/design/mockups/`: "
               "those files are not prettier-clean and one run rewrote ~250 of them. "
               "Pass the files you added.")


# --- walking the command -------------------------------------------------------------------------------


def analyze(command, cwd, state, depth=0):
    text, bodies = pull_heredocs(command)
    text = strip_comments(ANSI_C.sub(decode_ansi_c, text.replace("\\\n", "")))
    for unit, before in units(text):
        kills = sources = False
        for segment in segments(unit):
            env, cmd = lead(tokenize(segment))
            rule_r72(env, cmd, os.path.basename(cmd[0]) if cmd else "")  # before a bare assignment or a `bash -c` exits
            if not cmd:
                continue
            word = os.path.basename(cmd[0])
            if word == "cd" and len(cmd) > 1:
                if not before.endswith("||"):  # after `||` the cd runs only when the left side failed
                    cwd = os.path.join(cwd, os.path.expanduser(cmd[1]))
                continue
            if word in SHELLS and depth < 3:
                flags = [k for k, t in enumerate(cmd[1:], 1) if re.fullmatch(r"-[A-Za-z]*c", t)]
                if flags and flags[0] + 1 < len(cmd):
                    analyze(cmd[flags[0] + 1], cwd, state, depth + 1)
                    continue
            rule_r65(word, cmd)
            sub, args = git_sub(cmd)
            where = git_dir(cmd, cwd) if sub else cwd
            rule_r71(sub, args)
            rule_r197(sub, args, where)
            rule_r178_collect(sub, args, where, state, bodies)
            rule_r196(word, cmd)
            rule_r204_pkill(word, cmd)
            rule_r204_server(env, cmd, word, cwd)
            kill, source = kill_flags(word, cmd)
            kills, sources = kills or kill, sources or source
            rule_r205(cmd)
            rule_r206(word, cmd, command, cwd)
            collect_writes(cmd, state.written, cwd)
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

#!/usr/bin/env python3
"""Test-only entry point for `check-agent-commands.test.ts` (#4142): run the real hook script once per payload
inside ONE Python process, so a case costs the check and not a `bash` + `python3` start-up (about 250 ms each
on this Mac, enough to pass the 5 s test timeout when the full gate keeps the machine busy).

argv[1] is the path of `.claude/hooks/check-agent-commands.py`; stdin is a JSON list of hook payloads; stdout is
a JSON list of `{"status", "stderr"}`, one per payload, in order. Each payload runs the script's own
`__main__` block (`runpy`), so a refusal, the fail-open warning and the exit code are the script's, not a copy.
Never used by the hook itself.
"""
import io
import json
import runpy
import sys
import traceback


def run_one(script, payload):
    real = sys.stdin, sys.stdout, sys.stderr
    sys.stdin, sys.stdout, sys.stderr = io.StringIO(json.dumps(payload)), io.StringIO(), io.StringIO()
    status = 0
    try:
        runpy.run_path(script, run_name="__main__")
    except SystemExit as stop:
        status = stop.code or 0
    except BaseException:  # a script that cannot load: this payload fails with the reason, not the whole batch
        status = 1
        traceback.print_exc()
    finally:
        stderr = sys.stderr.getvalue()
        sys.stdin, sys.stdout, sys.stderr = real
    return {"status": status, "stderr": stderr}


if __name__ == "__main__":
    payloads = json.load(sys.stdin)
    json.dump([run_one(sys.argv[1], payload) for payload in payloads], sys.stdout)

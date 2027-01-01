"""Run one text request in an empty Antigravity workspace."""

from contextlib import suppress
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time

from examples.check import parse


TIMEOUT = 60
LOCK = threading.Lock()
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
# Without the finish-only list a hostile article made agy read a file and run a command.
AGENT = """---
name: leporo
description: Reads a text and answers with JSON.
tools:
  - finish
excludeDefaultComponents: true
mainAgent: true
subagent: false
---
"""
SETTINGS = {"permissions": {"allow": [], "ask": [], "deny": [
    "command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "mcp(*)"
]}}


class Busy(Exception):
    pass


def _exchange(process, message, deadline, seen):
    # Drain output even while writing a passage larger than the stdin pipe.
    with selectors.DefaultSelector() as streams:
        os.set_blocking(process.stdin.fileno(), False)
        streams.register(process.stdin, selectors.EVENT_WRITE)
        streams.register(process.stdout, selectors.EVENT_READ)
        pending = b""
        size = 0
        result = None
        while streams.get_map():
            left = deadline - time.monotonic()
            if left <= 0 or not (ready := streams.select(left)):
                raise TimeoutError
            for key, _ in ready:
                if key.fileobj is process.stdin:
                    message = message[os.write(key.fd, message):]
                    if not message:
                        streams.unregister(process.stdin)
                        process.stdin.close()
                    continue
                chunk = os.read(key.fd, 65536)
                size += len(chunk)
                if size > 1_000_000:
                    raise ValueError
                if not chunk:
                    streams.unregister(process.stdout)
                *lines, pending = (pending + (chunk or b"\n")).split(b"\n")
                for line in lines:
                    if not line:
                        continue
                    event = parse(line.decode())
                    if not isinstance(event, dict) or result is not None:
                        raise ValueError
                    seen.extend(part.get("conversation_id") for part in (event, event.get("result")) if isinstance(part, dict))
                    if event["event"] == "step_update":
                        step = event["step_update"]
                        if step["step_type"] == "tool" and step["tool_name"] != "finish":
                            raise ValueError
                    if event["event"] == "result":
                        result = event.get("result", event)
        return result


def _run(args, directory, env, timeout, message=None, seen=None):
    deadline = time.monotonic() + timeout
    with subprocess.Popen(args, cwd=directory, env=env, start_new_session=True,
                          stdin=subprocess.PIPE if message else subprocess.DEVNULL,
                          stdout=subprocess.PIPE if message else subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL) as process:
        try:
            result = _exchange(process, message, deadline, seen) if message else None
            return process.wait(timeout=deadline - time.monotonic()), result
        except subprocess.TimeoutExpired:
            raise TimeoutError from None
        finally:
            if process.returncode is None:
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)


def _forget(conversation, directory, env):
    # agy keeps every conversation, and its own clean command leaves the transcript behind.
    if not isinstance(conversation, str) or not UUID.fullmatch(conversation):
        return
    transcript = Path.home() / ".gemini/antigravity-cli/brain" / conversation
    code = None
    with suppress(OSError, ValueError):
        code, _ = _run(["agy", "conversations", "clean", "--yes", conversation], directory, env, 10)
    shutil.rmtree(transcript, ignore_errors=True)
    if code or code is None or transcript.exists():
        print(f"Antigravity kept a conversation. Delete it with: agy conversations clean {conversation}", file=sys.stderr)


def ask(spec, data, model):
    if not LOCK.acquire(blocking=False):
        raise Busy
    try:
        with tempfile.TemporaryDirectory() as directory:
            agent = Path(directory) / ".agents/agents/leporo.md"
            agent.parent.mkdir(parents=True)
            agent.write_text(AGENT + "\n".join(spec["instructions"]) + "\n", encoding="utf-8")
            env = os.environ.copy()
            env.pop("GEMINI_API_KEY", None)
            args = ["agy", "--no-server", "--agent", "leporo", "--model", model, "--sandbox",
                    "--disable-slash-commands", "--print-timeout", "60s", "--input-format", "stream-json",
                    "--output-format", "stream-json", "--json-schema", json.dumps(spec["schema"]),
                    "--settings", json.dumps(SETTINGS), "-p", ""]
            event = {"event": "user", "message": {"content": json.dumps(data, ensure_ascii=False)}}
            seen = []
            try:
                code, result = _run(args, directory, env, TIMEOUT, (json.dumps(event) + "\n").encode(), seen)
                if code or not isinstance(result, dict) or result["status"] != "SUCCESS":
                    raise ValueError
                return result["structured_output"]
            finally:
                _forget(next(filter(None, seen), None), directory, env)
    finally:
        LOCK.release()

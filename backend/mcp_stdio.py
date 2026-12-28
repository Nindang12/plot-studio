# -*- coding: utf-8 -*-
"""
mcp_stdio.py — Stdio MCP server entrypoint for Antigravity mcp_config.json.

Speaks JSON-RPC 2.0 over stdin/stdout (newline-delimited JSON) and best-effort
notifies a running Plot Studio web server (http://127.0.0.1:8765/api/internal/notify)
so edits made by Antigravity appear live in the browser UI.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import urllib.request
from pathlib import Path
from typing import Any, Dict

# Ensure backend directory is importable regardless of CWD
sys.path.insert(0, str(Path(__file__).resolve().parent))

from mcp_core import handle_jsonrpc

STUDIO_URL = os.environ.get("PLOT_STUDIO_URL", "http://127.0.0.1:8765").rstrip("/")


async def _notify_web_server(event: Dict[str, Any]) -> None:
    """Best-effort notification to the local web UI; silently skipped if server is off."""
    def _post():
        req = urllib.request.Request(
            f"{STUDIO_URL}/api/internal/notify",
            data=json.dumps(event, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=1.5):
                pass
        except Exception:
            pass

    await asyncio.to_thread(_post)


async def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")

    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader()
    protocol = asyncio.StreamReaderProtocol(reader)
    await loop.connect_read_pipe(lambda: protocol, sys.stdin)

    # Fallback thread-based line read works reliably on Windows pipes
    while True:
        line = await asyncio.to_thread(sys.stdin.readline)
        if not line:
            break
        line = line.strip()
        if not line:
            continue
        try:
            payload = json.loads(line)
        except json.JSONDecodeError as exc:
            err = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(exc)}}
            sys.stdout.write(json.dumps(err, ensure_ascii=False) + "\n")
            sys.stdout.flush()
            continue

        resp = await handle_jsonrpc(payload, notify=_notify_web_server)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    # Use clean synchronous loop for maximum Windows stdio pipe compatibility
    def _run_sync() -> None:
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        if hasattr(sys.stdin, "reconfigure"):
            sys.stdin.reconfigure(encoding="utf-8")

        while True:
            line = sys.stdin.readline()
            if not line:
                break
            line = line.strip()
            if not line:
                continue
            try:
                payload = json.loads(line)
            except json.JSONDecodeError as exc:
                err = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(exc)}}
                sys.stdout.write(json.dumps(err, ensure_ascii=False) + "\n")
                sys.stdout.flush()
                continue

            resp = asyncio.run(handle_jsonrpc(payload, notify=_notify_web_server))
            if resp is not None:
                sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
                sys.stdout.flush()

    _run_sync()

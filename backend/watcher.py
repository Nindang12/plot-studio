# -*- coding: utf-8 -*-
"""
watcher.py — Async polling watcher for two-way Python <-> Web UI sync.

Polls workspace plot scripts every 0.6s using (mtime_ns, sha256) with echo suppression
so UI-initiated writes never bounce back in a reload loop.
"""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, Set

from config_sync import (
    extract_legacy_hints,
    get_workspace_root,
    is_echo_hash,
    is_syncable_script,
    parse_plot_config,
    sha256_text,
    to_rel_posix,
)
from renderer import find_sibling_outputs, run_preview

BroadcastFn = Callable[[Dict[str, Any]], Awaitable[None]]

IGNORED_DIRS = {"plot-studio", ".git", ".agents", "__pycache__", "node_modules", ".venv", "venv"}


def iter_workspace_scripts(root: Path) -> list[Path]:
    out: list[Path] = []
    for p in root.rglob("*.py"):
        if any(part in IGNORED_DIRS or part.startswith(".") for part in p.relative_to(root).parts):
            continue
        out.append(p)
    return sorted(out)


class FileSyncWatcher:
    def __init__(self, broadcast: BroadcastFn, interval: float = 0.6):
        self.broadcast = broadcast
        self.interval = interval
        self._task: asyncio.Task | None = None
        self._stop = asyncio.Event()
        self._mtimes: Dict[str, int] = {}
        self._hashes: Dict[str, str] = {}
        self._watched_extra: Set[str] = set()
        self._initialized = False

    def watch_path(self, path: Path) -> None:
        key = str(path.resolve())
        self._watched_extra.add(key)
        if path.exists():
            try:
                self._mtimes[key] = path.stat().st_mtime_ns
                self._hashes[key] = sha256_text(path.read_text(encoding="utf-8", errors="replace"))
            except OSError:
                pass

    def mark_written(self, path: Path, text: str) -> None:
        key = str(path.resolve())
        try:
            self._mtimes[key] = path.stat().st_mtime_ns
        except OSError:
            pass
        self._hashes[key] = sha256_text(text)

    async def start(self) -> None:
        self._stop.clear()
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._stop.set()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _scan_once(self) -> None:
        ws = get_workspace_root()
        scripts = await asyncio.to_thread(iter_workspace_scripts, ws)
        seen: Set[str] = set()

        for p in scripts:
            key = str(p.resolve())
            seen.add(key)
            try:
                mtime = p.stat().st_mtime_ns
            except OSError:
                continue

            if not self._initialized:
                self._mtimes[key] = mtime
                continue

            prev_mtime = self._mtimes.get(key)
            if prev_mtime is None:
                # Newly created script discovered!
                self._mtimes[key] = mtime
                try:
                    text = p.read_text(encoding="utf-8", errors="replace")
                    self._hashes[key] = sha256_text(text)
                except OSError:
                    continue
                await self.broadcast({"type": "workspace_changed", "action": "added", "path": to_rel_posix(p, ws)})
                continue

            if mtime == prev_mtime:
                continue

            self._mtimes[key] = mtime
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue

            digest = sha256_text(text)
            if digest == self._hashes.get(key):
                continue
            self._hashes[key] = digest

            # Suppress bounce-back if this exact text was written by our own UI/API
            if is_echo_hash(p, text):
                continue

            rel = to_rel_posix(p, ws)
            try:
                syncable = is_syncable_script(text)
                cfg = parse_plot_config(text) if syncable else None
                hints = None if syncable else extract_legacy_hints(text)
            except Exception as exc:
                await self.broadcast(
                    {
                        "type": "render_error",
                        "path": rel,
                        "code": text,
                        "error": f"PLOT_CONFIG syntax error: {exc}",
                    }
                )
                continue

            render_res = await run_preview(p)
            if render_res.get("ok"):
                await self.broadcast(
                    {
                        "type": "file_changed",
                        "path": rel,
                        "mode": "syncable" if syncable else "legacy",
                        "config": cfg,
                        "hints": hints,
                        "code": text,
                        "preview_url": render_res.get("preview_url"),
                        "preview_svg_url": render_res.get("preview_svg_url"),
                        "png_size": render_res.get("png_size"),
                        "outputs": find_sibling_outputs(p),
                        "elapsed_ms": render_res.get("elapsed_ms"),
                        "source": "external",
                    }
                )
            else:
                await self.broadcast(
                    {
                        "type": "render_error",
                        "path": rel,
                        "mode": "syncable" if syncable else "legacy",
                        "config": cfg,
                        "hints": hints,
                        "code": text,
                        "error": render_res.get("error", "Unknown render error"),
                        "source": "external",
                    }
                )

        if self._initialized:
            removed = set(self._mtimes.keys()) - seen
            for rk in removed:
                self._mtimes.pop(rk, None)
                self._hashes.pop(rk, None)
                try:
                    rel = to_rel_posix(Path(rk), ws)
                    await self.broadcast({"type": "workspace_changed", "action": "removed", "path": rel})
                except ValueError:
                    pass

        self._initialized = True

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self._scan_once()
            except Exception:
                pass
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=self.interval)
            except asyncio.TimeoutError:
                pass

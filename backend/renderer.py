# -*- coding: utf-8 -*-
"""
renderer.py — Fast preview renderer and PNG/SVG exporter for Plot Studio.

Uses subprocess isolation so matplotlib state never leaks across renders,
and serializes execution per script path to avoid race conditions during slider drags.
"""
from __future__ import annotations

import asyncio
import hashlib
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image

from config_sync import get_workspace_root, parse_plot_config, to_rel_posix

_SCRIPT_LOCKS: Dict[str, asyncio.Lock] = {}


def get_preview_dir() -> Path:
    d = Path(__file__).resolve().parent / ".cache" / "previews"
    d.mkdir(parents=True, exist_ok=True)
    return d


def preview_paths_for(script_path: Path) -> Dict[str, Path]:
    key = hashlib.sha1(str(script_path.resolve()).encode("utf-8")).hexdigest()[:16]
    d = get_preview_dir()
    return {
        "png": d / f"{key}.png",
        "svg": d / f"{key}.svg",
    }


def _get_lock(key: str) -> asyncio.Lock:
    if key not in _SCRIPT_LOCKS:
        _SCRIPT_LOCKS[key] = asyncio.Lock()
    return _SCRIPT_LOCKS[key]


def _image_size(path: Path) -> Optional[List[int]]:
    if not path.exists() or path.stat().st_size == 0:
        return None
    try:
        with Image.open(path) as im:
            return [int(im.size[0]), int(im.size[1])]
    except Exception:
        return None


def find_sibling_outputs(script_path: Path) -> List[Dict[str, Any]]:
    """List .png and .svg output files residing in the same folder as the script."""
    ws = get_workspace_root()
    out: List[Dict[str, Any]] = []
    if not script_path.parent.exists():
        return out
    for ext in (".png", ".svg"):
        for p in sorted(script_path.parent.glob(f"*{ext}")):
            if p.name.startswith("_preview") or p.name.startswith("."):
                continue
            stat = p.stat()
            out.append(
                {
                    "name": p.name,
                    "path": to_rel_posix(p, ws),
                    "ext": ext,
                    "size": stat.st_size,
                    "mtime": int(stat.st_mtime),
                    "png_size": _image_size(p) if ext == ".png" else None,
                }
            )
    return out


def run_preview_sync(script_path: Path, timeout: int = 30) -> Dict[str, Any]:
    """Synchronously render fast PNG+SVG preview (for syncable scripts) or run legacy script."""
    prev = preview_paths_for(script_path)
    source = script_path.read_text(encoding="utf-8", errors="replace")
    is_sync = parse_plot_config(source) is not None if "PLOT_CONFIG_START" in source else False

    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["MPLBACKEND"] = "Agg"
    if is_sync:
        env["PLOT_STUDIO_PREVIEW"] = "1"
        env["PLOT_STUDIO_PREVIEW_PATH"] = str(prev["png"])
        env["PLOT_STUDIO_PREVIEW_SVG_PATH"] = str(prev["svg"])

    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            [sys.executable, str(script_path)],
            cwd=str(script_path.parent),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Render timed out after {timeout}s", "stdout": "", "stderr": ""}

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    if proc.returncode != 0:
        return {
            "ok": False,
            "error": (proc.stderr or proc.stdout or f"Exit code {proc.returncode}").strip(),
            "stdout": proc.stdout,
            "stderr": proc.stderr,
            "elapsed_ms": elapsed_ms,
        }

    # For syncable scripts, return cache preview; for legacy scripts, pick newest PNG/SVG in folder
    ws = get_workspace_root()
    if is_sync and prev["png"].exists():
        return {
            "ok": True,
            "mode": "syncable",
            "preview_png": str(prev["png"]),
            "preview_svg": str(prev["svg"]) if prev["svg"].exists() else None,
            "preview_url": f"/api/preview?path={to_rel_posix(script_path, ws)}&fmt=png&v={int(time.time() * 1000)}",
            "preview_svg_url": f"/api/preview?path={to_rel_posix(script_path, ws)}&fmt=svg&v={int(time.time() * 1000)}",
            "png_size": _image_size(prev["png"]),
            "stdout": proc.stdout,
            "stderr": proc.stderr,
            "elapsed_ms": elapsed_ms,
        }

    outputs = find_sibling_outputs(script_path)
    pngs = [o for o in outputs if o["ext"] == ".png"]
    svgs = [o for o in outputs if o["ext"] == ".svg"]
    newest_png = max(pngs, key=lambda o: o["mtime"]) if pngs else None
    newest_svg = max(svgs, key=lambda o: o["mtime"]) if svgs else None
    return {
        "ok": True,
        "mode": "legacy",
        "preview_url": f"/api/asset?path={newest_png['path']}&v={int(time.time() * 1000)}" if newest_png else None,
        "preview_svg_url": f"/api/asset?path={newest_svg['path']}&v={int(time.time() * 1000)}" if newest_svg else None,
        "png_size": newest_png["png_size"] if newest_png else None,
        "outputs": outputs,
        "stdout": proc.stdout,
        "stderr": proc.stderr,
        "elapsed_ms": elapsed_ms,
    }


def run_export_sync(script_path: Path, timeout: int = 60) -> Dict[str, Any]:
    """Run script normally (no preview flag) to export full-resolution .png (600 DPI) & .svg."""
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["MPLBACKEND"] = "Agg"
    env.pop("PLOT_STUDIO_PREVIEW", None)
    env.pop("PLOT_STUDIO_PREVIEW_PATH", None)
    env.pop("PLOT_STUDIO_PREVIEW_SVG_PATH", None)

    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            [sys.executable, str(script_path)],
            cwd=str(script_path.parent),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Export timed out after {timeout}s", "files": []}

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    if proc.returncode != 0:
        return {
            "ok": False,
            "error": (proc.stderr or proc.stdout or f"Exit code {proc.returncode}").strip(),
            "stdout": proc.stdout,
            "stderr": proc.stderr,
            "files": [],
            "elapsed_ms": elapsed_ms,
        }

    outputs = find_sibling_outputs(script_path)
    return {
        "ok": True,
        "files": outputs,
        "stdout": proc.stdout,
        "stderr": proc.stderr,
        "elapsed_ms": elapsed_ms,
    }


async def run_preview(script_path: Path, timeout: int = 30) -> Dict[str, Any]:
    async with _get_lock(str(script_path.resolve())):
        return await asyncio.to_thread(run_preview_sync, script_path, timeout)


async def run_export(script_path: Path, timeout: int = 60) -> Dict[str, Any]:
    async with _get_lock(str(script_path.resolve())):
        return await asyncio.to_thread(run_export_sync, script_path, timeout)

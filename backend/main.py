# -*- coding: utf-8 -*-
"""
main.py — FastAPI backend for draw_outlayer Plot Studio.

Serves:
  - REST API (/api/*)
  - WebSocket live sync (/ws)
  - Streamable HTTP MCP endpoint (/mcp)
  - Built React + TailwindCSS SPA (frontend/dist) at /
"""
from __future__ import annotations

import asyncio
import shutil
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from config_sync import (
    atomic_write_text,
    deep_merge,
    extract_legacy_hints,
    get_workspace_root,
    is_syncable_script,
    parse_plot_config,
    replace_plot_config,
    resolve_safe_path,
    to_rel_posix,
)
from excel_inspector import inspect_excel_file
from mcp_core import TOOLS_SCHEMA, handle_jsonrpc, list_workspace_catalog
from renderer import find_sibling_outputs, preview_paths_for, run_export, run_preview
from script_generator import build_default_config, generate_script
from watcher import FileSyncWatcher

FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


class ConnectionManager:
    def __init__(self) -> None:
        self.clients: Set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        stale: List[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.clients.discard(ws)


ws_manager = ConnectionManager()
watcher = FileSyncWatcher(ws_manager.broadcast, interval=0.6)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await watcher.start()
    try:
        yield
    finally:
        await watcher.stop()


app = FastAPI(title="draw_outlayer Plot Studio", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8765",
        "http://localhost:8765",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConfigUpdateReq(BaseModel):
    path: str
    config: Dict[str, Any]
    render: bool = True


class CodeUpdateReq(BaseModel):
    path: str
    code: str
    render: bool = True


class CreateFigureReq(BaseModel):
    script_path: str
    spec: Dict[str, Any]


class PathReq(BaseModel):
    path: str


class ConvertReq(BaseModel):
    path: str
    spec: Dict[str, Any]


class GroupSyncReq(BaseModel):
    script_paths: List[str]
    ylim: Optional[List[float]] = None
    xlim: Optional[List[float]] = None
    y_major_ticks: Optional[List[float]] = None
    y_minor_step: Optional[float] = None
    legend_on_first_only: Optional[bool] = None
    export_after: bool = False


@app.get("/api/health")
async def health():
    return {
        "ok": True,
        "workspace": str(get_workspace_root()),
        "mcp_tools": [t["name"] for t in TOOLS_SCHEMA],
        "ws_clients": len(ws_manager.clients),
    }


@app.get("/api/workspace")
async def api_workspace(folder: str = "", pattern: str = ""):
    try:
        return list_workspace_catalog(folder, pattern)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/excel/inspect")
async def api_excel_inspect(path: str = Query(...), sheet: Optional[str] = None):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(path, ws)
        data = inspect_excel_file(p, sheet)
        data["path"] = to_rel_posix(p, ws)
        return data
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/figure")
async def api_get_figure(path: str = Query(...), render_if_missing: bool = True):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(path, ws)
        if not p.exists():
            raise HTTPException(status_code=404, detail=f"Script not found: {path}")
        source = p.read_text(encoding="utf-8", errors="replace")
        watcher.watch_path(p)
        syncable = is_syncable_script(source)
        cfg = parse_plot_config(source) if syncable else None
        hints = None if syncable else extract_legacy_hints(source)
        outputs = find_sibling_outputs(p)

        preview_url = None
        preview_svg_url = None
        png_size = None
        error = None

        if syncable:
            prev = preview_paths_for(p)
            if not prev["png"].exists() and render_if_missing:
                res = await run_preview(p)
                if res.get("ok"):
                    preview_url = res.get("preview_url")
                    preview_svg_url = res.get("preview_svg_url")
                    png_size = res.get("png_size")
                else:
                    error = res.get("error")
            elif prev["png"].exists():
                stamp = int(prev["png"].stat().st_mtime * 1000)
                preview_url = f"/api/preview?path={to_rel_posix(p, ws)}&fmt=png&v={stamp}"
                preview_svg_url = f"/api/preview?path={to_rel_posix(p, ws)}&fmt=svg&v={stamp}"
                from renderer import _image_size

                png_size = _image_size(prev["png"])
        else:
            pngs = [o for o in outputs if o["ext"] == ".png"]
            svgs = [o for o in outputs if o["ext"] == ".svg"]
            if pngs:
                newest = max(pngs, key=lambda o: o["mtime"])
                preview_url = f"/api/asset?path={newest['path']}&v={newest['mtime']}"
                png_size = newest["png_size"]
            if svgs:
                newest_s = max(svgs, key=lambda o: o["mtime"])
                preview_svg_url = f"/api/asset?path={newest_s['path']}&v={newest_s['mtime']}"

        return {
            "path": to_rel_posix(p, ws),
            "name": p.name,
            "mode": "syncable" if syncable else "legacy",
            "config": cfg,
            "hints": hints,
            "code": source,
            "outputs": outputs,
            "preview_url": preview_url,
            "preview_svg_url": preview_svg_url,
            "png_size": png_size,
            "error": error,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.put("/api/figure/config")
async def api_update_config(req: ConfigUpdateReq):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(req.path, ws)
        source = p.read_text(encoding="utf-8")
        if not is_syncable_script(source):
            raise HTTPException(status_code=400, detail="Legacy script cannot be updated via PLOT_CONFIG.")
        updated_code = replace_plot_config(source, req.config)
        atomic_write_text(p, updated_code, track_echo=True)
        watcher.mark_written(p, updated_code)

        res: Dict[str, Any] = {"ok": True, "path": to_rel_posix(p, ws), "config": req.config, "code": updated_code}
        if req.render:
            prev = await run_preview(p)
            res.update(prev)
        return res
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.put("/api/figure/code")
async def api_update_code(req: CodeUpdateReq):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(req.path, ws)
        atomic_write_text(p, req.code, track_echo=True)
        watcher.mark_written(p, req.code)

        syncable = is_syncable_script(req.code)
        cfg = None
        hints = None
        parse_err = None
        if syncable:
            try:
                cfg = parse_plot_config(req.code)
            except Exception as exc:
                parse_err = f"PLOT_CONFIG parse error: {exc}"
        else:
            hints = extract_legacy_hints(req.code)

        res: Dict[str, Any] = {
            "ok": parse_err is None,
            "path": to_rel_posix(p, ws),
            "mode": "syncable" if syncable else "legacy",
            "config": cfg,
            "hints": hints,
            "code": req.code,
            "error": parse_err,
        }
        if req.render and parse_err is None:
            prev = await run_preview(p)
            res.update(prev)
            res["outputs"] = find_sibling_outputs(p)
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/figure/create")
async def api_create_figure(req: CreateFigureReq):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(req.script_path, ws)
        cfg = build_default_config(req.spec)
        code = generate_script(cfg)
        atomic_write_text(p, code, track_echo=True)
        watcher.mark_written(p, code)
        prev = await run_preview(p)
        rel = to_rel_posix(p, ws)
        await ws_manager.broadcast({"type": "workspace_changed", "action": "added", "path": rel})
        return {
            "ok": prev.get("ok", False),
            "path": rel,
            "mode": "syncable",
            "config": cfg,
            "code": code,
            "preview_url": prev.get("preview_url"),
            "preview_svg_url": prev.get("preview_svg_url"),
            "png_size": prev.get("png_size"),
            "error": prev.get("error"),
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/figure/convert")
async def api_convert_legacy(req: ConvertReq):
    """Backup legacy script to .py.bak, then convert to syncable PLOT_CONFIG script."""
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(req.path, ws)
        if not p.exists():
            raise HTTPException(status_code=404, detail=f"Not found: {req.path}")
        bak = p.with_suffix(p.suffix + ".bak")
        shutil.copy2(p, bak)
        cfg = build_default_config(req.spec)
        code = generate_script(cfg)
        atomic_write_text(p, code, track_echo=True)
        watcher.mark_written(p, code)
        prev = await run_preview(p)
        return {
            "ok": prev.get("ok", False),
            "path": to_rel_posix(p, ws),
            "backup": to_rel_posix(bak, ws),
            "mode": "syncable",
            "config": cfg,
            "code": code,
            "preview_url": prev.get("preview_url"),
            "preview_svg_url": prev.get("preview_svg_url"),
            "png_size": prev.get("png_size"),
            "error": prev.get("error"),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/figure/render")
async def api_render_figure(req: PathReq):
    try:
        p = resolve_safe_path(req.path)
        return await run_preview(p)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/figure/export")
async def api_export_figure(req: PathReq):
    try:
        ws = get_workspace_root()
        p = resolve_safe_path(req.path, ws)
        res = await run_export(p)
        rel = to_rel_posix(p, ws)
        await ws_manager.broadcast(
            {
                "type": "export_complete",
                "path": rel,
                "ok": res.get("ok", False),
                "files": res.get("files", []),
                "error": res.get("error"),
            }
        )
        return {"path": rel, **res}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/group/sync")
async def api_group_sync(req: GroupSyncReq):
    ws = get_workspace_root()
    patch_common: Dict[str, Any] = {}
    if req.ylim is not None:
        patch_common["ylim"] = req.ylim
    if req.xlim is not None:
        patch_common["xlim"] = req.xlim
    if req.y_major_ticks is not None:
        patch_common["y_major_ticks"] = req.y_major_ticks
    if req.y_minor_step is not None:
        patch_common["y_minor_step"] = req.y_minor_step

    results: List[Dict[str, Any]] = []
    for idx, sp in enumerate(req.script_paths):
        try:
            p = resolve_safe_path(sp, ws)
            src = p.read_text(encoding="utf-8")
            cur = parse_plot_config(src)
            if cur is None:
                results.append({"path": to_rel_posix(p, ws), "ok": False, "error": "Legacy script"})
                continue
            item_patch = dict(patch_common)
            if req.legend_on_first_only is not None:
                item_patch["legend"] = {"enabled": idx == 0}
            merged = deep_merge(cur, item_patch)
            new_code = replace_plot_config(src, merged)
            atomic_write_text(p, new_code, track_echo=True)
            watcher.mark_written(p, new_code)
            prev = await run_preview(p)
            exp = await run_export(p) if req.export_after and prev.get("ok") else None
            results.append(
                {
                    "path": to_rel_posix(p, ws),
                    "ok": prev.get("ok", False),
                    "config": merged,
                    "preview_url": prev.get("preview_url"),
                    "preview_svg_url": prev.get("preview_svg_url"),
                    "png_size": prev.get("png_size"),
                    "exported": exp.get("files") if exp and exp.get("ok") else None,
                    "error": prev.get("error"),
                }
            )
        except Exception as exc:
            results.append({"path": sp, "ok": False, "error": str(exc)})

    payload = {"ok": all(r["ok"] for r in results), "updated": results}
    await ws_manager.broadcast({"type": "group_synced", "updated": results})
    return payload


@app.get("/api/preview")
async def api_preview(path: str = Query(...), fmt: str = Query("png")):
    p = resolve_safe_path(path)
    prev = preview_paths_for(p)
    target = prev["svg"] if fmt == "svg" else prev["png"]
    if not target.exists():
        raise HTTPException(status_code=404, detail="Preview not found")
    media = "image/svg+xml" if fmt == "svg" else "image/png"
    return FileResponse(
        str(target),
        media_type=media,
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/asset")
async def api_asset(path: str = Query(...)):
    p = resolve_safe_path(path)
    if not p.exists() or p.suffix.lower() not in (".png", ".svg"):
        raise HTTPException(status_code=404, detail="Asset not found")
    media = "image/svg+xml" if p.suffix.lower() == ".svg" else "image/png"
    return FileResponse(str(p), media_type=media, headers={"Cache-Control": "no-store"})


@app.post("/api/internal/notify")
async def api_internal_notify(request: Request):
    """Receives live events from mcp_stdio.py so the browser UI refreshes immediately."""
    event = await request.json()
    await ws_manager.broadcast(event)
    return {"ok": True}


@app.post("/mcp")
async def mcp_http_endpoint(request: Request):
    """Streamable HTTP MCP endpoint (JSON-RPC 2.0, spec 2025-03-26)."""
    payload = await request.json()
    resp = await handle_jsonrpc(payload, notify=ws_manager.broadcast)
    if resp is None:
        return JSONResponse(status_code=202, content={"ok": True})
    return JSONResponse(content=resp)


@app.websocket("/ws")
async def ws_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json({"type": "hello", "workspace": str(get_workspace_root()), "ts": time.time()})
        while True:
            _ = await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith(("api/", "mcp", "ws")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST.resolve())
        except ValueError:
            raise HTTPException(status_code=403, detail="Forbidden")
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="info")

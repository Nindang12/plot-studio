# -*- coding: utf-8 -*-
"""
mcp_core.py — Zero-dependency JSON-RPC 2.0 MCP server core for draw_outlayer Plot Studio.

Implements MCP protocol version 2025-03-26 (`initialize`, `ping`, `tools/list`, `tools/call`)
for both Streamable HTTP (`POST /mcp`) and Stdio (`mcp_stdio.py`) transports.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional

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
from renderer import find_sibling_outputs, run_export_sync, run_preview_sync
from script_generator import build_default_config, generate_script

IGNORED_DIRS = {"plot-studio", ".git", ".agents", "__pycache__", "node_modules", ".venv", "venv"}

NotifyCallback = Callable[[Dict[str, Any]], Awaitable[None]]


def list_workspace_catalog(folder: str = "", pattern: str = "") -> Dict[str, Any]:
    ws = get_workspace_root()
    base = resolve_safe_path(folder, ws) if folder else ws
    scripts: List[Dict[str, Any]] = []
    excels: List[Dict[str, Any]] = []
    pat_low = pattern.lower().strip()

    for p in sorted(base.rglob("*")):
        if not p.is_file():
            continue
        rel_parts = p.relative_to(ws).parts
        if any(part in IGNORED_DIRS or part.startswith(".") for part in rel_parts):
            continue
        rel = p.relative_to(ws).as_posix()
        if pat_low and pat_low not in rel.lower():
            continue
        if p.suffix.lower() == ".py":
            try:
                head = p.read_text(encoding="utf-8", errors="ignore")
                syncable = is_syncable_script(head)
            except OSError:
                syncable = False
            folder_rel = p.parent.relative_to(ws).as_posix()
            scripts.append(
                {
                    "name": p.name,
                    "path": rel,
                    "folder": "" if folder_rel == "." else folder_rel,
                    "group": rel_parts[0] if len(rel_parts) > 1 else "root",
                    "mode": "syncable" if syncable else "legacy",
                }
            )
        elif p.suffix.lower() == ".xlsx":
            folder_rel = p.parent.relative_to(ws).as_posix()
            excels.append(
                {
                    "name": p.name,
                    "path": rel,
                    "folder": "" if folder_rel == "." else folder_rel,
                }
            )

    return {"root": str(ws), "scripts": scripts, "excel_files": excels}


TOOLS_SCHEMA: List[Dict[str, Any]] = [
    {
        "name": "list_workspace_files",
        "description": "List Excel datasets (.xlsx) and Python plotting scripts (.py) in draw_outlayer with syncable/legacy status.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "folder": {"type": "string", "description": "Optional subfolder relative to workspace root."},
                "pattern": {"type": "string", "description": "Optional case-insensitive substring filter."},
            },
        },
    },
    {
        "name": "inspect_excel",
        "description": "Inspect sheet names, header row, exact column spellings, numeric min/max ranges, and detect reference-only Ar files.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative or absolute path to the .xlsx file inside workspace."},
                "sheet": {"type": "string", "description": "Optional sheet name filter."},
            },
            "required": ["path"],
        },
    },
    {
        "name": "get_figure_config",
        "description": "Read a plotting script's PLOT_CONFIG (or AST hints if legacy), Python code, and sibling PNG/SVG outputs.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_path": {"type": "string", "description": "Path to plot_*.py inside workspace."},
            },
            "required": ["script_path"],
        },
    },
    {
        "name": "create_figure",
        "description": (
            "Create a new GEMINI.md-compliant, 2-way syncable plot_*.py script (100% Times New Roman, 5.6x3.9, "
            "inward ticks 4 sides, PNG 600 DPI & SVG export only), render a fast preview, and notify the React UI."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_path": {"type": "string", "description": "Target path for the new plot_*.py inside workspace."},
                "spec": {
                    "type": "object",
                    "description": "PLOT_CONFIG spec dict containing output_name, figsize, xlim, ylim, xlabel, ylabel, x_major, x_minor, y_major_ticks (4-6 items), y_minor_step, ref_line, legend, species_tag, and series[].",
                },
                "render": {"type": "boolean", "description": "Render preview immediately (default true)."},
            },
            "required": ["script_path", "spec"],
        },
    },
    {
        "name": "update_figure_config",
        "description": "Deep-merge a partial patch into a syncable script's PLOT_CONFIG block (preserving custom Python code), re-render preview, and notify UI.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_path": {"type": "string", "description": "Path to syncable plot_*.py."},
                "patch": {"type": "object", "description": "Partial dict merged into PLOT_CONFIG."},
                "render": {"type": "boolean", "description": "Re-render preview immediately (default true)."},
            },
            "required": ["script_path", "patch"],
        },
    },
    {
        "name": "apply_group_sync",
        "description": "Unify ylim, y_major_ticks, y_minor_step, xlim, and optional legend-on-first across multiple syncable sibling figures.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_paths": {"type": "array", "items": {"type": "string"}, "description": "List of syncable plot_*.py paths."},
                "ylim": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
                "y_major_ticks": {"type": "array", "items": {"type": "number"}},
                "y_minor_step": {"type": "number"},
                "xlim": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
                "legend_on_first_only": {"type": "boolean"},
            },
            "required": ["script_paths"],
        },
    },
    {
        "name": "render_preview",
        "description": "Render a fast preview PNG/SVG for a script without modifying publication output files (for syncable scripts).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_path": {"type": "string"},
            },
            "required": ["script_path"],
        },
    },
    {
        "name": "export_figure",
        "description": "Export full-resolution .png (600 DPI) and .svg files directly next to the script.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "script_path": {"type": "string"},
            },
            "required": ["script_path"],
        },
    },
]


def execute_tool_sync(name: str, args: Dict[str, Any]) -> Dict[str, Any]:
    """Execute one MCP tool synchronously. Returns (result_dict) and optional `_event` key."""
    ws = get_workspace_root()

    if name == "list_workspace_files":
        return list_workspace_catalog(args.get("folder", ""), args.get("pattern", ""))

    if name == "inspect_excel":
        p = resolve_safe_path(args["path"], ws)
        info = inspect_excel_file(p, args.get("sheet"))
        info["path"] = to_rel_posix(p, ws)
        return info

    if name == "get_figure_config":
        p = resolve_safe_path(args["script_path"], ws)
        source = p.read_text(encoding="utf-8", errors="replace")
        syncable = is_syncable_script(source)
        return {
            "path": to_rel_posix(p, ws),
            "mode": "syncable" if syncable else "legacy",
            "config": parse_plot_config(source) if syncable else None,
            "hints": None if syncable else extract_legacy_hints(source),
            "code": source,
            "outputs": find_sibling_outputs(p),
        }

    if name == "create_figure":
        p = resolve_safe_path(args["script_path"], ws)
        cfg = build_default_config(args["spec"])
        code = generate_script(cfg)
        atomic_write_text(p, code, track_echo=False)
        rel = to_rel_posix(p, ws)
        result: Dict[str, Any] = {"ok": True, "path": rel, "config": cfg}
        if args.get("render", True):
            prev = run_preview_sync(p)
            result["render"] = prev
            result["_event"] = {
                "type": "file_changed",
                "path": rel,
                "mode": "syncable",
                "config": cfg,
                "code": code,
                "preview_url": prev.get("preview_url"),
                "preview_svg_url": prev.get("preview_svg_url"),
                "png_size": prev.get("png_size"),
                "source": "mcp",
                "focus": True,
            }
        return result

    if name == "update_figure_config":
        p = resolve_safe_path(args["script_path"], ws)
        source = p.read_text(encoding="utf-8")
        current = parse_plot_config(source)
        if current is None:
            raise ValueError(f"Script {args['script_path']} is legacy (missing PLOT_CONFIG markers).")
        merged = deep_merge(current, args["patch"])
        updated_code = replace_plot_config(source, merged)
        atomic_write_text(p, updated_code, track_echo=False)
        rel = to_rel_posix(p, ws)
        result = {"ok": True, "path": rel, "config": merged}
        if args.get("render", True):
            prev = run_preview_sync(p)
            result["render"] = prev
            result["_event"] = {
                "type": "file_changed",
                "path": rel,
                "mode": "syncable",
                "config": merged,
                "code": updated_code,
                "preview_url": prev.get("preview_url"),
                "preview_svg_url": prev.get("preview_svg_url"),
                "png_size": prev.get("png_size"),
                "source": "mcp",
                "focus": True,
            }
        return result

    if name == "apply_group_sync":
        paths = args["script_paths"]
        patch_common: Dict[str, Any] = {}
        for k in ("ylim", "y_major_ticks", "y_minor_step", "xlim"):
            if k in args and args[k] is not None:
                patch_common[k] = args[k]
        legend_first = args.get("legend_on_first_only")
        updated_list: List[Dict[str, Any]] = []
        for idx, sp in enumerate(paths):
            p = resolve_safe_path(sp, ws)
            source = p.read_text(encoding="utf-8")
            current = parse_plot_config(source)
            if current is None:
                updated_list.append({"path": to_rel_posix(p, ws), "ok": False, "error": "Legacy script"})
                continue
            item_patch = dict(patch_common)
            if legend_first is not None:
                item_patch["legend"] = {"enabled": idx == 0}
            merged = deep_merge(current, item_patch)
            updated_code = replace_plot_config(source, merged)
            atomic_write_text(p, updated_code, track_echo=False)
            prev = run_preview_sync(p)
            updated_list.append(
                {
                    "path": to_rel_posix(p, ws),
                    "ok": prev.get("ok", False),
                    "png_size": prev.get("png_size"),
                    "preview_url": prev.get("preview_url"),
                    "error": prev.get("error"),
                }
            )
        return {
            "ok": all(u["ok"] for u in updated_list),
            "updated": updated_list,
            "_event": {"type": "group_synced", "updated": updated_list, "source": "mcp"},
        }

    if name == "render_preview":
        p = resolve_safe_path(args["script_path"], ws)
        prev = run_preview_sync(p)
        rel = to_rel_posix(p, ws)
        return {
            **prev,
            "path": rel,
            "_event": {
                "type": "file_changed" if prev.get("ok") else "render_error",
                "path": rel,
                "preview_url": prev.get("preview_url"),
                "preview_svg_url": prev.get("preview_svg_url"),
                "png_size": prev.get("png_size"),
                "error": prev.get("error"),
                "source": "mcp",
            },
        }

    if name == "export_figure":
        p = resolve_safe_path(args["script_path"], ws)
        exp = run_export_sync(p)
        rel = to_rel_posix(p, ws)
        return {
            **exp,
            "path": rel,
            "_event": {
                "type": "export_complete",
                "path": rel,
                "ok": exp.get("ok", False),
                "files": exp.get("files", []),
                "error": exp.get("error"),
                "source": "mcp",
            },
        }

    raise ValueError(f"Unknown MCP tool: {name}")


SERVER_INSTRUCTIONS = (
    "Plot Studio creates and syncs 2-way editable matplotlib scripts (PLOT_CONFIG block) in draw_outlayer. "
    "Always call inspect_excel before create_figure; honor GEMINI.md (100% Times New Roman, figsize 5.6x3.9, "
    "inward ticks on all 4 sides, 4-6 Y-axis major ticks, xlim=[0, 42] for 1-40 MPa, PNG 600 DPI & SVG only). "
    "For Pure_* 2-row NIST/Mie-SAFT headers, pass x_col_idx and y_col_idx. "
    "Use apply_group_sync to unify ylim/y_major_ticks across sibling plots and export_figure for final outputs."
)

PROMPTS_SCHEMA: List[Dict[str, Any]] = [
    {
        "name": "prompt_new_figure",
        "description": "Inspect an Excel dataset and create a GEMINI.md-compliant 2-way syncable plot (PNG & SVG).",
        "arguments": [
            {"name": "excel_path", "description": "Path to source .xlsx file inside draw_outlayer (optional)", "required": False},
        ],
    },
    {
        "name": "prompt_pure_gas",
        "description": "Plot rho_vs_P and f_vs_P for a Pure_* gas folder (SAFT solid, NIST dashed, xlim 0-42).",
        "arguments": [
            {"name": "folder", "description": "Pure gas folder (e.g. Pure_01_He, Pure_02_Ne, Pure_CO2) (optional)", "required": False},
        ],
    },
    {
        "name": "prompt_fractionation",
        "description": "Plot alpha_{X/Ar} vs P with y=1.0 dotted line (handles reference-only Ar caveat).",
        "arguments": [
            {"name": "folder", "description": "Fractionation folder (e.g. Fractionation_H2-H2O/He) (optional)", "required": False},
        ],
    },
    {
        "name": "prompt_group_sync",
        "description": "Unify ylim, 4-6 y_major_ticks, and legend-on-first across sibling plots in a group.",
        "arguments": [
            {"name": "group_folder", "description": "Group folder containing plot_*.py sibling scripts (optional)", "required": False},
        ],
    },
    {
        "name": "prompt_edit_legend",
        "description": "Refine legend (show_in_legend, ncol, bbox_to_anchor) and optional (a)/(b) subfig_tag.",
        "arguments": [
            {"name": "script_path", "description": "Path to syncable plot_*.py script (optional)", "required": False},
        ],
    },
]


def _build_prompt(name: str, args: Dict[str, Any]) -> Dict[str, Any]:
    if name == "prompt_new_figure":
        excel_path = str(args.get("excel_path") or "").strip()
        target = f"`{excel_path}`" if excel_path else "the `.xlsx` file specified by the user (ask if omitted)"
        text = (
            f"Use the plot-studio MCP tools to inspect {target} with `inspect_excel`, "
            "verify sheet names, headers, and numeric min/max ranges, then create a GEMINI.md-compliant "
            "2-way syncable script with `create_figure` (100% Times New Roman, 5.6x3.9 in, inward ticks 4 sides, "
            "4-6 Y-axis major ticks, bold DT_COLORS palette, PNG 600 DPI & SVG export only). "
            "Render and visually check the PNG, fix any label/legend overlap, then call `export_figure`."
        )
    elif name == "prompt_pure_gas":
        folder = str(args.get("folder") or "").strip()
        target = f"`{folder}`" if folder else "the `Pure_*` folder specified by the user (ask if omitted)"
        text = (
            f"Use plot-studio MCP tools to list and inspect the Excel workbook in {target}. "
            "Note Pure_* Excel files use a 2-row banner header (NIST / Mie-SAFT on row 1, duplicate column names on row 2), "
            "so pass explicit `x_col_idx` and `y_col_idx` in each series `source`. "
            "Create two syncable scripts (`rho_vs_P` and `f_vs_P`) with SAFT-VR Mie solid (`-`), NIST dashed (`--`), "
            "colors `#cc0000` (313.15 K), `#00aa00` (333.15 K), `#0033cc` (393.15 K), `#d49a00` (423.15 K), "
            "`xlim=[0, 42]`, 4-6 Y-axis major ticks, species tag at `(0.955, 0.065)`, legend enabled ONLY on `Pure_H2`. "
            "Export PNG (600 DPI) & SVG and visually verify both images."
        )
    elif name == "prompt_fractionation":
        folder = str(args.get("folder") or "").strip()
        target = f"`{folder}`" if folder else "the `Fractionation_*` folder specified by the user (ask if omitted)"
        text = (
            f"Use plot-studio MCP tools to list and inspect {target}. "
            "If the workbook is reference-only Ar (`is_reference_only=true`, no `αC_*` column), report that clearly and stop. "
            "Otherwise create a 2-way syncable `plot_*_fractionation.py` with solid curves (`#cc0000`, `#00aa00`, `#d49a00`), "
            "horizontal dotted reference line at `y = 1.0`, `xlim=[0, 42]`, 4-6 Y-axis major ticks, bottom-right species tag `(0.955, 0.065)`, "
            "and legend only on the first (`He`) plot. Export PNG (600 DPI) & SVG and verify visually."
        )
    elif name == "prompt_group_sync":
        group_folder = str(args.get("group_folder") or "").strip()
        target = f"`{group_folder}`" if group_folder else "the group folder specified by the user (ask if omitted)"
        text = (
            f"Use plot-studio MCP `list_workspace_files` on {target} and inspect each sibling figure's config "
            "with `get_figure_config`. Choose a unified `ylim`, 4-6 `y_major_ticks`, and `y_minor_step` covering all curves "
            "without clipping legends or bottom-right species tags. Call `apply_group_sync` with `legend_on_first_only=true`, "
            "then call `export_figure` for each script and confirm identical PNG pixel dimensions."
        )
    elif name == "prompt_edit_legend":
        script_path = str(args.get("script_path") or "").strip()
        target = f"`{script_path}`" if script_path else "the syncable `plot_*.py` script specified by the user (ask if omitted)"
        text = (
            f"Use plot-studio MCP `get_figure_config` on {target}. "
            "Update legend layout (`show_in_legend`, `label`, `ncol`, `loc`, `title`, `use_bbox_anchor`/`bbox_x`/`bbox_y`, `frameon`) "
            "and/or `subfig_tag` (`(a)`, `(b)`, ...) via `update_figure_config` so nothing overlaps the curves, "
            "then export PNG (600 DPI) & SVG and inspect the rendered PNG."
        )
    else:
        raise ValueError(f"Unknown MCP prompt: {name}")

    desc = next((p["description"] for p in PROMPTS_SCHEMA if p["name"] == name), "")
    return {
        "description": desc,
        "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
    }


async def handle_jsonrpc(
    payload: Dict[str, Any],
    notify: Optional[NotifyCallback] = None,
) -> Optional[Dict[str, Any]]:
    """Process one JSON-RPC 2.0 MCP message. Returns None for notifications."""
    method = payload.get("method")
    msg_id = payload.get("id")
    params = payload.get("params") or {}

    if method in ("notifications/initialized", "initialized"):
        return None

    if method == "initialize":
        client_ver = params.get("protocolVersion", "2025-03-26")
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": client_ver if client_ver in ("2024-11-05", "2025-03-26") else "2025-03-26",
                "capabilities": {
                    "tools": {"listChanged": False},
                    "prompts": {"listChanged": False},
                },
                "serverInfo": {"name": "plot-studio", "version": "1.0.0"},
                "instructions": SERVER_INSTRUCTIONS,
            },
        }

    if method == "ping":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {}}

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOLS_SCHEMA}}

    if method == "prompts/list":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {"prompts": PROMPTS_SCHEMA}}

    if method == "prompts/get":
        pname = params.get("name", "")
        pargs = params.get("arguments") or {}
        try:
            return {"jsonrpc": "2.0", "id": msg_id, "result": _build_prompt(pname, pargs)}
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "error": {"code": -32602, "message": str(exc)},
            }

    if method == "tools/call":
        tname = params.get("name", "")
        targs = params.get("arguments") or {}
        try:
            res = execute_tool_sync(tname, targs)
            event = res.pop("_event", None)
            if event and notify is not None:
                await notify(event)
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False, indent=2)}],
                    "isError": False,
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": f"Error: {exc}"}],
                    "isError": True,
                },
            }

    if msg_id is None:
        return None

    return {
        "jsonrpc": "2.0",
        "id": msg_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }

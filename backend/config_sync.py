# -*- coding: utf-8 -*-
"""
config_sync.py — Safe AST-based two-way sync for PLOT_CONFIG inside plot_*.py.

Guarantees:
  - Uses ast.parse + ast.literal_eval only (never exec/eval on untrusted text).
  - Replaces only the block between `# <<< PLOT_CONFIG_START` and `# >>> PLOT_CONFIG_END`,
    preserving all custom Python code outside the block.
  - Atomic writes (temp file + os.replace) and SHA-256 hash tracking to suppress watcher echoes.
  - Strict workspace path resolution guard to block path traversal.
"""
from __future__ import annotations

import ast
import hashlib
import os
import re
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

CONFIG_START = "# <<< PLOT_CONFIG_START"
CONFIG_END = "# >>> PLOT_CONFIG_END"

# Tracks the last SHA-256 hash written by the UI/API for each resolved file path
_LAST_WRITTEN_HASHES: Dict[str, str] = {}


def get_workspace_root() -> Path:
    env_root = os.environ.get("PLOT_STUDIO_ROOT")
    if env_root:
        return Path(env_root).resolve()
    # plot-studio/backend/config_sync.py -> go up 2 levels to workspace root
    return Path(__file__).resolve().parents[2]


def resolve_safe_path(rel_or_abs: str, root: Optional[Path] = None) -> Path:
    """Resolve path and verify it stays strictly inside WORKSPACE_ROOT."""
    ws = (root or get_workspace_root()).resolve()
    raw = Path(rel_or_abs)
    candidate = raw.resolve() if raw.is_absolute() else (ws / raw).resolve()
    try:
        candidate.relative_to(ws)
    except ValueError as exc:
        raise ValueError(f"Path outside workspace root is forbidden: {rel_or_abs}") from exc
    return candidate


def to_rel_posix(path: Path, root: Optional[Path] = None) -> str:
    ws = (root or get_workspace_root()).resolve()
    return path.resolve().relative_to(ws).as_posix()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def record_written_hash(path: Path, text: str) -> str:
    digest = sha256_text(text)
    _LAST_WRITTEN_HASHES[str(path.resolve())] = digest
    return digest


def is_echo_hash(path: Path, text: str) -> bool:
    digest = sha256_text(text)
    return _LAST_WRITTEN_HASHES.get(str(path.resolve())) == digest


def atomic_write_text(path: Path, text: str, track_echo: bool = True) -> str:
    """Write UTF-8 text atomically and optionally record SHA-256 for echo suppression."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".plot_studio_", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return record_written_hash(path, text) if track_echo else sha256_text(text)


def _format_str(val: str) -> str:
    """Format strings cleanly, using raw double-quoted strings for LaTeX backslashes."""
    if "\\" in val and '"' not in val and "\n" not in val and not val.endswith("\\"):
        return f'r"{val}"'
    return repr(val)


def format_py_literal(obj: Any, indent: int = 0) -> str:
    """Pretty-format a Python literal dict/list compatible with ast.literal_eval."""
    pad = "    " * indent
    inner = "    " * (indent + 1)

    if obj is None:
        return "None"
    if isinstance(obj, bool):
        return "True" if obj else "False"
    if isinstance(obj, (int, float)):
        return repr(obj)
    if isinstance(obj, str):
        return _format_str(obj)
    if isinstance(obj, (list, tuple)):
        if not obj:
            return "[]"
        # Compact flat list of primitives when short
        if all(isinstance(x, (int, float, bool)) for x in obj) and len(obj) <= 10:
            return "[" + ", ".join(format_py_literal(x, 0) for x in obj) + "]"
        items = ",\n".join(f"{inner}{format_py_literal(x, indent + 1)}" for x in obj)
        return f"[\n{items},\n{pad}]"
    if isinstance(obj, dict):
        if not obj:
            return "{}"
        # Keep tiny dicts on one line when simple
        if (
            len(obj) <= 6
            and all(isinstance(k, str) for k in obj.keys())
            and all(isinstance(v, (int, float, bool, type(None))) or (isinstance(v, str) and len(v) <= 24) for v in obj.values())
        ):
            inline = "{" + ", ".join(f'"{k}": {format_py_literal(v, 0)}' for k, v in obj.items()) + "}"
            if len(inline) <= 100:
                return inline
        items = ",\n".join(f'{inner}"{k}": {format_py_literal(v, indent + 1)}' for k, v in obj.items())
        return f"{{\n{items},\n{pad}}}"
    raise ValueError(f"Unsupported type in PLOT_CONFIG: {type(obj).__name__}")


def render_config_block(config: Dict[str, Any]) -> str:
    return f"{CONFIG_START}\nPLOT_CONFIG = {format_py_literal(config, 0)}\n{CONFIG_END}"


def find_config_span(source: str) -> Optional[Tuple[int, int]]:
    """Return (start_idx, end_idx) covering marker lines if present."""
    s_idx = source.find(CONFIG_START)
    if s_idx == -1:
        return None
    e_marker = source.find(CONFIG_END, s_idx)
    if e_marker == -1:
        return None
    e_idx = e_marker + len(CONFIG_END)
    return (s_idx, e_idx)


def parse_plot_config(source: str) -> Optional[Dict[str, Any]]:
    """Safely parse PLOT_CONFIG dict via ast.literal_eval. Returns None if legacy/missing."""
    span = find_config_span(source)
    if span is not None:
        block = source[span[0] : span[1]]
        tree = ast.parse(block)
    else:
        return None

    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "PLOT_CONFIG":
                    value = ast.literal_eval(node.value)
                    if not isinstance(value, dict):
                        raise ValueError("PLOT_CONFIG must be a dictionary literal")
                    return value
    raise ValueError("PLOT_CONFIG marker block found, but PLOT_CONFIG assignment is missing")


def replace_plot_config(source: str, new_config: Dict[str, Any]) -> str:
    """Replace only the marked PLOT_CONFIG block inside source, preserving custom code."""
    span = find_config_span(source)
    if span is None:
        raise ValueError("Script does not contain PLOT_CONFIG markers (legacy mode)")
    block = render_config_block(new_config)
    return source[: span[0]] + block + source[span[1] :]


def deep_merge(base: Dict[str, Any], patch: Dict[str, Any]) -> Dict[str, Any]:
    """Deep-merge patch dict into a copy of base dict."""
    out = dict(base)
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def _safe_eval_simple(node: ast.AST) -> Any:
    try:
        return ast.literal_eval(node)
    except Exception:
        return None


def extract_legacy_hints(source: str) -> Dict[str, Any]:
    """Inspect a legacy plotting script using AST to extract read-only parameter hints."""
    hints: Dict[str, Any] = {
        "figsize": None,
        "xlim": None,
        "ylim": None,
        "xlabel": None,
        "ylabel": None,
        "y_major_ticks": None,
        "colors": [],
        "has_legend": False,
        "has_ref_line": False,
        "species_tags": [],
        "excel_files": [],
    }
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return hints

    colors_seen: List[str] = []
    hex_re = re.compile(r"^#[0-9a-fA-F]{6}$")

    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            val = node.value.strip()
            if hex_re.match(val) and val.lower() not in [c.lower() for c in colors_seen]:
                colors_seen.append(val)
            if val.lower().endswith(".xlsx") and val not in hints["excel_files"]:
                hints["excel_files"].append(val)

        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id in ("y_maj", "Y_MAJ"):
                    v = _safe_eval_simple(node.value)
                    if isinstance(v, list):
                        hints["y_major_ticks"] = v

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            name = node.func.attr
            if name == "subplots":
                for kw in node.keywords:
                    if kw.arg == "figsize":
                        v = _safe_eval_simple(kw.value)
                        if isinstance(v, (tuple, list)) and len(v) == 2:
                            hints["figsize"] = [float(v[0]), float(v[1])]
            elif name == "set_xlim" and len(node.args) >= 2:
                x0, x1 = _safe_eval_simple(node.args[0]), _safe_eval_simple(node.args[1])
                if isinstance(x0, (int, float)) and isinstance(x1, (int, float)):
                    hints["xlim"] = [float(x0), float(x1)]
            elif name == "set_ylim" and len(node.args) >= 2:
                y0, y1 = _safe_eval_simple(node.args[0]), _safe_eval_simple(node.args[1])
                if isinstance(y0, (int, float)) and isinstance(y1, (int, float)):
                    hints["ylim"] = [float(y0), float(y1)]
            elif name == "set_xlabel" and node.args:
                v = _safe_eval_simple(node.args[0])
                if isinstance(v, str):
                    hints["xlabel"] = v
            elif name == "set_ylabel" and node.args:
                v = _safe_eval_simple(node.args[0])
                if isinstance(v, str):
                    hints["ylabel"] = v
            elif name == "legend":
                hints["has_legend"] = True
            elif name == "axhline":
                hints["has_ref_line"] = True
            elif name == "text" and len(node.args) >= 3:
                tx = _safe_eval_simple(node.args[0])
                ty = _safe_eval_simple(node.args[1])
                ts = _safe_eval_simple(node.args[2])
                if isinstance(ts, str):
                    hints["species_tags"].append({"x": tx, "y": ty, "text": ts})

    hints["colors"] = colors_seen[:10]
    return hints


def is_syncable_script(source: str) -> bool:
    return find_config_span(source) is not None

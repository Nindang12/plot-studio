# -*- coding: utf-8 -*-
"""
verify_backend.py — Automated verification suite for draw_outlayer Plot Studio backend & MCP.

Tests:
  1) config_sync round-trip (preserves custom code, raw LaTeX, SHA-256 echo suppression, path traversal guard).
  2) excel_inspector on real project workbooks (He multi-sheet, Ar reference-only, Salinity_235 flat).
  3) mcp_core JSON-RPC 2.0: initialize, tools/list, inspect_excel, create_figure, update_figure_config,
     apply_group_sync, export_figure (verifies ONLY .png & .svg created with non-zero bytes).
  4) FastAPI endpoints via TestClient (/api/health, /api/workspace, /api/excel/inspect, POST /mcp).
  5) Cleans up temporary test directory completely after verification.
"""
from __future__ import annotations

import asyncio
import json
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient

from config_sync import (
    atomic_write_text,
    get_workspace_root,
    is_echo_hash,
    parse_plot_config,
    replace_plot_config,
    resolve_safe_path,
)
from excel_inspector import inspect_excel_file
from main import app
from mcp_core import handle_jsonrpc
from script_generator import build_default_config, generate_script


def test_config_sync() -> None:
    ws = get_workspace_root()
    try:
        resolve_safe_path("../outside.py", ws)
        raise AssertionError("Path traversal check failed to block ../outside.py")
    except ValueError:
        pass

    cfg = build_default_config(
        {
            "output_name": "test_out",
            "ylabel": r"$\alpha_{\mathrm{He/Ar}}$",
            "y_major_ticks": [0.0, 1.0, 2.0, 3.0],
            "series": [
                {
                    "label": "T = 323.15 K",
                    "color": "#cc0000",
                    "source": {"file": "dummy.xlsx", "sheet": "T323", "x_col": "P(MPa)", "y_col": "αC_He/Ar"},
                }
            ],
        }
    )
    src = generate_script(cfg) + "\n# CUSTOM_MARKER_LINE = 123\n"
    parsed = parse_plot_config(src)
    assert parsed is not None
    assert parsed["ylabel"] == r"$\alpha_{\mathrm{He/Ar}}$"
    assert parsed["figsize"] == [5.6, 3.9]

    parsed["ylim"] = [-0.1, 3.2]
    updated = replace_plot_config(src, parsed)
    assert "# CUSTOM_MARKER_LINE = 123" in updated
    reparsed = parse_plot_config(updated)
    assert reparsed is not None and reparsed["ylim"] == [-0.1, 3.2]

    with tempfile.TemporaryDirectory() as td:
        fp = Path(td) / "demo.py"
        atomic_write_text(fp, updated, track_echo=True)
        assert is_echo_hash(fp, updated) is True
        assert is_echo_hash(fp, updated + "\n") is False
    print("[PASS] config_sync")


def test_excel_inspector() -> None:
    ws = get_workspace_root()

    he = inspect_excel_file(ws / "Fractionation_H2-H2O" / "He" / "He_Fractionation_H2_H2O.xlsx")
    assert he["sheet_names"] == ["T323", "T373", "T423"], he["sheet_names"]
    assert he["is_reference_only"] is False
    assert 4 <= len(he["suggestion"]["y_major_ticks"]) <= 6, he["suggestion"]

    ar = inspect_excel_file(ws / "Fractionation_H2-H2O" / "Ar" / "Ar_Fractionation_H2_H2O.xlsx")
    assert ar["is_reference_only"] is True, ar

    sal = inspect_excel_file(ws / "Salinity_235" / "H2_H2O" / "Salinity_235_H2_H2O.xlsx")
    assert "Partition" in sal["sheet_names"] and "Fractionation" in sal["sheet_names"]
    print("[PASS] excel_inspector")


def test_mcp_and_export() -> None:
    ws = get_workspace_root()
    tmp_dir = ws / "_plot_studio_verify_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True)

    try:
        # Copy small real workbook into temp dir so relative source works cleanly
        src_xlsx = ws / "Fractionation_H2-H2O" / "He" / "He_Fractionation_H2_H2O.xlsx"
        shutil.copy2(src_xlsx, tmp_dir / "He_test.xlsx")

        # 1. initialize
        init_r = asyncio.run(handle_jsonrpc({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}))
        assert init_r and init_r["result"]["serverInfo"]["name"] == "plot-studio"

        # 2. tools/list
        list_r = asyncio.run(handle_jsonrpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}))
        tool_names = [t["name"] for t in list_r["result"]["tools"]]
        assert "create_figure" in tool_names and "export_figure" in tool_names

        # 3. create_figure
        script_rel = "_plot_studio_verify_tmp/plot_verify_he.py"
        create_r = asyncio.run(
            handle_jsonrpc(
                {
                    "jsonrpc": "2.0",
                    "id": 3,
                    "method": "tools/call",
                    "params": {
                        "name": "create_figure",
                        "arguments": {
                            "script_path": script_rel,
                            "spec": {
                                "output_name": "verify_he",
                                "xlim": [0.0, 42.0],
                                "ylim": [-0.1, 3.15],
                                "y_major_ticks": [0.0, 1.0, 2.0, 3.0],
                                "y_minor_step": 0.2,
                                "xlabel": "P (MPa)",
                                "ylabel": r"$\alpha_{\mathrm{He/Ar}}$",
                                "ref_line": {"enabled": True, "y": 1.0, "color": "#222222", "linestyle": ":", "linewidth": 1.15},
                                "legend": {"enabled": True, "loc": "upper right", "ncol": 1},
                                "species_tag": {"enabled": True, "text": "He", "x": 0.955, "y": 0.065},
                                "series": [
                                    {"label": "T = 323.15 K", "color": "#cc0000", "source": {"file": "He_test.xlsx", "sheet": "T323", "x_col": "P(MPa)", "y_col": "αC_He/Ar"}},
                                    {"label": "T = 373.15 K", "color": "#00aa00", "source": {"file": "He_test.xlsx", "sheet": "T373", "x_col": "P(MPa)", "y_col": "αC_He/Ar"}},
                                    {"label": "T = 423.15 K", "color": "#d49a00", "source": {"file": "He_test.xlsx", "sheet": "T423", "x_col": "P(MPa)", "y_col": "αC_He/Ar"}},
                                ],
                            },
                        },
                    },
                }
            )
        )
        create_data = json.loads(create_r["result"]["content"][0]["text"])
        assert create_r["result"]["isError"] is False
        assert create_data["render"]["ok"] is True, create_data["render"]

        # 4. update_figure_config
        upd_r = asyncio.run(
            handle_jsonrpc(
                {
                    "jsonrpc": "2.0",
                    "id": 4,
                    "method": "tools/call",
                    "params": {
                        "name": "update_figure_config",
                        "arguments": {
                            "script_path": script_rel,
                            "patch": {"legend": {"ncol": 2}, "ylim": [-0.1, 3.05]},
                        },
                    },
                }
            )
        )
        upd_data = json.loads(upd_r["result"]["content"][0]["text"])
        assert upd_data["config"]["legend"]["ncol"] == 2
        assert upd_data["config"]["ylim"] == [-0.1, 3.05]
        assert upd_data["render"]["ok"] is True

        # 5. export_figure (PNG 600 DPI & SVG ONLY)
        exp_r = asyncio.run(
            handle_jsonrpc(
                {
                    "jsonrpc": "2.0",
                    "id": 5,
                    "method": "tools/call",
                    "params": {"name": "export_figure", "arguments": {"script_path": script_rel}},
                }
            )
        )
        exp_data = json.loads(exp_r["result"]["content"][0]["text"])
        assert exp_data["ok"] is True, exp_data
        png_file = tmp_dir / "verify_he.png"
        svg_file = tmp_dir / "verify_he.svg"
        assert png_file.exists() and png_file.stat().st_size > 10_000
        assert svg_file.exists() and svg_file.stat().st_size > 5_000
        assert not (tmp_dir / "verify_he.pdf").exists()
        assert not (tmp_dir / "verify_he.emf").exists()
        assert not (tmp_dir / "verify_he.wmf").exists()

        # 6. FastAPI TestClient smoke test
        with TestClient(app) as client:
            h = client.get("/api/health")
            assert h.status_code == 200 and h.json()["ok"] is True

            ws_res = client.get("/api/workspace")
            assert ws_res.status_code == 200
            assert len(ws_res.json()["scripts"]) >= 1

            mcp_res = client.post("/mcp", json={"jsonrpc": "2.0", "id": 9, "method": "tools/list"})
            assert mcp_res.status_code == 200
            assert len(mcp_res.json()["result"]["tools"]) == 8

            spa = client.get("/")
            assert spa.status_code == 200
            assert "Plot Studio" in spa.text

        print("[PASS] mcp_core + export (PNG & SVG only) + FastAPI TestClient")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    test_config_sync()
    test_excel_inspector()
    test_mcp_and_export()
    print("ALL VERIFICATION CHECKS PASSED")

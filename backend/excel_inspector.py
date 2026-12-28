# -*- coding: utf-8 -*-
"""
excel_inspector.py — Read-only Excel inspector supporting draw_outlayer layouts:
  1) Multi-sheet temperature layout (e.g., T323, T373, T423 with header row near line 30).
  2) Flat tabular layout (e.g., Salinity_235 Partition / Fractionation with Species & Cs columns).
  3) Reference species detection (e.g., Ar_Fractionation_* lacking alphaC columns).
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict, List, Optional

import openpyxl


def _clean_str(val: Any) -> str:
    return str(val).strip() if val is not None else ""


def _find_header_row(rows: List[tuple]) -> int:
    """Heuristically locate the header row containing column names (skipping comment/banner rows)."""
    tokens = (
        "p(mpa)", "p (mpa)", "t(k)", "t (k)", "pressure", "density", "fugacity", "temperature",
        "species", "kc_s", "alpha_s", "kh_saft", "αc_", "αx_",
    )
    for idx, row in enumerate(rows[:60]):
        cells = [_clean_str(c) for c in row]
        non_empty = [c for c in cells if c]
        if len(non_empty) < 2:
            continue
        # Skip rows where cells are long multiline comment paragraphs
        if any("\n" in c or len(c) > 80 for c in non_empty[:2]):
            continue
        if any(any(tok in c.lower() for tok in tokens) for c in non_empty):
            return idx
    for idx, row in enumerate(rows[:20]):
        cells = [_clean_str(c) for c in row]
        non_empty = [c for c in cells if c]
        if len(non_empty) >= 2 and not non_empty[0].startswith("# "):
            return idx
    return 0


def _compute_nice_ticks(y_min: float, y_max: float, target_count: int = 5) -> Dict[str, Any]:
    """Propose clean ylim and 4-6 major ticks strictly honoring GEMINI.md (4–6 labels)."""
    if not (math.isfinite(y_min) and math.isfinite(y_max)):
        return {"ylim": [0.0, 1.0], "y_major_ticks": [0.0, 0.25, 0.5, 0.75, 1.0], "y_minor_step": 0.05}
    span = y_max - y_min
    if span <= 0:
        span = abs(y_max) * 0.2 or 1.0
        y_min -= span / 2
        y_max += span / 2

    raw_step = span / max(target_count - 1, 1)
    mag = 10 ** math.floor(math.log10(raw_step))
    candidates = [1.0, 2.0, 2.5, 5.0, 10.0]
    step = min((c * mag for c in candidates if c * mag >= raw_step * 0.85), default=10.0 * mag)

    # Adjust step so major ticks count stays strictly in [4, 6]
    def build_ticks(st: float) -> List[float]:
        lo = math.floor(y_min / st) * st
        hi = math.ceil(y_max / st) * st
        ticks = []
        v = lo
        while v <= hi + st * 1e-6:
            ticks.append(round(v, 6))
            v += st
        return ticks

    ticks = build_ticks(step)
    guard = 0
    while len(ticks) > 6 and guard < 6:
        idx = next((i for i, c in enumerate(candidates) if c * mag > step * 1.001), None)
        if idx is not None:
            step = candidates[idx] * mag
        else:
            mag *= 10.0
            step = candidates[0] * mag
        ticks = build_ticks(step)
        guard += 1

    if len(ticks) < 4:
        lo_pad = ticks[0] - step
        hi_pad = ticks[-1] + step
        if len(ticks) == 3:
            ticks = [round(ticks[0], 6), round(ticks[1], 6), round(ticks[2], 6), round(hi_pad, 6)]
        else:
            ticks = [round(lo_pad, 6)] + ticks + [round(hi_pad, 6)]

    # Format integer ticks cleanly
    clean_ticks = [int(t) if abs(t - round(t)) < 1e-9 else round(t, 4) for t in ticks[:6]]
    pad_lo = step * 0.2
    pad_hi = step * 0.35
    ylim = [round(min(y_min, clean_ticks[0]) - pad_lo, 4), round(max(y_max, clean_ticks[-1]) + pad_hi, 4)]
    minor_step = round(step / 5.0, 6) if step >= 1 else round(step / 5.0, 4)
    if minor_step <= 0:
        minor_step = step / 2.0
    return {"ylim": ylim, "y_major_ticks": clean_ticks, "y_minor_step": minor_step}


def inspect_excel_file(xlsx_path: Path, sheet_filter: Optional[str] = None) -> Dict[str, Any]:
    """Inspect workbook sheets, headers, numeric column ranges, and reference-gas caveats."""
    if not xlsx_path.exists():
        raise FileNotFoundError(f"Excel file not found: {xlsx_path}")

    wb = openpyxl.load_workbook(str(xlsx_path), data_only=True, read_only=True)
    try:
        sheet_names = list(wb.sheetnames)
        target_sheets = [sheet_filter] if sheet_filter and sheet_filter in sheet_names else sheet_names
        sheets_info: List[Dict[str, Any]] = []
        has_any_alpha = False
        has_ar_kc_only = False

        for sname in target_sheets:
            ws = wb[sname]
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                sheets_info.append({"name": sname, "rows": 0, "header_row": 0, "columns": []})
                continue

            h_idx = _find_header_row(rows)
            hdr_raw = [_clean_str(c) for c in rows[h_idx]]
            data_rows = rows[h_idx + 1 :]

            columns: List[Dict[str, Any]] = []
            seen_names: Dict[str, int] = {}
            for ci, cname in enumerate(hdr_raw):
                if not cname or cname == "#":
                    continue
                seen_names[cname] = seen_names.get(cname, 0) + 1
                display_name = cname if seen_names[cname] == 1 else f"{cname}#{seen_names[cname]}"

                nums: List[float] = []
                uniq_str: List[str] = []
                for r in data_rows:
                    if ci >= len(r):
                        continue
                    v = r[ci]
                    if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v)):
                        nums.append(float(v))
                    elif isinstance(v, str) and v.strip() and len(uniq_str) < 20:
                        sv = v.strip()
                        if sv not in uniq_str:
                            uniq_str.append(sv)

                col_info: Dict[str, Any] = {
                    "index": ci,
                    "name": cname,
                    "key": display_name,
                    "numeric_count": len(nums),
                }
                if nums:
                    col_info["min"] = round(min(nums), 6)
                    col_info["max"] = round(max(nums), 6)
                    col_info["first"] = round(nums[0], 6)
                    col_info["last"] = round(nums[-1], 6)
                    if len(set(nums)) <= 12:
                        col_info["unique_values"] = sorted({round(x, 6) for x in nums})
                elif uniq_str:
                    col_info["sample_values"] = uniq_str[:10]
                columns.append(col_info)

                low = cname.lower()
                if "αc" in low or "alpha" in low:
                    has_any_alpha = True
                if "kc_ar" in low or "kx_ar" in low:
                    has_ar_kc_only = True

            sheets_info.append(
                {
                    "name": sname,
                    "total_rows": len(rows),
                    "header_row": h_idx + 1,  # 1-based Excel row
                    "data_rows": len(data_rows),
                    "columns": columns,
                }
            )

        is_ar_ref = ("ar_fractionation" in xlsx_path.name.lower()) or (has_ar_kc_only and not has_any_alpha)
        suggestion: Dict[str, Any] = {}
        # Build quick default suggestion for multi-sheet or flat layouts
        if sheets_info:
            all_y_vals: List[float] = []
            suggested_x = None
            suggested_y = None
            for si in sheets_info:
                for col in si["columns"]:
                    cn = col["name"]
                    if suggested_x is None and cn in ("P(MPa)", "P (MPa)", "T(K)", "T (K)"):
                        suggested_x = cn
                    if any(tok in cn for tok in ("αC_", "Alpha_s ratio", "KC_s (-)", "kH_SAFT", "KC_")):
                        if suggested_y is None:
                            suggested_y = cn
                        if "min" in col and "max" in col and cn == suggested_y:
                            all_y_vals.extend([col["min"], col["max"]])
            if all_y_vals:
                nice = _compute_nice_ticks(min(all_y_vals), max(all_y_vals), target_count=5)
                suggestion = {"x_col": suggested_x, "y_col": suggested_y, **nice}

        return {
            "file": xlsx_path.name,
            "sheet_names": sheet_names,
            "sheets": sheets_info,
            "is_reference_only": bool(is_ar_ref and not has_any_alpha),
            "note": (
                "File này là khí tham chiếu Ar (chỉ có Kx_Ar / KC_Ar, không có cột αC_Ar/Ar)."
                if (is_ar_ref and not has_any_alpha)
                else ""
            ),
            "suggestion": suggestion,
        }
    finally:
        wb.close()

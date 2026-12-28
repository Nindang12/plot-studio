import { useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import type { ExcelEntry, ExcelInspectResult, SeriesConfig } from "../types";
import { createFigure, inspectExcel } from "../lib/api";
import { DT_COLOR_SWATCHES } from "../lib/constants";

interface NewFigureModalProps {
  excelFiles: ExcelEntry[];
  onClose: () => void;
  onCreated: (path: string) => void;
}

export function NewFigureModal({ excelFiles, onClose, onCreated }: NewFigureModalProps) {
  const [selectedXlsx, setSelectedXlsx] = useState(excelFiles[0]?.path ?? "");
  const [info, setInfo] = useState<ExcelInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [scriptPath, setScriptPath] = useState("");
  const [outputName, setOutputName] = useState("figure_new");
  const [xCol, setXCol] = useState("P(MPa)");
  const [yCol, setYCol] = useState("");
  const [ylabel, setYlabel] = useState("$\\alpha_{\\mathrm{He/Ar}}$");
  const [speciesTag, setSpeciesTag] = useState("He");
  const [refLine, setRefLine] = useState(true);
  const [legendEnabled, setLegendEnabled] = useState(true);

  const handleInspect = async () => {
    if (!selectedXlsx) return;
    setInspecting(true);
    setError(null);
    try {
      const res = await inspectExcel(selectedXlsx);
      setInfo(res);
      const dir = selectedXlsx.includes("/") ? selectedXlsx.slice(0, selectedXlsx.lastIndexOf("/")) : "";
      setScriptPath(dir ? `${dir}/plot_studio_figure.py` : "plot_studio_figure.py");
      if (res.suggestion.x_col) setXCol(res.suggestion.x_col);
      if (res.suggestion.y_col) setYCol(res.suggestion.y_col);
    } catch (e: any) {
      setError(e.message || "Không thể đọc file Excel");
    } finally {
      setInspecting(false);
    }
  };

  const handleCreate = async () => {
    if (!info || !scriptPath.trim()) return;
    setCreating(true);
    setError(null);
    try {
      // Build one series per sheet when multi-sheet (e.g. T323, T373, T423)
      const relExcel = info.file;
      const validSheets = info.sheets.filter((s) =>
        s.columns.some((c) => c.name === xCol) && s.columns.some((c) => c.name === yCol)
      );
      const targetSheets = validSheets.length > 0 ? validSheets : info.sheets.slice(0, 1);

      const series: SeriesConfig[] = targetSheets.map((s, idx) => ({
        id: `s${idx + 1}`,
        label: s.name.startsWith("T") && /^\d+$/.test(s.name.slice(1)) ? `T = ${s.name.slice(1)}.15 K` : s.name,
        color: DT_COLOR_SWATCHES[idx === 2 ? 4 : idx % DT_COLOR_SWATCHES.length].hex,
        linestyle: "-",
        linewidth: 1.75,
        marker: "",
        markersize: 8.0,
        markerfacecolor: "none",
        markeredgewidth: 0.8,
        visible: true,
        zorder: 3,
        source: {
          file: relExcel,
          sheet: s.name,
          x_col: xCol,
          y_col: yCol,
          filter: null,
        },
      }));

      const res = await createFigure(scriptPath.trim(), {
        output_name: outputName.trim() || "figure",
        figsize: [5.6, 3.9],
        xlim: xCol.toLowerCase().includes("p") ? [0.0, 42.0] : [0.0, 100.0],
        ylim: info.suggestion.ylim ?? [0.0, 1.0],
        y_major_ticks: info.suggestion.y_major_ticks ?? [0.0, 0.25, 0.5, 0.75, 1.0],
        y_minor_step: info.suggestion.y_minor_step ?? 0.1,
        xlabel: xCol.includes("MPa") ? "P (MPa)" : xCol,
        ylabel,
        ref_line: { enabled: refLine, y: 1.0, color: "#222222", linestyle: ":", linewidth: 1.15 },
        legend: {
          enabled: legendEnabled,
          loc: "upper right",
          ncol: series.length >= 4 ? 2 : 1,
          title: "",
          frameon: true,
          edgecolor: "#d0d0d0",
          framealpha: 1.0,
          handletextpad: 0.65,
          columnspacing: 1.0,
          handlelength: 1.55,
          labelspacing: 0.4,
          borderaxespad: 0.75,
        },
        species_tag: {
          enabled: Boolean(speciesTag.trim()),
          text: speciesTag.trim(),
          x: 0.955,
          y: 0.065,
          color: "#000000",
        },
        series,
      });
      if (!res.ok && res.error) {
        setError(res.error);
      }
      onCreated(res.path);
    } catch (e: any) {
      setError(e.message || "Tạo figure thất bại");
    } finally {
      setCreating(false);
    }
  };

  const firstSheetCols = info?.sheets[0]?.columns ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Tạo đồ thị mới từ Excel</h2>
            <p className="text-[11px] text-slate-500">
              Tự động sinh script <code className="font-mono">PLOT_CONFIG</code> chuẩn GEMINI.md, đồng bộ 2 chiều
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="studio-scroll max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
          <div className="flex gap-2">
            <select
              value={selectedXlsx}
              onChange={(e) => {
                setSelectedXlsx(e.target.value);
                setInfo(null);
              }}
              className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
            >
              {excelFiles.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                </option>
              ))}
            </select>
            <button
              onClick={handleInspect}
              disabled={!selectedXlsx || inspecting}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {inspecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Inspect Excel
            </button>
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>
          )}

          {info?.is_reference_only && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>{info.note}</div>
            </div>
          )}

          {info && (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1.5 font-semibold text-slate-700">
                  Sheets ({info.sheet_names.join(", ")})
                </div>
                <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px] text-slate-600 sm:grid-cols-2">
                  {firstSheetCols.map((c) => (
                    <div key={c.key} className="truncate">
                      <span className="font-semibold text-slate-800">{c.name}</span>
                      {c.min !== undefined && c.max !== undefined && (
                        <span className="text-slate-500"> [{c.min}..{c.max}]</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Đường dẫn script (.py)</span>
                  <input
                    value={scriptPath}
                    onChange={(e) => setScriptPath(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Tên file xuất (.png/.svg)</span>
                  <input
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Cột X</span>
                  <select
                    value={xCol}
                    onChange={(e) => setXCol(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                  >
                    {firstSheetCols.map((c) => (
                      <option key={c.key} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Cột Y</span>
                  <select
                    value={yCol}
                    onChange={(e) => setYCol(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                  >
                    {firstSheetCols.map((c) => (
                      <option key={c.key} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Nhãn trục Y (LaTeX)</span>
                  <input
                    value={ylabel}
                    onChange={(e) => setYlabel(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Ký hiệu chất (góc dưới phải)</span>
                  <input
                    value={speciesTag}
                    onChange={(e) => setSpeciesTag(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1.5"
                  />
                </label>
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 text-slate-700">
                  <input type="checkbox" checked={legendEnabled} onChange={(e) => setLegendEnabled(e.target.checked)} />
                  Hiện Legend
                </label>
                <label className="flex items-center gap-1.5 text-slate-700">
                  <input type="checkbox" checked={refLine} onChange={(e) => setRefLine(e.target.checked)} />
                  Đường tham chiếu y = 1.0
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            onClick={handleCreate}
            disabled={!info || !yCol || creating}
            className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Tạo &amp; Render
          </button>
        </div>
      </div>
    </div>
  );
}

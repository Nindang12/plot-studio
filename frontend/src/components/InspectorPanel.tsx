import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import type { LegacyHints, PlotConfig, SeriesConfig } from "../types";
import { DT_COLOR_SWATCHES, LABEL_PRESETS, LEGEND_LOCS, LINESTYLES, MARKERS, SPECIES_PRESETS } from "../lib/constants";

interface InspectorPanelProps {
  mode: "syncable" | "legacy" | null;
  config: PlotConfig | null;
  hints: LegacyHints | null;
  onChange: (next: PlotConfig) => void;
  onOpenCode: () => void;
}

function Section({
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-200">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50"
      >
        <span className="flex items-center gap-1.5">
          {open ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
          {title}
        </span>
        {badge}
      </button>
      {open && <div className="space-y-2.5 px-3 pb-3">{children}</div>}
    </div>
  );
}

const inputCls =
  "w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-blue-500";
const labelCls = "mb-0.5 block text-[11px] font-medium text-slate-500";

export function InspectorPanel({ mode, config, hints, onChange, onOpenCode }: InspectorPanelProps) {
  const [newTick, setNewTick] = useState("");

  if (!mode) {
    return (
      <aside className="flex w-80 shrink-0 items-center justify-center border-l border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
        Chọn một đồ thị để chỉnh thông số
      </aside>
    );
  }

  if (mode === "legacy") {
    return (
      <aside className="studio-scroll flex w-80 shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Script chế độ Legacy
          </div>
          <p className="text-[11px] leading-relaxed">
            Script này chưa có khối <code className="font-mono">PLOT_CONFIG</code> nên được giữ nguyên để an toàn.
            Bạn có thể xem/chạy hoặc sửa trực tiếp mã Python trong tab <strong>Code</strong>.
          </p>
          <button
            onClick={onOpenCode}
            className="mt-2 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            Mở trình sửa Python
          </button>
        </div>

        {hints && (
          <div className="mt-4 space-y-2 text-xs">
            <div className="font-semibold text-slate-700">Thông số phát hiện qua AST</div>
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
              <div>figsize: {hints.figsize ? hints.figsize.join(" × ") : "—"}</div>
              <div>xlim: {hints.xlim ? `[${hints.xlim.join(", ")}]` : "—"}</div>
              <div>ylim: {hints.ylim ? `[${hints.ylim.join(", ")}]` : "—"}</div>
              <div>xlabel: {hints.xlabel ?? "—"}</div>
              <div>ylabel: {hints.ylabel ?? "—"}</div>
              <div>y_maj: {hints.y_major_ticks ? `[${hints.y_major_ticks.join(", ")}]` : "—"}</div>
              <div>legend: {hints.has_legend ? "yes" : "no"}</div>
              <div>ref_line: {hints.has_ref_line ? "yes" : "no"}</div>
              {hints.colors.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {hints.colors.map((c) => (
                    <span
                      key={c}
                      title={c}
                      className="inline-block h-4 w-4 rounded border border-slate-300"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  if (!config) return null;

  const updateSeries = (idx: number, patch: Partial<SeriesConfig>) => {
    const nextSeries = config.series.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange({ ...config, series: nextSeries });
  };

  const tickCount = config.y_major_ticks.length;
  const tickCountOk = tickCount >= 4 && tickCount <= 6;
  const isStdSize = config.figsize[0] === 5.6 && config.figsize[1] === 3.9;

  const addTick = () => {
    const n = Number(newTick);
    if (!Number.isFinite(n)) return;
    const next = Array.from(new Set([...config.y_major_ticks, n])).sort((a, b) => a - b);
    onChange({ ...config, y_major_ticks: next });
    setNewTick("");
  };

  const removeTick = (val: number) => {
    onChange({ ...config, y_major_ticks: config.y_major_ticks.filter((v) => v !== val) });
  };

  return (
    <aside className="studio-scroll flex w-80 shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white">
      <Section
        title="Axes & Ticks"
        badge={
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              tickCountOk ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
            }`}
          >
            {tickCount} mốc Oy
          </span>
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>X min</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.xlim[0]}
              onChange={(e) => onChange({ ...config, xlim: [Number(e.target.value), config.xlim[1]] })}
            />
          </div>
          <div>
            <label className={labelCls}>X max</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.xlim[1]}
              onChange={(e) => onChange({ ...config, xlim: [config.xlim[0], Number(e.target.value)] })}
            />
          </div>
          <div>
            <label className={labelCls}>Y min</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.ylim[0]}
              onChange={(e) => onChange({ ...config, ylim: [Number(e.target.value), config.ylim[1]] })}
            />
          </div>
          <div>
            <label className={labelCls}>Y max</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.ylim[1]}
              onChange={(e) => onChange({ ...config, ylim: [config.ylim[0], Number(e.target.value)] })}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className={labelCls}>X major</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.x_major}
              onChange={(e) => onChange({ ...config, x_major: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className={labelCls}>X minor</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.x_minor}
              onChange={(e) => onChange({ ...config, x_minor: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className={labelCls}>Y minor</label>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={config.y_minor_step}
              onChange={(e) => onChange({ ...config, y_minor_step: Number(e.target.value) })}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Y major ticks (chuẩn GEMINI.md: 4–6 số)</label>
          <div className="mb-1.5 flex flex-wrap gap-1">
            {config.y_major_ticks.map((v) => (
              <span
                key={v}
                className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {v}
                <button
                  onClick={() => removeTick(v)}
                  className="text-slate-400 hover:text-rose-600"
                  title="Xóa mốc"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-1">
            <input
              type="number"
              step="any"
              placeholder="Thêm mốc..."
              value={newTick}
              onChange={(e) => setNewTick(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addTick()}
              className={inputCls}
            />
            <button
              onClick={addTick}
              className="rounded border border-slate-200 bg-slate-50 px-2 text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {!tickCountOk && (
            <div className="mt-1 text-[10px] text-rose-600">
              Khuyến nghị giữ từ 4 đến tối đa 6 nhãn chính trên trục Oy.
            </div>
          )}
        </div>

        <div>
          <label className={labelCls}>xlabel</label>
          <input
            className={`${inputCls} font-mono`}
            value={config.xlabel}
            onChange={(e) => onChange({ ...config, xlabel: e.target.value })}
          />
          <div className="mt-1 flex flex-wrap gap-1">
            {LABEL_PRESETS.x.map((p) => (
              <button
                key={p}
                onClick={() => onChange({ ...config, xlabel: p })}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-200"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls}>ylabel (LaTeX mathtext)</label>
          <input
            className={`${inputCls} font-mono`}
            value={config.ylabel}
            onChange={(e) => onChange({ ...config, ylabel: e.target.value })}
          />
          <div className="mt-1 flex flex-wrap gap-1">
            {LABEL_PRESETS.y.map((p) => (
              <button
                key={p.label}
                onClick={() => onChange({ ...config, ylabel: p.value })}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-200"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
          <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span>Đường tham chiếu ngang</span>
            <input
              type="checkbox"
              checked={config.ref_line.enabled}
              onChange={(e) =>
                onChange({ ...config, ref_line: { ...config.ref_line, enabled: e.target.checked } })
              }
            />
          </label>
          {config.ref_line.enabled && (
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="any"
                className={inputCls}
                value={config.ref_line.y}
                onChange={(e) =>
                  onChange({ ...config, ref_line: { ...config.ref_line, y: Number(e.target.value) } })
                }
              />
              <select
                className={inputCls}
                value={config.ref_line.linestyle}
                onChange={(e) =>
                  onChange({ ...config, ref_line: { ...config.ref_line, linestyle: e.target.value } })
                }
              >
                {LINESTYLES.map((ls) => (
                  <option key={ls.value} value={ls.value}>
                    {ls.label}
                  </option>
                ))}
              </select>
              <input
                type="color"
                className="h-7 w-full cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                value={config.ref_line.color}
                onChange={(e) =>
                  onChange({ ...config, ref_line: { ...config.ref_line, color: e.target.value } })
                }
              />
            </div>
          )}
        </div>
      </Section>

      <Section title={`Series & Colors (${config.series.length})`}>
        <div className="space-y-2">
          {config.series.map((s, idx) => (
            <div key={s.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <div className="mb-1.5 flex items-center gap-1.5">
                <button
                  onClick={() => updateSeries(idx, { visible: !s.visible })}
                  className="text-slate-500 hover:text-slate-900"
                  title="Ẩn/hiện đường"
                >
                  {s.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 opacity-40" />}
                </button>
                <input
                  value={s.label}
                  onChange={(e) => updateSeries(idx, { label: e.target.value })}
                  className={`${inputCls} font-medium`}
                />
                {config.series.length > 1 && (
                  <button
                    onClick={() =>
                      onChange({ ...config, series: config.series.filter((_, i) => i !== idx) })
                    }
                    className="text-slate-400 hover:text-rose-600"
                    title="Xóa đường"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mb-1.5 flex items-center gap-1">
                <input
                  type="color"
                  value={s.color}
                  onChange={(e) => updateSeries(idx, { color: e.target.value })}
                  className="h-6 w-7 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
                <div className="flex flex-wrap gap-1">
                  {DT_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      onClick={() => updateSeries(idx, { color: sw.hex })}
                      title={sw.name}
                      className={`h-4 w-4 rounded-sm border ${
                        s.color.toLowerCase() === sw.hex ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-300"
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <select
                  className={inputCls}
                  value={s.linestyle}
                  onChange={(e) => updateSeries(idx, { linestyle: e.target.value })}
                >
                  {LINESTYLES.map((ls) => (
                    <option key={ls.value} value={ls.value}>
                      {ls.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.05"
                  min="0.4"
                  max="5"
                  title="Line width"
                  className={inputCls}
                  value={s.linewidth}
                  onChange={(e) => updateSeries(idx, { linewidth: Number(e.target.value) })}
                />
                <select
                  className={inputCls}
                  value={s.marker}
                  onChange={(e) => updateSeries(idx, { marker: e.target.value })}
                >
                  {MARKERS.map((mk) => (
                    <option key={mk.value} value={mk.value}>
                      {mk.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-1 truncate font-mono text-[10px] text-slate-400" title={JSON.stringify(s.source)}>
                {s.source.file} · {s.source.sheet || "Sheet1"} · {s.source.y_col}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Legend & Species Tag"
        badge={
          config.legend.enabled ? (
            <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
              {config.series.filter((s) => s.visible && s.show_in_legend !== false).length} mục
            </span>
          ) : undefined
        }
      >
        <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span>Hiển thị Legend</span>
            <input
              type="checkbox"
              checked={config.legend.enabled}
              onChange={(e) =>
                onChange({ ...config, legend: { ...config.legend, enabled: e.target.checked } })
              }
            />
          </label>
          {config.legend.enabled && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className={labelCls}>Vị trí (loc)</label>
                  <select
                    className={inputCls}
                    value={config.legend.loc}
                    onChange={(e) => onChange({ ...config, legend: { ...config.legend, loc: e.target.value } })}
                  >
                    {LEGEND_LOCS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Số cột (ncol)</label>
                  <select
                    className={inputCls}
                    value={config.legend.ncol}
                    onChange={(e) =>
                      onChange({ ...config, legend: { ...config.legend, ncol: Number(e.target.value) } })
                    }
                  >
                    <option value={1}>1 cột</option>
                    <option value={2}>2 cột</option>
                    <option value={3}>3 cột</option>
                    <option value={4}>4 cột</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="col-span-2">
                  <label className={labelCls}>Tiêu đề legend</label>
                  <input
                    placeholder="vd: $C_s\ \mathrm{(NaCl)}$"
                    className={`${inputCls} font-mono`}
                    value={config.legend.title}
                    onChange={(e) => onChange({ ...config, legend: { ...config.legend, title: e.target.value } })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Cỡ chữ</label>
                  <input
                    type="number"
                    step="0.5"
                    min="7"
                    max="24"
                    className={inputCls}
                    value={config.fonts.legend}
                    onChange={(e) =>
                      onChange({ ...config, fonts: { ...config.fonts, legend: Number(e.target.value) } })
                    }
                  />
                </div>
              </div>

              {/* Per-series Legend item editor */}
              <div className="rounded border border-slate-200 bg-white p-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Mục hiển thị trong Legend
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() =>
                        onChange({
                          ...config,
                          series: config.series.map((s) => ({ ...s, show_in_legend: s.linestyle === "-" })),
                        })
                      }
                      title="Chỉ hiện các đường nét liền (ẩn trùng lặp nét đứt NIST)"
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      Chỉ nét liền
                    </button>
                    <button
                      onClick={() =>
                        onChange({
                          ...config,
                          series: config.series.map((s) => ({ ...s, show_in_legend: true })),
                        })
                      }
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-200"
                    >
                      Tất cả
                    </button>
                  </div>
                </div>
                <div className="studio-scroll max-h-40 space-y-1 overflow-y-auto pr-0.5">
                  {config.series.map((s, idx) => {
                    const inLeg = s.show_in_legend !== false;
                    return (
                      <div key={s.id} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={inLeg}
                          title="Hiện/ẩn dòng này trong legend"
                          onChange={(e) => updateSeries(idx, { show_in_legend: e.target.checked })}
                        />
                        <span
                          className="inline-block w-4 shrink-0"
                          style={{
                            borderTop: `2.5px ${s.linestyle === "--" ? "dashed" : s.linestyle === ":" ? "dotted" : "solid"} ${s.color}`,
                            opacity: inLeg ? 1 : 0.35,
                          }}
                        />
                        <input
                          value={s.label}
                          onChange={(e) => updateSeries(idx, { label: e.target.value })}
                          className={`min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] outline-none focus:border-blue-500 ${
                            inLeg ? "bg-white text-slate-800" : "bg-slate-50 text-slate-400"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Custom anchor positioning */}
              <div className="rounded border border-slate-200 bg-white p-2">
                <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
                  <span>Vị trí tùy chỉnh (bbox_to_anchor)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config.legend.use_bbox_anchor)}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        legend: {
                          ...config.legend,
                          use_bbox_anchor: e.target.checked,
                          bbox_x: config.legend.bbox_x ?? 1.0,
                          bbox_y: config.legend.bbox_y ?? 1.0,
                        },
                      })
                    }
                  />
                </label>
                {config.legend.use_bbox_anchor && (
                  <div className="mt-1.5 grid grid-cols-2 gap-2 text-[10px] text-slate-600">
                    <label>
                      X ({(config.legend.bbox_x ?? 1.0).toFixed(2)})
                      <input
                        type="range"
                        min="-0.1"
                        max="1.25"
                        step="0.01"
                        className="w-full"
                        value={config.legend.bbox_x ?? 1.0}
                        onChange={(e) =>
                          onChange({
                            ...config,
                            legend: { ...config.legend, bbox_x: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                    <label>
                      Y ({(config.legend.bbox_y ?? 1.0).toFixed(2)})
                      <input
                        type="range"
                        min="-0.2"
                        max="1.35"
                        step="0.01"
                        className="w-full"
                        value={config.legend.bbox_y ?? 1.0}
                        onChange={(e) =>
                          onChange({
                            ...config,
                            legend: { ...config.legend, bbox_y: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Box styling & spacing */}
              <div className="rounded border border-slate-200 bg-white p-2 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
                  <span>Viền &amp; nền hộp</span>
                  <label className="flex items-center gap-1 font-normal text-slate-600">
                    <input
                      type="checkbox"
                      checked={config.legend.frameon}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, frameon: e.target.checked } })
                      }
                    />
                    Hiện khung
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px] text-slate-600">
                  <label>
                    Viền
                    <input
                      type="color"
                      className="mt-0.5 h-6 w-full cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                      value={config.legend.edgecolor || "#d0d0d0"}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, edgecolor: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    Nền
                    <input
                      type="color"
                      className="mt-0.5 h-6 w-full cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                      value={config.legend.facecolor || "#ffffff"}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, facecolor: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    Opacity ({config.legend.framealpha.toFixed(2)})
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      className="mt-1.5 w-full"
                      value={config.legend.framealpha}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, framealpha: Number(e.target.value) } })
                      }
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-600">
                  <label>
                    Dài nét (handlelength)
                    <input
                      type="number"
                      step="0.1"
                      min="0.5"
                      max="4"
                      className={`${inputCls} mt-0.5`}
                      value={config.legend.handlelength}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, handlelength: Number(e.target.value) } })
                      }
                    />
                  </label>
                  <label>
                    Cách chữ (handletextpad)
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="2"
                      className={`${inputCls} mt-0.5`}
                      value={config.legend.handletextpad}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, handletextpad: Number(e.target.value) } })
                      }
                    />
                  </label>
                  <label>
                    Cách cột (columnspacing)
                    <input
                      type="number"
                      step="0.1"
                      min="0.2"
                      max="3"
                      className={`${inputCls} mt-0.5`}
                      value={config.legend.columnspacing}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, columnspacing: Number(e.target.value) } })
                      }
                    />
                  </label>
                  <label>
                    Cách dòng (labelspacing)
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      max="2"
                      className={`${inputCls} mt-0.5`}
                      value={config.legend.labelspacing}
                      onChange={(e) =>
                        onChange({ ...config, legend: { ...config.legend, labelspacing: Number(e.target.value) } })
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
          <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span>Ký hiệu chất (góc dưới phải)</span>
            <input
              type="checkbox"
              checked={config.species_tag.enabled}
              onChange={(e) =>
                onChange({ ...config, species_tag: { ...config.species_tag, enabled: e.target.checked } })
              }
            />
          </label>
          {config.species_tag.enabled && (
            <>
              <input
                className={`${inputCls} font-semibold`}
                value={config.species_tag.text}
                onChange={(e) =>
                  onChange({ ...config, species_tag: { ...config.species_tag, text: e.target.value } })
                }
              />
              <div className="flex flex-wrap gap-1">
                {SPECIES_PRESETS.map((sp) => (
                  <button
                    key={sp}
                    onClick={() => onChange({ ...config, species_tag: { ...config.species_tag, text: sp } })}
                    className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                  >
                    {sp}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-600">
                <label>
                  X ({config.species_tag.x.toFixed(3)})
                  <input
                    type="range"
                    min="0.05"
                    max="0.98"
                    step="0.005"
                    className="w-full"
                    value={config.species_tag.x}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        species_tag: { ...config.species_tag, x: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label>
                  Y ({config.species_tag.y.toFixed(3)})
                  <input
                    type="range"
                    min="0.02"
                    max="0.95"
                    step="0.005"
                    className="w-full"
                    value={config.species_tag.y}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        species_tag: { ...config.species_tag, y: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              </div>
            </>
          )}
        </div>

        {/* Subplot / panel tag: (a), (b), (c)... */}
        {(() => {
          const sub = config.subfig_tag ?? {
            enabled: false,
            text: "(a)",
            x: 0.045,
            y: 0.935,
            ha: "left" as const,
            va: "top" as const,
            fontsize: 16.5,
            color: "#000000",
            bold: true,
          };
          const patchSub = (patch: Partial<typeof sub>) =>
            onChange({ ...config, subfig_tag: { ...sub, ...patch } });
          return (
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
              <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>Ký hiệu hình phụ (a), (b)...</span>
                <input
                  type="checkbox"
                  checked={sub.enabled}
                  onChange={(e) => patchSub({ enabled: e.target.checked })}
                />
              </label>
              {sub.enabled && (
                <>
                  <input
                    className={`${inputCls} font-semibold`}
                    placeholder="(a)"
                    value={sub.text}
                    onChange={(e) => patchSub({ text: e.target.value })}
                  />
                  <div className="flex flex-wrap gap-1">
                    {["(a)", "(b)", "(c)", "(d)", "(e)", "(f)"].map((lbl) => (
                      <button
                        key={lbl}
                        onClick={() => patchSub({ text: lbl })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${
                          sub.text === lbl
                            ? "bg-blue-50 text-blue-700 ring-blue-300"
                            : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      onClick={() => patchSub({ x: 0.045, y: 0.935, ha: "left", va: "top" })}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Trên trái
                    </button>
                    <button
                      onClick={() => patchSub({ x: 0.955, y: 0.935, ha: "right", va: "top" })}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Trên phải
                    </button>
                    <button
                      onClick={() => patchSub({ x: 0.045, y: 0.065, ha: "left", va: "bottom" })}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Dưới trái
                    </button>
                    <button
                      onClick={() => patchSub({ x: 0.955, y: 0.065, ha: "right", va: "bottom" })}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Dưới phải
                    </button>
                    <button
                      onClick={() => patchSub({ x: 0.5, y: 1.04, ha: "center", va: "bottom" })}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Trên ngoài
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-600">
                    <label>
                      X ({sub.x.toFixed(3)})
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.005"
                        className="w-full"
                        value={sub.x}
                        onChange={(e) => patchSub({ x: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Y ({sub.y.toFixed(3)})
                      <input
                        type="range"
                        min="0"
                        max="1.15"
                        step="0.005"
                        className="w-full"
                        value={sub.y}
                        onChange={(e) => patchSub({ y: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10px] text-slate-600">
                    <label>
                      Cỡ (pt)
                      <input
                        type="number"
                        step="0.5"
                        min="8"
                        max="28"
                        className={`${inputCls} mt-0.5`}
                        value={sub.fontsize}
                        onChange={(e) => patchSub({ fontsize: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Màu
                      <input
                        type="color"
                        className="mt-0.5 h-6 w-full cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                        value={sub.color}
                        onChange={(e) => patchSub({ color: e.target.value })}
                      />
                    </label>
                    <label className="flex items-end gap-1 pb-1 text-[11px] font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={sub.bold}
                        onChange={(e) => patchSub({ bold: e.target.checked })}
                      />
                      In đậm
                    </label>
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </Section>

      <Section
        title="Canvas & Typography"
        defaultOpen={false}
        badge={
          !isStdSize ? (
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
              Khác chuẩn
            </span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Width (in)</label>
            <input
              type="number"
              step="0.1"
              className={inputCls}
              value={config.figsize[0]}
              onChange={(e) =>
                onChange({ ...config, figsize: [Number(e.target.value), config.figsize[1]] })
              }
            />
          </div>
          <div>
            <label className={labelCls}>Height (in)</label>
            <input
              type="number"
              step="0.1"
              className={inputCls}
              value={config.figsize[1]}
              onChange={(e) =>
                onChange({ ...config, figsize: [config.figsize[0], Number(e.target.value)] })
              }
            />
          </div>
        </div>
        {!isStdSize && (
          <button
            onClick={() => onChange({ ...config, figsize: [5.6, 3.9] })}
            className="text-[11px] font-medium text-blue-600 hover:underline"
          >
            Đặt lại chuẩn 5.6 × 3.9 in
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Axis label (pt)</label>
            <input
              type="number"
              step="0.5"
              className={inputCls}
              value={config.fonts.axis_label}
              onChange={(e) =>
                onChange({ ...config, fonts: { ...config.fonts, axis_label: Number(e.target.value) } })
              }
            />
          </div>
          <div>
            <label className={labelCls}>Tick label (pt)</label>
            <input
              type="number"
              step="0.5"
              className={inputCls}
              value={config.fonts.tick_label}
              onChange={(e) =>
                onChange({ ...config, fonts: { ...config.fonts, tick_label: Number(e.target.value) } })
              }
            />
          </div>
          <div>
            <label className={labelCls}>Legend (pt)</label>
            <input
              type="number"
              step="0.5"
              className={inputCls}
              value={config.fonts.legend}
              onChange={(e) =>
                onChange({ ...config, fonts: { ...config.fonts, legend: Number(e.target.value) } })
              }
            />
          </div>
          <div>
            <label className={labelCls}>Species tag (pt)</label>
            <input
              type="number"
              step="0.5"
              className={inputCls}
              value={config.fonts.tag}
              onChange={(e) =>
                onChange({ ...config, fonts: { ...config.fonts, tag: Number(e.target.value) } })
              }
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Tick direction</label>
            <select
              className={inputCls}
              value={config.ticks.direction}
              onChange={(e) =>
                onChange({
                  ...config,
                  ticks: { ...config.ticks, direction: e.target.value as "in" | "out" },
                })
              }
            >
              <option value="in">in (chuẩn)</option>
              <option value="out">out</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Spine width (pt)</label>
            <input
              type="number"
              step="0.05"
              className={inputCls}
              value={config.ticks.spine_w}
              onChange={(e) =>
                onChange({ ...config, ticks: { ...config.ticks, spine_w: Number(e.target.value) } })
              }
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Output basename (.png &amp; .svg)</label>
          <input
            className={`${inputCls} font-mono`}
            value={config.output_name}
            onChange={(e) => onChange({ ...config, output_name: e.target.value })}
          />
        </div>
      </Section>
    </aside>
  );
}

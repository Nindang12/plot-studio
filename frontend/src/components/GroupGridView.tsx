import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, SlidersHorizontal } from "lucide-react";
import type { FigureData } from "../types";
import { applyGroupSync, fetchFigure } from "../lib/api";

interface GroupGridViewProps {
  paths: string[];
  onOpenSingle: (path: string) => void;
  onSynced: (msg: string) => void;
}

export function GroupGridView({ paths, onOpenSingle, onSynced }: GroupGridViewProps) {
  const [items, setItems] = useState<FigureData[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [yMin, setYMin] = useState("-0.1");
  const [yMax, setYMax] = useState("3.15");
  const [ticksText, setTicksText] = useState("0, 1, 2, 3");
  const [yMinor, setYMinor] = useState("0.2");
  const [legendFirstOnly, setLegendFirstOnly] = useState(true);
  const [exportAfter, setExportAfter] = useState(false);

  useEffect(() => {
    if (paths.length === 0) {
      setItems([]);
      return;
    }
    let alive = true;
    setLoading(true);
    Promise.all(paths.map((p) => fetchFigure(p).catch(() => null)))
      .then((res) => {
        if (!alive) return;
        const valid = res.filter((x): x is FigureData => x !== null);
        setItems(valid);
        const firstSync = valid.find((v) => v.config);
        if (firstSync?.config) {
          setYMin(String(firstSync.config.ylim[0]));
          setYMax(String(firstSync.config.ylim[1]));
          setTicksText(firstSync.config.y_major_ticks.join(", "));
          setYMinor(String(firstSync.config.y_minor_step));
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [paths]);

  const syncablePaths = items.filter((i) => i.mode === "syncable").map((i) => i.path);
  const uniqueSizes = new Set(items.map((i) => (i.png_size ? `${i.png_size[0]}x${i.png_size[1]}` : "none")));
  const sizeConsistent = items.length <= 1 || uniqueSizes.size === 1;

  const handleApply = async () => {
    if (syncablePaths.length === 0) return;
    const ticks = ticksText
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    setSyncing(true);
    try {
      const res = await applyGroupSync({
        script_paths: syncablePaths,
        ylim: [Number(yMin), Number(yMax)],
        y_major_ticks: ticks,
        y_minor_step: Number(yMinor),
        legend_on_first_only: legendFirstOnly,
        export_after: exportAfter,
      });
      const updatedMap = new Map<string, any>();
      for (const u of res.updated || []) {
        updatedMap.set(u.path, u);
      }
      setItems((prev) =>
        prev.map((it) => {
          const u = updatedMap.get(it.path);
          if (!u || !u.ok) return it;
          return {
            ...it,
            config: u.config ?? it.config,
            preview_url: u.preview_url ?? it.preview_url,
            preview_svg_url: u.preview_svg_url ?? it.preview_svg_url,
            png_size: u.png_size ?? it.png_size,
          };
        })
      );
      onSynced(`Đã đồng bộ ${syncablePaths.length} đồ thị${exportAfter ? " & xuất PNG/SVG" : ""}`);
    } finally {
      setSyncing(false);
    }
  };

  if (paths.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-100 p-8 text-center">
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-10 py-12">
          <div className="text-sm font-semibold text-slate-700">Chưa chọn nhóm đồ thị nào</div>
          <div className="mt-1 text-xs text-slate-500">
            Tick ô vuông bên trái các script (hoặc chọn cả thư mục) để so sánh song song và đồng bộ trục Oy.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100">
      <div className="flex shrink-0 flex-wrap items-end gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5 text-xs">
        <div className="mr-1 flex items-center gap-1.5 self-center font-semibold text-slate-800">
          <SlidersHorizontal className="h-4 w-4 text-blue-600" />
          Sync nhóm ({syncablePaths.length}/{items.length} syncable)
        </div>
        <label className="text-[11px] text-slate-500">
          Y min
          <input
            type="number"
            step="any"
            value={yMin}
            onChange={(e) => setYMin(e.target.value)}
            className="ml-1 w-16 rounded border border-slate-200 px-1.5 py-1 font-mono text-xs text-slate-800"
          />
        </label>
        <label className="text-[11px] text-slate-500">
          Y max
          <input
            type="number"
            step="any"
            value={yMax}
            onChange={(e) => setYMax(e.target.value)}
            className="ml-1 w-16 rounded border border-slate-200 px-1.5 py-1 font-mono text-xs text-slate-800"
          />
        </label>
        <label className="text-[11px] text-slate-500">
          Y ticks
          <input
            value={ticksText}
            onChange={(e) => setTicksText(e.target.value)}
            className="ml-1 w-36 rounded border border-slate-200 px-1.5 py-1 font-mono text-xs text-slate-800"
          />
        </label>
        <label className="text-[11px] text-slate-500">
          Y minor
          <input
            type="number"
            step="any"
            value={yMinor}
            onChange={(e) => setYMinor(e.target.value)}
            className="ml-1 w-16 rounded border border-slate-200 px-1.5 py-1 font-mono text-xs text-slate-800"
          />
        </label>
        <label className="flex items-center gap-1 self-center text-[11px] text-slate-600">
          <input
            type="checkbox"
            checked={legendFirstOnly}
            onChange={(e) => setLegendFirstOnly(e.target.checked)}
          />
          Legend chỉ hình đầu
        </label>
        <label className="flex items-center gap-1 self-center text-[11px] text-slate-600">
          <input type="checkbox" checked={exportAfter} onChange={(e) => setExportAfter(e.target.checked)} />
          Xuất PNG/SVG
        </label>
        <button
          onClick={handleApply}
          disabled={syncing || syncablePaths.length === 0}
          className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          Apply Group Sync
        </button>
        <span
          className={`self-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            sizeConsistent ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
          }`}
        >
          {sizeConsistent ? "Kích thước đồng nhất" : "Kích thước đang lệch"}
        </span>
      </div>

      <div className="studio-scroll flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải nhóm đồ thị...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {items.map((it) => (
              <div
                key={it.path}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs">
                  <button
                    onClick={() => onOpenSingle(it.path)}
                    className="truncate font-mono font-medium text-slate-800 hover:text-blue-600"
                  >
                    {it.path}
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-slate-500">
                    {it.config && (
                      <span>
                        ylim [{it.config.ylim[0]}, {it.config.ylim[1]}]
                      </span>
                    )}
                    {it.png_size && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5">
                        {it.png_size[0]}×{it.png_size[1]}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-center bg-white p-3">
                  {it.preview_url ? (
                    <img src={it.preview_url} alt={it.path} className="max-h-72 w-auto object-contain" />
                  ) : (
                    <div className="py-12 text-xs text-slate-400">Chưa có ảnh preview</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

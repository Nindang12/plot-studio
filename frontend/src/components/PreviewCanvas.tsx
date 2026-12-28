import { useState } from "react";
import { AlertCircle, ExternalLink, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { OutputFile } from "../types";

interface PreviewCanvasProps {
  previewUrl: string | null;
  previewSvgUrl: string | null;
  pngSize: [number, number] | null;
  figsize?: [number, number] | null;
  error: string | null;
  outputs: OutputFile[];
  busy: boolean;
  notice?: string | null;
}

export function PreviewCanvas({
  previewUrl,
  previewSvgUrl,
  pngSize,
  figsize,
  error,
  outputs,
  busy,
  notice,
}: PreviewCanvasProps) {
  const [fmt, setFmt] = useState<"png" | "svg">("png");
  const [zoom, setZoom] = useState(100);
  const [checker, setChecker] = useState(false);

  const src = fmt === "svg" && previewSvgUrl ? previewSvgUrl : previewUrl;

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <div className="flex rounded-md bg-slate-100 p-0.5">
            {(["png", "svg"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFmt(f)}
                className={`rounded px-2 py-0.5 font-mono text-[11px] uppercase ${
                  fmt === f ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <button
            onClick={() => setChecker((c) => !c)}
            className={`rounded border px-2 py-0.5 text-[11px] ${
              checker ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Checker
          </button>

          {figsize && (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
              {figsize[0]} × {figsize[1]} in
            </span>
          )}
          {pngSize && (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
              {pngSize[0]} × {pngSize[1]} px
            </span>
          )}
          {busy && <span className="text-[11px] font-medium text-blue-600">Đang render...</span>}
          {notice && !busy && <span className="text-[11px] font-medium text-emerald-700">{notice}</span>}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setZoom((z) => Math.max(40, z - 15))}
            className="rounded p-1 text-slate-600 hover:bg-slate-100"
            title="Thu nhỏ"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-[11px] text-slate-600">{zoom}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(250, z + 15))}
            className="rounded p-1 text-slate-600 hover:bg-slate-100"
            title="Phóng to"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setZoom(100)}
            className="rounded p-1 text-slate-600 hover:bg-slate-100"
            title="Reset zoom"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="studio-scroll relative flex flex-1 items-center justify-center overflow-auto p-6">
        {error && (
          <div className="absolute top-4 right-4 left-4 z-10 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 shadow-sm">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 text-rose-600" />
              Lỗi khi render script Python
            </div>
            <pre className="studio-scroll max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-rose-700">
              {error}
            </pre>
          </div>
        )}

        {src ? (
          <div
            className={`rounded-lg border border-slate-200 p-4 shadow-md transition-all ${
              checker ? "paper-checker" : "bg-white"
            }`}
          >
            <img
              src={src}
              alt="Plot Preview"
              style={{ width: `${Math.round(5.6 * 96 * (zoom / 100))}px`, maxWidth: "none" }}
              className="block h-auto select-none"
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-10 py-14 text-center">
            <div className="text-sm font-medium text-slate-600">Chưa có ảnh preview</div>
            <div className="mt-1 text-xs text-slate-400">Chọn một script ở cột trái hoặc nhấn “New Figure from Excel”</div>
          </div>
        )}
      </div>

      {outputs.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-slate-200 bg-white px-3 py-1.5 text-[11px]">
          <span className="font-medium text-slate-500">Đã xuất:</span>
          {outputs.map((o) => (
            <a
              key={o.path}
              href={`/api/asset?path=${encodeURIComponent(o.path)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700 hover:bg-blue-50 hover:text-blue-700"
            >
              {o.name}
              <span className="text-slate-400">({Math.round(o.size / 1024)} KB)</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

import {
  Code2,
  Columns2,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Plug,
  Radio,
  RefreshCw,
  Undo2,
  Redo2,
} from "lucide-react";

export type ViewMode = "single" | "grid" | "split" | "code";

interface TopBarProps {
  activePath: string | null;
  activeMode: "syncable" | "legacy" | null;
  wsConnected: boolean;
  mcpToolCount: number;
  syncStatus: string;
  viewMode: ViewMode;
  onViewMode: (m: ViewMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRender: () => void;
  onExport: () => void;
  busy: boolean;
  selectedCount: number;
}

export function TopBar({
  activePath,
  activeMode,
  wsConnected,
  mcpToolCount,
  syncStatus,
  viewMode,
  onViewMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onRender,
  onExport,
  busy,
  selectedCount,
}: TopBarProps) {
  const navBtn = (mode: ViewMode, label: string, Icon: typeof ImageIcon) => (
    <button
      onClick={() => onViewMode(mode)}
      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
        viewMode === mode
          ? "bg-slate-900 text-white shadow-sm"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {mode === "grid" && selectedCount > 0 && (
        <span
          className={`ml-0.5 rounded-full px-1.5 text-[10px] ${
            viewMode === mode ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
          }`}
        >
          {selectedCount}
        </span>
      )}
    </button>
  );

  return (
    <header className="flex h-13 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-red-600 via-blue-600 to-amber-500 text-xs font-bold text-white shadow-sm">
            PS
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-slate-900">Plot Studio</div>
            <div className="text-[11px] text-slate-500">draw_outlayer</div>
          </div>
        </div>

        <div className="h-5 w-px bg-slate-200" />

        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-xs text-slate-700" title={activePath ?? ""}>
            {activePath ?? "Chọn một script hoặc tạo đồ thị mới"}
          </span>
          {activeMode && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                activeMode === "syncable"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              }`}
            >
              {activeMode === "syncable" ? "2-Way Sync" : "Legacy"}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-1 rounded-lg bg-slate-50 p-1 ring-1 ring-slate-200 md:flex">
          {navBtn("single", "Preview", ImageIcon)}
          {navBtn("split", "Split", Columns2)}
          {navBtn("code", "Code", Code2)}
          {navBtn("grid", "Group Grid", LayoutGrid)}
        </div>

        <div className="h-5 w-px bg-slate-200" />

        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo config"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo config"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${
              wsConnected ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
            }`}
            title={syncStatus}
          >
            <Radio className={`h-3 w-3 ${wsConnected ? "animate-pulse" : ""}`} />
            {wsConnected ? "Live" : "Offline"}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700"
            title="MCP tools available on /mcp and mcp_stdio.py"
          >
            <Plug className="h-3 w-3" />
            MCP ({mcpToolCount})
          </span>
        </div>

        <button
          onClick={onRender}
          disabled={!activePath || busy}
          className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Render
        </button>

        <button
          onClick={onExport}
          disabled={!activePath || busy}
          className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          Export PNG &amp; SVG
        </button>
      </div>
    </header>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar, type ViewMode } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { PreviewCanvas } from "./components/PreviewCanvas";
import { InspectorPanel } from "./components/InspectorPanel";
import { CodeEditorPane } from "./components/CodeEditorPane";
import { GroupGridView } from "./components/GroupGridView";
import { NewFigureModal } from "./components/NewFigureModal";
import {
  connectLiveSocket,
  exportFigure,
  fetchFigure,
  fetchHealth,
  fetchWorkspace,
  renderFigure,
  saveFigureCode,
  saveFigureConfig,
} from "./lib/api";
import type { ExcelEntry, FigureData, PlotConfig, ScriptEntry } from "./types";

export default function App() {
  const [scripts, setScripts] = useState<ScriptEntry[]>([]);
  const [excelFiles, setExcelFiles] = useState<ExcelEntry[]>([]);
  const [mcpToolCount, setMcpToolCount] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Đang kết nối...");

  const [active, setActive] = useState<FigureData | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("single");
  const [showNewModal, setShowNewModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<PlotConfig[]>([]);
  const [redoStack, setRedoStack] = useState<PlotConfig[]>([]);

  const debounceRef = useRef<number | null>(null);
  const activePathRef = useRef<string | null>(null);
  activePathRef.current = active?.path ?? null;

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const ws = await fetchWorkspace();
    setScripts(ws.scripts);
    setExcelFiles(ws.excel_files);
    return ws;
  }, []);

  const loadFigure = useCallback(async (path: string) => {
    setBusy(true);
    try {
      const data = await fetchFigure(path);
      setActive(data);
      setUndoStack([]);
      setRedoStack([]);
    } catch (e: any) {
      flashNotice(`Lỗi tải: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [flashNotice]);

  useEffect(() => {
    fetchHealth()
      .then((h) => setMcpToolCount(h.mcp_tools.length))
      .catch(() => {});
    refreshWorkspace().then((ws) => {
      const firstSync = ws.scripts.find((s) => s.mode === "syncable");
      const firstAny = firstSync ?? ws.scripts[0];
      if (firstAny) loadFigure(firstAny.path);
    });
  }, [refreshWorkspace, loadFigure]);

  useEffect(() => {
    return connectLiveSocket(
      (msg) => {
        if (msg.type === "workspace_changed") {
          refreshWorkspace();
          if (msg.action === "added") flashNotice(`Phát hiện script mới: ${msg.path}`);
        } else if (msg.type === "file_changed") {
          const isCurrent = msg.path === activePathRef.current;
          if (msg.focus && msg.path !== activePathRef.current) {
            refreshWorkspace().then(() => loadFigure(msg.path));
            flashNotice(`MCP đã tạo/cập nhật: ${msg.path}`);
            return;
          }
          if (isCurrent) {
            setActive((prev) =>
              prev
                ? {
                    ...prev,
                    mode: msg.mode ?? prev.mode,
                    config: msg.config !== undefined ? msg.config : prev.config,
                    hints: msg.hints !== undefined ? msg.hints : prev.hints,
                    code: msg.code ?? prev.code,
                    preview_url: msg.preview_url ?? prev.preview_url,
                    preview_svg_url: msg.preview_svg_url ?? prev.preview_svg_url,
                    png_size: msg.png_size ?? prev.png_size,
                    outputs: msg.outputs ?? prev.outputs,
                    error: null,
                  }
                : prev
            );
            flashNotice(
              msg.source === "mcp"
                ? "Đồng bộ từ Antigravity MCP"
                : "Đã tự động đồng bộ từ thay đổi Python"
            );
          }
        } else if (msg.type === "render_error" && msg.path === activePathRef.current) {
          setActive((prev) =>
            prev
              ? {
                  ...prev,
                  code: msg.code ?? prev.code,
                  error: msg.error ?? "Render error",
                }
              : prev
          );
        } else if (msg.type === "export_complete" && msg.path === activePathRef.current) {
          setActive((prev) => (prev ? { ...prev, outputs: msg.files ?? prev.outputs } : prev));
          flashNotice(msg.ok ? "Đã xuất PNG (600 DPI) & SVG" : `Lỗi xuất: ${msg.error}`);
        } else if (msg.type === "group_synced") {
          const hit = (msg.updated || []).find((u: any) => u.path === activePathRef.current);
          if (hit && hit.ok) {
            setActive((prev) =>
              prev
                ? {
                    ...prev,
                    config: hit.config ?? prev.config,
                    preview_url: hit.preview_url ?? prev.preview_url,
                    preview_svg_url: hit.preview_svg_url ?? prev.preview_svg_url,
                    png_size: hit.png_size ?? prev.png_size,
                  }
                : prev
            );
          }
          flashNotice("Đã đồng bộ nhóm đồ thị");
        }
      },
      (connected) => {
        setWsConnected(connected);
        setSyncStatus(connected ? "WebSocket đang đồng bộ 2 chiều" : "Mất kết nối WebSocket — đang thử lại...");
      }
    );
  }, [refreshWorkspace, loadFigure, flashNotice]);

  const commitConfig = useCallback(
    (path: string, cfg: PlotConfig) => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(async () => {
        setBusy(true);
        try {
          const res = await saveFigureConfig(path, cfg, true);
          setActive((prev) =>
            prev && prev.path === path
              ? {
                  ...prev,
                  code: res.code ?? prev.code,
                  preview_url: res.preview_url ?? prev.preview_url,
                  preview_svg_url: res.preview_svg_url ?? prev.preview_svg_url,
                  png_size: res.png_size ?? prev.png_size,
                  error: res.ok === false ? res.error : null,
                }
              : prev
          );
          if (res.elapsed_ms) flashNotice(`Đã đồng bộ (${res.elapsed_ms} ms)`);
        } catch (e: any) {
          setActive((prev) => (prev ? { ...prev, error: e.message } : prev));
        } finally {
          setBusy(false);
        }
      }, 260);
    },
    [flashNotice]
  );

  const handleConfigChange = (next: PlotConfig) => {
    if (!active || !active.config) return;
    setUndoStack((st) => [...st.slice(-24), active.config!]);
    setRedoStack([]);
    setActive({ ...active, config: next });
    commitConfig(active.path, next);
  };

  const handleUndo = () => {
    if (!active?.config || undoStack.length === 0) return;
    const prevCfg = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, active.config!]);
    setActive({ ...active, config: prevCfg });
    commitConfig(active.path, prevCfg);
  };

  const handleRedo = () => {
    if (!active?.config || redoStack.length === 0) return;
    const nextCfg = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, active.config!]);
    setActive({ ...active, config: nextCfg });
    commitConfig(active.path, nextCfg);
  };

  const handleSaveCode = async (newCode: string) => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await saveFigureCode(active.path, newCode, true);
      setActive((prev) =>
        prev
          ? {
              ...prev,
              mode: res.mode ?? prev.mode,
              config: res.config !== undefined ? res.config : prev.config,
              hints: res.hints !== undefined ? res.hints : prev.hints,
              code: res.code ?? newCode,
              preview_url: res.preview_url ?? prev.preview_url,
              preview_svg_url: res.preview_svg_url ?? prev.preview_svg_url,
              png_size: res.png_size ?? prev.png_size,
              outputs: res.outputs ?? prev.outputs,
              error: res.ok === false ? res.error : null,
            }
          : prev
      );
      if (res.ok) flashNotice("Đã lưu code & đồng bộ giao diện");
    } catch (e: any) {
      setActive((prev) => (prev ? { ...prev, error: e.message } : prev));
    } finally {
      setBusy(false);
    }
  };

  const handleRender = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await renderFigure(active.path);
      setActive((prev) =>
        prev
          ? {
              ...prev,
              preview_url: res.preview_url ?? prev.preview_url,
              preview_svg_url: res.preview_svg_url ?? prev.preview_svg_url,
              png_size: res.png_size ?? prev.png_size,
              outputs: res.outputs ?? prev.outputs,
              error: res.ok ? null : res.error,
            }
          : prev
      );
      if (res.ok) flashNotice(`Render xong (${res.elapsed_ms ?? 0} ms)`);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await exportFigure(active.path);
      setActive((prev) =>
        prev
          ? {
              ...prev,
              outputs: res.files ?? prev.outputs,
              error: res.ok ? null : res.error,
            }
          : prev
      );
      if (res.ok) flashNotice(`Đã xuất PNG (600 DPI) & SVG (${res.files.length} tệp)`);
    } finally {
      setBusy(false);
    }
  };

  const toggleGroupItem = (path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const selectWholeGroup = (paths: string[]) => {
    setSelectedPaths((prev) => {
      const allIn = paths.every((p) => prev.includes(p));
      if (allIn) return prev.filter((p) => !paths.includes(p));
      return Array.from(new Set([...prev, ...paths]));
    });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      <TopBar
        activePath={active?.path ?? null}
        activeMode={active?.mode ?? null}
        wsConnected={wsConnected}
        mcpToolCount={mcpToolCount}
        syncStatus={syncStatus}
        viewMode={viewMode}
        onViewMode={setViewMode}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRender={handleRender}
        onExport={handleExport}
        busy={busy}
        selectedCount={selectedPaths.length}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          scripts={scripts}
          activePath={active?.path ?? null}
          selectedPaths={selectedPaths}
          onSelect={(p) => {
            loadFigure(p);
            if (viewMode === "grid") setViewMode("single");
          }}
          onToggleGroupItem={toggleGroupItem}
          onSelectWholeGroup={selectWholeGroup}
          onNewFigure={() => setShowNewModal(true)}
          onOpenGrid={() => setViewMode("grid")}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {viewMode === "grid" ? (
            <GroupGridView
              paths={selectedPaths}
              onOpenSingle={(p) => {
                loadFigure(p);
                setViewMode("single");
              }}
              onSynced={flashNotice}
            />
          ) : viewMode === "code" ? (
            <CodeEditorPane
              path={active?.path ?? null}
              code={active?.code ?? ""}
              onSave={handleSaveCode}
              saving={busy}
            />
          ) : viewMode === "split" ? (
            <div className="grid h-full min-h-0 grid-rows-[55%_45%]">
              <PreviewCanvas
                previewUrl={active?.preview_url ?? null}
                previewSvgUrl={active?.preview_svg_url ?? null}
                pngSize={active?.png_size ?? null}
                figsize={active?.config?.figsize ?? active?.hints?.figsize ?? null}
                error={active?.error ?? null}
                outputs={active?.outputs ?? []}
                busy={busy}
                notice={notice}
              />
              <div className="min-h-0 border-t border-slate-300">
                <CodeEditorPane
                  path={active?.path ?? null}
                  code={active?.code ?? ""}
                  onSave={handleSaveCode}
                  saving={busy}
                />
              </div>
            </div>
          ) : (
            <PreviewCanvas
              previewUrl={active?.preview_url ?? null}
              previewSvgUrl={active?.preview_svg_url ?? null}
              pngSize={active?.png_size ?? null}
              figsize={active?.config?.figsize ?? active?.hints?.figsize ?? null}
              error={active?.error ?? null}
              outputs={active?.outputs ?? []}
              busy={busy}
              notice={notice}
            />
          )}
        </main>

        {viewMode !== "grid" && (
          <InspectorPanel
            mode={active?.mode ?? null}
            config={active?.config ?? null}
            hints={active?.hints ?? null}
            onChange={handleConfigChange}
            onOpenCode={() => setViewMode("split")}
          />
        )}
      </div>

      {showNewModal && (
        <NewFigureModal
          excelFiles={excelFiles}
          onClose={() => setShowNewModal(false)}
          onCreated={async (path) => {
            setShowNewModal(false);
            await refreshWorkspace();
            await loadFigure(path);
            setViewMode("single");
            flashNotice(`Đã tạo ${path}`);
          }}
        />
      )}
    </div>
  );
}

import { useMemo, useState } from "react";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FolderOpen,
  Plus,
  Search,
  Sparkles,
  Square,
} from "lucide-react";
import type { ScriptEntry } from "../types";

interface SidebarProps {
  scripts: ScriptEntry[];
  activePath: string | null;
  selectedPaths: string[];
  onSelect: (path: string) => void;
  onToggleGroupItem: (path: string) => void;
  onSelectWholeGroup: (paths: string[]) => void;
  onNewFigure: () => void;
  onOpenGrid: () => void;
}

export function Sidebar({
  scripts,
  activePath,
  selectedPaths,
  onSelect,
  onToggleGroupItem,
  onSelectWholeGroup,
  onNewFigure,
  onOpenGrid,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | "syncable" | "legacy">("all");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, ScriptEntry[]>();
    for (const s of scripts) {
      if (modeFilter !== "all" && s.mode !== modeFilter) continue;
      if (q && !s.path.toLowerCase().includes(q) && !s.group.toLowerCase().includes(q)) continue;
      const list = map.get(s.group) ?? [];
      list.push(s);
      map.set(s.group, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [scripts, query, modeFilter]);

  const syncCount = scripts.filter((s) => s.mode === "syncable").length;

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="space-y-2 border-b border-slate-200 p-3">
        <button
          onClick={onNewFigure}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          New Figure from Excel
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm script hoặc nhóm khí..."
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pr-2 pl-8 text-xs outline-none focus:border-blue-500 focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-1 text-[11px]">
          {(["all", "syncable", "legacy"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setModeFilter(m)}
              className={`flex-1 rounded px-1.5 py-1 font-medium capitalize transition ${
                modeFilter === m
                  ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200"
                  : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              {m === "all" ? `Tất cả (${scripts.length})` : m === "syncable" ? `Sync (${syncCount})` : "Legacy"}
            </button>
          ))}
        </div>
      </div>

      {selectedPaths.length > 0 && (
        <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50 px-3 py-2 text-[11px]">
          <span className="font-medium text-blue-800">Đã chọn {selectedPaths.length} hình</span>
          <button
            onClick={onOpenGrid}
            className="rounded bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700"
          >
            Group Grid
          </button>
        </div>
      )}

      <div className="studio-scroll flex-1 overflow-y-auto p-2">
        {grouped.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-slate-400">Không tìm thấy script phù hợp</div>
        ) : (
          grouped.map(([group, items]) => {
            const isOpen = !(collapsed[group] ?? false);
            const allSelected = items.every((i) => selectedPaths.includes(i.path));
            return (
              <div key={group} className="mb-1">
                <div className="flex items-center justify-between rounded px-1.5 py-1 hover:bg-slate-50">
                  <button
                    onClick={() => setCollapsed((prev) => ({ ...prev, [group]: isOpen }))}
                    className="flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-semibold text-slate-700"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="truncate">{group}</span>
                    <span className="ml-1 text-[10px] font-normal text-slate-400">({items.length})</span>
                  </button>
                  <button
                    onClick={() => onSelectWholeGroup(items.map((i) => i.path))}
                    title={allSelected ? "Bỏ chọn nhóm" : "Chọn cả nhóm để so sánh"}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                    ) : (
                      <Square className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {isOpen && (
                  <div className="mt-0.5 space-y-0.5 pl-4">
                    {items.map((s) => {
                      const active = s.path === activePath;
                      const checked = selectedPaths.includes(s.path);
                      const subLabel = s.folder && s.folder !== group ? `${s.folder.slice(group.length + 1)}/${s.name}` : s.name;
                      return (
                        <div
                          key={s.path}
                          className={`group flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition ${
                            active
                              ? "bg-blue-50 text-blue-800 ring-1 ring-blue-200"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleGroupItem(s.path);
                            }}
                            className="shrink-0 text-slate-400 hover:text-blue-600"
                          >
                            {checked ? (
                              <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                            ) : (
                              <Square className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
                            )}
                          </button>
                          <button
                            onClick={() => onSelect(s.path)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            title={s.path}
                          >
                            {s.mode === "syncable" ? (
                              <Sparkles className="h-3 w-3 shrink-0 text-emerald-600" />
                            ) : (
                              <FileCode2 className="h-3 w-3 shrink-0 text-slate-400" />
                            )}
                            <span className="truncate font-mono text-[11px]">{subLabel}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

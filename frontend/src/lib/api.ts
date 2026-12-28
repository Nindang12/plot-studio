import type {
  ExcelEntry,
  ExcelInspectResult,
  FigureData,
  PlotConfig,
  ScriptEntry,
} from "../types";

export async function fetchHealth(): Promise<{ ok: boolean; workspace: string; mcp_tools: string[]; ws_clients: number }> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function fetchWorkspace(folder = "", pattern = ""): Promise<{
  root: string;
  scripts: ScriptEntry[];
  excel_files: ExcelEntry[];
}> {
  const qs = new URLSearchParams();
  if (folder) qs.set("folder", folder);
  if (pattern) qs.set("pattern", pattern);
  const res = await fetch(`/api/workspace?${qs.toString()}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function inspectExcel(path: string, sheet?: string): Promise<ExcelInspectResult> {
  const qs = new URLSearchParams({ path });
  if (sheet) qs.set("sheet", sheet);
  const res = await fetch(`/api/excel/inspect?${qs.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Failed to inspect Excel");
  }
  return res.json();
}

export async function fetchFigure(path: string): Promise<FigureData> {
  const qs = new URLSearchParams({ path });
  const res = await fetch(`/api/figure?${qs.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Failed to load figure");
  }
  return res.json();
}

export async function saveFigureConfig(path: string, config: PlotConfig, render = true) {
  const res = await fetch("/api/figure/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, config, render }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Save config failed");
  return data;
}

export async function saveFigureCode(path: string, code: string, render = true) {
  const res = await fetch("/api/figure/code", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, code, render }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Save code failed");
  return data;
}

export async function createFigure(script_path: string, spec: Partial<PlotConfig>) {
  const res = await fetch("/api/figure/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script_path, spec }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Create figure failed");
  return data;
}

export async function exportFigure(path: string) {
  const res = await fetch("/api/figure/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Export failed");
  return data;
}

export async function renderFigure(path: string) {
  const res = await fetch("/api/figure/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Render failed");
  return data;
}

export async function applyGroupSync(payload: {
  script_paths: string[];
  ylim?: [number, number];
  xlim?: [number, number];
  y_major_ticks?: number[];
  y_minor_step?: number;
  legend_on_first_only?: boolean;
  export_after?: boolean;
}) {
  const res = await fetch("/api/group/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Group sync failed");
  return data;
}

export function connectLiveSocket(
  onMessage: (msg: Record<string, any>) => void,
  onStatus: (connected: boolean) => void
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let timer: number | undefined;

  const open = () => {
    if (closed) return;
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    ws.onopen = () => onStatus(true);
    ws.onclose = () => {
      onStatus(false);
      if (!closed) {
        timer = window.setTimeout(open, 1800);
      }
    };
    ws.onerror = () => {
      onStatus(false);
    };
    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        onMessage(data);
      } catch {
        // ignore malformed frames
      }
    };
  };

  open();
  return () => {
    closed = true;
    if (timer) window.clearTimeout(timer);
    ws?.close();
  };
}

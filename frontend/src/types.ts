export interface SeriesSource {
  file: string;
  sheet?: string | null;
  x_col: string;
  y_col: string;
  filter?: Record<string, string | number> | null;
}

export interface SeriesConfig {
  id: string;
  label: string;
  color: string;
  linestyle: string;
  linewidth: number;
  marker: string;
  markersize: number;
  markerfacecolor: string;
  markeredgewidth: number;
  visible: boolean;
  show_in_legend?: boolean;
  zorder: number;
  source: SeriesSource;
}

export interface PlotConfig {
  schema_version: number;
  output_name: string;
  figsize: [number, number];
  xlim: [number, number];
  ylim: [number, number];
  xlabel: string;
  ylabel: string;
  x_major: number;
  x_minor: number;
  y_major_ticks: number[];
  y_minor_step: number;
  fonts: {
    axis_label: number;
    tick_label: number;
    legend: number;
    tag: number;
  };
  ticks: {
    direction: "in" | "out";
    major_len: number;
    major_w: number;
    minor_len: number;
    minor_w: number;
    spine_w: number;
  };
  ref_line: {
    enabled: boolean;
    y: number;
    color: string;
    linestyle: string;
    linewidth: number;
  };
  legend: {
    enabled: boolean;
    loc: string;
    ncol: number;
    title: string;
    title_fontsize?: number;
    frameon: boolean;
    facecolor?: string;
    edgecolor: string;
    framealpha: number;
    use_bbox_anchor?: boolean;
    bbox_x?: number;
    bbox_y?: number;
    handletextpad: number;
    columnspacing: number;
    handlelength: number;
    labelspacing: number;
    borderaxespad: number;
  };
  species_tag: {
    enabled: boolean;
    text: string;
    x: number;
    y: number;
    color: string;
  };
  subfig_tag?: {
    enabled: boolean;
    text: string;
    x: number;
    y: number;
    ha: "left" | "center" | "right";
    va: "top" | "center" | "bottom";
    fontsize: number;
    color: string;
    bold: boolean;
  };
  series: SeriesConfig[];
}

export interface LegacyHints {
  figsize?: [number, number] | null;
  xlim?: [number, number] | null;
  ylim?: [number, number] | null;
  xlabel?: string | null;
  ylabel?: string | null;
  y_major_ticks?: number[] | null;
  colors: string[];
  has_legend: boolean;
  has_ref_line: boolean;
  species_tags: { x: number | null; y: number | null; text: string }[];
  excel_files: string[];
}

export interface ScriptEntry {
  name: string;
  path: string;
  folder: string;
  group: string;
  mode: "syncable" | "legacy";
}

export interface ExcelEntry {
  name: string;
  path: string;
  folder: string;
}

export interface OutputFile {
  name: string;
  path: string;
  ext: ".png" | ".svg";
  size: number;
  mtime: number;
  png_size?: [number, number] | null;
}

export interface FigureData {
  path: string;
  name: string;
  mode: "syncable" | "legacy";
  config: PlotConfig | null;
  hints: LegacyHints | null;
  code: string;
  outputs: OutputFile[];
  preview_url: string | null;
  preview_svg_url: string | null;
  png_size: [number, number] | null;
  error: string | null;
}

export interface ExcelColumnInfo {
  index: number;
  name: string;
  key: string;
  numeric_count: number;
  min?: number;
  max?: number;
  first?: number;
  last?: number;
  unique_values?: number[];
  sample_values?: string[];
}

export interface ExcelSheetInfo {
  name: string;
  total_rows: number;
  header_row: number;
  data_rows: number;
  columns: ExcelColumnInfo[];
}

export interface ExcelInspectResult {
  file: string;
  path: string;
  sheet_names: string[];
  sheets: ExcelSheetInfo[];
  is_reference_only: boolean;
  note: string;
  suggestion: {
    x_col?: string;
    y_col?: string;
    ylim?: [number, number];
    y_major_ticks?: number[];
    y_minor_step?: number;
  };
}

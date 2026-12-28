export const DT_COLOR_SWATCHES = [
  { hex: "#cc0000", name: "Bold Red (0.5 fs / T323)" },
  { hex: "#00aa00", name: "Bold Green (1.0 fs / T373)" },
  { hex: "#0033cc", name: "Royal Blue (1.5 fs / 3 mol/L)" },
  { hex: "#0099cc", name: "Deep Cyan (2.0 fs)" },
  { hex: "#d49a00", name: "Dark Gold (3.0 fs / T423)" },
  { hex: "#d63384", name: "Bold Pink (4.0 fs)" },
  { hex: "#222222", name: "Charcoal Ref" },
];

export const LINESTYLES = [
  { value: "-", label: "Solid (—)" },
  { value: "--", label: "Dashed (– –)" },
  { value: "-.", label: "Dash-dot (–·–)" },
  { value: ":", label: "Dotted (···)" },
];

export const MARKERS = [
  { value: "", label: "None" },
  { value: "o", label: "Circle (o)" },
  { value: "s", label: "Square (s)" },
  { value: "^", label: "Triangle (^)" },
  { value: "D", label: "Diamond (D)" },
  { value: "v", label: "Inv. Triangle (v)" },
];

export const LEGEND_LOCS = [
  "upper right",
  "upper left",
  "lower right",
  "lower left",
  "best",
  "center right",
  "upper center",
];

export const LABEL_PRESETS = {
  x: ["P (MPa)", "T (K)", "m (mol/kg)"],
  y: [
    { label: "KC,i", value: "$K_{C,i}$" },
    { label: "αHe/Ar", value: "$\\alpha_{\\mathrm{He/Ar}}$" },
    { label: "αNe/Ar", value: "$\\alpha_{\\mathrm{Ne/Ar}}$" },
    { label: "αKr/Ar", value: "$\\alpha_{\\mathrm{Kr/Ar}}$" },
    { label: "αXe/Ar", value: "$\\alpha_{\\mathrm{Xe/Ar}}$" },
    { label: "kH (MPa)", value: "$k_{\\mathrm{H}}$ (MPa)" },
    { label: "f (MPa)", value: "$f$ (MPa)" },
  ],
};

export const SPECIES_PRESETS = ["He", "Ne", "Ar", "Kr", "Xe", "CO2", "H2"];

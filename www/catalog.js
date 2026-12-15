// Multi-calculator registry: CASIO fx-991EX, fx-991CW, fx-991ES PLUS (2nd Ed), and fx-100MS (2nd Ed + Classic 1st Ed).
const CALCULATOR_MODELS = [
  {
    id: "fx-991ex",
    brand: "BIJOY CalC",
    model: "fx-Bijoy EX",
    series: "CLASSWIZ",
    seriesPos: "top",
    name: "BIJOY fx-991EX",
    shortName: "fx-Bijoy EX",
    subtitle: "ClassWiz",
    colors: [
      {
        id: "black-white",
        label: "Black",
        short: "Black",
        caption: "Classic Black & White",
        body: "#202227",
        rim: "#eef1f5",
        keys: "#ffffff",
        accent: "#245ea8",
      },
      {
        id: "blue",
        label: "Blue",
        short: "Blue",
        caption: "Pastel Slate Blue",
        body: "#a4b2c1",
        rim: "#b4c1cf",
        keys: "#8c9bac",
        accent: "#d8c4b0",
      },
      {
        id: "pink",
        label: "Pink",
        short: "Pink",
        caption: "Pastel Dusty Pink",
        body: "#d9bec7",
        rim: "#e4ced6",
        keys: "#be9da9",
        accent: "#e5d5ce",
      },
    ],
  },
  {
    id: "fx-991cw",
    brand: "BIJOY CalC",
    model: "fx-Bijoy CW",
    series: "CLASSWIZ",
    seriesPos: "under-lcd",
    name: "BIJOY fx-991CW",
    shortName: "fx-Bijoy CW",
    subtitle: "ClassWiz",
    colors: [
      {
        id: "black-white",
        label: "Black",
        short: "Black",
        caption: "Obsidian & Gold",
        body: "#222326",
        rim: "#18191c",
        keys: "#3a3c42",
        accent: "#cbb374",
      },
      {
        id: "pink",
        label: "Pink",
        short: "Pink",
        caption: "Pastel Sakura Pink",
        body: "#f0c5d2",
        rim: "#f5d1dc",
        keys: "#f5f6f8",
        accent: "#9b72bf",
      },
    ],
  },
  {
    id: "fx-991es-plus",
    brand: "BIJOY CalC",
    model: "fx-Bijoy ES+",
    series: "NATURAL-V.P.A.M.",
    subEdition: "2nd edition",
    seriesPos: "top",
    name: "BIJOY fx-991ES+",
    shortName: "fx-Bijoy ES+",
    subtitle: "2nd Ed & 1st Ed · Natural-V.P.A.M.",
    colors: [
      {
        id: "black-white",
        label: "2nd Ed · Black",
        short: "2nd Ed · Black",
        caption: "2nd Edition Black & Lime",
        body: "#202124",
        rim: "#17181b",
        keys: "#656970",
        accent: "#7cb83f",
      },
      {
        id: "blue",
        label: "2nd Ed · Blue",
        short: "2nd Ed · Blue",
        caption: "2nd Edition Pastel Blue",
        body: "#a4b2c1",
        rim: "#b4c1cf",
        keys: "#8c9bac",
        accent: "#dfc4ad",
      },
      {
        id: "pink",
        label: "2nd Ed · Pink",
        short: "2nd Ed · Pink",
        caption: "2nd Edition Pastel Pink",
        body: "#d9bec7",
        rim: "#e4ced6",
        keys: "#be9da9",
        accent: "#e3d2c9",
      },
      {
        id: "classic",
        label: "1st Ed · Silver",
        short: "1st Ed · Silver",
        caption: "1st Edition Classic Silver",
        body: "#eef0f5",
        rim: "#5d587a",
        keys: "#ffffff",
        accent: "#f09d46",
      },
    ],
  },
  {
    id: "fx-100ms",
    brand: "BIJOY CalC",
    model: "fx-Bijoy 100MS",
    series: "S-V.P.A.M.",
    subEdition: "2nd edition",
    seriesPos: "center",
    name: "BIJOY fx-100MS",
    shortName: "fx-Bijoy 100MS",
    subtitle: "S-V.P.A.M. · 2nd Ed & 1st Ed",
    colors: [
      {
        id: "black-white",
        label: "2nd Ed · Black",
        short: "2nd Ed · Black",
        caption: "2nd Edition Black",
        body: "#474443",
        rim: "#343231",
        keys: "#585554",
        accent: "#b84a62",
      },
      {
        id: "classic",
        label: "1st Ed · Black",
        short: "1st Ed · Black",
        caption: "1st Edition Classic Black",
        body: "#3c404d",
        rim: "#4e586e",
        keys: "#9da4b0",
        accent: "#d85c6e",
      },
    ],
  },
];

// Standard 12 modes (fx-991EX order; indices 0-11 preserved for compatibility)
const MODES = [
  ["Calculate", "calculate", "General"],
  ["Complex", "complex"],
  ["Base-N", "binary"],
  ["Matrix", "matrix", "Linear algebra"],
  ["Vector", "vector"],
  ["Statistics", "statistics", "Data & analysis"],
  ["Distribution", "distribution"],
  ["Spreadsheet", "sheet"],
  ["Table", "table"],
  ["Equation/Func", "equation", "Equations"],
  ["Inequality", "inequality"],
  ["Ratio", "ratio"],
];

// fx-991CW Home App Grid (13 apps: 12 modes + exclusive Math Box!)
const CW_APPS = [
  { id: 0, label: "Calculate", sym: "calculate" },
  { id: 5, label: "Statistics", sym: "statistics" },
  { id: 6, label: "Distribution", sym: "distribution" },
  { id: 7, label: "Spreadsheet", sym: "sheet" },
  { id: 8, label: "Table", sym: "table" },
  { id: 9, label: "Equation", sym: "equation" },
  { id: 10, label: "Inequality", sym: "inequality" },
  { id: 1, label: "Complex", sym: "complex" },
  { id: 2, label: "Base-N", sym: "binary" },
  { id: 3, label: "Matrix", sym: "matrix" },
  { id: 4, label: "Vector", sym: "vector" },
  { id: 11, label: "Ratio", sym: "ratio" },
  { id: 12, label: "Math Box", sym: "mathbox" },
];

// fx-991ES PLUS 8 classic numbered modes
const ES_MODES = [
  { code: "1", label: "COMP", id: 0 },
  { code: "2", label: "CMPLX", id: 1 },
  { code: "3", label: "STAT", id: 5 },
  { code: "4", label: "BASE-N", id: 2 },
  { code: "5", label: "EQN", id: 9 },
  { code: "6", label: "MATRIX", id: 3 },
  { code: "7", label: "TABLE", id: 8 },
  { code: "8", label: "VECTOR", id: 4 },
];

// fx-100MS classic S-V.P.A.M. modes
const MS_MODES = [
  { code: "1", label: "COMP", id: 0 },
  { code: "2", label: "CMPLX", id: 1 },
  { code: "3", label: "SD (1-Var)", id: 5, statModel: "One variable" },
  { code: "4", label: "REG", id: 5, statModel: "Linear" },
  { code: "5", label: "BASE", id: 2 },
  { code: "6", label: "EQN", id: 9 },
];

// Authentic CASIO fx-991EX ClassWiz 192×63 pixel-crisp 12-mode icons (1:1 match to hardware & QSG p.3 / p.45).
const ICONS = {
  calculate:
    '<path d="M3 4.2l5.2 5.2m0-5.2L3 9.4M14 6.8h7M17.5 3.6v.9m0 5.5v.9M5.6 13.4v6.6M2.3 16.7h6.6M14 16.7h7" stroke-width="2.4" stroke-linecap="square"/>',
  complex:
    '<rect x="1.5" y="4" width="10.5" height="16" fill="none" stroke="currentColor" stroke-width="2.1"/><rect x="6.2" y="6.8" width="2.2" height="2" fill="currentColor" stroke="none"/><path d="M5.2 10.6h2.2l-1.2 5.6m-1.3 0h3.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"/><rect x="12" y="3" width="11.2" height="18" fill="currentColor" stroke="none"/><path d="M21.2 6.8l-6.6 10.6h6.9" stroke="var(--icon-cut, #cedbcc)" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter"/>',
  binary:
    '<path d="M3.2 4.5h4.2v3.3H3.2v3.3h4.6M16.2 4.5h4.4v6.6h-4.4zM16.2 7.8h4.4M2.4 14.2v6.6M6.2 14.2h3.6v6.6H6.2zM14.2 14.2v6.6M21.8 14.2h-4v6.6h4v-3.4h-4" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter" fill="none"/>',
  matrix:
    '<path d="M5 2.5H2v19h3M19 2.5h3v19h-3" stroke-width="2.3" stroke-linecap="square"/><rect x="6.2" y="4.8" width="4.4" height="4.8" stroke-width="1.9"/><rect x="13.4" y="4.8" width="4.4" height="4.8" stroke-width="1.9"/><rect x="6.2" y="13.8" width="4.4" height="4.8" stroke-width="1.9"/><rect x="13.4" y="13.8" width="4.4" height="4.8" stroke-width="1.9"/>',
  vector:
    '<path d="M4.2 19.6V4.2m0 0L1.6 7.5M4.2 4.2l2.6 3.3M4.2 19.6H20m0 0l-3.3-2.6M20 19.6l-3.3 2.6M4.2 19.6L18 5.8m0 0h-4.6M18 5.8v4.6" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="miter"/>',
  statistics:
    '<path d="M2.5 3.5v17.2h20" stroke-width="2.2" stroke-linecap="square"/><rect x="5.8" y="12" width="3.8" height="8.7" stroke-width="1.9"/><rect x="10.6" y="5.2" width="3.8" height="15.5" stroke-width="1.9"/><rect x="15.4" y="10.4" width="3.8" height="10.3" stroke-width="1.9"/>',
  distribution:
    '<path d="M1 19.6h22M12 3.2v16.4M2 19.2c4.4 0 5.8-15.4 10-15.4s5.6 15.4 10 15.4" stroke-width="2.2" stroke-linecap="square"/>',
  sheet:
    '<rect x="2" y="3.5" width="20" height="17" stroke-width="2"/><rect x="2" y="3.5" width="20" height="4.8" fill="currentColor" stroke="none"/><rect x="2" y="3.5" width="5.2" height="17" fill="currentColor" stroke="none"/><path d="M12.2 8.3v12.2M17.2 8.3v12.2M7.2 12.4h14.8M7.2 16.5h14.8" stroke-width="1.7"/>',
  table:
    '<rect x="2" y="3.5" width="20" height="17" stroke-width="2"/><path d="M2 7.2h20M2 9.4h20M12 3.5v17M4.6 13.2h4.8M14.6 13.2h4.8M4.6 16.8h4.8M14.6 16.8h4.8" stroke-width="1.9" stroke-linecap="square"/>',
  equation:
    '<path d="M4.2 4.2l5 5.6m0-5.6l-5 5.6M14.8 4.2l2.5 3.5 2.5-3.5M17.3 7.7v2.4M5 15.6h5.5M5 18.8h5.5M14.5 14h4.8v6.6h-4.8z" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" fill="none"/>',
  inequality:
    '<path d="M4.2 4.2l5 5.6m0-5.6l-5 5.6M14.8 4.2l2.5 3.5 2.5-3.5M17.3 7.7v2.4M5.2 14.2l5 3-5 3M14.5 14h4.8v6.6h-4.8z" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" fill="none"/>',
  ratio:
    '<rect x="1.8" y="7.2" width="7.2" height="9.4" stroke-width="2.1"/><rect x="15" y="7.2" width="7.2" height="9.4" stroke-width="2.1"/><rect x="11" y="8.6" width="2" height="2" fill="currentColor" stroke="none"/><rect x="11" y="13.4" width="2" height="2" fill="currentColor" stroke="none"/>',
  mathbox:
    '<rect x="2.5" y="3.5" width="12.5" height="12.5" rx="2" stroke-width="2"/><circle cx="6.5" cy="7.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="11" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="17.5" cy="16" r="4.5" stroke-width="2"/><text x="17.5" y="18.2" text-anchor="middle" font-size="6.5" font-weight="900" fill="currentColor" stroke="none">H</text>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1m-11 4h9"/>',
  bench:
    '<rect x="3" y="3.5" width="18" height="17" rx="2"/><path d="M3 9h18M9 9v11"/>',
  clock: '<path d="M3 10a9 9 0 1 1 1 7M3 5v5h5m4-4v6l4 2"/>',
  storage:
    '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 20h8m-4-3v3"/>',
  angle: '<path d="M3 18h18M3 18L17 4m-6 14a8 8 0 0 0-2.5-5.7"/>',
  sliders:
    '<path d="M3 7h5m5 0h8M3 17h10m5 0h3"/><circle cx="10" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
};

// Authentic CASIO fx-991CW ClassWiz Home App Icons (1:1 match to hardware Photo 9 & User's Guide pp.17-19).
const CW_ICONS = {
  calculate:
    '<path d="M5.2 4.2l4.4 4.4m0-4.4L5.2 8.6M13.5 6.4h6.8M16.9 3.6v.8m0 4.8v.8M9.8 11.4v5.8M6.9 14.3h5.8M15.2 14.3h5.6" stroke="currentColor" stroke-width="2.1" stroke-linecap="square"/>',
  statistics:
    '<path d="M2.5 19.5h19" stroke="currentColor" stroke-width="1.9" stroke-linecap="square"/><rect x="4" y="10.5" width="3.2" height="9" fill="currentColor" stroke="none"/><rect x="8.3" y="4.5" width="3.2" height="15" fill="currentColor" stroke="none"/><rect x="12.6" y="7.2" width="3.2" height="12.3" fill="currentColor" stroke="none"/><rect x="16.9" y="13.2" width="3.2" height="6.3" fill="currentColor" stroke="none"/>',
  distribution:
    '<path d="M2 19.2c3.8 0 5.4-13.5 10-13.5s6.2 13.5 10 13.5Z" fill="currentColor" opacity="0.28" stroke="none"/><path d="M1.5 19.2h21M12 4.8v14.4M2 19.2c3.8 0 5.4-13.5 10-13.5s6.2 13.5 10 13.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/>',
  sheet:
    '<rect x="3" y="4.5" width="18" height="15" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="3" y="4.5" width="18" height="4.2" fill="currentColor" stroke="none"/><rect x="3" y="4.5" width="4.8" height="15" fill="currentColor" stroke="none"/><path d="M12.2 8.7v10.8M16.6 8.7v10.8M7.8 12.2h13.2M7.8 15.8h13.2" stroke="currentColor" stroke-width="1.5"/>',
  table:
    '<rect x="3.5" y="4.5" width="7.2" height="15" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3.5" y="4.5" width="7.2" height="4.5" fill="currentColor" stroke="none"/><path d="M5.3 12.4h3.6M5.3 15.8h3.6" stroke="currentColor" stroke-width="1.7"/><rect x="13.3" y="4.5" width="7.2" height="15" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.3" y="4.5" width="7.2" height="4.5" fill="currentColor" stroke="none"/><path d="M15.1 12.4h3.6M15.1 15.8h3.6" stroke="currentColor" stroke-width="1.7"/>',
  equation:
    '<path d="M1.6 7.8l3.6 7.8m0-7.8l-3.6 7.8M6.8 7.8l2 4.1 2-4.1M8.8 11.9v3.7M12.6 10.3h3.6M12.6 13.1h3.6M18.2 7.9h3.9v7.6h-3.9z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter"/>',
  inequality:
    '<path d="M1.6 7.8l3.6 7.8m0-7.8l-3.6 7.8M6.8 7.8l2 4.1 2-4.1M8.8 11.9v3.7M12.6 9.3l3.6 2.4-3.6 2.4M18.2 7.9h3.9v7.6h-3.9z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter"/>',
  complex:
    '<rect x="2" y="4.5" width="10" height="15" fill="currentColor" stroke="currentColor" stroke-width="1.6"/><rect x="6.4" y="7.1" width="2" height="1.9" fill="var(--icon-cut, #cedbcc)" stroke="none"/><path d="M5.5 10.8h2l-1 5.2m-1.2 0h3.3" fill="none" stroke="var(--icon-cut, #cedbcc)" stroke-width="1.8" stroke-linecap="square"/><rect x="12" y="4.5" width="10" height="15" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M19.8 7.8l-5.6 8.6h5.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"/>',
  binary:
    '<text x="6.2" y="10.5" text-anchor="middle" font-size="8.2" font-weight="900" font-family="Arial,Helvetica,sans-serif" fill="currentColor" stroke="none">2</text><text x="17.6" y="10.5" text-anchor="middle" font-size="8.2" font-weight="900" font-family="Arial,Helvetica,sans-serif" fill="currentColor" stroke="none">8</text><text x="6.2" y="19.8" text-anchor="middle" font-size="7.8" font-weight="900" letter-spacing="-0.4" font-family="Arial,Helvetica,sans-serif" fill="currentColor" stroke="none">10</text><text x="17.6" y="19.8" text-anchor="middle" font-size="7.8" font-weight="900" letter-spacing="-0.4" font-family="Arial,Helvetica,sans-serif" fill="currentColor" stroke="none">16</text>',
  matrix:
    '<path d="M5.4 3.5H2.4v17h3M18.6 3.5h3v17h-3" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square"/><rect x="6.7" y="5.6" width="4.2" height="4.8" fill="currentColor" stroke="none"/><rect x="13.1" y="5.6" width="4.2" height="4.8" fill="currentColor" stroke="none"/><rect x="6.7" y="13.6" width="4.2" height="4.8" fill="currentColor" stroke="none"/><rect x="13.1" y="13.6" width="4.2" height="4.8" fill="currentColor" stroke="none"/>',
  vector:
    '<path d="M7.5 18.5V4.8m0 0L4.2 8.4M7.5 4.8l3.1 3.4M9.5 18.8l9.6-11.2m0 0h-4.6m4.6 0v4.6M7.5 18.5h11.8m0 0l-2.8-2.4m2.8 2.4l-2.8 2.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"/>',
  ratio:
    '<rect x="2" y="7.5" width="7" height="9" fill="none" stroke="currentColor" stroke-width="2.1"/><rect x="15" y="7.5" width="7" height="9" fill="none" stroke="currentColor" stroke-width="2.1"/><rect x="11" y="8.8" width="2" height="2" fill="currentColor" stroke="none"/><rect x="11" y="13.4" width="2" height="2" fill="currentColor" stroke="none"/>',
  mathbox:
    '<rect x="1.8" y="6.8" width="8.6" height="8.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6.1" cy="11.1" r="1.35" fill="currentColor" stroke="none"/><g transform="translate(17.2 12) rotate(45)"><rect x="-3.8" y="-3.8" width="7.6" height="7.6" rx="1.0" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="-1.7" cy="-1.7" r="0.85" fill="currentColor" stroke="none"/><circle cx="1.7" cy="-1.7" r="0.85" fill="currentColor" stroke="none"/><circle cx="0" cy="0" r="0.85" fill="currentColor" stroke="none"/><circle cx="-1.7" cy="1.7" r="0.85" fill="currentColor" stroke="none"/><circle cx="1.7" cy="1.7" r="0.85" fill="currentColor" stroke="none"/></g>',
};

function icon(name, model) {
  const src =
    model === "fx-991cw" && CW_ICONS[name] ? CW_ICONS[name] : ICONS[name];
  return (
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' +
    src +
    "</svg>"
  );
}

// Reference values from the fx-991EX/CW/ES/100MS generation (CODATA 2010), 47 scientific constants.
const CONSTANTS = {
  Universal: [
    ["h", "Planck constant", 6.62606957e-34],
    ["ℏ", "Reduced Planck constant", 1.054571726e-34],
    ["c₀", "Speed of light", 299792458],
    ["ε₀", "Electric constant", 8.854187817620389e-12],
    ["μ₀", "Magnetic constant", 4 * Math.PI * 1e-7],
    ["Z₀", "Impedance of vacuum", 376.73031346177],
    ["G", "Gravitational constant", 6.67384e-11],
    ["ℓₚ", "Planck length", 1.616199e-35],
    ["tₚ", "Planck time", 5.39106e-44],
  ],
  Electromagnetic: [
    ["μN", "Nuclear magneton", 5.05078353e-27],
    ["μB", "Bohr magneton", 9.27400968e-24],
    ["e", "Elementary charge", 1.602176565e-19, "qₑ"],
    ["Φ₀", "Magnetic flux quantum", 2.067833758e-15],
    ["G₀", "Conductance quantum", 7.7480917346e-5],
    ["KJ", "Josephson constant", 4.8359787e14],
    ["RK", "von Klitzing constant", 25812.8074434],
  ],
  "Atomic & nuclear": [
    ["mₚ", "Proton mass", 1.672621777e-27],
    ["mₙ", "Neutron mass", 1.674927351e-27],
    ["mₑ", "Electron mass", 9.10938291e-31],
    ["mμ", "Muon mass", 1.883531475e-28],
    ["a₀", "Bohr radius", 5.2917721092e-11],
    ["α", "Fine-structure constant", 7.2973525698e-3],
    ["rₑ", "Classical electron radius", 2.8179403267e-15],
    ["λC", "Compton wavelength", 2.4263102389e-12],
    ["γₚ", "Proton gyromagnetic ratio", 2.675222005e8],
    ["λCp", "Proton Compton wavelength", 1.32140985623e-15],
    ["λCn", "Neutron Compton wavelength", 1.3195909068e-15],
    ["R∞", "Rydberg constant", 10973731.568539],
    ["μₚ", "Proton magnetic moment", 1.410606743e-26],
    ["μₑ", "Electron magnetic moment", -9.2847643e-24],
    ["μₙ", "Neutron magnetic moment", -9.6623647e-27],
    ["μμ", "Muon magnetic moment", -4.49044807e-26],
    ["mτ", "Tau mass", 3.16747e-27],
  ],
  "Physical chemistry": [
    ["u", "Atomic mass constant", 1.660538921e-27],
    ["F", "Faraday constant", 96485.3365, "F₀"],
    ["NA", "Avogadro constant", 6.02214129e23],
    ["k", "Boltzmann constant", 1.3806488e-23, "kB"],
    ["Vm", "Molar volume at STP", 0.022413968],
    ["R", "Molar gas constant", 8.3144621],
    ["c₁", "First radiation constant", 3.74177153e-16],
    ["c₂", "Second radiation constant", 0.01438777],
    ["σ", "Stefan–Boltzmann constant", 5.670373e-8],
  ],
  "Adopted values": [
    ["g", "Standard gravity", 9.80665],
    ["atm", "Standard atmosphere", 101325],
    ["RK-90", "Conventional von Klitzing constant", 25812.807, "RK90"],
    ["KJ-90", "Conventional Josephson constant", 483597.9e9, "KJ90"],
  ],
  Other: [["t", "Celsius temperature offset", 273.15, "t₀"]],
};

const CONSTANT_VALUES = Object.fromEntries(
  Object.values(CONSTANTS)
    .flat()
    .map(([sym, , val, tok]) => [tok || sym, val]),
);

const CONVERSIONS = [
  ["in", "cm", 2.54],
  ["ft", "m", 0.3048],
  ["yd", "m", 0.9144],
  ["mile", "km", 1.609344],
  ["n mile", "m", 1852],
  ["pc", "km", 3.08567758149e13],
  ["acre", "m²", 4046.8564224],
  ["gal(US)", "L", 3.785412],
  ["gal(UK)", "L", 4.54609],
  ["oz", "g", 28.349523125],
  ["lb", "kg", 0.45359237],
  ["km/h", "m/s", 1 / 3.6],
  ["atm", "Pa", 101325],
  ["mmHg", "Pa", 133.322387415],
  ["kgf/cm²", "Pa", 98066.5],
  ["lbf/in²", "kPa", 6.894757293168],
  ["kgf·m", "J", 9.80665],
  ["cal", "J", 4.1855],
  ["hp", "kW", 0.745699871582],
  ["°C", "°F", 1.8, 32],
];

const CONVERSION_GROUPS = [
  ["Length", 0, 6],
  ["Area", 6, 7],
  ["Volume", 7, 9],
  ["Mass", 9, 11],
  ["Velocity", 11, 12],
  ["Pressure", 12, 16],
  ["Energy", 16, 18],
  ["Power", 18, 19],
  ["Temperature", 19, 20],
];

const ENG_SYMBOLS = [
  ["m", "milli", -3, "m"],
  ["μ", "micro", -6, "μ"],
  ["n", "nano", -9, "n"],
  ["p", "pico", -12, "p"],
  ["f", "femto", -15, "f"],
  ["k", "kilo", 3, "k"],
  ["M", "Mega", 6, "Μ"],
  ["G", "Giga", 9, "G"],
  ["T", "Tera", 12, "T"],
  ["P", "Peta", 15, "P"],
  ["E", "Exa", 18, "Ε"],
];

// Official CASIO fx-991ES PLUS (2nd Ed) 40 numbered Scientific Constants (Manual pp. 41–42)
const ES_CONSTANTS = [
  ["01", "mₚ", "mₚ", "proton mass"],
  ["02", "mₙ", "mₙ", "neutron mass"],
  ["03", "mₑ", "mₑ", "electron mass"],
  ["04", "mμ", "mμ", "muon mass"],
  ["05", "a₀", "a₀", "Bohr radius"],
  ["06", "h", "h", "Planck constant"],
  ["07", "μN", "μN", "nuclear magneton"],
  ["08", "μB", "μB", "Bohr magneton"],
  ["09", "ℏ", "ℏ", "reduced Planck constant"],
  ["10", "α", "α", "fine-structure constant"],
  ["11", "rₑ", "rₑ", "classical electron radius"],
  ["12", "λC", "λC", "Compton wavelength"],
  ["13", "γₚ", "γₚ", "proton gyromagnetic ratio"],
  ["14", "λCp", "λCp", "proton Compton wavelength"],
  ["15", "λCn", "λCn", "neutron Compton wavelength"],
  ["16", "R∞", "R∞", "Rydberg constant"],
  ["17", "u", "u", "atomic mass unit"],
  ["18", "μₚ", "μₚ", "proton magnetic moment"],
  ["19", "μₑ", "μₑ", "electron magnetic moment"],
  ["20", "μₙ", "μₙ", "neutron magnetic moment"],
  ["21", "μμ", "μμ", "muon magnetic moment"],
  ["22", "F", "F₀", "Faraday constant"],
  ["23", "e", "qₑ", "elementary charge"],
  ["24", "NA", "NA", "Avogadro constant"],
  ["25", "k", "kB", "Boltzmann constant"],
  ["26", "Vm", "Vm", "molar volume of ideal gas"],
  ["27", "R", "R", "molar gas constant"],
  ["28", "c₀", "c₀", "speed of light in vacuum"],
  ["29", "c₁", "c₁", "first radiation constant"],
  ["30", "c₂", "c₂", "second radiation constant"],
  ["31", "σ", "σ", "Stefan-Boltzmann constant"],
  ["32", "ε₀", "ε₀", "electric constant"],
  ["33", "μ₀", "μ₀", "magnetic constant"],
  ["34", "Φ₀", "Φ₀", "magnetic flux quantum"],
  ["35", "g", "g", "standard acceleration of gravity"],
  ["36", "G₀", "G₀", "conductance quantum"],
  ["37", "Z₀", "Z₀", "characteristic impedance of vacuum"],
  ["38", "t", "t₀", "Celsius temperature"],
  ["39", "G", "G", "Newtonian constant of gravitation"],
  ["40", "atm", "atm", "standard atmosphere"],
];

// Official CASIO fx-991ES PLUS (2nd Ed) 40 numbered Metric Conversions (Manual pp. 43–44)
const ES_CONVERSIONS = [
  ["01", "in▸cm"],
  ["02", "cm▸in"],
  ["03", "ft▸m"],
  ["04", "m▸ft"],
  ["05", "yd▸m"],
  ["06", "m▸yd"],
  ["07", "mile▸km"],
  ["08", "km▸mile"],
  ["09", "n mile▸m"],
  ["10", "m▸n mile"],
  ["11", "acre▸m²"],
  ["12", "m²▸acre"],
  ["13", "gal(US)▸L"],
  ["14", "L▸gal(US)"],
  ["15", "gal(UK)▸L"],
  ["16", "L▸gal(UK)"],
  ["17", "pc▸km"],
  ["18", "km▸pc"],
  ["19", "km/h▸m/s"],
  ["20", "m/s▸km/h"],
  ["21", "oz▸g"],
  ["22", "g▸oz"],
  ["23", "lb▸kg"],
  ["24", "kg▸lb"],
  ["25", "atm▸Pa"],
  ["26", "Pa▸atm"],
  ["27", "mmHg▸Pa"],
  ["28", "Pa▸mmHg"],
  ["29", "hp▸kW"],
  ["30", "kW▸hp"],
  ["31", "kgf/cm²▸Pa"],
  ["32", "Pa▸kgf/cm²"],
  ["33", "kgf·m▸J"],
  ["34", "J▸kgf·m"],
  ["35", "lbf/in²▸kPa"],
  ["36", "kPa▸lbf/in²"],
  ["37", "°F▸°C"],
  ["38", "°C▸°F"],
  ["39", "J▸cal"],
  ["40", "cal▸J"],
];

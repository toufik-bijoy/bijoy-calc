"use strict";
const $ = (s) => document.querySelector(s);
const expr = $("#expression"),
  display = $("#answer"),
  cwBanner = $("#cw-banner"),
  dialog = $("#dialog"),
  modalBody = $("#dialog-body");
const defaultPageTitle = document.title;
const scalarNames = ["A", "B", "C", "D", "E", "F", "x", "y", "z", "M"];
const VALID_MODELS = ["fx-991ex", "fx-991cw", "fx-991es-plus", "fx-100ms"];

const baseSettings = {
  angle: "DEG",
  format: "Norm",
  norm: 1,
  digits: 3,
  output: "Math / exact",
  polar: false,
  engineering: false,
  mixed: false,
  groupDigits: false,
  decimalComma: false,
  equationComplex: true,
  tableFunctions: 2,
  sheetAuto: true,
  sheetFormula: true,
  smallFont: false,
  contrast: 3,
  qrVersion: 11,
  autoPowerOff: 10,
};

const initial = () => ({
  mode: 0,
  model: "fx-991ex",
  theme: "black-white",
  settings: { ...baseSettings },
  vars: Object.fromEntries(scalarNames.map((k) => [k, 0])),
  userFuncs: { f: "", g: "" },
  ans: 0,
  history: [],
  books: {},
  base: 10,
});

let state = initial(),
  storageOK = true;
try {
  const raw = localStorage.getItem("opencalc-workbench-v1");
  if (raw) {
    const loaded = JSON.parse(raw, math.reviver);
    state = {
      ...state,
      ...loaded,
      model: state.model,
      theme: state.theme,
      mode: loaded.model && loaded.model !== state.model ? state.mode : loaded.mode ?? state.mode,
      settings: { ...baseSettings, ...loaded.settings },
      vars: { ...state.vars, ...loaded.vars },
      userFuncs: { ...state.userFuncs, ...loaded.userFuncs },
    };
  }
} catch {
  storageOK = false;
}

let latch = "",
  power = true,
  done = false,
  lastValue = state.ans,
  shown = "0",
  forcedDecimal = false,
  mixed = state.settings.mixed,
  engPower = null,
  historyPos = -1,
  exInputBase = null,
  pendingSegments = [],
  undoStack = [],
  redoStack = [],
  currentPanel = "",
  modeMenu = false,
  auxiliary = "",
  sequenceSource = "",
  factMode = false,
  overwrite = false,
  lastCoordKind = "",
  msShowImag = false,
  solarOverride = null,
  solarCovered = false,
  shiftHeld = false,
  cwSolverActive = false,
  cwStatCalcLabel = "",
  cwEngMode = false,
  stackedComplex = false,
  solveTimer = null,
  diagnosticShortcut = null;

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let lcdAnimations = [];
let qrLibrary;

function triggerLcdComputeAnim(kind = "eval") {
  clearLcdComputeAnim();
  if (reduceMotion.matches || !display.animate) return;
  const fade = (node, opacity, duration) =>
    node.animate([{ opacity }, { opacity: 1 }], { duration, easing: "ease-out" });
  if (kind === "eval") {
    lcdAnimations.push(fade($("#notation"), 0.8, 110), fade(expr, 0.8, 110));
  }
  lcdAnimations.push(fade(display, 0.72, 140));
}

function clearLcdComputeAnim() {
  for (const animation of lcdAnimations) animation.cancel();
  lcdAnimations = [];
}

function save() {
  try {
    localStorage.setItem(
      "opencalc-workbench-v1",
      JSON.stringify(state, math.replacer),
    );
  } catch {
    storageOK = false;
  }
}

function el(tag, parent, text = "", cls = "") {
  const e = document.createElement(tag);
  if (tag === "button") e.type = "button";
  if (tag === "input" || tag === "textarea") e.inputMode = "none";
  if (cls) e.className = cls;
  if (text !== "") e.textContent = text;
  if (parent) parent.append(e);
  return e;
}

function btn(parent, label, handler, cls = "action") {
  const b = el("button", parent, label, cls);
  b.type = "button";
  b.onclick = () => {
    try {
      handler();
    } catch (e) {
      showError(e);
    }
  };
  return b;
}

function field(parent, label, value = "", area = false) {
  const l = el("label", parent, "", "field");
  el("span", l, label);
  const f = el(area ? "textarea" : "input", l);
  f.value = value;
  f.spellcheck = false;
  f.autocomplete = "off";
  return f;
}

function select(parent, label, options, value) {
  const l = el("label", parent, "", "field");
  el("span", l, label);
  const s = el("select", l);
  options.forEach((v) => {
    const o = el("option", s, v);
    o.value = v;
  });
  s.value = value;
  s.hidden = true;
  const trigger = btn(
    l,
    s.value,
    () => Screen.pick(s, trigger, label),
    "lcd-select",
  );
  trigger.setAttribute("aria-label", label);
  trigger.setAttribute("aria-haspopup", "listbox");
  s.addEventListener("change", () => (trigger.textContent = s.value));
  return s;
}

function openPanel(title) {
  delete dialog.dataset.panel;
  delete dialog.dataset.submenu;
  currentPanel = title;
  modeMenu = false;
  $("#dialog-title").textContent = title;
  modalBody.replaceChildren();
  Screen.reset();
  dialog.setAttribute("open", "");
  expr.inert = true;
  modalBody.scrollTop = 0;
  Screen.aim();
  dialog.scrollTop = 0;
  indicators();
  syncAnswerOverflow();
  return modalBody;
}

function close() {
  clearTimeout(solveTimer);
  solveTimer = null;
  diagnosticShortcut = null;
  dialog.removeAttribute("open");
  delete dialog.dataset.panel;
  delete dialog.dataset.submenu;
  expr.inert = false;
  Screen.reset();
  currentPanel = "";
  modeMenu = false;
  lcdNavArrows = "";
  lcdForceComplex = false;
  indicators();
  requestAnimationFrame(syncAnswerOverflow);
}

function ctx() {
  const statBook = state.books[5];
  const statRes = statBook?.results;
  const statNorm =
    statRes && statRes["population σx"]
      ? { mean: statRes["mean x"], sigma: statRes["population σx"] }
      : null;
  const statReg =
    statRes && statBook?.model
      ? ModeTools.statPredictors(statBook.model, statRes)
      : null;
  return {
    vectorMode: state.mode === 4,
    model: state.model,
    angle: state.settings.angle,
    ...state.settings,
    complex: state.mode === 1 || state.mode === 3,
    base: state.mode === 2 ? state.base : 10,
    integer: state.mode === 2,
    statNorm,
    statReg,
    userFuncs: state.userFuncs,
    vars: { ...state.vars, Ans: state.ans },
  };
}

function isExBaseMode() {
  return state.model === "fx-991ex" && state.mode === 2;
}

function formatClassWizBase(value, base) {
  if (base === 2) {
    const bits = (value >>> 0).toString(2).padStart(32, "0");
    return bits.match(/.{16}/g)
      .map((row) => row.match(/.{4}/g).join(" "))
      .join("\n");
  }
  if (base === 8 || base === 16) {
    const digits = base === 8 ? 11 : 8;
    return (value >>> 0).toString(base).toUpperCase().padStart(digits, "0");
  }
  return String(value | 0);
}

function writeClassWizBase(value) {
  const text = formatClassWizBase(value, state.base);
  writeScreen(text, false);
  if (state.base === 2) display.classList.add("cw-base-bin");
  return text;
}

function restoreExInputBase() {
  if (!isExBaseMode() || exInputBase === null) return;
  state.base = exInputBase;
  exInputBase = null;
  save();
}

function fmt(v) {
  return Calc.format(v, state.settings);
}

// ==========================================================================
// STUDIO MODEL & EDITION DROPDOWN BAR (991EX / 991CW / 991ES+ / 100MS)
// ==========================================================================

function activeModelSpec() {
  return (
    CALCULATOR_MODELS.find((m) => m.id === state.model) || CALCULATOR_MODELS[0]
  );
}

function isFirstEditionES() {
  return state.model === "fx-991es-plus" && state.theme === "classic";
}

function closeDropdowns() {
  for (const id of ["model", "color"]) {
    const trig = $("#" + id + "-trigger");
    const menu = $("#" + id + "-menu");
    if (trig) trig.setAttribute("aria-expanded", "false");
    if (menu) menu.hidden = true;
  }
}

function syncHardwareChrome() {
  const metaColor =
    state.theme === "blue"
      ? "#0d1828"
      : state.theme === "pink"
        ? "#1b1017"
        : state.theme === "classic"
          ? "#0f141b"
          : "#0c1018";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", metaColor);
  const spec = activeModelSpec();
  document.body.dataset.model = state.model;
  document.body.dataset.theme = state.theme;
  document.title =
    state.model === "fx-991ex" ? defaultPageTitle : defaultPageTitle + " — " + spec.name;
  $("#device").setAttribute("aria-label", spec.name + " scientific calculator");
  $("#brand-text").textContent = spec.brand;

  const isMS = state.model === "fx-100ms";
  const isES = state.model === "fx-991es-plus";
  const isClassicMS = isMS && state.theme === "classic";
  const isClassicES = isFirstEditionES();
  const modelText = $("#model-text");
  const topSeries = $("#series-text");
  const underSeries = $("#under-lcd-series");
  const solarWrap = $("#solar-wrap");
  const edCaption = $("#edition-caption");
  const msRight = $("#ms-header-right");
  const msSciTag = $("#ms-sci-tag");
  const msModelRight = $("#ms-model-right");
  const msCenter = $("#ms-center-series");
  const msSvpam = $("#ms-svpam-text");
  const ms2nd = $("#ms-2nd-tag");

  if (isMS) {
    modelText.hidden = true;
    topSeries.hidden = true;
    underSeries.hidden = true;
    solarWrap.hidden = true;
    edCaption.hidden = true;
    msRight.hidden = false;
    msModelRight.textContent = spec.model;
    msSciTag.hidden = !isClassicMS;
    msCenter.hidden = false;
    msSvpam.textContent = spec.series;
    ms2nd.hidden = isClassicMS;
  } else {
    modelText.hidden = false;
    modelText.textContent = spec.model;
    msRight.hidden = true;
    msCenter.hidden = true;
    solarWrap.hidden = false;
    if (isES) {
      edCaption.textContent = isClassicES ? "TWO WAY POWER" : "2nd edition";
      edCaption.hidden = false;
    } else {
      edCaption.hidden = true;
    }
    if (spec.seriesPos === "under-lcd") {
      topSeries.hidden = true;
      underSeries.textContent = spec.series;
      underSeries.hidden = false;
    } else {
      topSeries.textContent = spec.series;
      topSeries.hidden = false;
      underSeries.hidden = true;
    }
  }

  if (typeof syncBacksideTrigger === "function") syncBacksideTrigger();
}

function setTheme(themeId) {
  const spec = activeModelSpec();
  const valid = spec.colors.some((c) => c.id === themeId);
  if (!valid) themeId = "black-white";
  state.theme = themeId;
  syncHardwareChrome();
  if (state.model === "fx-100ms" || state.model === "fx-991es-plus")
    buildKeys();
  buildStudioDropdowns();
  indicators();
  save();
}

function renderModel() {
  syncHardwareChrome();
  buildKeys();
  buildStudioDropdowns();
}

function switchModel(modelId) {
  if (!VALID_MODELS.includes(modelId)) modelId = "fx-991ex";
  state.model = modelId;
  exInputBase = null;
  state.theme = "black-white";
  state.mode = 0;
  state.ans = 0;
  state.history = [];
  lastValue = 0;
  done = false;
  forcedDecimal = false;
  engPower = null;
  factMode = false;
  lastCoordKind = "";
  auxiliary = "";
  historyPos = -1;
  pendingSegments = [];
  sequenceSource = "";
  undoStack = [];
  redoStack = [];
  cwSolverActive = false;
  cwStatCalcLabel = "";
  cwEngMode = false;
  stackedComplex = false;
  if (modelId === "fx-991cw") state.userFuncs = { f: "", g: "" };
  expr.value = "";
  latch = "";
  msShowImag = false;
  clearLcdComputeAnim();
  close();
  renderModel();
  setCaret(0, 0, false);
  writeScreen(modelId === "fx-100ms" ? "0" : "", false);
  indicators();
  refreshCwIdle();
  save();
}

function swatchMiniHTML(modelId, col) {
  const lcdStyle =
    modelId === "fx-100ms" && col.id === "classic"
      ? ' style="background:#c7d19d"'
      : "";
  return (
    '<span class="swatch-mini' +
    (modelId === "fx-991cw" ? " round-keys" : "") +
    '" style="--sw-rim:' +
    col.rim +
    ";--sw-body:" +
    col.body +
    ";--sw-keys:" +
    col.keys +
    ";--sw-accent:" +
    col.accent +
    '" aria-hidden="true">' +
    '<span class="swatch-mini-body"><span class="swatch-mini-lcd"' +
    lcdStyle +
    '></span>' +
    '<span class="swatch-mini-keys"><span></span><span></span><span></span><span></span><span></span><span></span></span></span></span>'
  );
}

function buildStudioDropdowns() {
  const modelTrig = $("#model-trigger");
  const modelMenu = $("#model-menu");
  const colorTrig = $("#color-trigger");
  const colorMenu = $("#color-menu");
  if (!modelTrig || !modelMenu || !colorTrig || !colorMenu) return;

  const curModel = activeModelSpec();
  const curColor =
    curModel.colors.find((c) => c.id === state.theme) || curModel.colors[0];

  modelTrig.innerHTML =
    swatchMiniHTML(curModel.id, curColor) +
    "<span>" +
    curModel.name +
    '</span><span class="dd-chevron" aria-hidden="true">▾</span>';
  colorTrig.innerHTML =
    swatchMiniHTML(curModel.id, curColor) +
    "<span>" +
    curColor.short +
    '</span><span class="dd-chevron" aria-hidden="true">▾</span>';

  modelMenu.replaceChildren();
  CALCULATOR_MODELS.forEach((m) => {
    const col = m.colors.find((c) => c.id === state.theme) || m.colors[0];
    const selected = m.id === curModel.id;
    const b = el("button", modelMenu, "", "dd-option");
    b.type = "button";
    b.dataset.model = m.id;
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(selected));
    b.innerHTML =
      swatchMiniHTML(m.id, col) +
      '<span class="dd-opt-text"><strong>' +
      m.name +
      "</strong><small>" +
      m.subtitle +
      "</small></span>" +
      (selected ? '<span class="dd-check" aria-hidden="true">✓</span>' : "");
    b.onclick = () => {
      closeDropdowns();
      switchModel(m.id);
    };
  });

  colorMenu.replaceChildren();
  curModel.colors.forEach((c) => {
    const selected = c.id === curColor.id;
    const b = el("button", colorMenu, "", "dd-option");
    b.type = "button";
    b.dataset.theme = c.id;
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(selected));
    b.innerHTML =
      swatchMiniHTML(curModel.id, c) +
      '<span class="dd-opt-text"><strong>' +
      c.short +
      "</strong><small>" +
      c.caption +
      "</small></span>" +
      (selected ? '<span class="dd-check" aria-hidden="true">✓</span>' : "");
    b.onclick = () => {
      closeDropdowns();
      setTheme(c.id);
    };
  });
}

function initStudioDropdownEvents() {
  for (const id of ["model", "color"]) {
    const trig = $("#" + id + "-trigger");
    const menu = $("#" + id + "-menu");
    if (!trig || !menu) continue;
    trig.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasOpen = !menu.hidden;
      closeDropdowns();
      if (!wasOpen) {
        menu.hidden = false;
        trig.setAttribute("aria-expanded", "true");
        const active =
          menu.querySelector('[aria-selected="true"]') ||
          menu.querySelector("button");
        active?.focus({ preventScroll: true });
      }
    });
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".studio-dd")) closeDropdowns();
  });
  document.addEventListener("keydown", (e) => {
    const openMenu = !$("#model-menu")?.hidden
      ? $("#model-menu")
      : !$("#color-menu")?.hidden
        ? $("#color-menu")
        : null;
    if (!openMenu) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      const trigId = openMenu.id === "model-menu" ? "#model-trigger" : "#color-trigger";
      closeDropdowns();
      $(trigId)?.focus({ preventScroll: true });
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopImmediatePropagation();
      const opts = [...openMenu.querySelectorAll("button")];
      if (!opts.length) return;
      const cur = opts.indexOf(document.activeElement);
      const next =
        cur < 0
          ? 0
          : (cur + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts[next].focus({ preventScroll: true });
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      if (openMenu.contains(document.activeElement)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        document.activeElement.click();
      }
    }
  });
}

// ==========================================================================
// DAY/NIGHT SOLAR POWER SENSOR (ACTIVE 6:00–18:00 · HOVER TO COVER · CLICK TO TOGGLE)
// ==========================================================================

const SOLAR_SUN_SVG =
  '<svg class="sun-svg" viewBox="0 0 16 16" aria-hidden="true">' +
  '<circle cx="8" cy="8" r="3" fill="currentColor"/>' +
  '<path d="M8 1.2v2.1M8 12.7v2.1M1.2 8h2.1M12.7 8h2.1M3.2 3.2l1.5 1.5M11.3 11.3l1.5 1.5M12.8 3.2l-1.5 1.5M4.7 11.3l-1.5 1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
  "</svg>";

const MATHIO_ICON_SVG =
  '<svg class="mathio-svg" viewBox="0 0 24 14" aria-hidden="true">' +
  '<path d="M1.2 8.2L3.4 7.4L5.6 12.4L9 2.2H18.4" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<rect x="10.4" y="4.8" width="5.8" height="6.6" fill="none" stroke="currentColor" stroke-width="1.45"/>' +
  '<path d="M16.2 9.4L21.8 3.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
  "</svg>";

let lcdNavArrows = "";
let lcdForceComplex = false;

function isNaturalDaytime() {
  const h = new Date().getHours();
  return h >= 6 && h < 18;
}

function isSolarActive() {
  if (!power || state.model === "fx-100ms" || solarCovered) return false;
  if (solarOverride !== null) return solarOverride;
  return isNaturalDaytime();
}

function initSolarSensor() {
  const panel = $(".solar");
  if (!panel) return;
  panel.addEventListener("pointerenter", () => {
    solarCovered = true;
    indicators();
  });
  panel.addEventListener("pointerleave", () => {
    solarCovered = false;
    indicators();
  });
  panel.addEventListener("pointercancel", () => {
    solarCovered = false;
    indicators();
  });
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    const currentlyOn =
      solarOverride !== null ? solarOverride : isNaturalDaytime();
    solarOverride = !currentlyOn;
    solarCovered = false;
    indicators();
  });
  setInterval(() => {
    if (solarOverride === null) indicators();
  }, 60000);
}

// ==========================================================================
// LCD DISPLAY & LIVE NATURAL TEXTBOOK / S-V.P.A.M. RENDERING
// ==========================================================================

function isMathLive() {
  return (
    power &&
    state.model !== "fx-100ms" &&
    state.settings.output.startsWith("Math") &&
    state.mode !== 2
  );
}

function isBaseLive() {
  return (
    power &&
    (state.model === "fx-991ex" || state.model === "fx-991es-plus") &&
    state.mode === 2
  );
}

let caretScrollFrame = 0;

function queueCaretScroll() {
  if (!caretScrollFrame) caretScrollFrame = requestAnimationFrame(scrollNotationCaret);
}

function sizeBracketCaret(marker) {
  if (!marker?.classList?.contains("c-caret-bar")) return;
  const anchor = marker.parentElement;
  marker.style.removeProperty("height");
  marker.style.removeProperty("bottom");
  if (!anchor || anchor.classList.contains("overwrite")) return;

  function adjacentBracket(node, edge) {
    let cur = node;
    while (cur) {
      if (cur.classList.contains("c-paren")) {
        return getComputedStyle(cur, "::before").content === "none" ? null : cur;
      }
      if (
        cur.classList.contains("c-paren-wrap") ||
        cur.classList.contains("c-group") ||
        cur.classList.contains("c-call") ||
        cur.classList.contains("c-sub-wrap") ||
        cur.classList.contains("c-sup-wrap")
      ) {
        cur = cur[edge];
        continue;
      }
      return null;
    }
    return null;
  }

  const bracket =
    adjacentBracket(anchor.previousElementSibling, "lastElementChild") ||
    adjacentBracket(anchor.nextElementSibling, "firstElementChild");
  if (!bracket) return;
  const bounds = bracket.getBoundingClientRect();
  if (!bounds.height) return;
  marker.style.height = bounds.height + "px";
  marker.style.bottom = anchor.getBoundingClientRect().bottom - bounds.bottom + "px";
}

function scrollNotationCaret() {
  caretScrollFrame = 0;
  const notation = $("#notation");
  const marker = notation.querySelector(".c-caret-bar, .c-slot-bar");
  if (!marker || dialog.open) return;
  sizeBracketCaret(marker);
  const caret = marker.getBoundingClientRect();
  const area = notation.getBoundingClientRect();
  let left = 0;
  let top = 0;
  if (caret.right > area.right - 6) left = caret.right - area.right + 22;
  else if (caret.left < area.left + 6) left = caret.left - area.left - 22;
  if (caret.bottom > area.bottom - 4) top = caret.bottom - area.bottom + 10;
  else if (caret.top < area.top + 4) top = caret.top - area.top - 10;
  if (left || top) notation.scrollBy(left, top);
}

function renderNotation() {
  const n = $("#notation"),
    lcd = $("#lcd");
  n.replaceChildren();
  lcd.classList.remove("typeset-edit", "math-live", "base-live");
  const baseLive = isBaseLive();
  if (!isMathLive() && !baseLive) return;
  lcd.classList.add("math-live");
  if (baseLive) lcd.classList.add("base-live");
  const showCaret = !done && !dialog.open;
  if (done && !expr.value.trim()) return;
  try {
    const start = expr.selectionStart ?? expr.value.length;
    const end = expr.selectionEnd ?? start;
    n.append(
      typeset(expr.value, baseLive ? state.base : 10, {
        showCaret,
        overwrite,
        flat: baseLive,
        caretStart: start,
        caretEnd: end,
      }),
    );
    lcd.classList.toggle("typeset-edit", !done);
    if (showCaret) {
      sizeBracketCaret(n.querySelector(".c-caret-bar"));
      queueCaretScroll();
    }
  } catch {}
}

function initNotationClick() {
  // Real Casio scientific calculators do not have touchscreens — LCD touch/click is intentionally disabled.
}

function renderMSSciNode(str) {
  const m = /^([−-]?[\d .,]+)(?:e|×10\^)([−+-]?\d+)$/.exec(str.trim());
  if (!m) return null;
  const mant = m[1].replace("-", "−");
  const rawExp = parseInt(m[2].replace("−", "-"), 10);
  if (!Number.isFinite(rawExp)) return null;
  const sign = rawExp < 0 ? "−" : "";
  const digits = String(Math.abs(rawExp)).padStart(2, "0");
  const wrap = document.createElement("span");
  wrap.className = "ms-sci";
  wrap.append(document.createTextNode(mant));
  const x10 = document.createElement("span");
  x10.className = "ms-sci-x10";
  x10.textContent = "×10";
  const expEl = document.createElement("span");
  expEl.className = "ms-sci-exp";
  expEl.textContent = sign + digits;
  wrap.append(x10, expEl);
  return wrap;
}

let ansMoreL = null;
let ansMoreR = null;
function ensureAnswerOverflowBadges() {
  if (ansMoreL && ansMoreR) return;
  const lcdEl = $("#lcd");
  if (!lcdEl) return;
  ansMoreL = el("span", lcdEl, "◂", "ans-more ans-more-l");
  ansMoreL.setAttribute("aria-hidden", "true");
  ansMoreL.hidden = true;
  ansMoreR = el("span", lcdEl, "▸", "ans-more ans-more-r");
  ansMoreR.setAttribute("aria-hidden", "true");
  ansMoreR.hidden = true;
  display.addEventListener("scroll", syncAnswerOverflow, { passive: true });
}
function syncAnswerOverflow() {
  ensureAnswerOverflowBadges();
  if (!ansMoreL || !ansMoreR) return;
  const hide =
    dialog.open ||
    !shown ||
    !display.textContent.trim() ||
    display.classList.contains("es-base-bin") ||
    display.classList.contains("cw-base-bin") ||
    display.classList.contains("ms-base-bin") ||
    display.classList.contains("cw-hint");
  if (hide) {
    ansMoreL.hidden = true;
    ansMoreR.hidden = true;
    return;
  }
  const maxScroll = Math.max(0, display.scrollWidth - display.clientWidth);
  if (maxScroll <= 3) {
    ansMoreL.hidden = true;
    ansMoreR.hidden = true;
    return;
  }
  ansMoreL.hidden = display.scrollLeft <= 2;
  ansMoreR.hidden = maxScroll - display.scrollLeft <= 2;
}

function writeScreen(text, allowMath = true, answerBase = state.base) {
  shown = String(text);
  display.classList.toggle(
    "base-bin",
    state.mode === 2 && answerBase === 2 && /^[01][01 \n]*(?: b)?$/.test(shown),
  );
  display.classList.remove("cw-hint", "cw-base-bin", "es-base-bin", "ms-base-bin");
  display.replaceChildren();
  display.scrollLeft = 0;
  if (state.model === "fx-100ms") {
    const sciNode = allowMath ? renderMSSciNode(shown) : null;
    if (sciNode) {
      display.append(sciNode);
      display.setAttribute("aria-label", shown);
    } else {
      display.textContent = shown;
      display.removeAttribute("aria-label");
    }
    display.classList.toggle("long", shown.length > 14);
    display.title = shown;
    renderNotation();
    requestAnimationFrame(syncAnswerOverflow);
    return;
  }
  const isMathO = state.settings.output.startsWith("Math");
  const mathNode = allowMath ? typesetAnswer(shown, isMathO) : null;
  if (mathNode) {
    display.append(mathNode);
    display.setAttribute("aria-label", shown);
  } else {
    display.textContent = shown;
    display.removeAttribute("aria-label");
  }
  display.classList.toggle("long", shown.length > 15);
  display.title = shown;
  renderNotation();
  requestAnimationFrame(syncAnswerOverflow);
}

function message(s) {
  writeScreen(s, false);
  if (String(s).includes("\n")) display.classList.add("cw-hint");
  auxiliary = s;
  indicators();
}

let errorAudioCtx = null;
let lastErrorToneAt = 0;

function playErrorSound() {
  const nowMs = Date.now();
  if (nowMs - lastErrorToneAt < 95) return;
  lastErrorToneAt = nowMs;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!errorAudioCtx) errorAudioCtx = new AudioCtor();
    if (errorAudioCtx.state === "suspended") errorAudioCtx.resume().catch(() => {});
    const t = errorAudioCtx.currentTime;
    const osc = errorAudioCtx.createOscillator();
    const gain = errorAudioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.075);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.095, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(gain);
    gain.connect(errorAudioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  } catch {}
}

function casioErrorName(e) {
  return Calc.classifyError(e);
}

function updateCwBanner() {
  if (!cwBanner) return;
  const showCwBase =
    state.model === "fx-991cw" && state.mode === 2 && !dialog.open && power;
  const showExBase =
    state.model === "fx-991ex" && state.mode === 2 && !dialog.open && power;
  const showEsBase =
    state.model === "fx-991es-plus" && state.mode === 2 && !dialog.open && power;
  cwBanner.hidden = !showCwBase && !showExBase && !showEsBase;
  cwBanner.classList.toggle("ex-base-banner", showExBase);
  cwBanner.classList.toggle("es-base-banner", showEsBase);
  if (showCwBase) {
    const labels = {
      10: "[Decimal]",
      16: "[Hexadecimal]",
      2: "[Binary]",
      8: "[Octal]",
    };
    cwBanner.textContent = labels[state.base] || "[Decimal]";
  } else if (showExBase) {
    const labels = {
      10: "[Dec]",
      16: "[Hex]",
      2: "[Bin]",
      8: "[Oct]",
    };
    cwBanner.textContent = labels[state.base] || "[Dec]";
  } else if (showEsBase) {
    const labels = {
      10: "Dec",
      16: "Hex",
      2: "Bin",
      8: "Oct",
    };
    cwBanner.textContent = labels[state.base] || "Dec";
  }
}

function refreshCwIdle() {
  updateCwBanner();
  if (state.model !== "fx-991cw" || dialog.open || !power) return;
  if (expr.value || done) return;
  let hint = "";
  if (state.mode === 2) {
    hint = "Press [FORMAT]\nto change format.";
  } else if (state.mode === 3) {
    const hasMat = ["MatA", "MatB", "MatC", "MatD"].some((k) => state.vars[k]);
    if (!hasMat) hint = "Press [TOOLS]\nto define Matrix.";
  } else if (state.mode === 4) {
    const hasVct = ["VctA", "VctB", "VctC", "VctD"].some((k) => state.vars[k]);
    if (!hasVct) hint = "Press [TOOLS]\nto define Vector.";
  } else if (state.mode === 5) {
    hint = "Statistics\n" + (cwStatCalcLabel || "1-Variable");
  }
  if (hint) {
    shown = hint;
    display.replaceChildren();
    display.classList.remove("long", "cw-base-bin");
    display.classList.add("cw-hint");
    display.textContent = hint;
    display.title = hint;
  }
}

function showCwStatIdle(label) {
  cwStatCalcLabel = label || "1-Variable";
  clearEntry();
  refreshCwIdle();
}

function showError(e) {
  let code = casioErrorName(e);
  if ((state.model === "fx-991cw" || state.model === "fx-991ex") && code === "Can't Solve") {
    code = "Cannot Solve";
  }
  playErrorSound();
  const isCw = state.model === "fx-991cw";

  if (dialog.open) {
    Screen.overlay(
      code,
      (p, back) => {
        dialog.dataset.panel = "error";
        if (isCw) {
          const box = el("div", p, "", "cw-error-box");
          el("div", box, code, "cw-error-title");
          el("div", box, "!", "cw-error-icon");
          btn(box, "Back", back, "cw-error-back");
          Screen.handler = (id, mod, _t, origRawId) => {
            if (id === "on" || id === "menu" || (mod === "shift" && id === "ac"))
              return false;
            if (
              id === "ac" ||
              id === "left" ||
              id === "right" ||
              id === "equals" ||
              origRawId === "cw_back"
            ) {
              back();
              return true;
            }
            playErrorSound();
            return true;
          };
          return;
        }
        const box = el("div", p, "", "casio-error");
        el("div", box, code, "casio-error-title");
        const acts = el("div", box, "", "casio-error-actions");
        btn(acts, "[AC]   :Cancel", back, "casio-error-btn");
        Screen.handler = (id, mod) => {
          if (id === "on" || id === "menu" || (mod === "shift" && id === "ac"))
            return false;
          if (id === "ac" || id === "left" || id === "right" || id === "equals") {
            back();
            return true;
          }
          playErrorSound();
          return true;
        };
      },
      "error",
    );
    return;
  }

  const errPos = Number.isInteger(e?.pos)
    ? Math.max(0, Math.min(expr.value.length, e.pos))
    : null;
  const gotoError = (dir = "left") => {
    close();
    auxiliary = "";
    done = false;
    engPower = null;
    factMode = false;
    lastCoordKind = "";
    writeScreen("", false);
    const slotIdx = expr.value.indexOf("□");
    if (slotIdx >= 0) {
      setCaret(slotIdx, slotIdx + 1);
    } else if (errPos !== null) {
      setCaret(errPos);
    } else if (dir === "right") {
      setCaret(0);
    } else {
      setCaret(expr.value.length);
    }
    indicators();
    refreshCwIdle();
  };

  const cancelError = () => {
    close();
    clearEntry();
  };

  const p = openPanel(code);
  dialog.dataset.panel = "error";
  if (isCw) {
    const box = el("div", p, "", "cw-error-box");
    el("div", box, code, "cw-error-title");
    el("div", box, "!", "cw-error-icon");
    btn(box, "Back", () => gotoError("left"), "cw-error-back");
    Screen.handler = (id, mod, _t, origRawId) => {
      if (id === "on" || id === "menu" || (mod === "shift" && id === "ac"))
        return false;
      if (
        id === "ac" ||
        id === "equals" ||
        id === "left" ||
        id === "right" ||
        origRawId === "cw_back"
      ) {
        gotoError(id === "right" ? "right" : "left");
        return true;
      }
      playErrorSound();
      return true;
    };
    return;
  }
  const box = el("div", p, "", "casio-error");
  el("div", box, code, "casio-error-title");
  const acts = el("div", box, "", "casio-error-actions");
  if (state.model === "fx-991ex" && (code === "Cannot Solve" || code === "Stack ERROR")) {
    acts.classList.add("casio-error-keyguide");
    el("span", acts, "[AC]");
    el("span", acts, ":Cancel");
    el("span", acts, "[◀][▶]");
    el("span", acts, ":Goto");
  } else {
    btn(
      acts,
      state.model === "fx-100ms" ? "[AC]:Cancel" : "[AC]   :Cancel",
      cancelError,
      "casio-error-btn",
    );
    btn(
      acts,
      state.model === "fx-100ms" ? "[◀][▶]:Goto" : "[◀][▶] :Goto",
      () => gotoError("left"),
      "casio-error-btn",
    );
  }
  Screen.handler = (id, mod) => {
    if (id === "on" || id === "menu" || (mod === "shift" && id === "ac"))
      return false;
    if (id === "ac") {
      cancelError();
      return true;
    }
    if (id === "left" || id === "right") {
      gotoError(id);
      return true;
    }
    playErrorSound();
    return true;
  };
}

function indicators() {
  const bar = $("#indicators");
  bar.replaceChildren();
  const isMS = state.model === "fx-100ms";
  const isES = state.model === "fx-991es-plus";
  const units = { DEG: "D", RAD: "R", GRA: "G" };
  const put = (slot, label, boxed = false) => {
    const e = el("span", bar, label, "ind " + slot + (boxed ? " boxed" : ""));
    return e;
  };

  const hideMenuStatus =
    (state.model === "fx-991ex" || isES) &&
    dialog.open &&
    (dialog.dataset.panel === "lcdmenu" ||
      dialog.dataset.panel === "recall" ||
      dialog.dataset.panel === "defineprompt");

  if (latch === "shift" || (shiftHeld && !dialog.open)) put("slot-s", "S", true);
  if (latch === "alpha") put("slot-a", "A", true);
  if (!hideMenuStatus && state.vars.M !== 0) put("slot-m", "M", false);
  if (latch === "sto") put("slot-sto", "STO", !isES);
  if (latch === "rcl") put("slot-sto", "RCL", false);

  const isBannerBase =
    (state.model === "fx-991cw" || state.model === "fx-991ex" || isES) &&
    state.mode === 2;
  const hideMathIcon =
    hideMenuStatus ||
    isBannerBase ||
    (state.model === "fx-991ex" &&
      ((dialog.open && dialog.dataset.panel === "matview") ||
        state.mode === 5 ||
        state.mode === 6)) ||
    (isES && [2, 3, 4, 5].includes(state.mode));

  if (isMS) {
    if (state.mode === 5) {
      const m = state.books[5]?.model || "One variable";
      put("slot-math", m === "One variable" ? "SD" : "REG", false);
    } else if (state.mode === 9) {
      put("slot-math", "EQN", false);
    }
  } else if (
    !hideMathIcon &&
    [0, 1, 3, 4, 5, 8, 9, 10, 11].includes(state.mode) &&
    state.settings.output.startsWith("Math")
  ) {
    if (isES) {
      put("slot-math", "Math", false);
    } else {
      const mEl = el("span", bar, "", "ind slot-math");
      mEl.innerHTML = MATHIO_ICON_SVG;
    }
  }

  if (!isBannerBase && !hideMenuStatus) put("slot-ang", units[state.settings.angle], true);

  if (!isBannerBase && !hideMenuStatus && state.settings.format !== "Norm") {
    put("slot-fmt", state.settings.format.toUpperCase(), !isMS && !isES);
  }
  if (!isBannerBase && !hideMenuStatus && state.settings.engineering) put("slot-eng", "E", false);
  if (isES && !hideMenuStatus) {
    if (state.mode === 1 || lcdForceComplex) put("slot-cplx", "CMPLX", false);
    else if (state.mode === 3) put("slot-cplx", "MAT", false);
    else if (state.mode === 4) put("slot-cplx", "VCT", false);
    else if (state.mode === 5) put("slot-cplx", "STAT", false);
  } else if (!hideMenuStatus && (state.mode === 1 || lcdForceComplex)) {
    put(
      "slot-cplx",
      isMS ? "CMPLX" : state.mode === 1 && state.settings.polar ? "∠" : "i",
      false,
    );
  }
  if (state.mode === 2 && !isBannerBase && !hideMenuStatus) {
    put(
      "slot-base",
      { 2: "BIN", 8: "OCT", 10: "DEC", 16: "HEX" }[state.base],
      true,
    );
  }
  if (overwrite) put("slot-ins", "INS", false);
  if (dialog.open && lcdNavArrows) {
    put("slot-up", lcdNavArrows, false);
  } else if (!dialog.open && cwEngMode && state.model === "fx-991cw") {
    put("slot-up", "◀▶", false);
  } else if (!dialog.open && (done || !expr.value)) {
    const history = replayableHistory();
    const up = historyPos < history.length - 1;
    const down = historyPos > 0;
    if (up || down) put("slot-up", (up ? "▲" : "") + (down ? "▼" : ""));
  }

  if (pendingSegments.length) {
    put("slot-disp", isES ? "Disp" : "▸", false);
  } else if (
    isMS &&
    state.mode === 1 &&
    done &&
    math.isComplex(lastValue) &&
    lastValue.im !== 0
  ) {
    put("slot-disp", "R⇔I", false);
  }

  const solarOn = isSolarActive();
  const diagnosticPower = dialog.open && $("#diagnostic-power-source");
  if (diagnosticPower) diagnosticPower.textContent = solarOn ? "Solar active" : "Battery active";
  if (solarOn) {
    const sun = el("span", bar, "", "ind slot-sun");
    sun.innerHTML = SOLAR_SUN_SVG;
    sun.title = "Solar power active";
  }
  const solarEl = $(".solar");
  if (solarEl) {
    solarEl.classList.toggle("solar-lit", solarOn);
    solarEl.classList.toggle("solar-covered", solarCovered);
    solarEl.setAttribute("aria-pressed", String(solarOn));
    const modeTag =
      solarOverride === null
        ? isNaturalDaytime()
          ? "Auto: Daytime"
          : "Auto: Night"
        : solarOverride
          ? "Manual: Day"
          : "Manual: Night";
    solarEl.title =
      "Solar cell (" +
      modeTag +
      ") · Hover to cover · Click to toggle Day/Night";
  }

  document.body.dataset.theme = state.theme || "black-white";
  document.body.dataset.model = state.model || "fx-991ex";
  $("#lcd").classList.toggle(
    "small-font",
    state.settings.smallFont &&
      !isMS &&
      !state.settings.output.startsWith("Math"),
  );
  $("#lcd").style.setProperty(
    "--lcd-ink",
    ["#566b5f", "#3e5247", "#273b30", "#111c16", "#0b140f", "#050b07", "#000"][
      state.settings.contrast ?? 3
    ],
  );
  for (const b of document.querySelectorAll(
    '[data-key="shift"],[data-key="alpha"],[data-key="sto"],[data-key="es_rcl"]',
  )) {
    const active =
      b.dataset.key === latch ||
      (b.dataset.key === "shift" && shiftHeld && !dialog.open) ||
      (b.dataset.key === "es_rcl" && (latch === "sto" || latch === "rcl"));
    b.classList.toggle("latched", active);
    b.setAttribute("aria-pressed", String(active));
  }
  $("#lcd").classList.toggle("off", !power);
  expr.disabled = !power;
  updateCwBanner();
  if (typeof syncBacksideTrigger === "function") syncBacksideTrigger();
}

function showValue(v, decimal = forcedDecimal, formatOverride = null) {
  auxiliary = "";
  factMode = false;
  const isMS = state.model === "fx-100ms";
  const isMathO = !isMS && state.settings.output.startsWith("Math");
  const usePolar =
    formatOverride === "polar"
      ? true
      : formatOverride === "rect"
        ? false
        : state.settings.polar;
  let text = fmt(v);
  const prefixes = {
    "-15": "f",
    "-12": "p",
    "-9": "n",
    "-6": "μ",
    "-3": "m",
    0: "",
    3: "k",
    6: "M",
    9: "G",
    12: "T",
    15: "P",
    18: "E",
  };

  if (state.mode === 2 && Number.isInteger(v)) {
    if (state.model === "fx-991cw" || isExBaseMode()) {
      text = writeClassWizBase(v);
      indicators();
      return text;
    }
    if (state.model === "fx-991es-plus") {
      // Exact CASIO fx-991ES PLUS Base-N formatting (Manual pp. 55–58: 16-bit Bin, 8-hex, 11-oct, unpadded Dec)
      const u = v >>> 0;
      if (state.base === 10) {
        text = String(v | 0);
      } else if (state.base === 16) {
        text = u.toString(16).toUpperCase().padStart(8, "0");
      } else if (state.base === 8) {
        text = u.toString(8).padStart(11, "0");
      } else {
        text = ((v & 0xffff) >>> 0).toString(2).padStart(16, "0");
      }
      writeScreen(text, false);
      if (state.base === 2) display.classList.add("es-base-bin");
      indicators();
      return text;
    }
    // Authentic fx-100MS Base-N 1-line formatting with base indicator suffix (d / H / b / o)
    const u = v >>> 0;
    const tag = { 10: "d", 16: "H", 2: "b", 8: "o" }[state.base] || "d";
    if (state.base === 10) {
      text = String(v | 0);
    } else if (state.base === 16) {
      text = u.toString(16).toUpperCase();
    } else if (state.base === 8) {
      text = u.toString(8);
    } else {
      const b10 = (v & 0x3ff) >>> 0;
      const b16 = (v & 0xffff) >>> 0;
      const rawBin = v >= 0 && v < 1024 ? b10.toString(2).padStart(10, "0") : b16.toString(2).padStart(16, "0");
      text = rawBin;
    }
    writeScreen(text, false);
    if (state.base === 2) display.classList.add("ms-base-bin");
    el("span", display, tag, "ms-base-tag");
    indicators();
    return text + " " + tag;
  } else if (Array.isArray(v) && lastCoordKind) {
    text =
      lastCoordKind === "Pol"
        ? "r=" + fmt(v[0]) + ", θ=" + fmt(v[1])
        : "x=" + fmt(v[0]) + ", y=" + fmt(v[1]);
    writeScreen(text, false);
    indicators();
    return text;
  } else if (engPower !== null && typeof v === "number") {
    const scaled = Calc.engMantissa(v / 10 ** engPower, state.settings);
    text =
      scaled +
      (state.settings.engineering && Object.hasOwn(prefixes, engPower)
        ? prefixes[engPower]
        : "×10^" + engPower);
  } else if (state.settings.engineering && typeof v === "number" && v !== 0) {
    const e = Math.floor(Math.log10(Math.abs(v)) / 3) * 3;
    if (Object.hasOwn(prefixes, e)) {
      const scaled = Calc.engMantissa(v / 10 ** e, state.settings);
      text = scaled + prefixes[e];
    }
  } else if (math.isComplex(v) && isMS) {
    // Authentic fx-100MS 1-line numeric complex readout with Re⇔Im toggle
    if (usePolar) {
      const r = v.abs();
      const ang =
        v.arg() /
        (state.settings.angle === "RAD"
          ? 1
          : state.settings.angle === "GRA"
            ? Math.PI / 200
            : Math.PI / 180);
      text = msShowImag ? "∠" + fmt(ang) : fmt(r);
    } else if (v.re === 0 && v.im !== 0) {
      text = fmt(v.im) + "i";
    } else if (msShowImag) {
      text = fmt(v.im) + "i";
    } else {
      text = fmt(v.re);
    }
  } else if (math.isComplex(v)) {
    const allowExact = !decimal && isMathO && state.settings.format === "Norm";
    if (usePolar) {
      const r = v.abs();
      const ang =
        v.arg() /
        (state.settings.angle === "RAD"
          ? 1
          : state.settings.angle === "GRA"
            ? Math.PI / 200
            : Math.PI / 180);
      const rTxt = allowExact ? Calc.exact(r)?.text || fmt(r) : fmt(r);
      const aTxt = allowExact ? Calc.exact(ang)?.text || fmt(ang) : fmt(ang);
      text = rTxt + "∠" + aTxt;
      if (stackedComplex && typeof renderStackedPolar === "function") {
        shown = text;
        display.classList.remove("cw-hint", "cw-base-bin", "long");
        display.replaceChildren(renderStackedPolar(rTxt, aTxt, isMathO));
        display.scrollLeft = 0;
        display.setAttribute("aria-label", text);
        display.title = text;
        renderNotation();
        indicators();
        requestAnimationFrame(syncAnswerOverflow);
        return text;
      }
    } else if (allowExact) {
      const component = (n) =>
          (Calc.exact(n)?.text || fmt(n)).replace(/\s*([+−])\s*/g, "$1"),
        im = Math.abs(v.im) === 1 ? "i" : component(Math.abs(v.im)) + "i";
      text =
        v.im === 0
          ? component(v.re)
          : (v.re
              ? component(v.re) + (v.im < 0 ? "−" : "+")
              : v.im < 0
                ? "−"
                : "") + im;
    } else {
      text = Calc.format(v, { ...state.settings, polar: false }).replace(
        /\s*([+−])\s*/g,
        "$1",
      );
    }
    if (!usePolar && v.re !== 0 && v.im !== 0 && stackedComplex && typeof renderStackedComplex === "function") {
      const reStr = allowExact ? (Calc.exact(v.re)?.text || fmt(v.re)).replace(/\s*([+−])\s*/g, "$1") : fmt(v.re);
      const imMagStr = allowExact ? (Calc.exact(Math.abs(v.im))?.text || fmt(Math.abs(v.im))).replace(/\s*([+−])\s*/g, "$1") : fmt(Math.abs(v.im));
      shown = text;
      display.classList.remove("cw-hint", "cw-base-bin", "long");
      display.replaceChildren(renderStackedComplex(reStr, v.im < 0 ? "−" : "+", imMagStr, isMathO));
      display.scrollLeft = 0;
      display.setAttribute("aria-label", text);
      display.title = text;
      renderNotation();
      indicators();
      requestAnimationFrame(syncAnswerOverflow);
      return text;
    }
  } else if (
    !decimal &&
    typeof v === "number" &&
    state.settings.format === "Norm"
  ) {
    const ex = Calc.exact(v);
    if (isMS) {
      // Authentic fx-100MS: rational fractions use ⌟ hook; irrationals stay decimal!
      if (ex && ex.fraction) {
        const [n, d] = ex.fraction;
        const absN = Math.abs(n);
        if (absN > d && mixed) {
          text =
            (n < 0 ? "−" : "") +
            Math.floor(absN / d) +
            "⌟" +
            (absN % d) +
            "⌟" +
            d;
        } else {
          text = (n < 0 ? "−" : "") + absN + "⌟" + d;
        }
      }
    } else if (ex) {
      let exactText = ex.text.replace(/\s*([+−])\s*/g, "$1");
      if (ex.fraction && mixed) {
        const [n, d] = ex.fraction;
        if (Math.abs(n) > d)
          exactText =
            (n < 0 ? "−" : "") +
            Math.floor(Math.abs(n) / d) +
            " " +
            (Math.abs(n) % d) +
            "/" +
            d;
      }
      if (state.model !== "fx-991ex" || !ex.fraction || exactText.replace(/^−/, "").length <= 10) {
        text = exactText;
      }
    } else {
      const rs = Calc.radicalSum(expr.value, v, ctx());
      text = rs ? rs.replace(/\s*([+−])\s*/g, "$1") : text;
    }
  }
  writeScreen(text, true);
  indicators();
  return text;
}

function replayableHistory() {
  return state.history.filter(
    (h) => typeof h.replay === "string" && h.mode === state.mode,
  );
}

function record(label, value, text, replay = null) {
  if (typeof value !== "string") {
    if (math.isMatrix(value)) value = value.toArray();
    state.ans = value;
    lastValue = value;
  }
  if (replay === null) {
    exInputBase = null;
    engPower = null;
    pendingSegments = [];
    done = true;
    auxiliary = "";
    expr.value = "";
    writeScreen(text, true);
  }
  state.history.unshift({
    label,
    text: String(text),
    value,
    mode: state.mode,
    replay,
    base: state.base,
    angle: state.settings.angle,
  });
  state.history = state.history.slice(0, 100);
  historyPos = replay === null ? -1 : 0;
  indicators();
  save();
}

function setCaret(start, end = start, redraw = true) {
  const s = Math.max(0, Math.min(expr.value.length, start));
  const e = Math.max(s, Math.min(expr.value.length, end));
  if (document.activeElement !== expr) expr.focus({ preventScroll: true });
  expr.setSelectionRange(s, e);
  if (redraw) renderNotation();
}
function entrySnapshot() {
  const base = isExBaseMode() ? exInputBase ?? state.base : null;
  return [expr.value, expr.selectionStart, expr.selectionEnd, base];
}
function snapshot() {
  undoStack.push(entrySnapshot());
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
}
function edited() {
  clearLcdComputeAnim();
  exInputBase = null;
  done = false;
  engPower = null;
  cwEngMode = false;
  factMode = false;
  stackedComplex = false;
  lastCoordKind = "";
  auxiliary = "";
  historyPos = -1;
  pendingSegments = [];
  sequenceSource = "";
  writeScreen("", false);
  indicators();
  if (!expr.value) refreshCwIdle();
}
function replaceAt(s, start, end, selection) {
  expr.value = expr.value.slice(0, start) + s + expr.value.slice(end);
  if (selection) setCaret(start + selection[0], start + selection[1], false);
  else setCaret(start + s.length, start + s.length, false);
  edited();
}

function closingParenPosition(text, pos) {
  if (text[pos] !== "⟫") return pos;

  // A template field has its own parenthesis scope. Leave a completed field
  // when the opening parenthesis belongs to the surrounding expression.
  const depths = [0];
  for (let i = 0; i < pos; i++) {
    const ch = text[i];
    if (ch === "⟪") depths.push(0);
    else if (ch === "⟫" && depths.length > 1) depths.pop();
    else if (ch === "," && depths.length > 1 && isTemplateComma(text, i)) {
      depths[depths.length - 1] = 0;
    } else if (ch === "(") depths[depths.length - 1]++;
    else if (ch === ")" && depths.at(-1) > 0) depths[depths.length - 1]--;
  }

  for (let i = pos; text[i] === "⟫" && depths.length > 1; i++) {
    if (depths.at(-1) > 0) return i;
    // The fraction numerator ends before its denominator, which is still
    // part of the same expression and must remain inside the outer group.
    if (text.startsWith("/⟪", i + 1)) break;
    depths.pop();
    if (depths.at(-1) > 0) return i + 1;
  }
  return pos;
}

function entryNotation(text) {
  if (isMathLive()) return text;
  return text
    .replace(/\b(sqrt|cbrt|abs|Abs)⟪□⟫/g, "$1(")
    .replaceAll("⟪", "(")
    .replaceAll("⟫", ")");
}

function insert(s, options = {}) {
  if (!power) return;
  s = entryNotation(s);
  if (dialog.open || solveTimer !== null) close();
  snapshot();
  let begin = expr.selectionStart ?? expr.value.length,
    end = expr.selectionEnd ?? begin;
  if (done) {
    if (options.continue) state.ans = lastValue;
    expr.value = options.continue ? "Ans" : "";
    begin = end = expr.value.length;
  } else if (overwrite && begin === end && expr.value[begin] !== "□") {
    selectOverwriteCharacter();
    end = expr.selectionEnd ?? begin;
  }
  if (s === ")" && begin === end) begin = end = closingParenPosition(expr.value, begin);
  if (begin === end && expr.value[begin] === "□") end++;
  else if (begin === end && begin > 0 && expr.value[begin - 1] === "□") begin--;
  let content = s,
    mark = s.indexOf("□");
  replaceAt(content, begin, end, mark < 0 ? null : [mark, mark + 1]);
}

function integralTemplate() {
  return isMathLive() ? "integral⟪□,□,□⟫" : "integral(";
}

function isAlreadySimpleAtom(s) {
  if (!s) return false;
  if (/^(?:\d+\.?\d*|\.\d+|[A-Za-zπ#]+)$/.test(s)) return true;
  if ((s.startsWith("(") && s.endsWith(")")) || (s.startsWith("⟪") && s.endsWith("⟫"))) {
    return matchForwardParen(s, 0) === s.length - 1 &&
      (s[0] === "(" || isAlreadySimpleAtom(s.slice(1, -1)));
  }
  const fnM = /^[A-Za-z]+[(\u27EA]/.exec(s);
  return Boolean(fnM && matchForwardParen(s, fnM[0].length - 1) === s.length - 1);
}
function operandStart(text, end, includeImplicitProduct = false) {
  let i = end;
  while (i > 0 && /\s/.test(text[i - 1])) i--;
  function stepAtom(pos) {
    let p = pos;
    while (p > 0 && /[!%²³°ʳᵍ]/.test(text[p - 1])) p--;
    if (p > 0 && (text[p - 1] === ")" || text[p - 1] === "⟫")) {
      const open = matchBackwardParen(text, p - 1);
      if (open < 0) return pos;
      p = open;
      while (p > 0 && /[A-Za-z0-9_#]/.test(text[p - 1])) p--;
      return p;
    }
    const m = text
      .slice(0, p)
      .match(
        /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$|[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ωπ][A-Za-z_0-9₀-₉ₑₚₙμ∞#]*$/,
      );
    return m ? p - m[0].length : p;
  }
  i = stepAtom(i);
  // Walk backward over scientific notation, powers, fractions, and adjacent factors for a numerator.
  while (i > 0) {
    let previousEnd = i;
    if (text[i - 1] === "^" || text[i - 1] === "/" || text[i - 1] === "⏨") {
      previousEnd--;
    } else if (
      i >= 2 &&
      (text[i - 1] === "-" || text[i - 1] === "−") &&
      text[i - 2] === "⏨"
    ) {
      previousEnd -= 2;
    } else if (!includeImplicitProduct) break;
    const previousStart = stepAtom(previousEnd);
    if (previousStart === previousEnd) break;
    i = previousStart;
  }
  return i;
}

function fractionEntry(text, start, end) {
  if (start === end) {
    if (text[start] === "□") end++;
    else if (text[start - 1] === "□") start--;
    else start = operandStart(text, end, true);
  }
  const numerator = text.slice(start, end) || "□";
  const content = `⟪${numerator}⟫/⟪□⟫`;
  const slot = numerator === "□" ? 1 : content.length - 2;
  return { content, start, end, slot };
}

function insertFraction() {
  if (!isMathLive()) {
    insert("⌟", { continue: true });
    return;
  }
  const text = done ? "Ans" : expr.value;
  const start = done ? text.length : expr.selectionStart;
  const end = done ? text.length : expr.selectionEnd;
  const entry = fractionEntry(text, start, end);
  if (done) state.ans = lastValue;
  snapshot();
  expr.value = text;
  replaceAt(entry.content, entry.start, entry.end, [entry.slot, entry.slot + 1]);
}

function wrapOperand(template) {
  template = entryNotation(template);
  let start = expr.selectionStart,
    end = expr.selectionEnd;
  const text = done ? "Ans" : expr.value;
  if (done) {
    state.ans = lastValue;
    start = end = 3;
  }
  if (start === end) start = operandStart(text, end);
  const operand = text.slice(start, end);
  if (operand && operand !== "□") {
    snapshot();
    expr.value = text;
    const omitParens = template.startsWith("(□)") && isAlreadySimpleAtom(operand);
    const val = omitParens
      ? template.replace("(□)", operand)
      : template.replace("□", operand),
      pos = val.indexOf("□");
    replaceAt(val, start, end, pos === -1 ? null : [pos, pos + 1]);
  } else {
    const emptyTpl = template === "(□)^⟪□⟫" ? "□^⟪□⟫" : template;
    insert(emptyTpl);
  }
}

function insertPower(exponent = "□") {
  if (isMathLive()) {
    wrapOperand(`(□)^⟪${exponent}⟫`);
  } else if (exponent === "□") {
    insert("^", { continue: true });
  } else {
    wrapOperand(`(□)^${exponent === "-1" ? "(-1)" : exponent}`);
  }
}

// ==========================================================================
// AUTHENTIC CASIO ATOMIC CURSOR NAVIGATION & SMART TEMPLATE DELETE
// ==========================================================================

const ATOMIC_TOKENS = [
  "integral⟪",
  "integral(",
  "Identity(",
  "UnitVct(",
  "RanInt#(",
  "randint(",
  "asinh(",
  "acosh(",
  "atanh(",
  "mixed⟪",
  "mixed(",
  "Conjg(",
  "Angle(",
  "MatAns",
  "VctAns",
  "asin(",
  "acos(",
  "atan(",
  "sinh(",
  "cosh(",
  "tanh(",
  "sqrt⟪",
  "sqrt(",
  "cbrt⟪",
  "cbrt(",
  "root⟪",
  "root(",
  "diff⟪",
  "diff(",
  "prod⟪",
  "prod(",
  "intg(",
  "rand()",
  "Rref(",
  " xnor ",
  "×10^⟪",
  "×10^(",
  "▸a+bi",
  "▸r∠θ",
  " nCr ",
  " nPr ",
  " and ",
  " xor ",
  "Ran#",
  "Rnd(",
  "sin(",
  "cos(",
  "tan(",
  "log⟪",
  "log(",
  "abs⟪",
  "abs(",
  "Abs⟪",
  "Abs(",
  "Arg(",
  "arg(",
  "ReP(",
  "ImP(",
  "Pol(",
  "Rec(",
  "Det(",
  "det(",
  "Trn(",
  "Ref(",
  "sum⟪",
  "sum(",
  "gcd(",
  "lcm(",
  "int(",
  "rnd(",
  "not(",
  "Not(",
  "neg(",
  "Neg(",
  "MatA",
  "MatB",
  "MatC",
  "MatD",
  "VctA",
  "VctB",
  "VctC",
  "VctD",
  "×10^",
  " or ",
  "⟫/⟪",
  ")/(",
  ")^⟪",
  ")^(",
  "ln(",
  "f(",
  "g(",
  "Ans",
  "▸t",
  "^⟪",
  "^(",
  "pi",
];

function matchForwardParen(text, openIdx) {
  const openCh = text[openIdx];
  const closeCh = openCh === "⟪" ? "⟫" : ")";
  let d = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (openCh === "(" && text[i] === "⟪") {
      i = matchForwardParen(text, i);
      if (i < 0) return -1;
    } else if (openCh === "(" && text[i] === "⟫") return -1;
    else if (text[i] === openCh) d++;
    else if (text[i] === closeCh) {
      d--;
      if (d === 0) return i;
    }
  }
  return -1;
}

function matchBackwardParen(text, closeIdx) {
  const closeCh = text[closeIdx];
  const openCh = closeCh === "⟫" ? "⟪" : "(";
  let d = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (closeCh === ")" && text[i] === "⟫") {
      i = matchBackwardParen(text, i);
      if (i < 0) return -1;
    } else if (closeCh === ")" && text[i] === "⟪") return -1;
    else if (text[i] === closeCh) d++;
    else if (text[i] === openCh) {
      d--;
      if (d === 0) return i;
    }
  }
  return -1;
}

function structuralParenKind(text, openIdx, closeIdx) {
  if (openIdx < 0 || closeIdx < openIdx) return null;
  if (text[openIdx] === "⟪" && openIdx > 0 && /[A-Za-z]/.test(text[openIdx - 1]))
    return "fn";
  if (openIdx > 0 && text[openIdx - 1] === "^") return "exp";
  if (
    openIdx >= 2 &&
    (text.slice(openIdx - 2, openIdx + 1) === ")/(" ||
      text.slice(openIdx - 2, openIdx + 1) === "⟫/⟪")
  )
    return "den";
  if (
    text.slice(closeIdx, closeIdx + 3) === ")/(" ||
    text.slice(closeIdx, closeIdx + 3) === "⟫/⟪"
  )
    return "num";
  return null;
}

function templateFunctionStart(text, openIdx) {
  let start = openIdx;
  while (start > 0 && /[A-Za-z]/.test(text[start - 1])) start--;
  const call = Calc.splitImplicitCall(text.slice(start, openIdx));
  return call ? openIdx - call.name.length : start;
}

function splitCallArgs(text, openIdx, closeIdx, fnName = "") {
  return expressionArgs(text, openIdx + 1, closeIdx, fnName);
}

function enclosingGroups(text, pos) {
  const stack = [];
  for (let i = 0; i < pos; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "⟪") {
      stack.push(i);
    } else if (ch === ")" && text[stack.at(-1)] === "(") {
      stack.pop();
    } else if (ch === "⟫") {
      const match = stack.findLastIndex((open) => text[open] === "⟪");
      if (match !== -1) stack.length = match;
    }
  }
  return stack.reverse();
}

function isTemplateComma(text, pos) {
  if (text[pos] !== ",") return false;
  const open = enclosingGroups(text, pos).find((i) => text[i] === "⟪");
  if (open === undefined) return false;
  const close = matchForwardParen(text, open);
  const fn = text.slice(templateFunctionStart(text, open), open);
  return close >= 0 && splitCallArgs(text, open, close, fn).some(([, end]) => end === pos);
}

function moveVerticalInStruct(text, pos, dir, focus = setCaret) {
  const down = dir === "down";

  function focusField(field, origin = null) {
    const [start, end] = field;
    if (text[start] === "□" && end === start + 1) {
      focus(start, end);
      return;
    }
    if (!origin || pos === origin[1]) {
      focus(end);
      return;
    }
    const sourceStops = caretStops(text.slice(origin[0], origin[1]));
    const column = Math.max(0, sourceStops.findLastIndex(([at]) => at <= pos - origin[0]));
    const stops = caretStops(text.slice(start, end));
    const [a, b] = stops[Math.min(column, stops.length - 1)];
    focus(start + a, start + b);
  }

  for (const open of enclosingGroups(text, pos)) {
    const close = matchForwardParen(text, open);
    if (close < 0) continue;
    const fn = text.slice(templateFunctionStart(text, open), open);
    const sep = text[open] === "⟪" ? "⟫/⟪" : ")/(";
    const sourceField = [open + 1, close];

    if (down && !fn && text.startsWith(sep, close)) {
      const denClose = matchForwardParen(text, close + 2);
      if (denClose >= 0) {
        focusField([close + 3, denClose], sourceField);
        return true;
      }
    }
    if (!down && !fn && open >= 2 && text.startsWith(sep, open - 2)) {
      const numOpen = matchBackwardParen(text, open - 2);
      if (numOpen >= 0) {
        focusField([numOpen + 1, open - 2], sourceField);
        return true;
      }
    }

    if (!fn && down && text[open - 1] === "^") {
      focus(close + 1);
      return true;
    }

    if (
      !fn && !down && text[close + 1] === "^" &&
      (text[close + 2] === "⟪" || text[close + 2] === "(")
    ) {
      const expClose = matchForwardParen(text, close + 2);
      if (expClose >= 0) {
        focusField([close + 3, expClose], sourceField);
        return true;
      }
    }

    const rows = {
      integral: [2, 0, 1],
      sum: [2, 0, 1],
      prod: [2, 0, 1],
      mixed: [1, 0, 2],
      log: [1, 0],
      root: [0, 1],
      diff: [0, 1],
    }[fn];
    if (!rows) continue;
    const args = splitCallArgs(text, open, close, fn);
    if (args.length < rows.length) continue;
    const row = rows.findIndex((i) => pos >= args[i][0] && pos <= args[i][1]);
    if (row < 0) continue;

    let target = rows[row + (down ? 1 : -1)];
    // Both bounds share a column, so vertical movement between them skips the body.
    if (["integral", "sum", "prod", "mixed"].includes(fn) && target === 0) {
      target = rows[row + (down ? 2 : -2)];
    }
    if (target !== undefined) {
      focusField(args[target], args[rows[row]]);
      return true;
    }
  }
  if (!down) {
    const powerTail = /^[\d.A-Za-zπ]*\^[⟪(]/.exec(text.slice(pos));
    if (powerTail) {
      const open = pos + powerTail[0].length - 1;
      const close = matchForwardParen(text, open);
      if (close >= 0) {
        focusField([open + 1, close]);
        return true;
      }
    }
  }
  return false;
}

const CURSOR_CONVERSION = /^(?:[A-Za-z°²³]+(?:\([A-Z]+\))?▸[A-Za-z°²³]+(?:\([A-Z]+\))?)/;
const CURSOR_TOKENS = ATOMIC_TOKENS.filter((token) => token !== ")^⟪" && token !== ")^(")
  .concat(["^2", "^3", "inv(", "exp(", "fact(", "floor(", "ceil(", "trans("])
  .sort((a, b) => b.length - a.length);

function caretStops(text) {
  const stops = [];
  for (let pos = 0; pos < text.length;) {
    const slot = text[pos] === "□";
    // The selected box already represents the end of an empty field.
    if (text[pos - 1] !== "□" || !/[),⟫]/.test(text[pos])) {
      stops.push([pos, pos + Number(slot)]);
    }
    const conversion = CURSOR_CONVERSION.exec(text.slice(pos))?.[0];
    const token = conversion || CURSOR_TOKENS.find((item) => text.startsWith(item, pos));
    pos += token?.length ?? 1;
  }
  stops.push([text.length, text.length]);
  return stops;
}

function nextAtomicPos(text, pos, dir) {
  const stops = caretStops(text);
  if (dir === "left") return stops.findLast(([start]) => start < pos) ?? stops[0];
  return stops.find(([start]) => start > pos) ?? stops.at(-1);
}

function atomicTokenBefore(text, pos) {
  if (!text || pos <= 0) return 0;
  const stops = caretStops(text);
  const prev = stops.findLast(([start]) => start < pos);
  return prev ? pos - prev[0] : 1;
}

function selectOverwriteCharacter() {
  const pos = expr.selectionStart;
  const text = expr.value;
  if (done || pos !== expr.selectionEnd || pos >= text.length) return;
  const [end] = nextAtomicPos(text, pos, "right");
  const token = text.slice(pos, end);
  if (
    /[⟪⟫]/.test(token) ||
    (token.length > 1 && token.endsWith("(")) ||
    isTemplateComma(text, pos)
  ) return;
  expr.selectionEnd = end;
}

function replaceRangeRestoringSlot(text, start, end) {
  const leftCh = start > 0 ? text[start - 1] : "";
  const rightCh = text[end] || "";
  if (
    (leftCh === "⟪" || leftCh === ",") &&
    (rightCh === "⟫" || rightCh === ",")
  ) {
    replaceAt("□", start, end, [0, 1]);
  } else {
    replaceAt("", start, end);
  }
}

function deleteForward() {
  const pos = expr.selectionStart;
  if (done || pos !== expr.selectionEnd) {
    smartDelete();
    return;
  }
  const text = expr.value;
  if (pos >= text.length) return;
  const [end] = nextAtomicPos(text, pos, "right");
  const slice = text.slice(pos, end);
  if (text[pos] === "⟪") {
    const numClose = matchForwardParen(text, pos);
    if (numClose >= 0 && text.startsWith("⟫/⟪", numClose)) {
      const denClose = matchForwardParen(text, numClose + 2);
      if (denClose >= 0) {
        snapshot();
        const numInner = text.slice(pos + 1, numClose);
        const denInner = text.slice(numClose + 3, denClose);
        if ((numInner === "□" || !numInner) && (denInner === "□" || !denInner)) {
          replaceRangeRestoringSlot(text, pos, denClose + 1);
        } else {
          const keep = numInner === "□" ? "" : numInner;
          replaceAt(keep, pos, denClose + 1, [0, 0]);
        }
        return;
      }
    }
  }
  if (/^[A-Za-z0-9_#]*[⟪(]$/.test(slice)) {
    const close = matchForwardParen(text, end - 1);
    const fnName = slice.slice(0, -1);
    const singleArg = close >= 0 && splitCallArgs(text, end - 1, close, fnName).length === 1;
    snapshot();
    const inner = singleArg ? text.slice(end, close) : "";
    if (!inner || inner === "□") {
      replaceRangeRestoringSlot(text, pos, close >= 0 ? close + 1 : end);
    } else {
      replaceAt(inner, pos, close >= 0 ? close + 1 : end, [0, 0]);
    }
    return;
  }
  if (text[pos] === "□") {
    setCaret(pos, pos + 1);
    smartDelete();
    return;
  }
  selectOverwriteCharacter();
  if (pos !== expr.selectionEnd) {
    const delEnd = expr.selectionEnd;
    snapshot();
    replaceRangeRestoringSlot(text, pos, delEnd);
  }
}

function smartDelete(skipSnapshot = false) {
  if (done) {
    if (!expr.value.length) return;
    restoreExInputBase();
    done = false;
    engPower = null;
    factMode = false;
    stackedComplex = false;
    lastCoordKind = "";
    pendingSegments = [];
    sequenceSource = "";
    writeScreen("", false);
    setCaret(expr.value.length);
  }
  const text = expr.value;
  if (!text.length) return;
  const takeSnap = () => {
    if (!skipSnapshot) snapshot();
  };
  let a = expr.selectionStart ?? text.length,
    b = expr.selectionEnd ?? a;

  // Case 1: Deleting a selected empty slot `□`
  if (b - a === 1 && text[a] === "□") {
    // Empty `⟪□⟫/⟪□⟫` or `(□)/(□)` -> remove entire fraction
    if (
      a >= 1 &&
      (text.slice(a - 1, a + 6) === "⟪□⟫/⟪□⟫" ||
        text.slice(a - 1, a + 6) === "(□)/(□)")
    ) {
      takeSnap();
      replaceRangeRestoringSlot(text, a - 1, a + 6);
      return;
    }
    // Empty denominator `⟪num⟫/⟪□⟫` or `(num)/(□)` -> unwrap back to `num|`
    if (
      a >= 3 &&
      ((text.slice(a - 3, a) === "⟫/⟪" && text[b] === "⟫") ||
        (text.slice(a - 3, a) === ")/(" && text[b] === ")"))
    ) {
      const numOpen = matchBackwardParen(text, a - 3);
      if (numOpen >= 0) {
        takeSnap();
        const numInner = text.slice(numOpen + 1, a - 3);
        if (numInner === "□" || !numInner) {
          replaceRangeRestoringSlot(text, numOpen, b + 1);
        } else {
          replaceAt(numInner, numOpen, b + 1);
        }
        return;
      }
    }
    // Empty template like `sqrt⟪□⟫` or `sin(□)` -> delete entire call
    const before = text.slice(0, a);
    for (const tok of ATOMIC_TOKENS) {
      if ((tok.endsWith("⟪") || tok.endsWith("(")) && before.endsWith(tok)) {
        const closeIdx = matchForwardParen(text, a - 1);
        if (closeIdx >= 0) {
          const inner = text.slice(a, closeIdx);
          if (/^[□,]+$/.test(inner)) {
            takeSnap();
            replaceRangeRestoringSlot(text, a - tok.length, closeIdx + 1);
            return;
          }
        }
      }
    }
    // Empty exponent `^⟪□⟫` or `^(□)` -> remove cleanly
    if (
      a >= 2 &&
      (text.slice(a - 2, b + 1) === "^⟪□⟫" ||
        text.slice(a - 2, b + 1) === "^(□)")
    ) {
      takeSnap();
      replaceRangeRestoringSlot(text, a - 2, b + 1);
      return;
    }
    // Otherwise step left cleanly into previous slot/character
    const [prevA, prevB] = nextAtomicPos(text, a, "left");
    setCaret(prevA, prevB);
    return;
  }

  // Case 2: Non-collapsed user selection
  if (a !== b) {
    takeSnap();
    replaceRangeRestoringSlot(text, a, b);
    return;
  }
  if (a === 0) return;

  if (isTemplateComma(text, a - 1)) {
    setCaret(a - 1);
    return;
  }

  const before = text.slice(0, a);

  // Case 2.5: Deleting atomic postfix `^2` or `^3` in one clean stroke
  if (before.endsWith("^2") || before.endsWith("^3")) {
    takeSnap();
    replaceRangeRestoringSlot(text, a - 2, a);
    return;
  }

  // Case 2.6: Deleting right after a structural closing `⟫` or `)`
  if (text[a - 1] === "⟫" || text[a - 1] === ")") {
    const openIdx = matchBackwardParen(text, a - 1);
    const kind = structuralParenKind(text, openIdx, a - 1);
    if (kind === "exp") {
      const inner = text.slice(openIdx + 1, a - 1);
      if (!inner || /^(?:□|2|3|[-−]1)$/.test(inner)) {
        takeSnap();
        replaceRangeRestoringSlot(text, openIdx - 1, a);
        return;
      }
      if (text[a - 2] === "⟫" || text[a - 2] === ")") {
        takeSnap();
        setCaret(a - 1);
        smartDelete(true);
        return;
      }
      takeSnap();
      const delLen = Math.max(1, atomicTokenBefore(text, a - 1));
      const delStart = Math.max(openIdx + 1, a - 1 - delLen);
      if (delStart === openIdx + 1) {
        replaceAt("□", openIdx + 1, a - 1, [0, 1]);
      } else {
        replaceAt("", delStart, a - 1);
      }
      return;
    }
    if (kind === "den") {
      const inner = text.slice(openIdx + 1, a - 1);
      if (!inner || inner === "□") {
        const numOpen = matchBackwardParen(text, openIdx - 2);
        if (numOpen >= 0) {
          takeSnap();
          const numInner = text.slice(numOpen + 1, openIdx - 2);
          if (numInner === "□" || !numInner) {
            replaceRangeRestoringSlot(text, numOpen, a);
          } else {
            replaceAt(numInner, numOpen, a);
          }
          return;
        }
      }
      if (text[a - 2] === "⟫" || text[a - 2] === ")") {
        takeSnap();
        setCaret(a - 1);
        smartDelete(true);
        return;
      }
      takeSnap();
      const delLen = Math.max(1, atomicTokenBefore(text, a - 1));
      const delStart = Math.max(openIdx + 1, a - 1 - delLen);
      if (delStart === openIdx + 1) {
        replaceAt("□", openIdx + 1, a - 1, [0, 1]);
      } else {
        replaceAt("", delStart, a - 1);
      }
      return;
    }
    if (kind === "fn") {
      const fnStart = templateFunctionStart(text, openIdx);
      const fnName = text.slice(fnStart, openIdx);
      const inner = text.slice(openIdx + 1, a - 1);
      if (!inner || /^[□,]+$/.test(inner)) {
        takeSnap();
        replaceRangeRestoringSlot(text, fnStart, a);
        return;
      }
      const args = splitCallArgs(text, openIdx, a - 1, fnName);
      const [lastS, lastE] = args.at(-1);
      const lastArg = text.slice(lastS, lastE);
      if (lastArg === "□") {
        setCaret(lastS, lastE);
        return;
      }
      if (text[lastE - 1] === "⟫" || text[lastE - 1] === ")") {
        takeSnap();
        setCaret(lastE);
        smartDelete(true);
        return;
      }
      takeSnap();
      const delLen = Math.max(1, atomicTokenBefore(text, lastE));
      const delStart = Math.max(lastS, lastE - delLen);
      if (delStart === lastS) {
        replaceAt("□", lastS, lastE, [0, 1]);
      } else {
        replaceAt("", delStart, lastE);
      }
      return;
    }
  }

  // Case 3: Deleting right after an atomic token ending in `⟪` or `(` (e.g. `sqrt⟪|6⟫` -> unwrap `6`!)
  for (const tok of ATOMIC_TOKENS) {
    if (before.endsWith(tok)) {
      if (tok === "⟫/⟪" || tok === ")/(") {
        setCaret(a - 3);
        return;
      }
      if (tok === ")^⟪" || tok === "^⟪" || tok === ")^(" || tok === "^(") {
        setCaret(a - tok.length);
        return;
      }
      if (tok.endsWith("⟪") || tok.endsWith("(")) {
        const openIdx = a - 1;
        const closeIdx = matchForwardParen(text, openIdx);
        const fnName = tok.slice(0, -1);
        if (closeIdx === a) {
          takeSnap();
          replaceRangeRestoringSlot(text, a - tok.length, closeIdx + 1);
          return;
        }
        if (closeIdx > a && splitCallArgs(text, openIdx, closeIdx, fnName).length === 1) {
          takeSnap();
          const inner = text.slice(a, closeIdx);
          if (inner === "□") {
            replaceRangeRestoringSlot(text, a - tok.length, closeIdx + 1);
          } else {
            const nextVal =
              text.slice(0, a - tok.length) + inner + text.slice(closeIdx + 1);
            expr.value = nextVal;
            edited();
            setCaret(a - tok.length);
          }
          return;
        }
        if (closeIdx > a) {
          takeSnap();
          replaceRangeRestoringSlot(text, a - tok.length, closeIdx + 1);
          return;
        }
      }
      takeSnap();
      replaceRangeRestoringSlot(text, a - tok.length, a);
      return;
    }
  }

  // Case 4: Deleting the LAST single char inside a template arg (e.g. `sqrt⟪6|⟫` -> `sqrt⟪□⟫`!)
  const prevChar = text[a - 1];
  const leftCh = a >= 2 ? text[a - 2] : "";
  const rightCh = text[a] || "";
  if (
    prevChar !== "⟪" &&
    prevChar !== "⟫" &&
    prevChar !== "," &&
    (leftCh === "⟪" || leftCh === ",") &&
    (rightCh === "⟫" || rightCh === ",")
  ) {
    takeSnap();
    replaceAt("□", a - 1, a, [0, 1]);
    return;
  }
  if (
    prevChar !== "(" &&
    prevChar !== ")" &&
    prevChar !== "," &&
    leftCh === "(" &&
    rightCh === ")"
  ) {
    const enclosingOpen = a - 2;
    const enclosingClose = a;
    if (structuralParenKind(text, enclosingOpen, enclosingClose)) {
      takeSnap();
      replaceAt("□", a - 1, a, [0, 1]);
      return;
    }
  }

  // Case 5: Normal single character backspace
  takeSnap();
  replaceAt("", a - 1, a);
}

function move(dir) {
  const text = expr.value;
  if (dir === "up" || dir === "down") {
    if (!done) {
      const pos = expr.selectionStart ?? text.length;
      if (isMathLive() && moveVerticalInStruct(text, pos, dir)) return;
      // Leave an active expression in place when there is no neighboring row.
      if (text.length) {
        if (!isMathLive()) setCaret(dir === "up" ? 0 : text.length);
        return;
      }
    }
    const history = replayableHistory();
    const next = historyPos + (dir === "up" ? 1 : -1);
    if (next < 0 || next >= history.length) return;
    historyPos = next;
    const h = history[historyPos];
    expr.value = entryNotation(h.replay);
    lastValue = h.value;
    done = true;
    exInputBase = null;
    pendingSegments = [];
    if (state.mode === 2 && Number.isInteger(h.value)) {
      state.base = h.base ?? state.base;
      showValue(h.value);
    } else {
      writeScreen(h.text, true, h.base);
    }
    setCaret(expr.value.length);
    indicators();
    return;
  }

  // Authentic Casio Replay Edit & Overflow Answer Scrolling:
  // If a finished answer overflows horizontally (▸ / ◂), ▶ scrolls right and ◀ scrolls back left!
  if (done) {
    const maxScroll = Math.max(0, display.scrollWidth - display.clientWidth);
    if (!isExBaseMode() && maxScroll > 3) {
      if (dir === "right" && maxScroll - display.scrollLeft > 2) {
        display.scrollLeft = Math.min(
          maxScroll,
          display.scrollLeft + Math.max(24, Math.round(display.clientWidth * 0.55)),
        );
        syncAnswerOverflow();
        return;
      }
      if (dir === "left" && display.scrollLeft > 2) {
        display.scrollLeft = Math.max(
          0,
          display.scrollLeft - Math.max(24, Math.round(display.clientWidth * 0.55)),
        );
        syncAnswerOverflow();
        return;
      }
    }
    if (!text.length) return;
    restoreExInputBase();
    done = false;
    engPower = null;
    factMode = false;
    stackedComplex = false;
    lastCoordKind = "";
    pendingSegments = [];
    sequenceSource = "";
    writeScreen("", false);
    if (dir === "left") {
      // ◀ from finished result starts blinking bar at the END ready to modify
      setCaret(text.length);
    } else {
      // ▶ from finished result starts blinking bar at the START ready to modify
      setCaret(0);
    }
    indicators();
    return;
  }

  if (!text.length) {
    setCaret(0);
    return;
  }

  const start = expr.selectionStart ?? text.length;
  const end = expr.selectionEnd ?? start;
  const from = text[start] === "□" && end === start + 1
    ? start
    : dir === "left" ? start : end;
  const [nextA, nextB] = nextAtomicPos(text, from, dir);
  setCaret(nextA, nextB);
}
function clearEntry() {
  clearLcdComputeAnim();
  clearTimeout(solveTimer);
  solveTimer = null;
  snapshot();
  expr.value = "";
  exInputBase = null;
  pendingSegments = [];
  sequenceSource = "";
  auxiliary = "";
  done = false;
  engPower = null;
  cwEngMode = false;
  factMode = false;
  stackedComplex = false;
  lastCoordKind = "";
  historyPos = -1;
  lcdNavArrows = "";
  lcdForceComplex = false;
  const idle =
    state.model === "fx-100ms"
      ? state.mode === 2 && state.base === 2
        ? "0000000000"
        : "0"
      : state.model === "fx-991es-plus" && state.mode === 2
        ? state.base === 2
          ? "0000000000000000"
          : state.base === 16
            ? "00000000"
            : state.base === 8
              ? "00000000000"
              : "0"
        : "";
  if (isExBaseMode()) writeClassWizBase(0);
  else writeScreen(idle, false);
  if (state.model === "fx-991es-plus" && state.mode === 2 && state.base === 2) {
    display.classList.add("es-base-bin");
  } else if (state.model === "fx-100ms" && state.mode === 2) {
    if (state.base === 2) display.classList.add("ms-base-bin");
    const tag = { 10: "d", 16: "H", 2: "b", 8: "o" }[state.base] || "d";
    el("span", display, tag, "ms-base-tag");
  }
  setCaret(0);
  indicators();
  refreshCwIdle();
}
function evaluateCurrent() {
  const s = expr.value.trim();
  if (done) return lastValue;
  if (!s) return 0;
  return Calc.evaluate(s, ctx());
}
function evaluate(decimal = false) {
  if (state.model === "fx-991cw" && state.mode === 9 && cwSolverActive) {
    runCwSolver();
    return;
  }
  if (done && isExBaseMode() && exInputBase !== null) {
    showValue(lastValue, decimal);
    triggerLcdComputeAnim("eval");
    return;
  }
  if (pendingSegments.length && expr.value === sequenceSource) {
    evaluateOne(pendingSegments.shift(), decimal);
    return;
  }
  const s = expr.value.trim();
  if (!s) {
    if (state.mode >= 6) {
      ModeTools.open(state.mode, UI);
      return;
    }
    if (state.model === "fx-991cw" && [2, 3, 4, 5].includes(state.mode)) {
      return;
    }
    lastValue = state.ans;
    showValue(lastValue, decimal);
    done = true;
    triggerLcdComputeAnim("eval");
    return;
  }
  if (s.includes("=") && !s.includes(":")) {
    if (state.model === "fx-991cw") {
      showError(new Error("Syntax ERROR"));
      return;
    }
    solveDialog();
    return;
  }
  const parts = s.split(":");
  const first = parts.shift();
  sequenceSource = s;
  pendingSegments = parts;
  evaluateOne(first, decimal);
}
function evaluateOne(s, decimal) {
  const formatOverride = Calc.displayOverride(s);
  let v = Calc.evaluate(s, ctx());
  if (math.isMatrix(v)) v = v.toArray();
  const coordHit = /^\s*(Pol|Rec)\(/.exec(s);
  lastCoordKind = coordHit ? coordHit[1] : "";
  if (Array.isArray(v) && coordHit) {
    [state.vars.x, state.vars.y] = v;
  }
  if (state.mode === 3 && Array.isArray(v) && Array.isArray(v[0])) {
    state.vars.MatAns = v;
    state.ans = v;
    lastValue = v;
    done = true;
    save();
    record(s, v, fmt(v), s);
    const isCw = state.model === "fx-991cw";
    const isEs = state.model === "fx-991es-plus";
    casioMatrixGrid("MatAns", "MatAns=", v, {
      readOnly: true,
      onBack: () => close(),
      onAc: () => {
        close();
        if (isCw || isEs) clearEntry();
      },
      onOptn: () =>
        isCw
          ? ModeTools.openCwMatrixTools(UI, state.vars.MatAns, {
              onReturn: () =>
                casioMatrixGrid("MatAns", "MatAns=", state.vars.MatAns, {
                  readOnly: true,
                  onBack: () => close(),
                  onAc: () => {
                    close();
                    clearEntry();
                  },
                  onOptn: () => ModeTools.openCwMatrixTools(UI, state.vars.MatAns),
                }),
            })
          : optionMenu(),
      onContinueOp: (op) => {
        close();
        expr.value = "MatAns" + entryNotation(op);
        done = false;
        setCaret(expr.value.length);
        indicators();
      },
    });
    return;
  }
  if (state.mode === 4 && Array.isArray(v) && !Array.isArray(v[0])) {
    state.vars.VctAns = v;
    state.ans = v;
    lastValue = v;
    done = true;
    save();
    record(s, v, fmt(v), s);
    const isCw = state.model === "fx-991cw";
    const isEs = state.model === "fx-991es-plus";
    casioMatrixGrid("VctAns", "VctAns=", v, {
      vector: true,
      readOnly: true,
      onBack: () => close(),
      onAc: () => {
        close();
        if (isCw || isEs) clearEntry();
      },
      onOptn: () =>
        isCw
          ? ModeTools.openCwVectorTools(UI, state.vars.VctAns, {
              onReturn: () =>
                casioMatrixGrid("VctAns", "VctAns=", state.vars.VctAns, {
                  vector: true,
                  readOnly: true,
                  onBack: () => close(),
                  onAc: () => {
                    close();
                    clearEntry();
                  },
                  onOptn: () => ModeTools.openCwVectorTools(UI, state.vars.VctAns),
                }),
            })
          : optionMenu(),
      onContinueOp: (op) => {
        close();
        expr.value = "VctAns" + entryNotation(op);
        done = false;
        setCaret(expr.value.length);
        indicators();
      },
    });
    return;
  }
  engPower = null;
  msShowImag = false;
  stackedComplex = false;
  forcedDecimal =
    decimal || state.settings.output.includes("decimal") || /Ran#/.test(s);
  lastValue = v;
  done = true;
  let text = showValue(v, forcedDecimal, formatOverride);
  if (!decimal && typeof v === "number" && s.includes("°") && !s.includes("▸")) {
    dms();
    text = shown;
  }
  record(s, v, text, s);
  triggerLcdComputeAnim("eval");
}

function replay(h) {
  exInputBase = null;
  state.mode = h.mode;
  historyPos = replayableHistory().indexOf(h);
  if (h.base) state.base = h.base;
  if (h.angle) state.settings.angle = h.angle;
  pendingSegments = [];
  auxiliary = "";
  if (typeof h.value !== "string") lastValue = h.value;
  expr.value = entryNotation(h.replay ?? "");
  done = true;
  if (state.mode === 2 && Number.isInteger(h.value)) showValue(h.value);
  else writeScreen(h.text, true, h.base);
  indicators();
  save();
  if (h.replay === null && h.mode >= 3) ModeTools.open(h.mode, UI);
  else setCaret(expr.value.length);
}

function historyMenu() {
  const p = openPanel("Replay history");
  if (!state.history.length) el("p", p, "No history", "help");
  for (const h of state.history)
    btn(
      p,
      h.label + " = " + h.text,
      () => {
        close();
        replay(h);
      },
      "list-action",
    );
  if (state.history.length)
    btn(p, "Clear history", () =>
      casioConfirm(
        "Clear History",
        "Clear history?",
        () => {
          state.history = [];
          historyPos = -1;
          save();
          close();
        },
        { overlay: true },
      ),
    );
}

// ==========================================================================
// MODE MENUS: 991EX 4×2 ICONS · 991CW 3×2 HOME APPS · 991ES PLUS 1-8 LIST
// ==========================================================================

function selectMode(i) {
  const prevMode = state.mode;
  close();
  power = true;
  if (state.model === "fx-991cw" && prevMode !== i) {
    if (prevMode === 8 && state.books[8]) {
      // Guide p.99: leaving Table clears rows & resets range while preserving f(x)/g(x) & tableType
      delete state.books[8].xs;
      delete state.books[8].start;
      delete state.books[8].end;
      delete state.books[8].step;
    }
    if (prevMode === 3) delete state.vars.MatAns;
    if (prevMode === 4) delete state.vars.VctAns;
  }
  if (i === 2) {
    state.base = 10;
  }
  cwSolverActive = false;
  cwStatCalcLabel = "";
  cwEngMode = false;
  state.mode = i;
  latch = "";
  clearEntry();
  undoStack = [];
  redoStack = [];
  save();
  if (i >= 3) ModeTools.open(i, UI);
  else refreshCwIdle();
  indicators();
}

// 991EX Authentic 4×2 Icon Menu
function chooseMode() {
  if (state.model === "fx-991cw") return cwHomeMenu();
  if (state.model === "fx-991es-plus") return esModeMenu();
  if (state.model === "fx-100ms") return msModeMenu();

  const p = openPanel("Main Menu");
  dialog.dataset.panel = "menu";
  modeMenu = true;
  let selected = Math.min(11, state.mode || 0);
  let topRow = selected >= 8 ? 1 : 0;

  function render() {
    p.replaceChildren();
    if (selected < topRow * 4) topRow = Math.floor(selected / 4);
    if (selected >= (topRow + 2) * 4) topRow = Math.floor(selected / 4) - 1;
    const shell = el("div", p, "", "mode-shell");
    el("div", shell, topRow > 0 ? "▲" : "▼", "mode-scroll-ind");
    const grid = el("div", shell, "", "chooser");
    const start = topRow * 4;
    for (let i = start; i < start + 8; i++) {
      const [label, sym] = MODES[i];
      const code = (i + 1).toString(16).toUpperCase();
      const b = btn(grid, "", () => selectMode(i), "mode-btn");
      b.innerHTML =
        '<span class="mode-icon-box">' +
        icon(sym) +
        '</span><small class="mode-code">' +
        code +
        "</small>";
      b.setAttribute("aria-label", code + ":" + label);
      b.setAttribute("aria-selected", String(i === selected));
      b.onmouseenter = () => {
        selected = i;
        grid
          .querySelectorAll(".mode-btn")
          .forEach((n, j) =>
            n.setAttribute("aria-selected", String(start + j === selected)),
          );
        footer.textContent =
          (selected + 1).toString(16).toUpperCase() + ":" + MODES[selected][0];
      };
    }
    const footer = el(
      "div",
      shell,
      (selected + 1).toString(16).toUpperCase() + ":" + MODES[selected][0],
      "mode-footer",
    );
    grid.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }

  Screen.handler = (id, mod) => {
    if (id === "on" || (mod === "shift" && id === "ac")) return false;
    if (id === "menu" && mod === "shift") {
      settings();
      return true;
    }
    if (id === "ac" || id === "menu") {
      close();
      return true;
    }
    if (id === "left") {
      selected = (selected + 11) % 12;
      render();
      return true;
    }
    if (id === "right") {
      selected = (selected + 1) % 12;
      render();
      return true;
    }
    if (id === "down") {
      selected = (selected + 4) % 12;
      render();
      return true;
    }
    if (id === "up") {
      selected = (selected + 8) % 12;
      render();
      return true;
    }
    if (id === "equals") {
      selectMode(selected);
      return true;
    }
    if (/^[1-9]$/.test(id)) {
      selectMode(+id - 1);
      return true;
    }
    const alphaCode = CODE_ALPHA_KEY[id];
    if (alphaCode && "ABC".includes(alphaCode)) {
      selectMode(9 + "ABC".indexOf(alphaCode));
      return true;
    }
    playErrorSound();
    return true;
  };
  render();
}

// 991CW Authentic 3×2 Scrolling App Home Grid (EXACT MATCH TO IMAGE 5 LCD!)
function cwHomeMenu(forceSelected) {
  const p = openPanel("HOME");
  dialog.dataset.panel = "menu";
  modeMenu = true;
  let selected =
    forceSelected !== undefined
      ? Math.max(0, Math.min(CW_APPS.length - 1, forceSelected))
      : Math.max(
          0,
          CW_APPS.findIndex((a) => a.id === state.mode),
        );
  const totalRows = Math.ceil(CW_APPS.length / 3);
  let topRow = Math.min(totalRows - 2, Math.floor(selected / 3));

  function render() {
    p.replaceChildren();
    const curRow = Math.floor(selected / 3);
    if (curRow < topRow) topRow = curRow;
    if (curRow >= topRow + 2) topRow = curRow - 1;
    topRow = Math.max(0, Math.min(totalRows - 2, topRow));

    const wrap = el("div", p, "", "cw-home-wrap");
    const grid = el("div", wrap, "", "cw-home-grid");
    const start = topRow * 3;
    for (let i = start; i < Math.min(CW_APPS.length, start + 6); i++) {
      const app = CW_APPS[i];
      const b = btn(grid, "", () => selectMode(app.id), "cw-app-tile");
      b.innerHTML = icon(app.sym, "fx-991cw") + "<span>" + app.label + "</span>";
      b.setAttribute("aria-label", app.label);
      b.setAttribute("aria-selected", String(i === selected));
      b.onmouseenter = () => {
        selected = i;
        grid
          .querySelectorAll(".cw-app-tile")
          .forEach((n, j) =>
            n.setAttribute("aria-selected", String(start + j === selected)),
          );
      };
    }
    const bar = el("div", wrap, "", "lcd-scrollbar");
    const thumb = el("div", bar, "", "lcd-scrollbar-thumb");
    const h = (2 / totalRows) * 100;
    thumb.style.height = h + "%";
    thumb.style.top = (topRow / Math.max(1, totalRows - 2)) * (100 - h) + "%";
    grid.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }

  Screen.handler = (id, mod, _t, origRawId) => {
    if (id === "on" || (mod === "shift" && id === "ac")) return false;
    if (id === "ac" || origRawId === "cw_back") {
      close();
      refreshCwIdle();
      return true;
    }
    if (id === "menu") {
      selected = 0;
      topRow = 0;
      render();
      return true;
    }
    if (id === "left") {
      selected = (selected - 1 + CW_APPS.length) % CW_APPS.length;
      render();
      return true;
    }
    if (id === "right") {
      selected = (selected + 1) % CW_APPS.length;
      render();
      return true;
    }
    if (id === "down") {
      const curRow = Math.floor(selected / 3);
      if (curRow < totalRows - 1) {
        selected = Math.min(CW_APPS.length - 1, selected + 3);
      } else {
        selected = selected % 3;
      }
      render();
      return true;
    }
    if (id === "up") {
      const curRow = Math.floor(selected / 3);
      if (curRow > 0) {
        selected = selected - 3;
      } else {
        selected = Math.min(
          CW_APPS.length - 1,
          (totalRows - 1) * 3 + (selected % 3),
        );
      }
      render();
      return true;
    }
    if (id === "pagedown") {
      const curRow = Math.floor(selected / 3);
      if (curRow < totalRows - 1) {
        const nextTop = Math.min(totalRows - 2, topRow + 2);
        topRow = nextTop;
        selected = Math.min(CW_APPS.length - 1, nextTop * 3 + (selected % 3));
      } else {
        topRow = 0;
        selected = 0;
      }
      render();
      return true;
    }
    if (id === "pageup") {
      const curRow = Math.floor(selected / 3);
      if (curRow > 0) {
        const nextTop = Math.max(0, topRow - 2);
        topRow = nextTop;
        selected = nextTop * 3 + (selected % 3);
      } else {
        topRow = Math.max(0, totalRows - 2);
        selected = CW_APPS.length - 1;
      }
      render();
      return true;
    }
    if (id === "equals") {
      selectMode(CW_APPS[selected].id);
      return true;
    }
    return true;
  };
  render();
}

// 991ES PLUS Classic 8-Mode Numbered Screen (1:COMP .. 8:VECTOR) + MODE 0 Authenticity QR (Manual p. 80)
function esModeMenu() {
  casioMenu(
    "MODE",
    [
      ES_MODES.map((m) => [
        m.code,
        m.label,
        () => selectMode(m.id),
        state.mode === m.id,
      ]),
    ],
    {
      twoCol: true,
      onZero:
        state.theme !== "classic"
          ? () => qr("https://wes.casio.com/calc/?id=991ESPLUS2ND-OPENCALC")
          : undefined,
    },
  );
}

// ==========================================================================
// fx-100MS AUTHENTIC S-V.P.A.M. MODE, CLR, LOGIC & STAT MENUS
// ==========================================================================

function msModeMenu() {
  const s = state.settings;
  casioMenu(
    "MODE",
    [
      [
        ["1", "COMP", () => selectMode(0), state.mode === 0],
        ["2", "CMPLX", () => selectMode(1), state.mode === 1],
        [
          "3",
          "SD (1-Var)",
          () => {
            (state.books[5] ||= {}).model = "One variable";
            selectMode(5);
          },
          state.mode === 5 &&
            (state.books[5]?.model || "One variable") === "One variable",
        ],
        [
          "4",
          "REG",
          () => {
            (state.books[5] ||= {}).model = "Linear";
            selectMode(5);
          },
          state.mode === 5 &&
            (state.books[5]?.model || "One variable") !== "One variable",
        ],
        ["5", "BASE", () => selectMode(2), state.mode === 2],
        ["6", "EQN", () => selectMode(9), state.mode === 9],
      ],
      [
        ["1", "Deg", () => { applySetting({ angle: "DEG" }); close(); }, s.angle === "DEG"],
        ["2", "Rad", () => { applySetting({ angle: "RAD" }); close(); }, s.angle === "RAD"],
        ["3", "Gra", () => { applySetting({ angle: "GRA" }); close(); }, s.angle === "GRA"],
      ],
      [
        [
          "1",
          "Fix",
          () =>
            casioPromptRange(
              "Fix",
              "Fix",
              0,
              9,
              (n) => {
                applySetting({ format: "Fix", digits: n });
                close();
              },
              { overlay: true },
            ),
          s.format === "Fix",
        ],
        [
          "2",
          "Sci",
          () =>
            casioPromptRange(
              "Sci",
              "Sci",
              0,
              9,
              (n) => {
                applySetting({ format: "Sci", digits: n });
                close();
              },
              { overlay: true },
            ),
          s.format === "Sci",
        ],
        [
          "3",
          "Norm",
          () =>
            casioMenu(
              "Norm",
              [
                [
                  ["1", "Norm 1", () => { applySetting({ format: "Norm", norm: 1 }); close(); }, s.format === "Norm" && s.norm === 1],
                  ["2", "Norm 2", () => { applySetting({ format: "Norm", norm: 2 }); close(); }, s.format === "Norm" && s.norm === 2],
                ],
              ],
              { header: "Norm", isSubmenu: true, overlay: true },
            ),
          s.format === "Norm",
        ],
      ],
      [
        ["1", "ab/c", () => { applySetting({ mixed: true }); close(); }, s.mixed],
        ["2", "d/c", () => { applySetting({ mixed: false }); close(); }, !s.mixed],
        ["3", "a+bi", () => { applySetting({ polar: false }); close(); }, !s.polar],
        ["4", "r∠θ", () => { applySetting({ polar: true }); close(); }, s.polar],
        ["5", "Dot", () => { applySetting({ decimalComma: false }); close(); }, !s.decimalComma],
        ["6", "Comma", () => { applySetting({ decimalComma: true }); close(); }, s.decimalComma],
      ],
    ],
    { twoCol: true, closeOnPick: false, cycleOnMenuKey: true },
  );
}

function msClearMenu() {
  casioMenu(
    "CLR",
    [
      [
        [
          "1",
          "Mcl (Memory)",
          () =>
            casioConfirm(
              "CLR",
              "Mem clear?",
              () => {
                state.vars = initial().vars;
                state.ans = 0;
                lastValue = 0;
                save();
                casioNotice("CLR", "Mem clear\nComplete", () => clearEntry());
              },
              { overlay: true },
            ),
        ],
        [
          "2",
          "Mode (Setup)",
          () =>
            casioConfirm(
              "CLR",
              "Mode clear?",
              () => {
                state.mode = 0;
                state.settings = { ...baseSettings };
                mixed = false;
                save();
                casioNotice("CLR", "Mode clear\nComplete", () => clearEntry());
              },
              { overlay: true },
            ),
        ],
        [
          "3",
          "All (Init)",
          () =>
            casioConfirm(
              "CLR",
              "Reset All?",
              () => {
                const keepTheme = state.theme,
                  keepModel = state.model;
                state = initial();
                state.theme = keepTheme;
                state.model = keepModel;
                lastValue = 0;
                save();
                casioNotice("CLR", "Reset All\nComplete", () => clearEntry());
              },
              { overlay: true },
            ),
        ],
      ],
    ],
    { closeOnPick: false },
  );
}

function msLogicMenu() {
  casioMenu(
    "LOGIC",
    [
      [
        ["1", "and", () => insert(" and ", { continue: true })],
        ["2", "or", () => insert(" or ", { continue: true })],
        ["3", "xor", () => insert(" xor ", { continue: true })],
        ["4", "xnor", () => insert(" xnor ", { continue: true })],
        ["5", "Not(", () => insert("not(□)")],
        ["6", "Neg(", () => insert("neg(□)")],
      ],
    ],
    { twoCol: true },
  );
}

function msStatEnterData(isDelete = false) {
  const book = (state.books[5] ||= { model: "One variable", rows: [] });
  if (!Array.isArray(book.rows)) book.rows = [];
  const paired = (book.model || "One variable") !== "One variable";
  const raw = expr.value.trim();
  if (!raw && !done) return;
  const src = raw || String(lastValue ?? 0);
  const [dataPart, freqPart] = src.split(";");
  const freq = freqPart !== undefined && freqPart.trim() !== ""
    ? Math.max(1, Math.round(Calc.real(Calc.evaluate(freqPart.trim(), ctx()))))
    : 1;
  const parts = dataPart.split(",").map((s) => s.trim()).filter(Boolean);
  let row;
  if (paired) {
    if (parts.length < 2) throw new Error("Enter x,y then press DT (M+).");
    const xVal = Calc.real(Calc.evaluate(parts[0], ctx()));
    const yVal = Calc.real(Calc.evaluate(parts[1], ctx()));
    row = [String(xVal), String(yVal)];
  } else {
    const xVal = Calc.real(Calc.evaluate(parts[0] || src, ctx()));
    row = [String(xVal)];
  }
  if (isDelete) {
    let left = freq;
    for (let i = book.rows.length - 1; i >= 0 && left > 0; i--) {
      const r = book.rows[i];
      if (r && r[0] === row[0] && (!paired || r[1] === row[1])) {
        book.rows.splice(i, 1);
        left--;
      }
    }
  } else {
    for (let k = 0; k < freq; k++) book.rows.push([...row]);
  }
  const parsed = book.rows.map((r) => (paired ? [Number(r[0]), Number(r[1])] : [Number(r[0])]));
  book.results = parsed.length ? ModeTools.stats(parsed, book.model || "One variable", false, null) : null;
  save();
  lastValue = book.rows.length;
  done = true;
  expr.value = "n=";
  writeScreen(String(book.rows.length), false);
  indicators();
  triggerLcdComputeAnim("eval");
}

function msStatQuickMenu(kind) {
  const book = (state.books[5] ||= { model: "One variable" });
  const res = book.results || {};
  const paired = (book.model || "One variable") !== "One variable";
  const insVal = (k) => {
    if (res[k] === undefined) throw new Error("Enter SD/REG data first (MODE 3/4).");
    insert("(" + res[k] + ")");
  };
  if (kind === "sum") {
    casioMenu(
      "S-SUM",
      [
        [
          ["1", "Σx²", () => insVal("Σx²")],
          ["2", "Σx", () => insVal("Σx")],
          ["3", "n", () => insVal("n")],
          ["4", "Σy²", () => insVal("Σy²")],
          ["5", "Σy", () => insVal("Σy")],
          ["6", "Σxy", () => insVal("Σxy")],
        ],
      ],
      { twoCol: true },
    );
  } else if (kind === "var") {
    const pages = [
      [
        ["1", "x̄", () => insVal("mean x")],
        ["2", "xσn", () => insVal("population σx")],
        ["3", "xσn-1", () => insVal("sample sx")],
        ["4", "ȳ", () => insVal("mean y")],
        ["5", "yσn", () => insVal("population σy")],
        ["6", "yσn-1", () => insVal("sample sy")],
      ],
    ];
    if (paired) {
      pages.push([
        ["1", "A", () => insVal("a")],
        ["2", "B", () => insVal("b")],
        [
          "3",
          book.model === "Quadratic" ? "C" : "r",
          () => insVal(book.model === "Quadratic" ? "c" : "r"),
        ],
        ["4", "x̂", () => insert("x̂", { continue: true })],
        ["5", "ŷ", () => insert("ŷ", { continue: true })],
      ]);
    }
    casioMenu("S-VAR", pages, { twoCol: true });
  } else {
    casioMenu(
      "DISTR",
      [
        [
          ["1", "P(", () => insert("P(□)")],
          ["2", "Q(", () => insert("Q(□)")],
          ["3", "R(", () => insert("R(□)")],
          ["4", "▸t", () => insert("▸t", { continue: true })],
        ],
      ],
      { twoCol: true },
    );
  }
}

// ==========================================================================
// 991CW EXCLUSIVE MENUS: SOLVER, VARIABLE, FUNCTION f(x)/g(x), CATALOG, FORMAT, SETTINGS, TOOLS
// ==========================================================================

function cwInsertToken(tok, opts = {}, insOpts = {}) {
  if (opts.onInsert) {
    opts.onInsert(tok);
    return;
  }
  if (opts.targetInput) {
    const inp = opts.targetInput;
    const mark = tok.indexOf("□");
    const clean = tok.replace(/□/g, "");
    const a = inp.selectionStart ?? inp.value.length;
    const b = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + clean + inp.value.slice(b);
    inp.focus({ preventScroll: true });
    const caret = mark >= 0 ? a + mark : a + clean.length;
    inp.setSelectionRange(caret, caret);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  insert(tok, insOpts);
}

function openCwSolver(initialText) {
  state.mode = 9;
  cwSolverActive = true;
  close();
  const savedEq =
    initialText !== undefined ? initialText : state.books[9]?.solverEq || "";
  expr.value = savedEq;
  done = false;
  engPower = null;
  cwEngMode = false;
  factMode = false;
  lastCoordKind = "";
  writeScreen("", false);
  setCaret(expr.value.length);
  indicators();
}

function openCwSolverInit(src, targetVar, varList) {
  const displayEq = src.includes("=") ? src : src + "=0";
  const ordered = [targetVar, ...varList.filter((v) => v !== targetVar)];
  const fields = ordered.map((k) => ({
    key: k,
    label: k + " ",
    value: Calc.format(state.vars[k] ?? 0, { norm: 2 }),
  }));
  casioForm(
    "Solver",
    "Enter Initial Value",
    fields,
    (vals) => {
      const evaluated = Object.fromEntries(
        Object.entries(vals).map(([k, v]) => [
          k,
          Calc.evaluate(v || "0", ctx()),
        ]),
      );
      const context = { ...ctx(), vars: { ...ctx().vars, ...evaluated } };
      let sol;
      try {
        sol = Calc.solve(
          src,
          Calc.real(evaluated[targetVar] ?? 0),
          context,
          targetVar,
        );
      } catch (err) {
        if (Calc.classifyError(err) === "Can't Solve") {
          cwMenu(
            "Cannot Solve",
            [
              {
                label: "Continue",
                onSelect: () => openCwSolverInit(src, targetVar, varList),
              },
              {
                label: "Exit",
                onSelect: () => openCwSolver(src),
              },
            ],
            {
              header: "Cannot Solve",
              onBack: () => openCwSolverInit(src, targetVar, varList),
              onAc: () => openCwSolver(src),
            },
          );
          return;
        }
        throw err;
      }
      Object.assign(state.vars, evaluated, { [targetVar]: sol });
      save();
      const [lhs, rhs = "0"] = src.split("=");
      const checkCtx = {
        ...context,
        vars: { ...context.vars, [targetVar]: sol },
      };
      const residual = Calc.evaluate("(" + lhs + ")-(" + rhs + ")", checkCtx);
      const resStr = Math.abs(residual) < 1e-10 ? "0" : fmt(residual);
      record(
        displayEq,
        sol,
        targetVar + "=" + fmt(sol) + " L−R=" + resStr,
        src,
      );
      casioValuePages(
        "Solver",
        [
          {
            banner: displayEq,
            mathBanner: true,
            label: targetVar + "=",
            value: sol,
            text: fmt(sol),
            subLabel: "L−R=",
            subValue: resStr,
          },
        ],
        {
          onBack: () => openCwSolverInit(src, targetVar, varList),
          onLeft: () => openCwSolverInit(src, targetVar, varList),
          onAc: () => openCwSolver(src),
          onFinish: () => openCwSolver(src),
        },
      );
    },
    {
      cwExecute: true,
      cleanValues: true,
      onBack: () => openCwSolver(src),
      onAc: () => openCwSolver(src),
    },
  );
}

function runCwSolver() {
  const src = expr.value.trim();
  if (!src) {
    playErrorSound();
    return;
  }
  const book = (state.books[9] ||= {});
  book.solverEq = src;
  save();
  const eqParts = src.split("=");
  if (eqParts.length > 2) {
    showError(new Error("Syntax ERROR"));
    return;
  }
  const cwScalarVars = ["A", "B", "C", "D", "E", "F", "x", "y", "z"];
  const found = new Set();
  function visit(n) {
    if (!n.op && cwScalarVars.includes(n.name)) found.add(n.name);
    n.args?.forEach(visit);
  }
  try {
    eqParts.forEach((part) => {
      if (part.trim()) visit(Calc.parse(part));
    });
  } catch (e) {
    showError(e);
    return;
  }
  if (!found.size) {
    showError(new Error("Variable ERROR"));
    return;
  }
  const varList = [
    ...(found.has("x") ? ["x"] : []),
    ...cwScalarVars.filter((v) => v !== "x" && found.has(v)),
  ];
  if (varList.length === 1) {
    openCwSolverInit(src, varList[0], varList);
  } else {
    cwMenu(
      "Solve Target",
      varList.map((v) => ({
        label: v,
        onSelect: () => openCwSolverInit(src, v, varList),
      })),
      {
        header: "Solve Target",
        onBack: () => openCwSolver(src),
        onAc: () => openCwSolver(src),
      },
    );
  }
}

function cwVariableMenu(opts = {}) {
  const vars = ["A", "B", "C", "D", "E", "F", "x", "y", "z"];
  const isOverlay = Boolean(opts.overlay);
  const openEditVar = (v, initialVal, parentBack) => {
    casioForm(
      "Variable " + v,
      v + "=",
      [
        {
          key: "val",
          label: v,
          value:
            initialVal !== undefined
              ? initialVal
              : Calc.format(state.vars[v] ?? 0, { norm: 2 }),
        },
      ],
      (vals, back) => {
        const val = Calc.evaluate(vals.val || "0", ctx());
        state.vars[v] = val;
        save();
        back();
        if (parentBack) parentBack();
        cwVariableMenu(opts);
      },
      {
        overlay: true,
        cleanValues: true,
      },
    );
  };
  const items = vars.map((v) => ({
    label: v + " =" + fmt(state.vars[v]),
    hasSubmenu: true,
    onSelect: (listBack) => {
      const canStore =
        !opts.targetInput &&
        !opts.onInsert &&
        (opts.storeValue !== undefined ||
          done ||
          Boolean(expr.value.trim()));
      const varActions = [];
      if (canStore) {
        varActions.push({
          label: "Store",
          onSelect: () => {
            if (opts.storeValue !== undefined) {
              state.vars[v] = opts.storeValue;
              save();
              if (isOverlay) listBack();
              else close();
              opts.onDone?.();
            } else {
              close();
              storeIntoVariable(v);
            }
          },
        });
      }
      varActions.push({
        label: "Recall",
        onSelect: () => {
          if (opts.onInsert) {
            listBack();
            opts.onInsert(v);
          } else if (opts.targetInput) {
            listBack();
            Screen.edit(opts.targetInput, v);
          } else {
            close();
            insert(v);
          }
        },
      });
      varActions.push({
        label: "Edit",
        keepOpen: true,
        onSelect: (subBack) =>
          openEditVar(v, "", () => {
            subBack();
            listBack();
          }),
      });
      cwMenu("Variable " + v, varActions, {
        overlay: true,
        isSubmenu: true,
        popup: !isOverlay,
        onAc: (b) => {
          b();
          listBack();
        },
      });
    },
  }));
  cwMenu("VARIABLE", items, {
    twoCol: true,
    visibleRows: 5,
    overlay: isOverlay,
    popup: !isOverlay,
    onKey: (id, mod, _origRawId, idx, _render, backFn) => {
      if (!mod && /^[0-9]$/.test(id)) {
        const v = vars[idx];
        if (v) {
          openEditVar(v, id, backFn);
          return true;
        }
      }
      return false;
    },
  });
}

function openCwFuncDefine(name, opts = {}) {
  const other = name === "f" ? "g" : "f";
  casioForm(
    "Define " + name + "(x)",
    name + "(x)=",
    [{ key: "body", label: name + "(x)", value: state.userFuncs[name] || "" }],
    (vals, back) => {
      const raw = vals.body.trim();
      if (raw) Calc.parse(raw);
      state.userFuncs[name] = raw;
      save();
      if (opts.onSaved) {
        if (opts.overlay) back();
        else close();
        opts.onSaved(raw);
      } else {
        if (opts.overlay) back();
        else close();
        indicators();
        refreshCwIdle();
      }
    },
    {
      overlay: Boolean(opts.overlay),
      cleanValues: true,
      submitLabel: "OK",
      onBack: opts.onBack,
      onFunc: (inp, insertCb) => {
        cwMenu(
          "FUNCTION",
          [
            {
              label: other + "(x)",
              onSelect: () =>
                insertCb ? insertCb(other + "(") : Screen.edit(inp, other + "("),
            },
          ],
          { overlay: true, isSubmenu: true },
        );
      },
    },
  );
}

function cwFunctionMenu() {
  if ([2, 6, 10, 11, 12].includes(state.mode)) {
    playErrorSound();
    return;
  }
  cwMenu(
    "FUNCTION",
    [
      { label: "f(x)", onSelect: () => insert("f(□)") },
      { label: "g(x)", onSelect: () => insert("g(□)") },
      {
        label: "Define f(x)",
        keepOpen: true,
        onSelect: () =>
          openCwFuncDefine("f", {
            onBack: () => cwFunctionMenu(),
          }),
      },
      {
        label: "Define g(x)",
        keepOpen: true,
        onSelect: () =>
          openCwFuncDefine("g", {
            onBack: () => cwFunctionMenu(),
          }),
      },
    ],
    { popup: true },
  );
}

function cwFormatMenu() {
  // Base-N mode: FORMAT cycles [Decimal] -> [Hexadecimal] -> [Binary] -> [Octal] directly (Guide pp.111-113)
  if (state.mode === 2) {
    const order = [10, 16, 2, 8];
    const nextBase = order[(order.indexOf(state.base) + 1) % order.length];
    state.base = nextBase;
    save();
    if (done) {
      showValue(lastValue);
    } else {
      indicators();
      refreshCwIdle();
    }
    return;
  }

  // Empty screen: FORMAT has no effect (Guide p.40)
  if (!done && !expr.value.trim()) return;

  const v = done ? lastValue : evaluateCurrent();
  lastValue = v;
  done = true;

  if (state.mode === 1) {
    cwMenu(
      "FORMAT",
      [
        {
          label: "Standard",
          onSelect: () => {
            engPower = null;
            cwEngMode = false;
            forcedDecimal = false;
            showValue(v, false);
          },
        },
        {
          label: "Decimal",
          onSelect: () => {
            engPower = null;
            cwEngMode = false;
            forcedDecimal = true;
            showValue(v, true);
          },
        },
        {
          label: "Rectangular Coord",
          onSelect: () => {
            engPower = null;
            cwEngMode = false;
            showValue(v, forcedDecimal, "rect");
          },
        },
        {
          label: "Polar Coord",
          onSelect: () => {
            engPower = null;
            cwEngMode = false;
            showValue(v, forcedDecimal, "polar");
          },
        },
      ],
      { popup: true },
    );
    return;
  }

  const items = [
    {
      label: "Standard",
      onSelect: () => {
        engPower = null;
        cwEngMode = false;
        forcedDecimal = false;
        mixed = state.settings.mixed;
        showValue(v, false);
      },
    },
    {
      label: "Decimal",
      onSelect: () => {
        engPower = null;
        cwEngMode = false;
        forcedDecimal = true;
        showValue(v, true);
      },
    },
    {
      label: "Improper Fraction",
      onSelect: () => {
        engPower = null;
        cwEngMode = false;
        forcedDecimal = false;
        mixed = false;
        showValue(v, false);
      },
    },
    {
      label: "Mixed Fraction",
      onSelect: () => {
        engPower = null;
        cwEngMode = false;
        forcedDecimal = false;
        mixed = true;
        showValue(v, false);
      },
    },
    {
      label: "ENG Notation",
      onSelect: () => {
        engPower = null;
        cwEngMode = true;
        engineering(false);
        indicators();
      },
    },
    {
      label: "Sexagesimal",
      onSelect: () => {
        cwEngMode = false;
        shown = "";
        dms();
      },
    },
  ];
  if (
    typeof v === "number" &&
    Number.isInteger(v) &&
    v >= 2 &&
    v <= 9999999999
  ) {
    items.push({
      label: "Prime Factor",
      onSelect: () => {
        cwEngMode = false;
        writeScreen(Calc.factors(v), true);
        factMode = true;
      },
    });
  }
  cwMenu("FORMAT", items, { popup: true });
}

function cwCatalogMenu(opts = {}, startIndex = 0) {
  const isOverlay = Boolean(opts.overlay);
  const emit = (tok, insOpts, ...popBacks) => {
    if (isOverlay) popBacks.forEach((fn) => fn?.());
    cwInsertToken(tok, opts, insOpts);
  };
  const openSub = (title, items, parentBack, subOpts = {}) => {
    cwMenu(title, items, {
      overlay: true,
      isSubmenu: true,
      popup: !isOverlay,
      onAc: (b) => {
        if (!isOverlay) {
          close();
          return;
        }
        b();
        parentBack?.();
      },
      ...subOpts,
    });
  };

  // Base-N exclusive CATALOG (Guide pp.111-114)
  if (state.mode === 2 && !opts.extraGroup) {
    cwMenu(
      "CATALOG",
      [
        {
          label: "Hex Value",
          hasSubmenu: true,
          onSelect: (topBack) =>
            openSub(
              "Hex Value",
              ["A", "B", "C", "D", "E", "F"].map((h) => ({
                label: h,
                onSelect: () => emit(h, {}, topBack),
              })),
              topBack,
              { twoCol: true },
            ),
        },
        {
          label: "Base Prefix",
          hasSubmenu: true,
          onSelect: (topBack) =>
            openSub(
              "Base Prefix",
              [
                { label: "d (Decimal)", onSelect: () => emit("d", {}, topBack) },
                {
                  label: "h (Hexadecimal)",
                  onSelect: () => emit("h", {}, topBack),
                },
                { label: "b (Binary)", onSelect: () => emit("b", {}, topBack) },
                { label: "o (Octal)", onSelect: () => emit("o", {}, topBack) },
              ],
              topBack,
            ),
        },
        {
          label: "Logic Operation",
          hasSubmenu: true,
          onSelect: (topBack) =>
            openSub(
              "Logic Operation",
              [
                {
                  label: "and",
                  onSelect: () => emit(" and ", { continue: true }, topBack),
                },
                {
                  label: "or",
                  onSelect: () => emit(" or ", { continue: true }, topBack),
                },
                {
                  label: "xor",
                  onSelect: () => emit(" xor ", { continue: true }, topBack),
                },
                {
                  label: "xnor",
                  onSelect: () => emit(" xnor ", { continue: true }, topBack),
                },
                {
                  label: "Not(",
                  onSelect: () => emit("Not(□)", {}, topBack),
                },
                {
                  label: "Neg(",
                  onSelect: () => emit("Neg(□)", {}, topBack),
                },
              ],
              topBack,
            ),
        },
      ],
      { overlay: isOverlay, popup: !isOverlay, startIndex },
    );
    return;
  }

  const topItems = [];

  // App-specific top category (Guide pp.25, 76, 90, 106, 109, 118, 125)
  if (opts.extraGroup === "spreadsheet") {
    topItems.push({
      label: "Spreadsheet",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Spreadsheet",
          [
            {
              label: "Grab",
              onSelect: () => {
                topBack();
                opts.onGrab?.();
              },
            },
            { label: "$", onSelect: () => emit("$", {}, topBack) },
            { label: ":", onSelect: () => emit(":", {}, topBack) },
            { label: "Min", onSelect: () => emit("Min(□)", {}, topBack) },
            { label: "Max", onSelect: () => emit("Max(□)", {}, topBack) },
            { label: "Mean", onSelect: () => emit("Mean(□)", {}, topBack) },
            { label: "Sum", onSelect: () => emit("Sum(□)", {}, topBack) },
          ],
          topBack,
        ),
    });
  } else if (state.mode === 1) {
    topItems.push({
      label: "Complex",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Complex",
          [
            { label: "Argument", onSelect: () => emit("Arg(□)", {}, topBack) },
            {
              label: "Conjugate",
              onSelect: () => emit("Conjg(□)", {}, topBack),
            },
            { label: "Real Part", onSelect: () => emit("ReP(□)", {}, topBack) },
            {
              label: "Imaginary Part",
              onSelect: () => emit("ImP(□)", {}, topBack),
            },
            {
              label: "∠",
              onSelect: () => emit("∠", { continue: true }, topBack),
            },
            {
              label: "▸r∠θ",
              onSelect: () => emit("▸r∠θ", { continue: true }, topBack),
            },
            {
              label: "▸a+bi",
              onSelect: () => emit("▸a+bi", { continue: true }, topBack),
            },
          ],
          topBack,
        ),
    });
  } else if (state.mode === 3) {
    topItems.push({
      label: "Matrix",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Matrix",
          [
            ...["MatA", "MatB", "MatC", "MatD", "MatAns"].map((m) => ({
              label: m,
              onSelect: () => emit(m, {}, topBack),
            })),
            {
              label: "Matrix Calc",
              hasSubmenu: true,
              onSelect: (subBack) =>
                openSub(
                  "Matrix Calc",
                  [
                    {
                      label: "Determinant",
                      onSelect: () => emit("Det(□)", {}, subBack, topBack),
                    },
                    {
                      label: "Transposition",
                      onSelect: () => emit("Trn(□)", {}, subBack, topBack),
                    },
                    {
                      label: "Identity",
                      onSelect: () => emit("Identity(□)", {}, subBack, topBack),
                    },
                    {
                      label: "Ref",
                      onSelect: () => emit("Ref(□)", {}, subBack, topBack),
                    },
                    {
                      label: "Rref",
                      onSelect: () => emit("Rref(□)", {}, subBack, topBack),
                    },
                  ],
                  subBack,
                ),
            },
          ],
          topBack,
        ),
    });
  } else if (state.mode === 4) {
    topItems.push({
      label: "Vector",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Vector",
          [
            ...["VctA", "VctB", "VctC", "VctD", "VctAns"].map((v) => ({
              label: v,
              onSelect: () => emit(v, {}, topBack),
            })),
            {
              label: "Vector Calc",
              hasSubmenu: true,
              onSelect: (subBack) =>
                openSub(
                  "Vector Calc",
                  [
                    {
                      label: "Dot Product",
                      onSelect: () =>
                        emit("•", { continue: true }, subBack, topBack),
                    },
                    {
                      label: "Angle",
                      onSelect: () => emit("Angle(□,□)", {}, subBack, topBack),
                    },
                    {
                      label: "Unit Vector",
                      onSelect: () => emit("UnitVct(□)", {}, subBack, topBack),
                    },
                  ],
                  subBack,
                ),
            },
          ],
          topBack,
        ),
    });
  } else if (state.mode === 5) {
    const book = (state.books[5] ||= { model: "One variable" });
    const paired = (book.model || "One variable") !== "One variable";
    const res = book.results || {};
    const insStat = (k, subBack, topBack) => {
      if (res[k] === undefined) throw new Error("Compute Statistics first.");
      emit("(" + res[k] + ")", {}, subBack, topBack);
    };
    topItems.push({
      label: "Statistics",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Statistics",
          [
            {
              label: "Summation",
              hasSubmenu: true,
              onSelect: (subBack) =>
                openSub(
                  "Summation",
                  (paired
                    ? ["Σx", "Σx²", "Σy", "Σy²", "Σxy", "Σx³", "Σx²y", "Σx⁴"]
                    : ["Σx", "Σx²"]
                  ).map((k) => ({
                    label: k,
                    onSelect: () => insStat(k, subBack, topBack),
                  })),
                  subBack,
                  { twoCol: true },
                ),
            },
            {
              label: "Mean/Var/Dev…",
              hasSubmenu: true,
              onSelect: (subBack) =>
                openSub(
                  "Mean/Var/Dev…",
                  (paired
                    ? [
                        ["n", "n"],
                        ["x̄", "mean x"],
                        ["σ²x", "population variance x"],
                        ["σx", "population σx"],
                        ["s²x", "sample variance x"],
                        ["sx", "sample sx"],
                        ["ȳ", "mean y"],
                        ["σ²y", "population variance y"],
                        ["σy", "population σy"],
                        ["s²y", "sample variance y"],
                        ["sy", "sample sy"],
                      ]
                    : [
                        ["n", "n"],
                        ["x̄", "mean x"],
                        ["σ²x", "population variance x"],
                        ["σx", "population σx"],
                        ["s²x", "sample variance x"],
                        ["sx", "sample sx"],
                      ]
                  ).map(([lbl, key]) => ({
                    label: lbl,
                    onSelect: () => insStat(key, subBack, topBack),
                  })),
                  subBack,
                  { twoCol: true },
                ),
            },
            paired
              ? {
                  label: "Min/Max",
                  hasSubmenu: true,
                  onSelect: (subBack) =>
                    openSub(
                      "Min/Max",
                      [
                        ["min(x)", "min x"],
                        ["max(x)", "max x"],
                        ["min(y)", "min y"],
                        ["max(y)", "max y"],
                      ].map(([lbl, key]) => ({
                        label: lbl,
                        onSelect: () => insStat(key, subBack, topBack),
                      })),
                      subBack,
                    ),
                }
              : {
                  label: "Min/Max/Quartile",
                  hasSubmenu: true,
                  onSelect: (subBack) =>
                    openSub(
                      "Min/Max/Quartile",
                      [
                        ["min(x)", "min x"],
                        ["Q₁", "Q1 x"],
                        ["Med", "median x"],
                        ["Q₃", "Q3 x"],
                        ["max(x)", "max x"],
                      ].map(([lbl, key]) => ({
                        label: lbl,
                        onSelect: () => insStat(key, subBack, topBack),
                      })),
                      subBack,
                    ),
                },
            paired
              ? {
                  label: "Regression",
                  hasSubmenu: true,
                  onSelect: (subBack) =>
                    openSub(
                      "Regression",
                      [
                        {
                          label: "a",
                          onSelect: () => insStat("a", subBack, topBack),
                        },
                        {
                          label: "b",
                          onSelect: () => insStat("b", subBack, topBack),
                        },
                        ...(book.model === "Quadratic"
                          ? [
                              {
                                label: "c",
                                onSelect: () => insStat("c", subBack, topBack),
                              },
                              {
                                label: "x̂₁",
                                onSelect: () =>
                                  emit("x̂₁", { continue: true }, subBack, topBack),
                              },
                              {
                                label: "x̂₂",
                                onSelect: () =>
                                  emit("x̂₂", { continue: true }, subBack, topBack),
                              },
                              {
                                label: "ŷ",
                                onSelect: () =>
                                  emit("ŷ", { continue: true }, subBack, topBack),
                              },
                            ]
                          : [
                              {
                                label: "r",
                                onSelect: () => insStat("r", subBack, topBack),
                              },
                              {
                                label: "x̂",
                                onSelect: () =>
                                  emit("x̂", { continue: true }, subBack, topBack),
                              },
                              {
                                label: "ŷ",
                                onSelect: () =>
                                  emit("ŷ", { continue: true }, subBack, topBack),
                              },
                            ]),
                      ],
                      subBack,
                    ),
                }
              : {
                  label: "Norm Dist",
                  hasSubmenu: true,
                  onSelect: (subBack) =>
                    openSub(
                      "Norm Dist",
                      [
                        {
                          label: "P(",
                          onSelect: () => emit("P(□)", {}, subBack, topBack),
                        },
                        {
                          label: "Q(",
                          onSelect: () => emit("Q(□)", {}, subBack, topBack),
                        },
                        {
                          label: "R(",
                          onSelect: () => emit("R(□)", {}, subBack, topBack),
                        },
                        {
                          label: "▸t",
                          onSelect: () =>
                            emit("▸t", { continue: true }, subBack, topBack),
                        },
                      ],
                      subBack,
                    ),
                },
          ],
          topBack,
        ),
    });
  } else if (state.mode === 9 && cwSolverActive) {
    topItems.push({
      label: "Equation",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Equation",
          [{ label: "=", onSelect: () => emit("=", { continue: true }, topBack) }],
          topBack,
        ),
    });
  }

  // Exact 9 Calculate CATALOG categories (Photos 11-14 + follow-up photos 1-8, Guide pp.46-60)
  const allowCoord = [0, 3, 4, 5].includes(state.mode) && !opts.extraGroup;
  const inSolver = state.mode === 9 && cwSolverActive;
  topItems.push(
    {
      label: "Func Analysis",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Func Analysis",
          [
            ...(state.mode !== 1
              ? [
                  {
                    label: "Derivative(d/dx)",
                    onSelect: () => emit("diff(□,□)", {}, topBack),
                  },
                  {
                    label: "Integration(∫)",
                    onSelect: () => emit(
                      opts.targetInput ? "integral(□,□,□)" : integralTemplate(),
                      {},
                      topBack,
                    ),
                  },
                  ...(!inSolver
                    ? [
                        {
                          label: "Summation(Σ)",
                          onSelect: () => emit("sum(□,□,□)", {}, topBack),
                        },
                      ]
                    : []),
                ]
              : []),
            {
              label: "Logarithm(logab)",
              onSelect: () => emit("log(□,□)", {}, topBack),
            },
            {
              label: "Logarithm(log)",
              onSelect: () => emit("log(□)", {}, topBack),
            },
            {
              label: "Natural Logarithm",
              onSelect: () => emit("ln(□)", {}, topBack),
            },
          ],
          topBack,
        ),
    },
    {
      label: "Probability",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Probability",
          [
            ...(state.mode !== 1
              ? [
                  {
                    label: "%",
                    onSelect: () => emit("%", { continue: true }, topBack),
                  },
                ]
              : []),
            {
              label: "Factorial(!)",
              onSelect: () =>
                opts.targetInput
                  ? emit("!", {}, topBack)
                  : wrapOperand("(□)!"),
            },
            {
              label: "Permutation(P)",
              onSelect: () => emit(" nPr ", { continue: true }, topBack),
            },
            {
              label: "Combination(C)",
              onSelect: () => emit(" nCr ", { continue: true }, topBack),
            },
            ...(!inSolver
              ? [
                  {
                    label: "Random Number",
                    onSelect: () => emit("Ran#", {}, topBack),
                  },
                  {
                    label: "Random Integer",
                    onSelect: () => emit("RanInt#(", {}, topBack),
                  },
                ]
              : []),
          ],
          topBack,
        ),
    },
    {
      label: "Numeric Calc",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Numeric Calc",
          [
            {
              label: "Absolute Value",
              onSelect: () => emit("abs(□)", {}, topBack),
            },
            {
              label: "Round Off",
              onSelect: () => emit("Rnd(", {}, topBack),
            },
          ],
          topBack,
        ),
    },
    {
      label: "Angle/Coord/Sexa",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Angle/Coord/Sexa",
          [
            {
              label: "Degrees",
              onSelect: () => emit("°", { continue: true }, topBack),
            },
            {
              label: "Radians",
              onSelect: () => emit("ʳ", { continue: true }, topBack),
            },
            {
              label: "Gradians",
              onSelect: () => emit("ᵍ", { continue: true }, topBack),
            },
            ...(allowCoord
              ? [
                  {
                    label: "Rect to Polar",
                    onSelect: () => emit("Pol(", {}, topBack),
                  },
                  {
                    label: "Polar to Rect",
                    onSelect: () => emit("Rec(", {}, topBack),
                  },
                ]
              : []),
            {
              label: "Degs Mins Secs",
              onSelect: () => emit("°", { continue: true }, topBack),
            },
          ],
          topBack,
        ),
    },
    {
      label: "Hyperbolic/Trig",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Hyperbolic/Trig",
          [
            ["sinh", "sinh(□)"],
            ["cosh", "cosh(□)"],
            ["tanh", "tanh(□)"],
            ["sinh⁻¹", "asinh(□)"],
            ["cosh⁻¹", "acosh(□)"],
            ["tanh⁻¹", "atanh(□)"],
            ["sin", "sin(□)"],
            ["cos", "cos(□)"],
            ["tan", "tan(□)"],
            ["sin⁻¹", "asin(□)"],
            ["cos⁻¹", "acos(□)"],
            ["tan⁻¹", "atan(□)"],
          ].map(([lbl, tok]) => ({
            label: lbl,
            onSelect: () => emit(tok, {}, topBack),
          })),
          topBack,
        ),
    },
    {
      label: "Engineer Symbol",
      hasSubmenu: true,
      onSelect: (topBack) =>
        engineeringPicker(
          (tok) => emit(tok, { continue: true }, topBack),
          true,
          !isOverlay,
        ),
    },
    {
      label: "Sci Constants",
      hasSubmenu: true,
      onSelect: (topBack) =>
        constantPicker(
          opts.targetInput || null,
          (tok) => emit(tok, {}, topBack),
          true,
        ),
    },
    {
      label: "Unit Conversions",
      hasSubmenu: true,
      onSelect: (topBack) =>
        conversionPicker(
          opts.targetInput || null,
          (spec) => emit(spec, { continue: true }, topBack),
          true,
        ),
    },
    {
      label: "Other",
      hasSubmenu: true,
      onSelect: (topBack) =>
        openSub(
          "Other",
          [
            { label: "Ans", onSelect: () => emit("Ans", {}, topBack) },
            { label: "π", onSelect: () => emit("π", {}, topBack) },
            { label: "e", onSelect: () => emit("e", {}, topBack) },
            { label: "√(", onSelect: () => emit("sqrt(□)", {}, topBack) },
            {
              label: "x√(",
              onSelect: () =>
                opts.targetInput
                  ? emit("root(□,□)", {}, topBack)
                  : wrapOperand("root(□,□)"),
            },
            {
              label: "⁻¹",
              onSelect: () =>
                opts.targetInput
                  ? emit("^(-1)", {}, topBack)
                  : insertPower("-1"),
            },
            {
              label: "²",
              onSelect: () =>
                opts.targetInput
                  ? emit("^2", {}, topBack)
                  : insertPower("2"),
            },
            {
              label: "^(",
              onSelect: () =>
                opts.targetInput
                  ? emit("^(", {}, topBack)
                  : insertPower(),
            },
            { label: "−", onSelect: () => emit("−", {}, topBack) },
            { label: ",", onSelect: () => emit(",", {}, topBack) },
            { label: "(", onSelect: () => emit("(", {}, topBack) },
            { label: ")", onSelect: () => emit(")", {}, topBack) },
          ],
          topBack,
          { twoCol: true, visibleRows: 4 },
        ),
    },
  );

  cwMenu("CATALOG", topItems, {
    overlay: isOverlay,
    popup: !isOverlay,
    startIndex,
  });
}

function cwToolsMenu() {
  if (state.mode === 3) {
    ModeTools.openCwMatrixList(UI, false);
    return;
  }
  if (state.mode === 4) {
    ModeTools.openCwVectorList(UI, false);
    return;
  }
  if (state.mode === 5) {
    const book = (state.books[5] ||= { model: "One variable" });
    const paired = (book.model || "One variable") !== "One variable";
    const items = paired
      ? [
          {
            label: "2-Var Results",
            onSelect: () => ModeTools.openStatCalcView(UI, { returnToCalc: true }),
          },
          {
            label: "Reg Results",
            onSelect: () => ModeTools.openStatRegView(UI, { returnToCalc: true }),
          },
          {
            label: "Select Reg Type",
            hasSubmenu: true,
            onSelect: (toolsBack) =>
              ModeTools.openCwStatRegTypePicker(UI, (modelName, lbl) => {
                book.model = modelName;
                save();
                toolsBack?.();
                showCwStatIdle(lbl);
              }),
          },
          {
            label: "Editor",
            onSelect: () => ModeTools.openStatEditor(UI),
          },
          {
            label: "Undo",
            onSelect: () => undo(!undoStack.length && redoStack.length > 0),
          },
        ]
      : [
          {
            label: "1-Var Results",
            onSelect: () => ModeTools.openStatCalcView(UI, { returnToCalc: true }),
          },
          {
            label: "Editor",
            onSelect: () => ModeTools.openStatEditor(UI),
          },
          {
            label: "Undo",
            onSelect: () => undo(!undoStack.length && redoStack.length > 0),
          },
        ];
    cwMenu("TOOLS", items, { popup: true });
    return;
  }
  if (
    [0, 1, 2].includes(state.mode) ||
    (state.mode === 9 && cwSolverActive)
  ) {
    cwMenu(
      "TOOLS",
      [
        {
          label: "Undo",
          onSelect: () => undo(!undoStack.length && redoStack.length > 0),
        },
      ],
      { popup: true },
    );
    return;
  }
  ModeTools.open(state.mode, UI);
}

function cwGetStartedScreen(parentBack) {
  Screen.overlay(
    "Get Started",
    (p, back) => {
      dialog.dataset.panel = "casio";
      const box = el("div", p, "", "cw-getstarted");
      const qrBox = el("div", box, "", "cw-getstarted-qr");
      renderQrWhenReady(qrBox, () => {
        qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
        const code = qrcode(3, "L");
        code.addData("https://wes.casio.com/fx-991CW", "Byte");
        code.make();
        qrBox.innerHTML = code
          .createSvgTag({
            cellSize: 2,
            margin: 2,
            scalable: true,
          })
          .replace("<svg ", '<svg shape-rendering="crispEdges" ')
          .replace('fill="white"', 'fill="transparent"')
          .replace('fill="black"', 'fill="var(--lcd-ink)"');
      });
      const info = el("div", box, "", "cw-getstarted-info");
      el("div", info, "CASIO fx-991CW", "cw-getstarted-model");
      el("div", info, "ID: A9F2-4B1C-80E3", "cw-getstarted-id");
      el("div", info, "ClassWiz Online", "cw-getstarted-sub");
      Screen.handler = (id, mod, _t, origRawId) => {
        if (id === "on" || id === "menu" || (mod === "shift" && id === "ac"))
          return false;
        if (id === "ac") {
          back();
          parentBack?.();
          return true;
        }
        if (id === "left" || id === "equals" || origRawId === "cw_back") {
          back();
          return true;
        }
        return true;
      };
    },
    "casio",
  );
}

function cwSettingsMenu() {
  const s = state.settings;
  const sub = (title, items, parentBack) =>
    cwMenu(title, items, {
      overlay: true,
      isSubmenu: true,
      onAc: () => close(),
    });
  const radioItem = (label, checked, fn) => ({
    label,
    radio: true,
    checked,
    onSelect: () => {
      fn();
      close();
    },
  });

  const openCalcSettings = (topBack) =>
    sub(
      "Calc Settings",
      [
        {
          label: "Input/Output",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Input/Output",
              [
                radioItem("MathI/MathO", s.output === "Math / exact", () =>
                  applySetting({ output: "Math / exact" }),
                ),
                radioItem("MathI/DecimalO", s.output === "Math / decimal", () =>
                  applySetting({ output: "Math / decimal" }),
                ),
                radioItem("LineI/LineO", s.output === "Line / exact", () =>
                  applySetting({ output: "Line / exact" }),
                ),
                radioItem("LineI/DecimalO", s.output === "Line / decimal", () =>
                  applySetting({ output: "Line / decimal" }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Angle Unit",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Angle Unit",
              [
                radioItem("Degree", s.angle === "DEG", () =>
                  applySetting({ angle: "DEG" }),
                ),
                radioItem("Radian", s.angle === "RAD", () =>
                  applySetting({ angle: "RAD" }),
                ),
                radioItem("Gradian", s.angle === "GRA", () =>
                  applySetting({ angle: "GRA" }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Number Format",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Number Format",
              [
                {
                  label: "Fix",
                  hasSubmenu: true,
                  radio: true,
                  checked: s.format === "Fix",
                  onSelect: (nb) =>
                    sub(
                      "Fix",
                      Array.from({ length: 10 }, (_, n) =>
                        radioItem(
                          String(n),
                          s.format === "Fix" && s.digits === n,
                          () => applySetting({ format: "Fix", digits: n }),
                        ),
                      ),
                      nb,
                    ),
                },
                {
                  label: "Sci",
                  hasSubmenu: true,
                  radio: true,
                  checked: s.format === "Sci",
                  onSelect: (nb) =>
                    sub(
                      "Sci",
                      Array.from({ length: 10 }, (_, n) =>
                        radioItem(
                          String(n),
                          s.format === "Sci" && s.digits === n,
                          () => applySetting({ format: "Sci", digits: n }),
                        ),
                      ),
                      nb,
                    ),
                },
                {
                  label: "Norm",
                  hasSubmenu: true,
                  radio: true,
                  checked: s.format === "Norm",
                  onSelect: (nb) =>
                    sub(
                      "Norm",
                      [
                        radioItem(
                          "Norm 1",
                          s.format === "Norm" && s.norm === 1,
                          () => applySetting({ format: "Norm", norm: 1 }),
                        ),
                        radioItem(
                          "Norm 2",
                          s.format === "Norm" && s.norm === 2,
                          () => applySetting({ format: "Norm", norm: 2 }),
                        ),
                      ],
                      nb,
                    ),
                },
              ],
              b,
            ),
        },
        {
          label: "Engineer Symbol",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Engineer Symbol",
              [
                radioItem("On", Boolean(s.engineering), () =>
                  applySetting({ engineering: true }),
                ),
                radioItem("Off", !s.engineering, () =>
                  applySetting({ engineering: false }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Fraction Result",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Fraction Result",
              [
                radioItem("Mixed Fraction", Boolean(s.mixed), () =>
                  applySetting({ mixed: true }),
                ),
                radioItem("Improper Fraction", !s.mixed, () =>
                  applySetting({ mixed: false }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Complex Result",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Complex Result",
              [
                radioItem("a+bi", !s.polar, () => applySetting({ polar: false })),
                radioItem("r∠θ", Boolean(s.polar), () =>
                  applySetting({ polar: true }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Decimal Mark",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Decimal Mark",
              [
                radioItem("Dot", !s.decimalComma, () =>
                  applySetting({ decimalComma: false }),
                ),
                radioItem("Comma", Boolean(s.decimalComma), () =>
                  applySetting({ decimalComma: true }),
                ),
              ],
              b,
            ),
        },
        {
          label: "Digit Separator",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Digit Separator",
              [
                radioItem("On", Boolean(s.groupDigits), () =>
                  applySetting({ groupDigits: true }),
                ),
                radioItem("Off", !s.groupDigits, () =>
                  applySetting({ groupDigits: false }),
                ),
              ],
              b,
            ),
        },
      ],
      topBack,
    );

  const openSystemSettings = (topBack) =>
    sub(
      "System Settings",
      [
        {
          label: "Contrast",
          keepOpen: true,
          onSelect: () => contrastScreen(),
        },
        {
          label: "Auto Power Off",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "Auto Power Off",
              [
                radioItem("10 Min", (s.autoPowerOff || 10) === 10, () =>
                  applySetting({ autoPowerOff: 10 }),
                ),
                radioItem("60 Min", s.autoPowerOff === 60, () =>
                  applySetting({ autoPowerOff: 60 }),
                ),
              ],
              b,
            ),
        },
        {
          label: "MultiLine Font",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "MultiLine Font",
              [
                radioItem("Normal Font", !s.smallFont, () =>
                  applySetting({ smallFont: false }),
                ),
                radioItem("Small Font", Boolean(s.smallFont), () =>
                  applySetting({ smallFont: true }),
                ),
              ],
              b,
            ),
        },
        {
          label: "QR Code",
          hasSubmenu: true,
          onSelect: (b) =>
            sub(
              "QR Code",
              [
                radioItem("Version 3", s.qrVersion === 3, () =>
                  applySetting({ qrVersion: 3 }),
                ),
                radioItem("Version 11", s.qrVersion !== 3, () =>
                  applySetting({ qrVersion: 11 }),
                ),
              ],
              b,
            ),
        },
      ],
      topBack,
    );

  const openCwReset = (topBack) =>
    sub(
      "Reset",
      [
        {
          label: "Settings & Data",
          keepOpen: true,
          onSelect: () =>
            casioConfirm(
              "Reset",
              "Reset Settings & Data?",
              () => {
                state.settings = { ...baseSettings };
                state.books = {};
                state.userFuncs = { f: "", g: "" };
                state.mode = 0;
                mixed = false;
                cwSolverActive = false;
                cwStatCalcLabel = "";
                save();
                clearEntry();
                cwHomeMenu();
              },
              { overlay: true },
            ),
        },
        {
          label: "Variable Memory",
          keepOpen: true,
          onSelect: () =>
            casioConfirm(
              "Reset",
              "Reset Variable Memory?",
              () => {
                state.vars = initial().vars;
                state.ans = 0;
                lastValue = 0;
                save();
                close();
                clearEntry();
              },
              { overlay: true },
            ),
        },
        {
          label: "Initialize All",
          keepOpen: true,
          onSelect: () =>
            casioConfirm(
              "Reset",
              "Initialize All?",
              () => {
                const keepTheme = state.theme,
                  keepModel = state.model;
                state = initial();
                state.theme = keepTheme;
                state.model = keepModel;
                lastValue = 0;
                cwSolverActive = false;
                cwStatCalcLabel = "";
                save();
                clearEntry();
                cwHomeMenu();
              },
              { overlay: true },
            ),
        },
      ],
      topBack,
    );

  cwMenu(
    "SETTINGS",
    [
      {
        label: "Calc Settings",
        hasSubmenu: true,
        onSelect: (b) => openCalcSettings(b),
      },
      {
        label: "System Settings",
        hasSubmenu: true,
        onSelect: (b) => openSystemSettings(b),
      },
      {
        label: "Reset",
        hasSubmenu: true,
        onSelect: (b) => openCwReset(b),
      },
      {
        label: "Get Started",
        hasSubmenu: true,
        onSelect: (b) => cwGetStartedScreen(b),
      },
    ],
    { popup: true },
  );
}

// ==========================================================================
// 991ES PLUS CLASSIC MENUS (SETUP, HYP, DRG▸, SHIFT+1..5 QUICK MENUS)
// ==========================================================================

function esHypMenu(fromOptn = false) {
  casioMenu(
    "Hyperbolic Func",
    [
      [
        ["1", "sinh", () => insert("sinh(")],
        ["2", "cosh", () => insert("cosh(")],
        ["3", "tanh", () => insert("tanh(")],
        ["4", "sinh⁻¹", () => insert("asinh(")],
        ["5", "cosh⁻¹", () => insert("acosh(")],
        ["6", "tanh⁻¹", () => insert("atanh(")],
      ],
    ],
    { twoCol: true, overlay: fromOptn, isSubmenu: fromOptn },
  );
}

function esDrgMenu(fromOptn = false) {
  casioMenu(
    "Angle Unit",
    [
      [
        ["1", "°", () => insert("°", { continue: true })],
        ["2", "ʳ", () => insert("ʳ", { continue: true })],
        ["3", "ᵍ", () => insert("ᵍ", { continue: true })],
      ],
    ],
    { overlay: fromOptn, isSubmenu: fromOptn },
  );
}

// ==========================================================================
// AUTHENTIC 4-PAGE CASIO SETUP MENU (991EX & shared Calc Settings)
// ==========================================================================

function applySetting(patch) {
  Object.assign(state.settings, patch);
  mixed = state.settings.mixed;
  save();
  forcedDecimal = state.settings.output.includes("decimal");
  if (!done && !isMathLive() && /[⟪⟫]/.test(expr.value)) {
    expr.value = entryNotation(expr.value);
  }
  if (done) showValue(lastValue);
  else renderNotation();
  indicators();
}

function contrastScreen() {
  Screen.overlay(
    "Contrast",
    (p) => {
      dialog.dataset.panel = "casio";
      function render() {
        p.replaceChildren();
        const box = el("div", p, "", "contrast-shell");
        el("div", box, "CONTRAST");
        const track = el("div", box, "", "contrast-track");
        el("span", track, "LIGHT ◀");
        const blocks = el("div", track, "", "contrast-blocks");
        const lvl = state.settings.contrast ?? 3;
        for (let i = 0; i < 7; i++) {
          const blk = el("div", blocks, "", "contrast-block" + (i <= lvl ? " on" : ""));
          blk.style.cursor = "pointer";
          blk.onclick = () => {
            applySetting({ contrast: i });
            render();
          };
        }
        el("span", track, "▶ DARK");
      }
      Screen.handler = (id, mod, _t, origRawId) => {
        if (
          id === "menu" ||
          id === "on" ||
          origRawId === "cw_settings" ||
          (mod === "shift" && id === "ac")
        )
          return false;
        const lvl = state.settings.contrast ?? 3;
        if (id === "left") {
          applySetting({ contrast: Math.max(0, lvl - 1) });
          render();
          return true;
        }
        if (id === "right") {
          applySetting({ contrast: Math.min(6, lvl + 1) });
          render();
          return true;
        }
        if (origRawId === "cw_back") {
          Screen.back();
          return true;
        }
        if (id === "ac" || id === "equals") {
          close();
          return true;
        }
        return true;
      };
      render();
    },
    "casio",
  );
}

function openDiagnostics() {
  const panel = openPanel("Diagnostic");
  dialog.dataset.panel = "diagnostic";
  const displayPatterns = ["dark", "clear", "checker", "inverse"];
  const powerKeys = [
    ["1", "1"], ["shift", "SHIFT"], ["5", "5"], ["9", "9"],
    ["rp", ")"], ["log", "log"], ["x", "x"], ["0", "0"],
  ];
  const allKeys = [
    "shift", "alpha", "up", "right", "menu", "optn", "calc", "left", "down",
    ...KEYS_EX.slice(2).map(([id]) => id),
  ];
  const checked = new Set();
  let stage = "entry";
  let standard = false;
  let pattern = 0;
  let keyCount = 0;
  let contrast = state.settings.contrast ?? 3;

  function leave() {
    latch = "";
    close();
    renderNotation();
  }

  function render() {
    panel.replaceChildren();
    const screen = el("div", panel, "", "diagnostic-screen");

    if (stage === "entry") {
      el("div", screen, "DIAGNOSTIC");
      el("div", screen, "Press AC", "diagnostic-footer");
    } else if (stage === "menu") {
      el("div", screen, "Diagnostic tests");
      const rows = el("div", screen, "", "diagnostic-options");
      for (const item of ["1 LCD display", "2 Simulator info", "3 Key test", "4 Contrast"]) {
        el("div", rows, item);
      }
      el("div", screen, "AC to exit", "diagnostic-footer");
    } else if (stage === "precision") {
      const input = "8888888888888888";
      const result = Number(input).toExponential(9).replace("e+", "×10^");
      el("div", screen, input);
      const answer = el("div", screen, "", "diagnostic-number");
      answer.append(typesetAnswer(result) || result);
      el("div", screen, "SHIFT for LCD test", "diagnostic-footer");
    } else if (stage === "display") {
      screen.dataset.pattern = displayPatterns[pattern];
      screen.setAttribute("aria-label", "LCD display test, " + displayPatterns[pattern]);
    } else if (stage === "info") {
      el("div", screen, "OpenCalc");
      el("div", screen, "fx-991EX simulator");
      el("div", screen, standard ? "AC for key test" : "AC to exit", "diagnostic-footer");
    } else if (stage === "keys") {
      el("div", screen, "Key test");
      el("div", screen, String(keyCount).padStart(2, "0"), "diagnostic-number");
      const next = $(`#keypad button[data-key="${allKeys[keyCount]}"]`);
      if (next) el("div", screen, "Next: " + next.getAttribute("aria-label"), "diagnostic-footer");
    } else if (stage === "power") {
      el("div", screen, "Power and key test");
      const keys = el("div", screen, "", "diagnostic-power-keys");
      for (const [id, label] of powerKeys) {
        el("span", keys, label, checked.has(id) ? "checked" : "");
      }
      const message = checked.size === powerKeys.length
        ? isSolarActive() ? "Solar active" : "Battery active"
        : "Press each key";
      const footer = el("div", screen, message, "diagnostic-footer");
      if (checked.size === powerKeys.length) footer.id = "diagnostic-power-source";
    } else if (stage === "contrast") {
      screen.style.opacity = String((contrast + 2) / 8);
      el("div", screen, "Contrast preview");
      el("div", screen, "◀  " + contrast + "  ▶", "diagnostic-number");
      el("div", screen, "Press AC", "diagnostic-footer");
    } else {
      el("div", screen, "TEST OK");
      el("div", screen, "Press AC", "diagnostic-footer");
    }
    return screen;
  }

  Screen.handler = (id) => {
    if (id === "on") {
      leave();
      return true;
    }
    if (stage === "entry" && id === "6") stage = "menu";
    else if (stage === "entry" && id === "8") stage = "power";
    else if (stage === "entry" && id === "9") {
      standard = true;
      stage = "precision";
    } else if (stage === "menu" && /^[1-4]$/.test(id)) {
      stage = ["display", "info", "keys", "contrast"][Number(id) - 1];
    } else if (stage === "precision" && id === "shift") stage = "display";
    else if (stage === "display" && id === "shift") {
      pattern++;
      if (pattern === displayPatterns.length) {
        if (standard) stage = "info";
        else {
          pattern = 0;
          stage = "menu";
        }
      }
    } else if (stage === "info" && standard && id === "ac") stage = "keys";
    else if (stage === "keys" && id === allKeys[keyCount]) {
      keyCount++;
      if (keyCount === allKeys.length) stage = standard ? "contrast" : "complete";
    } else if (stage === "power" && powerKeys.some(([key]) => key === id)) {
      checked.add(id);
    } else if (stage === "contrast" && (id === "left" || id === "right")) {
      contrast = Math.max(0, Math.min(6, contrast + (id === "left" ? -1 : 1)));
    } else if (stage === "contrast" && standard && id === "ac") stage = "complete";
    else if (id === "ac") {
      leave();
      return true;
    } else return true;
    render();
    return true;
  };

  const entry = render();
  setTimeout(() => {
    if (dialog.open && dialog.dataset.panel === "diagnostic" && panel.firstChild === entry) leave();
  }, 5500);
}

function settings() {
  const s = state.settings;
  const sub = (title, header, items) =>
    casioMenu(title, [items], {
      header,
      isSubmenu: true,
      overlay: true,
      closeOnPick: true,
    });

  if (state.model === "fx-991es-plus") {
    // Official CASIO fx-991ES PLUS (2nd Ed) 2-page 2-column SETUP menu (Manual pp. 11–14)
    casioMenu(
      "SETUP",
      [
        [
          [
            "1",
            "MthIO",
            () =>
              sub("MthIO", "", [
                ["1", "MathO", () => { applySetting({ output: "Math / exact" }); close(); }, s.output === "Math / exact"],
                ["2", "LineO", () => { applySetting({ output: "Math / decimal" }); close(); }, s.output === "Math / decimal"],
              ]),
            s.output.startsWith("Math"),
          ],
          [
            "2",
            "LineIO",
            () => {
              applySetting({ output: "Line / decimal" });
              close();
            },
            s.output.startsWith("Line"),
          ],
          ["3", "Deg", () => { applySetting({ angle: "DEG" }); close(); }, s.angle === "DEG"],
          ["4", "Rad", () => { applySetting({ angle: "RAD" }); close(); }, s.angle === "RAD"],
          ["5", "Gra", () => { applySetting({ angle: "GRA" }); close(); }, s.angle === "GRA"],
          [
            "6",
            "Fix",
            () =>
              casioPromptRange(
                "Fix",
                "Fix 0~9?",
                0,
                9,
                (n) => {
                  applySetting({ format: "Fix", digits: n });
                  close();
                },
                { overlay: true },
              ),
            s.format === "Fix",
          ],
          [
            "7",
            "Sci",
            () =>
              casioPromptRange(
                "Sci",
                "Sci 0~9?",
                0,
                9,
                (n) => {
                  applySetting({ format: "Sci", digits: n });
                  close();
                },
                { overlay: true },
              ),
            s.format === "Sci",
          ],
          [
            "8",
            "Norm",
            () =>
              sub("Norm", "Norm 1~2?", [
                ["1", "Norm 1", () => { applySetting({ format: "Norm", norm: 1 }); close(); }, s.format === "Norm" && s.norm === 1],
                ["2", "Norm 2", () => { applySetting({ format: "Norm", norm: 2 }); close(); }, s.format === "Norm" && s.norm === 2],
              ]),
            s.format === "Norm",
          ],
        ],
        [
          ["1", "ab/c", () => { applySetting({ mixed: true }); close(); }, s.mixed],
          ["2", "d/c", () => { applySetting({ mixed: false }); close(); }, !s.mixed],
          [
            "3",
            "CMPLX",
            () =>
              sub("CMPLX", "", [
                ["1", "a+bi", () => { applySetting({ polar: false }); close(); }, !s.polar],
                ["2", "r∠θ", () => { applySetting({ polar: true }); close(); }, s.polar],
              ]),
          ],
          [
            "4",
            "STAT",
            () =>
              sub("STAT", "Frequency?", [
                [
                  "1",
                  "ON",
                  () => {
                    const book = (state.books[5] ||= {});
                    if (book.frequency !== "On") {
                      book.frequency = "On";
                      book.rows = [];
                      book.results = null;
                    }
                    save();
                    close();
                  },
                  state.books[5]?.frequency === "On",
                ],
                [
                  "2",
                  "OFF",
                  () => {
                    const book = (state.books[5] ||= {});
                    if (book.frequency !== "Off") {
                      book.frequency = "Off";
                      book.rows = [];
                      book.results = null;
                    }
                    save();
                    close();
                  },
                  state.books[5]?.frequency !== "On",
                ],
              ]),
          ],
          [
            "5",
            "Disp",
            () =>
              sub("Disp", "", [
                ["1", "Dot", () => { applySetting({ decimalComma: false }); close(); }, !s.decimalComma],
                ["2", "Comma", () => { applySetting({ decimalComma: true }); close(); }, s.decimalComma],
              ]),
          ],
          ["6", "◀CONT▶", contrastScreen],
        ],
      ],
      { twoCol: true, closeOnPick: false },
    );
    return;
  }

  casioMenu(
    "SETUP",
    [
      [
        [
          "1",
          "Input/Output",
          () =>
            sub("Input/Output", "", [
              ["1", "MathI/MathO", () => { applySetting({ output: "Math / exact" }); close(); }, s.output === "Math / exact"],
              ["2", "MathI/DecimalO", () => { applySetting({ output: "Math / decimal" }); close(); }, s.output === "Math / decimal"],
              ["3", "LineI/LineO", () => { applySetting({ output: "Line / exact" }); close(); }, s.output === "Line / exact"],
              ["4", "LineI/DecimalO", () => { applySetting({ output: "Line / decimal" }); close(); }, s.output === "Line / decimal"],
            ]),
        ],
        [
          "2",
          "Angle Unit",
          () =>
            sub("Angle Unit", "", [
              ["1", "Degree", () => { applySetting({ angle: "DEG" }); close(); }, s.angle === "DEG"],
              ["2", "Radian", () => { applySetting({ angle: "RAD" }); close(); }, s.angle === "RAD"],
              ["3", "Gradian", () => { applySetting({ angle: "GRA" }); close(); }, s.angle === "GRA"],
            ]),
        ],
        [
          "3",
          "Number Format",
          () =>
            sub("Number Format", "", [
              ["1", "Fix", () => casioPromptRange("Fix", "Fix", 0, 9, (n) => { applySetting({ format: "Fix", digits: n }); close(); }, { overlay: true }), s.format === "Fix"],
              ["2", "Sci", () => casioPromptRange("Sci", "Sci", 0, 9, (n) => { applySetting({ format: "Sci", digits: n }); close(); }, { overlay: true }), s.format === "Sci"],
              [
                "3",
                "Norm",
                () =>
                  sub("Norm", "Norm", [
                    ["1", "Norm 1", () => { applySetting({ format: "Norm", norm: 1 }); close(); }, s.format === "Norm" && s.norm === 1],
                    ["2", "Norm 2", () => { applySetting({ format: "Norm", norm: 2 }); close(); }, s.format === "Norm" && s.norm === 2],
                  ]),
                s.format === "Norm",
              ],
            ]),
        ],
        [
          "4",
          "Engineer Symbol",
          () =>
            sub("Engineer Symbol", "Engineer Symbol?", [
              ["1", "On", () => { applySetting({ engineering: true }); close(); }, s.engineering],
              ["2", "Off", () => { applySetting({ engineering: false }); close(); }, !s.engineering],
            ]),
        ],
      ],
      [
        [
          "1",
          "Fraction Result",
          () =>
            sub("Fraction Result", "", [
              ["1", "ab/c", () => { applySetting({ mixed: true }); close(); }, s.mixed],
              ["2", "d/c", () => { applySetting({ mixed: false }); close(); }, !s.mixed],
            ]),
        ],
        [
          "2",
          "Complex",
          () =>
            sub("Complex", "", [
              ["1", "a+bi", () => { applySetting({ polar: false }); close(); }, !s.polar],
              ["2", "r∠θ", () => { applySetting({ polar: true }); close(); }, s.polar],
            ]),
        ],
        [
          "3",
          "Statistics",
          () =>
            sub("Statistics", "Frequency?", [
              [
                "1",
                "On",
                () => {
                  const book = (state.books[5] ||= {});
                  if (book.frequency !== "On") {
                    book.frequency = "On";
                    book.rows = [];
                    book.results = null;
                  }
                  save();
                  close();
                },
                state.books[5]?.frequency === "On",
              ],
              [
                "2",
                "Off",
                () => {
                  const book = (state.books[5] ||= {});
                  if (book.frequency !== "Off") {
                    book.frequency = "Off";
                    book.rows = [];
                    book.results = null;
                  }
                  save();
                  close();
                },
                state.books[5]?.frequency !== "On",
              ],
            ]),
        ],
        [
          "4",
          "Spreadsheet",
          () =>
            sub("Spreadsheet", "", [
              [
                "1",
                "Auto Calc",
                () =>
                  sub("Auto Calc", "Auto Calc?", [
                    ["1", "On", () => { applySetting({ sheetAuto: true }); close(); }, s.sheetAuto],
                    ["2", "Off", () => { applySetting({ sheetAuto: false }); close(); }, !s.sheetAuto],
                  ]),
              ],
              [
                "2",
                "Show Cell",
                () =>
                  sub("Show Cell", "Show Cell?", [
                    ["1", "Formula", () => { applySetting({ sheetFormula: true }); close(); }, s.sheetFormula],
                    ["2", "Value", () => { applySetting({ sheetFormula: false }); close(); }, !s.sheetFormula],
                  ]),
              ],
            ]),
        ],
      ],
      [
        [
          "1",
          "Equation/Func",
          () =>
            sub("Equation/Func", "Complex Result?", [
              ["1", "On", () => { applySetting({ equationComplex: true }); close(); }, s.equationComplex !== false],
              ["2", "Off", () => { applySetting({ equationComplex: false }); close(); }, s.equationComplex === false],
            ]),
        ],
        [
          "2",
          "Table",
          () =>
            sub("Table", "", [
              ["1", "f(x)", () => { applySetting({ tableFunctions: 1 }); close(); }, s.tableFunctions === 1],
              ["2", "f(x),g(x)", () => { applySetting({ tableFunctions: 2 }); close(); }, s.tableFunctions !== 1],
            ]),
        ],
        [
          "3",
          "Decimal Mark",
          () =>
            sub("Decimal Mark", "Decimal Mark?", [
              ["1", "Dot", () => { applySetting({ decimalComma: false }); close(); }, !s.decimalComma],
              ["2", "Comma", () => { applySetting({ decimalComma: true }); close(); }, s.decimalComma],
            ]),
        ],
        [
          "4",
          "Digit Separator",
          () =>
            sub("Digit Separator", "Digit Separator?", [
              ["1", "On", () => { applySetting({ groupDigits: true }); close(); }, s.groupDigits],
              ["2", "Off", () => { applySetting({ groupDigits: false }); close(); }, !s.groupDigits],
            ]),
        ],
      ],
      [
        [
          "1",
          "MultiLine Font",
          () =>
            sub("MultiLine Font", "", [
              ["1", "Normal Font", () => { applySetting({ smallFont: false }); close(); }, !s.smallFont],
              ["2", "Small Font", () => { applySetting({ smallFont: true }); close(); }, s.smallFont],
            ]),
        ],
        [
          "2",
          "QR Code",
          () =>
            sub("QR Code", "", [
              ["1", "Version 3", () => { applySetting({ qrVersion: 3 }); close(); }, s.qrVersion === 3],
              ["2", "Version 11", () => { applySetting({ qrVersion: 11 }); close(); }, s.qrVersion !== 3],
            ]),
        ],
        ["3", "Contrast", contrastScreen],
      ],
    ],
    { closeOnPick: false },
  );
}

// ==========================================================================
// STO, RECALL, QR, RESET, BASE-N, CALC, SOLVE & OPTN MENUS
// ==========================================================================

const VAR_KEY_MAP = {
  neg: "A",
  es_neg: "A",
  dms: "B",
  recip: "C",
  es_hyp: "C",
  ms_recip: "C",
  sin: "D",
  cos: "E",
  tan: "F",
  rp: "x",
  sd: "y",
  comma: "y",
  ms_comma: "y",
  mem: "M",
};
const ES_HEX_KEYS = new Set(["es_neg", "dms", "es_hyp", "sin", "cos", "tan"]);

function storeIntoVariable(varName) {
  const src = expr.value.trim();
  const value = evaluateCurrent();
  state.vars[varName] = value;
  state.ans = value;
  lastValue = value;
  done = true;
  expr.value = (src || "Ans") + "→" + varName;
  save();
  showValue(value);
  indicators();
  triggerLcdComputeAnim("eval");
}

function recallMenu() {
  const p = openPanel("RECALL");
  dialog.dataset.panel = "recall";
  lcdNavArrows = "";
  indicators();
  const vars =
    state.model === "fx-991cw"
      ? scalarNames
      : ["A", "B", "C", "D", "E", "F", "M", "x", "y"];
  const g = el("div", p, "", "recall-grid");
  for (const v of vars) {
    const cell = el("div", g, "", "recall-cell");
    cell.dataset.variable = v;
    const isItalic = v === "x" || v === "y" || v === "z";
    el("span", cell, v, "recall-var" + (isItalic ? " c-var" : ""));
    el("span", cell, "=", "recall-eq");
    const valSpan = el("span", cell, "", "recall-val");
    const rawVal = state.vars[v];
    if (typeof rawVal === "number" && typeof renderCompactNumber === "function") {
      valSpan.append(
        renderCompactNumber(rawVal, {
          maxChars: 7,
          sciDigits: rawVal < 0 ? 4 : 5,
        }),
      );
    } else {
      valSpan.textContent = fmt(rawVal);
    }
  }
  Screen.handler = (id, mod) => {
    if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
      return false;
    if (id === "ac") {
      close();
      return true;
    }
    const targetVar = id === "x" ? "x" : VAR_KEY_MAP[id];
    if (targetVar) {
      close();
      if (!done && expr.value.trim()) {
        insert(targetVar);
      } else {
        expr.value = targetVar;
        lastValue = state.vars[targetVar];
        done = true;
        engPower = null;
        factMode = false;
        stackedComplex = false;
        showValue(lastValue);
        triggerLcdComputeAnim("eval");
      }
      return true;
    }
    playErrorSound();
    return true;
  };
}

function loadQrLibrary() {
  if (typeof qrcode === "function") return Promise.resolve();
  if (!qrLibrary) {
    qrLibrary = new Promise((resolve, reject) => {
      const script = el("script");
      script.src = $("#qr-library").dataset.src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error("Could not load QR library"));
      };
      document.head.append(script);
    }).catch((error) => {
      qrLibrary = null;
      throw error;
    });
  }
  return qrLibrary;
}

async function renderQrWhenReady(box, render) {
  if (typeof qrcode !== "function") box.textContent = "Loading QR…";
  try {
    await loadQrLibrary();
    if (dialog.open && box.isConnected) render();
  } catch {
    if (dialog.open && box.isConnected) {
      box.textContent = "QR unavailable. Reopen to retry.";
    }
  }
}

function qr(payload) {
  const wasOpen = dialog.open;
  const mount = (p, backFn) => {
    dialog.dataset.panel = "qr";
    let text;
    if (typeof payload === "string") {
      text = payload;
    } else {
      const rawExpr = expr.value.trim();
      const texExpr =
        rawExpr && typeof exprToLatex === "function"
          ? exprToLatex(rawExpr)
          : rawExpr;
      const rawAns = shown || fmt(state.ans);
      const texAns =
        rawAns && typeof answerToLatex === "function"
          ? answerToLatex(rawAns)
          : rawAns;
      if (rawExpr && !done) {
        text = texExpr;
      } else if (rawExpr && done) {
        text = texExpr + " = " + texAns;
      } else {
        text = texAns || "0";
      }
    }
    if (!text) text = "0";
    const limit = state.settings.qrVersion === 3 ? 50 : 300;
    const chunks = [];
    let page = 0,
      contrast = 0;
    const box = el("div", p, "", "qr-image");
    renderQrWhenReady(box, () => {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
      let part = "",
        length = 0;
      for (const ch of text) {
        const size = qrcode.stringToBytes(ch).length;
        if (length + size > limit && part) {
          chunks.push(part);
          part = "";
          length = 0;
        }
        part += ch;
        length += size;
      }
      chunks.push(part);
      draw();
    });
    function draw() {
      const code = qrcode(0, "L");
      code.addData(chunks[page], "Byte");
      code.make();
      const svg = code
        .createSvgTag({
          cellSize: 4,
          margin: 12,
          scalable: true,
        })
        .replace("<svg ", '<svg shape-rendering="crispEdges" ')
        .replace('fill="white"', 'fill="transparent"')
        .replace('fill="black"', 'fill="var(--lcd-ink)"');
      box.innerHTML = svg;
      box.dataset.qrPayload = chunks[page];
      box.style.opacity = String(1 - contrast * 0.06);
      lcdNavArrows =
        chunks.length > 1
          ? (page > 0 ? "▲" : "") + (page < chunks.length - 1 ? "▼" : "")
          : "";
      indicators();
    }
    Screen.handler = (id, mod, _t, origRawId) => {
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (
        id === "ac" ||
        origRawId === "cw_back" ||
        (mod === "shift" && id === "optn") ||
        (state.model === "fx-991cw" && mod === "shift" && origRawId === "cw_x")
      ) {
        backFn();
        return true;
      }
      if (["up", "down", "left", "right", "equals"].includes(id)) {
        if (id === "left" || id === "right")
          contrast = Math.max(0, Math.min(5, contrast + (id === "left" ? 1 : -1)));
        else if (chunks.length > 1)
          page = (page + (id === "up" ? -1 : 1) + chunks.length) % chunks.length;
        if (chunks.length) draw();
        return true;
      }
      return true;
    };
  };
  if (wasOpen) Screen.overlay("QR Code", mount, "qr");
  else mount(openPanel("QR Code"), () => close());
}

function resetMenu() {
  if (state.model === "fx-991es-plus") {
    // Official fx-991ES PLUS SHIFT+9 (CLR) menu (Manual pp. 4, 14, 26)
    casioMenu(
      "Clear",
      [
        [
          [
            "1",
            "Setup",
            () =>
              casioConfirm(
                "Clear",
                "Setup Clear?",
                () => {
                  state.settings = { ...baseSettings };
                  mixed = false;
                  state.mode = 0;
                  save();
                  casioNotice("Clear", "Complete\nPress AC Key", () => clearEntry());
                },
                { overlay: true },
              ),
          ],
          [
            "2",
            "Memory",
            () =>
              casioConfirm(
                "Clear",
                "Memory Clear?",
                () => {
                  state.vars = initial().vars;
                  state.ans = 0;
                  lastValue = 0;
                  save();
                  casioNotice("Clear", "Complete\nPress AC Key", () => clearEntry());
                },
                { overlay: true },
              ),
          ],
          [
            "3",
            "All",
            () =>
              casioConfirm(
                "Clear",
                "Reset All?",
                () => {
                  const keepTheme = state.theme,
                    keepModel = state.model;
                  state = initial();
                  state.theme = keepTheme;
                  state.model = keepModel;
                  lastValue = 0;
                  save();
                  casioNotice("Clear", "Reset All\nPress AC Key", () =>
                    clearEntry(),
                  );
                },
                { overlay: true },
              ),
          ],
        ],
      ],
      { header: "Clear?", closeOnPick: false },
    );
    return;
  }
  casioMenu(
    "Reset",
    [
      [
        [
          "1",
          "Setup Data",
          () =>
            casioConfirm(
              "Reset",
              "Reset Setup Data?",
              () => {
                state.settings = { ...baseSettings };
                mixed = false;
                save();
                casioNotice("Reset", "Setup Data\nComplete", () => clearEntry());
              },
              { overlay: true },
            ),
        ],
        [
          "2",
          "Memory",
          () =>
            casioConfirm(
              "Reset",
              "Reset Memory?",
              () => {
                state.vars = initial().vars;
                state.ans = 0;
                lastValue = 0;
                save();
                casioNotice("Reset", "Memory\nComplete", () => clearEntry());
              },
              { overlay: true },
            ),
        ],
        [
          "3",
          "Initialize All",
          () =>
            casioConfirm(
              "Reset",
              "Initialize All?",
              () => {
                const keepTheme = state.theme,
                  keepModel = state.model;
                state = initial();
                state.theme = keepTheme;
                state.model = keepModel;
                lastValue = 0;
                save();
                casioNotice("Reset", "Initialize All\nComplete", () =>
                  clearEntry(),
                );
              },
              { overlay: true },
            ),
        ],
      ],
    ],
    { closeOnPick: false },
  );
}

function setBase(b) {
  if (isExBaseMode()) {
    const source = expr.value;
    if (!done && !source.trim()) {
      state.base = b;
      writeClassWizBase(0);
      indicators();
      save();
      return;
    }
    const value = evaluateCurrent();
    // Keep the radix that produced the original input through successive conversions.
    if (source.trim()) {
      exInputBase ??= state.base;
      if (!done) record(source, value, formatClassWizBase(value, state.base), source);
    }
    state.base = b;
    state.ans = value;
    lastValue = value;
    done = true;
    showValue(value);
    save();
    return;
  }
  if (done) {
    state.base = b;
    showValue(lastValue);
    save();
    return;
  }
  if (expr.value.trim()) {
    const v = evaluateCurrent();
    state.base = b;
    state.ans = v;
    lastValue = v;
    done = true;
    showValue(v);
    save();
    return;
  }
  state.base = b;
  save();
  clearEntry();
}

/**
 * Authentic Casio fx-991EX single-variable-at-a-time bottom prompt (Photos 1, 2, 3):
 * - Top: math-typeset equation (e.g. `6x+5A` or `6x+5A−6`, never forcing `=0`).
 * - Top bar: ▲ / ▼ when multiple variables exist.
 * - Bottom: full-width dark bar `x =6` when navigating; plain transparent `x =65|` with blinking caret when typing (ZERO white box!).
 */
function casioVarPrompt(title, eqSrc, varList, onSubmit, opts = {}) {
  const p = openPanel(title);
  dialog.dataset.panel = "casio";
  const rawValues = varList.map((k) => state.vars[k] ?? 0);
  const toEvalStr = (val) => {
    if (math.isComplex(val)) {
      return Calc.format(val, {
        norm: 2,
        polar: false,
        decimalComma: false,
        groupDigits: false,
      });
    }
    return String(val ?? 0);
  };
  let cur = Math.max(0, Math.min(varList.length - 1, opts.startIndex || 0));
  let editing = false;
  let draft = "";
  let caretPos = 0;

  function commitDraft() {
    if (!editing) return;
    if (draft.trim() !== "") {
      const val = Calc.evaluate(draft.trim(), ctx());
      rawValues[cur] = val;
    }
    editing = false;
    draft = "";
    caretPos = 0;
  }

  function render() {
    p.replaceChildren();
    lcdNavArrows =
      varList.length > 1
        ? (cur > 0 ? "▲" : "") + (cur < varList.length - 1 ? "▼" : "")
        : "";
    indicators();
    const wrap = el("div", p, "", "var-prompt-screen" + (opts.esPrompt ? " es-var-prompt" : ""));
    const k = varList[cur];
    const isItalic = k === "x" || k === "y" || k === "z";
    if (opts.esPrompt) {
      const top = el("div", wrap, "", "es-var-prompt-head");
      if (opts.esSolveTarget && k === opts.esSolveTarget) {
        top.textContent = "Solve for " + (k === "x" ? "X" : k === "y" ? "Y" : k);
      } else {
        top.textContent = (k === "x" ? "X" : k === "y" ? "Y" : k) + "?";
      }
      const valRow = el("div", wrap, "", "es-var-prompt-val");
      if (editing) {
        if (typeof typeset === "function") {
          valRow.append(
            typeset(draft, 10, {
              showCaret: true,
              caretStart: caretPos,
              caretEnd: caretPos + Number(draft[caretPos] === "□"),
            }),
          );
        } else {
          valRow.textContent = draft + "|";
        }
      } else {
        const txt = fmt(rawValues[cur]);
        const mathNode =
          typeof typesetAnswer === "function" ? typesetAnswer(txt, false) : null;
        if (mathNode) valRow.append(mathNode);
        else valRow.textContent = txt;
      }
      return;
    }
    const top = el("div", wrap, "", "var-prompt-eq");
    if (typeof typeset === "function") {
      top.append(typeset(eqSrc, 10, { showCaret: false }));
    } else {
      top.textContent = eqSrc;
    }
    const row = el(
      "div",
      wrap,
      "",
      "var-prompt-row" + (editing ? " editing" : " active"),
    );
    el("span", row, k, "var-prompt-name" + (isItalic ? " c-var" : ""));
    el("span", row, " =", "var-prompt-eqsign");
    const valEl = el("span", row, "", "var-prompt-val");
    if (editing) {
      if (typeof typeset === "function") {
        valEl.append(
          typeset(draft, 10, {
            showCaret: true,
            caretStart: caretPos,
            caretEnd: caretPos + Number(draft[caretPos] === "□"),
          }),
        );
      } else {
        valEl.textContent = draft + "|";
      }
    } else {
      const txt = fmt(rawValues[cur]);
      const mathNode =
        typeof typesetAnswer === "function" ? typesetAnswer(txt, false) : null;
      if (mathNode) valEl.append(mathNode);
      else valEl.textContent = txt;
    }
  }

  function insertDraftToken(tok, isFrac = false) {
    if (!editing) {
      editing = true;
      draft = "";
      caretPos = 0;
    }
    const d = { draft, caret: caretPos };
    Screen.draftInsert(d, tok, isFrac);
    draft = d.draft;
    caretPos = d.caret;
    render();
  }

  const buildMap = () =>
    Object.fromEntries(varList.map((k, i) => [k, toEvalStr(rawValues[i])]));

  Screen.handler = (id, mod, _t, origRawId) => {
    if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
      return false;
    if (id === "ac") {
      if (editing) {
        editing = false;
        draft = "";
        caretPos = 0;
        render();
      } else if (opts.onAc) {
        opts.onAc();
      } else {
        close();
      }
      return true;
    }
    if (id === "up" || id === "down") {
      if (editing) {
        const d = { draft, caret: caretPos };
        if (Screen.draftMove(d, id)) {
          caretPos = d.caret;
          render();
          return true;
        }
        if (draft.includes("□")) return true;
      }
      commitDraft();
      if (id === "up" && cur > 0) cur--;
      else if (id === "down" && cur + 1 < varList.length) cur++;
      render();
      return true;
    }
    if (id === "left" || id === "right") {
      if (editing) {
        const d = { draft, caret: caretPos };
        Screen.draftMove(d, id);
        caretPos = d.caret;
        render();
      } else if (id === "left" && opts.onLeft) {
        opts.onLeft();
      } else if (id === "right" && opts.onRight) {
        opts.onRight();
      }
      return true;
    }
    if (id === "equals") {
      if (editing) {
        commitDraft();
        if (opts.solvePerRow) {
          if (cur + 1 < varList.length) cur++;
          render();
        } else if (cur + 1 < varList.length) {
          cur++;
          render();
        } else {
          onSubmit(buildMap(), cur);
        }
        return true;
      }
      if (opts.solvePerRow) {
        onSubmit(buildMap(), cur);
      } else if (cur + 1 < varList.length) {
        cur++;
        render();
      } else {
        onSubmit(buildMap(), cur);
      }
      return true;
    }
    if (id === "del") {
      if (editing) {
        const d = { draft, caret: caretPos };
        Screen.draftDelete(d);
        draft = d.draft;
        caretPos = d.caret;
        render();
      } else {
        editing = true;
        draft = "";
        caretPos = 0;
        render();
      }
      return true;
    }
    if (mod === "shift" && id === "7") {
      constantPicker(null, (tok) => insertDraftToken(tok));
      return true;
    }
    if (mod === "shift" && id === "8") {
      conversionPicker(null, (tok) => insertDraftToken(tok));
      return true;
    }
    if (id === "frac" && !mod) {
      insertDraftToken("/", true);
      return true;
    }
    const tok = Screen.resolveToken(origRawId, id, mod);
    if (tok !== null) {
      insertDraftToken(tok);
      return true;
    }
    playErrorSound();
    return true;
  };
  render();
}

function calcDialog() {
  const src = expr.value.trim();
  // On real fx-991EX: pressing CALC on an empty screen does nothing at all!
  if (!src) return;
  const expressions = src.split(":").map((part) => {
    const m = /^\s*([A-FMxyz])\s*=([^=]+)$/.exec(part);
    return { target: m?.[1], tree: Calc.parse(m ? m[2] : part) };
  });
  const vars = new Set();
  function walk(n) {
    if (!n.op && scalarNames.includes(n.name)) vars.add(n.name);
    n.args?.forEach(walk);
  }
  expressions.forEach((e) => walk(e.tree));
  if (!vars.size) {
    evaluate();
    return;
  }
  const varList = [...vars];
  const returnToEdit = (pos) => {
    close();
    expr.value = src;
    done = false;
    engPower = null;
    factMode = false;
    stackedComplex = false;
    lastCoordKind = "";
    writeScreen("", false);
    setCaret(pos);
    indicators();
  };
  casioVarPrompt(
    "CALC",
    src,
    varList,
    (vals) => {
      const evaluated = Object.fromEntries(
        Object.entries(vals).map(([k, v]) => [k, Calc.evaluate(v || "0", ctx())]),
      );
      const scope = { ...ctx().vars, ...evaluated };
      const results = expressions.map(({ target, tree }) => {
        const v = Calc.evaluate(tree, { ...ctx(), vars: scope });
        if (target) {
          scope[target] = v;
          evaluated[target] = v;
        }
        scope.Ans = v;
        return v;
      });
      Object.assign(state.vars, evaluated);
      close();
      expr.value = src;
      lastValue = results.at(-1);
      done = true;
      forcedDecimal = state.settings.output.includes("decimal");
      record(src, lastValue, showValue(lastValue), src);
      triggerLcdComputeAnim("eval");
      if (results.length > 1) {
        casioValuePages(
          "CALC",
          results.map((v, i) => ({
            banner: src.split(":")[i],
            mathBanner: true,
            label: "=",
            value: v,
          })),
          {
            onLeft: () => returnToEdit(src.length),
            onRight: () => returnToEdit(0),
            onAc: () => {
              close();
              clearEntry();
            },
          },
        );
      }
    },
    {
      esPrompt: state.model === "fx-991es-plus",
      onLeft: () => returnToEdit(src.length),
      onRight: () => returnToEdit(0),
      onAc: () => returnToEdit(src.length),
    },
  );
}

function solveDialog() {
  const rawSrc = expr.value.trim();
  if (!rawSrc) {
    playErrorSound();
    return;
  }
  const isES = state.model === "fx-991es-plus";
  // Support ES PLUS `{equation}, {solution variable}` syntax (Manual p. 38: e.g. Y=X+5,Y)
  let src = rawSrc;
  let explicitVar = null;
  const commaVarM = /^(.+?),\s*([A-FMxyzXY])\s*$/.exec(rawSrc);
  if (commaVarM) {
    src = commaVarM[1].trim();
    const rv = commaVarM[2];
    explicitVar = rv === "X" ? "x" : rv === "Y" ? "y" : rv;
  }
  // On real fx-991EX & ES PLUS: implicit `=0` is NOT appended onto the displayed expression!
  const displayEq = src;
  const found = new Set();
  function visit(n) {
    if (!n.op && scalarNames.includes(n.name)) found.add(n.name);
    n.args?.forEach(visit);
  }
  try {
    src.split("=").forEach((s) => {
      if (s.trim()) visit(Calc.parse(s));
    });
  } catch (e) {
    showError(e);
    return;
  }
  if (explicitVar && !found.has(explicitVar)) {
    showError(new Error("Variable ERROR"));
    return;
  }
  if (isES && !explicitVar && !found.has("x")) {
    showError(new Error("Variable ERROR"));
    return;
  }
  if (!found.size) found.add("x");
  let varList = [...found];
  const esSolveTarget = isES ? explicitVar || "x" : explicitVar || null;
  if (esSolveTarget && varList.includes(esSolveTarget)) {
    // On ES PLUS, non-target variables are prompted first, then `Solve for X` last (Manual pp. 39–40)!
    varList = [...varList.filter((v) => v !== esSolveTarget), esSolveTarget];
  }

  const returnToEdit = (pos) => {
    close();
    expr.value = rawSrc;
    done = false;
    engPower = null;
    factMode = false;
    stackedComplex = false;
    lastCoordKind = "";
    writeScreen("", false);
    setCaret(pos);
    indicators();
  };
  const clearAfterSolve = () => {
    close();
    clearEntry();
  };

  casioVarPrompt(
    "SOLVE",
    displayEq,
    varList,
    (vals, targetIdx) => {
      const targetVar = esSolveTarget || varList[targetIdx] || varList[0];
      // Show authentic real fx-991EX / ES PLUS brief blank solving pause (~480ms) while computing
      const solvingPanel = openPanel("SOLVE");
      dialog.dataset.panel = "casio";
      lcdNavArrows = "";
      indicators();
      solvingPanel.replaceChildren();
      Screen.handler = (id, mod) => {
        if (id === "menu" || id === "on" || (mod === "shift" && id === "ac")) {
          clearTimeout(solveTimer);
          solveTimer = null;
          return false;
        }
        if (id === "ac") {
          clearTimeout(solveTimer);
          solveTimer = null;
          returnToEdit(rawSrc.length);
          return true;
        }
        return true;
      };
      clearTimeout(solveTimer);
      solveTimer = setTimeout(() => {
        solveTimer = null;
        try {
          const evaluated = Object.fromEntries(
            Object.entries(vals).map(([k, v]) => [
              k,
              Calc.evaluate(v || "0", ctx()),
            ]),
          );
          const context = { ...ctx(), vars: { ...ctx().vars, ...evaluated } };
          const sol = Calc.solve(
            src,
            Calc.real(evaluated[targetVar] ?? 0),
            context,
            targetVar,
          );
          Object.assign(state.vars, evaluated, { [targetVar]: sol });
          save();
          const [lhs, rhs = "0"] = src.split("=");
          const checkCtx = {
            ...context,
            vars: { ...context.vars, [targetVar]: sol },
          };
          const residual = Calc.evaluate("(" + lhs + ")-(" + rhs + ")", checkCtx);
          const resStr = Math.abs(residual) < 1e-10 ? "0" : fmt(residual);
          record(
            displayEq,
            sol,
            targetVar + "=" + fmt(sol) + " L−R=" + resStr,
            rawSrc,
          );
          casioValuePages(
            "SOLVE",
            [
              {
                banner: displayEq,
                mathBanner: true,
                label: (isES && targetVar === "x" ? "X" : isES && targetVar === "y" ? "Y" : targetVar) + "=",
                value: sol,
                text: fmt(sol),
                subLabel: "L−R=",
                subValue: resStr,
              },
            ],
            {
              onLeft: () => returnToEdit(rawSrc.length),
              onRight: () => returnToEdit(0),
              onAc: clearAfterSolve,
              onFinish: () => solveDialog(),
            },
          );
        } catch (err) {
          if (["Can't Solve", "Cannot Solve"].includes(casioErrorName(err))) close();
          showError(err);
        }
      }, 480);
    },
    {
      solvePerRow: !isES,
      esPrompt: isES,
      esSolveTarget: isES ? esSolveTarget : null,
      onLeft: () => returnToEdit(rawSrc.length),
      onRight: () => returnToEdit(0),
      onAc: () => returnToEdit(rawSrc.length),
    },
  );
}

function optionMenu(forcedMode = null) {
  const m = forcedMode !== null ? forcedMode : state.mode;
  const isES = state.model === "fx-991es-plus";

  // Authentic CASIO fx-991ES PLUS Mode Menus (SHIFT+1 STAT, SHIFT+2 CMPLX, SHIFT+3 BASE, SHIFT+4 MATRIX, SHIFT+5 VECTOR)
  if (isES) {
    if (m === 1) {
      // Manual p. 46: 1:arg, 2:Conjg, 3:▸r∠θ, 4:▸a+bi
      casioMenu("CMPLX", [
        [
          ["1", "arg", () => insert("arg(")],
          ["2", "Conjg", () => insert("Conjg(")],
          ["3", "▸r∠θ", () => insert("▸r∠θ", { continue: true })],
          ["4", "▸a+bi", () => insert("▸a+bi", { continue: true })],
        ],
      ]);
      return;
    }
    if (m === 2) {
      // Manual pp. 57–58: Page 1 (1:and 2:or / 3:xor 4:xnor / 5:Not( 6:Neg(), Page 2 (1:d 2:h / 3:b 4:o)
      casioMenu(
        "BASE",
        [
          [
            ["1", "and", () => insert(" and ", { continue: true })],
            ["2", "or", () => insert(" or ", { continue: true })],
            ["3", "xor", () => insert(" xor ", { continue: true })],
            ["4", "xnor", () => insert(" xnor ", { continue: true })],
            ["5", "Not(", () => insert("Not(")],
            ["6", "Neg(", () => insert("Neg(")],
          ],
          [
            ["1", "d", () => insert("d")],
            ["2", "h", () => insert("h")],
            ["3", "b", () => insert("b")],
            ["4", "o", () => insert("o")],
          ],
        ],
        { twoCol: true },
      );
      return;
    }
    if (m === 3) {
      // Manual pp. 62–64: 1:Dim 2:Data / 3:MatA 4:MatB / 5:MatC 6:MatAns / 7:det 8:Trn
      casioMenu(
        "MATRIX",
        [
          [
            ["1", "Dim", () => ModeTools.openMatrixDefine(UI, false)],
            ["2", "Data", () => ModeTools.openMatrixEditPicker(UI, false)],
            ["3", "MatA", () => insert("MatA")],
            ["4", "MatB", () => insert("MatB")],
            ["5", "MatC", () => insert("MatC")],
            ["6", "MatAns", () => insert("MatAns")],
            ["7", "det", () => insert("det(")],
            ["8", "Trn", () => insert("Trn(")],
          ],
        ],
        { twoCol: true, closeOnPick: false },
      );
      return;
    }
    if (m === 4) {
      // Manual pp. 67–69: 1:Dim 2:Data / 3:VctA 4:VctB / 5:VctC 6:VctAns / 7:Dot
      casioMenu(
        "VECTOR",
        [
          [
            ["1", "Dim", () => ModeTools.openVectorDefine(UI, false)],
            ["2", "Data", () => ModeTools.openVectorEditPicker(UI, false)],
            ["3", "VctA", () => insert("VctA")],
            ["4", "VctB", () => insert("VctB")],
            ["5", "VctC", () => insert("VctC")],
            ["6", "VctAns", () => insert("VctAns")],
            ["7", "Dot", () => insert("•", { continue: true })],
          ],
        ],
        { twoCol: true, closeOnPick: false },
      );
      return;
    }
    if (m === 5) {
      // Manual pp. 49–53: 1:Type 2:Data / 3:Sum 4:Var / 5:Distr(or Reg) 6:MinMax
      const book = (state.books[5] ||= { model: "One variable" });
      const paired = (book.model || "One variable") !== "One variable";
      const res = book.results || {};
      const insVal = (k) => {
        if (res[k] === undefined) throw new Error("Compute Statistics first.");
        insert("(" + res[k] + ")");
      };
      const subMenu = (title, items) =>
        casioMenu(title, [items], { twoCol: true, isSubmenu: true, overlay: true });
      casioMenu(
        "STAT",
        [
          [
            ["1", "Type", () => ModeTools.openStatSelectType(UI, true)],
            ["2", "Data", () => ModeTools.openStatEditor(UI)],
            [
              "3",
              "Sum",
              () =>
                subMenu(
                  "Sum",
                  paired
                    ? [
                        ["1", "Σx²", () => insVal("Σx²")],
                        ["2", "Σx", () => insVal("Σx")],
                        ["3", "Σy²", () => insVal("Σy²")],
                        ["4", "Σy", () => insVal("Σy")],
                        ["5", "Σxy", () => insVal("Σxy")],
                        ["6", "Σx³", () => insVal("Σx³")],
                        ["7", "Σx²y", () => insVal("Σx²y")],
                        ["8", "Σx⁴", () => insVal("Σx⁴")],
                      ]
                    : [
                        ["1", "Σx²", () => insVal("Σx²")],
                        ["2", "Σx", () => insVal("Σx")],
                      ],
                ),
            ],
            [
              "4",
              "Var",
              () =>
                subMenu(
                  "Var",
                  paired
                    ? [
                        ["1", "n", () => insVal("n")],
                        ["2", "x̄", () => insVal("mean x")],
                        ["3", "σx", () => insVal("population σx")],
                        ["4", "sx", () => insVal("sample sx")],
                        ["5", "ȳ", () => insVal("mean y")],
                        ["6", "σy", () => insVal("population σy")],
                        ["7", "sy", () => insVal("sample sy")],
                      ]
                    : [
                        ["1", "n", () => insVal("n")],
                        ["2", "x̄", () => insVal("mean x")],
                        ["3", "σx", () => insVal("population σx")],
                        ["4", "sx", () => insVal("sample sx")],
                      ],
                ),
            ],
            paired
              ? [
                  "5",
                  "Reg",
                  () =>
                    subMenu("Reg", [
                      ["1", "A", () => insVal("a")],
                      ["2", "B", () => insVal("b")],
                      ...(book.model === "Quadratic"
                        ? [
                            ["3", "C", () => insVal("c")],
                            ["4", "x̂₁", () => insert("x̂₁", { continue: true })],
                            ["5", "x̂₂", () => insert("x̂₂", { continue: true })],
                            ["6", "ŷ", () => insert("ŷ", { continue: true })],
                          ]
                        : [
                            ["3", "r", () => insVal("r")],
                            ["4", "x̂", () => insert("x̂", { continue: true })],
                            ["5", "ŷ", () => insert("ŷ", { continue: true })],
                          ]),
                    ]),
                ]
              : [
                  "5",
                  "Distr",
                  () =>
                    subMenu("Distr", [
                      ["1", "P(", () => insert("P(")],
                      ["2", "Q(", () => insert("Q(")],
                      ["3", "R(", () => insert("R(")],
                      ["4", "▸t", () => insert("▸t", { continue: true })],
                    ]),
                ],
            [
              "6",
              "MinMax",
              () =>
                subMenu(
                  "MinMax",
                  paired
                    ? [
                        ["1", "minX", () => insVal("min x")],
                        ["2", "maxX", () => insVal("max x")],
                        ["3", "minY", () => insVal("min y")],
                        ["4", "maxY", () => insVal("max y")],
                      ]
                    : [
                        ["1", "minX", () => insVal("min x")],
                        ["2", "maxX", () => insVal("max x")],
                      ],
                ),
            ],
          ],
        ],
        { twoCol: true, closeOnPick: false },
      );
      return;
    }
  }

  const commonOptnPage = [
    ["1", "Hyperbolic Func", () => esHypMenu(true), false, true],
    ["2", "Angle Unit", () => esDrgMenu(true), false, true],
    [
      "3",
      "Engineer Symbol",
      () => engineeringPicker((tok) => insert(tok, { continue: true }), true),
      false,
      true,
    ],
  ];
  if (m === 1) {
    casioMenu(
      "Complex OPTN",
      [
        [
          ["1", "Argument", () => insert("Arg(")],
          ["2", "Conjugate", () => insert("Conjg(")],
          ["3", "Real Part", () => insert("ReP(")],
          ["4", "Imaginary Part", () => insert("ImP(")],
        ],
        [
          ["1", "▸r∠θ", () => insert("▸r∠θ", { continue: true })],
          ["2", "▸a+bi", () => insert("▸a+bi", { continue: true })],
        ],
        commonOptnPage,
      ],
      { closeOnPick: false },
    );
    return;
  }
  if (m === 2) {
    casioMenu("Base-N OPTN", [
      [
        ["1", "Neg(", () => insert("neg(")],
        ["2", "Not(", () => insert("not(")],
        ["3", "and", () => insert(" and ", { continue: true })],
        ["4", "or", () => insert(" or ", { continue: true })],
      ],
      [
        ["1", "xor", () => insert(" xor ", { continue: true })],
        ["2", "xnor", () => insert(" xnor ", { continue: true })],
        ["3", "d (Dec)", () => insert("d")],
        ["4", "h (Hex)", () => insert("h")],
      ],
      [
        ["1", "b (Bin)", () => insert("b")],
        ["2", "o (Oct)", () => insert("o")],
        ["3", "DEC", () => setBase(10)],
        ["4", "HEX", () => setBase(16)],
      ],
      [
        ["1", "BIN", () => setBase(2)],
        ["2", "OCT", () => setBase(8)],
      ],
    ]);
    return;
  }
  if (m === 3) {
    casioMenu(
      "Matrix OPTN",
      [
        [
          ["1", "Define Matrix", () => ModeTools.openMatrixDefine(UI), false, true],
          ["2", "Edit Matrix", () => ModeTools.openMatrixEditPicker(UI), false, true],
          ["3", "MatA", () => insert("MatA")],
          ["4", "MatB", () => insert("MatB")],
          ["5", "MatC", () => insert("MatC")],
          ["6", "MatD", () => insert("MatD")],
        ],
        [
          ["1", "MatAns", () => insert("MatAns"), false, true],
          ["2", "Determinant", () => insert("Det("), false, true],
          ["3", "Transposition", () => insert("Trn("), false, true],
          ["4", "Identity", () => insert("Identity("), false, true],
        ],
        commonOptnPage,
      ],
      { mixedTwoCol: true, closeOnPick: false },
    );
    return;
  }
  if (m === 4) {
    casioMenu(
      "Vector OPTN",
      [
        [
          ["1", "Define Vector", () => ModeTools.openVectorDefine(UI), false, true],
          ["2", "Edit Vector", () => ModeTools.openVectorEditPicker(UI), false, true],
          ["3", "VctA", () => insert("VctA")],
          ["4", "VctB", () => insert("VctB")],
          ["5", "VctC", () => insert("VctC")],
          ["6", "VctD", () => insert("VctD")],
        ],
        [
          ["1", "VctAns", () => insert("VctAns"), false, true],
          ["2", "Dot Product", () => insert("•", { continue: true }), false, true],
          ["3", "Angle", () => insert("Angle("), false, true],
          ["4", "Unit Vector", () => insert("UnitVct("), false, true],
        ],
        commonOptnPage,
      ],
      { mixedTwoCol: true, closeOnPick: false },
    );
    return;
  }
  if (m === 5) {
    const book = (state.books[5] ||= { model: "One variable" });
    const paired = (book.model || "One variable") !== "One variable";
    const res = book.results || {};
    const insVal = (k) => {
      if (res[k] === undefined) throw new Error("Compute Statistics first.");
      insert("(" + res[k] + ")");
    };
    const subMenu = (title, items) =>
      casioMenu(title, [items], { twoCol: true, isSubmenu: true, overlay: true });

    const page1 = paired
      ? [
          ["1", "Select Type", () => ModeTools.openStatSelectType(UI, true)],
          ["2", "2-Variable Calc", () => ModeTools.openStatCalcView(UI)],
          ["3", "Regression Calc", () => ModeTools.openStatRegView(UI)],
          ["4", "Data", () => ModeTools.openStatEditor(UI)],
        ]
      : [
          ["1", "Select Type", () => ModeTools.openStatSelectType(UI, true)],
          ["2", "1-Variable Calc", () => ModeTools.openStatCalcView(UI)],
          ["3", "Data", () => ModeTools.openStatEditor(UI)],
        ];
    const page2 = [
      [
        "1",
        "Summation",
        () =>
          subMenu(
            "Summation",
            paired
              ? [
                  ["1", "Σx", () => insVal("Σx")],
                  ["2", "Σx²", () => insVal("Σx²")],
                  ["3", "Σy", () => insVal("Σy")],
                  ["4", "Σy²", () => insVal("Σy²")],
                  ["5", "Σxy", () => insVal("Σxy")],
                  ["6", "Σx³", () => insVal("Σx³")],
                  ["7", "Σx²y", () => insVal("Σx²y")],
                  ["8", "Σx⁴", () => insVal("Σx⁴")],
                ]
              : [
                  ["1", "Σx", () => insVal("Σx")],
                  ["2", "Σx²", () => insVal("Σx²")],
                ],
          ),
      ],
      [
        "2",
        "Variable",
        () =>
          subMenu(
            "Variable",
            paired
              ? [
                  ["1", "n", () => insVal("n")],
                  ["2", "x̄", () => insVal("mean x")],
                  ["3", "σ²x", () => insVal("population variance x")],
                  ["4", "σx", () => insVal("population σx")],
                  ["5", "s²x", () => insVal("sample variance x")],
                  ["6", "sx", () => insVal("sample sx")],
                  ["7", "ȳ", () => insVal("mean y")],
                  ["8", "σy", () => insVal("population σy")],
                  ["9", "sy", () => insVal("sample sy")],
                ]
              : [
                  ["1", "n", () => insVal("n")],
                  ["2", "x̄", () => insVal("mean x")],
                  ["3", "σ²x", () => insVal("population variance x")],
                  ["4", "σx", () => insVal("population σx")],
                  ["5", "s²x", () => insVal("sample variance x")],
                  ["6", "sx", () => insVal("sample sx")],
                ],
          ),
      ],
      [
        "3",
        "Min/Max",
        () =>
          subMenu(
            "Min/Max",
            paired
              ? [
                  ["1", "min(x)", () => insVal("min x")],
                  ["2", "max(x)", () => insVal("max x")],
                  ["3", "min(y)", () => insVal("min y")],
                  ["4", "max(y)", () => insVal("max y")],
                ]
              : [
                  ["1", "min(x)", () => insVal("min x")],
                  ["2", "Q₁", () => insVal("Q1 x")],
                  ["3", "Med", () => insVal("median x")],
                  ["4", "Q₃", () => insVal("Q3 x")],
                  ["5", "max(x)", () => insVal("max x")],
                ],
          ),
      ],
      paired
        ? [
            "4",
            "Regression",
            () =>
              subMenu("Regression", [
                ["1", "a", () => insVal("a")],
                ["2", "b", () => insVal("b")],
                ...(book.model === "Quadratic"
                  ? [
                      ["3", "c", () => insVal("c")],
                      ["4", "x̂₁", () => insert("x̂₁", { continue: true })],
                      ["5", "x̂₂", () => insert("x̂₂", { continue: true })],
                      ["6", "ŷ", () => insert("ŷ", { continue: true })],
                    ]
                  : [
                      ["3", "r", () => insVal("r")],
                      ["4", "x̂", () => insert("x̂", { continue: true })],
                      ["5", "ŷ", () => insert("ŷ", { continue: true })],
                    ]),
              ]),
          ]
        : [
            "4",
            "Norm Dist",
            () =>
              subMenu("Norm Dist", [
                ["1", "P(", () => insert("P(□)")],
                ["2", "Q(", () => insert("Q(□)")],
                ["3", "R(", () => insert("R(□)")],
                ["4", "▸t", () => insert("▸t", { continue: true })],
              ]),
          ],
    ];
    casioMenu("Statistics OPTN", [page1, page2], { closeOnPick: false });
    return;
  }
  if (m >= 6) {
    ModeTools.open(m, UI);
    return;
  }
  // Real fx-991EX Calculate OPTN only has 1 page (1:Hyperbolic Func, 2:Angle Unit, 3:Engineer Symbol)!
  casioMenu("OPTN", [commonOptnPage], { closeOnPick: false });
}

function catalog() {
  const p = openPanel("Function catalog");
  const g = el("div", p, "", "option-grid");
  for (const [label, cmd] of [
    ["Absolute value", "abs(□)"],
    ["Summation Σ", "sum(□,□,□)"],
    ["Product Π", "prod(□,□,□)"],
    ["Integral ∫", integralTemplate()],
    ["Derivative", "diff(□,□)"],
    ["GCD", "gcd(□,□)"],
    ["LCM", "lcm(□,□)"],
    ["Int", "int(□)"],
    ["Intg", "intg(□)"],
    ["Rnd", "Rnd("],
    ["RanInt", "RanInt#("],
    ["Pol", "Pol("],
    ["Rec", "Rec("],
  ])
    btn(g, label, () => insert(cmd));
}

function guide() {
  const p = openPanel("Key guide");
  el(
    "p",
    p,
    "Gold legends use SHIFT. Pink legends use ALPHA. Arrows & = / OK navigate menus. AC / Back returns.",
    "help",
  );
  for (const [k, v] of [
    ["Enter or =", "Evaluate / OK"],
    ["Shift + Enter", "Decimal (≈)"],
    ["Escape", "AC / Back"],
    ["Backspace", "DEL / ⌫"],
    ["← → ↑ ↓", "Cursor / Replay / Scroll"],
    ["Tab", "Next template □"],
    ["F1 / F2", "SHIFT / ALPHA"],
    ["F3 / F4", "MENU / SETUP"],
    ["Ctrl or ⌘ + Z", "UNDO"],
  ]) {
    const row = el("div", p, "", "guide-row");
    el("kbd", row, k);
    el("span", row, v);
  }
}

function undo(redo = false) {
  const src = redo ? redoStack : undoStack,
    dst = redo ? undoStack : redoStack;
  if (!src.length) return;
  dst.push(entrySnapshot());
  const [v, a, b, base] = src.pop();
  expr.value = v;
  if (base !== null) state.base = base;
  edited();
  setCaret(a, b);
}

function dms() {
  if (!done) {
    insert("°");
    return;
  }
  let n = Calc.real(lastValue),
    negative = n < 0;
  n = Math.abs(n);
  let seconds = Number((n * 3600).toFixed(7)),
    deg = Math.floor(seconds / 3600);
  seconds -= deg * 3600;
  const min = Math.floor(seconds / 60);
  seconds -= min * 60;
  if (shown.includes("°")) showValue(lastValue, true);
  else
    writeScreen(
      (negative ? "−" : "") +
        deg +
        "°" +
        min +
        "′" +
        Number(seconds.toFixed(7)) +
        "″",
      false,
    );
  triggerLcdComputeAnim("ans");
}

function engineering(reverse) {
  const v = Calc.real(evaluateCurrent());
  if (v === 0) {
    engPower = 0;
  } else {
    const baseExp = 3 * Math.floor(Math.log10(Math.abs(v)) / 3);
    const candidate =
      engPower === null
        ? baseExp + (reverse ? 3 : 0)
        : engPower + (reverse ? 3 : -3);
    const absScaled = Math.abs(v) / 10 ** candidate;
    if (
      candidate >= -99 &&
      candidate <= 99 &&
      absScaled < 1e10 &&
      absScaled >= 1e-9
    ) {
      engPower = candidate;
    } else if (engPower === null) {
      engPower = baseExp;
    } else {
      return;
    }
  }
  lastValue = v;
  done = true;
  showValue(v, true);
  triggerLcdComputeAnim("ans");
}

const UI = {
  get state() {
    return state;
  },
  el,
  field,
  select,
  btn,
  openPanel,
  ctx,
  save,
  record,
  close,
  insert,
  message,
  triggerLcdComputeAnim,
  refreshCwIdle,
  showCwStatIdle,
  openCwFuncDefine,
  openCwSolver,
};

// ==========================================================================
// RAZOR-SHARP VECTOR KEYCAP & LEGEND SVG ARTWORK (MATCHES CASIO MANUAL!)
// ==========================================================================

const KEY_SVG = {
  frac:
    '<svg class="key-svg key-svg-frac" viewBox="0 0 24 22" aria-hidden="true">' +
    '<rect x="7.5" y="1.5" width="9" height="6.2" rx="0.8" fill="currentColor"/>' +
    '<line x1="3.5" y1="11" x2="20.5" y2="11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<rect x="7.5" y="14.2" width="9" height="6.2" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
    "</svg>",
  integral:
    '<svg class="key-svg key-svg-int" viewBox="0 0 34 22" aria-hidden="true">' +
    '<path d="M11 3.2c-1.4-1-3-0.3-3.4 1.6L5.5 17.5c-0.4 1.9-1.9 2.6-3.3 1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<rect x="12.2" y="1.6" width="6.2" height="5.4" rx="0.6" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<rect x="9.6" y="14.8" width="6.2" height="5.4" rx="0.6" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<rect x="20.2" y="7.5" width="8.2" height="7" rx="0.8" fill="currentColor"/>' +
    "</svg>",
  sqrt:
    '<svg class="key-svg key-svg-sqrt" viewBox="0 0 30 22" aria-hidden="true">' +
    '<polyline points="2.5,12.5 5.8,11.5 9.2,19 13.8,3.2 27.5,3.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="15.8" y="7.5" width="9" height="9" rx="0.9" fill="currentColor"/>' +
    "</svg>",
  power:
    '<svg class="key-svg key-svg-pow" viewBox="0 0 28 22" aria-hidden="true">' +
    '<text x="7.5" y="17.8" text-anchor="middle" font-size="16" font-style="italic" font-weight="700" font-family="Georgia,Times New Roman,serif" fill="currentColor">x</text>' +
    '<rect x="15.5" y="2.2" width="7.8" height="7.6" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    "</svg>",
  logb:
    '<svg class="key-svg key-svg-log" viewBox="0 0 38 22" aria-hidden="true">' +
    '<text x="11.5" y="15.5" text-anchor="middle" font-size="12.5" font-weight="700" font-family="Arial,Helvetica,sans-serif" fill="currentColor">log</text>' +
    '<rect x="21.5" y="12.4" width="5.4" height="5.4" rx="0.6" fill="none" stroke="currentColor" stroke-width="1.45"/>' +
    '<rect x="28.8" y="6.8" width="7.4" height="8.4" rx="0.8" fill="currentColor"/>' +
    "</svg>",
  cwPow:
    '<svg class="key-svg key-svg-pow" viewBox="0 0 28 22" aria-hidden="true">' +
    '<rect x="4" y="9" width="9.2" height="9.2" rx="0.9" fill="currentColor"/>' +
    '<rect x="15.4" y="2.4" width="7.8" height="7.6" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    "</svg>",
  cwSq:
    '<svg class="key-svg key-svg-pow" viewBox="0 0 28 22" aria-hidden="true">' +
    '<rect x="4" y="9" width="9.2" height="9.2" rx="0.9" fill="currentColor"/>' +
    '<text x="19.2" y="10.2" text-anchor="middle" font-size="10.5" font-weight="700" font-family="Arial,sans-serif" fill="currentColor">2</text>' +
    "</svg>",
  legMixed:
    '<svg class="leg-svg" viewBox="0 0 23 16" aria-hidden="true">' +
    '<rect x="1.2" y="4.5" width="6.2" height="7" rx="0.6" fill="currentColor"/>' +
    '<rect x="12.2" y="1.2" width="6" height="4.8" rx="0.5" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
    '<line x1="9.6" y1="8" x2="21.2" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '<rect x="12.2" y="10" width="6" height="4.8" rx="0.5" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
    "</svg>",
  legCbrt:
    '<svg class="leg-svg" viewBox="0 0 28 16" aria-hidden="true">' +
    '<text x="4.2" y="8" text-anchor="middle" font-size="7.8" font-weight="800" font-family="Arial,sans-serif" fill="currentColor">3</text>' +
    '<polyline points="5.5,10 7.8,9.2 10.2,14.2 13.8,2.2 25.5,2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="15.5" y="5.5" width="7" height="7" rx="0.7" fill="currentColor"/>' +
    "</svg>",
  legNroot:
    '<svg class="leg-svg" viewBox="0 0 28 16" aria-hidden="true">' +
    '<rect x="1.2" y="1.5" width="5.4" height="5.4" rx="0.5" fill="none" stroke="currentColor" stroke-width="1.35"/>' +
    '<polyline points="5.5,10 7.8,9.2 10.2,14.2 13.8,2.2 25.5,2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="15.5" y="5.5" width="7" height="7" rx="0.7" fill="currentColor"/>' +
    "</svg>",
  legDeriv:
    '<svg class="leg-svg" viewBox="0 0 26 16" aria-hidden="true">' +
    '<text x="8" y="6.6" text-anchor="middle" font-size="7.5" font-weight="800" font-family="Arial,sans-serif" fill="currentColor">d</text>' +
    '<line x1="2" y1="8.2" x2="14" y2="8.2" stroke="currentColor" stroke-width="1.3"/>' +
    '<text x="8" y="15" text-anchor="middle" font-size="7.5" font-weight="800" font-family="Arial,sans-serif" fill="currentColor">dx</text>' +
    '<rect x="17" y="4.2" width="7.2" height="7.6" rx="0.7" fill="currentColor"/>' +
    "</svg>",
  legSum:
    '<svg class="leg-svg leg-svg-sum" viewBox="0 0 24 24" aria-hidden="true">' +
    '<rect x="2.4" y="1.2" width="8.2" height="3.4" rx="0.35" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    '<path d="M11.2 7.1V8.45H4L7.6 12L4 15.55H11.2V16.9H1.8V15.7L5.5 12L1.8 8.3V7.1Z" fill="currentColor"/>' +
    '<rect x="2.4" y="19.4" width="8.2" height="3.4" rx="0.35" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    '<rect x="13.8" y="9.6" width="8.4" height="4.8" rx="0.6" fill="currentColor"/>' +
    "</svg>",
  legAngle:
    '<svg class="leg-svg leg-svg-angle" viewBox="0 0 16 14" aria-hidden="true">' +
    '<path d="M13.2 2L2.2 12.2H13.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>",
  legTenPow:
    '<svg class="leg-svg" viewBox="0 0 23 16" aria-hidden="true">' +
    '<text x="7.5" y="14.2" text-anchor="middle" font-size="11.5" font-weight="700" font-family="Arial,sans-serif" fill="currentColor">10</text>' +
    '<rect x="15.8" y="2.2" width="5.8" height="5.8" rx="0.6" fill="currentColor"/>' +
    "</svg>",
  legExpPow:
    '<svg class="leg-svg" viewBox="0 0 20 16" aria-hidden="true">' +
    '<text x="6.5" y="14.2" text-anchor="middle" font-size="12.5" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">e</text>' +
    '<rect x="12.6" y="2.2" width="5.8" height="5.8" rx="0.6" fill="currentColor"/>' +
    "</svg>",
  legMixedConv:
    '<svg class="leg-svg leg-svg-conv" viewBox="0 0 38 16" aria-hidden="true">' +
    '<text x="3.5" y="11" text-anchor="middle" font-size="9" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">a</text>' +
    '<text x="11.2" y="6.8" text-anchor="middle" font-size="7.2" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">b</text>' +
    '<line x1="7.5" y1="8.2" x2="14.8" y2="8.2" stroke="currentColor" stroke-width="1.2"/>' +
    '<text x="11.2" y="14.6" text-anchor="middle" font-size="7.2" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">c</text>' +
    '<path d="M18.2 8.2h7.6m-5.6-2.2l-2 2.2 2 2.2m3.6-4.4l2 2.2-2 2.2" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<text x="32.8" y="6.8" text-anchor="middle" font-size="7.2" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">d</text>' +
    '<line x1="29" y1="8.2" x2="36.5" y2="8.2" stroke="currentColor" stroke-width="1.2"/>' +
    '<text x="32.8" y="14.6" text-anchor="middle" font-size="7.2" font-style="italic" font-weight="700" font-family="Georgia,serif" fill="currentColor">c</text>' +
    "</svg>",
  legCwRecip:
    '<svg class="leg-svg" viewBox="0 0 24 16" aria-hidden="true">' +
    '<rect x="1.5" y="6.2" width="7.2" height="7.4" rx="0.7" fill="currentColor"/>' +
    '<text x="16.2" y="8" text-anchor="middle" font-size="8.2" font-weight="700" font-family="Arial,sans-serif" fill="currentColor">−1</text>' +
    "</svg>",
  cwFormat:
    '<svg class="cw-fmt-svg" viewBox="0 0 46 46" aria-hidden="true">' +
    '<path d="M12 15a14 14 0 0 1 22 0m0 0h-4.5m4.5 0v-4.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M34 31a14 14 0 0 1-22 0m0 0h4.5m-4.5 0v4.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<text x="23" y="26.2" text-anchor="middle" font-size="9.2" font-weight="700" letter-spacing="-0.3" font-family="Arial,Helvetica,sans-serif" fill="currentColor">FORMAT</text>' +
    "</svg>",
};

// ==========================================================================
// EXACT PHYSICAL KEYPAD MATRICES FOR ALL 4 CALCULATOR MODELS
// ==========================================================================

const KEYS_EX = [
  ["optn", "OPTN", "Options", "QR"],
  ["calc", "CALC", "Calculate with variables", "SOLVE", "="],
  ["integral", KEY_SVG.integral, "Definite integral", KEY_SVG.legDeriv, ":"],
  ["x", "<i>x</i>", "Variable x", KEY_SVG.legSum],
  ["frac", KEY_SVG.frac, "Fraction", KEY_SVG.legMixed],
  ["sqrt", KEY_SVG.sqrt, "Square root", KEY_SVG.legCbrt],
  ["square", "<i>x</i><sup>2</sup>", "Square", "<i>x</i><sup>3</sup>", "", "DEC"],
  ["power", KEY_SVG.power, "Power", KEY_SVG.legNroot, "", "HEX"],
  ["log", KEY_SVG.logb, "Logarithm with base", KEY_SVG.legTenPow, "", "BIN"],
  ["ln", "ln", "Natural logarithm", KEY_SVG.legExpPow, "", "OCT"],
  ["neg", "(−)", "Negative sign", "log", "[A]"],
  ["dms", "° ′ ″", "Degrees minutes seconds", "FACT", "[B]"],
  ["recip", "<i>x</i><sup>−1</sup>", "Reciprocal", "<i>x</i>!", "[C]"],
  ["sin", "sin", "Sine", "sin<sup>−1</sup>", "[D]"],
  ["cos", "cos", "Cosine", "cos<sup>−1</sup>", "[E]"],
  ["tan", "tan", "Tangent", "tan<sup>−1</sup>", "[F]"],
  ["sto", "STO", "Store variable", "RECALL"],
  ["eng", "ENG", "Engineering / i", "[" + KEY_SVG.legAngle + "]", "", "←|<i>i</i>"],
  ["lp", "(", "Left parenthesis", "Abs"],
  ["rp", ")", "Right parenthesis", ",", "<i>x</i>"],
  ["sd", "S⇔D", "Standard to decimal", KEY_SVG.legMixedConv, "<i>y</i>"],
  ["mem", "M+", "Add to memory", "M−", "M"],
  ["7", "7", "Seven", "CONST"],
  ["8", "8", "Eight", "CONV"],
  ["9", "9", "Nine", "RESET"],
  ["del", "DEL", "Delete", "INS", "UNDO"],
  ["ac", "AC", "All clear", "OFF"],
  ["4", "4", "Four"],
  ["5", "5", "Five"],
  ["6", "6", "Six"],
  ["mul", "×", "Multiply", "nPr"],
  ["div", "÷", "Divide", "nCr"],
  ["1", "1", "One"],
  ["2", "2", "Two"],
  ["3", "3", "Three"],
  ["plus", "+", "Add", "Pol"],
  ["minus", "−", "Subtract", "Rec"],
  ["0", "0", "Zero", "Rnd"],
  ["dot", "•", "Decimal point", "Ran#", "RanInt"],
  ["exp", "×10<sup><i>x</i></sup>", "Scientific exponent", "<i>π</i>", "<i>e</i>"],
  ["ans", "Ans", "Previous answer", "%"],
  ["equals", "=", "Evaluate", "≈"],
];

const KEYS_ES = [
  ["calc", "CALC", "Calculate with variables", "SOLVE", "="],
  ["integral", KEY_SVG.integral, "Definite integral", KEY_SVG.legDeriv, ":"],
  ["recip", "<i>x</i><sup>−1</sup>", "Reciprocal", "<i>x</i>!"],
  ["es_logb", KEY_SVG.logb, "Logarithm with base", KEY_SVG.legSum],
  ["frac", KEY_SVG.frac, "Fraction", KEY_SVG.legMixed],
  ["sqrt", KEY_SVG.sqrt, "Square root", KEY_SVG.legCbrt],
  ["square", "<i>x</i><sup>2</sup>", "Square", "<i>x</i><sup>3</sup>", "", "DEC"],
  ["power", KEY_SVG.power, "Power", KEY_SVG.legNroot, "", "HEX"],
  ["es_log10", "log", "Common logarithm", KEY_SVG.legTenPow, "", "BIN"],
  ["ln", "ln", "Natural logarithm", KEY_SVG.legExpPow, "", "OCT"],
  ["es_neg", "(−)", "Negative sign", "[" + KEY_SVG.legAngle + "]", "[A]"],
  ["dms", "° ′ ″", "Degrees minutes seconds", "←", "[B]"],
  ["es_hyp", "hyp", "Hyperbolic functions", "Abs", "[C]"],
  ["sin", "sin", "Sine", "sin<sup>−1</sup>", "[D]"],
  ["cos", "cos", "Cosine", "cos<sup>−1</sup>", "[E]"],
  ["tan", "tan", "Tangent", "tan<sup>−1</sup>", "[F]"],
  ["es_rcl", "RCL", "Recall variable", "STO"],
  ["eng", "ENG", "Engineering / i", "←", "", "<i>i</i>"],
  ["es_lp", "(", "Left parenthesis", "%"],
  ["rp", ")", "Right parenthesis", ",", "X"],
  ["sd", "S⇔D", "Standard to decimal", KEY_SVG.legMixedConv, "Y"],
  ["mem", "M+", "Add to memory", "M−", "M"],
  ["7", "7", "Seven", "CONST"],
  ["8", "8", "Eight", "CONV"],
  ["9", "9", "Nine", "CLR"],
  ["del", "DEL", "Delete", "INS"],
  ["ac", "AC", "All clear", "OFF"],
  ["es_4", "4", "Four", "[MATRIX]"],
  ["es_5", "5", "Five", "[VECTOR]"],
  ["6", "6", "Six"],
  ["mul", "×", "Multiply", "nPr"],
  ["div", "÷", "Divide", "nCr"],
  ["es_1", "1", "One", "[STAT]"],
  ["es_2", "2", "Two", "[CMPLX]"],
  ["es_3", "3", "Three", "[BASE]"],
  ["plus", "+", "Add", "Pol"],
  ["minus", "−", "Subtract", "Rec"],
  ["0", "0", "Zero", "Rnd"],
  ["dot", "•", "Decimal point", "Ran#", "RanInt"],
  ["exp", "×10<sup><i>x</i></sup>", "Scientific exponent", "<i>π</i>", "<i>e</i>"],
  ["es_ans", "Ans", "Previous answer", "DRG▸"],
  ["equals", "=", "Evaluate", "≈"],
];

// Exact Casio fx-100MS S-V.P.A.M. Keypad (2nd Edition & Classic 1st Edition — Images 10 & 11!)
function getMSKeys(isClassic) {
  return [
    ["calc", "CALC", "Calculate with variables", "SOLVE", "="],
    ["integral", "∫dx", "Definite integral", "d/dx", ":"],
    ["ms_recip", "<i>x</i><sup>−1</sup>", "Reciprocal / Logic", "<i>x</i>!", "", "LOGIC"],
    ["ms_cube", "<i>x</i><sup>3</sup>", "Cube", "∛"],
    ["ms_abc", "a<span style=\"font-size:.76em\"> b/c</span>", "Fraction hook / Toggle", "d/c"],
    ["sqrt", "√", "Square root"],
    ["square", "<i>x</i><sup>2</sup>", "Square", "", "", "DEC"],
    ["ms_pow", "∧", "Power", "ˣ√", "", "HEX"],
    ["es_log10", "log", "Common logarithm", "10<sup>x</sup>", "", "BIN"],
    ["ln", "ln", "Natural logarithm", "e<sup>x</sup>", "", "OCT"],
    ["es_neg", "(−)", "Negative sign", "[" + KEY_SVG.legAngle + "]", "A"],
    ["dms", "° ′ ″", "Degrees minutes seconds", "←", "B"],
    ["es_hyp", "hyp", "Hyperbolic functions", "", "C"],
    ["sin", "sin", "Sine", "sin<sup>−1</sup>", "D"],
    ["cos", "cos", "Cosine", "cos<sup>−1</sup>", "E"],
    ["tan", "tan", "Tangent", "tan<sup>−1</sup>", "F"],
    ["es_rcl", "RCL", "Recall variable", "STO"],
    ["eng", "ENG", "Engineering / i", "←", "", "<i>i</i>"],
    ["ms_lp", "(", "Left parenthesis / arg", "", "", "", "[arg]"],
    ["rp", ")", "Right parenthesis / Abs", "", "X", "", "[Abs]"],
    ["ms_comma", ",", "Comma / Conjg", ";", "Y", "", "[Conjg]"],
    ["mem", "M+", "Add to memory / DT", "M−", "M", "", "DT|[CL]"],
    ["ms_7", "7", "Seven", "M"],
    ["ms_8", "8", "Eight", "G"],
    ["ms_9", "9", "Nine", "T"],
    ["del", "DEL", "Delete", "INS"],
    ["ac", "AC", "All clear", "OFF"],
    ["ms_4", "4", "Four", "μ"],
    ["ms_5", "5", "Five", "m"],
    ["ms_6", "6", "Six", "k"],
    ["mul", "×", "Multiply", "nPr"],
    ["div", "÷", "Divide", "nCr"],
    ["ms_1", "1", "One", "[S-SUM]", "", "f"],
    ["ms_2", "2", "Two", "[S-VAR]", "", "p"],
    ["ms_3", "3", "Three", "[DISTR]", "", "n"],
    ["ms_plus", "+", "Add / Pol / Polar", "[▸r∠θ]", "", "Pol("],
    ["ms_minus", "−", "Subtract / Rec / Rect", "[▸a+bi]", "", "Rec("],
    ["0", "0", "Zero", "Rnd"],
    ["dot", "•", "Decimal point", "Ran#"],
    [
      "ms_exp",
      isClassic ? "EXP" : "×10<sup><i>x</i></sup>",
      "Scientific exponent",
      "<i>π</i>",
    ],
    ["es_ans", "Ans", "Previous answer", "DRG▸"],
    ["ms_eq", "=", "Evaluate / % / Re⇔Im", "[Re⇔Im]", "", "%"],
  ];
}

// Exact Casio fx-991CW keypad (Images 8 & 9!)
const CW_UTIL = [
  ["shift", '<svg viewBox="0 0 24 24" style="width:5.4cqw;height:5.4cqw;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linejoin:round"><path d="M12 4l7 7h-4v8H9v-8H5z"/></svg>', "Shift", "SHIFT", "cw-shift-btn"],
  ["cw_var", '<svg viewBox="0 0 24 24" style="width:6.2cqw;height:6.2cqw;stroke:currentColor;fill:none;stroke-width:1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6 10h4m0 0l-1.5-1.5M10 10l-1.5 1.5M10 14H6m0 0l1.5-1.5M6 14l1.5 1.5"/><text x="15.5" y="15.5" text-anchor="middle" font-size="9" font-style="italic" font-family="Georgia,serif" fill="currentColor" stroke="none">x</text></svg>', "Variable manager", "VARIABLE", ""],
  ["cw_func", "<i>f</i>(<i>x</i>)", "User functions f(x), g(x)", "FUNCTION", ""],
  ["cw_catalog", '<svg viewBox="0 0 24 24" style="width:5.6cqw;height:5.6cqw;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linejoin:round"><path d="M12 6c-2-1.5-5.5-1.5-8 0v12c2.5-1.5 6-1.5 8 0m0-12c2-1.5 5.5-1.5 8 0v12c-2.5-1.5-6-1.5-8 0m0-12v12"/></svg>', "Catalog", "CATALOG", ""],
  ["cw_tools", '<svg viewBox="0 0 24 24" style="width:5.8cqw;height:5.8cqw;fill:currentColor"><circle cx="6.5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="17.5" cy="12" r="2"/></svg>', "Tools", "TOOLS", ""],
];

const CW_SCI = [
  ["cw_x", "<i>x</i>", "Variable x", "QR"],
  ["cw_frac", KEY_SVG.frac, "Fraction", KEY_SVG.legMixed],
  ["cw_sqrt", KEY_SVG.sqrt, "Square root", KEY_SVG.legNroot],
  ["cw_pow", KEY_SVG.cwPow, "Power", KEY_SVG.legCwRecip],
  ["cw_sq", KEY_SVG.cwSq, "Square", "log"],
  ["cw_logb", KEY_SVG.logb, "Log with base", "ln"],
  ["ans", "Ans", "Previous answer", ""],
  ["sin", "sin", "Sine", "sin<sup>−1</sup>"],
  ["cos", "cos", "Cosine", "cos<sup>−1</sup>"],
  ["tan", "tan", "Tangent", "tan<sup>−1</sup>"],
  ["cw_lp", "(", "Left parenthesis", "="],
  ["cw_rp", ")", "Right parenthesis", '<span class="cw-leg-comma">,</span>'],
];

const CW_NUM = [
  ["cw_7", "7", "Seven", "<i>π</i>"],
  ["cw_8", "8", "Eight", "<i>e</i>"],
  ["cw_9", "9", "Nine", "<i>i</i>"],
  ["del", '<svg viewBox="0 0 24 24" style="width:6.4cqw;height:6.4cqw;stroke:currentColor;fill:none;stroke-width:2;stroke-linejoin:round"><path d="M9 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-6-6z"/><path d="M12.5 9.5l5 5m0-5l-5 5"/></svg>', "Delete", "INS"],
  ["ac", "AC", "All clear", "OFF"],
  ["cw_4", "4", "Four", "A"],
  ["cw_5", "5", "Five", "B"],
  ["cw_6", "6", "Six", "C"],
  ["mul", "×", "Multiply", ""],
  ["div", "÷", "Divide", ""],
  ["cw_1", "1", "One", "D"],
  ["cw_2", "2", "Two", "E"],
  ["cw_3", "3", "Three", "F"],
  ["cw_plus", "+", "Add", "° ′ ″"],
  ["cw_minus", "−", "Subtract", "(−)"],
  ["cw_0", "0", "Zero", "<i>x</i>"],
  ["cw_dot", "•", "Decimal point", "<i>y</i>"],
  ["cw_exp", "×10<sup>■</sup>", "Scientific exponent", "<i>z</i>"],
  ["cw_format", KEY_SVG.cwFormat, "Display format", ""],
  ["equals", "EXE", "Execute", "≈"],
];

function renderLegendItem(parent, tag, raw, defaultCls = "") {
  if (!raw) return null;
  let cls = defaultCls;
  let html = String(raw);
  if (html.startsWith("[") && html.endsWith("]") && !html.startsWith("<")) {
    html = html.slice(1, -1);
    cls = (cls ? cls + " " : "") + "leg-brk";
  }
  const node = el(tag, parent, "", cls);
  if (html.includes("<")) node.innerHTML = html;
  else node.textContent = html;
  return node;
}

function keyWrap(parent, data, cls = "") {
  const [id, face, name, shift = "", alpha = "", base = "", sub = ""] = data;
  const wrap = el("div", parent, "", "keywrap"),
    legend = el("div", wrap, "", "legend");
  if (id === "menu" || id === "es_mode" || id === "ms_mode") {
    el("b", legend, id === "menu" ? "MENU" : "MODE");
    el("span", legend, id === "ms_mode" ? "CLR" : "SETUP");
  } else {
    let parts = 0;
    if (shift) {
      renderLegendItem(legend, "span", shift);
      parts++;
    }
    if (alpha) {
      renderLegendItem(legend, "em", alpha);
      parts++;
    }
    if (base) {
      if (base.includes("|")) {
        const [mid, right] = base.split("|");
        renderLegendItem(legend, "span", mid, "leg-mid");
        renderLegendItem(legend, "small", right);
        parts += 2;
      } else {
        const tag =
          state.model === "fx-100ms" && ["Pol(", "Rec(", "%"].includes(base)
            ? "span"
            : "small";
        renderLegendItem(legend, tag, base);
        parts++;
      }
    }
    if (parts === 2) legend.classList.add("split");
    else if (parts >= 3) legend.classList.add("triple");
    else if (parts === 1 && state.model === "fx-991cw")
      legend.classList.add("cw-shift-leg");
  }
  const b = el("button", wrap, "", "key " + cls);
  b.dataset.key = id;
  b.innerHTML = face;
  if (sub) {
    const subEl = el("div", wrap, "", "sub-legend");
    if (sub.includes("|")) {
      const [l, r] = sub.split("|");
      renderLegendItem(subEl, "small", l);
      renderLegendItem(subEl, "span", r);
    } else {
      renderLegendItem(subEl, "span", sub);
    }
  }
  const plain = (s) => {
    if (typeof s !== "string") return "";
    if (s.includes("leg-svg-sum")) return "Σ";
    if (s.includes("leg-svg-angle")) return "∠";
    return s.replace(/<[^>]*>/g, "").replace(/^\[|\]$/g, "");
  };
  b.title =
    name +
    (plain(shift) ? " · Shift: " + plain(shift) : "") +
    (plain(alpha) ? " · Alpha: " + plain(alpha) : "") +
    (plain(base) ? " · " + plain(base) : "");
  b.setAttribute("aria-label", name);
  return wrap;
}

function buildKeys() {
  const nav = $("#navkeys"),
    cwUtil = $("#cw-util-row"),
    sci = $("#science"),
    num = $("#numbers");
  nav.replaceChildren();
  cwUtil.replaceChildren();
  sci.replaceChildren();
  num.replaceChildren();

  if (state.model === "fx-991cw") {
    cwUtil.hidden = false;
    // Left 2x2: ON, HOME, SETTINGS, BACK (Image 5!)
    const leftGrid = el("div", nav, "", "cw-left-grid");
    const cwTopBtns = [
      ["on", "ON", "Power On", '<svg viewBox="0 0 24 24"><path d="M12 4v7"/><path d="M7.5 7a7 7 0 1 0 9 0"/></svg>'],
      ["cw_home", "HOME", "Home App Menu", '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9h-5v-5H9v5H4z"/></svg>'],
      ["cw_settings", "SETTINGS", "Settings", '<svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2" fill="currentColor"/><circle cx="15" cy="16" r="2" fill="currentColor"/></svg>'],
      ["cw_back", "", "Back", '<svg viewBox="0 0 24 24"><path d="M9 11l-4-4 4-4"/><path d="M5 7h9a5 5 0 0 1 0 10H8"/></svg>'],
    ];
    for (const [id, lbl, aria, svg] of cwTopBtns) {
      const w = el("div", leftGrid, "", "keywrap");
      el("div", w, lbl, "legend");
      const b = el("button", w, "", "cw-round-btn");
      b.dataset.key = id;
      b.innerHTML = svg;
      b.setAttribute("aria-label", aria);
      b.title = aria;
    }
    // Center 5-button cross D-pad with crisp SVG chevrons + OK
    const dpad = el("div", nav, "", "cw-dpad");
    for (const [k, face, aria] of [
      ["up", '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>', "Up"],
      ["left", '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>', "Left"],
      ["cw_ok", "OK", "OK / Execute"],
      ["right", '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>', "Right"],
      ["down", '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>', "Down"],
    ]) {
      const b = el("button", dpad, "");
      b.innerHTML = face;
      b.dataset.key = k;
      b.setAttribute("aria-label", aria);
    }
    // Right vertical Page Up / Page Down pill rocker
    const pager = el("div", nav, "", "cw-pager");
    const pu = el("button", pager, "︽");
    pu.dataset.key = "cw_pageup";
    pu.setAttribute("aria-label", "Page Up");
    const pd = el("button", pager, "︾");
    pd.dataset.key = "cw_pagedown";
    pd.setAttribute("aria-label", "Page Down");

    // 5 CW Utility buttons
    for (const [id, face, aria, lbl, extraCls] of CW_UTIL) {
      const w = el("div", cwUtil, "", "keywrap");
      el("div", w, lbl, "legend");
      const b = el("button", w, "", "key " + extraCls);
      b.dataset.key = id;
      b.innerHTML = face;
      b.setAttribute("aria-label", aria);
      b.title = aria;
    }

    // 2×6 CW Sci circular keys
    for (const data of CW_SCI) {
      const cls = ["ans", "cw_logb"].includes(data[0]) ? "tiny" : "";
      keyWrap(sci, data, cls);
    }
    // 4×5 CW Circular num/op keys
    for (const data of CW_NUM) {
      const id = data[0];
      const cls =
        id === "cw_format"
          ? "cw-format-key"
          : ["ac", "del"].includes(id)
            ? "command"
            : ["cw_exp", "equals"].includes(id)
              ? "small-key"
              : "";
      keyWrap(num, data, cls);
    }
    return;
  }

  // fx-991EX, fx-991ES PLUS (2nd Ed / Classic 1st Ed), or fx-100MS (2nd Ed / Classic 1st Ed)
  cwUtil.hidden = true;
  const isES = state.model === "fx-991es-plus";
  const isMS = state.model === "fx-100ms";
  const isClassicMS = isMS && state.theme === "classic";
  const isClassicES = isFirstEditionES();

  keyWrap(nav, ["shift", "", "Shift", "SHIFT"], "utility shift");
  keyWrap(nav, ["alpha", "", "Alpha", "ALPHA"], "utility alpha");

  // Authentic Hardware-Specific D-Pad Geometry!
  if (isClassicMS || isClassicES) {
    // Classic 1st Ed fx-100MS (pearl-silver + COPY) & fx-991ES PLUS 1st Ed (periwinkle blue REPLAY disc — Image 12!)
    const disc = el("div", nav, "", "dpad-disc");
    const lbls = el("div", disc, "", "dpad-disc-labels");
    if (isClassicMS) el("span", lbls, "COPY", "dpad-disc-copy");
    el("span", lbls, "REPLAY", "dpad-disc-replay");
    for (const [k, face] of [
      ["up", "▲"],
      ["down", "▼"],
      ["left", "◀"],
      ["right", "▶"],
    ]) {
      const b = el("button", disc, face);
      b.dataset.key = k;
      b.setAttribute("aria-label", "Move " + k);
    }
  } else if (isES || isMS) {
    // 2nd Edition fx-991ES PLUS & fx-100MS: 4 separate metallic pill buttons (Images 6-9!)
    const wrap = el("div", nav, "", "dpad-pills-wrap");
    if (isMS) el("div", wrap, "COPY", "dpad-copy-lbl");
    const pills = el("div", wrap, "", "dpad-pills");
    for (const [k, face] of [
      ["up", "▲"],
      ["down", "▼"],
      ["left", "◀"],
      ["right", "▶"],
    ]) {
      const b = el("button", pills, face);
      b.dataset.key = k;
      b.setAttribute("aria-label", "Move " + k);
    }
  } else {
    // fx-991EX: Authentic 4-petal sculpted rounded-rhombus directional cluster (NO arrow signs!)
    // Exact 45°-rotated squircle diamond ring sliced along ±47° parallel cross-slots matching SHIFT/ALPHA brushed metallic gray.
    const exPad = el("div", nav, "", "dpad-ex");
    const ring = el("div", exPad, "", "dpad-ex-ring");
    ring.innerHTML =
      '<svg class="dpad-ex-socket-svg" viewBox="0 0 144 104" aria-hidden="true">' +
      '<defs>' +
      '<radialGradient id="dpad-center-g" cx="50%" cy="44%" r="58%">' +
      '<stop offset="0%" stop-color="var(--dpad-center)"/>' +
      '<stop offset="100%" stop-color="var(--dpad-socket)"/>' +
      '</radialGradient>' +
      '</defs>' +
      '<path class="dpad-well-outer" d="M140.0 52.0 L138.5 59.7 L134.4 66.8 L128.7 73.0 L122.1 78.5 L115.4 83.6 L108.4 88.5 L100.9 93.2 L92.3 97.4 L82.5 100.4 L72.0 101.5 L61.5 100.4 L51.7 97.4 L43.1 93.2 L35.6 88.5 L28.6 83.6 L21.9 78.5 L15.3 73.0 L9.6 66.8 L5.5 59.7 L4.0 52.0 L5.5 44.3 L9.6 37.2 L15.3 31.0 L21.9 25.5 L28.6 20.4 L35.6 15.5 L43.1 10.8 L51.7 6.6 L61.5 3.6 L72.0 2.5 L82.5 3.6 L92.3 6.6 L100.9 10.8 L108.4 15.5 L115.4 20.4 L122.1 25.5 L128.7 31.0 L134.4 37.2 L138.5 44.3 Z"/>' +
      '<ellipse class="dpad-well-inner" cx="72" cy="52" rx="18.5" ry="14.5"/>' +
      '</svg>';
    const exPetals = [
      [
        "up",
        "41 6 62 34",
        "M43.0 17.8 Q41.5 16.2 43.4 15.1 L45.8 13.7 L50.4 11.4 L55.3 9.4 L60.6 7.9 L66.2 6.8 L72.0 6.5 L77.8 6.8 L83.4 7.9 L88.7 9.4 L93.6 11.4 L98.2 13.7 L100.6 15.1 Q102.5 16.2 101.0 17.8 L81.6 38.6 Q80.9 39.3 80.0 38.9 L78.8 38.5 L76.6 38.0 L74.3 37.6 L72.0 37.5 L69.7 37.6 L67.4 38.0 L65.2 38.5 L64.0 38.9 Q63.1 39.3 62.4 38.6 Z",
        "M58.5 34.4 Q57.8 33.6 58.8 33.2 L60.0 32.7 L62.3 31.9 L64.6 31.3 L67.0 30.9 L69.5 30.6 L72.0 30.5 L74.5 30.6 L77.0 30.9 L79.4 31.3 L81.7 31.9 L84.0 32.7 L85.2 33.2 Q86.2 33.6 85.5 34.4 L81.6 38.6 Q80.9 39.3 80.0 38.9 L78.8 38.5 L76.6 38.0 L74.3 37.6 L72.0 37.5 L69.7 37.6 L67.4 38.0 L65.2 38.5 L64.0 38.9 Q63.1 39.3 62.4 38.6 Z",
        "12%", "0%", "88%", "100%",
        "0%", "0%", "0%", "100%",
      ],
      [
        "down",
        "41 64 62 34",
        "M101.0 86.2 Q102.5 87.8 100.6 88.9 L98.2 90.3 L93.6 92.6 L88.7 94.6 L83.4 96.1 L77.8 97.2 L72.0 97.5 L66.2 97.2 L60.6 96.1 L55.3 94.6 L50.4 92.6 L45.8 90.3 L43.4 88.9 Q41.5 87.8 43.0 86.2 L62.4 65.4 Q63.1 64.7 64.0 65.1 L65.2 65.5 L67.4 66.0 L69.7 66.4 L72.0 66.5 L74.3 66.4 L76.6 66.0 L78.8 65.5 L80.0 65.1 Q80.9 64.7 81.6 65.4 Z",
        "M85.5 69.6 Q86.2 70.4 85.2 70.8 L84.0 71.3 L81.7 72.1 L79.4 72.7 L77.0 73.1 L74.5 73.4 L72.0 73.5 L69.5 73.4 L67.0 73.1 L64.6 72.7 L62.3 72.1 L60.0 71.3 L58.8 70.8 Q57.8 70.4 58.5 69.6 L62.4 65.4 Q63.1 64.7 64.0 65.1 L65.2 65.5 L67.4 66.0 L69.7 66.4 L72.0 66.5 L74.3 66.4 L76.6 66.0 L78.8 65.5 L80.0 65.1 Q80.9 64.7 81.6 65.4 Z",
        "12%", "0%", "88%", "100%",
        "0%", "100%", "0%", "0%",
      ],
      [
        "left",
        "8 18 52 68",
        "M39.6 83.6 Q37.9 85.5 35.8 84.0 L31.4 80.9 L25.1 76.3 L19.0 71.3 L13.7 65.5 L9.9 59.0 L8.5 52.0 L9.9 45.0 L13.7 38.5 L19.0 32.7 L25.1 27.7 L31.4 23.1 L35.8 20.0 Q37.9 18.5 39.6 20.4 L58.2 40.4 Q59.3 41.5 58.2 42.5 L56.8 43.7 L55.0 46.3 L53.9 49.1 L53.5 52.0 L53.9 54.9 L55.0 57.7 L56.8 60.3 L58.2 61.5 Q59.3 62.5 58.2 63.6 Z",
        "M54.9 67.2 Q53.9 68.2 52.8 67.3 L51.2 66.0 L48.8 63.6 L47.0 60.9 L45.6 58.0 L44.8 55.1 L44.5 52.0 L44.8 48.9 L45.6 46.0 L47.0 43.1 L48.8 40.4 L51.2 38.0 L52.8 36.7 Q53.9 35.8 54.9 36.8 L58.3 40.5 Q59.3 41.5 58.2 42.4 L56.8 43.7 L55.0 46.3 L53.9 49.1 L53.5 52.0 L53.9 54.9 L55.0 57.7 L56.8 60.3 L58.2 61.6 Q59.3 62.5 58.3 63.5 Z",
        "8%", "10%", "92%", "90%",
        "0%", "20%", "100%", "80%",
      ],
      [
        "right",
        "84 18 52 68",
        "M104.4 20.4 Q106.1 18.5 108.2 20.0 L112.6 23.1 L118.9 27.7 L125.0 32.7 L130.3 38.5 L134.1 45.0 L135.5 52.0 L134.1 59.0 L130.3 65.5 L125.0 71.3 L118.9 76.3 L112.6 80.9 L108.2 84.0 Q106.1 85.5 104.4 83.6 L85.8 63.6 Q84.7 62.5 85.8 61.5 L87.2 60.3 L89.0 57.7 L90.1 54.9 L90.5 52.0 L90.1 49.1 L89.0 46.3 L87.2 43.7 L85.8 42.5 Q84.7 41.5 85.8 40.4 Z",
        "M89.1 36.8 Q90.1 35.8 91.2 36.7 L92.8 38.0 L95.2 40.4 L97.0 43.1 L98.4 46.0 L99.2 48.9 L99.5 52.0 L99.2 55.1 L98.4 58.0 L97.0 60.9 L95.2 63.6 L92.8 66.0 L91.2 67.3 Q90.1 68.2 89.1 67.2 L85.7 63.5 Q84.7 62.5 85.8 61.6 L87.2 60.3 L89.0 57.7 L90.1 54.9 L90.5 52.0 L90.1 49.1 L89.0 46.3 L87.2 43.7 L85.8 42.4 Q84.7 41.5 85.7 40.5 Z",
        "8%", "10%", "92%", "90%",
        "100%", "20%", "0%", "80%",
      ],
    ];
    for (const [k, vb, d, dBev, x1, y1, x2, y2, bx1, by1, bx2, by2] of exPetals) {
      const b = el("button", ring, "");
      b.dataset.key = k;
      b.setAttribute("aria-label", "Move " + k);
      b.innerHTML =
        '<svg class="dpad-petal-svg" viewBox="' + vb + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<defs>' +
        '<linearGradient id="dpad-g-' + k + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' +
        '<stop offset="0%" stop-color="var(--dpad-petal-hi)"/>' +
        '<stop offset="34%" stop-color="var(--dpad-petal-mid)"/>' +
        '<stop offset="72%" stop-color="var(--dpad-petal-lo)"/>' +
        '<stop offset="100%" stop-color="var(--dpad-petal-dark)"/>' +
        '</linearGradient>' +
        '<linearGradient id="dpad-b-' + k + '" x1="' + bx1 + '" y1="' + by1 + '" x2="' + bx2 + '" y2="' + by2 + '">' +
        '<stop offset="0%" stop-color="var(--dpad-bevel-hi)"/>' +
        '<stop offset="55%" stop-color="var(--dpad-bevel-mid)"/>' +
        '<stop offset="100%" stop-color="var(--dpad-bevel-lo)"/>' +
        '</linearGradient>' +
        '</defs>' +
        '<path class="dpad-petal-fill" d="' + d + '" fill="url(#dpad-g-' + k + ')"/>' +
        '<path class="dpad-petal-bevel" d="' + dBev + '" fill="url(#dpad-b-' + k + ')"/>' +
        '<path class="dpad-petal-rim" d="' + d + '"/>' +
        '</svg>';
    }
  }

  keyWrap(
    nav,
    [
      isMS ? "ms_mode" : isES ? "es_mode" : "menu",
      "",
      "Mode menu",
      isMS ? "MODE CLR" : isES ? "MODE SETUP" : "MENU SETUP",
    ],
    "utility",
  );
  keyWrap(nav, ["on", "", "Power on", "ON"], "utility");

  const keyList = isMS
    ? getMSKeys(isClassicMS)
    : isES
      ? KEYS_ES
      : KEYS_EX;
  keyList.forEach((data, i) => {
    const [id, face, name] = data;
    const cls = [
      "calc",
      "optn",
      "sto",
      "es_rcl",
      "es_hyp",
      "eng",
      "sd",
      "mem",
      "ms_abc",
    ].includes(id)
      ? "tiny"
      : ["ac", "del"].includes(id)
        ? "command"
        : ["ans", "es_ans", "exp", "ms_exp"].includes(id)
          ? "small-key"
          : id === "equals" || id === "ms_eq"
            ? "equal"
            : "";
    const keyData = isClassicES && id === "equals" ? [id, face, name] : data;
    const w = keyWrap(i < 22 ? sci : num, keyData, cls);
    if (
      (!isES && !isMS && id === "integral") ||
      (isES && id === "recip") ||
      (isMS && id === "ms_recip")
    )
      w.style.gridColumn = "5";
  });
}

// ==========================================================================
// UNIFIED KEY HANDLER FOR ALL 3 CALCULATOR MODELS
// ==========================================================================

function handleKey(id) {
  if (dialog.dataset.panel === "diagnostic" && Screen.key(id, "")) return;
  if (id === "on") {
    close();
    power = true;
    latch = "";
    $("#lcd").classList.remove("power-flash");
    clearEntry();
    return;
  }
  if (!power) return;
  if (id === "shift" || id === "alpha") {
    latch = latch === id ? "" : id;
    indicators();
    return;
  }
  const mod = latch;
  latch = "";
  if (mod) indicators();
  const isESModel = state.model === "fx-991es-plus";
  const variable = isESModel && id === "recip" ? undefined : VAR_KEY_MAP[id];

  // Direct STO variable storage (fx-991EX & fx-991ES PLUS)
  if (mod === "sto" && !dialog.open) {
    if (id === "ac") return;
    if (variable) {
      storeIntoVariable(variable);
      return;
    }
    playErrorSound();
    return;
  }

  // Direct RCL variable recall (fx-991ES PLUS — Manual pp. 8, 26)
  if (mod === "rcl" && !dialog.open) {
    if (id === "ac") return;
    const targetVar = id === "x" ? "x" : variable;
    if (targetVar) {
      if (!done && expr.value.trim()) {
        insert(targetVar);
      } else {
        const val = state.vars[targetVar] ?? 0;
        expr.value = targetVar;
        state.ans = val;
        lastValue = val;
        done = true;
        showValue(val);
        triggerLcdComputeAnim("eval");
      }
      return;
    }
    playErrorSound();
    return;
  }

  // CW top-level global buttons that always work even over dialogs
  if (id === "cw_home") {
    if (dialog.open && modeMenu && state.model === "fx-991cw") {
      cwHomeMenu(0);
    } else {
      close();
      cwHomeMenu();
    }
    return;
  }
  if (id === "cw_settings") {
    close();
    cwSettingsMenu();
    return;
  }

  if (dialog.open && Screen.key(id, mod)) return;

  // fx-100MS SHIFT+UP = COPY
  if (state.model === "fx-100ms" && mod === "shift" && id === "up") {
    if (done && expr.value) {
      done = false;
      engPower = null;
      msShowImag = false;
      factMode = false;
      stackedComplex = false;
      lastCoordKind = "";
      writeScreen("", false);
      setCaret(expr.value.length);
      indicators();
    } else {
      move("up");
    }
    return;
  }

  if (cwEngMode && state.model === "fx-991cw") {
    if (id === "left") {
      engineering(true);
      indicators();
      return;
    }
    if (id === "right") {
      engineering(false);
      indicators();
      return;
    }
    if (id === "cw_back" || id === "cw_ok" || id === "equals") {
      cwEngMode = false;
      indicators();
      return;
    }
    cwEngMode = false;
    indicators();
  }

  if (["left", "right", "up", "down"].includes(id)) {
    if (mod === "shift" || mod === "alpha") {
      playErrorSound();
      return;
    }
    move(id);
    return;
  }
  if (id === "cw_pageup") {
    if (!done && expr.value) setCaret(0);
    else move("up");
    return;
  }
  if (id === "cw_pagedown") {
    if (!done && expr.value) setCaret(expr.value.length);
    else move("down");
    return;
  }
  if (id === "cw_back") {
    if (state.mode === 5) {
      ModeTools.openStatEditor(UI);
    } else if (state.mode === 9 && cwSolverActive) {
      cwSolverActive = false;
      ModeTools.openEquationMenu(UI);
    }
    return;
  }
  if (id === "cw_ok") {
    evaluate(mod === "shift");
    return;
  }

  // CW Dedicated Hardware Buttons
  if (id === "cw_var") {
    cwVariableMenu();
    return;
  }
  if (id === "cw_func") {
    cwFunctionMenu();
    return;
  }
  if (id === "cw_catalog") {
    cwCatalogMenu();
    return;
  }
  if (id === "cw_tools") {
    cwToolsMenu();
    return;
  }
  if (id === "cw_format") {
    cwFormatMenu();
    return;
  }

  // Menu / Mode / Setup
  if (id === "ms_mode") {
    if (mod === "shift") msClearMenu();
    else msModeMenu();
    return;
  }
  if (id === "menu" || id === "es_mode") {
    if (mod === "shift") {
      if (state.model === "fx-991cw") cwSettingsMenu();
      else if (state.model === "fx-100ms") msClearMenu();
      else settings();
    } else chooseMode();
    return;
  }
  if (id === "ac") {
    if (mod === "shift") {
      const lcd = $("#lcd");
      lcd.classList.add("power-flash");
      setTimeout(() => {
        lcd.classList.remove("power-flash");
        power = false;
        indicators();
      }, 300);
    } else clearEntry();
    return;
  }

  // ── Mode-Specific Invalid Button Guards (play error sound & do nothing else!) ──
  if (isESModel && mod === "alpha" && ["recip", "eng", "del"].includes(id)) {
    playErrorSound();
    return;
  }

  const keyDigitMatch = /^(?:cw_|es_|ms_)?([0-9])$/.exec(id);
  let effectiveBase = state.base;
  if (state.mode === 2) {
    // Base-N mode: block digits >= effective base (supports mixed-base d/h/b/o prefixes!)
    if (!done) {
      const beforeCur = expr.value.slice(
        0,
        expr.selectionStart ?? expr.value.length,
      );
      const prefM = /(?:^|[^A-Za-z0-9])([dhbo])[0-9A-Fa-f]*$/.exec(beforeCur);
      if (prefM) effectiveBase = { d: 10, h: 16, b: 2, o: 8 }[prefM[1]];
    }
    if (isESModel && !mod && ES_HEX_KEYS.has(id)) {
      if (effectiveBase === 16) insert(VAR_KEY_MAP[id]);
      else if (id === "es_neg") insert("−");
      else playErrorSound();
      return;
    }
    if (isESModel && !mod && id === "recip") {
      playErrorSound();
      return;
    }
    if (mod === "alpha") {
      const baseAlphaHex = new Set(["neg", "es_neg", "dms", "recip", "es_hyp", "sin", "cos", "tan"]);
      if (id === "mem") {
        // Allow M recall/store via ALPHA+M+
      } else if (effectiveBase === 16 && baseAlphaHex.has(id)) {
        // Allow A-F via ALPHA in HEX mode
      } else {
        playErrorSound();
        return;
      }
    }
    if (!mod && keyDigitMatch) {
      if (Number(keyDigitMatch[1]) >= effectiveBase) {
        playErrorSound();
        return;
      }
    }
    const baseAllowedUnmod = new Set([
      "square", "power", "log", "ln", "es_log10", "ms_pow", "ms_recip",
      "neg", "es_neg", "plus", "cw_plus", "ms_plus", "minus", "cw_minus", "ms_minus",
      "mul", "div", "lp", "cw_lp", "ms_lp", "es_lp", "rp", "cw_rp",
      "del", "equals", "ms_eq", "ans", "es_ans", "sto", "es_rcl", "mem", "optn",
    ]);
    const baseHexKeys = new Set(["neg", "es_neg", "dms", "recip", "es_hyp", "sin", "cos", "tan"]);
    const baseAllowedShift = new Set([
      "optn", "sto", "es_rcl", "mem", "del", "9", "equals", "ms_eq", "cw_x",
      "cw_1", "cw_2", "cw_3", "cw_4", "cw_5", "cw_6", "cw_minus",
    ]);
    if (!mod && !keyDigitMatch && !baseAllowedUnmod.has(id)) {
      if (!(effectiveBase === 16 && baseHexKeys.has(id))) {
        playErrorSound();
        return;
      }
    }
    if (
      mod === "shift" &&
      !baseAllowedShift.has(id) &&
      !(isESModel && id === "es_3")
    ) {
      playErrorSound();
      return;
    }
    if (mod === "shift" && /^cw_[1-6]$/.test(id) && effectiveBase !== 16) {
      playErrorSound();
      return;
    }
  } else if (state.mode === 1) {
    // Complex mode: block real-only calculus / SOLVE / Pol / Rec / nPr / nCr / FACT / mixed
    const cplxBlockedUnmod = new Set(["integral", "calc"]);
    const cplxBlockedShift = new Set([
      "integral", "x", "es_logb", "calc", "dms", "plus", "minus",
      "mul", "div", "frac", "cw_frac",
    ]);
    const cplxBlockedAlpha = new Set(["x"]);
    if (
      (!mod && cplxBlockedUnmod.has(id)) ||
      (mod === "shift" && cplxBlockedShift.has(id)) ||
      (mod === "alpha" && cplxBlockedAlpha.has(id))
    ) {
      playErrorSound();
      return;
    }
  }

  // ── fx-991CW Shift & Primary Keys ──
  if (state.model === "fx-991cw") {
    if (mod === "shift") {
      switch (id) {
        case "cw_x": qr(); return;
        case "cw_frac": insert("mixed⟪□,□,□⟫"); return;
        case "cw_sqrt": wrapOperand("root⟪□,□⟫"); return;
        case "cw_pow": insertPower("-1"); return;
        case "cw_sq": insert("log("); return;
        case "cw_logb": insert("ln("); return;
        case "sin": insert("asin("); return;
        case "cos": insert("acos("); return;
        case "tan": insert("atan("); return;
        case "cw_lp": insert("=", { continue: true }); return;
        case "cw_rp": insert(","); return;
        case "cw_7": insert("π"); return;
        case "cw_8": insert("e"); return;
        case "cw_9":
          if (state.mode === 1) insert("i");
          else playErrorSound();
          return;
        case "del": overwrite = !overwrite; indicators(); renderNotation(); return;
        case "cw_4": insert("A"); return;
        case "cw_5": insert("B"); return;
        case "cw_6": insert("C"); return;
        case "cw_1": insert("D"); return;
        case "cw_2": insert("E"); return;
        case "cw_3": insert("F"); return;
        case "cw_plus": dms(); return;
        case "cw_minus": insert("−"); return;
        case "cw_0": insert("x"); return;
        case "cw_dot": insert("y"); return;
        case "cw_exp": insert("z"); return;
        case "equals": evaluate(true); return;
        default:
          playErrorSound();
          return;
      }
    }
    if (/^cw_([0-9])$/.test(id)) {
      insert(id.slice(3));
      return;
    }
    switch (id) {
      case "cw_x": insert("x"); return;
      case "cw_frac": insertFraction(); return;
      case "cw_sqrt": insert("sqrt⟪□⟫"); return;
      case "cw_pow": insertPower(); return;
      case "cw_sq": insertPower("2"); return;
      case "cw_logb": insert("log⟪□,□⟫"); return;
      case "cw_lp": insert("("); return;
      case "cw_rp": insert(")"); return;
      case "cw_plus": insert("+", { continue: true }); return;
      case "cw_minus": insert("−", { continue: true }); return;
      case "cw_dot": insert("."); return;
      case "cw_exp": {
        const leading = done || expr.value.slice(0, expr.selectionStart).match(/[\w)⟫π°!]$/);
        insert((leading ? "" : "1") + "×10^⟪□⟫", { continue: true });
        return;
      }
    }
  }

  // ── fx-100MS S-V.P.A.M. Model-Specific Keys ──
  if (state.model === "fx-100ms") {
    if (mod === "shift") {
      switch (id) {
        case "up":
          if (done && expr.value) {
            done = false;
            engPower = null;
            msShowImag = false;
            factMode = false;
            stackedComplex = false;
            lastCoordKind = "";
            writeScreen("", false);
            setCaret(expr.value.length);
            indicators();
          } else {
            move("up");
          }
          return;
        case "ms_recip": wrapOperand("(□)!"); return;
        case "ms_cube": insert("cbrt(□)"); return;
        case "ms_abc": {
          // d/c: Toggle mixed (3⌟13⌟88) vs improper (277⌟88) fraction on result
          const v = evaluateCurrent();
          mixed = !mixed;
          state.settings.mixed = mixed;
          save();
          forcedDecimal = false;
          lastValue = v;
          done = true;
          engPower = null;
          showValue(v, false);
          return;
        }
        case "ms_pow": wrapOperand("root(□,□)"); return;
        case "es_log10": insert("10^(□)"); return;
        case "es_neg":
          if (state.mode === 1) insert("∠", { continue: true });
          else playErrorSound();
          return;
        case "dms": dms(); return;
        case "es_rcl": latch = "sto"; indicators(); return;
        case "ms_lp":
          insert(state.mode === 1 ? "Arg(□)" : "abs(□)");
          return;
        case "rp":
          insert(state.mode === 1 ? "abs(□)" : ",");
          return;
        case "ms_comma":
          insert(state.mode === 1 ? "Conjg(□)" : ";");
          return;
        case "ms_1":
          if (state.mode === 5) msStatQuickMenu("sum");
          else insert("f", { continue: true });
          return;
        case "ms_2":
          if (state.mode === 5) msStatQuickMenu("var");
          else insert("p", { continue: true });
          return;
        case "ms_3":
          if (state.mode === 5) msStatQuickMenu("distr");
          else insert("n", { continue: true });
          return;
        case "ms_4": insert("μ", { continue: true }); return;
        case "ms_5": insert("m", { continue: true }); return;
        case "ms_6": insert("k", { continue: true }); return;
        case "ms_7": insert("Μ", { continue: true }); return;
        case "ms_8": insert("G", { continue: true }); return;
        case "ms_9": insert("T", { continue: true }); return;
        case "ms_plus":
          if (state.mode === 1) insert("▸r∠θ", { continue: true });
          else insert("Pol(");
          return;
        case "ms_minus":
          if (state.mode === 1) insert("▸a+bi", { continue: true });
          else insert("Rec(");
          return;
        case "ms_exp": insert("π"); return;
        case "es_ans": esDrgMenu(); return;
        case "ms_eq":
          if (state.mode === 1 && done && math.isComplex(lastValue)) {
            msShowImag = !msShowImag;
            showValue(lastValue, forcedDecimal, Calc.displayOverride(expr.value));
          } else {
            insert("%", { continue: true });
          }
          return;
      }
    }
    if (mod === "alpha") {
      if (id === "es_neg") { insert("A"); return; }
      if (id === "es_hyp") { insert("C"); return; }
      if (id === "ms_comma") { insert("y"); return; }
    }
    if (!mod) {
      if (state.mode === 2) {
        if (id === "ms_recip") { msLogicMenu(); return; }
        if (id === "ms_pow") { setBase(16); return; }
        if (id === "es_log10") { setBase(2); return; }
        if (effectiveBase === 16) {
          if (id === "es_neg") { insert("A"); return; }
          if (id === "es_hyp") { insert("C"); return; }
        }
      }
      if (/^ms_([1-9])$/.test(id)) {
        insert(id.slice(3));
        return;
      }
      switch (id) {
        case "ms_recip": insertPower("-1"); return;
        case "ms_cube": insertPower("3"); return;
        case "ms_abc":
          if (done) {
            const v = lastValue;
            forcedDecimal = !forcedDecimal;
            engPower = null;
            showValue(v, forcedDecimal, Calc.displayOverride(expr.value));
          } else {
            insert("⌟", { continue: true });
          }
          return;
        case "ms_pow": insertPower(); return;
        case "es_log10": insert("log("); return;
        case "es_neg": insert("−"); return;
        case "es_hyp": esHypMenu(); return;
        case "es_rcl": recallMenu(); return;
        case "ms_lp": insert("("); return;
        case "ms_comma": insert(","); return;
        case "ms_plus": insert("+", { continue: true }); return;
        case "ms_minus": insert("−", { continue: true }); return;
        case "ms_exp": {
          insert("⏨", { continue: true });
          return;
        }
        case "es_ans": insert("Ans"); return;
        case "ms_eq":
          msShowImag = false;
          evaluate();
          return;
      }
    }
  }

  // ── fx-991ES PLUS Model-Specific Keys ──
  if (state.model === "fx-991es-plus") {
    if (mod === "shift") {
      switch (id) {
        case "es_logb": insert("sum⟪□,□,□⟫"); return;
        case "es_log10": insert("10^⟪□⟫"); return;
        case "es_neg":
          if (state.mode === 1) insert("∠", { continue: true });
          else playErrorSound();
          return;
        case "dms": dms(); return;
        case "es_hyp":
          insert(
            state.settings.output.startsWith("Line") || [3, 4].includes(state.mode)
              ? "Abs("
              : "abs⟪□⟫",
          );
          return;
        case "es_rcl": latch = "sto"; indicators(); return;
        case "es_lp": insert("%", { continue: true }); return;
        case "es_ans": esDrgMenu(); return;
        case "es_1":
          if (state.mode === 5) optionMenu(5);
          else playErrorSound();
          return; // STAT
        case "es_2":
          if (state.mode === 1) optionMenu(1);
          else playErrorSound();
          return; // CMPLX
        case "es_3":
          if (state.mode === 2) optionMenu(2);
          else playErrorSound();
          return; // BASE
        case "es_4":
          if (state.mode === 3) optionMenu(3);
          else playErrorSound();
          return; // MATRIX
        case "es_5":
          if (state.mode === 4) optionMenu(4);
          else playErrorSound();
          return; // VECTOR
      }
    }
    if (mod === "alpha") {
      if (id === "es_neg") { insert("A"); return; }
      if (id === "es_hyp") { insert("C"); return; }
    }
    if (!mod) {
      if (state.mode === 2 && id === "es_log10") { setBase(2); return; }
      if (state.mode === 2 && effectiveBase === 16) {
        if (id === "es_neg") { insert("A"); return; }
        if (id === "es_hyp") { insert("C"); return; }
      }
      if (/^es_([1-5])$/.test(id)) {
        insert(id.slice(3));
        return;
      }
      switch (id) {
        case "es_logb": insert("log⟪□,□⟫"); return;
        case "es_log10": insert("log("); return;
        case "es_neg": insert("−"); return;
        case "es_hyp": esHypMenu(); return;
        case "es_rcl": latch = "rcl"; indicators(); return;
        case "es_lp": insert("("); return;
        case "es_ans": insert("Ans"); return;
      }
    }
  }

  // ── Shared / fx-991EX Key Handlers ──
  if (mod === "alpha") {
    const vars = {
      neg: "A",
      dms: "B",
      recip: "C",
      sin: "D",
      cos: "E",
      tan: "F",
      rp: "x",
      sd: "y",
      mem: "M",
      exp: "e",
      calc: "=",
      integral: ":",
      dot: "RanInt#(",
      x: "prod⟪□,□,□⟫",
    };
    if (id === "eng") {
      if (state.mode === 1) insert("i");
      else playErrorSound();
      return;
    }
    if (Object.hasOwn(vars, id)) {
      insert(vars[id], { continue: ["integral", "calc"].includes(id) });
      return;
    }
    if (id === "del") {
      undo(!undoStack.length && redoStack.length > 0);
      return;
    }
    playErrorSound();
    return;
  }

  if (mod === "shift") {
    const literals = {
      integral: "diff⟪□,□⟫",
      x: "sum⟪□,□,□⟫",
      sqrt: "cbrt⟪□⟫",
      log: "10^⟪□⟫",
      ln: "e^⟪□⟫",
      neg: "log(",
      sin: "asin(",
      cos: "acos(",
      tan: "atan(",
      lp: "abs⟪□⟫",
      rp: ",",
      plus: "Pol(",
      minus: "Rec(",
      0: "Rnd(",
      dot: "Ran#",
      exp: "π",
    };
    if (Object.hasOwn(literals, id)) {
      insert(literals[id]);
      return;
    }
    switch (id) {
      case "optn": qr(); return;
      case "calc": solveDialog(); return;
      case "frac": insert("mixed⟪□,□,□⟫"); return;
      case "square": insertPower("3"); return;
      case "power": wrapOperand("root⟪□,□⟫"); return;
      case "dms": {
        // Real Casio fx-991EX: FACT only works when an answer is ALREADY displayed (done === true)!
        if (!done) {
          return;
        }
        const v = lastValue;
        if (factMode) {
          factMode = false;
          showValue(v);
          triggerLcdComputeAnim("ans");
        } else if (
          typeof v === "number" &&
          Number.isInteger(v) &&
          v >= 1 &&
          v <= 9999999999
        ) {
          writeScreen(Calc.factors(v), true);
          factMode = true;
          triggerLcdComputeAnim("ans");
        }
        return;
      }
      case "recip": wrapOperand("(□)!"); return;
      case "sto": recallMenu(); return;
      case "eng":
        if ((state.mode === 1 || state.mode === 3) && !isESModel && state.model !== "fx-100ms") insert("∠", { continue: true });
        else if (!expr.value.trim() && !done) playErrorSound();
        else engineering(true);
        return;
      case "sd":
        if (!expr.value.trim() && !done) {
          playErrorSound();
          return;
        }
        mixed = !mixed;
        state.settings.mixed = mixed;
        save();
        forcedDecimal = false;
        lastValue = evaluateCurrent();
        done = true;
        showValue(lastValue);
        return;
      case "mem":
        if (state.model === "fx-100ms" && state.mode === 5) msStatEnterData(true);
        else changeMemory(-1);
        return;
      case "7": constantPicker(null); return;
      case "8": conversionPicker(null); return;
      case "9": resetMenu(); return;
      case "del": overwrite = !overwrite; indicators(); renderNotation(); return;
      case "mul": insert(" nPr ", { continue: true }); return;
      case "div": insert(" nCr ", { continue: true }); return;
      case "ans": insert("%", { continue: true }); return;
      case "equals": evaluate(true); return;
      default:
        playErrorSound();
        return;
    }
  }

  if (state.mode === 2) {
    const bases = { square: 10, power: 16, log: 2, ln: 8 };
    if (Object.hasOwn(bases, id)) {
      setBase(bases[id]);
      return;
    }
    const digits = {
      neg: "A",
      dms: "B",
      recip: "C",
      sin: "D",
      cos: "E",
      tan: "F",
    };
    if (effectiveBase === 16 && Object.hasOwn(digits, id)) {
      insert(digits[id]);
      return;
    }
  }

  if (/^\d$/.test(id) || id === "dot") {
    insert(id === "dot" ? "." : id);
    return;
  }
  if (["plus", "minus", "mul", "div"].includes(id)) {
    insert({ plus: "+", minus: "−", mul: "×", div: "÷" }[id], {
      continue: true,
    });
    return;
  }

  switch (id) {
    case "optn": optionMenu(); break;
    case "calc": calcDialog(); break;
    case "integral": insert(integralTemplate()); break;
    case "x": insert("x"); break;
    case "frac": insertFraction(); break;
    case "sqrt": insert("sqrt⟪□⟫"); break;
    case "square": insertPower("2"); break;
    case "power": insertPower(); break;
    case "log": insert("log⟪□,□⟫"); break;
    case "ln":
    case "sin":
    case "cos":
    case "tan":
      insert(id + "(");
      break;
    case "neg": insert("−"); break;
    case "dms": dms(); break;
    case "recip": insertPower("-1"); break;
    case "sto":
      latch = "sto";
      indicators();
      break;
    case "eng":
      if (state.mode === 1 || state.mode === 3) insert("i");
      else if (!expr.value.trim() && !done) playErrorSound();
      else engineering(false);
      break;
    case "lp": insert("("); break;
    case "rp": insert(")"); break;
    case "sd": {
      if (!expr.value.trim() && !done) {
        playErrorSound();
        break;
      }
      const v = evaluateCurrent();
      if (!done) forcedDecimal = state.settings.output.includes("decimal");
      const ov = Calc.displayOverride(expr.value);
      const usePolar =
        ov === "polar" ? true : ov === "rect" ? false : state.settings.polar;
      const canExact =
        state.settings.format === "Norm" &&
        state.settings.output.startsWith("Math");
      if (math.isComplex(v) && state.model !== "fx-100ms") {
        if (usePolar) {
          const r = v.abs();
          const ang =
            v.arg() /
            (state.settings.angle === "RAD"
              ? 1
              : state.settings.angle === "GRA"
                ? Math.PI / 200
                : Math.PI / 180);
          const rEx = canExact ? Calc.exact(r)?.text : null;
          const aEx = canExact ? Calc.exact(ang)?.text : null;
          const exactDiffers = Boolean(
            (rEx && rEx !== fmt(r)) || (aEx && aEx !== fmt(ang)),
          );
          if (exactDiffers) {
            forcedDecimal = !forcedDecimal;
            stackedComplex = forcedDecimal;
          } else {
            stackedComplex = !stackedComplex;
            forcedDecimal = true;
          }
        } else if (v.re !== 0 && v.im !== 0) {
          const reEx = canExact ? Calc.exact(v.re)?.text : null;
          const imEx = canExact ? Calc.exact(Math.abs(v.im))?.text : null;
          const exactDiffers = Boolean(
            (reEx && reEx !== fmt(v.re)) ||
              (imEx && imEx !== fmt(Math.abs(v.im))),
          );
          if (exactDiffers) {
            forcedDecimal = !forcedDecimal;
            stackedComplex = forcedDecimal;
          } else {
            stackedComplex = !stackedComplex;
            forcedDecimal = true;
          }
        } else {
          forcedDecimal = !forcedDecimal;
          stackedComplex = false;
        }
      } else {
        forcedDecimal = !forcedDecimal;
        stackedComplex = false;
      }
      lastValue = v;
      done = true;
      engPower = null;
      showValue(v, forcedDecimal, ov);
      triggerLcdComputeAnim("ans");
      break;
    }
    case "mem":
      if (state.model === "fx-100ms" && state.mode === 5) msStatEnterData(false);
      else changeMemory(1);
      break;
    case "del":
      smartDelete();
      break;
    case "exp": {
      insert("⏨", { continue: true });
      break;
    }
    case "ans": insert("Ans"); break;
    case "equals": evaluate(); break;
    default:
      playErrorSound();
      break;
  }
}

function changeMemory(sign) {
  // Real Casio fx-991EX: pressing M+ / M− on a blank screen does NOT put 0 on screen!
  if (!expr.value.trim() && !done) return;
  const v = evaluateCurrent();
  let nextM = math.add(state.vars.M, math.multiply(sign, v));
  if (typeof nextM === "number" && Math.abs(nextM) < 1e-14) nextM = 0;
  state.vars.M = math.isMatrix(nextM) ? nextM.toArray() : nextM;
  lastValue = v;
  done = true;
  showValue(v);
  save();
  indicators();
  triggerLcdComputeAnim("eval");
}

function key(id) {
  try {
    const enterDiagnostics = diagnosticShortcut === modalBody.firstElementChild &&
      diagnosticShortcut !== null && dialog.open && (id === "ac" || id === "on");
    diagnosticShortcut = null;
    if (enterDiagnostics) {
      latch = "";
      openDiagnostics();
      return;
    }
    const armDiagnostics = state.model === "fx-991ex" && !dialog.open &&
      power && latch === "shift" && id === "7";
    handleKey(id);
    if (armDiagnostics && currentPanel === "Scientific Constants") {
      diagnosticShortcut = modalBody.firstElementChild;
    }
  } catch (e) {
    showError(e);
  }
}

$("#keypad").addEventListener("mousedown", (e) => {
  if (e.target.closest("button")) e.preventDefault();
});
$("#keypad").addEventListener("click", (e) => {
  const b = e.target.closest("[data-key]");
  if (!b) return;
  const id = b.dataset.key;
  if (
    e.shiftKey && id !== "shift" && id !== "alpha" && id !== "on" && !latch &&
    dialog.dataset.panel !== "diagnostic"
  ) {
    latch = "shift";
  }
  key(id);
});
$("#close-dialog").onclick = () => Screen.back();
expr.addEventListener("beforeinput", (e) => {
  if (!power) {
    e.preventDefault();
    return;
  }
  snapshot();
  if (done && e.inputType.startsWith("insert")) {
    const continuing = /^[+*/^%×÷−-]/.test(e.data || "");
    expr.value = continuing ? "Ans" : "";
    expr.setSelectionRange(expr.value.length, expr.value.length);
    done = false;
  }
});
expr.addEventListener("input", edited);

// ==========================================================================
// KEYBOARD SHORTCUTS POPUP (?) & CLEAN CALCULATOR KEYBOARD MAPPING
// ==========================================================================

function isShortcutsOpen() {
  const modal = $("#shortcuts-modal");
  return Boolean(modal && !modal.hidden);
}

function toggleShortcutsPopup(force) {
  const modal = $("#shortcuts-modal");
  const trigger = $("#shortcuts-btn");
  if (!modal || !trigger) return;
  const open = typeof force === "boolean" ? force : modal.hidden;
  if (open) closeDropdowns();
  modal.hidden = !open;
  trigger.setAttribute("aria-expanded", String(open));
  if (open) $("#shortcuts-close")?.focus({ preventScroll: true });
  else if (dialog.open) Screen.aim();
  else expr.focus({ preventScroll: true });
}

function initShortcutsPopup() {
  const modal = $("#shortcuts-modal");
  const trigger = $("#shortcuts-btn");
  const closeBtn = $("#shortcuts-close");
  if (!modal || !trigger) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleShortcutsPopup();
  });
  closeBtn?.addEventListener("click", () => toggleShortcutsPopup(false));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) toggleShortcutsPopup(false);
  });
}

// ==========================================================================
// AUTHENTIC BACKSIDE SLIDE-ON HARD CASE CONST & CONV CARD (ES PLUS & 100MS)
// ==========================================================================

function isBacksideOpen() {
  const modal = $("#backside-modal");
  return Boolean(modal && !modal.hidden);
}

function activeReferenceKind() {
  if (
    state.model !== "fx-991es-plus" ||
    !power ||
    !dialog.open ||
    dialog.dataset.panel !== "defineprompt"
  ) return "";
  if (currentPanel === "CONSTANT") return "const";
  if (currentPanel === "CONVERSION") return "conv";
  return "";
}

function syncBacksideTrigger() {
  const trigger = $("#backside-btn");
  const kind = activeReferenceKind();
  trigger.hidden = !kind;
  if (kind) {
    const name = kind === "const" ? "CONST" : "CONV";
    trigger.querySelector(".backside-trigger-sub").textContent = name;
    trigger.setAttribute("aria-label", "Open " + name + " reference");
  } else if (isBacksideOpen()) {
    toggleBacksideCard(false);
  }
}

function buildBacksideCard(kind) {
  const host = $("#backside-content");
  host.replaceChildren();
  const isConst = kind === "const";
  const title = isConst ? "Scientific Constants" : "Unit Conversions";
  const entries = isConst
    ? ES_CONSTANTS.map(([code, symbol, , description]) => [code, symbol, description])
    : ES_CONVERSIONS.map(([code, spec]) => [code, spec.replace("▸", "→")]);

  const kb = (txt) => '<span class="bs-key">' + txt + "</span>";
  const ops = el("div", host, "", "bs-ops");
  const opRows = [
        [
          "Restoring Mode Default Settings",
          kb("SHIFT") + kb("9") + "(CLR)" + kb("1") + "(Setup)" + kb("=") + "(Yes)",
        ],
        [
          "Initializing the Calculator",
          kb("SHIFT") + kb("9") + "(CLR)" + kb("3") + "(All)" + kb("=") + "(Yes)",
        ],
        [
          "MthIO - MathO",
          kb("SHIFT") + kb("MODE") + "(SETUP)" + kb("1") + "(MthIO)" + kb("1") + "(MathO)",
        ],
        [
          "MthIO - LineO",
          kb("SHIFT") + kb("MODE") + "(SETUP)" + kb("1") + "(MthIO)" + kb("2") + "(LineO)",
        ],
        [
          "LineIO",
          kb("SHIFT") + kb("MODE") + "(SETUP)" + kb("2") + "(LineIO)",
        ],
        [
          "Contrast Setting",
          kb("SHIFT") + kb("MODE") + "(SETUP)" + "▼" + kb("6") + "(◀CONT▶)",
        ],
        [
          "Improper / Mixed Fraction",
          kb("■/□") + " &nbsp; " + kb("SHIFT") + kb("■/□") + "(■□/□)",
        ],
      ];
  for (const [label, keysHtml] of opRows) {
    const r = el("div", ops, "", "bs-op-row");
    el("span", r, label, "bs-op-name");
    const k = el("span", r, "", "bs-op-keys");
    k.innerHTML = keysHtml;
  }

  const section = el("section", host, "", "bs-section is-active");
  const head = el("div", section, "", "bs-sec-head");
  el("span", head, title, "bs-sec-title");
  el("span", head, "01–40", "bs-sec-hint");
  $("#backside-title").textContent = title;
  const grid = el("div", section, "", "bs-cols cols-4");
  for (let start = 0; start < entries.length; start += 10) {
    const column = el("div", grid, "", "bs-col");
    const labels = el("div", column, "", "bs-col-head");
    el("span", labels, "No.");
    el("span", labels, isConst ? "Symbol" : "Unit");
    for (const [code, label, description] of entries.slice(start, start + 10)) {
      const item = el("button", column, "", isConst ? "bs-item" : "bs-item conv");
      item.type = "button";
      item.title = description ? code + " " + description : code + " " + label;
      el("span", item, code, "bs-code");
      el("span", item, label, "bs-sym");
      item.onclick = () => {
        if (activeReferenceKind() !== kind) return;
        toggleBacksideCard(false);
        key("del");
        key(code[0]);
        key(code[1]);
      };
    }
  }
}

function toggleBacksideCard(force) {
  const modal = $("#backside-modal");
  const trigger = $("#backside-btn");
  if (!modal || !trigger) return;
  const open = typeof force === "boolean" ? force : modal.hidden;
  if (open) {
    const kind = activeReferenceKind();
    if (!kind) return;
    closeDropdowns();
    toggleShortcutsPopup(false);
    buildBacksideCard(kind);
  }
  modal.hidden = !open;
  trigger.setAttribute("aria-expanded", String(open));
  if (open) $("#backside-close").focus({ preventScroll: true });
  else if (!trigger.hidden) trigger.focus({ preventScroll: true });
  else if (!dialog.open) expr.focus({ preventScroll: true });
}

function initBacksideCard() {
  const modal = $("#backside-modal");
  const trigger = $("#backside-btn");
  const closeBtn = $("#backside-close");
  if (!modal || !trigger) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleBacksideCard();
  });
  closeBtn?.addEventListener("click", () => toggleBacksideCard(false));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) toggleBacksideCard(false);
  });
}

function nextSlot(back = false) {
  if (done) return false;
  const text = expr.value;
  const start = expr.selectionStart;
  const end = expr.selectionEnd;
  const slots = [...text.matchAll(/□/g)].map((m) => m.index);
  const slot = back
    ? slots.findLast((i) => i < start)
    : slots.find((i) => i >= end);
  if (slot !== undefined) {
    setCaret(slot, slot + 1);
    return true;
  }

  const open = enclosingGroups(text, start).find((i) => text[i] === "⟪");
  if (open !== undefined) {
    const close = matchForwardParen(text, open);
    if (close >= 0) {
      const fnStart = templateFunctionStart(text, open);
      const args = splitCallArgs(text, open, close, text.slice(fnStart, open));
      const arg = args.findIndex(([left, right]) => start >= left && start <= right);
      let target = args[arg + (back ? -1 : 1)]?.[0];
      if (target === undefined && back && text.slice(open - 2, open + 1) === "⟫/⟪") {
        target = matchBackwardParen(text, open - 2) + 1;
      }
      if (target === undefined && !back && text.startsWith("⟫/⟪", close)) {
        target = close + 3;
      }
      if (target === undefined && back && fnStart > 0 && text[fnStart - 1] === "^") {
        target = operandStart(text, fnStart - 1);
      }
      target ??= back ? fnStart : close + 1;
      setCaret(target, target + Number(text[target] === "□"));
      return true;
    }
  }

  const wrapped = back ? slots.at(-1) : slots[0];
  if (wrapped === undefined) return false;
  setCaret(wrapped, wrapped + 1);
  return true;
}

window.addEventListener("keyup", (e) => {
  if (e.key === "Shift" && shiftHeld) {
    shiftHeld = false;
    indicators();
  }
});
window.addEventListener("blur", () => {
  if (shiftHeld) {
    shiftHeld = false;
    indicators();
  }
});

document.addEventListener("keydown", (e) => {
  // Always handle `?` popup toggle unless typing inside a dialog text box
  const inDialogInput =
    dialog.open && e.target?.matches("input,textarea");

  if (e.target.id === "backside-btn" && (e.key === "Enter" || e.key === " ")) return;

  if (isBacksideOpen()) {
    if (e.key === "Escape") {
      e.preventDefault();
      toggleBacksideCard(false);
    }
    return;
  }

  if (isShortcutsOpen()) {
    if (e.key === "Escape" || e.key === "?") {
      e.preventDefault();
      toggleShortcutsPopup(false);
    }
    return;
  }

  if (e.key === "?" && !inDialogInput) {
    e.preventDefault();
    toggleShortcutsPopup(true);
    return;
  }

  if (dialog.dataset.panel === "diagnostic") {
    const diagnosticKeys = {
      Shift: "shift", F1: "shift", F2: "alpha", F3: "menu", Escape: "ac",
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      Enter: "equals", "=": "equals", ")": "rp", "(": "lp", "+": "plus",
      "-": "minus", "*": "mul", "/": "frac", "\\": "div", ".": "dot",
      Backspace: "del", Delete: "del", x: "x", l: "log", s: "sin",
      c: "cos", t: "tan", r: "sqrt", i: "integral", "^": "power",
    };
    const id = /^\d$/.test(e.key) ? e.key : diagnosticKeys[e.key];
    if (id && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) key(id);
    }
    return;
  }

  if (state.model === "fx-991ex" && power && !dialog.open &&
      ((e.key === "7" && latch === "shift") || (e.code === "Digit7" && e.shiftKey))) {
    e.preventDefault();
    if (!e.repeat) {
      latch = "shift";
      key("7");
    }
    return;
  }

  if (diagnosticShortcut && e.shiftKey && e.key === "Enter") {
    e.preventDefault();
    key("on");
    return;
  }

  if (
    (e.key === "Enter" || e.key === " ") &&
    !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey &&
    (e.target.matches(".solar") ||
      (isFirstEditionES() && e.target.matches("#keypad button")))
  )
    return;

  if (dialog.open) {
    if (e.defaultPrevented) return;
    const commands = {
      Escape: "ac",
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      F1: "shift",
      F2: "alpha",
      F3: "menu",
    };
    if (e.key === "F4") {
      e.preventDefault();
      if (state.model === "fx-991cw") {
        close();
        cwSettingsMenu();
      } else if (state.model === "fx-100ms") {
        close();
        msModeMenu();
      } else settings();
      return;
    }
    if (state.model === "fx-991cw" && (e.key === "PageUp" || e.key === "PageDown")) {
      e.preventDefault();
      key(e.key === "PageUp" ? "cw_pageup" : "cw_pagedown");
      return;
    }
    if (commands[e.key]) {
      e.preventDefault();
      key(commands[e.key]);
      return;
    }
    if (modeMenu && state.model === "fx-991ex" && /^[1-9a-c]$/i.test(e.key)) {
      e.preventDefault();
      selectMode(parseInt(e.key, 16) - 1);
      return;
    }
    if (
      (e.key === "Enter" && !(e.shiftKey && e.target.tagName === "TEXTAREA")) ||
      (e.key === "=" && !e.target.matches("input,textarea"))
    ) {
      e.preventDefault();
      key("equals");
      return;
    }
    if (e.key === "Backspace" && !e.target.matches("input,textarea")) {
      e.preventDefault();
      key("del");
      return;
    }
    if (!e.target.matches("input,textarea") && /^\d$/.test(e.key)) {
      e.preventDefault();
      key(e.key);
      return;
    }
    if (
      !e.target.matches("input,textarea") &&
      ["-", ".", "+", "*", "/", "(", ")", "^", ","].includes(e.key)
    ) {
      e.preventDefault();
      const opMap = {
        "-": "neg",
        ".": "dot",
        "+": "plus",
        "*": "mul",
        "/": "frac",
        "(": "lp",
        ")": "rp",
        "^": "power",
        ",": "comma",
      };
      key(opMap[e.key]);
      return;
    }
    if (!e.target.matches("input,textarea") && e.key.toLowerCase() === "x") {
      e.preventDefault();
      key("x");
      return;
    }
    if (
      !e.target.matches("input,textarea") &&
      /^[a-f]$/i.test(e.key) &&
      (modeMenu ||
        ["lcdmenu", "menu", "recall"].includes(dialog.dataset.panel) ||
        state.mode === 2)
    ) {
      const map = { a: "neg", b: "dms", c: "recip", d: "sin", e: "cos", f: "tan" };
      e.preventDefault();
      key(map[e.key.toLowerCase()]);
      return;
    }
    if (
      !e.target.matches("input,textarea") &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      playErrorSound();
    }
    return;
  }

  if (e.key === "Shift") {
    if (!shiftHeld && power) {
      shiftHeld = true;
      indicators();
    }
    return;
  }

  if (!power) {
    if (e.key === "Enter") {
      e.preventDefault();
      key("on");
    }
    return;
  }

  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo(e.shiftKey);
    }
    return;
  }

  const shortcut = {
    F1: "shift",
    F2: "alpha",
    F3: "menu",
    Escape: "ac",
    ArrowUp: "up",
    ArrowDown: "down",
  };
  if (e.key === "F4") {
    e.preventDefault();
    if (state.model === "fx-991cw") cwSettingsMenu();
    else if (state.model === "fx-100ms") msModeMenu();
    else settings();
    return;
  }
  if (state.model === "fx-991cw" && (e.key === "PageUp" || e.key === "PageDown")) {
    e.preventDefault();
    key(e.key === "PageUp" ? "cw_pageup" : "cw_pagedown");
    return;
  }
  if (shortcut[e.key]) {
    e.preventDefault();
    key(shortcut[e.key]);
    return;
  }
  if (e.key === "Tab") {
    if (nextSlot(e.shiftKey)) e.preventDefault();
    return;
  }
  if (
    e.key === "Enter" &&
    e.target.tagName === "BUTTON" &&
    document.activeElement !== expr &&
    e.target.id !== "expression"
  )
    return;

  if (e.key === "Enter" || e.key === "=") {
    e.preventDefault();
    if (e.shiftKey && e.key === "Enter") latch = "shift";
    key("equals");
    return;
  }

  if (e.key === "Backspace" || e.key === "Delete") {
    e.preventDefault();
    if (e.shiftKey && e.key === "Backspace") {
      key("ac");
      return;
    }
    if (e.key === "Delete" && !latch) deleteForward();
    else key("del");
    return;
  }

  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    key(e.key === "ArrowLeft" ? "left" : "right");
    return;
  }

  // Handle single-character calculator shortcuts cleanly (invalid key = error sound, nothing else!)
  if (e.key.length === 1 && !e.altKey) {
    const k = e.key;
    const low = k.toLowerCase();
    const shifted = e.shiftKey || latch === "shift";
    const clearShiftLatch = () => {
      if (latch === "shift") {
        latch = "";
        indicators();
      }
    };
    const modelDigitKey = (d) => {
      if (state.model === "fx-991cw") return "cw_" + d;
      if (state.model === "fx-991es-plus" && /^[1-5]$/.test(d)) return "es_" + d;
      if (state.model === "fx-100ms" && /^[1-9]$/.test(d)) return "ms_" + d;
      return d;
    };
    const modelOpKey = (op) => {
      if (state.model === "fx-991cw") {
        return { dot: "cw_dot", plus: "cw_plus", minus: "cw_minus", mul: "mul", div: "div" }[op] || op;
      }
      if (state.model === "fx-100ms") {
        return { plus: "ms_plus", minus: "ms_minus" }[op] || op;
      }
      return op;
    };

    // Base-N mode strict keyboard guard (supports mixed-base d/h/b/o prefixes)
    if (state.mode === 2) {
      let effectiveBase = state.base;
      if (!done) {
        const beforeCur = expr.value.slice(
          0,
          expr.selectionStart ?? expr.value.length,
        );
        const prefM = /(?:^|[^A-Za-z0-9])([dhbo])[0-9A-Fa-f]*$/.exec(beforeCur);
        if (prefM) effectiveBase = { d: 10, h: 16, b: 2, o: 8 }[prefM[1]];
      }
      if (/^[0-9]$/.test(k)) {
        e.preventDefault();
        if (latch) {
          key(modelDigitKey(k));
          return;
        }
        if (Number(k) >= effectiveBase) {
          playErrorSound();
          return;
        }
        insert(k);
        return;
      }
      if (effectiveBase === 16 && /^[a-f]$/.test(low)) {
        e.preventDefault();
        clearShiftLatch();
        insert(low.toUpperCase());
        return;
      }
      if (k === "+" || k === "-" || k === "*" || k === "/" || k === "(" || k === ")") {
        e.preventDefault();
        clearShiftLatch();
        if (k === "(") insert("(");
        else if (k === ")") insert(")");
        else {
          insert({ "+": "+", "-": "−", "*": "×", "/": "÷" }[k], {
            continue: true,
          });
        }
        return;
      }
      e.preventDefault();
      playErrorSound();
      return;
    }

    // 1. Shift + < (`<` key): Polar angle ∠ in Complex mode ONLY
    if (k === "<") {
      e.preventDefault();
      clearShiftLatch();
      if (state.mode === 1) insert("∠", { continue: true });
      else playErrorSound();
      return;
    }

    // 2. Numbers 0-9 & decimal point
    if (/^[0-9]$/.test(k)) {
      e.preventDefault();
      if (latch) {
        key(modelDigitKey(k));
        return;
      }
      insert(k);
      return;
    }
    if (k === ".") {
      e.preventDefault();
      if (latch) key(modelOpKey("dot"));
      else insert(".");
      return;
    }

    // 3. Basic arithmetic operators, fraction, power, parens, comma, !, %
    if (k === "+") {
      e.preventDefault();
      if (latch) key(modelOpKey("plus"));
      else insert("+", { continue: true });
      return;
    }
    if (k === "-") {
      e.preventDefault();
      if (latch) key(modelOpKey("minus"));
      else insert("−", { continue: true });
      return;
    }
    if (k === "*") {
      e.preventDefault();
      if (latch) key(modelOpKey("mul"));
      else insert("×", { continue: true });
      return;
    }
    if (k === "/") {
      e.preventDefault();
      if (latch) key(modelOpKey("div"));
      else if (isMathLive()) insertFraction();
      else insert("÷", { continue: true });
      return;
    }
    if (k === "\\") {
      e.preventDefault();
      clearShiftLatch();
      if (state.model === "fx-100ms") insert("⌟", { continue: true });
      else insert("÷", { continue: true });
      return;
    }
    if (k === "^") {
      e.preventDefault();
      clearShiftLatch();
      insertPower();
      return;
    }
    if (k === "(") {
      e.preventDefault();
      clearShiftLatch();
      insert("(");
      return;
    }
    if (k === ")") {
      e.preventDefault();
      clearShiftLatch();
      insert(")");
      return;
    }
    if (k === ",") {
      e.preventDefault();
      clearShiftLatch();
      insert(",");
      return;
    }
    if (k === "!") {
      e.preventDefault();
      clearShiftLatch();
      wrapOperand("(□)!");
      return;
    }
    if (k === "%") {
      e.preventDefault();
      clearShiftLatch();
      insert("%", { continue: true });
      return;
    }

    // 4. Exact user-requested scientific letter shortcuts (+ Shift for shifted materials!)
    if (low === "p") {
      e.preventDefault();
      clearShiftLatch();
      if (shifted) {
        if (state.model === "fx-991cw") {
          const leading =
            done || expr.value.slice(0, expr.selectionStart).match(/[\w)⟫π°!]$/);
          insert((leading ? "" : "1") + "×10^⟪□⟫", { continue: true });
        } else {
          insert("⏨", { continue: true });
        }
      } else {
        insert("π");
      }
      return;
    }
    if (low === "e") {
      e.preventDefault();
      clearShiftLatch();
      if (shifted) insert("e^⟪□⟫");
      else insert("e");
      return;
    }
    if (low === "s") {
      e.preventDefault();
      clearShiftLatch();
      if (!shifted && done && !latch) {
        key(state.model === "fx-991cw" ? "cw_format" : "sd");
      } else {
        insert(shifted ? "asin(" : "sin(");
      }
      return;
    }
    if (low === "c") {
      e.preventDefault();
      clearShiftLatch();
      insert(shifted ? "acos(" : "cos(");
      return;
    }
    if (low === "t") {
      e.preventDefault();
      clearShiftLatch();
      insert(shifted ? "atan(" : "tan(");
      return;
    }
    if (low === "r") {
      e.preventDefault();
      clearShiftLatch();
      insert(shifted ? "cbrt⟪□⟫" : "sqrt⟪□⟫");
      return;
    }
    if (low === "d") {
      e.preventDefault();
      clearShiftLatch();
      if (shifted) key("sd");
      else if (state.mode === 1) playErrorSound();
      else insert("diff⟪□,□⟫");
      return;
    }
    if (low === "i") {
      e.preventDefault();
      clearShiftLatch();
      if (state.mode === 1) {
        insert(shifted ? "∠" : "i", { continue: shifted });
      } else {
        insert(shifted ? "diff⟪□,□⟫" : integralTemplate());
      }
      return;
    }
    if (low === "x") {
      e.preventDefault();
      clearShiftLatch();
      if (shifted && state.mode === 1) {
        playErrorSound();
        return;
      }
      insert(shifted ? "sum⟪□,□,□⟫" : "x");
      return;
    }

    // 5. Invalid key -> subtle background error sound, nothing else!
    e.preventDefault();
    playErrorSound();
  }
});

initStudioDropdownEvents();
initShortcutsPopup();
initBacksideCard();
initSolarSensor();
initNotationClick();
const resyncLcdLayout = () => {
  queueCaretScroll();
  syncAnswerOverflow();
};
document.fonts?.addEventListener("loadingdone", resyncLcdLayout);
window.addEventListener("resize", resyncLcdLayout);
renderModel();
if (isExBaseMode()) writeClassWizBase(0);
else writeScreen("", false);
indicators();

"use strict";
(function () {
  const drawerHandle = document.getElementById("bijoy-drawer-handle");
  const drawerBackdrop = document.getElementById("bijoy-drawer-backdrop");
  const leftDrawer = document.getElementById("bijoy-left-drawer");
  const drawerClose = document.getElementById("bijoy-drawer-close");
  const backdrop = document.getElementById("bijoy-sheet-backdrop");
  const sheetTitle = document.getElementById("bijoy-sheet-title");
  const sheetBody = document.getElementById("bijoy-sheet-body");
  const sheetClose = document.getElementById("bijoy-sheet-close");

  if (!backdrop || !sheetTitle || !sheetBody || !sheetClose) return;

  function openDrawer() {
    if (drawerBackdrop) drawerBackdrop.hidden = false;
  }

  function closeDrawer() {
    if (drawerBackdrop) drawerBackdrop.hidden = true;
  }

  function setActiveNav() {}

  const CONVERTER_CATEGORIES = {
    Length: {
      units: {
        m: 1,
        km: 1000,
        cm: 0.01,
        mm: 0.001,
        in: 0.0254,
        ft: 0.3048,
        yd: 0.9144,
        mi: 1609.344,
      },
      labels: {
        m: "Meter (m)",
        km: "Kilometer (km)",
        cm: "Centimeter (cm)",
        mm: "Millimeter (mm)",
        in: "Inch (in)",
        ft: "Foot (ft)",
        yd: "Yard (yd)",
        mi: "Mile (mi)",
      },
    },
    Mass: {
      units: {
        kg: 1,
        g: 0.001,
        mg: 1e-6,
        lb: 0.45359237,
        oz: 0.028349523125,
        t: 1000,
      },
      labels: {
        kg: "Kilogram (kg)",
        g: "Gram (g)",
        mg: "Milligram (mg)",
        lb: "Pound (lb)",
        oz: "Ounce (oz)",
        t: "Metric Ton (t)",
      },
    },
    Temperature: {
      units: { C: "C", F: "F", K: "K" },
      labels: {
        C: "Celsius (°C)",
        F: "Fahrenheit (°F)",
        K: "Kelvin (K)",
      },
    },
    Area: {
      units: {
        m2: 1,
        km2: 1e6,
        cm2: 1e-4,
        ha: 10000,
        acre: 4046.8564224,
        ft2: 0.09290304,
      },
      labels: {
        m2: "Square Meter (m²)",
        km2: "Square Km (km²)",
        cm2: "Square Cm (cm²)",
        ha: "Hectare (ha)",
        acre: "Acre",
        ft2: "Square Foot (ft²)",
      },
    },
    Volume: {
      units: {
        L: 1,
        mL: 0.001,
        m3: 1000,
        gal: 3.785411784,
      },
      labels: {
        L: "Liter (L)",
        mL: "Milliliter (mL)",
        m3: "Cubic Meter (m³)",
        gal: "US Gallon (gal)",
      },
    },
    Speed: {
      units: {
        ms: 1,
        kmh: 1 / 3.6,
        mph: 0.44704,
        kn: 0.514444,
      },
      labels: {
        ms: "m/s",
        kmh: "km/h",
        mph: "mph",
        kn: "Knots (kn)",
      },
    },
    Time: {
      units: {
        s: 1,
        min: 60,
        h: 3600,
        d: 86400,
      },
      labels: {
        s: "Second (s)",
        min: "Minute (min)",
        h: "Hour (h)",
        d: "Day (d)",
      },
    },
    Data: {
      units: {
        B: 1,
        KB: 1024,
        MB: 1048576,
        GB: 1073741824,
        TB: 1099511627776,
      },
      labels: {
        B: "Byte (B)",
        KB: "Kilobyte (KB)",
        MB: "Megabyte (MB)",
        GB: "Gigabyte (GB)",
        TB: "Terabyte (TB)",
      },
    },
  };

  let convState = {
    cat: "Length",
    val: "1",
    from: "km",
    to: "m",
  };

  function setActiveNav(tab) {
    activeTab = tab;
    nav.querySelectorAll(".bijoy-nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
  }

  function closeSheet() {
    backdrop.hidden = true;
    sheetBody.replaceChildren();
    setActiveNav("calc");
  }

  function openSheet(tab, title, renderFn) {
    setActiveNav(tab);
    sheetTitle.textContent = title;
    sheetBody.replaceChildren();
    renderFn();
    backdrop.hidden = false;
  }

  function formatNumber(n) {
    if (!Number.isFinite(n)) return "Error";
    return String(Number(n.toPrecision(10)));
  }

  function convertValue(cat, val, from, to) {
    const num = parseFloat(val);
    if (!Number.isFinite(num)) return "0";
    if (cat === "Temperature") {
      let c = num;
      if (from === "F") c = ((num - 32) * 5) / 9;
      else if (from === "K") c = num - 273.15;
      let out = c;
      if (to === "F") out = (c * 9) / 5 + 32;
      else if (to === "K") out = c + 273.15;
      return formatNumber(out);
    }
    const table = CONVERTER_CATEGORIES[cat].units;
    return formatNumber((num * table[from]) / table[to]);
  }

  function insertIntoCalculator(text) {
    const exprEl = document.getElementById("expression");
    if (!exprEl) return;
    if (typeof dialog !== "undefined" && dialog.open && typeof close === "function") {
      close();
    }
    if (typeof writeScreen === "function") {
      writeScreen(String(text), false);
    } else {
      exprEl.value = String(text);
    }
    if (typeof setCaret === "function") {
      setCaret(exprEl.value.length);
    }
    closeSheet();
  }

  function renderHistory() {
    const items = typeof state !== "undefined" && Array.isArray(state.history) ? state.history : [];
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "bijoy-empty";
      empty.textContent = "No calculation history yet. Evaluate an expression to see it here.";
      sheetBody.appendChild(empty);
      return;
    }

    const list = document.createElement("div");
    list.className = "bijoy-list";
    items.slice(0, 40).forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bijoy-history-item";

      const ex = document.createElement("div");
      ex.className = "bijoy-history-expr";
      ex.textContent = item.label || item.text || "";

      const val = document.createElement("div");
      val.className = "bijoy-history-val";
      val.textContent = item.text || "";

      btn.appendChild(ex);
      btn.appendChild(val);
      btn.addEventListener("click", () => {
        insertIntoCalculator(item.replay || item.text || "");
      });
      list.appendChild(btn);
    });
    sheetBody.appendChild(list);

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "bijoy-btn danger";
    clearBtn.textContent = "Clear History";
    clearBtn.addEventListener("click", () => {
      if (typeof state !== "undefined") {
        state.history = [];
        if (typeof save === "function") save();
      }
      sheetBody.replaceChildren();
      renderHistory();
    });
    sheetBody.appendChild(clearBtn);
  }

  function renderConverter() {
    const catLabel = document.createElement("div");
    catLabel.className = "bijoy-section-label";
    catLabel.textContent = "Category";
    sheetBody.appendChild(catLabel);

    const catSelect = document.createElement("select");
    catSelect.className = "bijoy-select";
    Object.keys(CONVERTER_CATEGORIES).forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c;
      if (c === convState.cat) opt.selected = true;
      catSelect.appendChild(opt);
    });
    sheetBody.appendChild(catSelect);

    const inputLabel = document.createElement("div");
    inputLabel.className = "bijoy-section-label";
    inputLabel.textContent = "Value & Units";
    sheetBody.appendChild(inputLabel);

    const valInput = document.createElement("input");
    valInput.type = "number";
    valInput.inputMode = "decimal";
    valInput.className = "bijoy-input";
    valInput.value = convState.val;
    sheetBody.appendChild(valInput);

    const row = document.createElement("div");
    row.className = "bijoy-conv-row";
    const fromSelect = document.createElement("select");
    fromSelect.className = "bijoy-select";
    const toSelect = document.createElement("select");
    toSelect.className = "bijoy-select";
    row.appendChild(fromSelect);
    row.appendChild(toSelect);
    sheetBody.appendChild(row);

    const resBox = document.createElement("div");
    resBox.className = "bijoy-conv-result";
    const resVal = document.createElement("strong");
    const useBtn = document.createElement("button");
    useBtn.type = "button";
    useBtn.className = "bijoy-btn primary";
    useBtn.textContent = "Use";
    resBox.appendChild(resVal);
    resBox.appendChild(useBtn);
    sheetBody.appendChild(resBox);

    function populateUnits() {
      const labels = CONVERTER_CATEGORIES[convState.cat].labels;
      const keys = Object.keys(labels);
      if (!keys.includes(convState.from)) convState.from = keys[0];
      if (!keys.includes(convState.to)) convState.to = keys[1] || keys[0];
      fromSelect.replaceChildren();
      toSelect.replaceChildren();
      keys.forEach((k) => {
        const o1 = document.createElement("option");
        o1.value = k;
        o1.textContent = labels[k];
        if (k === convState.from) o1.selected = true;
        fromSelect.appendChild(o1);

        const o2 = document.createElement("option");
        o2.value = k;
        o2.textContent = labels[k];
        if (k === convState.to) o2.selected = true;
        toSelect.appendChild(o2);
      });
    }

    function updateResult() {
      const out = convertValue(convState.cat, convState.val, convState.from, convState.to);
      resVal.textContent = `${out} ${convState.to}`;
      return out;
    }

    populateUnits();
    updateResult();

    catSelect.addEventListener("change", () => {
      convState.cat = catSelect.value;
      populateUnits();
      updateResult();
    });
    valInput.addEventListener("input", () => {
      convState.val = valInput.value;
      updateResult();
    });
    fromSelect.addEventListener("change", () => {
      convState.from = fromSelect.value;
      updateResult();
    });
    toSelect.addEventListener("change", () => {
      convState.to = toSelect.value;
      updateResult();
    });
    useBtn.addEventListener("click", () => {
      const out = convertValue(convState.cat, convState.val, convState.from, convState.to);
      if (out !== "Error") insertIntoCalculator(out);
    });
  }

  function renderCalculatorChooser() {
    const models = typeof CALCULATOR_MODELS !== "undefined" ? CALCULATOR_MODELS : [];
    const currentModel = typeof state !== "undefined" ? state.model : "fx-991ex";
    const currentTheme = typeof state !== "undefined" ? state.theme : "black-white";

    const mLabel = document.createElement("div");
    mLabel.className = "bijoy-section-label";
    mLabel.textContent = "Calculator Model";
    sheetBody.appendChild(mLabel);

    const mGrid = document.createElement("div");
    mGrid.className = "bijoy-grid-2";
    models.forEach((m) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "bijoy-chip" + (m.id === currentModel ? " active" : "");
      chip.innerHTML = `<span>${m.shortName}</span><small>${m.subtitle}</small>`;
      chip.addEventListener("click", () => {
        if (typeof switchModel === "function") switchModel(m.id);
        closeSheet();
      });
      mGrid.appendChild(chip);
    });
    sheetBody.appendChild(mGrid);

    const spec = models.find((m) => m.id === currentModel) || models[0];
    if (spec && spec.colors) {
      const cLabel = document.createElement("div");
      cLabel.className = "bijoy-section-label";
      cLabel.textContent = "Color / Edition";
      sheetBody.appendChild(cLabel);

      const cGrid = document.createElement("div");
      cGrid.className = "bijoy-grid-2";
      spec.colors.forEach((c) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "bijoy-chip" + (c.id === currentTheme ? " active" : "");
        chip.innerHTML = `<span>${c.label}</span><small>${c.caption}</small>`;
        chip.addEventListener("click", () => {
          if (typeof setTheme === "function") setTheme(c.id);
          closeSheet();
        });
        cGrid.appendChild(chip);
      });
      sheetBody.appendChild(cGrid);
    }
  }

  const photoModelBtn = document.getElementById("photo-model-btn");
  const photoModelLabel = document.getElementById("photo-model-label");
  const vectorModelRow = document.querySelector(".device-model-row");
  const MODEL_NAMES = {
    "fx-991ex": "fx-991EX",
    "fx-991cw": "fx-991CW",
    "fx-991es-plus": "fx-991ES+",
    "fx-100ms": "fx-100MS",
  };
  function syncModelLabels() {
    const m = document.body.dataset.model || "fx-991ex";
    const label = MODEL_NAMES[m] || m;
    if (photoModelLabel) photoModelLabel.textContent = label;
    if (photoModelBtn) photoModelBtn.hidden = !document.body.dataset.photo;
  }
  syncModelLabels();
  new MutationObserver(syncModelLabels).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-model", "data-photo"],
  });
  if (photoModelBtn) {
    photoModelBtn.addEventListener("click", () => {
      openSheet("chooser", "Choose Calculator", renderCalculatorChooser);
    });
  }
  if (vectorModelRow) {
    vectorModelRow.addEventListener("click", () => {
      openSheet("chooser", "Choose Calculator", renderCalculatorChooser);
    });
  }

  function renderSettings() {
    const models = typeof CALCULATOR_MODELS !== "undefined" ? CALCULATOR_MODELS : [];
    const currentModel = typeof state !== "undefined" ? state.model : "fx-991ex";
    const currentTheme = typeof state !== "undefined" ? state.theme : "black-white";

    // Calculator Model
    const mLabel = document.createElement("div");
    mLabel.className = "bijoy-section-label";
    mLabel.textContent = "Calculator Model";
    sheetBody.appendChild(mLabel);

    const mGrid = document.createElement("div");
    mGrid.className = "bijoy-grid-2";
    models.forEach((m) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "bijoy-chip" + (m.id === currentModel ? " active" : "");
      chip.innerHTML = `<span>${m.shortName}</span><small>${m.subtitle}</small>`;
      chip.addEventListener("click", () => {
        if (typeof switchModel === "function") switchModel(m.id);
        sheetBody.replaceChildren();
        renderSettings();
      });
      mGrid.appendChild(chip);
    });
    sheetBody.appendChild(mGrid);

    // Color / Edition
    const spec = models.find((m) => m.id === currentModel) || models[0];
    if (spec && spec.colors) {
      const cLabel = document.createElement("div");
      cLabel.className = "bijoy-section-label";
      cLabel.textContent = "Color / Edition";
      sheetBody.appendChild(cLabel);

      const cGrid = document.createElement("div");
      cGrid.className = "bijoy-grid-2";
      spec.colors.forEach((c) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "bijoy-chip" + (c.id === currentTheme ? " active" : "");
        chip.innerHTML = `<span>${c.label}</span><small>${c.caption}</small>`;
        chip.addEventListener("click", () => {
          if (typeof setTheme === "function") setTheme(c.id);
          sheetBody.replaceChildren();
          renderSettings();
        });
        cGrid.appendChild(chip);
      });
      sheetBody.appendChild(cGrid);
    }

    // Angle Unit
    if (typeof state !== "undefined" && state.settings) {
      const aLabel = document.createElement("div");
      aLabel.className = "bijoy-section-label";
      aLabel.textContent = "Angle Unit";
      sheetBody.appendChild(aLabel);

      const aGrid = document.createElement("div");
      aGrid.className = "bijoy-grid-3";
      ["DEG", "RAD", "GRAD"].forEach((ang) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "bijoy-chip" + (state.settings.angle === ang ? " active" : "");
        chip.textContent = ang;
        chip.addEventListener("click", () => {
          state.settings.angle = ang;
          if (typeof indicators === "function") indicators();
          if (typeof save === "function") save();
          sheetBody.replaceChildren();
          renderSettings();
        });
        aGrid.appendChild(chip);
      });
      sheetBody.appendChild(aGrid);
    }

    // Native Setup & Reference Card
    const toolsRow = document.createElement("div");
    toolsRow.className = "bijoy-grid-2";

    const setupBtn = document.createElement("button");
    setupBtn.type = "button";
    setupBtn.className = "bijoy-btn";
    setupBtn.textContent = "Calculator Setup";
    setupBtn.addEventListener("click", () => {
      closeSheet();
      if (state.model === "fx-991cw" && typeof cwSettingsMenu === "function") cwSettingsMenu();
      else if (typeof settings === "function") settings();
    });
    toolsRow.appendChild(setupBtn);

    const refBtn = document.createElement("button");
    refBtn.type = "button";
    refBtn.className = "bijoy-btn";
    refBtn.textContent = "Constants & Conv";
    refBtn.addEventListener("click", () => {
      closeSheet();
      const bsBtn = document.getElementById("backside-btn");
      if (bsBtn && !bsBtn.hidden) bsBtn.click();
      else if (typeof openConstConv === "function") openConstConv(true);
    });
    toolsRow.appendChild(refBtn);

    sheetBody.appendChild(toolsRow);
  }

  if (drawerHandle) drawerHandle.addEventListener("click", openDrawer);
  if (drawerClose) drawerClose.addEventListener("click", closeDrawer);
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener("click", (e) => {
      if (e.target === drawerBackdrop) closeDrawer();
    });
  }
  if (leftDrawer) {
    leftDrawer.addEventListener("click", (e) => {
      const btn = e.target.closest(".bijoy-drawer-item");
      if (!btn) return;
      const tab = btn.dataset.tab;
      closeDrawer();
      if (tab === "modes") {
        if (typeof state !== "undefined") {
          if (state.model === "fx-991cw" && typeof cwHomeMenu === "function") cwHomeMenu();
          else if (state.model === "fx-100ms" && typeof msModeMenu === "function") msModeMenu();
          else if (typeof chooseMode === "function") chooseMode();
        }
        return;
      }
      if (tab === "history") openSheet("history", "Calculation History", renderHistory);
      else if (tab === "converter") openSheet("converter", "Unit Converter", renderConverter);
      else if (tab === "settings") openSheet("settings", "Bijoy CalC Settings", renderSettings);
      else if (tab === "chooser") openSheet("chooser", "Choose Calculator", renderCalculatorChooser);
    });
  }

  // Touch swipe from left edge to open drawer, swipe left to close
  let swipeStartX = null;
  let swipeStartY = null;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 36 || (drawerBackdrop && !drawerBackdrop.hidden)) {
      swipeStartX = t.clientX;
      swipeStartY = t.clientY;
    } else {
      swipeStartX = null;
    }
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (swipeStartX === null || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartX;
    const dy = Math.abs(t.clientY - swipeStartY);
    if (dy < 60) {
      if (swipeStartX <= 36 && dx > 48) openDrawer();
      else if (drawerBackdrop && !drawerBackdrop.hidden && dx < -48) closeDrawer();
    }
    swipeStartX = null;
  }, { passive: true });

  sheetClose.addEventListener("click", closeSheet);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeSheet();
  });
})();


/* ==========================================================================
   PHOTOREALISTIC HARDWARE PHOTO OVERLAY CONTROLLER (fx-991EX & fx-991CW)
   ========================================================================== */
(function () {
  const EX_COORDS = {
    // Top 4 metallic buttons
    shift: [7.4, 37.1, 8.2, 4.2],
    alpha: [21.1, 37.1, 8.2, 4.2],
    menu: [70.1, 37.1, 8.2, 4.2],
    on: [83.8, 37.1, 8.2, 4.2],
    // D-pad
    up: [42.0, 36.8, 16.0, 3.4],
    down: [42.0, 43.3, 16.0, 3.4],
    left: [33.8, 39.2, 8.8, 5.5],
    right: [57.4, 39.2, 8.8, 5.5],
    // Row 0 (partial)
    optn: [6.2, 45.2, 12.6, 3.8],
    calc: [21.2, 45.2, 12.6, 3.8],
    integral: [66.2, 45.2, 12.6, 3.8],
    x: [81.2, 45.2, 12.6, 3.8],
    // Row 1
    frac: [6.2, 50.8, 12.6, 3.8],
    sqrt: [21.2, 50.8, 12.6, 3.8],
    square: [36.2, 50.8, 12.6, 3.8],
    power: [51.2, 50.8, 12.6, 3.8],
    log: [66.2, 50.8, 12.6, 3.8],
    ln: [81.2, 50.8, 12.6, 3.8],
    // Row 2
    neg: [6.2, 56.5, 12.6, 3.8],
    dms: [21.2, 56.5, 12.6, 3.8],
    recip: [36.2, 56.5, 12.6, 3.8],
    sin: [51.2, 56.5, 12.6, 3.8],
    cos: [66.2, 56.5, 12.6, 3.8],
    tan: [81.2, 56.5, 12.6, 3.8],
    // Row 3
    sto: [6.2, 62.2, 12.6, 3.8],
    eng: [21.2, 62.2, 12.6, 3.8],
    lp: [36.2, 62.2, 12.6, 3.8],
    rp: [51.2, 62.2, 12.6, 3.8],
    sd: [66.2, 62.2, 12.6, 3.8],
    mem: [81.2, 62.2, 12.6, 3.8],
    // Num Row 1
    7: [6.2, 68.7, 15.6, 4.9],
    8: [24.2, 68.7, 15.6, 4.9],
    9: [42.2, 68.7, 15.6, 4.9],
    del: [60.2, 68.7, 15.6, 4.9],
    ac: [78.2, 68.7, 15.6, 4.9],
    // Num Row 2
    4: [6.2, 75.5, 15.6, 4.9],
    5: [24.2, 75.5, 15.6, 4.9],
    6: [42.2, 75.5, 15.6, 4.9],
    mul: [60.2, 75.5, 15.6, 4.9],
    div: [78.2, 75.5, 15.6, 4.9],
    // Num Row 3
    1: [6.2, 82.3, 15.6, 4.9],
    2: [24.2, 82.3, 15.6, 4.9],
    3: [42.2, 82.3, 15.6, 4.9],
    plus: [60.2, 82.3, 15.6, 4.9],
    minus: [78.2, 82.3, 15.6, 4.9],
    // Num Row 4
    0: [6.2, 89.2, 15.6, 4.9],
    dot: [24.2, 89.2, 15.6, 4.9],
    exp: [42.2, 89.2, 15.6, 4.9],
    ans: [60.2, 89.2, 15.6, 4.9],
    equals: [78.2, 89.2, 15.6, 4.9],
  };

  const CW_COORDS = {
    // Left 2x2
    on: [8.1, 36.8, 10.5, 4.6],
    cw_home: [22.3, 36.8, 10.5, 4.6],
    cw_settings: [8.1, 43.3, 10.5, 4.6],
    cw_back: [22.3, 43.3, 10.5, 4.6],
    // Center D-pad
    up: [51.4, 37.1, 10.6, 4.5],
    left: [36.9, 43.3, 10.6, 4.5],
    cw_ok: [51.4, 43.3, 10.6, 4.5],
    right: [65.8, 43.3, 10.6, 4.5],
    down: [51.4, 49.4, 10.6, 4.5],
    // Page rocker
    cw_pageup: [81.6, 36.9, 10.6, 5.5],
    cw_pagedown: [81.6, 42.5, 10.6, 5.5],
    // Utility row
    shift: [7.5, 50.4, 10.6, 4.6],
    cw_var: [22.0, 50.4, 10.6, 4.6],
    cw_func: [36.5, 50.4, 10.6, 4.6],
    cw_catalog: [67.2, 50.4, 10.6, 4.6],
    cw_tools: [81.8, 50.4, 10.6, 4.6],
    // Sci Row 1
    cw_x: [7.5, 56.6, 10.6, 4.6],
    cw_frac: [22.3, 56.6, 10.6, 4.6],
    cw_sqrt: [37.1, 56.6, 10.6, 4.6],
    cw_pow: [52.0, 56.6, 10.6, 4.6],
    cw_sq: [66.8, 56.6, 10.6, 4.6],
    cw_logb: [81.6, 56.6, 10.6, 4.6],
    // Sci Row 2
    ans: [7.5, 62.6, 10.6, 4.6],
    sin: [22.3, 62.6, 10.6, 4.6],
    cos: [37.1, 62.6, 10.6, 4.6],
    tan: [52.0, 62.6, 10.6, 4.6],
    cw_lp: [66.8, 62.6, 10.6, 4.6],
    cw_rp: [81.6, 62.6, 10.6, 4.6],
    // Num Row 1
    cw_7: [7.2, 69.2, 13.2, 5.4],
    cw_8: [25.3, 69.2, 13.2, 5.4],
    cw_9: [43.4, 69.2, 13.2, 5.4],
    del: [61.5, 69.2, 13.2, 5.4],
    ac: [79.7, 69.2, 13.2, 5.4],
    // Num Row 2
    cw_4: [7.2, 76.2, 13.2, 5.4],
    cw_5: [25.3, 76.2, 13.2, 5.4],
    cw_6: [43.4, 76.2, 13.2, 5.4],
    mul: [61.5, 76.2, 13.2, 5.4],
    div: [79.7, 76.2, 13.2, 5.4],
    // Num Row 3
    cw_1: [7.2, 83.2, 13.2, 5.4],
    cw_2: [25.3, 83.2, 13.2, 5.4],
    cw_3: [43.4, 83.2, 13.2, 5.4],
    cw_plus: [61.5, 83.2, 13.2, 5.4],
    cw_minus: [79.7, 83.2, 13.2, 5.4],
    // Num Row 4
    cw_0: [7.2, 90.2, 13.2, 5.4],
    cw_dot: [25.3, 90.2, 13.2, 5.4],
    cw_exp: [43.4, 90.2, 13.2, 5.4],
    cw_format: [61.5, 90.2, 13.2, 5.4],
    equals: [79.7, 90.2, 13.2, 5.4],
  };

  function syncPhotoOverlay() {
    const body = document.body;
    const model = body.dataset.model || "fx-991ex";
    const theme = body.dataset.theme || "black-white";
    const photoEl = document.getElementById("device-photo");
    const keypadEl = document.getElementById("keypad");
    if (!photoEl || !keypadEl) return;

    const usePhoto =
      theme === "black-white" && (model === "fx-991ex" || model === "fx-991cw");

    if (!usePhoto) {
      delete body.dataset.photo;
      photoEl.hidden = true;
      photoEl.removeAttribute("src");
      return;
    }

    body.dataset.photo = model;
    const targetSrc = model === "fx-991ex" ? "img/fx-991EX_F.png" : "img/fx-991CW_F.png";
    if (photoEl.getAttribute("src") !== targetSrc) {
      photoEl.src = targetSrc;
    }
    photoEl.hidden = false;

    const map = model === "fx-991ex" ? EX_COORDS : CW_COORDS;
    keypadEl.querySelectorAll("[data-key]").forEach((btn) => {
      const coords = map[btn.dataset.key];
      if (!coords) return;
      btn.style.setProperty("--px", coords[0] + "%");
      btn.style.setProperty("--py", coords[1] + "%");
      btn.style.setProperty("--pw", coords[2] + "%");
      btn.style.setProperty("--ph", coords[3] + "%");
    });
  }

  const obs = new MutationObserver(() => syncPhotoOverlay());
  obs.observe(document.body, { attributes: true, attributeFilter: ["data-model", "data-theme"] });
  const keypad = document.getElementById("keypad");
  if (keypad) obs.observe(keypad, { childList: true, subtree: true });
  syncPhotoOverlay();
})();

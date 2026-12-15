// Authentic Casio fx-991EX 5 × 45 Spreadsheet (Quick Start Guide pp.28-35).
function spreadsheet() {
  const book = (state.books[7] ||= {}),
    cells = (book.cells ||= {});
  const p = openPanel("Spreadsheet");
  dialog.dataset.panel = "sheet";
  const grid = el("table", p, "", "sheet-grid"),
    line = el("div", p, "", "sheet-line");
  let col = book.col || 0,
    row = book.row || 1,
    top = Math.max(1, row - 3),
    left = Math.max(0, col - 3);
  let editing = null,
    grab = null,
    copy = null;
  const cache = (book.display ||= {});
  const keyAt = (c, r) => String.fromCharCode(65 + c) + r,
    here = () => keyAt(col, row);
  const evaluator = () => ModeTools.sheetEvaluator(cells, ctx());

  function translated(source, from, to) {
    if (!source.startsWith("=")) return source;
    const ev = evaluator(),
      [c, r] = ev.indices(from),
      [dc, dr] = ev.indices(to);
    return source.replace(
      /(\$?)([A-E])(\$?)([1-9]\d*)\b/gi,
      (_, fixedC, letter, fixedR, num) => {
        const dest =
          String.fromCharCode(
            letter.toUpperCase().charCodeAt(0) + (fixedC ? 0 : dc - c),
          ) +
          (+num + (fixedR ? 0 : dr - r));
        ev.indices(dest);
        return fixedC + dest[0] + fixedR + dest.slice(1);
      },
    );
  }

  function store(edits) {
    const prospective = { ...cells, ...edits };
    const check = ModeTools.sheetEvaluator(prospective, ctx());
    for (const [ref, src] of Object.entries(edits)) {
      if (src && !src.startsWith("=")) {
        // Non-formula entries (including Mean(B1:B6) without leading '=' as in QSG p.32)
        // evaluate once and store the resulting numeric constant.
        edits[ref] = String(check.value(ref));
      }
    }
    if (space({ ...cells, ...edits }) < 0)
      throw Error("Memory ERROR (1700 Bytes max).");
    for (const ref of Object.keys(edits)) if (edits[ref]) check.value(ref);
    for (const ref of Object.keys(edits)) delete cache[ref];
    for (const [k, v] of Object.entries(edits))
      if (v === "") delete cells[k];
      else cells[k] = v;
    save();
  }

  function formatCellValue(v) {
    const s = fmt(v);
    return s.length > 7 ? Number(v.toPrecision(5)).toString() : s;
  }

  function draw(focus = true) {
    book.col = col;
    book.row = row;
    top = Math.max(1, Math.min(top, row));
    if (row >= top + 4) top = row - 3;
    left = Math.max(0, Math.min(left, col));
    if (col >= left + 4) left = col - 3;
    grid.replaceChildren();
    const h = el("tr", grid);
    el("th", h);
    for (let c = left; c < left + 4; c++) el("th", h, keyAt(c, ""));
    const E = evaluator();
    for (let r = top; r < top + 4; r++) {
      const tr = el("tr", grid);
      el("th", tr, String(r));
      for (let c = left; c < left + 4; c++) {
        const k = keyAt(c, r),
          cell = el("td", tr);
        let value = "";
        if (cells[k])
          try {
            if (state.settings.sheetAuto || cache[k] === undefined)
              cache[k] = E.value(k);
            value = formatCellValue(cache[k]);
          } catch {
            value = "ERROR";
          }
        const b = btn(
          cell,
          value,
          () => {
            if (grab) {
              col = c;
              row = r;
              finishGrab();
            } else if (copy) {
              col = c;
              row = r;
              paste();
            } else if (k === here()) editCell();
            else {
              if (editing) commit(false);
              col = c;
              row = r;
              draw();
            }
          },
          "cell",
        );
        b.dataset.cell = k;
        b.setAttribute("aria-label", k);
        b.title = cells[k] || k;
        if (k === here()) b.setAttribute("aria-current", "true");
      }
    }
    if (!editing || grab) {
      line.replaceChildren();
      const isCw = state.model === "fx-991cw";
      const statusText = grab
        ? isCw
          ? "Set:[OK]"
          : "Set:[=]"
        : copy
          ? isCw
            ? "Paste:[OK]"
            : "Paste:[=]"
          : "";
      const cellPreview = grab || copy
        ? ""
        : (state.settings.sheetFormula
            ? cells[here()]
            : cache[here()] === undefined
              ? ""
              : fmt(cache[here()])) || "";
      el("span", line, statusText);
      el("span", line, cellPreview);
    }
    if ((focus && !editing) || grab)
      grid.querySelector("[aria-current]")?.focus({ preventScroll: true });
  }

  function editCell(value, startCursor = false) {
    copy = null;
    line.replaceChildren();
    editing = el("input", line);
    editing.setAttribute("aria-label", "Cell " + here() + " formula");
    editing.autocomplete = "off";
    editing.spellcheck = false;
    editing.value = value ?? cells[here()] ?? "";
    editing.focus({ preventScroll: true });
    const pos = startCursor ? 0 : editing.value.length;
    editing.setSelectionRange(pos, pos);
  }

  function commit(advance = true) {
    if (!editing) return;
    const raw = editing.value.trim();
    store({ [here()]: raw });
    editing = null;
    if (advance) row = Math.min(45, row + 1);
    draw();
  }

  function finishGrab() {
    const ref = here(),
      s = grab;
    grab = null;
    col = s.col;
    row = s.row;
    editing = null;
    draw(false);
    editCell(s.value);
    editing.setSelectionRange(s.a, s.b);
    Screen.edit(editing, ref);
  }

  function paste() {
    if (copy.cut) {
      const edits = { [copy.ref]: "", [here()]: copy.value };
      store(edits);
      copy = null;
    } else store({ [here()]: translated(copy.value, copy.ref, here()) });
    draw();
  }

  function space(data = cells) {
    // Numerical values require 10 Bytes each; formulas require 12+ Bytes (QSG p.32).
    const used = Object.values(data)
      .filter(Boolean)
      .reduce((sum, v) => {
        if (!v.startsWith("=")) return sum + 10;
        const tokens =
          v.slice(1).match(/\$?[A-E]\$?\d+|[A-Za-z]+\(|\d|[^\s]/g) || [];
        const bytes = tokens.reduce(
          (n, t) => n + (/^\$?[A-E]\$?\d+$/.test(t) ? 2 : t.length > 1 ? 2 : 1),
          0,
        );
        return sum + 12 + bytes;
      }, 0);
    return 1700 - used;
  }

  function startGrab() {
    if (!editing) editCell("");
    grab = {
      col,
      row,
      value: editing.value,
      a: editing.selectionStart,
      b: editing.selectionEnd,
    };
    draw();
  }

  function fill(formula) {
    const isCw = state.model === "fx-991cw";
    casioForm(
      formula ? "Fill Formula" : "Fill Value",
      formula ? "Fill Formula" : "Fill Value",
      [
        {
          key: "val",
          label: formula ? "Form " : "Value",
          value: formula ? "=" : "",
        },
        { key: "range", label: "Range", value: here() + ":" + here() },
      ],
      (vals, back) => {
        const E = evaluator(),
          [a, b] = vals.range.toUpperCase().split(":"),
          refs = E.range(a, b || a),
          edits = {};
        const v = formula
          ? "=" + vals.val.replace(/^=/, "")
          : String(Calc.real(Calc.evaluate(vals.val, ctx())));
        refs.forEach((ref) => (edits[ref] = translated(v, refs[0], ref)));
        store(edits);
        back();
        draw();
      },
      {
        overlay: true,
        submitLabel: isCw ? "Confirm" : "Execute [=]",
        cwExecute: isCw,
        executeLabel: "Confirm",
        cleanValues: isCw,
      },
    );
  }

  function cwTools() {
    const openAvailableMem = (parentBack) =>
      Screen.overlay(
        "Available Memory",
        (ov, back) => {
          dialog.dataset.panel = "casio";
          const box = el("div", ov, "", "casio-prompt");
          el("div", box, "Available Memory", "cw-menu-title");
          el("div", box, space() + " Bytes Free", "casio-prompt-title");
          btn(box, "Back", back, "casio-prompt-btn");
          Screen.handler = (id, _m, _t, origRawId) => {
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
    const openAutoCalc = (parentBack) =>
      cwMenu(
        "Auto Calc",
        [
          {
            label: "On",
            radio: true,
            checked: Boolean(state.settings.sheetAuto),
            onSelect: () => {
              state.settings.sheetAuto = true;
              save();
              parentBack?.();
              draw();
            },
          },
          {
            label: "Off",
            radio: true,
            checked: !state.settings.sheetAuto,
            onSelect: () => {
              state.settings.sheetAuto = false;
              save();
              parentBack?.();
              draw();
            },
          },
        ],
        {
          overlay: true,
          isSubmenu: true,
          onAc: (b) => {
            b();
            parentBack?.();
          },
        },
      );
    const openShowCell = (parentBack) =>
      cwMenu(
        "Show Cell",
        [
          {
            label: "Formula",
            radio: true,
            checked: Boolean(state.settings.sheetFormula),
            onSelect: () => {
              state.settings.sheetFormula = true;
              save();
              parentBack?.();
              draw();
            },
          },
          {
            label: "Value",
            radio: true,
            checked: !state.settings.sheetFormula,
            onSelect: () => {
              state.settings.sheetFormula = false;
              save();
              parentBack?.();
              draw();
            },
          },
        ],
        {
          overlay: true,
          isSubmenu: true,
          onAc: (b) => {
            b();
            parentBack?.();
          },
        },
      );
    cwMenu(
      "Spreadsheet Tools",
      [
        { label: "Fill Formula", onSelect: () => fill(true) },
        { label: "Fill Value", onSelect: () => fill(false) },
        { label: "Edit Cell", onSelect: () => editCell(undefined, true) },
        {
          label: "Available Memory",
          keepOpen: true,
          onSelect: (parentBack) => openAvailableMem(parentBack),
        },
        {
          label: "Cut & Paste",
          onSelect: () => {
            copy = { ref: here(), value: cells[here()] || "", cut: true };
            draw();
          },
        },
        {
          label: "Copy & Paste",
          onSelect: () => {
            copy = { ref: here(), value: cells[here()] || "" };
            draw();
          },
        },
        {
          label: "Delete All",
          onSelect: () =>
            casioConfirm(
              "Delete All",
              "Delete All?",
              () => {
                Object.keys(cells).forEach((k) => delete cells[k]);
                Object.keys(cache).forEach((k) => delete cache[k]);
                save();
                draw();
              },
              { overlay: true },
            ),
        },
        {
          label: "Recalculate",
          onSelect: () => {
            for (const k of Object.keys(cache)) delete cache[k];
            draw();
          },
        },
        {
          label: "Auto Calc",
          hasSubmenu: true,
          onSelect: (parentBack) => openAutoCalc(parentBack),
        },
        {
          label: "Show Cell",
          hasSubmenu: true,
          onSelect: (parentBack) => openShowCell(parentBack),
        },
      ],
      { overlay: true },
    );
  }

  function options() {
    if (state.model === "fx-991cw") {
      cwTools();
      return;
    }
    if (editing) {
      casioMenu(
        "Spreadsheet Edit Options",
        [
          [
            ["1", "$", () => Screen.edit(editing, "$")],
            [
              "2",
              "Grab",
              () => {
                grab = {
                  col,
                  row,
                  value: editing.value,
                  a: editing.selectionStart,
                  b: editing.selectionEnd,
                };
                draw();
              },
            ],
            ["3", "Min(", () => Screen.edit(editing, "Min(")],
            ["4", "Max(", () => Screen.edit(editing, "Max(")],
          ],
          [
            ["1", "Mean(", () => Screen.edit(editing, "Mean(")],
            ["2", "Sum(", () => Screen.edit(editing, "Sum(")],
            ["3", "CONV", () => conversionPicker(editing)],
            ["4", "CONST", () => constantPicker(editing)],
          ],
        ],
        { overlay: true },
      );
    } else {
      casioMenu(
        "Spreadsheet Options",
        [
          [
            ["1", "Fill Formula", () => fill(true)],
            ["2", "Fill Value", () => fill(false)],
            ["3", "Edit Cell", () => editCell(undefined, true)],
            [
              "4",
              "Free Space",
              () =>
                Screen.overlay(
                  "Free Space",
                  (ov, back) => {
                    dialog.dataset.panel = "casio";
                    const box = el("div", ov, "", "casio-prompt");
                    el("div", box, space() + " Bytes Free", "casio-prompt-title");
                    btn(box, "◀ Back", back, "casio-prompt-btn");
                    Screen.handler = (id) => {
                      if (id === "ac" || id === "left" || id === "equals") {
                        back();
                        return true;
                      }
                      return true;
                    };
                  },
                  "casio",
                ),
            ],
          ],
          [
            [
              "1",
              "Cut & Paste",
              () => {
                copy = { ref: here(), value: cells[here()] || "", cut: true };
                draw();
              },
            ],
            [
              "2",
              "Copy & Paste",
              () => {
                copy = { ref: here(), value: cells[here()] || "" };
                draw();
              },
            ],
            [
              "3",
              "Delete All",
              () =>
                casioConfirm(
                  "Delete All",
                  "Delete All?",
                  () => {
                    Object.keys(cells).forEach((k) => delete cells[k]);
                    Object.keys(cache).forEach((k) => delete cache[k]);
                    save();
                    draw();
                  },
                  { overlay: true },
                ),
            ],
            [
              "4",
              "Recalculate",
              () => {
                for (const k of Object.keys(cache)) delete cache[k];
                draw();
              },
            ],
          ],
          [
            ["1", "Min", () => editCell("Min(")],
            ["2", "Max", () => editCell("Max(")],
            ["3", "Mean", () => editCell("Mean(")],
            ["4", "Sum", () => editCell("Sum(")],
          ],
        ],
        { overlay: true },
      );
    }
  }

  Screen.handler = (id, mod, _target, origRawId) => {
    const isCw = state.model === "fx-991cw";
    if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
      return false;
    if (isCw && origRawId === "cw_back") {
      if (grab) {
        const s = grab;
        grab = null;
        col = s.col;
        row = s.row;
        editing = null;
        draw();
        editCell(s.value);
      } else if (editing || copy) {
        editing = null;
        copy = null;
        draw();
      } else {
        close();
        if (typeof cwHomeMenu === "function") cwHomeMenu();
      }
      return true;
    }
    if (id === "ac") {
      if (grab) {
        const s = grab;
        grab = null;
        col = s.col;
        row = s.row;
        editing = null;
        draw();
        editCell(s.value);
      } else if (editing || copy) {
        editing = null;
        copy = null;
        draw();
      } else if (!isCw) close();
      else draw();
      return true;
    }
    if (isCw && origRawId === "cw_catalog" && !mod) {
      if (!editing && !grab) editCell("");
      if (typeof cwCatalogMenu === "function")
        cwCatalogMenu({
          overlay: true,
          targetInput: editing,
          extraGroup: "spreadsheet",
          onGrab: startGrab,
        });
      return true;
    }
    if (isCw && origRawId === "cw_var" && !mod) {
      if (typeof cwVariableMenu === "function") {
        if (!editing) {
          let cellVal = 0;
          try {
            cellVal = evaluator().value(here());
          } catch {}
          cwVariableMenu({
            overlay: true,
            storeValue: cellVal,
            onDone: () => draw(),
          });
        } else {
          cwVariableMenu({ overlay: true, targetInput: editing });
        }
      }
      return true;
    }
    if (id === "optn" && !mod) {
      options();
      return true;
    }
    if (
      (id === "optn" && mod === "shift") ||
      (isCw && mod === "shift" && origRawId === "cw_x")
    ) {
      qr(
        Object.entries(cells)
          .map(([k, v]) => k + ":" + v)
          .join("\n") || here(),
      );
      return true;
    }
    if (id === "sto" && !editing) {
      Screen.overlay("Store cell", (ov, back) =>
        scalarNames.forEach((s) =>
          btn(
            ov,
            s,
            () => {
              state.vars[s] = evaluator().value(here());
              save();
              back();
              draw();
            },
            "list-action",
          ),
        ),
      );
      return true;
    }
    if (id === "sto" && editing) {
      Screen.overlay("Recall variable", (ov, back) =>
        scalarNames.forEach((s) =>
          btn(
            ov,
            s,
            () => {
              back();
              Screen.edit(editing, s);
            },
            "list-action",
          ),
        ),
      );
      return true;
    }
    if (id === "equals" && mod !== "alpha") {
      if (grab) finishGrab();
      else if (copy) paste();
      else if (editing) commit();
      else editCell();
      return true;
    }
    if (grab || !editing) {
      if (id === "pageup" || id === "pagedown") {
        row = Math.max(1, Math.min(45, row + (id === "pageup" ? -4 : 4)));
        draw();
        return true;
      }
      if (["up", "down", "left", "right"].includes(id)) {
        col = Math.max(
          0,
          Math.min(4, col + (id === "left" ? -1 : id === "right" ? 1 : 0)),
        );
        row = Math.max(
          1,
          Math.min(45, row + (id === "up" ? -1 : id === "down" ? 1 : 0)),
        );
        draw();
        return true;
      }
      if (id === "del") {
        store({ [here()]: "" });
        draw();
        return true;
      }
      if (grab) return true;
      if (
        (mod === "alpha" && id === "calc") ||
        (isCw && mod === "shift" && origRawId === "cw_lp")
      ) {
        editCell("=");
        return true;
      }
      editCell("");
      return "reenter";
    }
    return false;
  };
  grid.addEventListener("keydown", (e) => {
    if (
      !document.activeElement?.dataset.cell ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.key.length === 1 && !/^\d$/.test(e.key)) {
      e.preventDefault();
      editCell(e.key);
    }
  });
  draw();
}

// Authentic Casio fx-991EX ClassWiz in-LCD navigation, paginated menus, editors, and views.
const Screen = (() => {
  let actionHandler = null;
  function controls() {
    return [
      ...modalBody.querySelectorAll('button,input,textarea,[tabindex="0"]'),
    ].filter((e) => !e.hidden && !e.disabled && !e.closest("[hidden]"));
  }
  function focus(node) {
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (node.matches("input,textarea") && !node.dataset.cell) node.select();
  }
  function aim() {
    const page = modalBody;
    queueMicrotask(() => {
      if (dialog.open && !page.contains(document.activeElement))
        focus(controls()[0]);
    });
  }
  // Keep the original input elements and handlers alive while a nested picker/menu is visible.
  function overlay(title, build, panelKindOverride = "") {
    const prevKind = dialog.dataset.panel || "";
    const prevSubmenu = dialog.dataset.submenu;
    if (panelKindOverride) dialog.dataset.panel = panelKindOverride;
    else delete dialog.dataset.panel;
    const oldTitle = currentPanel,
      oldMode = modeMenu,
      oldAction = actionHandler,
      oldArrows = lcdNavArrows,
      previous = document.activeElement,
      offset = modalBody.scrollTop;
    const parked = document.createDocumentFragment();
    parked.append(...modalBody.childNodes);
    const priorBack = Screen.back;
    function restore() {
      if (prevKind) dialog.dataset.panel = prevKind;
      else delete dialog.dataset.panel;
      if (prevSubmenu !== undefined) dialog.dataset.submenu = prevSubmenu;
      else delete dialog.dataset.submenu;
      currentPanel = oldTitle;
      modeMenu = oldMode;
      actionHandler = oldAction;
      lcdNavArrows = oldArrows;
      $("#dialog-title").textContent = oldTitle;
      modalBody.replaceChildren(parked);
      Screen.back = priorBack;
      indicators();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
      modalBody.scrollTop = offset;
    }
    currentPanel = title;
    modeMenu = false;
    actionHandler = null;
    $("#dialog-title").textContent = title;
    Screen.back = restore;
    modalBody.scrollTop = 0;
    build(modalBody, restore);
    aim();
  }
  function pick(select, trigger, label) {
    overlay(label, (p, restore) => {
      [...select.options].forEach((o, i) => {
        const b = btn(
          p,
          i + 1 + ":" + o.textContent,
          () => {
            restore();
            select.selectedIndex = i;
            trigger.textContent = o.textContent;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          },
          "list-action",
        );
        if (i === select.selectedIndex) b.setAttribute("aria-current", "true");
      });
    });
  }
  function edit(f, text) {
    let a = f.selectionStart,
      b = f.selectionEnd;
    if (text === "BACKSPACE" && a === b) a = Math.max(0, a - 1);
    const value = text === "BACKSPACE" ? "" : text;
    f.setRangeText(value, a, b, "end");
    const slot = value.indexOf("□");
    if (slot >= 0) f.setSelectionRange(a + slot, a + slot + 1);
    f.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const basic = {
    plus: "+",
    minus: "−",
    mul: "×",
    div: "÷",
    dot: ".",
    lp: "(",
    rp: ")",
    neg: "−",
    x: "x",
    eng: "i",
    ans: "Ans",
    exp: "⏨",
    sqrt: "sqrt(□)",
    square: "^2",
    power: "^",
    frac: "/",
    recip: "^(-1)",
    ln: "ln(□)",
    sin: "sin(□)",
    cos: "cos(□)",
    tan: "tan(□)",
    log: "log(□,□)",
    integral: "integral(□,□,□)",
    dms: "°",
    comma: ",",
  };
  const shifted = {
    rp: ",",
    recip: "!",
    ans: "%",
    exp: "π",
    sqrt: "cbrt(□)",
    square: "^3",
    power: "root(□,□)",
    neg: "log(□)",
    ln: "e^",
    log: "10^",
    sin: "asin(□)",
    cos: "acos(□)",
    tan: "atan(□)",
    integral: "diff(□,□)",
    x: "sum(□,□,□)",
    lp: "abs(□)",
    eng: "∠",
    mul: " nPr ",
    div: " nCr ",
    plus: "Pol(",
    minus: "Rec(",
    dot: "Ran#",
    0: "Rnd(",
    frac: "mixed(□,□,□)",
  };
  const alpha = {
    neg: "A",
    dms: "B",
    recip: "C",
    sin: "D",
    cos: "E",
    tan: "F",
    rp: "x",
    sd: "y",
    mem: "M",
    eng: "i",
    exp: "e",
    calc: "=",
    integral: ":",
    dot: "RanInt#(",
    x: "prod(□,□,□)",
  };
  const dialogAlias = {
    cw_ok: "equals",
    cw_back: "ac",
    cw_x: "x",
    cw_frac: "frac",
    cw_sqrt: "sqrt",
    cw_pow: "power",
    cw_sq: "square",
    cw_logb: "log",
    cw_lp: "lp",
    cw_rp: "rp",
    cw_plus: "plus",
    cw_minus: "minus",
    cw_dot: "dot",
    cw_exp: "exp",
    es_logb: "log",
    es_neg: "neg",
    es_lp: "lp",
    es_ans: "ans",
    ms_abc: "frac",
    ms_pow: "power",
    ms_lp: "lp",
    ms_comma: "comma",
    ms_plus: "plus",
    ms_minus: "minus",
    ms_exp: "exp",
    ms_eq: "equals",
    ms_recip: "recip",
  };
  const cwFormTok = {
    cw_4: "A",
    cw_5: "B",
    cw_6: "C",
    cw_1: "D",
    cw_2: "E",
    cw_3: "F",
    cw_0: "x",
    cw_dot: "y",
    cw_exp: "z",
    cw_8: "e",
    cw_9: "i",
    cw_lp: "=",
    cw_rp: ",",
    cw_7: "π",
    cw_minus: "−",
    cw_plus: "°",
    cw_frac: "mixed(□,□,□)",
    cw_sqrt: "root(□,□)",
    cw_pow: "^(-1)",
    cw_sq: "log(",
    cw_logb: "ln(",
    sin: "asin(□)",
    cos: "acos(□)",
    tan: "atan(□)",
  };
  const esShiftTok = {
    es_logb: "sum(□,□,□)",
    es_log10: "10^",
    es_neg: "∠",
    es_hyp: "abs(□)",
    es_lp: "%",
  };
  const esAlphaTok = {
    es_neg: "A",
    es_hyp: "C",
  };
  const msShiftTok = {
    ms_cube: "cbrt(□)",
    ms_pow: "root(□,□)",
    es_log10: "10^",
    es_neg: "∠",
    ms_lp: "abs(□)",
    ms_comma: ";",
    ms_plus: "Pol(",
    ms_minus: "Rec(",
    ms_exp: "π",
    ms_eq: "%",
  };
  const msAlphaTok = {
    es_neg: "A",
    es_hyp: "C",
    ms_comma: "y",
  };
  function resolveToken(origRawId, id, mod) {
    let tok = null;
    if (mod === "shift") {
      if (state.model === "fx-991cw") {
        tok = Object.hasOwn(cwFormTok, origRawId) ? cwFormTok[origRawId] : null;
      } else if (state.model === "fx-991es-plus" && Object.hasOwn(esShiftTok, origRawId)) {
        tok = esShiftTok[origRawId];
      } else if (state.model === "fx-100ms" && Object.hasOwn(msShiftTok, origRawId)) {
        tok = msShiftTok[origRawId];
      } else {
        tok = Object.hasOwn(shifted, id) ? shifted[id] : null;
      }
    } else if (mod === "alpha") {
      if (state.model === "fx-991es-plus" && Object.hasOwn(esAlphaTok, origRawId)) {
        tok = esAlphaTok[origRawId];
      } else if (state.model === "fx-100ms" && Object.hasOwn(msAlphaTok, origRawId)) {
        tok = msAlphaTok[origRawId];
      } else {
        tok = Object.hasOwn(alpha, id) ? alpha[id] : null;
      }
    } else {
      if (origRawId === "es_log10") tok = "log(";
      else if (origRawId === "ms_cube") tok = "^3";
      else tok = Object.hasOwn(basic, id) ? basic[id] : /^\d$/.test(id) ? id : null;
    }
    if ((tok === "i" || tok === "∠") && state.mode !== 1) {
      if (typeof playErrorSound === "function") playErrorSound();
      return null;
    }
    return tok;
  }
  function draftInsert(d, tok, isFrac = false) {
    if (isFrac && typeof fractionEntry === "function") {
      const entry = fractionEntry(d.draft, d.caret, d.caret);
      d.draft = d.draft.slice(0, entry.start) + entry.content + d.draft.slice(entry.end);
      d.caret = entry.start + (entry.slot < 0 ? entry.content.length : entry.slot);
      return;
    }
    let a = d.caret;
    let b = d.caret;
    if (d.draft[a] === "□") b = a + 1;
    else if (a > 0 && d.draft[a - 1] === "□") a = a - 1;
    d.draft = d.draft.slice(0, a) + tok + d.draft.slice(b);
    const slot = tok.indexOf("□");
    d.caret = slot >= 0 ? a + slot : a + tok.length;
  }
  function draftMove(d, dir) {
    if (dir === "left" || dir === "right") {
      if (typeof nextAtomicPos === "function") {
        const [next] = nextAtomicPos(d.draft, d.caret, dir);
        if (next !== d.caret) {
          d.caret = next;
          return true;
        }
        return false;
      }
      const next =
        dir === "left"
          ? Math.max(0, d.caret - 1)
          : Math.min(d.draft.length, d.caret + 1);
      if (next !== d.caret) {
        d.caret = next;
        return true;
      }
      return false;
    }
    if (
      (dir === "up" || dir === "down") &&
      typeof moveVerticalInStruct === "function"
    ) {
      return moveVerticalInStruct(d.draft, d.caret, dir, (pos) => {
        d.caret = pos;
      });
    }
    return false;
  }
  function draftDelete(d) {
    const text = d.draft;
    let a = d.caret;
    if (a <= 0) return false;
    if (typeof matchForwardParen === "function" && typeof matchBackwardParen === "function") {
      if (text[a - 1] === "⟪" || text[a - 1] === "⟫") {
        if (text[a - 1] === "⟫") {
          const open = matchBackwardParen(text, a - 1);
          if (open >= 0) {
            const inner = text.slice(open + 1, a - 1);
            if (inner === "□" || inner === "") {
              if (open >= 2 && text.slice(open - 2, open + 1) === "⟫/⟪") {
                const numOpen = matchBackwardParen(text, open - 2);
                if (numOpen >= 0) {
                  const numInner = text.slice(numOpen + 1, open - 2);
                  if (numInner === "□" || numInner === "") {
                    d.draft = text.slice(0, numOpen) + text.slice(a);
                    d.caret = numOpen;
                  } else {
                    d.draft = text.slice(0, numOpen) + numInner + text.slice(a);
                    d.caret = numOpen + numInner.length;
                  }
                  return true;
                }
              }
              const fnStart = typeof templateFunctionStart === "function" ? templateFunctionStart(text, open) : open;
              d.draft = text.slice(0, fnStart) + text.slice(a);
              d.caret = fnStart;
              return true;
            }
            d.caret = a - 1;
            return draftDelete(d);
          }
        }
        const close = matchForwardParen(text, a - 1);
        if (close >= 0) {
          if (text.startsWith("⟫/⟪", close)) {
            const denClose = matchForwardParen(text, close + 2);
            const numInner = text.slice(a, close);
            const denInner = denClose >= 0 ? text.slice(close + 3, denClose) : "";
            if ((numInner === "□" || numInner === "") && (denInner === "□" || denInner === "")) {
              d.draft = text.slice(0, a - 1) + (denClose >= 0 ? text.slice(denClose + 1) : "");
              d.caret = a - 1;
              return true;
            }
          }
          if (a >= 3 && text.slice(a - 3, a) === "⟫/⟪") {
            d.caret = a - 3;
            return true;
          }
          const inner = text.slice(a, close);
          if (inner === "□" || inner === "") {
            const fnStart = typeof templateFunctionStart === "function" ? templateFunctionStart(text, a - 1) : a - 1;
            d.draft = text.slice(0, fnStart) + text.slice(close + 1);
            d.caret = fnStart;
            return true;
          }
        }
      }
      if (text[a - 1] === "(") {
        const close = matchForwardParen(text, a - 1);
        if (close >= 0) {
          const inner = text.slice(a, close);
          if (/^[□,]*$/.test(inner)) {
            let fnStart = a - 1;
            while (fnStart > 0 && /[A-Za-z0-9_#]/.test(text[fnStart - 1])) fnStart--;
            if (fnStart < a - 1) {
              d.draft = text.slice(0, fnStart) + text.slice(close + 1);
              d.caret = fnStart;
              return true;
            }
          }
        }
      }
    }
    const delStart =
      typeof atomicTokenBefore === "function"
        ? Math.max(0, a - Math.max(1, atomicTokenBefore(text, a)))
        : a - 1;
    let nextDraft = text.slice(0, delStart) + text.slice(a);
    let nextCaret = delStart;
    const leftCh = nextDraft[nextCaret - 1];
    const rightCh = nextDraft[nextCaret];
    if (
      (leftCh === "⟪" && rightCh === "⟫") ||
      (leftCh === "⟪" && rightCh === ",") ||
      (leftCh === "," && (rightCh === "," || rightCh === "⟫"))
    ) {
      nextDraft = nextDraft.slice(0, nextCaret) + "□" + nextDraft.slice(nextCaret);
    } else if (leftCh === "(" && rightCh === ")") {
      let fnS = nextCaret - 1;
      while (fnS > 0 && /[A-Za-z0-9_#]/.test(nextDraft[fnS - 1])) fnS--;
      const fnName = nextDraft.slice(fnS, nextCaret - 1);
      if (["sqrt", "cbrt", "root", "mixed", "log", "ln", "sin", "cos", "tan", "asin", "acos", "atan", "abs", "integral", "diff", "sum", "prod"].includes(fnName)) {
        nextDraft = nextDraft.slice(0, nextCaret) + "□" + nextDraft.slice(nextCaret);
      }
    }
    d.draft = nextDraft;
    d.caret = nextCaret;
    return true;
  }
  function normalizeDialogKey(id, mod) {
    if (id === "cw_home" || id === "es_mode" || id === "ms_mode") return "menu";
    if (!mod && /^cw_([0-9])$/.test(id)) return id.slice(3);
    if (!mod && /^es_([1-5])$/.test(id)) return id.slice(3);
    if (!mod && /^ms_([1-9])$/.test(id)) return id.slice(3);
    if (!mod && dialogAlias[id]) return dialogAlias[id];
    if (mod === "shift" && id === "cw_lp") return "calc"; // '=' in shift-lp on CW
    if (mod === "shift" && id === "cw_rp") return "rp"; // ','
    if (mod === "shift" && id === "cw_7") return "exp"; // π
    if (mod === "shift" && id === "cw_minus") return "neg"; // (−)
    if (mod === "shift" && id === "cw_plus") return "dms"; // °
    return id;
  }
  function key(rawId, mod) {
    const origRawId = rawId;
    // Allow CW shift tokens (A-F, x, y, z, e, i, trig⁻¹, log, ln, etc.) inside <input>/<textarea> forms
    if (mod === "shift" && state.model === "fx-991cw") {
      const targetEl = modalBody.contains(document.activeElement)
        ? document.activeElement
        : controls()[0];
      if (targetEl?.matches("input,textarea") && Object.hasOwn(cwFormTok, rawId)) {
        if (cwFormTok[rawId] === "i" && state.mode !== 1) {
          if (typeof playErrorSound === "function") playErrorSound();
          return true;
        }
        edit(targetEl, cwFormTok[rawId]);
        return true;
      }
    }
    if (rawId === "cw_pageup") {
      rawId = state.model === "fx-991cw" ? "pageup" : "left";
    }
    if (rawId === "cw_pagedown") {
      rawId = state.model === "fx-991cw" ? "pagedown" : "right";
    }
    if (rawId === "cw_tools" && !mod) rawId = "optn";
    const id = normalizeDialogKey(rawId, mod);
    const all = controls(),
      target = modalBody.contains(document.activeElement)
        ? document.activeElement
        : all[0];
    const result = actionHandler?.(id, mod, target, origRawId);
    if (result === "reenter") return key(origRawId, mod);
    if (result) return true;
    if (id === "pageup" || id === "pagedown") {
      const fallback = id === "pageup" ? "up" : "down";
      const fbRes = actionHandler?.(fallback, mod, target, origRawId);
      if (fbRes) return true;
      modalBody.scrollBy(0, id === "pageup" ? -48 : 48);
      return true;
    }
    if (id === "ac") {
      if (mod === "shift") {
        close();
        return false;
      }
      Screen.back();
      return true;
    }
    if (id === "menu" || id === "on" || origRawId === "cw_settings") return false;
    if (state.model === "fx-991cw" && origRawId === "cw_var" && !mod) {
      if (typeof cwVariableMenu === "function") {
        const formEl = target?.matches("input,textarea") ? target : null;
        cwVariableMenu({ overlay: true, targetInput: formEl });
        return true;
      }
    }
    if (state.model === "fx-991cw" && origRawId === "cw_catalog" && !mod) {
      const formEl = target?.matches("input,textarea") ? target : null;
      if (formEl && typeof cwCatalogMenu === "function") {
        cwCatalogMenu({ overlay: true, targetInput: formEl });
        return true;
      }
    }
    if (target?.dataset.variable && alpha[id]) {
      modalBody.querySelector('[data-variable="' + alpha[id] + '"]')?.click();
      return true;
    }
    if (
      (mod === "shift" && id === "optn") ||
      (state.model === "fx-991cw" && mod === "shift" && origRawId === "cw_x")
    ) {
      qr(modalBody.innerText || modalBody.textContent);
      return true;
    }
    const form = target?.matches("input,textarea");
    if (id === "optn" && form) {
      editorOptions(target);
      return true;
    }
    if (form && mod === "shift" && id === "8") {
      conversionPicker(target);
      return true;
    }
    if (form && mod === "shift" && id === "7") {
      constantPicker(target);
      return true;
    }
    if (["left", "right", "up", "down"].includes(id)) {
      if (form && (id === "left" || id === "right")) {
        const pos =
          id === "left"
            ? Math.max(0, target.selectionStart - 1)
            : Math.min(target.value.length, target.selectionEnd + 1);
        target.setSelectionRange(pos, pos);
        return true;
      }
      if (!all.length) {
        modalBody.scrollBy(0, id === "up" ? -32 : 32);
        return true;
      }
      let i =
        all.indexOf(target) + (id === "down" || id === "right" ? 1 : -1);
      focus(all[(i + all.length) % all.length]);
      return true;
    }
    if (id === "equals") {
      if (form) {
        const n = all[all.indexOf(target) + 1];
        if (n) focus(n);
        else modalBody.querySelector(".primary")?.click();
      } else target?.click();
      return true;
    }
    if (form) {
      if (id === "del") edit(target, "BACKSPACE");
      else {
        const value = resolveToken(origRawId, id, mod);
        if (value !== null) {
          edit(target, value);
        } else if (typeof playErrorSound === "function") {
          playErrorSound();
        }
      }
      return true;
    }
    if (/^[1-9]$/.test(id)) {
      if (all[+id - 1]) {
        const c = all[+id - 1];
        focus(c);
        if (c.tagName === "BUTTON") c.click();
      } else if (typeof playErrorSound === "function") {
        playErrorSound();
      }
      return true;
    }
    if (id === "optn") return false;
    if (typeof playErrorSound === "function") playErrorSound();
    return true;
  }
  return {
    key,
    focus,
    aim,
    overlay,
    pick,
    edit,
    alpha,
    basic,
    shifted,
    resolveToken,
    draftInsert,
    draftMove,
    draftDelete,
    back: () => close(),
    reset() {
      actionHandler = null;
      this.back = () => close();
    },
    get handler() {
      return actionHandler;
    },
    set handler(fn) {
      actionHandler = fn;
    },
  };
})();

// ==========================================================================
// AUTHENTIC CASIO fx-991EX PAGINATED MENUS, PROMPTS & TEMPLATES
// ==========================================================================

const CODE_ALPHA_KEY = {
  neg: "A",
  es_neg: "A",
  dms: "B",
  recip: "C",
  es_hyp: "C",
  ms_recip: "C",
  sin: "D",
  cos: "E",
  tan: "F",
};

/**
 * Authentic Casio 4-line (or 2-column) paginated numbered menu with right-edge scrollbar.
 * pages: Array of pages, each page is Array of [code, label, handler, isCurrent?]
 */
function casioMenu(title, pages, opts = {}) {
  const mount = (p, backFn) => {
    dialog.dataset.panel = "lcdmenu";
    let page = opts.startPage || 0;
    let idx = 0;
    const numberOnly = opts.numberOnly ?? state.model !== "fx-991cw";
    const disableClick = Boolean(opts.disableClick);

    function render() {
      p.replaceChildren();
      const items = pages[page] || [];
      if (idx >= items.length) idx = Math.max(0, items.length - 1);
      const isEx = state.model === "fx-991ex";
      lcdNavArrows =
        (opts.isSubmenu ? "◀" : "") +
        (!isEx && pages.length > 1
          ? (page > 0 ? "▲" : "") + (page < pages.length - 1 ? "▼" : "")
          : "");
      dialog.dataset.submenu = lcdNavArrows ? "1" : "0";
      indicators();
      const shell = el("div", p, "", "lcd-menu-shell");
      const main = el(
        "div",
        shell,
        "",
        "lcd-menu-main" + (opts.bigTwoCol ? " big-two-col" : ""),
      );
      if (opts.header) {
        const hdr = el("div", main, "", "lcd-menu-hdr");
        el("span", hdr, opts.header);
      }
      const list = el(
        "div",
        main,
        "",
        "lcd-menu-list" +
          (opts.threeCol ? " three-col" : opts.twoCol || opts.mixedTwoCol ? " two-col" : "") +
          (opts.bigTwoCol ? " big-two-col" : "") +
          (opts.mixedTwoCol ? " mixed-two-col" : "") +
          (opts.compact ? " compact" : "") +
          (numberOnly ? " number-only" : ""),
      );
      items.forEach(([code, label, handler, current, fullRow], i) => {
        const spanCls = fullRow ? " full-row" : "";
        if (disableClick) {
          const row = el("div", list, code + ":" + label, "lcd-menu-item static" + spanCls);
          row.dataset.code = String(code).toUpperCase();
          if (current) row.setAttribute("aria-current", "true");
          return;
        }
        const b = btn(
          list,
          code + ":" + label,
          () => {
            if (opts.closeOnPick !== false && !opts.keepOpen) backFn();
            handler(backFn);
          },
          "lcd-menu-item" + spanCls,
        );
        b.dataset.code = String(code).toUpperCase();
        if (current) b.setAttribute("aria-current", "true");
        if (!numberOnly) {
          if (i === idx) b.setAttribute("aria-selected", "true");
          b.onmouseenter = () => {
            idx = i;
            list
              .querySelectorAll(".lcd-menu-item")
              .forEach((n, j) =>
                n.setAttribute("aria-selected", String(j === i)),
              );
          };
        }
      });
      if (pages.length > 1) {
        const bar = el("div", shell, "", "lcd-scrollbar");
        const thumb = el("div", bar, "", "lcd-scrollbar-thumb");
        const thumbH = Math.max(18, 100 / pages.length);
        thumb.style.height = thumbH + "%";
        thumb.style.top = (page / (pages.length - 1)) * (100 - thumbH) + "%";
      }
      if (!numberOnly) {
        const sel = list.querySelector('[aria-selected="true"]');
        if (sel) sel.focus({ preventScroll: true });
      }
    }

    function activateCode(c) {
      const items = pages[page] || [];
      const hit = items.find(
        ([code]) => String(code).toUpperCase() === String(c).toUpperCase(),
      );
      if (!hit) return false;
      if (opts.closeOnPick !== false && !opts.keepOpen) backFn();
      hit[2](backFn);
      return true;
    }

    Screen.handler = (id, mod) => {
      if (id === "menu" && !mod && opts.cycleOnMenuKey && pages.length > 1) {
        page = (page + 1) % pages.length;
        idx = 0;
        render();
        return true;
      }
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (id === "ac") {
        if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      if (id === "left" && opts.isSubmenu) {
        backFn();
        return true;
      }
      if (numberOnly) {
        if (id === "down" || (id === "right" && pages.length > 1)) {
          if (pages.length > 1) {
            page = (page + 1) % pages.length;
            render();
          }
          return true;
        }
        if (id === "up" || (id === "left" && pages.length > 1)) {
          if (pages.length > 1) {
            page = (page - 1 + pages.length) % pages.length;
            render();
          }
          return true;
        }
        if (id === "0" && opts.onZero) {
          opts.onZero(backFn);
          return true;
        }
        if (/^[1-9]$/.test(id)) {
          if (!activateCode(id) && typeof playErrorSound === "function")
            playErrorSound();
          return true;
        }
        const alphaCode = CODE_ALPHA_KEY[id];
        if (alphaCode) {
          if (!activateCode(alphaCode) && typeof playErrorSound === "function")
            playErrorSound();
          return true;
        }
        if (typeof playErrorSound === "function") playErrorSound();
        return true;
      }
      if (id === "down" || (id === "right" && opts.twoCol)) {
        const items = pages[page] || [];
        if (idx + 1 < items.length) idx++;
        else if (pages.length > 1) {
          page = (page + 1) % pages.length;
          idx = 0;
        } else idx = 0;
        render();
        return true;
      }
      if (id === "up" || (id === "left" && opts.twoCol && !opts.isSubmenu)) {
        if (idx > 0) idx--;
        else if (pages.length > 1) {
          page = (page - 1 + pages.length) % pages.length;
          idx = Math.max(0, (pages[page]?.length || 1) - 1);
        } else idx = Math.max(0, (pages[page]?.length || 1) - 1);
        render();
        return true;
      }
      if (id === "right" && pages.length > 1) {
        page = (page + 1) % pages.length;
        idx = 0;
        render();
        return true;
      }
      if (id === "left" && pages.length > 1) {
        page = (page - 1 + pages.length) % pages.length;
        idx = 0;
        render();
        return true;
      }
      if (id === "equals") {
        const items = pages[page] || [];
        if (items[idx]) {
          if (opts.closeOnPick !== false && !opts.keepOpen) backFn();
          items[idx][2](backFn);
        }
        return true;
      }
      if (id === "0" && opts.onZero) {
        opts.onZero(backFn);
        return true;
      }
      if (/^[1-9]$/.test(id)) {
        if (!activateCode(id) && typeof playErrorSound === "function")
          playErrorSound();
        return true;
      }
      const alphaCode = CODE_ALPHA_KEY[id];
      if (alphaCode) {
        if (!activateCode(alphaCode) && typeof playErrorSound === "function")
          playErrorSound();
        return true;
      }
      if (typeof playErrorSound === "function") playErrorSound();
      return true;
    };
    render();
  };

  if (opts.overlay || dialog.open) {
    Screen.overlay(title, mount, "lcdmenu");
  } else {
    const p = openPanel(title);
    mount(p, () => close());
  }
}

/**
 * Authentic CASIO fx-991CW Sliding-Window Menu (User's Guide pp. 15-16, Photos 1, 5, 6, 7, 10-14).
 * No 1:/2: number prefixes, line-by-line ▲/▼ scrolling, page ︽/︾ scrolling, ▶ submenu arrows,
 * ○/◉ radio buttons, optional non-selectable header, and distinct BACK vs AC hierarchy navigation.
 */
function cwMenu(title, items, opts = {}) {
  const twoCol = Boolean(opts.twoCol);
  const cols = twoCol ? 2 : 1;
  const visibleRows = twoCol ? opts.visibleRows || 5 : opts.header ? 3 : 4;
  const totalRows = Math.ceil(items.length / cols);
  const initialChecked = items.findIndex((it) => it && it.radio && it.checked);
  let idx =
    opts.startIndex !== undefined
      ? Math.max(0, Math.min(items.length - 1, opts.startIndex))
      : initialChecked >= 0
        ? initialChecked
        : 0;
  let scrollTop = 0;

  const mount = (p, backFn) => {
    dialog.dataset.panel = "lcdmenu";

    function syncScroll() {
      const curRow = Math.floor(idx / cols);
      if (curRow < scrollTop) scrollTop = curRow;
      if (curRow >= scrollTop + visibleRows)
        scrollTop = curRow - visibleRows + 1;
      scrollTop = Math.max(
        0,
        Math.min(Math.max(0, totalRows - visibleRows), scrollTop),
      );
    }

    function activate(i) {
      const item = items[i];
      if (!item || item.disabled) return;
      const shouldClose =
        item.keepOpen !== undefined
          ? !item.keepOpen
          : opts.closeOnPick !== undefined
            ? opts.closeOnPick
            : !item.hasSubmenu;
      if (shouldClose && !opts.keepOpen) {
        if (opts.popup && !item.hasSubmenu && !item.returnToParent) close();
        else backFn();
      }
      item.onSelect?.(backFn, render);
    }

    function render() {
      syncScroll();
      p.replaceChildren();
      lcdNavArrows = "";
      indicators();
      const shell = el("div", p, "", "lcd-menu-shell cw-menu-shell");
      const main = el("div", shell, "", "lcd-menu-main");
      if (opts.header) {
        el("div", main, opts.header, "cw-menu-title");
      }
      const list = el(
        "div",
        main,
        "",
        "lcd-menu-list cw-menu-list" + (twoCol ? " two-col" : ""),
      );
      const startIdx = scrollTop * cols;
      const endIdx = Math.min(items.length, (scrollTop + visibleRows) * cols);
      for (let i = startIdx; i < endIdx; i++) {
        const item = items[i];
        const b = btn(
          list,
          "",
          () => {
            idx = i;
            activate(i);
          },
          "lcd-menu-item cw-menu-item",
        );
        const left = el("span", b, "", "cw-menu-left");
        if (item.radio) {
          el("span", left, item.checked ? "◉" : "○", "cw-menu-radio");
        } else if (item.confirmStyle) {
          el("span", left, "◉", "cw-menu-radio");
        }
        el("span", left, item.label, "cw-menu-label");
        if (item.rightText || item.hasSubmenu) {
          const right = el("span", b, "", "cw-menu-right");
          if (item.rightText) el("span", right, item.rightText);
          if (item.hasSubmenu) el("span", right, "▶", "cw-menu-arrow");
        }
        if (i === idx) b.setAttribute("aria-selected", "true");
        b.onmouseenter = () => {
          idx = i;
          list
            .querySelectorAll(".cw-menu-item")
            .forEach((n, j) =>
              n.setAttribute("aria-selected", String(startIdx + j === idx)),
            );
        };
      }
      if (totalRows > visibleRows) {
        const bar = el("div", shell, "", "lcd-scrollbar");
        const thumb = el("div", bar, "", "lcd-scrollbar-thumb");
        const h = Math.max(16, (visibleRows / totalRows) * 100);
        thumb.style.height = h + "%";
        thumb.style.top =
          (scrollTop / Math.max(1, totalRows - visibleRows)) * (100 - h) + "%";
      }
      const sel = list.querySelector('[aria-selected="true"]');
      if (sel) sel.focus({ preventScroll: true });
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      ) {
        return false;
      }
      if (opts.onKey) {
        const handled = opts.onKey(id, mod, origRawId, idx, render, backFn);
        if (handled) return true;
      }
      if (origRawId === "cw_back") {
        if (opts.onBack) opts.onBack(backFn);
        else if (opts.isSubmenu || opts.popup || opts.overlay) backFn();
        return true;
      }
      if (id === "ac") {
        if (opts.onAc) opts.onAc(backFn);
        else if (opts.popup) close();
        else if (!opts.lockAppMenu) backFn();
        return true;
      }
      if (id === "left") {
        if (twoCol) {
          idx = (idx - 1 + items.length) % items.length;
          render();
          return true;
        }
        if (opts.isSubmenu || opts.onBack) {
          if (opts.onBack) opts.onBack(backFn);
          else backFn();
          return true;
        }
        return true;
      }
      if (id === "right") {
        if (twoCol) {
          idx = (idx + 1) % items.length;
          render();
          return true;
        }
        if (items[idx]?.hasSubmenu) {
          activate(idx);
          return true;
        }
        return true;
      }
      if (id === "down") {
        if (twoCol) {
          const curRow = Math.floor(idx / cols);
          if (curRow < totalRows - 1)
            idx = Math.min(items.length - 1, idx + cols);
          else idx = idx % cols;
        } else {
          idx = (idx + 1) % items.length;
        }
        render();
        return true;
      }
      if (id === "up") {
        if (twoCol) {
          const curRow = Math.floor(idx / cols);
          if (curRow > 0) idx = idx - cols;
          else
            idx = Math.min(items.length - 1, (totalRows - 1) * cols + (idx % cols));
        } else {
          idx = (idx - 1 + items.length) % items.length;
        }
        render();
        return true;
      }
      if (id === "pagedown") {
        const step = visibleRows * cols;
        if (idx + step < items.length) idx += step;
        else if (idx < items.length - 1) idx = items.length - 1;
        else idx = 0;
        render();
        return true;
      }
      if (id === "pageup") {
        const step = visibleRows * cols;
        if (idx - step >= 0) idx -= step;
        else if (idx > 0) idx = 0;
        else idx = items.length - 1;
        render();
        return true;
      }
      if (id === "equals") {
        activate(idx);
        return true;
      }
      if (typeof playErrorSound === "function") playErrorSound();
      return true;
    };
    render();
  };

  if (opts.overlay) {
    Screen.overlay(title, mount, "lcdmenu");
  } else {
    const p = openPanel(title);
    mount(p, () => close());
  }
}

/** Authentic Casio Confirmation Prompt: "[=] :Yes / [AC] :Cancel" (or CW Yes / Cancel menu) */
function casioConfirm(title, question, onYes, opts = {}) {
  if (state.model === "fx-991cw") {
    cwMenu(
      title,
      [
        { label: "Yes", onSelect: () => onYes() },
        { label: "Cancel", onSelect: () => {} },
      ],
      {
        header: question,
        overlay: opts.overlay || dialog.open,
        isSubmenu: true,
        closeOnPick: true,
      },
    );
    return;
  }
  const mount = (p, backFn) => {
    dialog.dataset.panel = "casio";
    const box = el("div", p, "", "casio-prompt");
    el("div", box, question, "casio-prompt-title");
    const ch = el("div", box, "", "casio-prompt-choices");
    btn(
      ch,
      "[=]  :Yes",
      () => {
        backFn();
        onYes();
      },
      "casio-prompt-btn",
    );
    btn(ch, "[AC] :Cancel", () => backFn(), "casio-prompt-btn");
    Screen.handler = (id, mod) => {
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (id === "equals") {
        backFn();
        onYes();
        return true;
      }
      if (id === "ac") {
        if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      return true;
    };
  };
  if (opts.overlay || dialog.open) Screen.overlay(title, mount, opts.panelKind || "casio");
  else mount(openPanel(title), () => close());
}

/** Authentic Casio Notice Screen: "Complete / Press [AC] Key" */
function casioNotice(title, text, onDone) {
  const p = openPanel(title);
  dialog.dataset.panel = "casio";
  const box = el("div", p, "", "casio-prompt");
  el("div", box, text, "casio-prompt-title");
  const ch = el("div", box, "", "casio-prompt-choices");
  btn(
    ch,
    "Press [AC] Key",
    () => {
      close();
      onDone?.();
    },
    "casio-prompt-btn",
  );
  Screen.handler = (id) => {
    if (id === "ac" || id === "equals" || id === "on") {
      close();
      onDone?.();
      return true;
    }
    return false;
  };
}

/** Authentic Casio Number-Range Prompt: "Polynomial / Degree? / Select 2~4" (Photo 6!) */
function casioPromptRange(title, heading, min, max, onPick, opts = {}) {
  const panelKind = opts.panel || "casio";
  const mount = (p, backFn) => {
    dialog.dataset.panel = panelKind;
    lcdNavArrows = "";
    lcdForceComplex = false;
    indicators();
    const box = el("div", p, "", "casio-prompt casio-prompt-range");
    el("div", box, heading, "casio-prompt-title");
    el("div", box, "Select " + min + "~" + max, "casio-prompt-select");
    Screen.handler = (id, mod) => {
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (id === "ac") {
        if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      if (id === "left") {
        backFn();
        return true;
      }
      if (/^\d$/.test(id)) {
        const n = +id;
        if (n >= min && n <= max) {
          if (opts.closeBefore) backFn();
          onPick(n, backFn);
          return true;
        }
      }
      if (typeof playErrorSound === "function") playErrorSound();
      return true;
    };
  };
  if (opts.overlay || dialog.open) Screen.overlay(title, mount, panelKind);
  else mount(openPanel(title), () => close());
}

/**
 * Authentic Casio Line-by-Line Form (Table Range, Binomial/Poisson/Normal params, Fill Formula/Value, CALC, SOLVE).
 * fields: [{ key, label, value }]
 */
function casioForm(title, header, fields, onSubmit, opts = {}) {
  const mount = (p, backFn) => {
    dialog.dataset.panel = "casio";
    const values = fields.map((f) => String(f.value ?? ""));
    const hasCwExec = Boolean(opts.cwExecute);
    const totalRows = fields.length + (hasCwExec ? 1 : 0);
    let cur = Math.max(0, Math.min(totalRows - 1, opts.startIndex || 0));
    let editing = false;
    let draft = "";
    let caretPos = 0;
    let prevValue = "";

    function commitInput() {
      if (editing && cur < fields.length) {
        values[cur] = draft;
        editing = false;
        draft = "";
        caretPos = 0;
      }
    }

    function cancelInput() {
      if (!editing) return;
      if (cur < fields.length) values[cur] = prevValue;
      editing = false;
      draft = "";
      caretPos = 0;
    }

    function submit(actionIndex = cur) {
      commitInput();
      const map = Object.fromEntries(fields.map((f, i) => [f.key, values[i]]));
      onSubmit(map, backFn, actionIndex);
    }

    function render() {
      p.replaceChildren();
      const visibleCount = header ? 3 : 4;
      lcdNavArrows =
        totalRows > visibleCount && state.model !== "fx-991cw"
          ? (cur > 0 ? "▲" : "") + (cur < totalRows - 1 ? "▼" : "")
          : "";
      indicators();
      const wrap = el("div", p, "", "casio-screen");
      if (header) {
        const top = el("div", wrap, "", "casio-screen-top");
        if (opts.mathHeader && typeof typeset === "function") {
          top.append(typeset(header, 10, { showCaret: false }));
        } else {
          top.textContent = header;
        }
      }
      const list = el("div", wrap, "", "casio-kv-list" + (opts.alignedCols ? " aligned-cols" : ""));
      const pageStart = Math.max(
        0,
        Math.min(cur - (visibleCount - 1), Math.max(0, totalRows - visibleCount)),
      );
      for (let i = pageStart; i < Math.min(totalRows, pageStart + visibleCount); i++) {
        if (hasCwExec && i === fields.length) {
          const row = el(
            "div",
            list,
            "",
            "casio-kv-row cw-exec-row" + (i === cur ? " active" : ""),
          );
          el("span", row, "◉" + (opts.executeLabel || "Execute"));
          continue;
        }
        const f = fields[i];
        const isEditingRow = i === cur && editing;
        const row = el(
          "div",
          list,
          "",
          "casio-kv-row" +
            (i === cur && !isEditingRow ? " active" : "") +
            (isEditingRow ? " editing" : ""),
        );
        const lblCls =
          "casio-kv-label" +
          (/^[xyz]$/.test(f.label.trim()) ? " c-var" : "");
        el("span", row, f.label, lblCls);
        const valSpan = el("span", row, "", "casio-kv-val");
        if (isEditingRow) {
          if (!opts.cleanValues) el("span", valSpan, ":");
          if (typeof typeset === "function") {
            valSpan.append(
              typeset(draft, 10, {
                showCaret: true,
                caretStart: caretPos,
                caretEnd: caretPos + Number(draft[caretPos] === "□"),
              }),
            );
          } else {
            valSpan.append(document.createTextNode(draft + "|"));
          }
        } else {
          valSpan.textContent =
            (opts.cleanValues ? "" : ":") +
            (values[i] === "" ? (f.emptyText ?? "0") : values[i]);
        }
      }
      if (opts.submitLabel && !hasCwExec) {
        const foot = el("div", wrap, "", "sheet-line");
        btn(
          foot,
          opts.submitLabel,
          () => submit(cur),
          "casio-prompt-btn",
        );
      }
    }

    function insertFormTok(tok, isFrac = false) {
      if (!editing) {
        prevValue = values[cur] ?? "";
        editing = true;
        draft = "";
        caretPos = 0;
      }
      const d = { draft, caret: caretPos };
      Screen.draftInsert(d, tok, isFrac);
      draft = d.draft;
      caretPos = d.caret;
      values[cur] = draft;
      render();
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      )
        return false;
      if (origRawId === "cw_func" && opts.onFunc) {
        opts.onFunc(null, (tok) => {
          if (cur < fields.length) insertFormTok(tok);
        });
        return true;
      }
      if (state.model === "fx-991cw" && origRawId === "cw_catalog" && !mod && cur < fields.length) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({ overlay: true, onInsert: (tok) => insertFormTok(tok) });
          return true;
        }
      }
      if (state.model === "fx-991cw" && origRawId === "cw_var" && !mod && cur < fields.length) {
        if (typeof cwVariableMenu === "function") {
          cwVariableMenu({ overlay: true, onInsert: (tok) => insertFormTok(tok) });
          return true;
        }
      }
      if (id === "optn" && !mod && opts.onOptn) {
        commitInput();
        opts.onOptn(backFn);
        return true;
      }
      if (origRawId === "cw_back") {
        if (editing) {
          cancelInput();
          render();
        } else if (opts.onBack) opts.onBack(backFn);
        else backFn();
        return true;
      }
      if (id === "ac") {
        if (editing) {
          cancelInput();
          render();
        } else if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      if (id === "up" || id === "down") {
        commitInput();
        cur = (cur + (id === "up" ? -1 : 1) + totalRows) % totalRows;
        render();
        return true;
      }
      if (id === "equals") {
        if (hasCwExec && cur === fields.length) {
          submit(cur);
          return true;
        }
        if (editing) {
          commitInput();
          if (opts.solvePerRow) {
            if (cur + 1 < totalRows) {
              cur++;
              render();
            } else {
              render();
            }
            return true;
          }
          if (cur + 1 < totalRows) {
            cur++;
            render();
          } else submit(cur);
        } else {
          if (opts.solvePerRow) {
            submit(cur);
          } else if (cur + 1 < totalRows) {
            cur++;
            render();
          } else submit(cur);
        }
        return true;
      }
      if (!editing) {
        if (id === "left" && opts.onLeft) {
          opts.onLeft(backFn);
          return true;
        }
        if (id === "right" && opts.onRight) {
          opts.onRight(backFn);
          return true;
        }
      }
      if (hasCwExec && cur === fields.length) return true;
      if (mod === "shift" && id === "8" && state.model !== "fx-991cw") {
        conversionPicker(null, (tok) => insertFormTok(tok));
        return true;
      }
      if (mod === "shift" && id === "7" && state.model !== "fx-991cw") {
        constantPicker(null, (tok) => insertFormTok(tok));
        return true;
      }
      if (editing) {
        if (id === "left" || id === "right") {
          const d = { draft, caret: caretPos };
          Screen.draftMove(d, id);
          caretPos = d.caret;
          render();
          return true;
        }
        if (id === "del") {
          const d = { draft, caret: caretPos };
          if (Screen.draftDelete(d)) {
            draft = d.draft;
            caretPos = d.caret;
            values[cur] = draft;
          }
          render();
          return true;
        }
        if (id === "frac" && !mod) {
          insertFormTok("/", true);
          return true;
        }
        const tok = Screen.resolveToken(origRawId, id, mod);
        if (tok !== null) {
          insertFormTok(tok);
          return true;
        }
        return true;
      }
      // Start typing directly into the highlighted field
      if (id === "frac" && !mod) {
        insertFormTok("/", true);
        return true;
      }
      const tok = Screen.resolveToken(origRawId, id, mod);
      if (tok !== null) {
        insertFormTok(tok);
        return true;
      }
      if (id === "del") {
        prevValue = values[cur] ?? "";
        editing = true;
        draft = "";
        caretPos = 0;
        values[cur] = "";
        render();
        return true;
      }
      return false;
    };
    render();
  };
  if (opts.overlay || dialog.open) Screen.overlay(title, mount, opts.panelKind || "casio");
  else mount(openPanel(title), () => close());
}

/** Authentic Casio Paginated Single-Result Viewer (x=, y=, x1=, x2=, Min/Max, P=, xInv=, X=) */
function casioValuePages(title, items, opts = {}) {
  const mount = (p, backFn) => {
    dialog.dataset.panel = "casio";
    let idx = 0;
    let decimal = state.settings.output.includes("decimal");
    let stackedComplex = false;
    const isMathO = state.settings.output.startsWith("Math");

    function render() {
      p.replaceChildren();
      const it = items[idx] || { label: "", value: "" };
      lcdNavArrows =
        items.length > 1
          ? (idx < items.length - 1 ? "▼" : "") + (idx > 0 ? "▲" : "")
          : "";
      lcdForceComplex = Boolean(opts.complexIndicator);
      indicators();
      const isSolveView = it.subLabel !== undefined;
      const wrap = el("div", p, "", "casio-screen" + (isSolveView ? " is-solve" : ""));
      const bannerTxt = it.banner || opts.banner || "";
      if (bannerTxt) {
        const topRow = el("div", wrap, "", "casio-screen-top");
        if (it.mathBanner && typeof typeset === "function") {
          topRow.append(typeset(bannerTxt, 10, { showCaret: false }));
        } else {
          topRow.textContent = bannerTxt;
        }
      }
      const text =
        typeof it.text === "string"
          ? it.text
          : exactDisplay(it.value, decimal);
      if (isSolveView) {
        const rowsBox = el("div", wrap, "", "solve-result-rows");
        const row1 = el("div", rowsBox, "", "solve-res-row");
        const lbl1 = el("span", row1, "", "solve-res-lbl");
        const rawVar = (it.label || "").replace(/=$/, "");
        if (rawVar.length === 1 && /[a-z]/.test(rawVar)) {
          el("span", lbl1, rawVar, "c-var");
          lbl1.append(document.createTextNode("="));
        } else {
          lbl1.textContent = it.label || "";
        }
        const val1 = el("span", row1, "", "solve-res-val");
        const mathNode = typesetAnswer(text, false);
        if (mathNode) val1.append(mathNode);
        else val1.textContent = text;
        const row2 = el("div", rowsBox, "", "solve-res-row");
        el("span", row2, it.subLabel, "solve-res-lbl");
        const val2 = el("span", row2, "", "solve-res-val");
        const subNode = typesetAnswer(String(it.subValue ?? "0"), false);
        if (subNode) val2.append(subNode);
        else val2.textContent = String(it.subValue ?? "0");
      } else {
        if (it.label) el("div", wrap, it.label, "casio-screen-var");
        const valWrap = el("div", wrap, "", "casio-screen-val-wrap");
        const leftInd = el("span", valWrap, "◀", "casio-scroll-ind left");
        const valBox = el("div", valWrap, "", "casio-screen-val");
        const rightInd = el("span", valWrap, "▶", "casio-scroll-ind right");
        leftInd.hidden = true;
        rightInd.hidden = true;
        const isNonZeroCplx =
          typeof it.text !== "string" &&
          math.isComplex(it.value) &&
          it.value.re !== 0 &&
          it.value.im !== 0 &&
          !state.settings.polar;
        if (isNonZeroCplx && stackedComplex && typeof renderStackedComplex === "function") {
          const reStr = decimal
            ? fmt(it.value.re)
            : (Calc.exact(it.value.re)?.text || fmt(it.value.re)).replace(/\s*([+−])\s*/g, "$1");
          const imMagStr = decimal
            ? fmt(Math.abs(it.value.im))
            : (Calc.exact(Math.abs(it.value.im))?.text || fmt(Math.abs(it.value.im))).replace(/\s*([+−])\s*/g, "$1");
          valBox.classList.add("stacked-cplx");
          valBox.append(
            renderStackedComplex(
              reStr,
              it.value.im < 0 ? "−" : "+",
              imMagStr,
              isMathO,
            ),
          );
          valBox.setAttribute("aria-label", text);
        } else {
          const mathNode = typesetAnswer(text, isMathO);
          if (mathNode) {
            valBox.append(mathNode);
            valBox.setAttribute("aria-label", text);
          } else {
            valBox.textContent = text;
          }
        }
        const updateScrollArrows = () => {
          const overflow = !stackedComplex && valBox.scrollWidth > valBox.clientWidth + 2;
          valWrap.classList.toggle("overflowing", overflow);
          leftInd.hidden = !overflow || valBox.scrollLeft <= 2;
          rightInd.hidden =
            !overflow ||
            valBox.scrollLeft + valBox.clientWidth >= valBox.scrollWidth - 2;
        };
        valBox.onscroll = updateScrollArrows;
        requestAnimationFrame(updateScrollArrows);
      }
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      )
        return false;
      if (state.model === "fx-991cw" && origRawId === "cw_var" && !mod) {
        const it = items[idx];
        if (it && it.value !== undefined && typeof cwVariableMenu === "function") {
          cwVariableMenu({ overlay: true, storeValue: it.value });
          return true;
        }
      }
      if (state.model === "fx-991cw" && origRawId === "cw_format" && !mod) {
        if (opts.onFormat) {
          opts.onFormat(items[idx], render, backFn);
          return true;
        }
        const it = items[idx];
        const isComplexVal = it && math.isComplex(it.value) && it.value.im !== 0;
        const fmtItems = isComplexVal
          ? [
              {
                label: "Rectangular Coord",
                onSelect: () => {
                  state.settings.polar = false;
                  decimal = false;
                  render();
                },
              },
              {
                label: "Polar Coord",
                onSelect: () => {
                  state.settings.polar = true;
                  decimal = false;
                  render();
                },
              },
              {
                label: "Decimal",
                onSelect: () => {
                  decimal = true;
                  render();
                },
              },
            ]
          : [
              {
                label: "Standard",
                onSelect: () => {
                  decimal = false;
                  render();
                },
              },
              {
                label: "Decimal",
                onSelect: () => {
                  decimal = true;
                  render();
                },
              },
            ];
        cwMenu("FORMAT", fmtItems, { overlay: true, isSubmenu: true });
        return true;
      }
      if (id === "optn" && !mod && opts.onOptn) {
        opts.onOptn(backFn);
        return true;
      }
      if (
        (id === "optn" && mod === "shift") ||
        (state.model === "fx-991cw" && origRawId === "cw_x" && mod === "shift")
      ) {
        qr(
          items
            .map(
              (it) =>
                (it.label || "") +
                " " +
                (it.text ?? exactDisplay(it.value, decimal)),
            )
            .join("\n"),
        );
        return true;
      }
      if (id === "sd" || (state.model === "fx-100ms" && id === "frac")) {
        const it = items[idx];
        const isNonZeroCplx =
          it &&
          typeof it.text !== "string" &&
          math.isComplex(it.value) &&
          it.value.re !== 0 &&
          it.value.im !== 0 &&
          !state.settings.polar;
        if (isNonZeroCplx) {
          const hasExact =
            Boolean(Calc.exact(it.value.re)) ||
            Boolean(Calc.exact(Math.abs(it.value.im)));
          if (hasExact) {
            decimal = !decimal;
            stackedComplex = decimal;
          } else {
            stackedComplex = !stackedComplex;
            decimal = true;
          }
        } else {
          decimal = !decimal;
          stackedComplex = false;
        }
        render();
        if (typeof triggerLcdComputeAnim === "function")
          triggerLcdComputeAnim("ans");
        return true;
      }
      if (id === "down" || id === "equals" || id === "pagedown") {
        if (idx + 1 < items.length) {
          idx++;
          stackedComplex = false;
          render();
        } else if (id === "equals" && opts.onFinish) {
          opts.onFinish(backFn);
        } else if (items.length > 1) {
          idx = 0;
          stackedComplex = false;
          render();
        }
        return true;
      }
      if (id === "up" || id === "pageup") {
        idx = (idx - 1 + items.length) % items.length;
        stackedComplex = false;
        render();
        return true;
      }
      if (id === "left" || id === "right") {
        const valBox = p.querySelector(".casio-screen-val");
        const overflow = valBox && valBox.scrollWidth > valBox.clientWidth + 2;
        if (overflow) {
          const before = valBox.scrollLeft;
          valBox.scrollLeft += id === "right" ? 55 : -55;
          if (valBox.scrollLeft !== before) return true;
        }
        if (id === "left" && opts.onLeft) {
          opts.onLeft(backFn);
          return true;
        }
        if (id === "right" && opts.onRight) {
          opts.onRight(backFn);
          return true;
        }
        return true;
      }
      if (origRawId === "cw_back" && opts.onBack) {
        opts.onBack(backFn);
        return true;
      }
      if (id === "ac") {
        if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      return true;
    };
    render();
  };
  if (opts.overlay) Screen.overlay(title, mount, "casio");
  else mount(openPanel(title), () => close());
}

/** Authentic Casio 6-line Paginated Statistics Result Viewer (Pages 21 & 24) */
function casioStatPages(title, entries, opts = {}) {
  const mount = (p, backFn) => {
    dialog.dataset.panel = "casio";
    const perPage = state.model === "fx-100ms" ? 4 : 5;
    const totalPages = Math.max(1, Math.ceil(entries.length / perPage));
    let page = 0;

    function render() {
      p.replaceChildren();
      const shell = el("div", p, "", "lcd-menu-shell");
      const list = el("div", shell, "", "casio-kv-list");
      const slice = entries.slice(page * perPage, page * perPage + perPage);
      for (const [k, v] of slice) {
        const row = el("div", list, "", "casio-kv-row");
        el("span", row, k);
        el("span", row, v === "" ? "" : "=" + v);
      }
      if (totalPages > 1) {
        const bar = el("div", shell, "", "lcd-scrollbar");
        const thumb = el("div", bar, "", "lcd-scrollbar-thumb");
        const thumbH = Math.max(18, 100 / totalPages);
        thumb.style.height = thumbH + "%";
        thumb.style.top = (page / (totalPages - 1)) * (100 - thumbH) + "%";
      }
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      )
        return false;
      if (id === "optn" && !mod && opts.onOptn) {
        opts.onOptn(backFn);
        return true;
      }
      if (
        (id === "optn" && mod === "shift") ||
        (state.model === "fx-991cw" && origRawId === "cw_x" && mod === "shift")
      ) {
        qr(entries.map(([k, v]) => (v === "" ? k : k + "=" + v)).join("\n"));
        return true;
      }
      if (id === "down" || id === "right" || id === "pagedown") {
        page = (page + 1) % totalPages;
        render();
        return true;
      }
      if (id === "up" || id === "left" || id === "pageup") {
        page = (page - 1 + totalPages) % totalPages;
        render();
        return true;
      }
      if (origRawId === "cw_back" && opts.onBack) {
        opts.onBack(backFn);
        return true;
      }
      if (id === "ac" || id === "equals") {
        if (opts.onAc) opts.onAc(backFn);
        else backFn();
        return true;
      }
      return true;
    };
    render();
  };
  if (opts.overlay) Screen.overlay(title, mount, "casio");
  else mount(openPanel(title), () => close());
}

/** Authentic Casio Bracketed Matrix & Vector Editor / Viewer (Pages 13-18) */
function casioMatrixGrid(title, label, data, opts = {}) {
  const isVector = opts.vector === true;
  const readOnly = opts.readOnly === true;
  const rows = isVector ? data.length : data.length;
  const cols = isVector ? 1 : data[0].length;
  const grid = isVector
    ? data.map((v) => [v])
    : data.map((r) => [...r]);

  const mount = (p, backFn) => {
    dialog.dataset.panel = "matview";
    let r = 0,
      c = 0,
      topRow = 0,
      leftCol = 0;
    let editing = false;
    let draft = "";
    let draftCaret = 0;
    let decimal = state.settings.output.includes("decimal");
    const visRows = Math.min(rows, 3);
    const visCols = Math.min(cols, 3);

    function clearDraft() {
      editing = false;
      draft = "";
      draftCaret = 0;
    }

    function replaceDraft(content, start, end, slot = content.indexOf("□")) {
      editing = true;
      draft = draft.slice(0, start) + content + draft.slice(end);
      draftCaret = start + (slot < 0 ? content.length : slot);
      render();
    }

    function commitDraft() {
      if (!editing) return;
      const raw = draft.trim();
      if (raw !== "") {
        grid[r][c] = Calc.real(Calc.evaluate(raw, ctx()));
        opts.onChange?.(isVector ? grid.map((x) => x[0]) : grid.map((x) => [...x]));
      }
      clearDraft();
    }

    function render() {
      if (r < topRow) topRow = r;
      if (r >= topRow + visRows) topRow = r - visRows + 1;
      if (c < leftCol) leftCol = c;
      if (c >= leftCol + visCols) leftCol = c - visCols + 1;
      lcdNavArrows =
        (topRow > 0 ? "▲" : "") +
        (topRow + visRows < rows ? "▼" : "") +
        (leftCol > 0 ? "◀" : "") +
        (leftCol + visCols < cols ? "▶" : "");
      indicators();
      p.replaceChildren();
      const shell = el("div", p, "", "mat-shell");
      el("div", shell, label, "mat-label");
      const center = el("div", shell, "", "mat-center");
      const box = el("div", center, "", "mat-brackets" + (isVector ? " is-vector" : ""));
      box.dataset.cols = String(visCols);
      box.style.gridTemplateColumns = `repeat(${visCols}, minmax(0, 1fr))`;
      for (let i = topRow; i < topRow + visRows; i++) {
        for (let j = leftCol; j < leftCol + visCols; j++) {
          const val = grid[i][j];
          const cell = el("div", box, "", "mat-cell");
          if (typeof renderCompactNumber === "function") {
            cell.append(
              renderCompactNumber(val, { maxChars: 6, sciDigits: 1 }),
            );
          } else {
            cell.textContent = fmt(val);
          }
          if (i === r && j === c) cell.setAttribute("aria-current", "true");
        }
      }
      const foot = el("div", shell, "", "mat-footer");
      if (editing) {
        if (typeof typeset === "function") {
          foot.append(
            typeset(draft, 10, {
              showCaret: true,
              caretStart: draftCaret,
              caretEnd: draftCaret + Number(draft[draftCaret] === "□"),
            }),
          );
        } else {
          foot.textContent = draft.slice(0, draftCaret) + "|" + draft.slice(draftCaret);
        }
      } else {
        const curVal = grid[r][c];
        const txt = exactDisplay(curVal, decimal);
        const m = typesetAnswer(txt, state.settings.output.startsWith("Math"));
        if (m) foot.append(m);
        else foot.textContent = txt;
      }
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      )
        return false;
      if (state.model === "fx-991cw" && origRawId === "cw_var" && !mod) {
        if (typeof cwVariableMenu === "function") {
          if (editing && !readOnly) {
            cwVariableMenu({
              overlay: true,
              onInsert: (tok) => {
                const d = { draft, caret: draftCaret };
                Screen.draftInsert(d, tok, false);
                draft = d.draft;
                draftCaret = d.caret;
                render();
              },
            });
          } else {
            cwVariableMenu({ overlay: true, storeValue: grid[r][c] });
          }
          return true;
        }
      }
      if (state.model === "fx-991cw" && origRawId === "cw_catalog" && !mod && !readOnly) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({
            overlay: true,
            onInsert: (tok) => {
              editing = true;
              const d = { draft, caret: draftCaret };
              Screen.draftInsert(d, tok, false);
              draft = d.draft;
              draftCaret = d.caret;
              render();
            },
          });
          return true;
        }
      }
      if (state.model === "fx-991cw" && origRawId === "cw_format" && !mod && !editing) {
        cwMenu(
          "FORMAT",
          [
            { label: "Standard", onSelect: () => { decimal = false; render(); } },
            { label: "Decimal", onSelect: () => { decimal = true; render(); } },
          ],
          { overlay: true, isSubmenu: true },
        );
        return true;
      }
      const isEsMatOrVctKey =
        state.model === "fx-991es-plus" &&
        mod === "shift" &&
        ((!isVector && origRawId === "es_4") || (isVector && origRawId === "es_5"));
      if ((id === "optn" && !mod && opts.onOptn) || (isEsMatOrVctKey && opts.onOptn)) {
        commitDraft();
        opts.onOptn(backFn, isVector ? grid.map((x) => x[0]) : grid.map((x) => [...x]));
        return true;
      }
      if (
        state.model === "fx-991es-plus" &&
        mod === "shift" &&
        origRawId === "es_rcl"
      ) {
        commitDraft();
        latch = "sto";
        indicators();
        return true;
      }
      if (state.model === "fx-991es-plus" && mod === "sto") {
        const destMap = { es_neg: "A", dms: "B", es_hyp: "C" };
        const letter = destMap[origRawId] || destMap[id];
        if (letter) {
          const destName = (isVector ? "Vct" : "Mat") + letter;
          const copyVal = isVector
            ? grid.map((x) => x[0])
            : grid.map((row) => [...row]);
          state.vars[destName] = copyVal;
          save();
          if (isVector) ModeTools.openVectorEditor(UI, destName);
          else ModeTools.openMatrixEditor(UI, destName);
          return true;
        }
        playErrorSound();
        return true;
      }
      if (
        (id === "optn" && mod === "shift") ||
        (state.model === "fx-991cw" && origRawId === "cw_x" && mod === "shift")
      ) {
        qr(label + "\n" + grid.map((row) => row.join(",")).join("\n"));
        return true;
      }
      if (id === "sd" && !editing) {
        decimal = !decimal;
        render();
        return true;
      }
      if (origRawId === "cw_back") {
        if (editing) {
          clearDraft();
          render();
        } else if (opts.onBack) {
          opts.onBack(backFn);
        } else if (opts.onAc) {
          opts.onAc(backFn);
        } else {
          backFn();
        }
        return true;
      }
      if (id === "ac") {
        if (editing) {
          clearDraft();
          render();
        } else if (opts.onAc) {
          opts.onAc(backFn);
        } else {
          backFn();
        }
        return true;
      }
      if (["up", "down", "left", "right"].includes(id)) {
        // While editing a draft, use arrows inside the draft before moving between cells.
        if (editing) {
          const d = { draft, caret: draftCaret };
          if (Screen.draftMove(d, id)) {
            draftCaret = d.caret;
            render();
            return true;
          }
          if (draft.includes("□")) return true;
        }
        commitDraft();
        if (id === "up") r = (r - 1 + rows) % rows;
        if (id === "down") r = (r + 1) % rows;
        if (id === "left") c = (c - 1 + cols) % cols;
        if (id === "right") c = (c + 1) % cols;
        render();
        return true;
      }
      if (id === "equals") {
        if (readOnly) {
          if (!isVector) return true;
          if (opts.onBack) opts.onBack(backFn);
          else backFn();
          return true;
        }
        // On fx-991CW, pressing OK or EXE (without typing a value) returns to matrix/vector calculation screen (pp.115, 123)
        if (
          !editing &&
          state.model === "fx-991cw" &&
          (origRawId === "cw_ok" || origRawId === "equals") &&
          opts.onAc
        ) {
          opts.onAc(backFn);
          return true;
        }
        commitDraft();
        if (c + 1 < cols) c++;
        else if (r + 1 < rows) {
          r++;
          c = 0;
        }
        render();
        return true;
      }
      if (readOnly) {
        // Authentic Casio fx-991EX / ES PLUS / CW: pressing +, −, ×, ÷ (and x², x³, x⁻¹ for Matrix)
        // while viewing MatAns/VctAns immediately continues calculation!
        if (opts.onContinueOp) {
          const opMap = isVector
            ? { plus: "+", minus: "−", mul: "×", div: "÷" }
            : {
                plus: "+",
                minus: "−",
                mul: "×",
                div: "÷",
                square: "^⟪2⟫",
                recip: "^⟪-1⟫",
              };
          const shiftOpMap = isVector
            ? {}
            : {
                square: "^⟪3⟫",
                cw_pow: "^⟪-1⟫",
              };
          const chosenOp =
            mod === "shift"
              ? shiftOpMap[origRawId] || shiftOpMap[id]
              : !mod
                ? opMap[id]
                : null;
          if (chosenOp) {
            opts.onContinueOp(chosenOp);
            return true;
          }
        }
        return true;
      }
      if (mod === "shift" && id === "8" && state.model !== "fx-991cw") {
        conversionPicker(null, (tok) => {
          editing = true;
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, tok, false);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        });
        return true;
      }
      if (mod === "shift" && id === "7" && state.model !== "fx-991cw") {
        constantPicker(null, (tok) => {
          editing = true;
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, tok, false);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        });
        return true;
      }
      if (id === "del") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          Screen.draftDelete(d);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        } else {
          editing = true;
          draft = "";
          draftCaret = 0;
          render();
        }
        return true;
      }
      if (id === "frac" && !mod) {
        editing = true;
        const d = { draft, caret: draftCaret };
        Screen.draftInsert(d, "/", true);
        draft = d.draft;
        draftCaret = d.caret;
        render();
        return true;
      }
      const tok = Screen.resolveToken(origRawId, id, mod);
      if (tok !== null) {
        editing = true;
        const d = { draft, caret: draftCaret };
        Screen.draftInsert(d, tok, false);
        draft = d.draft;
        draftCaret = d.caret;
        render();
        return true;
      }
      return true;
    };
    render();
  };
  if (opts.overlay) Screen.overlay(title, mount, "matview");
  else mount(openPanel(title), () => close());
}

/**
 * Authentic Casio Multi-Column Data Editor (Statistics x / x|y / Freq, Distribution List x|P).
 */
function casioDataTable(title, columns, initialRows, opts = {}) {
  const rows = initialRows.map((r) => [...r]);
  const maxRows = opts.maxRows || 160;
  const colCount = columns.length;
  const editableCols = opts.editableCols ?? colCount;
  const navCols = editableCols > 0 ? editableCols : colCount;
  const isFreqCol = (j) => /^freq$/i.test(columns[j] || "");
  const freqIdx = columns.findIndex((col) => /^freq$/i.test(col || ""));

  const mount = (p, backFn) => {
    dialog.dataset.panel = "sheet";
    let r = 0,
      c = 0,
      top = 0;
    let editing = false;
    let draft = "";
    let draftCaret = 0;

    function ensureRow(idx) {
      while (rows.length <= idx && rows.length < maxRows) {
        rows.push(
          Array.from({ length: colCount }, (_, j) =>
            isFreqCol(j) ? "1" : "",
          ),
        );
      }
    }
    ensureRow(Math.max(3, rows.length));

    function commitDraft() {
      if (!editing) return;
      const val = draft.trim();
      ensureRow(r);
      if (val === "") {
        rows[r][c] = isFreqCol(c) ? "1" : "";
      } else {
        const num = Calc.real(Calc.evaluate(val, ctx()));
        rows[r][c] = String(num);
        // Auto-set default Freq = 1 when entering a data value (Page 23)
        if (freqIdx >= 0 && !rows[r][freqIdx]) rows[r][freqIdx] = "1";
      }
      editing = false;
      draft = "";
      draftCaret = 0;
      opts.onSave?.(rows);
    }

    function render() {
      if (r < top) top = r;
      if (r >= top + 4) top = r - 3;
      ensureRow(top + 4);
      p.replaceChildren();
      const tbl = el("table", p, "", "sheet-grid");
      const hr = el("tr", tbl);
      el("th", hr, "");
      columns.forEach((col) => el("th", hr, col));
      if (opts.sideLabel) el("th", hr, opts.sideLabel);
      for (let i = top; i < top + 4; i++) {
        const tr = el("tr", tbl);
        el("th", tr, String(i + 1));
        for (let j = 0; j < colCount; j++) {
          const td = el("td", tr);
          const raw = rows[i]?.[j] ?? "";
          const numRaw = Number(raw);
          const shownVal =
            raw === ""
              ? ""
              : j >= editableCols || Number.isNaN(numRaw)
                ? raw
                : fmt(numRaw);
          const b = btn(
            td,
            shownVal,
            () => {
              commitDraft();
              r = i;
              c = Math.min(j, Math.max(0, navCols - 1));
              render();
            },
            "cell",
          );
          if (i === r && j === c) b.setAttribute("aria-current", "true");
        }
        if (opts.sideLabel && i === top) {
          const side = el("td", tr, opts.sideTitle || "");
          side.rowSpan = 4;
          side.style.verticalAlign = "top";
          side.style.textAlign = "left";
          side.style.padding = "0.4cqw";
          side.style.whiteSpace = "pre-line";
          side.style.fontSize = "3.1cqw";
        }
      }
      const line = el("div", p, "", "sheet-line");
      if (editing) {
        el("span", line, "");
        const draftEl = el("span", line, "", "sheet-draft");
        if (typeof typeset === "function") {
          draftEl.append(
            typeset(draft, 10, {
              showCaret: true,
              caretStart: draftCaret,
              caretEnd: draftCaret + Number(draft[draftCaret] === "□"),
            }),
          );
        } else {
          draftEl.textContent = draft + "|";
        }
      } else {
        const curRaw = rows[r]?.[c] ?? "";
        el("span", line, curRaw === "" && opts.bottomHint ? opts.bottomHint : opts.hint || "");
        el("span", line, curRaw === "" ? "" : isNaN(Number(curRaw)) ? curRaw : fmt(Number(curRaw)));
      }
    }

    Screen.handler = (id, mod, target, origRawId) => {
      if (
        id === "menu" ||
        id === "on" ||
        origRawId === "cw_settings" ||
        (mod === "shift" && id === "ac")
      )
        return false;
      if (state.model === "fx-991cw" && origRawId === "cw_var" && !mod) {
        if (typeof cwVariableMenu === "function") {
          if (editing && editableCols > 0) {
            cwVariableMenu({
              overlay: true,
              onInsert: (tok) => {
                const d = { draft, caret: draftCaret };
                Screen.draftInsert(d, tok, false);
                draft = d.draft;
                draftCaret = d.caret;
                render();
              },
            });
            return true;
          }
          const curRaw = rows[r]?.[c] ?? "";
          if (curRaw !== "" && !isNaN(Number(curRaw))) {
            cwVariableMenu({ overlay: true, storeValue: Number(curRaw) });
            return true;
          }
        }
      }
      if (state.model === "fx-991cw" && origRawId === "cw_catalog" && !mod && editableCols > 0) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({
            overlay: true,
            onInsert: (tok) => {
              editing = true;
              const d = { draft, caret: draftCaret };
              Screen.draftInsert(d, tok, false);
              draft = d.draft;
              draftCaret = d.caret;
              render();
            },
          });
          return true;
        }
      }
      const isEsStatKey =
        state.model === "fx-991es-plus" && mod === "shift" && origRawId === "es_1";
      if ((id === "optn" && !mod && opts.onOptn) || (isEsStatKey && opts.onOptn)) {
        commitDraft();
        opts.onOptn(rows, backFn, { r, c, render });
        return true;
      }
      if (
        (id === "optn" && mod === "shift") ||
        (state.model === "fx-991cw" && origRawId === "cw_x" && mod === "shift")
      ) {
        const csv = [columns.join(","), ...rows.filter((rw) => rw.some(Boolean)).map((rw) => rw.join(","))].join("\n");
        qr(csv);
        return true;
      }
      if (origRawId === "cw_back") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (opts.onBack) {
          opts.onBack(rows, backFn);
        } else if (opts.onAc) {
          opts.onAc(rows, backFn);
        } else {
          backFn();
        }
        return true;
      }
      if (id === "ac") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (opts.onAc) {
          opts.onAc(rows, backFn);
        } else {
          backFn();
        }
        return true;
      }
      if (id === "pageup" || id === "pagedown") {
        commitDraft();
        r = id === "pageup" ? Math.max(0, r - 4) : Math.min(maxRows - 1, r + 4);
        ensureRow(r + 1);
        render();
        return true;
      }
      if (["up", "down", "left", "right"].includes(id)) {
        if (editing) {
          const d = { draft, caret: draftCaret };
          if (Screen.draftMove(d, id)) {
            draftCaret = d.caret;
            render();
            return true;
          }
          if (draft.includes("□")) return true;
        }
        commitDraft();
        if (id === "up") r = Math.max(0, r - 1);
        if (id === "down") r = Math.min(maxRows - 1, r + 1);
        if (id === "left" && navCols > 0) c = (c - 1 + navCols) % navCols;
        if (id === "right" && navCols > 0) c = (c + 1) % navCols;
        ensureRow(r + 1);
        render();
        return true;
      }
      if (id === "equals") {
        if (editing) {
          commitDraft();
          r = Math.min(maxRows - 1, r + 1);
          ensureRow(r + 1);
          render();
        } else if (state.model === "fx-991cw" && origRawId === "cw_ok" && opts.onOk) {
          opts.onOk(rows, backFn);
        } else if (opts.onBlankEquals && !(rows[r]?.[c] ?? "").trim()) {
          opts.onBlankEquals(rows, backFn);
        } else if (opts.onEmptyEquals) {
          opts.onEmptyEquals(rows, backFn);
        } else {
          r = Math.min(maxRows - 1, r + 1);
          ensureRow(r + 1);
          render();
        }
        return true;
      }
      if (editableCols <= 0) return true;
      if (mod === "shift" && id === "8" && state.model !== "fx-991cw") {
        conversionPicker(null, (tok) => {
          editing = true;
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, tok, false);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        });
        return true;
      }
      if (mod === "shift" && id === "7" && state.model !== "fx-991cw") {
        constantPicker(null, (tok) => {
          editing = true;
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, tok, false);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        });
        return true;
      }
      if (id === "del") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          Screen.draftDelete(d);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        } else {
          rows.splice(r, 1);
          ensureRow(Math.max(3, r + 1));
          opts.onSave?.(rows);
          render();
        }
        return true;
      }
      if (id === "frac" && !mod) {
        if (!editing) {
          editing = true;
          draft = "";
          draftCaret = 0;
        }
        const d = { draft, caret: draftCaret };
        Screen.draftInsert(d, "/", true);
        draft = d.draft;
        draftCaret = d.caret;
        render();
        return true;
      }
      const tok = Screen.resolveToken(origRawId, id, mod);
      if (tok !== null) {
        if (!editing) {
          editing = true;
          draft = "";
          draftCaret = 0;
        }
        const d = { draft, caret: draftCaret };
        Screen.draftInsert(d, tok, false);
        draft = d.draft;
        draftCaret = d.caret;
        render();
        return true;
      }
      return true;
    };
    render();
  };
  if (opts.overlay) Screen.overlay(title, mount, "sheet");
  else mount(openPanel(title), () => close());
}

// ==========================================================================
// AUTHENTIC UNIT CONVERSION, CONSTANTS & ENGINEERING SYMBOL PICKERS
// ==========================================================================

function engineeringItems(apply) {
  return ENG_SYMBOLS.map(([label, name, , tok], idx) => [
    (idx + 1).toString(16).toUpperCase(),
    label + " (" + name + ")",
    () => apply(tok),
  ]);
}

function engineeringPicker(apply, overlay = false, popup = true) {
  if (state.model === "fx-991cw") {
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    cwMenu(
      "Engineer Symbol",
      ENG_SYMBOLS.map(([, name, , tok]) => ({
        label: cap(name),
        onSelect: () => apply(tok),
      })),
      { isSubmenu: overlay, overlay, popup },
    );
    return;
  }
  const items = ENG_SYMBOLS.map(([label, , , tok], idx) => [
    (idx + 1).toString(16).toUpperCase(),
    label,
    () => apply(tok),
  ]);
  casioMenu("Engineer Symbol", [items], {
    twoCol: true,
    isSubmenu: overlay,
    overlay,
  });
}

/** Authentic Casio fx-991ES PLUS 2-digit CONSTANT / CONVERSION code prompt (`Number 01~40? [__]`, Manual pp. 41–44) */
function esTwoDigitPicker(title, headerText, entries, onPick, opts = {}) {
  const mount = (p, backFn) => {
    dialog.dataset.panel = "defineprompt";
    let digits = "";
    function openBrowser() {
      const pages = [];
      for (let i = 0; i < entries.length; i += 8) {
        pages.push(
          entries.slice(i, i + 8).map(([code, label, tok]) => [
            code,
            label,
            () => {
              backFn();
              onPick(tok || label);
            },
          ]),
        );
      }
      casioMenu(title, pages, {
        twoCol: true,
        compact: true,
        overlay: true,
        isSubmenu: true,
        numberOnly: false,
      });
    }
    function render() {
      p.replaceChildren();
      lcdNavArrows = "▼";
      indicators();
      const box = el("div", p, "", "es-code-prompt");
      el("div", box, headerText, "es-code-head");
      el("div", box, "Number 01~40?", "es-code-sub");
      const slotText =
        "[" + (digits[0] ?? "_") + (digits[1] ?? "_") + "]";
      el("div", box, slotText, "es-code-slot");
    }
    Screen.handler = (id, mod) => {
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (id === "ac") {
        backFn();
        return true;
      }
      if (id === "del") {
        digits = digits.slice(0, -1);
        render();
        return true;
      }
      if (id === "down" || id === "up") {
        openBrowser();
        return true;
      }
      if (/^[0-9]$/.test(id) && !mod) {
        digits += id;
        if (digits.length === 1) {
          render();
          return true;
        }
        const hit = entries.find(([code]) => code === digits);
        if (!hit) {
          digits = "";
          if (typeof playErrorSound === "function") playErrorSound();
          render();
          return true;
        }
        backFn();
        onPick(hit[2] || hit[1]);
        return true;
      }
      if (typeof playErrorSound === "function") playErrorSound();
      return true;
    };
    render();
  };
  if (opts.overlay || dialog.open) Screen.overlay(title, mount, "defineprompt");
  else mount(openPanel(title), () => close());
}

function conversionPicker(target, onInsert, cwOverlay = false) {
  const insertFn =
    onInsert ||
    ((spec) => {
      if (target) {
        Screen.edit(target, spec);
      } else {
        insert(spec, { continue: true });
      }
    });
  if (state.model === "fx-991es-plus" && typeof ES_CONVERSIONS !== "undefined") {
    esTwoDigitPicker(
      "CONVERSION",
      "CONVERSION",
      ES_CONVERSIONS.map(([code, spec]) => [code, spec, spec]),
      insertFn,
      { overlay: !!target || !!onInsert },
    );
    return;
  }
  if (state.model === "fx-991cw") {
    const isPopup = !target;
    cwMenu(
      "Unit Conversions",
      CONVERSION_GROUPS.map(([name, start, end]) => ({
        label: name,
        hasSubmenu: true,
        onSelect: (grpBack) => {
          const flat = [];
          CONVERSIONS.slice(start, end).forEach(([a, b]) => {
            flat.push({
              label: a + "▸" + b,
              onSelect: () => {
                if (!isPopup) grpBack();
                insertFn(a + "▸" + b);
              },
            });
            flat.push({
              label: b + "▸" + a,
              onSelect: () => {
                if (!isPopup) grpBack();
                insertFn(b + "▸" + a);
              },
            });
          });
          cwMenu(name, flat, {
            isSubmenu: true,
            overlay: true,
            popup: isPopup,
          });
        },
      })),
      {
        overlay: cwOverlay || !!target || dialog.open,
        isSubmenu: cwOverlay || dialog.open,
        popup: isPopup,
      },
    );
    return;
  }
  const pages = [
    CONVERSION_GROUPS.slice(0, 4),
    CONVERSION_GROUPS.slice(4, 8),
    CONVERSION_GROUPS.slice(8, 9),
  ].map((groupSlice) =>
    groupSlice.map(([name, start, end], idx) => [
      String(idx + 1),
      name,
      (grpBack) => {
        const flat = [];
        CONVERSIONS.slice(start, end).forEach(([a, b]) => {
          flat.push([
            a + "▸" + b,
            () => {
              if (target || onInsert) grpBack();
              insertFn(a + "▸" + b);
            },
          ]);
          flat.push([
            b + "▸" + a,
            () => {
              if (target || onInsert) grpBack();
              insertFn(b + "▸" + a);
            },
          ]);
        });
        // Real Casio fx-991EX: ALL conversions in a category (including all 12 Length items 1..9, A, B, C) fit on ONE page!
        const allItems = flat.map(([label, fn], j) => [
          (j + 1).toString(16).toUpperCase(),
          label,
          fn,
        ]);
        casioMenu(name, [allItems], {
          twoCol: true,
          compact: true,
          isSubmenu: true,
          overlay: true,
          numberOnly: true,
          disableClick: true,
        });
      },
    ]),
  );
  casioMenu("Unit Conversion", pages, {
    closeOnPick: false,
    overlay: !!target || !!onInsert,
    numberOnly: true,
    disableClick: true,
  });
}

function constantPicker(target, onInsert, cwOverlay = false) {
  const insertFn =
    onInsert ||
    ((tok) => {
      if (target) Screen.edit(target, tok);
      else insert(tok);
    });
  if (state.model === "fx-991es-plus" && typeof ES_CONSTANTS !== "undefined") {
    esTwoDigitPicker(
      "CONSTANT",
      "CONSTANT",
      ES_CONSTANTS.map(([code, sym, tok]) => [code, sym, tok]),
      insertFn,
      { overlay: !!target || !!onInsert },
    );
    return;
  }
  if (state.model === "fx-991cw") {
    const isPopup = !target;
    const cwCatNames = {
      Universal: "Universal",
      Electromagnetic: "Electromagnetic",
      "Atomic & nuclear": "Atomic&Nuclear",
      "Physical chemistry": "Physico-Chem",
      "Adopted values": "Adopted Values",
      Other: "Other",
    };
    cwMenu(
      "Sci Constants",
      Object.entries(CONSTANTS).map(([group, values]) => ({
        label: cwCatNames[group] || group,
        hasSubmenu: true,
        onSelect: (grpBack) => {
          cwMenu(
            cwCatNames[group] || group,
            values.map(([sym, , , tok]) => ({
              label: sym,
              onSelect: () => {
                if (!isPopup) grpBack();
                insertFn(tok || sym);
              },
            })),
            {
              twoCol: true,
              isSubmenu: true,
              overlay: true,
              popup: isPopup,
            },
          );
        },
      })),
      {
        overlay: cwOverlay || !!target || dialog.open,
        isSubmenu: cwOverlay || dialog.open,
        popup: isPopup,
      },
    );
    return;
  }
  const entries = Object.entries(CONSTANTS);
  const pages = [entries.slice(0, 4), entries.slice(4)].map((slice) =>
    slice.map(([group, values], idx) => [
      String(idx + 1),
      group,
      (grpBack) => {
        // Real Casio fx-991EX: Constants are in 3 columns × 3 rows (9 items per page, top bar ◀)!
        const subPages = [];
        for (let i = 0; i < values.length; i += 9) {
          subPages.push(
            values.slice(i, i + 9).map(([sym, , , tok], j) => [
              String(j + 1),
              sym,
              () => {
                if (target || onInsert) grpBack();
                insertFn(tok || sym);
              },
            ]),
          );
        }
        casioMenu(group, subPages, {
          threeCol: true,
          isSubmenu: true,
          overlay: true,
          numberOnly: true,
          disableClick: true,
        });
      },
    ]),
  );
  casioMenu("Scientific Constants", pages, {
    closeOnPick: false,
    overlay: !!target || !!onInsert,
    numberOnly: true,
    disableClick: true,
  });
}

function editorOptions(target) {
  casioMenu(
    "Input Options",
    [
      [
        ["1", "$ (Abs Ref)", () => Screen.edit(target, "$")],
        ["2", ": (Range)", () => Screen.edit(target, ":")],
        ["3", ", (Comma)", () => Screen.edit(target, ",")],
        ["4", "= (Equals)", () => Screen.edit(target, "=")],
      ],
      [
        ["1", "Min(", () => Screen.edit(target, "Min(□:□)")],
        ["2", "Max(", () => Screen.edit(target, "Max(□:□)")],
        ["3", "Mean(", () => Screen.edit(target, "Mean(□:□)")],
        ["4", "Sum(", () => Screen.edit(target, "Sum(□:□)")],
      ],
      [
        ["1", "CONV", () => conversionPicker(target)],
        ["2", "CONST", () => constantPicker(target)],
      ],
    ],
    { overlay: true },
  );
}

function exactDisplay(v, decimal = false) {
  const isMS = state.model === "fx-100ms";
  const n = (x) => {
    if (decimal || !state.settings.output.includes("exact")) return fmt(x);
    const ex = Calc.exact(x);
    if (!ex) return fmt(x);
    if (isMS && !ex.fraction) return fmt(x);
    return ex.text.replace(/\s*([+−])\s*/g, "$1");
  };
  if (math.isComplex(v)) {
    if (!v.im) return n(v.re);
    if (state.settings.polar) {
      const r = v.abs();
      const ang =
        v.arg() /
        (state.settings.angle === "RAD"
          ? 1
          : state.settings.angle === "GRA"
            ? Math.PI / 200
            : Math.PI / 180);
      return n(r) + "∠" + n(ang);
    }
    const a = Math.abs(v.im);
    return (
      (v.re ? n(v.re) + (v.im < 0 ? "−" : "+") : v.im < 0 ? "−" : "") +
      (a === 1 ? "" : n(a)) +
      "i"
    );
  }
  return typeof v === "number" ? n(v) : fmt(v);
}

function modeResult(o, title) {
  Screen.overlay(title, (p, back) => {
    const table = el("table", p, "", "data-table");
    let decimal = false;
    function render() {
      table.replaceChildren();
      const rows = o.values
        ? o.values.map(([k, v]) => [k, exactDisplay(v, decimal)])
        : o.table ||
          (Array.isArray(o.value)
            ? (Array.isArray(o.value[0]) ? o.value : [o.value]).map((r) =>
                r.map((v) => exactDisplay(v, decimal)),
              )
            : [[o.text ?? fmt(o.value)]]);
      for (const [i, row] of rows.entries()) {
        const tr = el("tr", table);
        for (const v of row)
          el(o.table && i === 0 ? "th" : "td", tr, String(v));
      }
    }
    render();
    Screen.handler = (id) => {
      if (["up", "down", "left", "right"].includes(id)) {
        const d = id === "up" || id === "left" ? -1 : 1;
        if (id === "left" || id === "right") modalBody.scrollLeft += d * 65;
        else modalBody.scrollTop += d * 24;
        return true;
      }
      if (id === "sd" && (o.values || Array.isArray(o.value))) {
        decimal = !decimal;
        render();
        return true;
      }
      if (id === "equals") {
        back();
        return true;
      }
      return false;
    };
  });
}

// Authentic Casio Table Mode Live Spreadsheet-style Viewer (Pages 37 & 39)
function editableTable(fns, initial, step, limit, opts = {}) {
  const xs = [...initial];
  const mount = (p, back) => {
    dialog.dataset.panel = "sheet";
    let row = 0,
      col = 0,
      top = 0;
    let editing = false,
      draft = "",
      draftCaret = 0;
    const cols = ["x", "f(x)", ...(fns.length === 2 ? ["g(x)"] : [])];

    function evalFn(fn, xVal) {
      try {
        return Calc.evaluate(fn, { ...ctx(), vars: { ...ctx().vars, x: xVal } });
      } catch {
        return "ERROR";
      }
    }

    function commitDraft() {
      if (!editing) return;
      const raw = draft.trim();
      if (raw !== "") {
        const xVal = Calc.real(Calc.evaluate(raw, ctx()));
        xs[row] = xVal;
        row = Math.min(limit - 1, row + 1);
      }
      editing = false;
      draft = "";
      draftCaret = 0;
    }

    function render() {
      const totalRows = Math.min(limit, xs.length + 1);
      if (row >= totalRows) row = totalRows - 1;
      if (row < top) top = row;
      if (row >= top + 4) top = row - 3;
      p.replaceChildren();
      const tbl = el("table", p, "", "sheet-grid");
      const hr = el("tr", tbl);
      el("th", hr, "");
      cols.forEach((h) => el("th", hr, h));
      let activeDisplay = "";
      for (let i = top; i < Math.min(totalRows, top + 4); i++) {
        const tr = el("tr", tbl);
        el("th", tr, String(i + 1));
        const hasX = i < xs.length;
        const rowVals = hasX
          ? [xs[i], ...fns.map((fn) => evalFn(fn, xs[i]))]
          : ["", ...fns.map(() => "")];
        rowVals.forEach((val, j) => {
          const td = el("td", tr);
          const txt =
            val === "" ? "" : typeof val === "number" ? fmt(val) : String(val);
          const b = btn(
            td,
            txt,
            () => {
              commitDraft();
              row = i;
              col = j;
              render();
            },
            "cell",
          );
          if (i === row && j === col) {
            b.setAttribute("aria-current", "true");
            activeDisplay = txt;
          }
        });
      }
      const line = el("div", p, "", "sheet-line");
      if (editing) {
        el("span", line, "");
        const draftEl = el("span", line, "", "sheet-draft");
        if (typeof typeset === "function") {
          draftEl.append(
            typeset(draft, 10, {
              showCaret: true,
              caretStart: draftCaret,
              caretEnd: draftCaret + Number(draft[draftCaret] === "□"),
            }),
          );
        } else {
          draftEl.textContent = draft + "|";
        }
      } else {
        el("span", line, "");
        el("span", line, activeDisplay);
      }
    }

    Screen.handler = (id, mod, _t, origRawId) => {
      if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
        return false;
      if (id === "optn" && mod === "shift") {
        const tableCsv = [
          cols.join(","),
          ...xs.map((x) =>
            [x, ...fns.map((fn) => evalFn(fn, x))].join(","),
          ),
        ].join("\n");
        qr(tableCsv);
        return true;
      }
      if (id === "ac") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (opts.onAc) {
          opts.onAc();
        } else back();
        return true;
      }
      if (["up", "down", "left", "right"].includes(id)) {
        if (editing) {
          const d = { draft, caret: draftCaret };
          if (Screen.draftMove(d, id)) {
            draftCaret = d.caret;
            render();
            return true;
          }
          if (draft.includes("□")) return true;
        }
        commitDraft();
        const totalRows = Math.min(limit, xs.length + 1);
        if (id === "up") row = Math.max(0, row - 1);
        if (id === "down") row = Math.min(totalRows - 1, row + 1);
        if (id === "left") col = Math.max(0, col - 1);
        if (id === "right") col = Math.min(cols.length - 1, col + 1);
        render();
        return true;
      }
      if (!editing && col === 0 && (id === "plus" || id === "minus")) {
        const prev = xs[Math.max(0, row - 1)] ?? 0;
        xs[row] = prev + (id === "plus" ? step : -step);
        row = Math.min(limit - 1, row + 1);
        render();
        return true;
      }
      if (id === "equals") {
        if (editing) {
          commitDraft();
          render();
        } else if (col === 0) {
          editing = true;
          draft = row < xs.length ? String(xs[row]) : "";
          draftCaret = draft.length;
          render();
        }
        return true;
      }
      if (id === "del") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          Screen.draftDelete(d);
          draft = d.draft;
          draftCaret = d.caret;
          render();
        } else if (row < xs.length) {
          xs.splice(row, 1);
          render();
        }
        return true;
      }
      if (col === 0) {
        if (id === "frac" && !mod) {
          if (!editing) {
            editing = true;
            draft = "";
            draftCaret = 0;
          }
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, "/", true);
          draft = d.draft;
          draftCaret = d.caret;
          render();
          return true;
        }
        const tok = Screen.resolveToken(origRawId, id, mod);
        if (tok !== null) {
          if (!editing) {
            editing = true;
            draft = "";
            draftCaret = 0;
          }
          const d = { draft, caret: draftCaret };
          Screen.draftInsert(d, tok, false);
          draft = d.draft;
          draftCaret = d.caret;
          render();
          return true;
        }
      }
      return true;
    };
    render();
  };
  if (opts.overlay) Screen.overlay("Table", mount, "sheet");
  else mount(openPanel("Table"), () => close());
}

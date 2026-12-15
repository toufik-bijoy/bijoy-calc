// Authentic Casio Natural Textbook Display renderer for live editing (with inline blinking caret) & exact answers.
(() => {
  const DISPLAY_SYMBOLS = {
    pi: "π",
    "qₑ": "e",
    "F₀": "F",
    kB: "k",
    "t₀": "t",
    RK90: "RK-90",
    KJ90: "KJ-90",
    Μ: "M",
    Ε: "E",
  };

  const INV_TRIG = {
    asin: "sin",
    acos: "cos",
    atan: "tan",
    asinh: "sinh",
    acosh: "cosh",
    atanh: "tanh",
  };

  function span(cls, text = "") {
    const e = document.createElement("span");
    if (cls) e.className = cls;
    if (text !== "") e.textContent = text;
    return e;
  }

  function makeRadicalSVG() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "c-rad-svg");
    svg.setAttribute("viewBox", "0 0 11 22");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    const poly = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polyline",
    );
    poly.setAttribute("points", "0.5,12.5 3.1,11.2 5.6,20.5 10.6,0.9");
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", "currentColor");
    poly.setAttribute("stroke-width", "1.65");
    poly.setAttribute("stroke-linecap", "square");
    poly.setAttribute("stroke-linejoin", "miter");
    svg.append(poly);
    return svg;
  }

  function makeIntegralSVG() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "c-int-svg");
    svg.setAttribute("viewBox", "0 0 12 34");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute(
      "d",
      "M10.2 3.2C9.4 1.5 7.2 1.6 6.8 4.4L5.2 29.6C4.8 32.4 2.6 32.5 1.8 30.8",
    );
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.65");
    p.setAttribute("stroke-linecap", "round");
    svg.append(p);
    return svg;
  }

  function makeBigOpSVG(isProd) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "c-sum-svg");
    svg.setAttribute("viewBox", "0 0 18 22");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    if (isProd) {
      p.setAttribute(
        "d",
        "M2 2H16V4.1H13.4V18.5H15.4V20H10.2V18.5H11.5V4.1H6.5V18.5H7.8V20H2.6V18.5H4.6V4.1H2Z",
      );
      p.setAttribute("fill", "currentColor");
    } else {
      p.setAttribute(
        "d",
        "M16.2 2V5.4H14.4V3.9H5.0L10.8 11L5.0 18.1H14.4V16.6H16.2V20H1.8V18.5L8.2 11L1.8 3.5V2Z",
      );
      p.setAttribute("fill", "currentColor");
    }
    svg.append(p);
    return svg;
  }

  const TEMPLATE_ARITY = {
    root: 2,
    log: 2,
    diff: 2,
    sum: 3,
    prod: 3,
    integral: 3,
    mixed: 3,
  };

  function identifierEnd(src, start, limit) {
    let end = start + 1;
    while (end < limit && /[A-Za-z0-9_₀-₉ₑₚₙμ∞#]/.test(src[end])) end++;
    if (end < limit && (src[end] === "(" || src[end] === "⟪")) {
      const call = Calc.splitImplicitCall(src.slice(start, end).replaceAll("π", "pi"));
      if (call) return end - call.name.length;
    }
    return end;
  }

  function findMatchingClose(src, openIdx, limit) {
    const openCh = src[openIdx];
    const closeCh = openCh === "⟪" ? "⟫" : ")";
    let depth = 0;
    for (let i = openIdx; i < limit; i++) {
      const ch = src[i];
      if (openCh === "(" && ch === "⟪") {
        i = findMatchingClose(src, i, limit);
        if (i < 0) return -1;
      } else if (openCh === "(" && ch === "⟫") return -1;
      else if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function splitTopLevelArgs(src, start, end, expectedCount = 0) {
    const args = [];
    let cur = start,
      pDepth = 0,
      tDepth = 0;
    for (let i = start; i < end; i++) {
      const ch = src[i];
      if (ch === "⟪") tDepth++;
      else if (ch === "⟫") tDepth = Math.max(0, tDepth - 1);
      else if (tDepth > 0) continue;
      else if (ch === "(") pDepth++;
      else if (ch === ")") pDepth = Math.max(0, pDepth - 1);
      else if (ch === "," && pDepth === 0 && tDepth === 0) {
        args.push([cur, i]);
        cur = i + 1;
      }
    }
    args.push([cur, end]);
    if (expectedCount > 1 && args.length < expectedCount) {
      const rtl = [];
      let rP = 0,
        rT = 0;
      for (let i = end - 1; i >= start && rtl.length < expectedCount - 1; i--) {
        const ch = src[i];
        if (ch === "⟫") rT++;
        else if (ch === "⟪") rT = Math.max(0, rT - 1);
        else if (rT > 0) continue;
        else if (ch === ")") rP++;
        else if (ch === "(") rP = Math.max(0, rP - 1);
        else if (ch === "," && rT === 0 && rP === 0) rtl.push(i);
      }
      if (rtl.length > 0) {
        rtl.reverse();
        const out = [];
        let prev = start;
        for (const idx of rtl) {
          out.push([prev, idx]);
          prev = idx + 1;
        }
        out.push([prev, end]);
        return out;
      }
    }
    return args;
  }

  function isSimpleWrapped(src, start, end) {
    if (end - start < 2) return false;
    const isP = src[start] === "(" && src[end - 1] === ")";
    const isT = src[start] === "⟪" && src[end - 1] === "⟫";
    if (!isP && !isT) return false;
    return findMatchingClose(src, start, end) === end - 1;
  }

  function buildCaret(overwriteMode) {
    const caret = span(overwriteMode ? "lcd-caret overwrite" : "lcd-caret");
    caret.append(span("c-caret-bar"));
    return caret;
  }

  /**
   * Render live Casio Natural Textbook expression with inline blinking cursor bar & interactive slots.
   * Works even on incomplete expressions while typing — never falls back to raw `sqrt(` text!
   */
  function renderCasioExpr(source, opts = {}) {
    const src = String(source ?? "");
    const showCaret = Boolean(opts.showCaret);
    const overwriteMode = Boolean(opts.overwrite);
    const caretStart = opts.caretStart ?? src.length;
    const caretEnd = opts.caretEnd ?? caretStart;
    const collapsed = caretStart === caretEnd;
    const slotSelected =
      !collapsed && caretEnd === caretStart + 1 && src[caretStart] === "□";
    const showBarCaret = collapsed || !slotSelected;
    let caretPlaced = false;

    function maybeCaret(container, pos) {
      if (!caretPlaced && showCaret && showBarCaret && pos === caretStart) {
        caretPlaced = true;
        container.append(buildCaret(overwriteMode));
      }
    }

    function consumeSimpleAtom(pos, limit) {
      let cur = pos;
      if (cur < limit && (src[cur] === "−" || src[cur] === "-")) cur++;
      if (cur >= limit) return pos;
      if (src[cur] === "(" || src[cur] === "⟪") {
        const cIdx = findMatchingClose(src, cur, limit);
        return cIdx >= 0 ? cIdx + 1 : limit;
      }
      const numM = /^\d+(?:\.\d+)?/.exec(src.slice(cur, limit));
      if (numM) return cur + numM[0].length;
      if (src[cur] === "□" || src[cur] === "π") return cur + 1;
      if (/[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ω]/.test(src[cur])) {
        cur = identifierEnd(src, cur, limit);
        if (cur < limit && (src[cur] === "(" || src[cur] === "⟪")) {
          const cIdx = findMatchingClose(src, cur, limit);
          return cIdx >= 0 ? cIdx + 1 : limit;
        }
        return cur;
      }
      return pos;
    }

    function renderSlot(pos, forceActive = false) {
      const active =
        !caretPlaced &&
        showCaret &&
        (forceActive ||
          (!collapsed && caretStart <= pos && caretEnd >= pos + 1) ||
          (collapsed && caretStart === pos));
      const box = span("c-slot" + (active ? " active" : ""));
      box.dataset.pos = String(pos);
      box.dataset.end = String(pos + 1);
      if (active) {
        caretPlaced = true;
        box.append(span("c-slot-bar"));
      }
      return box;
    }

    function renderTextAtom(text, start, end, extraCls = "") {
      const el = span(extraCls || "c-tok", text);
      el.dataset.pos = String(start);
      el.dataset.end = String(end);
      if (showCaret && showBarCaret && start < caretStart && caretStart < end && text.length === end - start) {
        const offset = caretStart - start;
        el.textContent = text.slice(0, offset);
        maybeCaret(el, caretStart);
        el.append(text.slice(offset));
      }
      return el;
    }

    function parenthesize(body, { open, close, closed = true } = {}) {
      const wrap = span("c-paren-wrap");
      const paren = (text, pos) =>
        pos === undefined
          ? span("c-paren", text)
          : renderTextAtom(text, pos, pos + 1, "c-paren");
      wrap.append(paren("(", open), body);
      if (closed) wrap.append(paren(")", close));
      return wrap;
    }

    // Parse a sequence of factors/terms inside [start, end) into an array of rendered unit nodes
    // so binary `/` and `^` can smoothly bind to their left and right visual units.
    function renderRange(start, end, wrapInto = null, allowEndCaret = true) {
      const out = wrapInto || span("c-seq");
      const items = []; // { node, start, end, kind }
      let i = start;

      function pushCaretItem(pos) {
        if (!caretPlaced && showCaret && showBarCaret && pos === caretStart) {
          caretPlaced = true;
          items.push({
            node: buildCaret(overwriteMode),
            start: pos,
            end: pos,
            kind: "caret",
          });
        }
      }

      while (i < end) {
        const ch = src[i];
        if (ch !== "□") pushCaretItem(i);

        // Skip space around infix operators like " nCr " while preserving caret
        if (ch === " ") {
          // Check " nCr ", " nPr ", " and ", " or ", " xor ", " xnor "
          const wordMatch = /^ (nCr|nPr|and|or|xor|xnor) /.exec(
            src.slice(i, end),
          );
          if (wordMatch) {
            const w = wordMatch[1];
            const wEnd = i + wordMatch[0].length;
            const sym =
              w === "nCr"
                ? "C"
                : w === "nPr"
                  ? "P"
                  : " " + w + " ";
            const cls =
              w === "nCr" || w === "nPr" ? "c-op c-comb" : "c-op c-word";
            items.push({
              node: renderTextAtom(sym, i, wEnd, cls),
              start: i,
              end: wEnd,
              kind: "op",
            });
            i = wEnd;
            continue;
          }
          i++;
          continue;
        }

        // Empty slot placeholder □
        if (ch === "□") {
          const slotNode = renderSlot(i);
          items.push({ node: slotNode, start: i, end: i + 1, kind: "atom" });
          i++;
          continue;
        }

        // Inline scientific ×10ˣ operator ⏨ (small baseline ×10, normal digits after — matches real fx-991EX!)
        if (ch === "⏨") {
          items.push({
            node: renderTextAtom("×10", i, i + 1, "c-sci-ten"),
            start: i,
            end: i + 1,
            kind: "op",
          });
          i++;
          continue;
        }

        // Special scientific prefix ×10^
        if (src.startsWith("×10^", i)) {
          const baseNode = renderTextAtom("×10", i, i + 4, "c-sci-ten");
          items.push({ node: baseNode, start: i, end: i + 3, kind: "atom" });
          // Let the `^` handler pick up i+3 as exponent!
          i += 3;
          continue;
        }

        // Postfix display overrides ▸r∠θ, ▸a+bi, ▸t, or unit conversions X▸Y
        if (ch === "▸") {
          const tail = src.slice(i, end);
          const ov = /^(▸r∠θ|▸a\+bi|▸t)/.exec(tail);
          if (ov) {
            const tEnd = i + ov[0].length;
            items.push({
              node: renderTextAtom(ov[0], i, tEnd, "c-tag"),
              start: i,
              end: tEnd,
              kind: "atom",
            });
            i = tEnd;
            continue;
          }
          items.push({
            node: renderTextAtom("▸", i, i + 1, "c-op"),
            start: i,
            end: i + 1,
            kind: "op",
          });
          i++;
          continue;
        }

        // Power operator ^
        if (ch === "^") {
          const expStart = i + 1;
          let expEnd = expStart;
          let innerStart = expStart,
            innerEnd = expStart;
          const isExpGrouped =
            expStart < end && (src[expStart] === "(" || src[expStart] === "⟪");
          if (isExpGrouped) {
            const closeIdx = findMatchingClose(src, expStart, end);
            if (closeIdx >= 0) {
              innerStart = expStart + 1;
              innerEnd = closeIdx;
              expEnd = closeIdx + 1;
            } else {
              innerStart = expStart + 1;
              innerEnd = end;
              expEnd = end;
            }
          } else {
            // Single exponent atom (e.g. ^2, ^3, ^-1, ^x, ^Ans, ^sqrt(9), ^□), right-associative for chains like 2^3^2!
            let cur = expStart;
            while (cur < end) {
              const nextCur = consumeSimpleAtom(cur, end);
              if (nextCur <= cur) break;
              cur = nextCur;
              if (cur < end && src[cur] === "^") {
                cur++;
                continue;
              }
              break;
            }
            innerEnd = cur;
            expEnd = cur;
          }

          // Pop previous non-caret atom as base if available
          let trailingCarets = [];
          while (items.length && items.at(-1).kind === "caret") {
            trailingCarets.unshift(items.pop());
          }
          const baseItem =
            items.length && items.at(-1).kind === "atom" ? items.pop() : null;

          const wrap = span("c-sup-wrap");
          if (baseItem) wrap.append(baseItem.node);
          for (const c of trailingCarets) wrap.append(c.node);

          const hasParenExp = isExpGrouped;
          const sup = span("c-sup");
          sup.dataset.pos = String(innerStart);
          sup.dataset.end = String(innerEnd);
          const atExpOpen = hasParenExp && collapsed && caretStart === expStart;
          if (innerStart === innerEnd) {
            maybeCaret(sup, innerStart);
            if (atExpOpen) maybeCaret(sup, expStart);
          } else {
            if (atExpOpen && src[innerStart] === "□") {
              sup.append(renderSlot(innerStart, true));
              if (innerStart + 1 < innerEnd)
                renderRange(innerStart + 1, innerEnd, sup, hasParenExp);
            } else {
              if (atExpOpen) maybeCaret(sup, expStart);
              renderRange(innerStart, innerEnd, sup, hasParenExp);
            }
          }
          wrap.append(sup);
          wrap.dataset.pos = String(baseItem ? baseItem.start : i);
          wrap.dataset.end = String(expEnd);

          items.push({
            node: wrap,
            start: baseItem ? baseItem.start : i,
            end: expEnd,
            kind: "atom",
          });
          i = expEnd;
          continue;
        }

        // Fraction operator /
        if (ch === "/") {
          const denStart = i + 1;
          let denEnd = denStart;
          let dInnerStart = denStart,
            dInnerEnd = denStart;
          const isDenGrouped =
            denStart < end && (src[denStart] === "(" || src[denStart] === "⟪");
          if (isDenGrouped) {
            const closeIdx = findMatchingClose(src, denStart, end);
            if (closeIdx >= 0) {
              dInnerStart = denStart + 1;
              dInnerEnd = closeIdx;
              denEnd = closeIdx + 1;
            } else {
              dInnerStart = denStart + 1;
              dInnerEnd = end;
              denEnd = end;
            }
          } else {
            // Grab next atomic denominator (digits, ident, balanced/unclosed function call, Unicode constant, slot)
            const nextDen = consumeSimpleAtom(denStart, end);
            if (nextDen > denStart) {
              dInnerEnd = nextDen;
              denEnd = dInnerEnd;
            }
          }

          // Pop previous atom(s) forming the numerator (keep trailing caret & contiguous numeric digits)
          const hasCls = (node, cls) =>
            node?.classList
              ? node.classList.contains(cls)
              : String(node?.className || "").split(/\s+/).includes(cls);
          const numParts = [];
          while (items.length && items.at(-1).kind === "caret") {
            numParts.unshift(items.pop());
          }
          if (items.length && items.at(-1).kind === "atom") {
            const firstNum = items.pop();
            numParts.unshift(firstNum);
            const firstNode = firstNum.node;
            const firstChild = firstNode?.firstElementChild || firstNode?.children?.[0];
            const startsWithDigit =
              hasCls(firstNode, "c-num-ch") ||
              (hasCls(firstNode, "c-sup-wrap") && hasCls(firstChild, "c-num-ch"));
            if (startsWithDigit) {
              while (items.length) {
                const peek = items.at(-1);
                if (peek.kind === "atom" && hasCls(peek.node, "c-num-ch")) {
                  numParts.unshift(items.pop());
                } else if (
                  peek.kind === "caret" &&
                  items.length >= 2 &&
                  items.at(-2).kind === "atom" &&
                  hasCls(items.at(-2).node, "c-num-ch")
                ) {
                  numParts.unshift(items.pop());
                } else {
                  break;
                }
              }
            }
          }

          const frac = span("c-frac");
          const numEl = span("c-num");
          // Structural paren group `(a+b)/(c)` or `⟪a+b⟫/⟪c⟫` was already unwrapped by `unwrapBase` when rendered;
          // reuse its DOM node directly so any caret already placed inside the numerator is preserved!
          for (const p of numParts) numEl.append(p.node);
          const hasParenDen = isDenGrouped;
          const denEl = span("c-den");
          denEl.dataset.pos = String(dInnerStart);
          denEl.dataset.end = String(dInnerEnd);
          const atDenOpen = hasParenDen && collapsed && caretStart === denStart;
          if (dInnerStart === dInnerEnd) {
            maybeCaret(denEl, dInnerStart);
            if (atDenOpen) maybeCaret(denEl, denStart);
          } else {
            if (atDenOpen && src[dInnerStart] === "□") {
              denEl.append(renderSlot(dInnerStart, true));
              if (dInnerStart + 1 < dInnerEnd)
                renderRange(dInnerStart + 1, dInnerEnd, denEl, hasParenDen);
            } else {
              if (atDenOpen) maybeCaret(denEl, denStart);
              renderRange(dInnerStart, dInnerEnd, denEl, hasParenDen);
            }
          }
          frac.append(numEl, denEl);
          const fracStart = numParts.length ? numParts[0].start : i;
          frac.dataset.pos = String(fracStart);
          frac.dataset.end = String(denEnd);
          items.push({ node: frac, start: fracStart, end: denEnd, kind: "atom" });
          i = denEnd;
          continue;
        }

        // Invisible structural container ⟪...⟫ or user parenthesized expression (...)
        if (ch === "(" || ch === "⟪") {
          const isStruct = ch === "⟪";
          const closeIdx = findMatchingClose(src, i, end);
          const innerStart = i + 1;
          const innerEnd = closeIdx >= 0 ? closeIdx : end;
          const groupEnd = closeIdx >= 0 ? closeIdx + 1 : end;

          const grp = span("c-group");
          grp.dataset.pos = String(i);
          grp.dataset.end = String(groupEnd);
          // Keep explicit power-base parentheses. Legacy (numerator)/(denominator) uses them as delimiters.
          if (isStruct || (closeIdx >= 0 && src[groupEnd] === "/")) {
            renderRange(innerStart, innerEnd, grp);
          } else {
            grp.append(parenthesize(renderRange(innerStart, innerEnd), {
              open: i,
              close: closeIdx,
              closed: closeIdx >= 0,
            }));
          }
          items.push({
            node: grp,
            start: i,
            end: groupEnd,
            kind: "atom",
          });
          i = groupEnd;
          continue;
        }

        // Function calls & identifiers (sqrt, cbrt, root, integral, diff, sum, prod, mixed, log, abs, sin, pi, Ans, Ran#, etc.)
        if (/[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ω]/.test(ch)) {
          let j = identifierEnd(src, i, end);
          // Keep the imaginary unit separate from subsequent input, including an opening parenthesis.
          const isImaginary =
            ch === "i" && !/^(?:identity|im|in|int|intg|integral|inv)$/.test(src.slice(i, j));
          if (isImaginary) j = i + 1;
          const name = src.slice(i, j);

          // Function call: name(...) or name⟪...⟫
          if (!isImaginary && j < end && (src[j] === "(" || src[j] === "⟪")) {
            const closeIdx = findMatchingClose(src, j, end);
            const innerStart = j + 1;
            const innerEnd = closeIdx >= 0 ? closeIdx : end;
            const callEnd = closeIdx >= 0 ? closeIdx + 1 : end;
            const expectedArity = TEMPLATE_ARITY[name] || 0;
            const args = splitTopLevelArgs(
              src,
              innerStart,
              innerEnd,
              expectedArity,
            );
            if (expectedArity > 0 && args.length > expectedArity) {
              args[expectedArity - 1] = [args[expectedArity - 1][0], innerEnd];
              args.length = expectedArity;
            }
            const isTemplateFn =
              name === "sqrt" ||
              name === "cbrt" ||
              (name === "root" && args.length >= 2) ||
              (name === "mixed" && args.length >= 3) ||
              name === "integral" ||
              name === "sum" ||
              name === "prod" ||
              name === "diff" ||
              (name === "log" && args.length >= 2) ||
              name === "abs" ||
              name === "Abs";
            if (isTemplateFn && showCaret && !caretPlaced && showBarCaret && caretStart > i && caretStart <= j) {
              pushCaretItem(caretStart);
            }

            // 1. Square root: sqrt(x)
            if (name === "sqrt") {
              const box = span("c-sqrt");
              box.dataset.pos = String(i);
              box.dataset.end = String(callEnd);
              box.append(makeRadicalSVG());
              const body = span("c-sqrt-body");
              body.dataset.pos = String(innerStart);
              body.dataset.end = String(innerEnd);
              renderRange(innerStart, innerEnd, body);
              box.append(body);
              items.push({ node: box, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 2. Cube root: cbrt(x)
            if (name === "cbrt") {
              const box = span("c-mroot");
              box.dataset.pos = String(i);
              box.dataset.end = String(callEnd);
              box.append(span("c-root-idx", "3"));
              const rad = span("c-sqrt");
              rad.append(makeRadicalSVG());
              const body = span("c-sqrt-body");
              renderRange(innerStart, innerEnd, body);
              rad.append(body);
              box.append(rad);
              items.push({ node: box, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 3. Nth root: root(n, x)
            if (name === "root" && args.length >= 2) {
              const box = span("c-mroot");
              box.dataset.pos = String(i);
              box.dataset.end = String(callEnd);
              const idxEl = span("c-root-idx");
              renderRange(args[0][0], args[0][1], idxEl);
              const rad = span("c-sqrt");
              rad.append(makeRadicalSVG());
              const body = span("c-sqrt-body");
              renderRange(args[1][0], args[1][1], body);
              rad.append(body);
              box.append(idxEl, rad);
              items.push({ node: box, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 4. Mixed fraction: mixed(w, n, d)
            if (name === "mixed" && args.length >= 3) {
              const wrap = span("c-mixed");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              const wEl = span("c-mixed-w");
              renderRange(args[0][0], args[0][1], wEl);
              const frac = span("c-frac");
              const numEl = span("c-num");
              renderRange(args[1][0], args[1][1], numEl);
              const denEl = span("c-den");
              renderRange(args[2][0], args[2][1], denEl);
              frac.append(numEl, denEl);
              wrap.append(wEl, frac);
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 5. Definite integral: integral(body, low, high)
            if (name === "integral") {
              const wrap = span("c-bigop-wrap c-integral");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              const opBox = span("c-bigop");
              opBox.append(makeIntegralSVG());
              const lims = span("c-limits");
              const hi = span("c-lim-hi");
              if (args[2]) renderRange(args[2][0], args[2][1], hi);
              const lo = span("c-lim-lo");
              if (args[1]) renderRange(args[1][0], args[1][1], lo);
              lims.append(hi, lo);
              opBox.append(lims);
              wrap.append(opBox);
              const bodyEl = span("c-bigop-body");
              if (args[0]) renderRange(args[0][0], args[0][1], bodyEl);
              const dxEl = span("c-dx");
              dxEl.append(span("c-d-upright", "d"), span("c-var", "x"));
              wrap.append(bodyEl, dxEl);
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 6. Summation / Product: sum(body, low, high) / prod(body, low, high)
            // Authentic fx-991EX/ES PLUS layout: upper limit directly ABOVE Σ, lower limit directly BELOW Σ!
            if (name === "sum" || name === "prod") {
              const wrap = span("c-bigop-wrap c-sum-wrap");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              const opBox = span("c-bigop c-sum-stack");
              const hi = span("c-lim-hi");
              if (args[2]) renderRange(args[2][0], args[2][1], hi);
              const lo = span("c-lim-lo");
              lo.append(span("c-var", "x"), span("c-op c-tight", "="));
              if (args[1]) renderRange(args[1][0], args[1][1], lo);
              opBox.append(hi, makeBigOpSVG(name === "prod"), lo);
              wrap.append(opBox);
              const bodyEl = span("c-bigop-body");
              bodyEl.append(parenthesize(args[0] ? renderRange(...args[0]) : span("c-seq")));
              wrap.append(bodyEl);
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 7. Derivative: diff(body, at)
            if (name === "diff") {
              const wrap = span("c-diff-wrap");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              const frac = span("c-frac c-diff-frac");
              const numD = span("c-num");
              numD.append(span("c-d-upright", "d"));
              const denDx = span("c-den");
              denDx.append(span("c-d-upright", "d"), span("c-var", "x"));
              frac.append(numD, denDx);
              wrap.append(frac, parenthesize(args[0] ? renderRange(...args[0]) : span("c-seq")));
              const bar = span("c-eval-bar");
              bar.append(span("c-eval-pipe", "|"));
              const sub = span("c-sub");
              sub.append(span("c-var", "x"), span("c-op c-tight", "="));
              if (args[1]) renderRange(args[1][0], args[1][1], sub);
              bar.append(sub);
              wrap.append(bar);
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 8. Logarithm with base: log(base, val)
            if (name === "log" && args.length >= 2) {
              const wrap = span("c-sub-wrap");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              wrap.append(span("c-fn", "log"));
              const sub = span("c-sub");
              renderRange(args[0][0], args[0][1], sub);
              const body = renderRange(...args[1]);
              wrap.append(sub, parenthesize(body, { closed: closeIdx >= 0 }));
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 9. Absolute value: abs(x) / Abs(x)
            if (name === "abs" || name === "Abs") {
              const wrap = span("c-abs");
              wrap.dataset.pos = String(i);
              wrap.dataset.end = String(callEnd);
              wrap.append(span("c-abs-bar", "|"));
              renderRange(innerStart, innerEnd, wrap);
              if (closeIdx >= 0) wrap.append(span("c-abs-bar", "|"));
              items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
              i = callEnd;
              continue;
            }

            // 10. Standard & inverse functions: sin(x), sin⁻¹(x), ln(x), Pol(x,y), etc.
            const wrap = span("c-call");
            wrap.dataset.pos = String(i);
            wrap.dataset.end = String(callEnd);
            if (INV_TRIG[name]) {
              const fnSup = span("c-sup-wrap");
              fnSup.append(
                span("c-fn", INV_TRIG[name]),
                span("c-sup c-inv", "−1"),
              );
              wrap.append(fnSup);
            } else {
              wrap.append(renderTextAtom(name, i, j, "c-fn"));
            }
            maybeCaret(wrap, j);
            wrap.append(parenthesize(renderRange(innerStart, innerEnd), {
              open: j,
              close: closeIdx,
              closed: closeIdx >= 0,
            }));
            items.push({ node: wrap, start: i, end: callEnd, kind: "atom" });
            i = callEnd;
            continue;
          }

          // Standalone identifier / constant / variable (pi, Ans, x, y, A-F, M, Ran#, MatA, etc.)
          // On real Casio fx-991EX: lowercase single letters (x, y, z, i, e) are italic; uppercase (A-F, M) are upright!
          const label = DISPLAY_SYMBOLS[name] || name;
          const isVar = label.length === 1 && /[a-z]/.test(label);
          items.push({
            node: renderTextAtom(
              label,
              i,
              j,
              isVar ? "c-var" : "c-ident",
            ),
            start: i,
            end: j,
            kind: "atom",
          });
          i = j;
          continue;
        }

        // Numbers (group digits + decimal point into crisp spans, but per-char data-pos for exact caret!)
        if (/\d/.test(ch) || ch === ".") {
          items.push({
            node: renderTextAtom(ch, i, i + 1, "c-num-ch"),
            start: i,
            end: i + 1,
            kind: "atom",
          });
          i++;
          continue;
        }

        // Operators & punctuation
        if (ch === "+" || ch === "-" || ch === "−" || ch === "*" || ch === "×" || ch === "÷" || ch === "=" || ch === "∠" || ch === "•") {
          const disp = ch === "*" ? "×" : ch === "-" ? "−" : ch;
          items.push({
            node: renderTextAtom(disp, i, i + 1, "c-op"),
            start: i,
            end: i + 1,
            kind: "op",
          });
          i++;
          continue;
        }

        // Other characters (°, ʳ, ᵍ, !, %, ,, :, ), etc.)
        items.push({
          node: renderTextAtom(ch, i, i + 1, "c-tok"),
          start: i,
          end: i + 1,
          kind: "atom",
        });
        i++;
      }

      if (allowEndCaret) pushCaretItem(end);
      for (const it of items) out.append(it.node);
      return out;
    }

    const root = span("c-math");
    if (!src.length) {
      if (showCaret) root.append(buildCaret(overwriteMode));
      return root;
    }
    if (opts.flat) {
      for (let i = 0; i < src.length; i++) {
        maybeCaret(root, i);
        const ch = src[i];
        if (ch === "⏨") root.append(renderTextAtom("×10", i, i + 1, "c-sci-ten"));
        else root.append(renderTextAtom(ch === "-" ? "−" : ch, i, i + 1, "c-tok"));
      }
      maybeCaret(root, src.length);
      if (showCaret && !caretPlaced) {
        caretPlaced = true;
        root.append(buildCaret(overwriteMode));
      }
      return root;
    }
    renderRange(0, src.length, root);
    if (showCaret && !caretPlaced) {
      caretPlaced = true;
      root.append(buildCaret(overwriteMode));
    }
    return root;
  }

  function makeSciSpan(mantissa, expStr) {
    const unit = span("c-sci-unit");
    unit.append(
      span("c-sci-ten", "×10"),
      span("c-sup c-sci-exp", expStr.replace(/^\+/, "").replace("-", "−")),
    );
    const seq = span("c-seq c-sci-seq");
    seq.append(span("c-num-ch", mantissa.replace("-", "−")), unit);
    return seq;
  }

  // =========================================================================
  // CRISP CASIO NATURAL TEXTBOOK ANSWER RENDERER (MATCHES REAL fx-991EX/CW/ES+)
  // =========================================================================

  function typesetAnswer(text, isMathO = true) {
    if (!text || typeof text !== "string") return null;
    const s = text.trim();
    // Plain number with no special notation -> keep ultra-crisp LCD monospace text
    if (/^[−-]?\d[\d ]*(?:[.,]\d+)?$/.test(s)) return null;

    // Scientific / Engineering notation: 2.5e9, -1.23e-5, 6646.155754×10^6
    const sci = /^([−-]?[\d ]+(?:[.,]\d+)?)(?:\s*×10\^|e)([−+-]?\d+)$/.exec(s);
    if (sci) {
      const wrap = span("c-math c-ans c-sci-ans");
      wrap.append(makeSciSpan(sci[1], sci[2]));
      return wrap;
    }

    // Prime factorization: 2 × 3 × 13^2
    if (/^\d+(?:\^\d+)?(?:\s*×\s*\d+(?:\^\d+)?)*$/.test(s) && s.includes("^")) {
      const wrap = span("c-math c-ans");
      s.split(/\s*×\s*/).forEach((part, idx) => {
        if (idx) wrap.append(span("c-op", "×"));
        const [base, exp] = part.split("^");
        if (exp) {
          const sw = span("c-sup-wrap");
          sw.append(span("c-num-ch", base), span("c-sup", exp));
          wrap.append(sw);
        } else {
          wrap.append(span("c-num-ch", base));
        }
      });
      return wrap;
    }

    if (!isMathO) return null;

    function buildRad(numStr) {
      const box = span("c-sqrt");
      box.append(makeRadicalSVG());
      const body = span("c-sqrt-body", numStr);
      box.append(body);
      return box;
    }

    function buildFrac(numNode, denNode) {
      const f = span("c-frac");
      const n = span("c-num");
      n.append(numNode);
      const d = span("c-den");
      d.append(denNode);
      f.append(n, d);
      return f;
    }

    function renderAtom(atom) {
      atom = atom.trim();
      if (!atom) return span("");

      // Mixed fraction: -3 13/88
      const mix = /^([−-]?)(\d+)\s+(\d+)\/(\d+)$/.exec(atom);
      if (mix) {
        const w = span("c-mixed");
        if (mix[1]) w.append(span("c-op c-unary", "−"));
        w.append(
          span("c-num-ch", mix[2]),
          buildFrac(span("c-num-ch", mix[3]), span("c-num-ch", mix[4])),
        );
        return w;
      }

      // Fraction with pi: -11π/4 or π/3
      const piFrac = /^([−-]?)(\d*)π\/(\d+)$/.exec(atom);
      if (piFrac) {
        const w = span("c-seq");
        if (piFrac[1]) w.append(span("c-op c-unary", "−"));
        if (piFrac[2]) {
          w.append(
            buildFrac(
              span("c-num-ch", piFrac[2]),
              span("c-num-ch", piFrac[3]),
            ),
            span("c-ident", "π"),
          );
        } else {
          w.append(
            buildFrac(span("c-ident", "π"), span("c-num-ch", piFrac[3])),
          );
        }
        return w;
      }

      // Simple fraction: -277/88
      const frac = /^([−-]?)(\d+)\/(\d+)$/.exec(atom);
      if (frac) {
        const f = buildFrac(span("c-num-ch", frac[2]), span("c-num-ch", frac[3]));
        if (!frac[1]) return f;
        const w = span("c-seq");
        w.append(span("c-op c-unary", "−"), f);
        return w;
      }

      // Parenthesized radical fraction: (√6−√2)/4 or −(√6−√2)/4
      const parenFrac = /^([−-]?)\((.+)\)\/(\d+)$/.exec(atom);
      if (parenFrac) {
        const f = buildFrac(renderSum(parenFrac[2]), span("c-num-ch", parenFrac[3]));
        if (!parenFrac[1]) return f;
        const w = span("c-seq");
        w.append(span("c-op c-unary", "−"), f);
        return w;
      }

      // Radical fraction: -2√6/3 or √2/2
      const radFrac = /^([−-]?)(\d*)√(\d+)\/(\d+)$/.exec(atom);
      if (radFrac) {
        const top = span("c-seq");
        if (radFrac[2]) top.append(span("c-num-ch", radFrac[2]));
        top.append(buildRad(radFrac[3]));
        const f = buildFrac(top, span("c-num-ch", radFrac[4]));
        if (!radFrac[1]) return f;
        const w = span("c-seq");
        w.append(span("c-op c-unary", "−"), f);
        return w;
      }

      // Plain radical: -2√6 or √29
      const rad = /^([−-]?)(\d*)√(\d+)$/.exec(atom);
      if (rad) {
        const w = span("c-seq");
        if (rad[1]) w.append(span("c-op c-unary", "−"));
        if (rad[2]) w.append(span("c-num-ch", rad[2]));
        w.append(buildRad(rad[3]));
        return w;
      }

      // Pi multiple: -2π or π
      const piOnly = /^([−-]?)(\d*)π$/.exec(atom);
      if (piOnly) {
        const w = span("c-seq");
        if (piOnly[1]) w.append(span("c-op c-unary", "−"));
        if (piOnly[2]) w.append(span("c-num-ch", piOnly[2]));
        w.append(span("c-ident", "π"));
        return w;
      }

      // Scientific inside compound
      const eHit = /^([−-]?[\d ]+(?:[.,]\d+)?)(?:×10\^|e)([−+-]?\d+)$/.exec(atom);
      if (eHit) {
        return makeSciSpan(eHit[1], eHit[2]);
      }

      if (atom.startsWith("−") || atom.startsWith("-")) {
        const w = span("c-seq");
        w.append(span("c-op c-unary", "−"), span("c-num-ch", atom.slice(1)));
        return w;
      }
      return span("c-num-ch", atom);
    }

    function renderSum(exprStr) {
      const tokens = [];
      let cur = "",
        depth = 0;
      for (let i = 0; i < exprStr.length; i++) {
        const ch = exprStr[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        const prev = cur.trimEnd().slice(-1);
        if (
          depth === 0 &&
          i > 0 &&
          prev &&
          prev !== "(" &&
          prev !== "/" &&
          prev !== "e" &&
          prev !== "^" &&
          (ch === "+" || ch === "−" || ch === "-")
        ) {
          tokens.push({ term: cur.trim() });
          tokens.push({ op: ch === "-" ? "−" : ch });
          cur = "";
        } else cur += ch;
      }
      if (cur.trim()) tokens.push({ term: cur.trim() });

      const seq = span("c-seq");
      for (const tok of tokens) {
        if (tok.op) {
          seq.append(span("c-op c-tight", tok.op));
        } else {
          const hasI = tok.term.endsWith("i") && !/[a-z]i$/i.test(tok.term);
          if (hasI) {
            const coef = tok.term.slice(0, -1).trim();
            if (!coef) seq.append(span("c-var", "i"));
            else if (coef === "−" || coef === "-") {
              seq.append(span("c-op c-unary", "−"), span("c-var", "i"));
            } else {
              seq.append(renderAtom(coef), span("c-var", "i"));
            }
          } else {
            seq.append(renderAtom(tok.term));
          }
        }
      }
      return seq;
    }

    // Polar complex output: √29∠68.19859051 or 2∠π/6
    if (s.includes("∠")) {
      const [rPart, thPart] = s.split("∠").map((p) => p.trim());
      const wrap = span("c-math c-ans");
      wrap.append(
        renderSum(rPart),
        span("c-op c-tight", "∠"),
        renderSum(thPart),
      );
      return wrap;
    }

    // Exact math notation (/, √, π, or complex i)
    if (/[\/√π]/.test(s) || /(?:^|[\d√π)−+-])i$/.test(s)) {
      const wrap = span("c-math c-ans");
      wrap.append(renderSum(s));
      return wrap;
    }
    return null;
  }

  /**
   * Compact authentic Casio number node for RECALL screen (Image 14) and Matrix/Vector cells (Photo 7).
   * Formats large/tiny numbers with tiny baseline ×10 and crisp superscript (never raw "e13" or "...").
   */
  function renderCompactNumber(val, opts = {}) {
    const maxChars = opts.maxChars || 6;
    const sciDigits = opts.sciDigits || 1;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      const s = String(val ?? "");
      return typesetAnswer(s, false) || span("c-num-ch", s);
    }
    if (val === 0 || Object.is(val, -0)) return span("c-num-ch", "0");
    const neg = val < 0;
    const abs = Math.abs(val);
    if (abs < Math.pow(10, maxChars - (neg ? 1 : 0)) && abs >= 1e-3) {
      for (let sig = Math.min(10, maxChars); sig >= 2; sig--) {
        const plain = String(Number(val.toPrecision(sig))).replace("-", "−");
        if (!plain.includes("e") && plain.length <= maxChars) {
          return span("c-num-ch", plain);
        }
      }
    }
    const expStr = abs.toExponential(Math.max(0, sciDigits - 1));
    const [rawMant, rawExp] = expStr.split("e");
    const mant = rawMant.includes(".") ? rawMant.replace(/\.?0+$/, "") : rawMant;
    return makeSciSpan((neg ? "−" : "") + mant, rawExp);
  }

  /**
   * Stacked 2-line Complex Number renderer (Photo 12 LEFT):
   * Puts real part on line 1 and ±imag i on line 2, right-aligned so both parts are fully visible.
   */
  function renderStackedComplex(reText, imSign, imMagText, isMathO = true) {
    const wrap = span("c-cplx-stack");
    const top = span("c-cplx-line c-cplx-re");
    const reNode = typesetAnswer(reText, isMathO);
    if (reNode) top.append(reNode);
    else top.textContent = reText.replace("-", "−");

    const bot = span("c-cplx-line c-cplx-im");
    bot.append(span("c-op c-unary", imSign === "-" || imSign === "−" ? "−" : "+"));
    if (imMagText && imMagText !== "1") {
      const imNode = typesetAnswer(imMagText, isMathO);
      if (imNode) bot.append(imNode);
      else bot.append(span("c-num-ch", imMagText));
    }
    bot.append(span("c-var", "i"));
    wrap.append(top, bot);
    return wrap;
  }

  /**
   * Stacked 2-line Polar Complex renderer (`r` on line 1, `∠θ` on line 2) for S⇔D readability.
   */
  function renderStackedPolar(rText, angText, isMathO = true) {
    const wrap = span("c-cplx-stack");
    const top = span("c-cplx-line c-cplx-re");
    const rNode = typesetAnswer(rText, isMathO);
    if (rNode) top.append(rNode);
    else top.textContent = String(rText).replace("-", "−");

    const bot = span("c-cplx-line c-cplx-im");
    bot.append(span("c-op c-unary", "∠"));
    const aNode = typesetAnswer(angText, isMathO);
    if (aNode) bot.append(aNode);
    else bot.append(span("c-num-ch", String(angText).replace("-", "−")));
    wrap.append(top, bot);
    return wrap;
  }

  // =========================================================================
  // AUTHENTIC LATEX CONVERTER FOR REAL-LIFE SCANNABLE QR CODES (ITEM 16)
  // =========================================================================

  const LATEX_CONSTANTS = {
    pi: "\\pi",
    "π": "\\pi",
    "qₑ": "e",
    "F₀": "F",
    kB: "k",
    "t₀": "t",
    "c₀": "c_0",
    "ε₀": "\\varepsilon_0",
    "μ₀": "\\mu_0",
    "Z₀": "Z_0",
    "ℏ": "\\hbar",
    "ħ": "\\hbar",
    "ℓₚ": "\\ell_P",
    "tₚ": "t_P",
    "μN": "\\mu_N",
    "μB": "\\mu_B",
    "Φ₀": "\\Phi_0",
    "G₀": "G_0",
    "mₚ": "m_p",
    "mₙ": "m_n",
    "mₑ": "m_e",
    "mμ": "m_\\mu",
    "a₀": "a_0",
    "α": "\\alpha",
    "rₑ": "r_e",
    "λC": "\\lambda_C",
    "γₚ": "\\gamma_p",
    "λCp": "\\lambda_{Cp}",
    "λCn": "\\lambda_{Cn}",
    "R∞": "R_\\infty",
    "μₚ": "\\mu_p",
    "μₑ": "\\mu_e",
    "μₙ": "\\mu_n",
    "μμ": "\\mu_\\mu",
    "mτ": "m_\\tau",
    "c₁": "c_1",
    "c₂": "c_2",
    "σ": "\\sigma",
    RK90: "R_{K-90}",
    KJ90: "K_{J-90}",
    "Μ": "\\mathrm{M}",
    "Ε": "\\mathrm{E}",
  };

  const LATEX_FUNCS = new Set([
    "sin", "cos", "tan", "sinh", "cosh", "tanh", "ln", "log", "exp", "det", "gcd", "arg", "min", "max",
  ]);

  function exprToLatex(source) {
    const src = String(source ?? "").trim();
    if (!src) return "";

    function convertRange(start, end) {
      const units = []; // { tex, kind }
      let i = start;
      while (i < end) {
        const ch = src[i];
        if (ch === " ") {
          const wordMatch = /^ (nCr|nPr|and|or|xor|xnor) /.exec(src.slice(i, end));
          if (wordMatch) {
            const w = wordMatch[1];
            const tex =
              w === "nCr"
                ? "\\mathrm{C}"
                : w === "nPr"
                  ? "\\mathrm{P}"
                  : "\\ \\mathrm{" + w + "}\\ ";
            units.push({ tex, kind: "op" });
            i += wordMatch[0].length;
            continue;
          }
          i++;
          continue;
        }
        if (ch === "□") {
          units.push({ tex: "\\square", kind: "atom" });
          i++;
          continue;
        }
        if (ch === "⏨") {
          // Consume exponent term after ⏨: optional sign + digits/parens
          let j = i + 1;
          let expTex = "";
          if (j < end && (src[j] === "-" || src[j] === "−" || src[j] === "+")) {
            expTex += src[j] === "−" ? "-" : src[j];
            j++;
          }
          if (j < end && src[j] === "(") {
            const cIdx = findMatchingClose(src, j, end);
            const eEnd = cIdx >= 0 ? cIdx : end;
            expTex += convertRange(j + 1, eEnd);
            j = cIdx >= 0 ? cIdx + 1 : end;
          } else {
            const m = /^\d+(?:\.\d+)?/.exec(src.slice(j, end));
            if (m) {
              expTex += m[0];
              j += m[0].length;
            }
          }
          units.push({
            tex: expTex ? " \\times 10^{" + expTex + "}" : " \\times 10",
            kind: "op",
          });
          i = j;
          continue;
        }
        if (src.startsWith("×10^", i)) {
          units.push({ tex: " \\times 10", kind: "atom" });
          i += 3;
          continue;
        }
        if (ch === "▸") {
          const tail = src.slice(i, end);
          const ov = /^(▸r∠θ|▸a\+bi|▸t)/.exec(tail);
          if (ov) {
            const map = {
              "▸r∠θ": "\\to r\\angle\\theta",
              "▸a+bi": "\\to a+bi",
              "▸t": "\\to t",
            };
            units.push({ tex: " " + map[ov[0]], kind: "atom" });
            i += ov[0].length;
            continue;
          }
          units.push({ tex: "\\to ", kind: "op" });
          i++;
          continue;
        }
        if (ch === "^") {
          const expStart = i + 1;
          let innerStart = expStart,
            innerEnd = expStart,
            expEnd = expStart;
          if (expStart < end && (src[expStart] === "(" || src[expStart] === "⟪")) {
            const cIdx = findMatchingClose(src, expStart, end);
            if (cIdx >= 0) {
              innerStart = expStart + 1;
              innerEnd = cIdx;
              expEnd = cIdx + 1;
            } else {
              innerStart = expStart + 1;
              innerEnd = end;
              expEnd = end;
            }
          } else {
            let cur = expStart;
            while (cur < end) {
              if (src[cur] === "(" || src[cur] === "⟪") {
                const cIdx = findMatchingClose(src, cur, end);
                cur = cIdx >= 0 ? cIdx + 1 : end;
              } else {
                const numM = /^[−-]?\d+(?:\.\d+)?/.exec(src.slice(cur, end));
                if (numM) {
                  cur += numM[0].length;
                } else {
                  let p = cur;
                  if (p < end && (src[p] === "−" || src[p] === "-")) p++;
                  if (p < end && (src[p] === "□" || src[p] === "π")) {
                    cur = p + 1;
                  } else if (p < end && /[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ω]/.test(src[p])) {
                    cur = identifierEnd(src, p, end);
                    if (cur < end && (src[cur] === "(" || src[cur] === "⟪")) {
                      const cIdx = findMatchingClose(src, cur, end);
                      cur = cIdx >= 0 ? cIdx + 1 : end;
                    }
                  } else {
                    break;
                  }
                }
              }
              if (cur < end && src[cur] === "^") {
                cur++;
                continue;
              }
              break;
            }
            innerEnd = cur;
            expEnd = cur;
          }
          const base = units.length && units.at(-1).kind === "atom" ? units.pop().tex : "";
          const expTex = convertRange(innerStart, innerEnd);
          units.push({ tex: base + "^{" + expTex + "}", kind: "atom" });
          i = expEnd;
          continue;
        }
        if (ch === "/") {
          const denStart = i + 1;
          let dStart = denStart,
            dEnd = denStart,
            denEnd = denStart;
          if (denStart < end && (src[denStart] === "(" || src[denStart] === "⟪")) {
            const cIdx = findMatchingClose(src, denStart, end);
            if (cIdx >= 0) {
              dStart = denStart + 1;
              dEnd = cIdx;
              denEnd = cIdx + 1;
            } else {
              dStart = denStart + 1;
              dEnd = end;
              denEnd = end;
            }
          } else {
            let p = denStart;
            if (p < end && (src[p] === "−" || src[p] === "-")) p++;
            const numM = /^\d+(?:\.\d+)?/.exec(src.slice(p, end));
            if (numM) {
              dEnd = p + numM[0].length;
              denEnd = dEnd;
            } else if (p < end && (src[p] === "□" || src[p] === "π")) {
              dEnd = p + 1;
              denEnd = dEnd;
            } else if (p < end && /[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ω]/.test(src[p])) {
              let idEnd = identifierEnd(src, p, end);
              if (idEnd < end && (src[idEnd] === "(" || src[idEnd] === "⟪")) {
                const cIdx = findMatchingClose(src, idEnd, end);
                idEnd = cIdx >= 0 ? cIdx + 1 : end;
              }
              dEnd = idEnd;
              denEnd = dEnd;
            }
          }
          const numTex = units.length && units.at(-1).kind === "atom" ? units.pop().tex : "";
          const denTex = convertRange(dStart, dEnd);
          units.push({ tex: "\\frac{" + numTex + "}{" + denTex + "}", kind: "atom" });
          i = denEnd;
          continue;
        }
        if (ch === "(" || ch === "⟪") {
          const isStruct = ch === "⟪";
          const cIdx = findMatchingClose(src, i, end);
          const innerStart = i + 1;
          const innerEnd = cIdx >= 0 ? cIdx : end;
          const groupEnd = cIdx >= 0 ? cIdx + 1 : end;
          const unwrap = isStruct || (cIdx >= 0 && src[groupEnd] === "/");
          const innerTex = convertRange(innerStart, innerEnd);
          const tex = unwrap
            ? innerTex
            : cIdx >= 0
              ? "\\left(" + innerTex + "\\right)"
              : "(" + innerTex;
          units.push({ tex, kind: "atom" });
          i = groupEnd;
          continue;
        }
        if (/[A-Za-z_ℏħεμΦλγαστ∞ℓα-ωΑ-Ω]/.test(ch)) {
          const j = identifierEnd(src, i, end);
          const name = src.slice(i, j);
          if (j < end && (src[j] === "(" || src[j] === "⟪")) {
            const cIdx = findMatchingClose(src, j, end);
            const innerStart = j + 1;
            const innerEnd = cIdx >= 0 ? cIdx : end;
            const callEnd = cIdx >= 0 ? cIdx + 1 : end;
            const expectedArity = TEMPLATE_ARITY[name] || 0;
            const args = splitTopLevelArgs(
              src,
              innerStart,
              innerEnd,
              expectedArity,
            );
            if (expectedArity > 0 && args.length > expectedArity) {
              args[expectedArity - 1] = [args[expectedArity - 1][0], innerEnd];
              args.length = expectedArity;
            }
            const argTex = (k) => (args[k] ? convertRange(args[k][0], args[k][1]) : "");
            let tex;
            if (name === "sqrt") tex = "\\sqrt{" + convertRange(innerStart, innerEnd) + "}";
            else if (name === "cbrt") tex = "\\sqrt[3]{" + convertRange(innerStart, innerEnd) + "}";
            else if (name === "root" && args.length >= 2)
              tex = "\\sqrt[" + argTex(0) + "]{" + argTex(1) + "}";
            else if (name === "mixed" && args.length >= 3)
              tex = argTex(0) + "\\frac{" + argTex(1) + "}{" + argTex(2) + "}";
            else if (name === "integral")
              tex = "\\int_{" + argTex(1) + "}^{" + argTex(2) + "} " + argTex(0) + " \\, dx";
            else if (name === "sum" || name === "prod")
              tex =
                (name === "sum" ? "\\sum" : "\\prod") +
                "_{x=" +
                argTex(1) +
                "}^{" +
                argTex(2) +
                "} \\left(" +
                argTex(0) +
                "\\right)";
            else if (name === "diff")
              tex =
                "\\left.\\frac{d}{dx}\\left(" +
                argTex(0) +
                "\\right)\\right|_{x=" +
                argTex(1) +
                "}";
            else if (name === "log" && args.length >= 2)
              tex = "\\log_{" + argTex(0) + "}\\left(" + argTex(1) + "\\right)";
            else if (name === "abs" || name === "Abs")
              tex = "\\left|" + convertRange(innerStart, innerEnd) + "\\right|";
            else {
              const fnPrefix = INV_TRIG[name]
                ? "\\" + INV_TRIG[name] + "^{-1}"
                : LATEX_FUNCS.has(name)
                  ? "\\" + name
                  : "\\mathrm{" + name.replace(/#/g, "\\#") + "}";
              const inner = convertRange(innerStart, innerEnd);
              tex = cIdx >= 0 ? fnPrefix + "\\left(" + inner + "\\right)" : fnPrefix + "(" + inner;
            }
            units.push({ tex, kind: "atom" });
            i = callEnd;
            continue;
          }
          let tex;
          if (LATEX_CONSTANTS[name]) tex = LATEX_CONSTANTS[name];
          else if (name === "Ran#") tex = "\\mathrm{Ran\\#}";
          else if (name.length > 1) tex = "\\mathrm{" + name.replace(/#/g, "\\#") + "}";
          else tex = name;
          units.push({ tex, kind: "atom" });
          i = j;
          continue;
        }
        if (/\d/.test(ch) || ch === ".") {
          let j = i + 1;
          while (j < end && (/\d/.test(src[j]) || src[j] === ".")) j++;
          units.push({ tex: src.slice(i, j), kind: "atom" });
          i = j;
          continue;
        }
        const opMap = {
          "+": "+",
          "-": "-",
          "−": "-",
          "*": " \\times ",
          "×": " \\times ",
          "÷": " \\div ",
          "=": "=",
          "∠": "\\angle ",
          "•": " \\cdot ",
          "·": " \\cdot ",
          "%": "\\%",
          "°": "^{\\circ}",
          "ʳ": "^{\\mathrm{r}}",
          "ᵍ": "^{\\mathrm{g}}",
          "→": "\\to ",
          ",": ",",
        };
        units.push({
          tex: opMap[ch] !== undefined ? opMap[ch] : ch,
          kind: "+-−*×÷=∠•".includes(ch) ? "op" : "atom",
        });
        i++;
      }
      return units.map((u) => u.tex).join("");
    }

    return convertRange(0, src.length);
  }

  function answerToLatex(text) {
    if (!text || typeof text !== "string") return "";
    const s = text.trim().replaceAll(" ", "");
    if (!s) return "";
    // Coordinate Pol/Rec output: r=5, θ=53.13
    if (/^[rx]=/.test(s) && s.includes(",")) {
      return s
        .replaceAll("θ", "\\theta")
        .replaceAll("−", "-")
        .replace(/,\s*/g, ",\\ ");
    }
    // Scientific / Engineering notation: 6646.155754×10^6 or 1.23e-4
    const sci = /^([−-]?[\d]+(?:[.,]\d+)?)(?:\s*×10\^|e)([−+-]?\d+)$/.exec(s);
    if (sci) {
      return (
        sci[1].replace("−", "-") +
        " \\times 10^{" +
        sci[2].replace(/^\+/, "").replace("−", "-") +
        "}"
      );
    }
    // Mixed fraction answer: -3 13/88
    const mix = /^([−-]?)(\d+)\s+(\d+)\/(\d+)$/.exec(s);
    if (mix) {
      return (mix[1] ? "-" : "") + mix[2] + "\\frac{" + mix[3] + "}{" + mix[4] + "}";
    }
    // DMS answer: 12°30′45″
    if (s.includes("′") || s.includes("″")) {
      return s
        .replaceAll("−", "-")
        .replaceAll("°", "^{\\circ}")
        .replaceAll("′", "'")
        .replaceAll("″", "''");
    }
    // Convert √n -> sqrt(n) and delegate to exprToLatex!
    const normalized = s
      .replace(/√(\d+)/g, "sqrt($1)")
      .replace(/(\d+)e([+-]?\d+)/g, "$1×10^($2)");
    return exprToLatex(normalized);
  }

  window.typeset = (source, _base = 10, opts = {}) =>
    renderCasioExpr(source, opts);
  window.expressionArgs = (source, start, end, name) =>
    splitTopLevelArgs(source, start, end, TEMPLATE_ARITY[name] || 0);
  window.typesetAnswer = typesetAnswer;
  window.renderCompactNumber = renderCompactNumber;
  window.renderStackedComplex = renderStackedComplex;
  window.renderStackedPolar = renderStackedPolar;
  window.exprToLatex = exprToLatex;
  window.answerToLatex = answerToLatex;
})();

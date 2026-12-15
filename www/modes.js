// Authentic Casio fx-991EX ClassWiz Mode Engines & Interactive LCD Workflows (Modes 4–12).
const ModeTools = (() => {
  const { real, integer, fail } = Calc;

  function polynomial(coeff) {
    if (coeff.length < 3 || coeff.length > 5 || !coeff[0])
      fail(
        "Enter a quadratic, cubic or quartic with a nonzero leading coefficient.",
      );
    const roots = [];
    let remaining = [...coeff];
    for (const root of realRoots(coeff)) {
      while (remaining.length > 1) {
        const quotient = [remaining[0]];
        for (const c of remaining.slice(1, -1))
          quotient.push(c + root * quotient.at(-1));
        const residual = remaining.at(-1) + root * quotient.at(-1);
        const scale = remaining.reduce(
          (v, c) => v * Math.abs(root) + Math.abs(c),
          0,
        );
        if (Math.abs(residual) > 2e-11 * Math.max(Number.MIN_VALUE, scale))
          break;
        roots.push(math.complex(root, 0));
        remaining = quotient;
      }
    }
    const n = remaining.length - 1;
    if (n === 1) roots.push(math.complex(-remaining[1] / remaining[0], 0));
    else if (n > 1) {
      const m = mlMatrix.Matrix.zeros(n, n);
      for (let i = 0; i < n; i++) {
        m.set(0, i, -remaining[i + 1] / remaining[0]);
        if (i) m.set(i, i - 1, 1);
      }
      const eig = new mlMatrix.EigenvalueDecomposition(m);
      eig.realEigenvalues.forEach((r, i) =>
        roots.push(math.complex(r, eig.imaginaryEigenvalues[i])),
      );
    }
    return roots.sort((a, b) => a.re - b.re || b.im - a.im);
  }

  function realRoots(coeff) {
    const n = coeff.length - 1;
    if (n === 1) return [-coeff[1] / coeff[0]];
    const evalAt = (x) => coeff.reduce((y, c) => y * x + c, 0);
    const radius =
      1 + Math.max(...coeff.slice(1).map((v) => Math.abs(v / coeff[0])));
    const critical = realRoots(
      coeff.slice(0, -1).map((c, i) => c * (n - i)),
    ).filter((x) => x > -radius && x < radius);
    const points = [-radius, ...critical, radius],
      roots = [];
    const near = (x, y) =>
      Math.abs(y) <=
      1e-12 *
        Math.max(
          Number.MIN_VALUE,
          coeff.reduce((s, c) => s * Math.abs(x) + Math.abs(c), 0),
        );
    for (let i = 0; i < points.length; i++) {
      let a = points[i],
        fa = evalAt(a);
      if (near(a, fa)) roots.push(a);
      if (i === points.length - 1) break;
      let b = points[i + 1],
        fb = evalAt(b);
      if (near(a, fa) || near(b, fb) || Math.sign(fa) === Math.sign(fb))
        continue;
      for (let j = 0; j < 110; j++) {
        const mid = (a + b) / 2,
          v = evalAt(mid);
        if (v === 0) {
          a = b = mid;
          break;
        }
        if (Math.sign(v) === Math.sign(fa)) {
          a = mid;
          fa = v;
        } else b = mid;
      }
      roots.push((a + b) / 2);
    }
    return roots.sort((a, b) => a - b);
  }

  function inequality(coeff, op, fmt, compound = false) {
    if (!coeff[0]) fail("Leading coefficient must be nonzero.");
    const xs = realRoots(coeff),
      cut = [-Infinity, ...xs, Infinity],
      included = op.includes("=");
    const segments = [];
    for (let i = 0; i < cut.length - 1; i++) {
      const a = cut[i],
        b = cut[i + 1],
        x = !Number.isFinite(a)
          ? Number.isFinite(b)
            ? b - Math.max(1, Math.abs(b))
            : 0
          : !Number.isFinite(b)
            ? a + Math.max(1, Math.abs(a))
            : (a + b) / 2;
      const y = coeff.reduce((v, c) => v * x + c, 0);
      if (op.startsWith(">") ? y > 0 : y < 0) segments.push([a, b]);
    }
    if (included) for (const x of xs) segments.push([x, x]);
    segments.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const a of segments) {
      const last = merged.at(-1);
      if (included && last && last[1] >= a[0])
        last[1] = Math.max(a[1], last[1]);
      else merged.push([...a]);
    }
    const label = (x) =>
      x === Infinity ? "∞" : x === -Infinity ? "−∞" : fmt(x);
    if (compound) {
      const lt = included ? " ≤ " : " < ";
      return merged.length
        ? merged
            .map(([a, b]) =>
              a === b
                ? "x = " + fmt(a)
                : a === -Infinity && b === Infinity
                  ? "All real numbers"
                  : a === -Infinity
                    ? "x" + lt + fmt(b)
                    : b === Infinity
                      ? fmt(a) + lt + "x"
                      : fmt(a) + lt + "x" + lt + fmt(b),
            )
            .join("  or  ")
        : "No solution";
    }
    return merged.length
      ? merged
          .map(([a, b]) =>
            a === b
              ? "{" + label(a) + "}"
              : (included && Number.isFinite(a) ? "[" : "(") +
                label(a) +
                ", " +
                label(b) +
                (included && Number.isFinite(b) ? "]" : ")"),
          )
          .join(" ∪ ")
      : "∅";
  }

  function stats(
    rows,
    kind,
    frequency,
    predict,
    inverse = null,
    standardize = null,
  ) {
    const paired = kind !== "One variable";
    const data = rows.map((r) => {
      const columns = (paired ? 2 : 1) + (frequency ? 1 : 0);
      if (r.length !== columns)
        fail("Check the number of columns in each row.");
      const w = frequency ? integer(r.at(-1), 1, 10000000) : 1;
      return { x: r[0], y: paired ? r[1] : 0, w };
    });
    const n = data.reduce((s, r) => s + r.w, 0);
    if (!n) fail("Enter at least one observation.");
    const sum = (f) => data.reduce((s, r) => s + r.w * f(r), 0);
    const out = { n };
    function describe(k) {
      const mean = sum((r) => r[k]) / n,
        ss = sum((r) => (r[k] - mean) ** 2);
      const sorted = [...data].sort((a, b) => a[k] - b[k]);
      const item = (i) => {
        let offset = i;
        for (const r of sorted) {
          if (offset < r.w) return r[k];
          offset -= r.w;
        }
      };
      function median(start, count) {
        return (
          (item(start + Math.floor((count - 1) / 2)) +
            item(start + Math.floor(count / 2))) /
          2
        );
      }
      out["mean " + k] = mean;
      out["Σ" + k] = sum((r) => r[k]);
      out["Σ" + k + "²"] = sum((r) => r[k] ** 2);
      out["population σ" + k] = Math.sqrt(ss / n);
      out["population variance " + k] = ss / n;
      if (n > 1) {
        out["sample s" + k] = Math.sqrt(ss / (n - 1));
        out["sample variance " + k] = ss / (n - 1);
      }
      out["min " + k] = sorted[0][k];
      out["median " + k] = median(0, n);
      if (n > 1) {
        out["Q1 " + k] = median(0, Math.floor(n / 2));
        out["Q3 " + k] = median(Math.ceil(n / 2), Math.floor(n / 2));
      }
      out["max " + k] = sorted.at(-1)[k];
    }
    describe("x");
    if (!paired) {
      if (standardize !== null) {
        const sigma = out["population σx"];
        if (!sigma) fail("Standard deviation is zero.");
        const t = (standardize - out["mean x"]) / sigma;
        out.t = t;
        out["P(t)"] = jStat.normal.cdf(t, 0, 1);
        out["Q(t)"] = out["P(t)"] - 0.5;
        out["R(t)"] = jStat.normal.cdf(-t, 0, 1);
      }
      return out;
    }
    describe("y");
    out["Σxy"] = sum((r) => r.x * r.y);
    out["Σx³"] = sum((r) => r.x ** 3);
    out["Σx⁴"] = sum((r) => r.x ** 4);
    out["Σx²y"] = sum((r) => r.x * r.x * r.y);
    const quad = kind === "Quadratic",
      lnX = ["Logarithmic", "Power"].includes(kind),
      lnY = ["Exponential", "Exponential (base b)", "Power"].includes(kind);
    function transform(x) {
      const v = lnX ? Math.log(x) : kind === "Inverse" ? 1 / x : x;
      if (!Number.isFinite(v))
        fail("Observations are outside this regression’s domain.");
      return v;
    }
    const design = [],
      target = [];
    for (const { x, y, w } of data) {
      const t = transform(x),
        u = lnY ? Math.log(y) : y;
      if (!Number.isFinite(u)) fail("Positive y values required.");
      const s = Math.sqrt(w);
      design.push(quad ? [s, t * s, t * t * s] : [s, t * s]);
      target.push([u * s]);
    }
    if (design.length < design[0].length)
      fail("More distinct observations are required.");
    const fit = new mlMatrix.QrDecomposition(new mlMatrix.Matrix(design));
    if (!fit.isFullRank()) fail("Regression is undefined for these data.");
    const c = fit.solve(new mlMatrix.Matrix(target)).to1DArray();
    out.a = lnY ? Math.exp(c[0]) : c[0];
    out.b = kind === "Exponential (base b)" ? Math.exp(c[1]) : c[1];
    if (quad) out.c = c[2];
    if (!quad) {
      const mx = sum((r) => transform(r.x)) / n,
        my = sum((r) => (lnY ? Math.log(r.y) : r.y)) / n;
      const dx = (r) => transform(r.x) - mx,
        dy = (r) => (lnY ? Math.log(r.y) : r.y) - my,
        den = Math.sqrt(sum((r) => dx(r) ** 2) * sum((r) => dy(r) ** 2));
      if (den) out.r = sum((r) => dx(r) * dy(r)) / den;
    }
    if (predict !== null) {
      const t = transform(predict),
        y = c[0] + c[1] * t + (quad ? c[2] * t * t : 0);
      out["ŷ at " + predict] = lnY ? Math.exp(y) : y;
    }
    if (inverse !== null) {
      const y = lnY ? Math.log(inverse) : inverse;
      if (!Number.isFinite(y))
        fail("Prediction outside the regression domain.");
      if (quad && c[2] !== 0) {
        const disc = c[1] ** 2 - 4 * c[2] * (c[0] - y);
        if (disc >= 0) {
          out["x̂₁ at y = " + inverse] = (-c[1] + Math.sqrt(disc)) / (2 * c[2]);
          out["x̂₂ at y = " + inverse] = (-c[1] - Math.sqrt(disc)) / (2 * c[2]);
        }
      } else if (c[1]) {
        const t = (y - c[0]) / c[1];
        out["x̂ at y = " + inverse] = lnX
          ? Math.exp(t)
          : kind === "Inverse"
            ? 1 / t
            : t;
      }
    }
    return out;
  }

  function statPredictors(kind, res) {
    if (!res || kind === "One variable" || res.a === undefined) return null;
    const quad = kind === "Quadratic",
      lnX = ["Logarithmic", "Power"].includes(kind),
      lnY = ["Exponential", "Exponential (base b)", "Power"].includes(kind);
    const c0 = lnY ? Math.log(res.a) : res.a;
    const c1 = kind === "Exponential (base b)" ? Math.log(res.b) : res.b;
    const c2 = quad ? res.c : 0;
    const tx = (x) => (lnX ? Math.log(x) : kind === "Inverse" ? 1 / x : x);
    return {
      yHat: (x) => {
        const t = tx(x);
        const y = c0 + c1 * t + (quad ? c2 * t * t : 0);
        return lnY ? Math.exp(y) : y;
      },
      xHat: (yVal) => {
        const y = lnY ? Math.log(yVal) : yVal;
        if (!c1) fail("Prediction undefined.");
        const t = (y - c0) / c1;
        return lnX ? Math.exp(t) : kind === "Inverse" ? 1 / t : t;
      },
      xHat1: (yVal) => {
        const disc = c1 * c1 - 4 * c2 * (c0 - yVal);
        if (disc < 0 || !c2) fail("No real x̂₁.");
        return (-c1 + Math.sqrt(disc)) / (2 * c2);
      },
      xHat2: (yVal) => {
        const disc = c1 * c1 - 4 * c2 * (c0 - yVal);
        if (disc < 0 || !c2) fail("No real x̂₂.");
        return (-c1 - Math.sqrt(disc)) / (2 * c2);
      },
    };
  }

  function discreteProbability(binomial, cumulative, k, n, p) {
    integer(k, 0);
    if (binomial && k > n) return cumulative ? 1 : 0;
    if (binomial && (p === 0 || p === 1)) {
      const at = p === 0 ? 0 : n;
      return Number(cumulative ? k >= at : k === at);
    }
    const logMass = (i) =>
      binomial
        ? jStat.gammaln(n + 1) -
          jStat.gammaln(i + 1) -
          jStat.gammaln(n - i + 1) +
          i * Math.log(p) +
          (n - i) * Math.log1p(-p)
        : i * Math.log(n) - n - jStat.gammaln(i + 1);
    if (!cumulative) return Math.exp(logMass(k));
    const lower = k < (binomial ? n * p : n);
    let i = lower ? k : k + 1,
      mass = Math.exp(logMass(i)),
      total = mass;
    if (binomial && k === n) return 1;
    for (let steps = 0; steps < 100000 && mass > total * 1e-16; steps++) {
      if (lower) {
        if (!i) break;
        mass *= binomial ? (i * (1 - p)) / ((n - i + 1) * p) : i / n;
        i--;
      } else {
        if (binomial && i >= n) break;
        mass *= binomial ? ((n - i) * p) / ((i + 1) * (1 - p)) : n / (i + 1);
        i++;
      }
      total += mass;
    }
    return Math.max(0, Math.min(1, lower ? total : 1 - total));
  }

  function sheetEvaluator(cells, context) {
    const memo = new Map(),
      pending = new Set();
    const ref = /^([A-E])([1-9]|[1-3]\d|4[0-5])$/i;
    function indices(a) {
      const hit = ref.exec(a);
      if (!hit) fail("Cell outside A1:E45.");
      return [hit[1].toUpperCase().charCodeAt(0), +hit[2]];
    }
    function range(a, b) {
      const [c1, r1] = indices(a),
        [c2, r2] = indices(b),
        refs = [];
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++)
          refs.push(String.fromCharCode(c) + r);
      return refs;
    }
    function value(key) {
      key = key.toUpperCase();
      indices(key);
      if (memo.has(key)) return memo.get(key);
      if (pending.has(key)) fail("Circular cell reference.");
      const raw = String(cells[key] || "").trim();
      if (!raw) return 0;
      pending.add(key);
      try {
        let body = raw.replace(/^=/, "").replaceAll("$", "");
        body = body.replace(
          /\b(sum|mean|average|min|max)\(([A-E]\d+):([A-E]\d+)\)/gi,
          (_, fn, a, b) => {
            const refs = range(a, b).filter(
                (k) => String(cells[k] || "").trim() !== "",
              ),
              vals = refs.map(value);
            if (!vals.length && fn.toLowerCase() !== "sum")
              fail("Empty range.");
            const total = vals.reduce((s, v) => s + v, 0);
            const v = {
              sum: () => total,
              mean: () => total / vals.length,
              average: () => total / vals.length,
              min: () => Math.min(...vals),
              max: () => Math.max(...vals),
            }[fn.toLowerCase()]();
            return "(" + v + ")";
          },
        );
        body = body.replace(/\b[A-E]\d+\b/gi, (k) => "(" + value(k) + ")");
        const result = real(Calc.evaluate(body, context));
        memo.set(key, result);
        return result;
      } finally {
        pending.delete(key);
      }
    }
    return { value, range, indices };
  }

  // ========================================================================
  // AUTHENTIC CASIO fx-991EX MODE FLOWS (MODES 4–12)
  // ========================================================================

  const STAT_TYPES = [
    ["1", "1-Variable", "One variable"],
    ["2", "y=a+bx", "Linear"],
    ["3", "y=a+bx+cx²", "Quadratic"],
    ["4", "y=a+b·ln(x)", "Logarithmic"],
    ["1", "y=a·e^(bx)", "Exponential"],
    ["2", "y=a·b^x", "Exponential (base b)"],
    ["3", "y=a·x^b", "Power"],
    ["4", "y=a+b/x", "Inverse"],
  ];

  // --- MODE 4 (Matrix) & MODE 5 (Vector) — EX Pages 13–19 & CW User's Guide pp. 114–128 ---
  function openCwMatrixSize(U, name, overlay = true) {
    let rows = 2;
    let cols = 2;
    function showSize(startIdx = 0) {
      cwMenu(
        "Matrix Size?",
        [
          {
            label: "Rows",
            rightText: ":" + rows,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Rows",
                [1, 2, 3, 4].map((n) => ({
                  label: n + (n === 1 ? " Row" : " Rows"),
                  onSelect: () => {
                    rows = n;
                    showSize(1);
                  },
                })),
                { overlay: true, isSubmenu: true, startIndex: rows - 1 },
              );
            },
          },
          {
            label: "Columns",
            rightText: ":" + cols,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Columns",
                [1, 2, 3, 4].map((n) => ({
                  label: n + (n === 1 ? " Column" : " Columns"),
                  onSelect: () => {
                    cols = n;
                    showSize(2);
                  },
                })),
                { overlay: true, isSubmenu: true, startIndex: cols - 1 },
              );
            },
          },
          {
            label: "Confirm",
            confirmStyle: true,
            onSelect: () => {
              U.state.vars[name] = Array.from({ length: rows }, () =>
                Array(cols).fill(0),
              );
              U.save();
              openMatrixEditor(U, name);
            },
          },
        ],
        {
          header: "Matrix Size?",
          overlay,
          isSubmenu: true,
          popup: true,
          startIndex: startIdx,
          onBack: () => openCwMatrixList(U, false),
        },
      );
    }
    showSize(0);
  }

  function openCwMatrixList(U, overlay = false) {
    const names = ["MatA", "MatB", "MatC", "MatD"];
    cwMenu(
      "Matrix Variables",
      names.map((name) => {
        const m = U.state.vars[name];
        const status =
          Array.isArray(m) && Array.isArray(m[0])
            ? m.length + "×" + m[0].length
            : "None";
        return {
          label: name + ":" + status,
          keepOpen: true,
          onSelect: () => {
            if (status === "None") {
              openCwMatrixSize(U, name, true);
            } else {
              cwMenu(
                name,
                [
                  {
                    label: "Edit",
                    onSelect: () => openMatrixEditor(U, name),
                  },
                  {
                    label: "Define New",
                    keepOpen: true,
                    onSelect: () => openCwMatrixSize(U, name, true),
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            }
          },
        };
      }),
      { overlay, isSubmenu: overlay, popup: true },
    );
  }

  function openCwMatrixTools(U, sourceMat) {
    const names = ["MatA", "MatB", "MatC", "MatD"];
    cwMenu(
      "Matrix Tools",
      [
        {
          label: "Define Matrix",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => openCwMatrixList(U, true),
        },
        {
          label: "Store",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => {
            cwMenu(
              "Store",
              names.map((dest) => ({
                label: dest,
                onSelect: () => {
                  U.state.vars[dest] = sourceMat.map((r) => [...r]);
                  U.save();
                  openMatrixEditor(U, dest);
                },
              })),
              { overlay: true, isSubmenu: true, popup: true },
            );
          },
        },
      ],
      { overlay: true, isSubmenu: true, popup: true },
    );
  }

  function openCwVectorDim(U, name, overlay = true) {
    let dim = 2;
    function showDim(startIdx = 0) {
      cwMenu(
        "Vector Dimension?",
        [
          {
            label: "Dimensions",
            rightText: ":" + dim,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Dimensions",
                [2, 3].map((n) => ({
                  label: n + " Dimensions",
                  onSelect: () => {
                    dim = n;
                    showDim(1);
                  },
                })),
                { overlay: true, isSubmenu: true, startIndex: dim - 2 },
              );
            },
          },
          {
            label: "Confirm",
            confirmStyle: true,
            onSelect: () => {
              U.state.vars[name] = Array(dim).fill(0);
              U.save();
              openVectorEditor(U, name);
            },
          },
        ],
        {
          header: "Vector Dimension?",
          overlay,
          isSubmenu: true,
          popup: true,
          startIndex: startIdx,
          onBack: () => openCwVectorList(U, false),
        },
      );
    }
    showDim(0);
  }

  function openCwVectorList(U, overlay = false) {
    const names = ["VctA", "VctB", "VctC", "VctD"];
    cwMenu(
      "Vector Variables",
      names.map((name) => {
        const v = U.state.vars[name];
        const status =
          Array.isArray(v) && !Array.isArray(v[0]) ? String(v.length) : "None";
        return {
          label: name + ":" + status,
          keepOpen: true,
          onSelect: () => {
            if (status === "None") {
              openCwVectorDim(U, name, true);
            } else {
              cwMenu(
                name,
                [
                  {
                    label: "Edit",
                    onSelect: () => openVectorEditor(U, name),
                  },
                  {
                    label: "Define New",
                    keepOpen: true,
                    onSelect: () => openCwVectorDim(U, name, true),
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            }
          },
        };
      }),
      { overlay, isSubmenu: overlay, popup: true },
    );
  }

  function openCwVectorTools(U, sourceVec) {
    const names = ["VctA", "VctB", "VctC", "VctD"];
    cwMenu(
      "Vector Tools",
      [
        {
          label: "Define Vector",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => openCwVectorList(U, true),
        },
        {
          label: "Store",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => {
            cwMenu(
              "Store",
              names.map((dest) => ({
                label: dest,
                onSelect: () => {
                  U.state.vars[dest] = [...sourceVec];
                  U.save();
                  openVectorEditor(U, dest);
                },
              })),
              { overlay: true, isSubmenu: true, popup: true },
            );
          },
        },
      ],
      { overlay: true, isSubmenu: true, popup: true },
    );
  }

  function openEsMatrixDimPicker(U, name, overlay = true) {
    const pickDim = (rows, cols) => {
      U.state.vars[name] = Array.from({ length: rows }, () =>
        Array(cols).fill(0),
      );
      U.save();
      openMatrixEditor(U, name);
    };
    casioMenu(
      name + "(m×n)",
      [
        [
          ["1", "3×3", () => pickDim(3, 3)],
          ["2", "3×2", () => pickDim(3, 2)],
          ["3", "3×1", () => pickDim(3, 1)],
          ["4", "2×3", () => pickDim(2, 3)],
          ["5", "2×2", () => pickDim(2, 2)],
          ["6", "2×1", () => pickDim(2, 1)],
        ],
        [
          ["1", "1×3", () => pickDim(1, 3)],
          ["2", "1×2", () => pickDim(1, 2)],
          ["3", "1×1", () => pickDim(1, 1)],
        ],
      ],
      { header: name + "(m×n)", twoCol: true, overlay, isSubmenu: overlay },
    );
  }

  function openMatrixDefine(U, overlay = false) {
    if (U.state.model === "fx-991cw") return openCwMatrixList(U, overlay);
    if (U.state.model === "fx-991es-plus") {
      const esNames = ["MatA", "MatB", "MatC"];
      casioMenu(
        "Matrix?",
        [
          esNames.map((name, i) => [
            String(i + 1),
            name,
            () => openEsMatrixDimPicker(U, name, true),
          ]),
        ],
        {
          header: "Matrix?",
          twoCol: true,
          bigTwoCol: true,
          closeOnPick: false,
          overlay,
          onAc: overlay
            ? undefined
            : () => {
                U.close();
              },
        },
      );
      return;
    }
    const names = ["MatA", "MatB", "MatC", "MatD"];
    casioMenu(
      "Define Matrix",
      [
        names.map((name, i) => [
          String(i + 1),
          name,
          () =>
            casioPromptRange(
              name,
              name + "\nNumber of Rows?",
              1,
              4,
              (rows) =>
                casioPromptRange(
                  name,
                  name + "\nNumber of Columns?",
                  1,
                  4,
                  (cols) => {
                    const mat = Array.from({ length: rows }, () =>
                      Array(cols).fill(0),
                    );
                    U.state.vars[name] = mat;
                    U.save();
                    openMatrixEditor(U, name);
                  },
                  { overlay: true, panel: "defineprompt" },
                ),
              { overlay: true, panel: "defineprompt" },
            ),
        ]),
      ],
      {
        header: "Define Matrix",
        twoCol: true,
        bigTwoCol: true,
        closeOnPick: false,
        overlay,
        onAc: overlay
          ? undefined
          : () => {
              U.close();
              U.message("Matrix");
            },
      },
    );
  }

  function openMatrixEditPicker(U, overlay = false) {
    if (U.state.model === "fx-991cw") return openCwMatrixList(U, overlay);
    if (U.state.model === "fx-991es-plus") {
      const esNames = ["MatA", "MatB", "MatC"];
      casioMenu(
        "Matrix?",
        [
          esNames.map((name, i) => [
            String(i + 1),
            name,
            () => {
              if (!U.state.vars[name]) {
                openEsMatrixDimPicker(U, name, true);
                return;
              }
              openMatrixEditor(U, name);
            },
          ]),
        ],
        { header: "Matrix?", twoCol: true, bigTwoCol: true, closeOnPick: false, overlay },
      );
      return;
    }
    const names = ["MatA", "MatB", "MatC", "MatD"];
    casioMenu(
      "Edit Matrix",
      [
        names.map((name, i) => [
          String(i + 1),
          name,
          () => {
            if (!U.state.vars[name]) {
              openMatrixDefine(U, false);
              return;
            }
            openMatrixEditor(U, name);
          },
        ]),
      ],
      { header: "Edit Matrix", twoCol: true, bigTwoCol: true, overlay },
    );
  }

  function openMatrixEditor(U, name) {
    const mat = U.state.vars[name] || [
      [0, 0],
      [0, 0],
    ];
    const isCW = U.state.model === "fx-991cw";
    const isES = U.state.model === "fx-991es-plus";
    casioMatrixGrid("Edit " + name, name + "=", mat, {
      onChange: (updated) => {
        U.state.vars[name] = updated;
        U.save();
      },
      onAc: () => {
        U.close();
        if (isCW) U.refreshCwIdle?.();
        else if (!isES) U.message("Matrix");
      },
      onBack: () => {
        U.close();
        if (isCW) U.refreshCwIdle?.();
        else if (!isES) U.message("Matrix");
      },
      onOptn: (_, currentGrid) => {
        if (isCW) {
          openCwMatrixTools(U, currentGrid || U.state.vars[name] || mat);
          return;
        }
        if (isES) {
          optionMenu(3);
          return;
        }
        casioMenu(
          "Matrix Editor Options",
          [
            [
              ["1", "Define Matrix", () => openMatrixDefine(U, false)],
              ["2", "Edit Matrix", () => openMatrixEditPicker(U, false)],
              [
                "3",
                "Matrix Calc",
                () => {
                  U.close();
                  U.message("Matrix");
                },
              ],
            ],
          ],
          { overlay: true },
        );
      },
    });
  }

  function openEsVectorDimPicker(U, name, overlay = true) {
    const pickDim = (dim) => {
      U.state.vars[name] = Array(dim).fill(0);
      U.save();
      openVectorEditor(U, name);
    };
    // Manual pp. 68–69: 1 is 3D, 2 is 2D!
    casioMenu(
      name + "(m)",
      [
        [
          ["1", "3", () => pickDim(3)],
          ["2", "2", () => pickDim(2)],
        ],
      ],
      { header: name + "(m)", twoCol: true, overlay, isSubmenu: overlay },
    );
  }

  function openExVectorDimPicker(U, name) {
    const pickDim = (dim) => {
      U.state.vars[name] = Array(dim).fill(0);
      U.save();
      openVectorEditor(U, name);
    };
    casioPromptRange(name, name + "\nDimension?", 2, 3, pickDim, {
      overlay: true,
      panel: "defineprompt",
    });
  }

  function openVectorDefine(U, overlay = false) {
    if (U.state.model === "fx-991cw") return openCwVectorList(U, overlay);
    if (U.state.model === "fx-991es-plus") {
      const esNames = ["VctA", "VctB", "VctC"];
      casioMenu(
        "Vector?",
        [
          esNames.map((name, i) => [
            String(i + 1),
            name,
            () => openEsVectorDimPicker(U, name, true),
          ]),
        ],
        {
          header: "Vector?",
          twoCol: true,
          bigTwoCol: true,
          closeOnPick: false,
          overlay,
          onAc: overlay
            ? undefined
            : () => {
                U.close();
              },
        },
      );
      return;
    }
    const names = ["VctA", "VctB", "VctC", "VctD"];
    casioMenu(
      "Define Vector",
      [
        names.map((name, i) => [
          String(i + 1),
          name,
          () => openExVectorDimPicker(U, name),
        ]),
      ],
      {
        header: "Define Vector",
        twoCol: true,
        bigTwoCol: true,
        closeOnPick: false,
        overlay,
        onAc: overlay
          ? undefined
          : () => {
              U.close();
              U.message("Vector");
            },
      },
    );
  }

  function openVectorEditPicker(U, overlay = false) {
    if (U.state.model === "fx-991cw") return openCwVectorList(U, overlay);
    if (U.state.model === "fx-991es-plus") {
      const esNames = ["VctA", "VctB", "VctC"];
      casioMenu(
        "Vector?",
        [
          esNames.map((name, i) => [
            String(i + 1),
            name,
            () => {
              if (!U.state.vars[name]) {
                openEsVectorDimPicker(U, name, true);
                return;
              }
              openVectorEditor(U, name);
            },
          ]),
        ],
        { header: "Vector?", twoCol: true, bigTwoCol: true, closeOnPick: false, overlay },
      );
      return;
    }
    const names = ["VctA", "VctB", "VctC", "VctD"];
    casioMenu(
      "Edit Vector",
      [
        names.map((name, i) => [
          String(i + 1),
          name,
          () => {
            if (!U.state.vars[name]) {
              openExVectorDimPicker(U, name);
              return;
            }
            openVectorEditor(U, name);
          },
        ]),
      ],
      { header: "Edit Vector", twoCol: true, bigTwoCol: true, closeOnPick: false, overlay },
    );
  }

  function openVectorEditor(U, name) {
    const vec = U.state.vars[name] || [0, 0, 0];
    const isCW = U.state.model === "fx-991cw";
    const isES = U.state.model === "fx-991es-plus";
    casioMatrixGrid("Edit " + name, name + "=", vec, {
      vector: true,
      onChange: (updated) => {
        U.state.vars[name] = updated;
        U.save();
      },
      onAc: () => {
        U.close();
        if (isCW) U.refreshCwIdle?.();
        else if (!isES) U.message("Vector");
      },
      onBack: () => {
        U.close();
        if (isCW) U.refreshCwIdle?.();
        else if (!isES) U.message("Vector");
      },
      onOptn: (_, currentVec) => {
        if (isCW) {
          openCwVectorTools(U, currentVec || U.state.vars[name] || vec);
          return;
        }
        if (isES) {
          optionMenu(4);
          return;
        }
        casioMenu(
          "Vector Editor Options",
          [
            [
              ["1", "Define Vector", () => openVectorDefine(U, true)],
              ["2", "Edit Vector", () => openVectorEditPicker(U, true)],
              [
                "3",
                "Vector Calc",
                () => {
                  U.close();
                  U.message("Vector");
                },
              ],
            ],
          ],
          { overlay: true },
        );
      },
    });
  }

  // --- MODE 6 (Statistics) — EX Pages 20–24 & CW User's Guide pp. 66–82 ---
  const CW_REG_TYPES = [
    ["y=a+bx", "Linear"],
    ["y=a+bx+cx²", "Quadratic"],
    ["y=a+b·ln(x)", "Logarithmic"],
    ["y=a·e^(bx)", "Exponential"],
    ["y=a·b^x", "Exponential (base b)"],
    ["y=a·x^b", "Power"],
    ["y=a+b/x", "Inverse"],
  ];

  function openCwStatRegTypePicker(U, onPicked, overlay = true) {
    const book = (U.state.books[5] ||= { model: "Linear", rows: [] });
    cwMenu(
      "Regression Type",
      CW_REG_TYPES.map(([label, kind]) => ({
        label,
        onSelect: () => {
          book.model = kind;
          book.modelLabel = label;
          U.save();
          onPicked(kind, label);
        },
      })),
      {
        overlay,
        isSubmenu: true,
        startIndex: Math.max(
          0,
          CW_REG_TYPES.findIndex(([, k]) => k === book.model),
        ),
      },
    );
  }

  function openCwStatOkMenu(U) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    const paired = (book.model || "One variable") !== "One variable";
    const enterStatCalc = (label) => {
      try {
        computeStatsForBook(U);
      } catch {}
      U.close();
      U.showCwStatIdle?.(label);
    };
    if (!paired) {
      cwMenu(
        "Statistics",
        [
          {
            label: "1-Var Results",
            onSelect: () => openStatCalcView(U),
          },
          {
            label: "Statistics Calc",
            onSelect: () => enterStatCalc("1-Variable"),
          },
        ],
        { overlay: true, isSubmenu: true },
      );
    } else {
      cwMenu(
        "Statistics",
        [
          {
            label: "2-Var Results",
            onSelect: () => openStatCalcView(U),
          },
          {
            label: "Reg Results",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () =>
              openCwStatRegTypePicker(U, () => openStatRegView(U), true),
          },
          {
            label: "Statistics Calc",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () =>
              openCwStatRegTypePicker(U, (_, label) => enterStatCalc(label), true),
          },
        ],
        { overlay: true, isSubmenu: true },
      );
    }
  }

  function openCwStatEditorTools(U, rows, cursorInfo) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    const paired = (book.model || "One variable") !== "One variable";
    const freqOn = book.frequency === "On";
    const sortBy = (colIdx, asc) => {
      const filled = rows.filter(
        (rw) => rw && rw[0] !== "" && rw[0] !== undefined,
      );
      filled.sort((a, b) => {
        const av = Number(a[colIdx] ?? 0);
        const bv = Number(b[colIdx] ?? 0);
        return asc ? av - bv : bv - av;
      });
      book.rows = filled.map((rw) => [...rw]);
      U.save();
      openStatEditor(U);
    };
    const sortItems = [
      { label: "x Ascending", onSelect: () => sortBy(0, true) },
      { label: "x Descending", onSelect: () => sortBy(0, false) },
      ...(paired
        ? [
            { label: "y Ascending", onSelect: () => sortBy(1, true) },
            { label: "y Descending", onSelect: () => sortBy(1, false) },
          ]
        : []),
      ...(freqOn
        ? [
            { label: "Freq Ascending", onSelect: () => sortBy(paired ? 2 : 1, true) },
            { label: "Freq Descending", onSelect: () => sortBy(paired ? 2 : 1, false) },
          ]
        : []),
    ];
    cwMenu(
      "Statistics Tools",
      [
        {
          label: "Frequency",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => {
            cwMenu(
              "Frequency",
              [
                {
                  label: "On",
                  radio: true,
                  checked: freqOn,
                  onSelect: () => {
                    if (book.frequency !== "On") {
                      book.frequency = "On";
                      book.rows = [];
                      book.results = null;
                      U.save();
                    }
                    openStatEditor(U);
                  },
                },
                {
                  label: "Off",
                  radio: true,
                  checked: !freqOn,
                  onSelect: () => {
                    if (book.frequency === "On") {
                      book.frequency = "Off";
                      book.rows = [];
                      book.results = null;
                      U.save();
                    }
                    openStatEditor(U);
                  },
                },
              ],
              { overlay: true, isSubmenu: true, popup: true },
            );
          },
        },
        {
          label: "Edit",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () => {
            cwMenu(
              "Edit",
              [
                {
                  label: "Insert Row",
                  onSelect: () => {
                    const at = cursorInfo?.r ?? 0;
                    const blank = paired
                      ? freqOn
                        ? ["0", "0", "1"]
                        : ["0", "0"]
                      : freqOn
                        ? ["0", "1"]
                        : ["0"];
                    rows.splice(at, 0, blank);
                    book.rows = rows.map((rw) => [...rw]);
                    U.save();
                    openStatEditor(U);
                  },
                },
                {
                  label: "Delete All",
                  onSelect: () => {
                    book.rows = [];
                    book.results = null;
                    U.save();
                    openStatEditor(U);
                  },
                },
              ],
              { overlay: true, isSubmenu: true, popup: true },
            );
          },
        },
        {
          label: "Sort",
          hasSubmenu: true,
          keepOpen: true,
          onSelect: () =>
            cwMenu("Sort", sortItems, { overlay: true, isSubmenu: true, popup: true }),
        },
      ],
      { overlay: true, isSubmenu: true, popup: true },
    );
  }

  function computeStatsForBook(U) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    const kind = book.model || "One variable";
    const paired = kind !== "One variable";
    const freq = book.frequency === "On";
    const parsed = (book.rows || [])
      .filter((r) => r && r[0] !== "" && r[0] !== undefined && (!paired || (r[1] !== "" && r[1] !== undefined)))
      .map((r) => {
        const row = [Number(r[0])];
        if (paired) row.push(Number(r[1]));
        if (freq) row.push(Number(r[paired ? 2 : 1] || 1));
        return row;
      });
    const res = stats(parsed, kind, freq, null);
    book.results = res;
    U.save();
    return { book, kind, paired, res };
  }

  function openStatSelectType(U, confirmClear = false) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    if (U.state.model === "fx-100ms") {
      if ((book.model || "One variable") === "One variable" && !confirmClear) {
        book.model = "One variable";
        book.modelLabel = "SD";
        U.save();
        U.close();
        return;
      }
      const pickMsReg = (kind, label) => {
        const changed = book.model !== kind;
        book.model = kind;
        book.modelLabel = label;
        if (changed) {
          book.rows = [];
          book.results = null;
        }
        U.save();
        U.close();
      };
      casioMenu(
        "REG",
        [
          [
            ["1", "Lin", () => pickMsReg("Linear", "Lin")],
            ["2", "Log", () => pickMsReg("Logarithmic", "Log")],
            ["3", "Exp", () => pickMsReg("Exponential", "Exp")],
          ],
          [
            ["1", "Pwr", () => pickMsReg("Power", "Pwr")],
            ["2", "Inv", () => pickMsReg("Inverse", "Inv")],
            ["3", "Quad", () => pickMsReg("Quadratic", "Quad")],
          ],
        ],
        { twoCol: false },
      );
      return;
    }
    if (U.state.model === "fx-991cw") {
      const wasPaired = (book.model || "One variable") !== "One variable";
      cwMenu(
        "Statistics",
        [
          {
            label: "1-Variable",
            onSelect: () => {
              if (wasPaired) {
                book.rows = [];
                book.results = null;
              }
              book.model = "One variable";
              book.modelLabel = "1-Variable";
              U.save();
              openStatEditor(U);
            },
          },
          {
            label: "2-Variable",
            onSelect: () => {
              if (!wasPaired) {
                book.rows = [];
                book.results = null;
                book.model = "Linear";
                book.modelLabel = "y=a+bx";
              }
              U.save();
              openStatEditor(U);
            },
          },
        ],
        {
          lockAppMenu: true,
          startIndex: wasPaired ? 1 : 0,
        },
      );
      return;
    }
    const pickType = (kind, label) => {
      const proceed = () => {
        book.model = kind;
        book.modelLabel = label;
        book.rows = [];
        book.results = null;
        U.save();
        openStatEditor(U);
      };
      if (confirmClear && book.rows?.some((r) => r[0] !== "")) {
        casioConfirm("Select Type", "Clear memory?", proceed, { overlay: true });
      } else {
        proceed();
      }
    };
    if (U.state.model === "fx-991es-plus") {
      // Exact fx-991ES PLUS 1-screen 8-item STAT Type menu (Manual p. 47)
      const esStatTypes = [
        ["1", "1-VAR", "One variable"],
        ["2", "A+BX", "Linear"],
        ["3", "_+CX²", "Quadratic"],
        ["4", "ln X", "Logarithmic"],
        ["5", "e^X", "Exponential"],
        ["6", "A•B^X", "Exponential (base b)"],
        ["7", "A•X^B", "Power"],
        ["8", "1/X", "Inverse"],
      ];
      casioMenu(
        "STAT Type",
        [
          esStatTypes.map(([code, label, kind]) => [
            code,
            label,
            () => pickType(kind, label),
            book.model === kind,
          ]),
        ],
        {
          twoCol: true,
          closeOnPick: false,
          onAc: () => {
            book.model = book.model || "One variable";
            U.save();
            U.close();
          },
        },
      );
      return;
    }
    casioMenu(
      "Statistics Type",
      [
        STAT_TYPES.slice(0, 4).map(([code, label, kind]) => [
          code,
          label,
          () => pickType(kind, label),
          book.model === kind,
        ]),
        STAT_TYPES.slice(4, 8).map(([code, label, kind]) => [
          code,
          label,
          () => pickType(kind, label),
          book.model === kind,
        ]),
      ],
      {
        closeOnPick: false,
        onAc: () => {
          book.model = book.model || "One variable";
          const paired = book.model !== "One variable";
          U.save();
          U.close();
          U.message(
            "Statistics\n" + (paired ? book.modelLabel || "2-Var" : "1-Variable"),
          );
        },
      },
    );
  }

  function openStatCalcView(U, returnToCalc = false) {
    const { kind, paired, res } = computeStatsForBook(U);
    const fmt = (v) => Calc.format(v, U.state.settings);
    const entries = paired
      ? [
          ["x̄", fmt(res["mean x"])],
          ["Σx", fmt(res["Σx"])],
          ["Σx²", fmt(res["Σx²"])],
          ["σ²x", fmt(res["population variance x"])],
          ["σx", fmt(res["population σx"])],
          ...(res["sample variance x"] !== undefined
            ? [
                ["s²x", fmt(res["sample variance x"])],
                ["sx", fmt(res["sample sx"])],
              ]
            : []),
          ["n", fmt(res.n)],
          ["ȳ", fmt(res["mean y"])],
          ["Σy", fmt(res["Σy"])],
          ["Σy²", fmt(res["Σy²"])],
          ["σ²y", fmt(res["population variance y"])],
          ["σy", fmt(res["population σy"])],
          ...(res["sample variance y"] !== undefined
            ? [
                ["s²y", fmt(res["sample variance y"])],
                ["sy", fmt(res["sample sy"])],
              ]
            : []),
          ["Σxy", fmt(res["Σxy"])],
          ["Σx³", fmt(res["Σx³"])],
          ["Σx²y", fmt(res["Σx²y"])],
          ["Σx⁴", fmt(res["Σx⁴"])],
          ["min(x)", fmt(res["min x"])],
          ["max(x)", fmt(res["max x"])],
          ["min(y)", fmt(res["min y"])],
          ["max(y)", fmt(res["max y"])],
        ]
      : [
          ["x̄", fmt(res["mean x"])],
          ["Σx", fmt(res["Σx"])],
          ["Σx²", fmt(res["Σx²"])],
          ["σ²x", fmt(res["population variance x"])],
          ["σx", fmt(res["population σx"])],
          ...(res["sample variance x"] !== undefined
            ? [
                ["s²x", fmt(res["sample variance x"])],
                ["sx", fmt(res["sample sx"])],
              ]
            : []),
          ["n", fmt(res.n)],
          ["min(x)", fmt(res["min x"])],
          ...(res["Q1 x"] !== undefined ? [["Q₁", fmt(res["Q1 x"])]] : []),
          ["Med", fmt(res["median x"])],
          ...(res["Q3 x"] !== undefined ? [["Q₃", fmt(res["Q3 x"])]] : []),
          ["max(x)", fmt(res["max x"])],
        ];
    U.record(kind + " Calc", res["mean x"], "x̄ = " + fmt(res["mean x"]), null);
    const goBack = () =>
      returnToCalc ? U.close() : openStatEditor(U);
    casioStatPages(paired ? "2-Var Results" : "1-Var Results", entries, {
      onAc: goBack,
      onBack: goBack,
      onOptn:
        U.state.model === "fx-991cw" ? undefined : () => openStatEditorOptn(U),
    });
  }

  function openStatRegView(U, returnToCalc = false) {
    const { book, res } = computeStatsForBook(U);
    const fmt = (v) => Calc.format(v, U.state.settings);
    const entries = [
      [book.modelLabel || "y=a+bx", ""],
      ["a", fmt(res.a)],
      ["b", fmt(res.b)],
      ...(res.c !== undefined ? [["c", fmt(res.c)]] : []),
      ...(res.r !== undefined ? [["r", fmt(res.r)]] : []),
    ];
    U.record("Regression Calc", res.b, "a=" + fmt(res.a) + " b=" + fmt(res.b), null);
    const goBack = () =>
      returnToCalc ? U.close() : openStatEditor(U);
    casioStatPages("Reg Results", entries, {
      onAc: goBack,
      onBack: goBack,
      onOptn:
        U.state.model === "fx-991cw" ? undefined : () => openStatEditorOptn(U),
    });
  }

  function openStatEditorOptn(U) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    const paired = (book.model || "One variable") !== "One variable";
    const enterCalc = () => {
      try {
        computeStatsForBook(U);
      } catch {}
      U.close();
      U.message(
        "Statistics\n" + (paired ? book.modelLabel || "2-Var" : "1-Variable"),
      );
    };
    const pages = paired
      ? [
          [
            ["1", "Select Type", () => openStatSelectType(U, true)],
            ["2", "Editor", () => openStatEditor(U)],
            ["3", "2-Variable Calc", () => openStatCalcView(U)],
            ["4", "Regression Calc", () => openStatRegView(U)],
          ],
          [["1", "Statistics Calc", enterCalc]],
        ]
      : [
          [
            ["1", "Select Type", () => openStatSelectType(U, true)],
            ["2", "Editor", () => openStatEditor(U)],
            ["3", "1-Variable Calc", () => openStatCalcView(U)],
            ["4", "Statistics Calc", enterCalc],
          ],
        ];
    casioMenu("Statistics Options", pages, { overlay: true });
  }

  function openStatEditor(U) {
    const book = (U.state.books[5] ||= { model: "One variable", rows: [] });
    const paired = (book.model || "One variable") !== "One variable";
    const freq = book.frequency === "On";
    const isCW = U.state.model === "fx-991cw";
    const isES = U.state.model === "fx-991es-plus";
    const cols = isES
      ? ["X", ...(paired ? ["Y"] : []), ...(freq ? ["FREQ"] : [])]
      : ["x", ...(paired ? ["y"] : []), ...(freq ? ["Freq"] : [])];
    const initial = (book.rows || []).map((r) => {
      const copy = [];
      for (let i = 0; i < cols.length; i++)
        copy.push(r[i] ?? (/^freq$/i.test(cols[i]) ? "1" : ""));
      return copy;
    });
    casioDataTable("Statistics Data", cols, initial, {
      maxRows: isES
        ? cols.length === 1 ? 80 : cols.length === 2 ? 40 : 26
        : cols.length === 1 ? 160 : cols.length === 2 ? 80 : 53,
      onSave: (rows) => {
        book.rows = rows.map((r) => [...r]);
        U.save();
      },
      onOk: isCW
        ? (rows) => {
            book.rows = rows.map((r) => [...r]);
            U.save();
            openCwStatOkMenu(U);
          }
        : undefined,
      onOptn: (rows, _, cursorInfo) => {
        book.rows = rows.map((r) => [...r]);
        U.save();
        if (isCW) openCwStatEditorTools(U, rows, cursorInfo);
        else if (isES) {
          // Exact fx-991ES PLUS Statistics Editor SHIFT+1 (STAT) menu (Manual pp. 48–49)
          casioMenu(
            "STAT",
            [
              [
                ["1", "Type", () => openStatSelectType(U, true)],
                ["2", "Data", () => openStatEditor(U)],
                [
                  "3",
                  "Edit",
                  () =>
                    casioMenu(
                      "Edit",
                      [
                        [
                          "1",
                          "Ins",
                          () => {
                            const emptyRow = cols.map((c) => (/^freq$/i.test(c) ? "1" : ""));
                            rows.splice(cursorInfo?.r ?? 0, 0, emptyRow);
                            book.rows = rows.map((rw) => [...rw]);
                            U.save();
                            openStatEditor(U);
                          },
                        ],
                        [
                          "2",
                          "Del-A",
                          () => {
                            book.rows = [];
                            book.results = null;
                            U.save();
                            openStatEditor(U);
                          },
                        ],
                      ],
                      { twoCol: true, overlay: true, isSubmenu: true },
                    ),
                ],
              ],
            ],
            { twoCol: true, overlay: true, closeOnPick: false },
          );
        } else openStatEditorOptn(U);
      },
      onBack: isCW
        ? (rows) => {
            book.rows = rows.map((r) => [...r]);
            U.save();
            openStatSelectType(U, false);
          }
        : undefined,
      onAc: (rows) => {
        book.rows = rows.map((r) => [...r]);
        if (isCW) {
          U.save();
          return;
        }
        try {
          computeStatsForBook(U);
        } catch {}
        U.close();
        if (!isES) {
          U.message(
            "Statistics\n" + (paired ? book.modelLabel || "2-Var" : "1-Variable"),
          );
        }
      },
    });
  }

  // --- MODE 7 (Distribution) — EX Pages 25–27 & CW User's Guide pp. 83–88 ---
  function openDistSelectType(U) {
    const isCW = U.state.model === "fx-991cw";
    const book = (U.state.books[6] ||= {
      sigma: "1",
      mu: "0",
      N: "6",
      p: "0.5",
      lambda: "2",
      lower: "-1",
      upper: "1",
      area: "0.9",
      x: "0",
      list: [],
    });
    const runDiscrete = (kind, isBinom, isCum) => {
      const openListScreen = () => {
        const init = (book.list || []).map((v) => [String(v), ""]);
        const launchListParams = (rows) => {
          const xs = rows
            .map((r) => r[0])
            .filter((v) => v !== "" && v !== undefined)
            .map((v) => Calc.real(Calc.evaluate(v, U.ctx())));
          if (!xs.length) fail("Enter at least one x value.");
          book.list = xs.map(String);
          const fields = isBinom
            ? [
                { key: "N", label: "N", value: book.N ?? "6" },
                { key: "p", label: "p", value: book.p ?? "0.5" },
              ]
            : [{ key: "lambda", label: "λ", value: book.lambda ?? "2" }];
          casioForm(
            kind,
            kind,
            fields,
            (vals) => {
              const fmt = (v) => Calc.format(v, U.state.settings);
              let outRows;
              if (isBinom) {
                const N = integer(Calc.evaluate(vals.N, U.ctx()), 1);
                const pr = real(Calc.evaluate(vals.p, U.ctx()));
                if (pr < 0 || pr > 1) fail("0 ≤ p ≤ 1 required.");
                book.N = String(N);
                book.p = String(pr);
                outRows = xs.map((xv) => [
                  String(xv),
                  String(discreteProbability(true, isCum, xv, N, pr)),
                ]);
              } else {
                const lam = real(Calc.evaluate(vals.lambda, U.ctx()));
                if (lam <= 0) fail("λ must be positive.");
                book.lambda = String(lam);
                outRows = xs.map((xv) => [
                  String(xv),
                  String(discreteProbability(false, isCum, xv, lam, 0)),
                ]);
              }
              U.save();
              U.record(kind + " (List)", outRows.length, outRows.length + " rows", null);
              casioDataTable(kind + " Results", ["x", "P"], outRows, {
                maxRows: 45,
                editableCols: 1,
                sideLabel: "",
                sideTitle: kind.replace(" ", "\n"),
                onOk: isCW ? (curRows) => launchListParams(curRows) : undefined,
                onBack: isCW ? () => openListScreen() : undefined,
                onOptn: (curRows, _, curInfo) =>
                  isCW
                    ? cwMenu(
                        "Edit",
                        [
                          {
                            label: "Edit",
                            hasSubmenu: true,
                            keepOpen: true,
                            onSelect: () =>
                              cwMenu(
                                "Edit",
                                [
                                  {
                                    label: "Insert Row",
                                    onSelect: () => {
                                      book.list.splice(curInfo?.r ?? 0, 0, "0");
                                      U.save();
                                      openListScreen();
                                    },
                                  },
                                  {
                                    label: "Delete All",
                                    onSelect: () => {
                                      book.list = [];
                                      U.save();
                                      openListScreen();
                                    },
                                  },
                                ],
                                { overlay: true, isSubmenu: true, popup: true },
                              ),
                          },
                        ],
                        { overlay: true, isSubmenu: true, popup: true },
                      )
                    : casioMenu(
                        "Distribution Options",
                        [
                          [
                            ["1", "Select Type", () => openDistSelectType(U)],
                            ["2", "Editor", () => runDiscrete(kind, isBinom, isCum)],
                          ],
                        ],
                        { overlay: true },
                      ),
              });
            },
            {
              cwExecute: isCW,
              alignedCols: !isCW,
              onBack: isCW ? () => openListScreen() : undefined,
              onOptn: isCW
                ? undefined
                : () =>
                    casioMenu(
                      "Distribution Options",
                      [[["1", "Select Type", () => openDistSelectType(U)]]],
                      { overlay: true },
                    ),
            },
          );
        };

        casioDataTable(kind + " List", ["x", "P"], init, {
          maxRows: 45,
          editableCols: 1,
          sideLabel: "",
          sideTitle: kind.replace(" ", "\n"),
          onSave: (rows) => {
            book.list = rows
              .map((r) => r[0])
              .filter((v) => v !== "" && v !== undefined);
            U.save();
          },
          onOk: isCW ? launchListParams : undefined,
          onBlankEquals: launchListParams,
          onBack: isCW ? () => runDiscrete(kind, isBinom, isCum) : undefined,
          onOptn: (rows, _, curInfo) =>
            isCW
              ? cwMenu(
                  "Distribution Tools",
                  [
                    {
                      label: "Edit",
                      hasSubmenu: true,
                      keepOpen: true,
                      onSelect: () =>
                        cwMenu(
                          "Edit",
                          [
                            {
                              label: "Insert Row",
                              onSelect: () => {
                                book.list = rows
                                  .map((r) => r[0])
                                  .filter((v) => v !== "" && v !== undefined);
                                book.list.splice(curInfo?.r ?? 0, 0, "0");
                                U.save();
                                openListScreen();
                              },
                            },
                            {
                              label: "Delete All",
                              onSelect: () => {
                                book.list = [];
                                U.save();
                                openListScreen();
                              },
                            },
                          ],
                          { overlay: true, isSubmenu: true, popup: true },
                        ),
                    },
                  ],
                  { overlay: true, isSubmenu: true, popup: true },
                )
              : casioMenu(
                  "Distribution Options",
                  [[["1", "Select Type", () => openDistSelectType(U)]]],
                  { overlay: true },
                ),
        });
      };

      const openVariableScreen = () => {
        const fields = isBinom
          ? [
              { key: "x", label: "x", value: book.x ?? "1" },
              { key: "N", label: "N", value: book.N ?? "6" },
              { key: "p", label: "p", value: book.p ?? "0.5" },
            ]
          : [
              { key: "x", label: "x", value: book.x ?? "1" },
              { key: "lambda", label: "λ", value: book.lambda ?? "2" },
            ];
        casioForm(
          kind,
          kind,
          fields,
          (vals) => {
            const xv = integer(Calc.evaluate(vals.x, U.ctx()), 0);
            book.x = String(xv);
            let prob;
            if (isBinom) {
              const N = integer(Calc.evaluate(vals.N, U.ctx()), 1);
              const pr = real(Calc.evaluate(vals.p, U.ctx()));
              if (pr < 0 || pr > 1) fail("0 ≤ p ≤ 1 required.");
              book.N = String(N);
              book.p = String(pr);
              prob = discreteProbability(true, isCum, xv, N, pr);
            } else {
              const lam = real(Calc.evaluate(vals.lambda, U.ctx()));
              if (lam <= 0) fail("λ must be positive.");
              book.lambda = String(lam);
              prob = discreteProbability(false, isCum, xv, lam, 0);
            }
            U.save();
            const fmt = (v) => Calc.format(v, U.state.settings);
            U.record(kind, prob, "P=" + fmt(prob), null);
            casioValuePages(
              kind,
              [{ label: "P=", value: prob, text: fmt(prob) }],
              {
                onAc: () => (isCW ? openVariableScreen() : runDiscrete(kind, isBinom, isCum)),
                onBack: () => openVariableScreen(),
                onFinish: isCW ? () => openVariableScreen() : undefined,
                onOptn: isCW
                  ? undefined
                  : () =>
                      casioMenu(
                        "Distribution Options",
                        [[["1", "Select Type", () => openDistSelectType(U)]]],
                        { overlay: true },
                      ),
              },
            );
          },
          {
            cwExecute: isCW,
            alignedCols: !isCW,
            onBack: isCW ? () => runDiscrete(kind, isBinom, isCum) : undefined,
            onOptn: isCW
              ? undefined
              : () =>
                  casioMenu(
                    "Distribution Options",
                    [[["1", "Select Type", () => openDistSelectType(U)]]],
                    { overlay: true },
                  ),
          },
        );
      };

      if (isCW) {
        cwMenu(
          kind,
          [
            { label: "List", onSelect: openListScreen },
            { label: "Variable", onSelect: openVariableScreen },
          ],
          {
            isSubmenu: true,
            onBack: () => openDistSelectType(U),
            lockAppMenu: true,
          },
        );
        return;
      }
      casioMenu(
        kind,
        [
          [
            ["1", "List", openListScreen],
            ["2", "Variable", openVariableScreen],
          ],
        ],
        { isSubmenu: true, onAc: openListScreen },
      );
    };

    const runNormal = (kind) => {
      // User's Guide pp.85-87: fx-991CW lists μ before σ!
      const fields =
        kind === "Normal PD"
          ? isCW
            ? [
                { key: "x", label: "x", value: book.x ?? "0" },
                { key: "mu", label: "μ", value: book.mu ?? "0" },
                { key: "sigma", label: "σ", value: book.sigma ?? "1" },
              ]
            : [
                { key: "x", label: "x", value: book.x ?? "0" },
                { key: "sigma", label: "σ", value: book.sigma ?? "1" },
                { key: "mu", label: "μ", value: book.mu ?? "0" },
              ]
          : kind === "Normal CD"
            ? isCW
              ? [
                  { key: "lower", label: "Lower", value: book.lower ?? "-1" },
                  { key: "upper", label: "Upper", value: book.upper ?? "1" },
                  { key: "mu", label: "μ", value: book.mu ?? "0" },
                  { key: "sigma", label: "σ", value: book.sigma ?? "1" },
                ]
              : [
                  { key: "lower", label: "Lower", value: book.lower ?? "-1" },
                  { key: "upper", label: "Upper", value: book.upper ?? "1" },
                  { key: "sigma", label: "σ", value: book.sigma ?? "1" },
                  { key: "mu", label: "μ", value: book.mu ?? "0" },
                ]
            : isCW
              ? [
                  { key: "area", label: "Area", value: book.area ?? "0.9" },
                  { key: "mu", label: "μ", value: book.mu ?? "0" },
                  { key: "sigma", label: "σ", value: book.sigma ?? "1" },
                ]
              : [
                  { key: "area", label: "Area", value: book.area ?? "0.9" },
                  { key: "sigma", label: "σ", value: book.sigma ?? "4" },
                  { key: "mu", label: "μ", value: book.mu ?? "70" },
                ];
      casioForm(
        kind,
        kind,
        fields,
        (vals) => {
          const evalInf = (s) =>
            /^[-−]?(inf(inity)?|∞)$/i.test(String(s).trim())
              ? String(s).trim().startsWith("-") || String(s).trim().startsWith("−")
                ? -Infinity
                : Infinity
              : real(Calc.evaluate(s, U.ctx()));
          const sig = real(Calc.evaluate(vals.sigma, U.ctx()));
          const mu = real(Calc.evaluate(vals.mu, U.ctx()));
          if (sig <= 0) fail("σ must be positive.");
          book.sigma = String(sig);
          book.mu = String(mu);
          let ans, label;
          if (kind === "Normal PD") {
            const xv = real(Calc.evaluate(vals.x, U.ctx()));
            book.x = String(xv);
            ans = jStat.normal.pdf(xv, mu, sig);
            label = "P=";
          } else if (kind === "Normal CD") {
            const lo = evalInf(vals.lower),
              hi = evalInf(vals.upper);
            if (hi < lo) fail("Upper precedes Lower.");
            book.lower = vals.lower;
            book.upper = vals.upper;
            ans =
              lo > mu
                ? jStat.normal.cdf(2 * mu - lo, mu, sig) -
                  jStat.normal.cdf(2 * mu - hi, mu, sig)
                : jStat.normal.cdf(hi, mu, sig) - jStat.normal.cdf(lo, mu, sig);
            label = "P=";
          } else {
            const area = real(Calc.evaluate(vals.area, U.ctx()));
            if (area <= 0 || area >= 1) fail("0 < Area < 1 required.");
            book.area = String(area);
            ans = jStat.normal.inv(area, mu, sig);
            label = "xInv=";
          }
          U.save();
          const fmt = (v) => Calc.format(v, U.state.settings);
          U.record(kind, ans, label + fmt(ans), null);
          casioValuePages(
            kind,
            [{ label, value: ans, text: fmt(ans) }],
            {
              onAc: () => runNormal(kind),
              onBack: () => runNormal(kind),
              onFinish: isCW ? () => runNormal(kind) : undefined,
              onOptn: isCW
                ? undefined
                : () =>
                    casioMenu(
                      "Distribution Options",
                      [[["1", "Select Type", () => openDistSelectType(U)]]],
                      { overlay: true },
                    ),
            },
          );
        },
        {
          cwExecute: isCW,
          alignedCols: !isCW,
          onBack: isCW ? () => openDistSelectType(U) : undefined,
          onAc: isCW ? undefined : () => {},
          onOptn: isCW
            ? undefined
            : () =>
                casioMenu(
                  "Distribution Options",
                  [[["1", "Select Type", () => openDistSelectType(U)]]],
                  { overlay: true },
                ),
        },
      );
    };

    if (isCW) {
      // Exact CASIO fx-991CW order (Photo 6 & User's Guide pp. 83-84)
      cwMenu(
        "Distribution",
        [
          {
            label: "Binomial PD",
            hasSubmenu: true,
            onSelect: () => runDiscrete("Binomial PD", true, false),
          },
          {
            label: "Binomial CD",
            hasSubmenu: true,
            onSelect: () => runDiscrete("Binomial CD", true, true),
          },
          { label: "Normal PD", onSelect: () => runNormal("Normal PD") },
          { label: "Normal CD", onSelect: () => runNormal("Normal CD") },
          { label: "Inverse Normal", onSelect: () => runNormal("Inverse Normal") },
          {
            label: "Poisson PD",
            hasSubmenu: true,
            onSelect: () => runDiscrete("Poisson PD", false, false),
          },
          {
            label: "Poisson CD",
            hasSubmenu: true,
            onSelect: () => runDiscrete("Poisson CD", false, true),
          },
        ],
        { lockAppMenu: true },
      );
      return;
    }

    casioMenu(
      "Distribution",
      [
        [
          ["1", "Normal PD", () => runNormal("Normal PD")],
          ["2", "Normal CD", () => runNormal("Normal CD")],
          ["3", "Inverse Normal", () => runNormal("Inverse Normal")],
          ["4", "Binomial PD", () => runDiscrete("Binomial PD", true, false)],
        ],
        [
          ["1", "Binomial CD", () => runDiscrete("Binomial CD", true, true)],
          ["2", "Poisson PD", () => runDiscrete("Poisson PD", false, false)],
          ["3", "Poisson CD", () => runDiscrete("Poisson CD", false, true)],
        ],
      ],
      { onAc: () => runNormal("Normal PD") },
    );
  }

  // --- MODE 9 (Table) — EX Pages 36–39 & CW User's Guide pp. 25, 95–99 (Photo 4!) ---
  function openCwTableScreen(U) {
    const book = (U.state.books[8] ||= {
      start: "1",
      end: "5",
      step: "1",
      tableType: "fg",
      xs: [],
    });
    if (!book.tableType) book.tableType = "fg";
    if (!Array.isArray(book.xs)) book.xs = [];

    const p = openPanel("Table");
    dialog.dataset.panel = "sheet";
    let row = 0,
      col = 0,
      top = 0;
    let editing = false,
      draft = "",
      draftCaret = 0;

    const getTableCols = () =>
      book.tableType === "f"
        ? ["x", "f(x)"]
        : book.tableType === "g"
          ? ["x", "g(x)"]
          : ["x", "f(x)", "g(x)"];
    const getLimit = () => (book.tableType === "fg" ? 30 : 45);
    const getStepNum = () => {
      try {
        const s = real(Calc.evaluate(book.step || "1", U.ctx()));
        return Number.isFinite(s) && s !== 0 ? s : 1;
      } catch {
        return 1;
      }
    };

    function evalUserFunc(key, xVal) {
      const src = (U.state.userFuncs?.[key] || "").trim();
      if (!src) return "";
      try {
        return Calc.evaluate(src, {
          ...U.ctx(),
          vars: { ...U.ctx().vars, x: xVal },
        });
      } catch {
        return "ERROR";
      }
    }

    function noneMessage() {
      const hasF = Boolean((U.state.userFuncs?.f || "").trim());
      const hasG = Boolean((U.state.userFuncs?.g || "").trim());
      if (book.tableType === "fg") {
        if (!hasF && !hasG) return "f(x)/g(x):None";
        if (!hasF) return "f(x):None";
        if (!hasG) return "g(x):None";
        return "";
      }
      if (book.tableType === "f") return hasF ? "" : "f(x):None";
      return hasG ? "" : "g(x):None";
    }

    function commitDraft() {
      if (!editing) return;
      const raw = draft.trim();
      if (raw !== "") {
        const xVal = Calc.real(Calc.evaluate(raw, U.ctx()));
        book.xs[row] = xVal;
        U.state.vars.x = xVal;
        U.save();
        row = Math.min(getLimit() - 1, row + 1);
      }
      editing = false;
      draft = "";
      draftCaret = 0;
    }

    function openDefineFunc(fnKey, dismissMenus) {
      U.openCwFuncDefine?.(fnKey, {
        overlay: true,
        onSaved: () => {
          dismissMenus?.();
          render();
        },
      });
    }

    function openTableRange() {
      casioForm(
        "Table Range",
        "Table Range",
        [
          { key: "start", label: "Start", value: book.start ?? "1" },
          { key: "end", label: "End", value: book.end ?? "5" },
          { key: "step", label: "Step", value: book.step ?? "1" },
        ],
        (rVals, back) => {
          book.start = rVals.start;
          book.end = rVals.end;
          book.step = rVals.step;
          const a = real(Calc.evaluate(book.start, U.ctx())),
            b = real(Calc.evaluate(book.end, U.ctx())),
            s = real(Calc.evaluate(book.step, U.ctx()));
          const limit = getLimit();
          if (!s) fail("Range ERROR");
          const n = Math.floor((b - a) / s + 1e-10) + 1;
          if (n < 1 || n > limit) fail("Range ERROR");
          book.xs = Array.from({ length: n }, (_, i) => a + i * s);
          U.state.vars.x = book.xs[book.xs.length - 1];
          U.save();
          row = 0;
          col = 0;
          top = 0;
          back();
          render();
        },
        { overlay: true, cwExecute: true },
      );
    }

    function openTableTools() {
      cwMenu(
        "Table Tools",
        [
          {
            label: "Table Range",
            keepOpen: true,
            onSelect: () => openTableRange(),
          },
          {
            label: "Define f(x)/g(x)",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: (toolsBack) => {
              cwMenu(
                "Define f(x)/g(x)",
                [
                  {
                    label: "Define f(x)",
                    keepOpen: true,
                    onSelect: (subBack) =>
                      openDefineFunc("f", () => {
                        subBack();
                        toolsBack();
                      }),
                  },
                  {
                    label: "Define g(x)",
                    keepOpen: true,
                    onSelect: (subBack) =>
                      openDefineFunc("g", () => {
                        subBack();
                        toolsBack();
                      }),
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            },
          },
          {
            label: "Table Type",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Table Type",
                [
                  {
                    label: "f(x)/g(x)",
                    radio: true,
                    checked: book.tableType === "fg",
                    onSelect: () => {
                      book.tableType = "fg";
                      book.xs = [];
                      col = 0;
                      row = 0;
                      top = 0;
                      U.save();
                      openCwTableScreen(U);
                    },
                  },
                  {
                    label: "f(x)",
                    radio: true,
                    checked: book.tableType === "f",
                    onSelect: () => {
                      book.tableType = "f";
                      book.xs = [];
                      col = 0;
                      row = 0;
                      top = 0;
                      U.save();
                      openCwTableScreen(U);
                    },
                  },
                  {
                    label: "g(x)",
                    radio: true,
                    checked: book.tableType === "g",
                    onSelect: () => {
                      book.tableType = "g";
                      book.xs = [];
                      col = 0;
                      row = 0;
                      top = 0;
                      U.save();
                      openCwTableScreen(U);
                    },
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            },
          },
          {
            label: "Edit",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Edit",
                [
                  {
                    label: "Insert Row",
                    onSelect: () => {
                      if (book.xs.length < getLimit()) {
                        book.xs.splice(Math.min(row, book.xs.length), 0, 0);
                        U.save();
                      }
                      openCwTableScreen(U);
                    },
                  },
                  {
                    label: "Delete All",
                    onSelect: () => {
                      book.xs = [];
                      row = 0;
                      top = 0;
                      U.save();
                      openCwTableScreen(U);
                    },
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            },
          },
          {
            label: "Recalculate",
            onSelect: () => {
              render();
            },
          },
        ],
        { overlay: true, isSubmenu: true, popup: true },
      );
    }

    function currentCellNumeric() {
      if (row >= book.xs.length) return null;
      const cols = getTableCols();
      const xVal = book.xs[row];
      if (col === 0) return xVal;
      const fnKey = cols[col] === "f(x)" ? "f" : "g";
      const val = evalUserFunc(fnKey, xVal);
      return typeof val === "number" ? val : null;
    }

    function render() {
      const cols = getTableCols();
      const limit = getLimit();
      const visibleTotal = Math.min(limit, Math.max(4, book.xs.length + 1));
      if (row >= visibleTotal) row = visibleTotal - 1;
      if (col >= cols.length) col = cols.length - 1;
      if (row < top) top = row;
      if (row >= top + 4) top = row - 3;

      p.replaceChildren();
      const tbl = el("table", p, "", "sheet-grid");
      const hr = el("tr", tbl);
      el("th", hr, "");
      cols.forEach((h) => el("th", hr, h));

      let activeDisplay = "";
      for (let i = top; i < top + 4; i++) {
        const tr = el("tr", tbl);
        el("th", tr, String(i + 1));
        const hasX = i < book.xs.length;
        const rowVals = cols.map((cName) => {
          if (!hasX) return "";
          if (cName === "x") return book.xs[i];
          return evalUserFunc(cName === "f(x)" ? "f" : "g", book.xs[i]);
        });
        rowVals.forEach((val, j) => {
          const td = el("td", tr);
          const txt =
            val === ""
              ? ""
              : typeof val === "number"
                ? fmt(val)
                : String(val);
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
        const noneMsg = noneMessage();
        if (activeDisplay === "" && noneMsg) {
          el("span", line, noneMsg, "cw-table-none");
        } else {
          el("span", line, "");
          el("span", line, activeDisplay);
        }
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
      if (origRawId === "cw_func" && !mod) {
        commitDraft();
        cwMenu(
          "FUNCTION",
          [
            {
              label: "Define f(x)",
              keepOpen: true,
              onSelect: (funcBack) => openDefineFunc("f", funcBack),
            },
            {
              label: "Define g(x)",
              keepOpen: true,
              onSelect: (funcBack) => openDefineFunc("g", funcBack),
            },
          ],
          { overlay: true, isSubmenu: true, popup: true },
        );
        return true;
      }
      if (origRawId === "cw_var" && !mod) {
        if (typeof cwVariableMenu === "function") {
          if (editing && col === 0) {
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
          const v = currentCellNumeric();
          cwVariableMenu({ overlay: true, storeValue: v ?? undefined });
          return true;
        }
      }
      if (origRawId === "cw_catalog" && !mod && col === 0) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({
            overlay: true,
            onInsert: (tok) => {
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
            },
          });
          return true;
        }
      }
      if (id === "optn" && !mod) {
        commitDraft();
        openTableTools();
        return true;
      }
      if (
        (id === "optn" && mod === "shift") ||
        (origRawId === "cw_x" && mod === "shift")
      ) {
        const cols = getTableCols();
        const csv = [
          cols.join(","),
          ...book.xs.map((x) =>
            cols
              .map((cName) =>
                cName === "x"
                  ? x
                  : evalUserFunc(cName === "f(x)" ? "f" : "g", x),
              )
              .join(","),
          ),
        ].join("\n");
        qr(csv);
        return true;
      }
      if (origRawId === "cw_back") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else {
          U.close();
          if (typeof cwHomeMenu === "function") cwHomeMenu();
        }
        return true;
      }
      if (id === "ac") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        }
        return true;
      }
      if (id === "pageup" || id === "pagedown") {
        commitDraft();
        const visibleTotal = Math.min(getLimit(), Math.max(4, book.xs.length + 1));
        row =
          id === "pageup"
            ? Math.max(0, row - 4)
            : Math.min(visibleTotal - 1, row + 4);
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
        const cols = getTableCols();
        const visibleTotal = Math.min(getLimit(), Math.max(4, book.xs.length + 1));
        if (id === "up") row = Math.max(0, row - 1);
        if (id === "down") row = Math.min(visibleTotal - 1, row + 1);
        if (id === "left") col = Math.max(0, col - 1);
        if (id === "right") col = Math.min(cols.length - 1, col + 1);
        render();
        return true;
      }
      if (!editing && col === 0 && (id === "plus" || id === "minus")) {
        if (row > 0 && row - 1 < book.xs.length) {
          const stepVal = getStepNum();
          book.xs[row] = book.xs[row - 1] + (id === "plus" ? stepVal : -stepVal);
          U.save();
          row = Math.min(getLimit() - 1, row + 1);
          render();
          return true;
        }
      }
      if (id === "equals") {
        if (editing) {
          commitDraft();
          render();
        } else if (col === 0 && row >= book.xs.length && row > 0) {
          const stepVal = getStepNum();
          book.xs[row] = book.xs[row - 1] + stepVal;
          U.save();
          row = Math.min(getLimit() - 1, row + 1);
          render();
        } else if (col === 0) {
          editing = true;
          draft = row < book.xs.length ? String(book.xs[row]) : "";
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
        } else if (row < book.xs.length) {
          book.xs.splice(row, 1);
          U.save();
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
  }

  function openTableMode(U) {
    if (U.state.model === "fx-991cw") return openCwTableScreen(U);
    const isES = U.state.model === "fx-991es-plus";
    const book = (U.state.books[8] ||= {
      f: "",
      g: "",
      start: "1",
      end: "5",
      step: "1",
    });
    const twoFn = !isES && U.state.settings.tableFunctions !== 1;

    function openRangeStep() {
      casioForm(
        "Table Range",
        "Table Range",
        [
          { key: "start", label: "Start", value: book.start ?? "1" },
          { key: "end", label: "End", value: book.end ?? "5" },
          { key: "step", label: "Step", value: book.step ?? "1" },
        ],
        (rVals) => {
          book.start = rVals.start;
          book.end = rVals.end;
          book.step = rVals.step;
          U.save();
          const a = real(Calc.evaluate(book.start, U.ctx())),
            b = real(Calc.evaluate(book.end, U.ctx())),
            s = real(Calc.evaluate(book.step, U.ctx()));
          const n = Math.floor((b - a) / s + 1e-10) + 1;
          const useG = twoFn && (book.g || "").trim() !== "";
          const limit = isES ? 30 : useG ? 30 : 45;
          if (!s || n < 1 || n > limit)
            fail("Insufficient MEM (1–" + limit + " rows).");
          const fns = [
            Calc.parse(book.f),
            ...(useG ? [Calc.parse(book.g)] : []),
          ];
          const xs = Array.from({ length: n }, (_, i) => a + i * s);
          U.record("Table · " + book.f, n, n + " rows", null);
          editableTable(fns, xs, s, limit, {
            onAc: () => openFuncPrompt("f"),
          });
        },
        {
          alignedCols: true,
          onAc: () => openFuncPrompt(twoFn ? "g" : "f"),
        },
      );
    }

    // Authentic Casio fx-991EX `f(x)=` / `g(x)=` Natural Textbook editor (Photo 8 Bottom LEFT!)
    function openFuncPrompt(fnKey) {
      const p = openPanel("Table");
      dialog.dataset.panel = "casio";
      let text = book[fnKey] || "";
      let caret = text.length;

      function render() {
        p.replaceChildren();
        lcdNavArrows = "";
        indicators();
        const wrap = el("div", p, "", "fn-prompt-screen");
        const line = el("div", wrap, "", "fn-prompt-line");
        const prefix = el("span", line, "", "fn-prompt-prefix");
        prefix.append(
          document.createTextNode(fnKey + "("),
          el("span", null, "x", "c-var"),
          document.createTextNode(")="),
        );
        const body = el("span", line, "", "fn-prompt-body");
        if (typeof typeset === "function") {
          body.append(
            typeset(text, 10, {
              showCaret: true,
              caretStart: caret,
              caretEnd: caret + Number(text[caret] === "□"),
            }),
          );
        } else {
          body.textContent = text + "|";
        }
      }

      function insertTok(tok, isFrac = false) {
        const d = { draft: text, caret };
        Screen.draftInsert(d, tok, isFrac);
        text = d.draft;
        caret = d.caret;
        render();
      }

      Screen.handler = (id, mod, _t, origRawId) => {
        if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
          return false;
        if (id === "ac") {
          text = "";
          caret = 0;
          render();
          return true;
        }
        if (id === "left" || id === "right" || id === "up" || id === "down") {
          const d = { draft: text, caret };
          Screen.draftMove(d, id);
          caret = d.caret;
          render();
          return true;
        }
        if (id === "del") {
          const d = { draft: text, caret };
          Screen.draftDelete(d);
          text = d.draft;
          caret = d.caret;
          render();
          return true;
        }
        if (id === "equals") {
          const trimmed = text.trim();
          if (fnKey === "f") {
            if (!trimmed) fail("Enter f(x).");
            Calc.parse(trimmed);
            book.f = trimmed;
            U.save();
            if (twoFn) openFuncPrompt("g");
            else openRangeStep();
          } else {
            if (trimmed) Calc.parse(trimmed);
            book.g = trimmed;
            U.save();
            openRangeStep();
          }
          return true;
        }
        if (mod === "shift" && id === "7") {
          constantPicker(null, (tok) => insertTok(tok));
          return true;
        }
        if (mod === "shift" && id === "8") {
          conversionPicker(null, (tok) => insertTok(tok));
          return true;
        }
        if (id === "frac" && !mod) {
          insertTok("/", true);
          return true;
        }
        const tok = Screen.resolveToken(origRawId, id, mod);
        if (tok !== null) {
          insertTok(tok);
          return true;
        }
        playErrorSound();
        return true;
      };
      render();
    }

    openFuncPrompt("f");
  }

  // --- MODE 10 (Equation/Func) & MODE 11 (Inequality) — EX Pages 40–45 & CW User's Guide pp. 99–108 ---
  function openSimulEditor(U, unknowns) {
    const isCW = U.state.model === "fx-991cw";
    const book = (U.state.books[9] ||= {});
    const vars = ["x", "y", "z", "w"].slice(0, unknowns);
    const key = "simul" + unknowns;
    const grid = (book[key] ||= Array.from({ length: unknowns }, () =>
      Array(unknowns + 1).fill(0),
    ));
    let r = 0,
      c = 0,
      leftCol = 0,
      editing = false,
      draft = "",
      draftCaret = 0;
    const totalCols = unknowns + 1;
    const visCols = Math.min(totalCols, 3);
    const p = openPanel("Simul Equation");
    dialog.dataset.panel = "casio";

    function commitDraft() {
      if (!editing) return;
      if (draft.trim() !== "") {
        grid[r][c] = real(Calc.evaluate(draft.trim(), U.ctx()));
        U.save();
      }
      editing = false;
      draft = "";
      draftCaret = 0;
    }

    function openCwSimulUnknowns() {
      cwMenu(
        "Simul Equation",
        [2, 3, 4].map((n) => ({
          label: n + " Unknowns",
          onSelect: () => openSimulEditor(U, n),
        })),
        {
          isSubmenu: true,
          onBack: () => openEquationMenu(U),
          lockAppMenu: true,
          startIndex: unknowns - 2,
        },
      );
    }

    function solveSystem() {
      commitDraft();
      const a = new mlMatrix.Matrix(grid.map((row) => row.slice(0, -1))),
        b = mlMatrix.Matrix.columnVector(grid.map((row) => row.at(-1)));
      const rank = (m) =>
        new mlMatrix.SingularValueDecomposition(m, { autoTranspose: true }).rank;
      if (rank(a) < unknowns) {
        const msg =
          rank(new mlMatrix.Matrix(grid)) > rank(a)
            ? "No Solution"
            : "Infinite Solution";
        U.record("Simul Equation", msg, msg, null);
        casioValuePages("Simul Equation", [{ label: "", text: msg }], {
          onAc: () => openSimulEditor(U, unknowns),
          onBack: () => openSimulEditor(U, unknowns),
          onOptn: isCW ? undefined : () => openEquationMenu(U),
        });
        return;
      }
      const vals = mlMatrix.solve(a, b).to1DArray();
      const fmt = (v) => Calc.format(v, U.state.settings);
      U.record("Simul Equation", vals[0], "x = " + fmt(vals[0]), null);
      casioValuePages(
        "Simul Equation",
        vals.map((v, i) => ({ label: vars[i] + "=", value: v })),
        {
          onAc: () => openSimulEditor(U, unknowns),
          onBack: () => openSimulEditor(U, unknowns),
          onFinish: () => openSimulEditor(U, unknowns),
          onOptn: isCW ? undefined : () => openEquationMenu(U),
        },
      );
    }

    function render() {
      if (c < leftCol) leftCol = c;
      if (c >= leftCol + visCols) leftCol = c - visCols + 1;
      lcdNavArrows =
        (leftCol > 0 ? "◀" : "") + (leftCol + visCols < totalCols ? "▶" : "");
      indicators();
      p.replaceChildren();
      const shell = el("div", p, "", "coef-shell");
      const body = el("div", shell, "", "coef-body simul-body");
      const gridWrap = el("div", body, "", "simul-grid-wrap");
      // Authentic full-height crisp SVG curly brace spanning ALL equation rows (Photo 10 LEFT!)
      const braceWrap = el("div", gridWrap, "", "simul-brace-wrap");
      braceWrap.innerHTML =
        '<svg class="simul-brace-svg" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">' +
        '<path d="M9 1.5 L5.5 5 L5.5 46 L2 50 L5.5 54 L5.5 95 L9 98.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="miter" stroke-linecap="square"/>' +
        "</svg>";
      const rowsEl = el("div", gridWrap, "", "simul-rows");
      rowsEl.style.setProperty("--simul-cols", String(visCols));
      for (let i = 0; i < unknowns; i++) {
        const line = el("div", rowsEl, "", "simul-line");
        for (let j = leftCol; j < leftCol + visCols; j++) {
          const colSlot = el("div", line, "", "simul-slot");
          if (j === unknowns) {
            el("span", colSlot, "=", "simul-op simul-eq-op");
          }
          const cell = el("div", colSlot, "", "simul-cell");
          if (typeof renderCompactNumber === "function") {
            cell.append(
              renderCompactNumber(grid[i][j], { maxChars: 6, sciDigits: 1 }),
            );
          } else {
            cell.textContent = fmt(grid[i][j]);
          }
          if (i === r && j === c) cell.setAttribute("aria-current", "true");
          if (j < unknowns) {
            el("span", colSlot, vars[j], "simul-var");
            if (j < unknowns - 1 && j < leftCol + visCols - 1) {
              el("span", colSlot, "+", "simul-op");
            }
          }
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
          foot.textContent = draft + "|";
        }
      } else {
        const txt = exactDisplay(grid[r][c], false);
        const m = typesetAnswer(txt, U.state.settings.output.startsWith("Math"));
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
      if (isCW && origRawId === "cw_var" && !mod) {
        if (typeof cwVariableMenu === "function") {
          if (editing) {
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
      if (isCW && origRawId === "cw_catalog" && !mod) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({
            overlay: true,
            onInsert: (tok) => {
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
            },
          });
          return true;
        }
      }
      if (id === "optn" && !mod) {
        commitDraft();
        if (!isCW) openEquationMenu(U);
        return true;
      }
      if (isCW && origRawId === "cw_back") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else {
          openCwSimulUnknowns();
        }
        return true;
      }
      if (id === "ac") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (isCW) {
          // User's Guide p.100: AC in Coefficient Editor clears all coefficients to zero
          for (let i = 0; i < unknowns; i++)
            for (let j = 0; j <= unknowns; j++) grid[i][j] = 0;
          r = 0;
          c = 0;
          U.save();
          render();
        } else {
          r = 0;
          c = 0;
          render();
        }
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
        if (id === "up") r = (r - 1 + unknowns) % unknowns;
        if (id === "down") r = (r + 1) % unknowns;
        if (id === "left") c = (c - 1 + unknowns + 1) % (unknowns + 1);
        if (id === "right") c = (c + 1) % (unknowns + 1);
        render();
        return true;
      }
      if (id === "equals") {
        if (editing) {
          commitDraft();
          if (c < unknowns) c++;
          else if (r + 1 < unknowns) {
            r++;
            c = 0;
          } else {
            solveSystem();
            return true;
          }
          render();
        } else {
          solveSystem();
        }
        return true;
      }
      if (id === "del") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          Screen.draftDelete(d);
          draft = d.draft;
          draftCaret = d.caret;
        } else {
          editing = true;
          draft = "";
          draftCaret = 0;
        }
        render();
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
  }

  function polyBanner(degree, op = "") {
    const terms =
      degree === 2
        ? "ax²+bx+c"
        : degree === 3
          ? "ax³+bx²+cx+d"
          : "ax⁴+bx³+cx²+dx+e";
    return terms + (op ? op + "0" : "");
  }

  function openPolyEditor(U, degree, ineqOp = null) {
    const isCW = U.state.model === "fx-991cw";
    const modeIdx = ineqOp ? 10 : 9;
    const book = (U.state.books[modeIdx] ||= {});
    const key = "poly" + degree + (ineqOp || "");
    const coeffs = (book[key] ||= Array(degree + 1).fill(0));
    const powers =
      degree === 2
        ? ["x²", "x", ""]
        : degree === 3
          ? ["x³", "x²", "x", ""]
          : ["x⁴", "x³", "x²", "x", ""];
    let c = 0,
      editing = false,
      draft = "",
      draftCaret = 0;
    const p = openPanel(ineqOp ? "Inequality" : "Polynomial");
    dialog.dataset.panel = "casio";

    function openCwPolyDegreeMenu() {
      cwMenu(
        "Polynomial",
        [2, 3, 4].map((d) => ({
          label: polyBanner(d),
          onSelect: () => openPolyEditor(U, d),
        })),
        {
          isSubmenu: true,
          onBack: () => openEquationMenu(U),
          lockAppMenu: true,
          startIndex: degree - 2,
        },
      );
    }

    function openCwIneqSymbolMenu() {
      const base = polyBanner(degree);
      const ops = [">", "<", "≥", "≤"];
      cwMenu(
        "Inequality Form",
        ops.map((op) => ({
          label: base + op + "0",
          onSelect: () => openPolyEditor(U, degree, op),
        })),
        {
          isSubmenu: true,
          onBack: () => openInequalityMenu(U),
          lockAppMenu: true,
          startIndex: Math.max(0, ops.indexOf(ineqOp)),
        },
      );
    }

    function openCwPolyTools() {
      const cplxOn = U.state.settings.equationComplex !== false;
      cwMenu(
        "Polynomial Tools",
        [
          {
            label: "Complex Roots",
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Complex Roots",
                [
                  {
                    label: "On",
                    radio: true,
                    checked: cplxOn,
                    onSelect: () => {
                      U.state.settings.equationComplex = true;
                      U.save();
                      openPolyEditor(U, degree);
                    },
                  },
                  {
                    label: "Off",
                    radio: true,
                    checked: !cplxOn,
                    onSelect: () => {
                      U.state.settings.equationComplex = false;
                      U.save();
                      openPolyEditor(U, degree);
                    },
                  },
                ],
                { overlay: true, isSubmenu: true, popup: true },
              );
            },
          },
        ],
        { overlay: true, isSubmenu: true, popup: true },
      );
    }

    function commitDraft() {
      if (!editing) return;
      if (draft.trim() !== "") {
        coeffs[c] = real(Calc.evaluate(draft.trim(), U.ctx()));
        U.save();
      }
      editing = false;
      draft = "";
      draftCaret = 0;
    }

    function solvePoly() {
      commitDraft();
      const fmt = (v) => Calc.format(v, U.state.settings);
      if (ineqOp) {
        const opASCII = { ">": ">", "<": "<", "≥": ">=", "≤": "<=" }[ineqOp];
        const exactFmt = (x) =>
          U.state.settings.output.includes("exact")
            ? Calc.exact(x)?.text || fmt(x)
            : fmt(x);
        const normSpecial = (s) =>
          isCW
            ? s
                .replace(/^No solution$/, "No Solution")
                .replace(/^All real numbers$/, "All Real Numbers")
            : s;
        const solExact = normSpecial(
          inequality(coeffs, opASCII, exactFmt, true)
            .replaceAll("  or  ", ", ")
            .replaceAll(" < ", "<")
            .replaceAll(" ≤ ", "≤"),
        );
        const solDec = normSpecial(
          inequality(coeffs, opASCII, fmt, true)
            .replaceAll("  or  ", ", ")
            .replaceAll(" < ", "<")
            .replaceAll(" ≤ ", "≤"),
        );
        // Build symbolic template banner like "x≤a, b≤x" (User's Guide p. 108)
        const letters = ["a", "b", "c", "d"];
        let li = 0;
        const isSpecial =
          /^No [Ss]olution$|^All [Rr]eal [Nn]umbers$/.test(solExact);
        const formBanner = isSpecial
          ? polyBanner(degree, ineqOp)
          : solExact.replace(
              /[−-]?\d+(?:\.\d+)?(?:\/\d+)?(?:√\d+)?/g,
              () => letters[li++] || "k",
            );
        U.record("Inequality", solExact, solExact, null);
        let showDec = U.state.settings.output.includes("decimal");
        casioValuePages(
          "Inequality",
          [{ banner: formBanner, label: "", text: showDec ? solDec : solExact }],
          {
            onAc: () => openPolyEditor(U, degree, ineqOp),
            onBack: () => openPolyEditor(U, degree, ineqOp),
            onFinish: () => openPolyEditor(U, degree, ineqOp),
            onOptn: isCW ? undefined : () => openInequalityMenu(U),
            onFormat: isCW
              ? () => {
                  cwMenu(
                    "FORMAT",
                    [
                      {
                        label: "Standard",
                        onSelect: () => {
                          showDec = false;
                          const valEl = p.querySelector(".casio-screen-val");
                          if (valEl) valEl.textContent = solExact;
                        },
                      },
                      {
                        label: "Decimal",
                        onSelect: () => {
                          showDec = true;
                          const valEl = p.querySelector(".casio-screen-val");
                          if (valEl) valEl.textContent = solDec;
                        },
                      },
                    ],
                    { overlay: true, isSubmenu: true },
                  );
                }
              : undefined,
          },
        );
        // Allow S⇔D toggling between exact and decimal inequality (EX/ES)
        const prevHandler = Screen.handler;
        Screen.handler = (id, mod, target, origRawId) => {
          if (id === "sd") {
            showDec = !showDec;
            const valEl = p.querySelector(".casio-screen-val");
            if (valEl) valEl.textContent = showDec ? solDec : solExact;
            return true;
          }
          return prevHandler(id, mod, target, origRawId);
        };
        return;
      }

      const roots = polynomial(coeffs).filter(
        (v) => U.state.settings.equationComplex !== false || v.im === 0,
      );
      if (!roots.length) {
        casioValuePages(
          "Polynomial",
          [
            {
              banner: polyBanner(degree, "="),
              text: isCW ? "No Real Roots" : "No Real Root",
            },
          ],
          {
            onAc: () => openPolyEditor(U, degree),
            onBack: () => openPolyEditor(U, degree),
            onFinish: () => openPolyEditor(U, degree),
            onOptn: isCW ? () => openCwPolyTools() : () => openEquationMenu(U),
          },
        );
        return;
      }
      const sub = ["₁", "₂", "₃", "₄"];
      const banner =
        degree === 4 ? "ax⁴+bx³+····+e=0" : polyBanner(degree, "=");
      const items = roots.map((v, i) => ({
        banner,
        label: "x" + (sub[i] || i + 1) + "=",
        value: v,
      }));
      if (degree === 2) {
        const [a, b, k] = coeffs;
        const h = -b / (2 * a);
        const yv = k - (b * b) / (4 * a);
        const ext = a > 0 ? (isCW ? "Min" : "Minimum") : isCW ? "Max" : "Maximum";
        items.push(
          { banner: ext + " of y=ax²+bx+c", label: "x=", value: h },
          { banner: ext + " of y=ax²+bx+c", label: "y=", value: yv },
        );
      } else if (degree === 3 && isCW) {
        // User's Guide p. 101: Cubic local max / local min coordinates (or "No Local Max/Min")
        const [a, b, k, d] = coeffs;
        const disc = b * b - 3 * a * k;
        if (disc > 1e-12) {
          const sq = Math.sqrt(disc);
          const xsCrit = [(-b - sq) / (3 * a), (-b + sq) / (3 * a)];
          const evalCubic = (x) => ((a * x + b) * x + k) * x + d;
          xsCrit.forEach((xc) => {
            const secondDeriv = 6 * a * xc + 2 * b;
            const labelExt = secondDeriv < 0 ? "Local Max" : "Local Min";
            items.push(
              { banner: labelExt + " of y=ax³+…", label: "x=", value: xc },
              {
                banner: labelExt + " of y=ax³+…",
                label: "y=",
                value: evalCubic(xc),
              },
            );
          });
        } else {
          items.push({
            banner: "y=ax³+bx²+cx+d",
            label: "",
            text: "No Local Max/Min",
          });
        }
      }
      U.record("Polynomial", roots[0], "x₁ = " + fmt(roots[0]), null);
      casioValuePages("Polynomial", items, {
        onAc: () => openPolyEditor(U, degree),
        onBack: () => openPolyEditor(U, degree),
        onFinish: () => openPolyEditor(U, degree),
        onOptn: isCW ? () => openCwPolyTools() : () => openEquationMenu(U),
        complexIndicator: U.state.settings.equationComplex !== false,
      });
    }

    function render() {
      p.replaceChildren();
      lcdNavArrows = "";
      lcdForceComplex =
        !ineqOp && U.state.settings.equationComplex !== false;
      indicators();
      const shell = el("div", p, "", "coef-shell");
      el("div", shell, polyBanner(degree, ineqOp || ""), "coef-banner");
      const body = el("div", shell, "", "coef-body coef-poly-body");
      const rowsEl = el("div", body, "", "coef-poly-rows");
      const row1Count = Math.min(3, degree + 1);
      const makeRow = (startIdx, endIdx, leadingPlus) => {
        const line = el("div", rowsEl, "", "coef-poly-line");
        for (let j = startIdx; j < endIdx; j++) {
          const term = el("span", line, "", "coef-term");
          if (leadingPlus && j === startIdx) {
            el("span", term, "+", "coef-op");
          }
          const cell = btn(
            term,
            fmt(coeffs[j]),
            () => {
              commitDraft();
              c = j;
              render();
            },
            "coef-cell",
          );
          if (j === c) cell.setAttribute("aria-current", "true");
          if (powers[j]) el("span", term, powers[j], "coef-var");
          if (j < endIdx - 1) el("span", term, "+", "coef-op");
        }
      };
      makeRow(0, row1Count, false);
      if (degree + 1 > 3) {
        makeRow(3, degree + 1, true);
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
          foot.textContent = draft + "|";
        }
      } else {
        const txt = exactDisplay(coeffs[c], false);
        const m = typesetAnswer(txt, U.state.settings.output.startsWith("Math"));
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
      if (isCW && origRawId === "cw_var" && !mod) {
        if (typeof cwVariableMenu === "function") {
          if (editing) {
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
            cwVariableMenu({ overlay: true, storeValue: coeffs[c] });
          }
          return true;
        }
      }
      if (isCW && origRawId === "cw_catalog" && !mod) {
        if (typeof cwCatalogMenu === "function") {
          cwCatalogMenu({
            overlay: true,
            onInsert: (tok) => {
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
            },
          });
          return true;
        }
      }
      if (id === "optn" && !mod) {
        commitDraft();
        if (isCW) {
          if (!ineqOp) openCwPolyTools();
        } else if (ineqOp) openInequalityMenu(U);
        else openEquationMenu(U);
        return true;
      }
      if (isCW && origRawId === "cw_back") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (ineqOp) {
          openCwIneqSymbolMenu();
        } else {
          openCwPolyDegreeMenu();
        }
        return true;
      }
      if (id === "ac") {
        if (editing) {
          editing = false;
          draft = "";
          draftCaret = 0;
          render();
        } else if (isCW) {
          // User's Guide pp. 102, 108: AC clears all coefficients to zero
          for (let j = 0; j <= degree; j++) coeffs[j] = 0;
          c = 0;
          U.save();
          render();
        } else {
          c = 0;
          render();
        }
        return true;
      }
      if (id === "left" || id === "right") {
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
        c = (c + (id === "left" ? -1 : 1) + degree + 1) % (degree + 1);
        render();
        return true;
      }
      if (id === "up" || id === "down") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          if (Screen.draftMove(d, id)) {
            draftCaret = d.caret;
            render();
            return true;
          }
          if (draft.includes("□")) return true;
        }
        if (degree >= 3) {
          commitDraft();
          c = c < 3 ? Math.min(degree, c + 3) : c - 3;
          render();
          return true;
        }
        return true;
      }
      if (id === "equals") {
        if (editing) {
          commitDraft();
          c = (c + 1) % (degree + 1);
          render();
        } else {
          solvePoly();
        }
        return true;
      }
      if (id === "del") {
        if (editing) {
          const d = { draft, caret: draftCaret };
          Screen.draftDelete(d);
          draft = d.draft;
          draftCaret = d.caret;
        } else {
          editing = true;
          draft = "";
          draftCaret = 0;
        }
        render();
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
  }

  function openEquationMenu(U) {
    if (U.state.model === "fx-991cw") {
      // Exact CASIO fx-991CW Equation menu (Photo 1 & User's Guide pp. 99-107)
      cwMenu(
        "Equation",
        [
          {
            label: "Simul Equation",
            onSelect: () =>
              cwMenu(
                "Simul Equation",
                [2, 3, 4].map((n) => ({
                  label: n + " Unknowns",
                  onSelect: () => openSimulEditor(U, n),
                })),
                {
                  isSubmenu: true,
                  onBack: () => openEquationMenu(U),
                  lockAppMenu: true,
                },
              ),
          },
          {
            label: "Polynomial",
            onSelect: () =>
              cwMenu(
                "Polynomial",
                [2, 3, 4].map((d) => ({
                  label: polyBanner(d),
                  onSelect: () => openPolyEditor(U, d),
                })),
                {
                  isSubmenu: true,
                  onBack: () => openEquationMenu(U),
                  lockAppMenu: true,
                },
              ),
          },
          {
            label: "Solver",
            onSelect: () => U.openCwSolver?.(),
          },
        ],
        { lockAppMenu: true },
      );
      return;
    }
    if (U.state.model === "fx-991es-plus") {
      // Exact CASIO fx-991ES PLUS 4-item EQN menu (Manual p. 59)
      casioMenu(
        "EQN",
        [
          [
            ["1", "anX+bnY=cn", () => openSimulEditor(U, 2)],
            ["2", "anX+bnY+cnZ=dn", () => openSimulEditor(U, 3)],
            ["3", "aX²+bX+c=0", () => openPolyEditor(U, 2)],
            ["4", "aX³+bX²+cX+d=0", () => openPolyEditor(U, 3)],
          ],
        ],
        { closeOnPick: false, onAc: () => openSimulEditor(U, 2) },
      );
      return;
    }
    casioMenu(
      "Equation/Func",
      [
        [
          [
            "1",
            "Simul Equation",
            () =>
              casioPromptRange(
                "Simul Equation",
                "Simul Equation\nNumber of\nUnknowns?",
                2,
                4,
                (n) => openSimulEditor(U, n),
                { onAc: () => openSimulEditor(U, 2) },
              ),
          ],
          [
            "2",
            "Polynomial",
            () =>
              casioPromptRange(
                "Polynomial",
                "Polynomial\nDegree?",
                2,
                4,
                (d) => openPolyEditor(U, d),
                { onAc: () => openPolyEditor(U, 2) },
              ),
          ],
        ],
      ],
      { closeOnPick: false, onAc: () => openSimulEditor(U, 2) },
    );
  }

  function openInequalityMenu(U) {
    if (U.state.model === "fx-991cw") {
      // Exact CASIO fx-991CW Inequality menu (Photo 7 & User's Guide pp. 107-108)
      cwMenu(
        "Inequality",
        [2, 3, 4].map((d) => ({
          label: polyBanner(d),
          onSelect: () => {
            const base = polyBanner(d);
            cwMenu(
              "Inequality Form",
              [">", "<", "≥", "≤"].map((op) => ({
                label: base + op + "0",
                onSelect: () => openPolyEditor(U, d, op),
              })),
              {
                isSubmenu: true,
                onBack: () => openInequalityMenu(U),
                lockAppMenu: true,
              },
            );
          },
        })),
        { lockAppMenu: true },
      );
      return;
    }
    casioPromptRange(
      "Inequality",
      "Polynomial\nDegree?",
      2,
      4,
      (d) => {
        const base = polyBanner(d);
        casioMenu(
          "Inequality Form",
          [
            [
              ["1", base + ">0", () => openPolyEditor(U, d, ">")],
              ["2", base + "<0", () => openPolyEditor(U, d, "<")],
              ["3", base + "≥0", () => openPolyEditor(U, d, "≥")],
              ["4", base + "≤0", () => openPolyEditor(U, d, "≤")],
            ],
          ],
          { isSubmenu: true, onAc: () => openPolyEditor(U, d, ">") },
        );
      },
      { onAc: () => openPolyEditor(U, 2, ">") },
    );
  }

  // --- MODE 12 (Ratio) — Photo 9 LEFT & User's Guide pp. 128–129 ---
  function openRatioMenu(U) {
    const isCW = U.state.model === "fx-991cw";
    const book = (U.state.books[11] ||= {
      a: "1",
      b: "1",
      c: "1",
      d: "1",
    });
    const runRatio = (third, resetToOne = false) => {
      if (resetToOne) {
        book.a = "1";
        book.b = "1";
        book.c = "1";
        book.d = "1";
      }
      const title = third ? "A:B=X:D" : "A:B=C:X";
      if (isCW) {
        casioForm(
          "Ratio",
          title,
          [
            { key: "a", label: "A", value: book.a ?? "1" },
            { key: "b", label: "B", value: book.b ?? "1" },
            third
              ? { key: "d", label: "D", value: book.d ?? "1" }
              : { key: "c", label: "C", value: book.c ?? "1" },
          ],
          (vals) => {
            book.a = vals.a;
            book.b = vals.b;
            if (third) book.d = vals.d;
            else book.c = vals.c;
            U.save();
            const A = real(Calc.evaluate(vals.a, U.ctx())),
              B = real(Calc.evaluate(vals.b, U.ctx())),
              V = real(Calc.evaluate(third ? vals.d : vals.c, U.ctx()));
            if (A === 0 || B === 0 || V === 0) fail("Math ERROR.");
            const x = third ? (A * V) / B : (B * V) / A;
            const fmt = (v) => Calc.format(v, U.state.settings);
            U.record(title, x, "X = " + fmt(x), null);
            casioValuePages("Ratio", [{ banner: title, label: "X=", value: x }], {
              onAc: () => runRatio(third, false),
              onBack: () => runRatio(third, false),
              onFinish: () => runRatio(third, false),
            });
          },
          {
            onAc: () => runRatio(third, true),
            onBack: () => openRatioMenu(U),
          },
        );
        return;
      }

      // Authentic Casio fx-991EX horizontal underlined ratio editor (Photo 9 LEFT!)
      const keys = third ? ["a", "b", "d"] : ["a", "b", "c"];
      const vals = keys.map((k) => {
        const n = Number(book[k]);
        return Number.isFinite(n) ? n : 1;
      });
      let idx = 0,
        editing = false,
        draft = "",
        draftCaret = 0;
      const p = openPanel("Ratio");
      dialog.dataset.panel = "casio";

      function commitDraft() {
        if (!editing) return;
        if (draft.trim() !== "") {
          vals[idx] = real(Calc.evaluate(draft.trim(), U.ctx()));
          book[keys[idx]] = String(vals[idx]);
          U.save();
        }
        editing = false;
        draft = "";
        draftCaret = 0;
      }

      function solveRatio() {
        commitDraft();
        const [A, B, V] = vals;
        if (A === 0 || B === 0 || V === 0) fail("Math ERROR.");
        const x = third ? (A * V) / B : (B * V) / A;
        const fmt = (v) => Calc.format(v, U.state.settings);
        U.record(title, x, "X = " + fmt(x), null);
        casioValuePages("Ratio", [{ banner: title, label: "X=", value: x }], {
          onAc: () => runRatio(third, false),
          onBack: () => runRatio(third, false),
          onFinish: () => runRatio(third, false),
          onOptn: () => openRatioMenu(U),
        });
      }

      function render() {
        p.replaceChildren();
        lcdNavArrows = "";
        indicators();
        const shell = el("div", p, "", "coef-shell ratio-shell");
        const mid = el("div", shell, "", "ratio-mid");
        const addSlot = (slotIdx) => {
          const box = el("span", mid, "", "ratio-slot");
          if (slotIdx === idx) box.setAttribute("aria-current", "true");
          if (typeof renderCompactNumber === "function") {
            box.append(
              renderCompactNumber(vals[slotIdx], { maxChars: 6, sciDigits: 1 }),
            );
          } else {
            box.textContent = fmt(vals[slotIdx]);
          }
        };
        addSlot(0);
        el("span", mid, ":", "ratio-sep");
        addSlot(1);
        el("span", mid, "=", "ratio-eq");
        if (third) {
          el("span", mid, "X:", "ratio-x");
          addSlot(2);
        } else {
          addSlot(2);
          el("span", mid, ":X", "ratio-x");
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
            foot.textContent = draft + "|";
          }
        } else {
          const txt = exactDisplay(vals[idx], false);
          const m = typesetAnswer(txt, U.state.settings.output.startsWith("Math"));
          if (m) foot.append(m);
          else foot.textContent = txt;
        }
      }

      Screen.handler = (id, mod, _t, origRawId) => {
        if (id === "menu" || id === "on" || (mod === "shift" && id === "ac"))
          return false;
        if (id === "optn" && !mod) {
          commitDraft();
          openRatioMenu(U);
          return true;
        }
        if (id === "ac") {
          if (editing) {
            editing = false;
            draft = "";
            draftCaret = 0;
            render();
          } else {
            idx = 0;
            render();
          }
          return true;
        }
        if (id === "left" || id === "right" || id === "up" || id === "down") {
          if (editing) {
            const d = { draft, caret: draftCaret };
            if (Screen.draftMove(d, id)) {
              draftCaret = d.caret;
              render();
              return true;
            }
            if (draft.includes("□")) return true;
          }
          if (id === "left" || id === "right") {
            commitDraft();
            idx = (idx + (id === "left" ? -1 : 1) + 3) % 3;
            render();
          }
          return true;
        }
        if (id === "equals") {
          if (editing) {
            commitDraft();
            if (idx < 2) {
              idx++;
              render();
            } else {
              solveRatio();
            }
          } else {
            solveRatio();
          }
          return true;
        }
        if (id === "del") {
          if (editing) {
            const d = { draft, caret: draftCaret };
            Screen.draftDelete(d);
            draft = d.draft;
            draftCaret = d.caret;
          } else {
            editing = true;
            draft = "";
            draftCaret = 0;
          }
          render();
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
    if (isCW) {
      cwMenu(
        "Ratio",
        [
          { label: "A:B=X:D", onSelect: () => runRatio(true, true) },
          { label: "A:B=C:X", onSelect: () => runRatio(false, true) },
        ],
        { lockAppMenu: true },
      );
      return;
    }
    casioMenu(
      "Ratio",
      [
        [
          ["1", "A:B=X:D", () => runRatio(true)],
          ["2", "A:B=C:X", () => runRatio(false)],
        ],
      ],
      { closeOnPick: false, onAc: () => runRatio(true) },
    );
  }

  // --- MODE 13 (fx-991CW Exclusive: Math Box — User's Guide pp. 129–136) ---
  function seededRng(sameResult) {
    if (sameResult === "Off") return () => Math.random();
    let s =
      sameResult === "#1"
        ? 0x13579bdf
        : sameResult === "#2"
          ? 0x2468ace1
          : 0x369cf258;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function openMathBox(U) {
    const book = (U.state.books[12] ||= {
      dice: 1,
      coins: 1,
      attempts: 5,
      sameResult: "Off",
    });

    const openDiceParams = (startIdx = 0) => {
      const diceCount = Number(book.dice) || 1;
      const attempts = Number(book.attempts) || 5;
      const sameRes = book.sameResult || "Off";
      cwMenu(
        "Dice Roll",
        [
          {
            label: "Dice",
            rightText: ":" + diceCount,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Dice",
                [1, 2, 3].map((n) => ({
                  label: n + " Dice",
                  onSelect: () => {
                    book.dice = n;
                    U.save();
                    openDiceParams(0);
                  },
                })),
                { overlay: true, isSubmenu: true, startIndex: diceCount - 1 },
              );
            },
          },
          {
            label: "Attempts",
            rightText: ":" + attempts,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              casioForm(
                "Attempts",
                "Attempts (1~250)",
                [{ key: "n", label: "Attempts", value: String(attempts) }],
                (vals) => {
                  const n = integer(Calc.evaluate(vals.n, U.ctx()), 1, 250);
                  book.attempts = n;
                  U.save();
                  openDiceParams(1);
                },
                {
                  overlay: true,
                  cwExecute: true,
                  executeLabel: "Confirm",
                  onBack: () => openDiceParams(1),
                },
              );
            },
          },
          {
            label: "Same Result",
            rightText: ":" + sameRes,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              const opts = ["Off", "#1", "#2", "#3"];
              cwMenu(
                "Same Result",
                opts.map((opt) => ({
                  label: opt,
                  onSelect: () => {
                    book.sameResult = opt;
                    U.save();
                    openDiceParams(2);
                  },
                })),
                {
                  overlay: true,
                  isSubmenu: true,
                  startIndex: Math.max(0, opts.indexOf(sameRes)),
                },
              );
            },
          },
          {
            label: "Execute",
            confirmStyle: true,
            onSelect: () => {
              const rng = seededRng(sameRes);
              const trials = [];
              for (let i = 0; i < attempts; i++) {
                const rolls = Array.from(
                  { length: diceCount },
                  () => 1 + Math.floor(rng() * 6),
                );
                const sum = rolls.reduce((s, v) => s + v, 0);
                const diff = diceCount === 2 ? Math.abs(rolls[0] - rolls[1]) : 0;
                trials.push({ rolls, sum, diff });
              }
              U.record(
                "Dice Roll (" + diceCount + "×" + attempts + ")",
                attempts,
                attempts + " rolls",
                null,
              );
              const showResultType = () => {
                const showList = () => {
                  const cols =
                    diceCount === 1
                      ? ["A"]
                      : diceCount === 2
                        ? ["A", "B", "Sum", "Diff"]
                        : ["A", "B", "C", "Sum"];
                  const rows = trials.map((t) =>
                    diceCount === 1
                      ? [String(t.rolls[0])]
                      : diceCount === 2
                        ? [
                            String(t.rolls[0]),
                            String(t.rolls[1]),
                            String(t.sum),
                            String(t.diff),
                          ]
                        : [
                            String(t.rolls[0]),
                            String(t.rolls[1]),
                            String(t.rolls[2]),
                            String(t.sum),
                          ],
                  );
                  casioDataTable("Dice Roll List", cols, rows, {
                    maxRows: rows.length,
                    editableCols: 0,
                    onBack: () => showResultType(),
                    onAc: () => showResultType(),
                  });
                };
                const showRelFreq = (useDiff) => {
                  const lo = useDiff ? 0 : diceCount;
                  const hi = useDiff ? 5 : diceCount * 6;
                  const counts = new Map();
                  for (let v = lo; v <= hi; v++) counts.set(v, 0);
                  trials.forEach((t) => {
                    const k = useDiff ? t.diff : t.sum;
                    counts.set(k, (counts.get(k) || 0) + 1);
                  });
                  const rows = [...counts.entries()].map(([k, freq]) => [
                    String(k),
                    String(freq),
                    String(Number((freq / attempts).toFixed(4))),
                  ]);
                  casioDataTable(
                    "Relative Freq",
                    [useDiff ? "Diff" : "Sum", "Freq", "Rel Fr"],
                    rows,
                    {
                      maxRows: rows.length,
                      editableCols: 0,
                      sideLabel: "",
                      sideTitle: "Attempts\n" + attempts,
                      onBack: () => showResultType(),
                      onAc: () => showResultType(),
                    },
                  );
                };
                cwMenu(
                  "Result Type",
                  [
                    { label: "List", onSelect: showList },
                    {
                      label: "Relative Freq",
                      hasSubmenu: diceCount === 2,
                      onSelect: () => {
                        if (diceCount === 2) {
                          cwMenu(
                            "Relative Freq",
                            [
                              { label: "Sum", onSelect: () => showRelFreq(false) },
                              {
                                label: "Difference",
                                onSelect: () => showRelFreq(true),
                              },
                            ],
                            {
                              isSubmenu: true,
                              onBack: () => showResultType(),
                            },
                          );
                        } else {
                          showRelFreq(false);
                        }
                      },
                    },
                  ],
                  {
                    header: "Result Type",
                    isSubmenu: true,
                    onBack: () => openDiceParams(3),
                  },
                );
              };
              showResultType();
            },
          },
        ],
        {
          isSubmenu: true,
          onBack: () => openMathBox(U),
          startIndex: startIdx,
          lockAppMenu: true,
        },
      );
    };

    const openCoinParams = (startIdx = 0) => {
      const coinCount = Number(book.coins) || 1;
      const attempts = Number(book.attempts) || 5;
      const sameRes = book.sameResult || "Off";
      cwMenu(
        "Coin Toss",
        [
          {
            label: "Coins",
            rightText: ":" + coinCount,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              cwMenu(
                "Coins",
                [1, 2, 3].map((n) => ({
                  label: n + (n === 1 ? " Coin" : " Coins"),
                  onSelect: () => {
                    book.coins = n;
                    U.save();
                    openCoinParams(0);
                  },
                })),
                { overlay: true, isSubmenu: true, startIndex: coinCount - 1 },
              );
            },
          },
          {
            label: "Attempts",
            rightText: ":" + attempts,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              casioForm(
                "Attempts",
                "Attempts (1~250)",
                [{ key: "n", label: "Attempts", value: String(attempts) }],
                (vals) => {
                  const n = integer(Calc.evaluate(vals.n, U.ctx()), 1, 250);
                  book.attempts = n;
                  U.save();
                  openCoinParams(1);
                },
                {
                  overlay: true,
                  cwExecute: true,
                  executeLabel: "Confirm",
                  onBack: () => openCoinParams(1),
                },
              );
            },
          },
          {
            label: "Same Result",
            rightText: ":" + sameRes,
            hasSubmenu: true,
            keepOpen: true,
            onSelect: () => {
              const opts = ["Off", "#1", "#2", "#3"];
              cwMenu(
                "Same Result",
                opts.map((opt) => ({
                  label: opt,
                  onSelect: () => {
                    book.sameResult = opt;
                    U.save();
                    openCoinParams(2);
                  },
                })),
                {
                  overlay: true,
                  isSubmenu: true,
                  startIndex: Math.max(0, opts.indexOf(sameRes)),
                },
              );
            },
          },
          {
            label: "Execute",
            confirmStyle: true,
            onSelect: () => {
              const rng = seededRng(sameRes);
              const trials = [];
              for (let i = 0; i < attempts; i++) {
                const flips = Array.from(
                  { length: coinCount },
                  () => rng() < 0.5,
                );
                const heads = flips.filter(Boolean).length;
                trials.push({ flips, heads });
              }
              U.record(
                "Coin Toss (" + coinCount + "×" + attempts + ")",
                attempts,
                attempts + " tosses",
                null,
              );
              const showResultType = () => {
                const showList = () => {
                  const cols =
                    coinCount === 1
                      ? ["A"]
                      : coinCount === 2
                        ? ["A", "B", "●"]
                        : ["A", "B", "C", "●"];
                  const rows = trials.map((t) => {
                    const syms = t.flips.map((h) => (h ? "●" : "○"));
                    return coinCount === 1 ? syms : [...syms, String(t.heads)];
                  });
                  casioDataTable("Coin Toss List", cols, rows, {
                    maxRows: rows.length,
                    editableCols: 0,
                    onBack: () => showResultType(),
                    onAc: () => showResultType(),
                  });
                };
                const showRelFreq = () => {
                  let rows;
                  if (coinCount === 1) {
                    const hCount = trials.filter((t) => t.heads === 1).length;
                    const tCount = attempts - hCount;
                    rows = [
                      ["●", String(hCount), String(Number((hCount / attempts).toFixed(4)))],
                      ["○", String(tCount), String(Number((tCount / attempts).toFixed(4)))],
                    ];
                  } else {
                    const counts = Array(coinCount + 1).fill(0);
                    trials.forEach((t) => counts[t.heads]++);
                    rows = counts.map((cnt, h) => [
                      "●×" + h,
                      String(cnt),
                      String(Number((cnt / attempts).toFixed(4))),
                    ]);
                  }
                  casioDataTable("Relative Freq", ["Side", "Freq", "Rel Fr"], rows, {
                    maxRows: rows.length,
                    editableCols: 0,
                    sideLabel: "",
                    sideTitle: "Attempts\n" + attempts,
                    onBack: () => showResultType(),
                    onAc: () => showResultType(),
                  });
                };
                cwMenu(
                  "Result Type",
                  [
                    { label: "List", onSelect: showList },
                    { label: "Relative Freq", onSelect: showRelFreq },
                  ],
                  {
                    header: "Result Type",
                    isSubmenu: true,
                    onBack: () => openCoinParams(3),
                  },
                );
              };
              showResultType();
            },
          },
        ],
        {
          isSubmenu: true,
          onBack: () => openMathBox(U),
          startIndex: startIdx,
          lockAppMenu: true,
        },
      );
    };

    cwMenu(
      "Math Box",
      [
        { label: "Dice Roll", onSelect: () => openDiceParams(0) },
        { label: "Coin Toss", onSelect: () => openCoinParams(0) },
      ],
      { lockAppMenu: true },
    );
  }

  function open(id, U) {
    // On fx-991CW, Matrix (3) & Vector (4) open directly to the calculation screen with
    // "Press [TOOLS] to define Matrix./Vector." (Photos 2 & 3, User's Guide pp. 115, 122)!
    if (id === 3) {
      if (U.state.model === "fx-991cw") {
        U.refreshCwIdle?.();
        return;
      }
      return openMatrixDefine(U);
    }
    if (id === 4) {
      if (U.state.model === "fx-991cw") {
        U.refreshCwIdle?.();
        return;
      }
      return openVectorDefine(U);
    }
    if (id === 5) return openStatSelectType(U, false);
    if (id === 6) return openDistSelectType(U);
    if (id === 7) return spreadsheet();
    if (id === 8) return openTableMode(U);
    if (id === 9) return openEquationMenu(U);
    if (id === 10) return openInequalityMenu(U);
    if (id === 11) return openRatioMenu(U);
    if (id === 12) return openMathBox(U);
  }

  return {
    open,
    polynomial,
    realRoots,
    inequality,
    stats,
    statPredictors,
    sheetEvaluator,
    discreteProbability,
    openMatrixDefine,
    openMatrixEditor,
    openMatrixEditPicker,
    openVectorDefine,
    openVectorEditor,
    openVectorEditPicker,
    openCwMatrixList,
    openCwMatrixTools,
    openCwVectorList,
    openCwVectorTools,
    openCwStatRegTypePicker,
    openStatSelectType,
    openStatEditor,
    openStatCalcView,
    openStatRegView,
    openDistSelectType,
    openTableMode,
    openEquationMenu,
    openInequalityMenu,
    openRatioMenu,
    openMathBox,
  };
})();

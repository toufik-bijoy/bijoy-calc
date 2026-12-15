// Expressions are parsed into a small calculator-specific tree. No JavaScript evaluation.
const Calc = (() => {
  const fail = (message, pos) => {
    const err = new Error(message);
    if (Number.isInteger(pos)) err.pos = pos;
    throw err;
  };
  const real = (value) => {
    if (math.isComplex(value) && value.im === 0) value = value.re;
    if (typeof value !== "number" || !Number.isFinite(value))
      fail("A finite real number is required.");
    return value;
  };
  function integer(value, min = -Infinity, max = Infinity) {
    value = real(value);
    if (!Number.isInteger(value) || value < min || value > max)
      fail("Integer outside the allowed range.");
    return value;
  }

  // Fallback conversion table so engine.js can also run standalone before catalog.js loads.
  const FALLBACK_CONVERSIONS = [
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

  let convCache = null;
  function conversionTable() {
    if (convCache) return convCache;
    const rows =
      typeof CONVERSIONS !== "undefined" ? CONVERSIONS : FALLBACK_CONVERSIONS;
    const map = new Map();
    const list = [];
    for (const [a, b, f, o = 0] of rows) {
      const fwd = a + "▸" + b,
        rev = b + "▸" + a;
      map.set(fwd, { label: fwd, fn: (x) => x * f + o });
      map.set(rev, { label: rev, fn: (x) => (x - o) / f });
      list.push(fwd, rev);
    }
    // Also accept legacy labels (mi, US gal, UK gal, psi)
    const aliases = [
      ["mi▸km", "mile▸km"],
      ["km▸mi", "km▸mile"],
      ["nmi▸m", "n mile▸m"],
      ["m▸nmi", "m▸n mile"],
      ["US gal▸L", "gal(US)▸L"],
      ["L▸US gal", "L▸gal(US)"],
      ["UK gal▸L", "gal(UK)▸L"],
      ["L▸UK gal", "L▸gal(UK)"],
      ["psi▸kPa", "lbf/in²▸kPa"],
      ["kPa▸psi", "kPa▸lbf/in²"],
    ];
    for (const [alias, target] of aliases) {
      if (map.has(target)) {
        map.set(alias, map.get(target));
        list.push(alias);
      }
    }
    list.sort((a, b) => b.length - a.length);
    const rx = new RegExp(
      list.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"),
      "g",
    );
    convCache = { map, list, rx };
    return convCache;
  }

  const ENG_EXP = {
    f: -15,
    p: -12,
    n: -9,
    μ: -6,
    m: -3,
    k: 3,
    Μ: 6,
    G: 9,
    T: 12,
    P: 15,
    Ε: 18,
  };

  function constantScope() {
    return typeof CONSTANT_VALUES !== "undefined" ? CONSTANT_VALUES : {};
  }

  function displayOverride(source) {
    const s = String(source || "").trim();
    if (s.endsWith("▸r∠θ")) return "polar";
    if (s.endsWith("▸a+bi")) return "rect";
    return null;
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

  function balanceGroupParens(inner, isDenominator, innerMap, closeSrcPos) {
    let depth = 0;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth < 0) fail("Syntax ERROR", innerMap ? innerMap[i] : undefined);
      }
    }
    if (depth > 0) {
      if (isDenominator) fail("Syntax ERROR", closeSrcPos);
      return {
        text: inner + ")".repeat(depth),
        map: innerMap ? innerMap.concat(Array(depth).fill(closeSrcPos)) : null,
      };
    }
    return { text: inner, map: innerMap || null };
  }

  function splitTemplateArgs(inner, arity) {
    const splits = [];
    let pDepth = 0;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === "(") pDepth++;
      else if (ch === ")") pDepth = Math.max(0, pDepth - 1);
      else if (ch === "," && pDepth === 0) splits.push(i);
    }
    if (splits.length >= arity - 1) {
      const out = [];
      let prev = 0;
      for (const idx of splits) {
        out.push({ text: inner.slice(prev, idx), start: prev, end: idx });
        prev = idx + 1;
      }
      out.push({ text: inner.slice(prev), start: prev, end: inner.length });
      return out;
    }
    // Unclosed user `(` inside an argument: locate the last (arity - 1) template commas right-to-left
    const rtl = [];
    let rDepth = 0;
    for (let i = inner.length - 1; i >= 0 && rtl.length < arity - 1; i--) {
      const ch = inner[i];
      if (ch === ")") rDepth++;
      else if (ch === "(") rDepth = Math.max(0, rDepth - 1);
      else if (ch === "," && rDepth === 0) rtl.push(i);
    }
    rtl.reverse();
    const out = [];
    let prev = 0;
    for (const idx of rtl) {
      out.push({ text: inner.slice(prev, idx), start: prev, end: idx });
      prev = idx + 1;
    }
    out.push({ text: inner.slice(prev), start: prev, end: inner.length });
    return out;
  }

  function expandTemplateDelims(src) {
    let s = src;
    let map = Array.from({ length: src.length }, (_, i) => i);
    let guard = 0;
    while (s.includes("⟪") || s.includes("⟫")) {
      if (++guard > 200) fail("Syntax ERROR");
      // Locate an innermost ⟪...⟫ group; if it is the numerator of a fraction pair ⟪num⟫/⟪den⟫
      // whose denominator still contains nested ⟪...⟫, expand inside the denominator first so
      // the full fraction pair can be wrapped atomically as ((num)/(den)) (Casio Priority 4).
      let openIdx = -1;
      let closeIdx = -1;
      let searchFrom = 0;
      while (true) {
        const cIdx = s.indexOf("⟫", searchFrom);
        if (cIdx < 0) {
          if (closeIdx < 0) fail("Syntax ERROR");
          break;
        }
        const oIdx = s.lastIndexOf("⟪", cIdx);
        if (oIdx < 0) fail("Syntax ERROR");
        let fnS = oIdx;
        while (fnS > 0 && /[A-Za-z0-9_#]/.test(s[fnS - 1])) fnS--;
        const isFracNum =
          fnS === oIdx && s[cIdx + 1] === "/" && s[cIdx + 2] === "⟪";
        if (isFracNum) {
          const denNextClose = s.indexOf("⟫", cIdx + 3);
          if (denNextClose < 0) fail("Syntax ERROR");
          const denHasNested = s.indexOf("⟪", cIdx + 3) !== -1 && s.indexOf("⟪", cIdx + 3) < denNextClose;
          if (denHasNested) {
            // Defer this numerator until the nested ⟪...⟫ inside its denominator are expanded
            searchFrom = cIdx + 1;
            continue;
          }
        }
        openIdx = oIdx;
        closeIdx = cIdx;
        break;
      }

      let fnStart = openIdx;
      while (fnStart > 0 && /[A-Za-z0-9_#]/.test(s[fnStart - 1])) fnStart--;
      const name = s.slice(fnStart, openIdx);
      const callName = name.replace(/^\d+/, "");
      const fnName = (splitImplicitCall(callName)?.name ?? callName) || name;

      // Atomic stacked fraction pair: ⟪num⟫/⟪den⟫ -> ((num)/(den))
      if (!fnName && s[closeIdx + 1] === "/" && s[closeIdx + 2] === "⟪") {
        const denOpen = closeIdx + 2;
        const denClose = s.indexOf("⟫", denOpen + 1);
        if (denClose < 0) fail("Syntax ERROR");
        const numInner = s.slice(openIdx + 1, closeIdx);
        const numMap = map.slice(openIdx + 1, closeIdx);
        const numCloseSrc = map[closeIdx];
        const numRes = balanceGroupParens(numInner, false, numMap, numCloseSrc);

        const denInner = s.slice(denOpen + 1, denClose);
        const denMap = map.slice(denOpen + 1, denClose);
        const denCloseSrc = map[denClose];
        const denRes = balanceGroupParens(denInner, true, denMap, denCloseSrc);

        s =
          s.slice(0, openIdx) +
          "((" +
          numRes.text +
          ")/(" +
          denRes.text +
          "))" +
          s.slice(denClose + 1);
        map = [
          ...map.slice(0, openIdx),
          map[openIdx],
          map[openIdx],
          ...numRes.map,
          numCloseSrc,
          map[closeIdx + 1],
          map[denOpen],
          ...denRes.map,
          denCloseSrc,
          denCloseSrc,
          ...map.slice(denClose + 1),
        ];
        continue;
      }

      const isDen = !fnName && openIdx > 0 && s[openIdx - 1] === "/";
      const inner = s.slice(openIdx + 1, closeIdx);
      const innerMap = map.slice(openIdx + 1, closeIdx);
      const closeSrcPos = map[closeIdx];
      let fixedText;
      let fixedMap;
      if (fnName && TEMPLATE_ARITY[fnName]) {
        const parts = splitTemplateArgs(inner, TEMPLATE_ARITY[fnName]);
        const outTexts = [];
        fixedMap = [];
        parts.forEach((part, idx) => {
          const partMap = innerMap.slice(part.start, part.end);
          const partEndSrcPos =
            part.end < innerMap.length ? innerMap[part.end] : closeSrcPos;
          const res = balanceGroupParens(
            part.text,
            fnName === "mixed" && idx === 2,
            partMap,
            partEndSrcPos,
          );
          if (idx > 0) fixedMap.push(innerMap[part.start - 1] ?? closeSrcPos);
          outTexts.push(res.text);
          fixedMap.push(...res.map);
        });
        fixedText = outTexts.join(",");
      } else {
        const res = balanceGroupParens(inner, isDen, innerMap, closeSrcPos);
        fixedText = res.text;
        fixedMap = res.map;
      }
      s = s.slice(0, openIdx) + "(" + fixedText + ")" + s.slice(closeIdx + 1);
      map = [
        ...map.slice(0, openIdx),
        map[openIdx],
        ...fixedMap,
        closeSrcPos,
        ...map.slice(closeIdx + 1),
      ];
    }
    return s;
  }

  function tokens(source, base) {
    const convs = conversionTable();
    const convPlaceholders = [];
    source = expandTemplateDelims(String(source));
    // Support fx-100MS S-V.P.A.M. fraction separator ⌟: a⌟b⌟c -> mixed(a,b,c), a⌟b -> (a/b)
    source = source
      .replace(/(\d+)⌟(\d+)⌟(\d+)/g, "mixed($1,$2,$3)")
      .replace(/(\d+)⌟(\d+)/g, "(($1)/($2))");
    // Extract inline complex format specifiers and unit conversions before character substitutions.
    source = source
      .replaceAll("▸r∠θ", " __toPolar__ ")
      .replaceAll("▸a+bi", " __toRect__ ")
      .replaceAll("▸t", " __toZ__ ")
      .replace(convs.rx, (m) => {
        const idx = convPlaceholders.length;
        convPlaceholders.push(m);
        return " __conv" + idx + "__ ";
      });
    source = source
      .replace(
        /(\d+(?:\.\d*)?)°\s*(\d+(?:\.\d*)?)[°′'](?:\s*(\d+(?:\.\d*)?)[°″"])?/g,
        (_, d, m, s) =>
          "(" + (Number(d) + Number(m) / 60 + Number(s || 0) / 3600) + ")",
      )
      .replaceAll("−", "-")
      .replaceAll("×", "*")
      .replaceAll("÷", "/")
      .replaceAll("•", " dotop ")
      .replaceAll("·", " dotop ")
      .replaceAll("π", "pi")
      .replaceAll("√", "sqrt")
      .replaceAll("²", "^2")
      .replaceAll("³", "^3")
      .replaceAll("°", " degmark ")
      .replaceAll("ʳ", " radmark ")
      .replaceAll("ᵍ", " gradmark ")
      .replaceAll("∠", "@")
      .replaceAll("□", "?")
      .replaceAll("⁻¹", "^(-1)")
      .replaceAll("x̂₁", " xHat1mark ")
      .replaceAll("x̂₂", " xHat2mark ")
      .replaceAll("x̂", " xHatmark ")
      .replaceAll("ŷ", " yHatmark ");

    // Handle engineering suffixes attached immediately to numeric literals (e.g. 500k, 10Μ, 4.7μ, 2.4G)
    if (base === 10) {
      source = source.replace(
        /(\d+(?:\.\d+)?)(f|p|n|μ|m|k|Μ|G|T|P|Ε)(?![A-Za-z0-9_₀-₉ₑₚₙμ∞])/g,
        (_, num, sym) => num + " __eng_" + sym + "__ ",
      );
    }

    const constKeys = Object.keys(constantScope());
    const constSet = new Set(constKeys);
    const pattern =
      base === 16
        ? /\s+|__[A-Za-z0-9_μΜΕ]+__|Ans|Not|Neg|[0-9A-F]+|[a-z_][a-z_0-9]*|[+\-*/^!%(),@?=⏨]/gy
        : /\s+|__[A-Za-z0-9_μΜΕ]+__|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_ℏħεμΦλγαστ∞ℓ][A-Za-z_0-9₀-₉ₑₚₙμ∞#]*|[+\-*/^!%(),@?=⏨]/gy;
    const list = [];
    for (let pos = 0; pos < source.length;) {
      pattern.lastIndex = pos;
      const match = pattern.exec(source);
      if (!match) fail("Unexpected character “" + source[pos] + "”.");
      pos = pattern.lastIndex;
      if (!match[0].trim()) continue;
      if (match[0] === "?") fail("Complete each empty box.");
      const atom = match[0];
      const convHit = /^__conv(\d+)__$/.exec(atom);
      if (convHit) {
        list.push({ conv: convPlaceholders[+convHit[1]] });
        continue;
      }
      const engHit = /^__eng_(.+)__$/.exec(atom);
      if (engHit) {
        list.push({ eng: engHit[1] });
        continue;
      }
      if (base === 10 && source[pos] === "(" && !constSet.has(atom)) {
        const call = splitImplicitCall(atom);
        if (call) {
          list.push(...call.coefficients, call.name);
          continue;
        }
      }
      if (
        base !== 16 &&
        !constSet.has(atom) &&
        !functions.has(atom) &&
        !/^(?:dotop|degmark|radmark|gradmark|xHatmark|yHatmark|xHat1mark|xHat2mark|__toPolar__|__toRect__|__toZ__|and|or|xor|xnor|nPr|nCr|Ran#|RanInt#|Slot|Mat[A-D]|MatAns|Vct[A-D]|VctAns)$/.test(
          atom,
        ) &&
        /^(?:pi|Ans|[A-FMxyzei])+$/.test(atom)
      ) {
        list.push(...atom.match(/pi|Ans|[A-FMxyzei]/g));
      } else list.push(atom);
    }
    if (list.length > 600) fail("Expression too long.");
    return list;
  }

  // Official Casio Calculation Priority Sequence (Manual p. 76):
  // 1-2: () & fn() | 3: postfix (50), ^ (40) | 4: fractions ((a)/(b)) | 5: unary +/- (35)
  // 6: conv/statHat (32) | 7: implicit mul (28) & ⏨ (30) | 8: nPr/nCr/∠ (24) | 9: • (22) | 10: ×/÷ (20) | 11: +/− (10)
  const precedences = {
    or: 2,
    xor: 3,
    xnor: 3,
    and: 4,
    "+": 10,
    "-": 10,
    "*": 20,
    "/": 20,
    dotop: 22,
    nPr: 24,
    nCr: 24,
    "@": 24,
    implicit: 28,
    "⏨": 30,
    "^": 40,
  };

  const functions = new Set(
    "sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh sqrt cbrt root log ln abs Abs exp conj Conjg arg Arg re ReP im ImP polar Pol Rec gcd lcm floor ceil int intg rnd Rnd rand randint RanInt RanInt# fact det Det inv trans Trn identity Identity Ref Rref dot cross angle Angle unit UnitVct sum prod integral diff mean min max total norm not Not neg Neg deg rad grad mixed P Q R yHat xHat xHat1 xHat2 f g".split(
      " ",
    ),
  );

  function splitImplicitCall(name) {
    if (functions.has(name)) return null;
    const coefficients = [];
    const variable = /pi|Ans|[A-FMxyzei]/y;
    let match;
    while ((match = variable.exec(name))) {
      coefficients.push(match[0]);
      const callName = name.slice(variable.lastIndex);
      if (functions.has(callName)) return { name: callName, coefficients };
    }
    return null;
  }

  function parse(source, base = 10, model) {
    const ts = tokens(source, base);
    const powerCount = model === "fx-991ex" ? ts.filter((token) => token === "^").length : 0;
    const trackPowers = powerCount > 10;
    const powerLocations = trackPowers ? [...source.matchAll(/\^|[²³]|⁻¹/g)] : [];
    const locationsMatch = trackPowers && powerLocations.length === powerCount;
    let powerIndex = 0;
    let at = 0;
    function expr(min = 0) {
      const token = ts[at++];
      let left;
      if (token === "+" || token === "-")
        left = { op: "unary" + token, args: [expr(35)] };
      else if (token === "⏨")
        left = { op: "sci10prefix", args: [expr(30)] };
      else if (token === "(") {
        left = expr();
        if (ts[at] === ")") at++;
        else if (at < ts.length) fail("Missing closing parenthesis.");
      } else if (
        typeof token === "string" &&
        functions.has(token) &&
        ts[at] === "("
      ) {
        at++;
        const args = [];
        if (ts[at] !== ")" && ts[at] !== undefined) {
          args.push(expr());
          while (ts[at] === ",") {
            at++;
            args.push(expr());
          }
        }
        if (ts[at] === ")") at++;
        else if (at < ts.length) fail("Missing closing parenthesis.");
        left = { op: "call", name: token, args };
      } else if (
        typeof token === "string" &&
        base !== 10 &&
        /^[0-9A-F]+$/.test(token)
      ) {
        if ([...token].some((d) => parseInt(d, 16) >= base))
          fail("Digit outside the selected base.");
        const n = parseInt(token, base);
        if (n > 4294967295) fail("Base-N overflow.");
        left = { value: n | 0 };
      } else if (typeof token === "string" && /^(?:\d|\.)/.test(token)) {
        if (base !== 10) fail("Whole numbers required in Base-N.");
        left = { value: Number(token) };
      } else if (
        typeof token === "string" &&
        /^[A-Za-z_ℏħεμΦλγαστ∞ℓ]/.test(token)
      ) {
        left = { name: token };
      } else fail("Enter a number or expression.");

      while (at < ts.length) {
        const next = ts[at];
        if (next && typeof next === "object" && next.conv) {
          // Casio Priority 6 (below unary `-` at 35, above implicit mul at 25): so −31°C▸°F = (-31)°C▸°F = -23.8!
          if (32 < min) break;
          at++;
          left = { op: "conv", spec: next.conv, args: [left] };
          continue;
        }
        if (next && typeof next === "object" && next.eng) {
          if (50 < min) break;
          at++;
          left = { op: "eng", sym: next.eng, args: [left] };
          continue;
        }
        if (
          next === "xHatmark" ||
          next === "yHatmark" ||
          next === "xHat1mark" ||
          next === "xHat2mark"
        ) {
          // Casio Priority 6 (below unary `-` at 35): so −130 x̂ evaluates x̂(-130)!
          if (32 < min) break;
          at++;
          left = { op: next, args: [left] };
          continue;
        }
        if (
          next === "!" ||
          next === "%" ||
          next === "degmark" ||
          next === "radmark" ||
          next === "gradmark" ||
          next === "__toZ__"
        ) {
          if (50 < min) break;
          at++;
          left = { op: next, args: [left] };
          continue;
        }
        if (next === "__toPolar__" || next === "__toRect__") {
          if (1 < min) break;
          at++;
          left = { op: next, args: [left] };
          continue;
        }
        let op = next;
        const implicit =
          typeof next === "string" &&
          !Object.hasOwn(precedences, next) &&
          (next === "(" || /^[A-Za-z0-9_.ℏħεμΦλγαστ∞ℓ]/.test(next));
        if (implicit) op = "implicit";
        const p = precedences[op];
        if (p === undefined || p < min) break;
        if (!implicit) at++;
        const powerPos = op === "^" && locationsMatch ? powerLocations[powerIndex++].index : undefined;
        left = { op, args: [left, expr(p + (op === "^" ? 0 : 1))] };
        if (powerPos !== undefined) left.powerPos = powerPos;
      }
      return left;
    }
    const tree = expr();
    if (at < ts.length) fail("Unexpected “" + ts[at] + "”.");
    if (trackPowers) validatePowerStack(tree);
    return tree;
  }

  function validatePowerStack(node, pending = 0) {
    // The fx-991EX reference evaluates an 11-operand power tower.
    // Each right-nested power holds the preceding base on the stack.
    if (node.op === "^" && pending >= 10) fail("Stack ERROR", node.powerPos);
    node.args?.forEach((child, index) => {
      validatePowerStack(child, node.op === "^" && index === 1 ? pending + 1 : 0);
    });
  }

  function containsIntegral(node) {
    return (node.op === "call" && node.name === "integral") || node.args?.some(containsIntegral);
  }

  // Authentic Casio-class open Gauss-Kronrod (G7/K15) + Tanh-Sinh double-exponential quadrature.
  // Never evaluates endpoints directly, so integrable endpoint singularities like ∫_0^(π/2) √tan(x) dx = π/√2,
  // ∫_0^1 1/√x dx = 2, and ∫_0^1 ln(x) dx = -1 evaluate accurately to 10+ digits!
  const GK15_X = [
    0.99145537112081263921,
    0.94910791234275852453,
    0.86486442335976907279,
    0.74153118559939443986,
    0.58608723546769113029,
    0.40584515137739716691,
    0.2077849550078984676,
    0.0,
  ];
  const GK15_W = [
    0.022935322010529224964,
    0.063092092629978553291,
    0.10479001032225018384,
    0.14065325971552591875,
    0.16900472663926790283,
    0.19035057806478540991,
    0.20443294007529889241,
    0.20948214108472782802,
  ];
  const G7_W = [
    0.12948496616886969327,
    0.2797053914892766679,
    0.38183005050511894495,
    0.41795918367346938776,
  ];

  function tanhSinh(f, a, b, tol) {
    const span = b - a;
    const mid = 0.5 * (a + b);
    const half = 0.5 * span;
    const fMid = f(mid);
    if (!Number.isFinite(fMid)) fail("Integral did not converge.");
    let sum = fMid * (Math.PI / 2);
    let h = 1;
    let prev = Infinity;
    for (let level = 0; level < 8; level++) {
      h /= 2;
      const step = level === 0 ? 1 : 2;
      let added = 0;
      for (let k = 1; k < 2048; k += step) {
        const t = k * h;
        const sh = Math.sinh(t);
        const u = Math.PI * sh;
        if (u > 700) break;
        const eu = Math.exp(u);
        const delta = span / (1 + eu);
        if (delta === 0) break;
        const chU2 = Math.cosh(0.5 * u);
        const w = (Math.PI / 2) * Math.cosh(t) / (chU2 * chU2);
        if (!Number.isFinite(w) || w < 1e-300) break;
        const xp = b - delta;
        const xm = a + delta;
        let term = 0;
        let finiteCount = 0;
        if (xp < b) {
          try {
            const vp = f(xp);
            if (Number.isFinite(vp)) {
              term += vp * w;
              finiteCount++;
            }
          } catch {}
        }
        if (xm > a) {
          try {
            const vm = f(xm);
            if (Number.isFinite(vm)) {
              term += vm * w;
              finiteCount++;
            }
          } catch {}
        }
        added += term;
        if (finiteCount > 0 && Math.abs(term) < 1e-16 * Math.max(1, Math.abs(sum + added)) && t > 2.5)
          break;
      }
      sum += added;
      const est = half * h * sum;
      if (level >= 2 && Math.abs(est - prev) <= Math.max(tol, 1e-10) * (1 + Math.abs(est))) {
        return est;
      }
      prev = est;
    }
    if (Number.isFinite(prev)) return prev;
    fail("Integral did not converge.");
  }

  function integrate(f, a, b, tolerance = 1e-11) {
    if (a === b) return 0;
    if (b < a) return -integrate(f, b, a, tolerance);
    let evals = 0;
    let singular = false;

    function gk15(l, r) {
      const m = 0.5 * (l + r);
      const h = 0.5 * (r - l);
      const fm = f(m);
      evals++;
      let resK = GK15_W[7] * fm;
      let resG = G7_W[3] * fm;
      for (let i = 0; i < 7; i++) {
        const dx = h * GK15_X[i];
        const fl = f(m - dx);
        const fr = f(m + dx);
        evals += 2;
        const pair = fl + fr;
        resK += GK15_W[i] * pair;
        if (i % 2 === 1) resG += G7_W[(i - 1) >> 1] * pair;
      }
      const val = resK * h;
      const err = Math.abs(resK - resG) * h;
      return [val, err];
    }

    function adapt(l, r, tol, depth) {
      if (singular || evals > 45000) {
        singular = true;
        return NaN;
      }
      const [val, err] = gk15(l, r);
      if (!Number.isFinite(val)) {
        singular = true;
        return NaN;
      }
      if (err <= tol * Math.max(1, Math.abs(val)) || r - l <= 1e-14 * Math.max(1, Math.abs(l), Math.abs(r))) {
        return val;
      }
      if (depth === 0) {
        singular = true;
        return NaN;
      }
      const mid = 0.5 * (l + r);
      return adapt(l, mid, tol * 0.5, depth - 1) + adapt(mid, r, tol * 0.5, depth - 1);
    }

    try {
      const val = adapt(a, b, tolerance, 16);
      if (!singular && Number.isFinite(val)) return val;
    } catch {
      singular = true;
    }
    return tanhSinh(f, a, b, tolerance);
  }

  function derivative(f, x, tolerance = 1e-10) {
    let h = Math.pow(Number.EPSILON, 1 / 5) * Math.max(1, Math.abs(x));
    const stencil = (step) => {
      const a = f(x - 2 * step) - f(x + 2 * step),
        b = f(x + step) - f(x - step);
      return (a + 8 * b) / (12 * step);
    };
    let best = stencil(h);
    for (let i = 0; i < 5; i++) {
      h /= 2;
      const next = stencil(h),
        delta = next - best;
      if (Math.abs(delta) <= tolerance * (1 + Math.abs(next)))
        return next + delta / 15;
      best = next;
    }
    return best;
  }

  function matrixPow(mat, exp) {
    const n = mat.length;
    if (!n || mat.some((r) => !Array.isArray(r) || r.length !== n))
      fail("Square matrix required.");
    integer(exp);
    // Authentic Casio fx-991EX/CW/ES+ rule: matrices only support ⁻¹, ², and ³ (use MatA³ then MatAns² for MatA⁶).
    if (exp !== -1 && exp !== 2 && exp !== 3) fail("Math ERROR");
    if (exp === -1) return math.inv(mat);
    if (exp === 2) return math.multiply(mat, mat);
    return math.multiply(math.multiply(mat, mat), mat);
  }

  function evaluate(source, ctx = {}) {
    const base = ctx.base || 10;
    if (ctx.integer && typeof source === "string") {
      source = source.replace(
        /\b([dhbo])([0-9A-F]+)\b/g,
        (_, prefix, digits) => {
          const radix = { d: 10, h: 16, b: 2, o: 8 }[prefix];
          if ([...digits].some((d) => parseInt(d, 16) >= radix))
            fail("Invalid digit in base-prefixed number.");
          const n = parseInt(digits, radix);
          if (n > (radix === 10 ? 2147483647 : 4294967295))
            fail("Base-N overflow.");
          return "(" + (n | 0).toString(base).toUpperCase() + ")";
        },
      );
      if (/[.]/.test(source) || /\d[eE][+-]\d/.test(source))
        fail("Whole-number input required in Base-N.");
    }
    const tree = typeof source === "string" ? parse(source, base, ctx.model) : source;
    const factor =
      ctx.angle === "RAD"
        ? 1
        : ctx.angle === "GRA"
          ? Math.PI / 200
          : Math.PI / 180;
    const scope = {
      ...constantScope(),
      pi: Math.PI,
      e: Math.E,
      i: math.complex(0, 1),
      Ans: 0,
      x: 0,
      y: 0,
      z: 0,
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      E: 0,
      F: 0,
      M: 0,
      ...ctx.vars,
    };
    const checked = (value) => {
      if (math.isComplex(value)) {
        if (!Number.isFinite(value.re) || !Number.isFinite(value.im))
          fail("Math error.");
        if (Math.abs(value.im) < 1e-14 * Math.max(1, Math.abs(value.re)))
          return value.re;
        if (value.im === 0) return value.re;
        if (!ctx.complex) fail("Use Complex mode for this result.");
      } else if (typeof value === "number" && !Number.isFinite(value))
        fail("Math error.");
      if (Array.isArray(value) || math.isMatrix(value)) {
        const entries = math.isMatrix(value) ? value.toArray() : value;
        entries.flat(Infinity).forEach(checked);
      }
      return value;
    };
    const convs = conversionTable();
    let remaining = 2000000;

    function normCdf(z) {
      if (typeof jStat !== "undefined") return jStat.normal.cdf(z, 0, 1);
      // Abramowitz & Stegun fallback if jStat isn't loaded
      const t = 1 / (1 + 0.2316419 * Math.abs(z));
      const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
      const p =
        d *
        t *
        (0.31938153 +
          t *
            (-0.356563782 +
              t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
      return z >= 0 ? 1 - p : p;
    }

    function predictReg(kind, val) {
      const reg = ctx.statReg;
      if (!reg) fail("No regression model computed.");
      return reg[kind](real(val));
    }

    function walk(node, vars) {
      if (--remaining < 0) fail("Calculation exceeds the work limit.");
      if ("value" in node) return checked(node.value);
      if (!node.op) {
        if (node.name === "Ran#") {
          return Math.floor(Math.random() * 1000) / 1000;
        }
        if (!Object.hasOwn(vars, node.name)) {
          if (/^(?:Mat|Vct)[A-D]$|^(?:Mat|Vct)Ans$/.test(node.name))
            fail("Not Defined");
          fail("Unknown variable “" + node.name + "”.");
        }
        return checked(vars[node.name]);
      }
      const name = node.name;
      if (
        node.op === "call" &&
        ["integral", "diff", "sum", "prod"].includes(name)
      ) {
        const args = node.args,
          count = name === "diff" ? 2 : 3,
          hasTol =
            (name === "diff" || name === "integral") &&
            args.length === count + 1;
        if (args.length !== count && !hasTol)
          fail("Check the function arguments.");
        if (name === "integral" && ctx.model === "fx-991es-plus" && args.some(containsIntegral))
          fail("Syntax ERROR");
        const tol = hasTol ? real(walk(args.at(-1), vars)) : undefined;
        if (hasTol && tol < 1e-14) fail("Tolerance must be at least 1e-14.");
        const f = (x) => real(walk(args[0], { ...vars, x })),
          a = real(walk(args[1], vars));
        if (name === "diff") return checked(derivative(f, a, tol));
        const b = real(walk(args[2], vars));
        if (name === "integral") return checked(integrate(f, a, b, tol));
        integer(a);
        integer(b);
        if (b < a || b - a > 100000)
          fail("Invalid summation or product range.");
        let result = name === "sum" ? 0 : 1;
        for (let x = a; x <= b; x++)
          result = name === "sum" ? result + f(x) : result * f(x);
        return checked(result);
      }
      const values = node.args.map((n) => walk(n, vars)),
        [a, b] = values;
      const divisor = () => {
        if (b === 0 || (math.isComplex(b) && b.re === 0 && b.im === 0))
          fail("Division by zero.");
      };
      function multiply(a, b) {
        if (
          ctx.vectorMode &&
          Array.isArray(a) &&
          Array.isArray(b) &&
          a.every((x) => typeof x === "number") &&
          b.every((x) => typeof x === "number")
        ) {
          if (a.length !== b.length) fail("Vector dimensions must match.");
          return math.cross(
            a.length === 2 ? [...a, 0] : a,
            b.length === 2 ? [...b, 0] : b,
          );
        }
        return math.multiply(a, b);
      }
      if (node.op === "conv") {
        const entry = convs.map.get(node.spec);
        if (!entry) fail("Unknown unit conversion.");
        return checked(entry.fn(real(a)));
      }
      if (node.op === "eng") {
        const exp = ENG_EXP[node.sym];
        if (exp === undefined) fail("Unknown engineering symbol.");
        return checked(real(a) * Math.pow(10, exp));
      }
      const ops = {
        "+": math.add,
        "-": math.subtract,
        "*": multiply,
        implicit: multiply,
        dotop: (a, b) => math.dot(a, b),
        "/": (a, b) => {
          divisor();
          return ctx.integer
            ? Math.trunc(real(a) / real(b))
            : math.divide(a, b);
        },
        "^": (a, b) => {
          if (Array.isArray(a) && Array.isArray(a[0]))
            return matrixPow(a, real(b));
          b = real(b);
          if (!math.isComplex(a)) return math.pow(a, b);
          if (!Number.isSafeInteger(b)) fail("Math ERROR");
          let power = Math.abs(b),
            base = a,
            result = 1;
          while (power) {
            if (power % 2) result = math.multiply(result, base);
            power = Math.floor(power / 2);
            if (power) base = math.multiply(base, base);
          }
          return b < 0 ? math.divide(1, result) : result;
        },
        "unary-": math.unaryMinus,
        "unary+": (a) => a,
        "⏨": (a, b) => math.multiply(a, math.pow(10, b)),
        sci10prefix: (b) => math.pow(10, b),
        "%": (a) => math.divide(a, 100),
        "!": (a) => math.factorial(integer(a, 0, 170)),
        degmark: (a) => (a * (Math.PI / 180)) / factor,
        radmark: (a) => a / factor,
        gradmark: (a) => (a * (Math.PI / 200)) / factor,
        __toPolar__: (a) => math.complex(a),
        __toRect__: (a) => math.complex(a),
        __toZ__: (a) => {
          const st = ctx.statNorm;
          if (!st || !st.sigma) fail("Compute 1-Variable statistics first.");
          return (real(a) - st.mean) / st.sigma;
        },
        yHatmark: (a) => predictReg("yHat", a),
        xHatmark: (a) => predictReg("xHat", a),
        xHat1mark: (a) => predictReg("xHat1", a),
        xHat2mark: (a) => predictReg("xHat2", a),
        "@": (a, b) =>
          math.complex(
            real(a) * Math.cos(real(b) * factor),
            real(a) * Math.sin(real(b) * factor),
          ),
        nPr: (a, b) => math.permutations(integer(a, 0), integer(b, 0)),
        nCr: (a, b) => math.combinations(integer(a, 0), integer(b, 0)),
        and: (a, b) => integer(a) & integer(b),
        or: (a, b) => integer(a) | integer(b),
        xor: (a, b) => integer(a) ^ integer(b),
        xnor: (a, b) => ~(integer(a) ^ integer(b)),
      };
      if (node.op !== "call") return checked(ops[node.op](...values));
      const multi = {
        root: 2,
        log: [1, 2],
        rand: 0,
        randint: 2,
        RanInt: 2,
        "RanInt#": 2,
        gcd: 2,
        lcm: 2,
        Pol: 2,
        Rec: 2,
        polar: 2,
        dot: 2,
        cross: 2,
        angle: 2,
        Angle: 2,
        mixed: 3,
        mean: -1,
        min: -1,
        max: -1,
        total: -1,
      };
      const arity = Object.hasOwn(multi, name) ? multi[name] : 1;
      if (
        arity !== -1 &&
        !(Array.isArray(arity) ? arity : [arity]).includes(values.length)
      )
        fail("Check the arguments for " + name + ".");
      const trig = (f) => (v) => {
          v = real(v);
          const quarter =
            v /
            (ctx.angle === "RAD"
              ? Math.PI / 2
              : ctx.angle === "GRA"
                ? 100
                : 90);
          if (Number.isSafeInteger(quarter)) {
            const k = ((quarter % 4) + 4) % 4;
            if (f === "sin") return [0, 1, 0, -1][k];
            if (f === "cos") return [1, 0, -1, 0][k];
            if (f === "tan" && k % 2 === 0) return 0;
          }
          return math[f](v * factor);
        },
        invTrig = (f) => (v) => {
          v = real(v);
          if ((f === "asin" || f === "acos") && Math.abs(v) > 1)
            fail("Math ERROR");
          return math[f](v) / factor;
        };
      const absFn = (v) => {
        if (Array.isArray(v) && v.every((x) => typeof x === "number"))
          return math.norm(v);
        return math.abs(v);
      };
      const rndFn = (v) =>
        ctx.format === "Fix"
          ? Number(v.toFixed(ctx.digits ?? 3))
          : Number(
              v.toPrecision(ctx.format === "Sci" ? ctx.digits || 10 : 10),
            );
      const randIntFn = (l, h) => {
        integer(l);
        integer(h);
        if (h < l) fail("Invalid random range.");
        return l + Math.floor(Math.random() * (h - l + 1));
      };
      const angleFn = (u, v) =>
        Math.acos(
          Math.max(
            -1,
            Math.min(1, math.dot(u, v) / (math.norm(u) * math.norm(v))),
          ),
        ) / factor;
      const unitFn = (v) => {
        const n = math.norm(v);
        if (!n) fail("Zero vector has no direction.");
        return math.divide(v, n);
      };
      const funcs = {
        sin: trig("sin"),
        cos: trig("cos"),
        tan: (v) => {
          v = real(v);
          if (Math.abs(Math.cos(v * factor)) < 1e-15)
            fail("Tangent is undefined.");
          return trig("tan")(v);
        },
        asin: invTrig("asin"),
        acos: invTrig("acos"),
        atan: invTrig("atan"),
        sqrt: (v) => math.sqrt(real(v)),
        cbrt: (v) => Math.cbrt(real(v)),
        root: (n, v) => math.nthRoot(real(v), real(n)),
        ln: (v) => {
          v = real(v);
          if (v <= 0) fail("Math ERROR");
          return Math.log(v);
        },
        log: (a, b) => {
          if (b === undefined) {
            a = real(a);
            if (a <= 0) fail("Math ERROR");
            return Math.log10(a);
          }
          a = real(a);
          b = real(b);
          if (a <= 0 || a === 1 || b <= 0) fail("Math ERROR");
          return Math.log(b) / Math.log(a);
        },
        abs: absFn,
        Abs: absFn,
        exp: (v) => Math.exp(real(v)),
        conj: math.conj,
        Conjg: math.conj,
        arg: (v) => math.arg(v) / factor,
        Arg: (v) => math.arg(v) / factor,
        re: math.re,
        ReP: math.re,
        im: math.im,
        ImP: math.im,
        Pol: (x, y) => [Math.hypot(x, y), Math.atan2(y, x) / factor],
        Rec: (r, t) => [r * Math.cos(t * factor), r * Math.sin(t * factor)],
        polar: (r, t) =>
          math.complex(
            real(r) * Math.cos(real(t) * factor),
            real(r) * Math.sin(real(t) * factor),
          ),
        mixed: (w, n, d) => {
          const W = real(w),
            N = real(n),
            D = real(d);
          if (D === 0) fail("Division by zero.");
          return W < 0 ? W - N / D : W + N / D;
        },
        gcd: math.gcd,
        lcm: math.lcm,
        floor: math.floor,
        ceil: math.ceil,
        int: Math.trunc,
        intg: Math.floor,
        rnd: rndFn,
        Rnd: rndFn,
        rand: () => Math.floor(Math.random() * 1000) / 1000,
        randint: randIntFn,
        RanInt: randIntFn,
        "RanInt#": randIntFn,
        fact: (v) => math.factorial(integer(v, 0, 170)),
        det: math.det,
        Det: math.det,
        inv: math.inv,
        trans: math.transpose,
        Trn: math.transpose,
        identity: (n) => math.identity(integer(n, 1, 4)).toArray(),
        Identity: (n) => math.identity(integer(n, 1, 4)).toArray(),
        Ref: (m) => {
          const hasComplex = Array.isArray(m) && m.some((row) => Array.isArray(row) && row.some((v) => math.isComplex(v)));
          if (!hasComplex) return new mlMatrix.Matrix(m).echelonForm().to2DArray();
          const rows = m.length, cols = m[0]?.length || 0;
          const A = m.map((r) => r.slice());
          let r = 0, c = 0;
          while (r < rows && c < cols) {
            let piv = r, best = math.abs(A[r][c]);
            for (let i = r + 1; i < rows; i++) {
              const mag = math.abs(A[i][c]);
              if (mag > best) { best = mag; piv = i; }
            }
            if (best < 1e-12) { c++; continue; }
            [A[r], A[piv]] = [A[piv], A[r]];
            const div = A[r][c];
            for (let j = c; j < cols; j++) A[r][j] = math.divide(A[r][j], div);
            for (let i = r + 1; i < rows; i++) {
              const f = A[i][c];
              A[i][c] = 0;
              for (let j = c + 1; j < cols; j++) A[i][j] = math.subtract(A[i][j], math.multiply(f, A[r][j]));
            }
            r++; c++;
          }
          return A;
        },
        Rref: (m) => {
          const hasComplex = Array.isArray(m) && m.some((row) => Array.isArray(row) && row.some((v) => math.isComplex(v)));
          if (!hasComplex) return new mlMatrix.Matrix(m).reducedEchelonForm().to2DArray();
          const rows = m.length, cols = m[0]?.length || 0;
          const A = m.map((r) => r.slice());
          let r = 0;
          for (let c = 0; c < cols && r < rows; c++) {
            let piv = r, best = math.abs(A[r][c]);
            for (let i = r + 1; i < rows; i++) {
              const mag = math.abs(A[i][c]);
              if (mag > best) { best = mag; piv = i; }
            }
            if (best < 1e-12) continue;
            [A[r], A[piv]] = [A[piv], A[r]];
            const div = A[r][c];
            for (let j = c; j < cols; j++) A[r][j] = math.divide(A[r][j], div);
            for (let i = 0; i < rows; i++) {
              if (i === r) continue;
              const f = A[i][c];
              A[i][c] = 0;
              for (let j = c + 1; j < cols; j++) A[i][j] = math.subtract(A[i][j], math.multiply(f, A[r][j]));
            }
            r++;
          }
          return A;
        },
        dot: math.dot,
        cross: math.cross,
        norm: math.norm,
        unit: unitFn,
        UnitVct: unitFn,
        angle: angleFn,
        Angle: angleFn,
        mean: math.mean,
        min: math.min,
        max: math.max,
        total: math.sum,
        not: (v) => ~integer(v),
        Not: (v) => ~integer(v),
        neg: (v) => -integer(v),
        Neg: (v) => -integer(v),
        deg: (v) => (v * Math.PI) / 180 / factor,
        rad: (v) => v / factor,
        grad: (v) => (v * Math.PI) / 200 / factor,
        P: (z) => normCdf(real(z)),
        Q: (z) => normCdf(real(z)) - 0.5,
        R: (z) => normCdf(-real(z)),
        yHat: (x) => predictReg("yHat", x),
        xHat: (y) => predictReg("xHat", y),
        xHat1: (y) => predictReg("xHat1", y),
        xHat2: (y) => predictReg("xHat2", y),
        f: (v) => {
          const src = ctx.userFuncs?.f;
          if (!src) fail("Not Defined");
          const active = ctx._fnStack || [];
          if (active.includes("f")) fail("Circular ERROR");
          return evaluate(src, {
            ...ctx,
            _fnStack: [...active, "f"],
            vars: { ...vars, x: v },
          });
        },
        g: (v) => {
          const src = ctx.userFuncs?.g;
          if (!src) fail("Not Defined");
          const active = ctx._fnStack || [];
          if (active.includes("g")) fail("Circular ERROR");
          return evaluate(src, {
            ...ctx,
            _fnStack: [...active, "g"],
            vars: { ...vars, x: v },
          });
        },
      };
      for (const f of ["sinh", "cosh", "tanh", "asinh", "acosh", "atanh"])
        funcs[f] = (v) => {
          v = real(v);
          if (f === "acosh" && v < 1) fail("Math ERROR");
          if (f === "atanh" && Math.abs(v) >= 1) fail("Math ERROR");
          return Math[f](v);
        };
      return checked(funcs[name](...values));
    }
    const ans = walk(tree, scope);
    if (ctx.integer) {
      integer(ans);
      if (ans > 2147483647 || ans < -2147483648) fail("Base-N overflow.");
      return ans | 0;
    }
    return ans;
  }

  function solve(source, guess, ctx, variable = "x") {
    const sides = source.split("=");
    if (sides.length > 2) fail("Use one equals sign.");
    const lhsSrc = (sides[0] || "").trim();
    const rhsSrc = sides.length === 2 ? (sides[1] || "").trim() : "0";
    if (!lhsSrc || (sides.length === 2 && !rhsSrc))
      fail("Syntax ERROR");
    const t = parse("(" + lhsSrc + ")-(" + rhsSrc + ")");
    const safeF = (x) => {
      if (!Number.isFinite(x)) return NaN;
      try {
        const v = evaluate(t, { ...ctx, vars: { ...ctx.vars, [variable]: x } });
        if (math.isComplex(v)) return Math.abs(v.im) < 1e-10 ? v.re : NaN;
        return typeof v === "number" && Number.isFinite(v) ? v : NaN;
      } catch {
        return NaN;
      }
    };
    const safeDeriv = (x) => {
      const h = 1e-6 * Math.max(1, Math.abs(x));
      const fp = safeF(x + h),
        fm = safeF(x - h);
      if (Number.isFinite(fp) && Number.isFinite(fm)) return (fp - fm) / (2 * h);
      const fx = safeF(x);
      if (Number.isFinite(fp) && Number.isFinite(fx)) return (fp - fx) / h;
      if (Number.isFinite(fm) && Number.isFinite(fx)) return (fx - fm) / h;
      return NaN;
    };
    const polish = (r) => {
      if (!Number.isFinite(r)) return NaN;
      let x = r;
      for (let k = 0; k < 4; k++) {
        const y = safeF(x);
        if (!Number.isFinite(y)) break;
        if (Math.abs(y) === 0) break;
        const d = safeDeriv(x);
        if (!Number.isFinite(d) || Math.abs(d) < 1e-15) break;
        const nx = x - y / d;
        if (!Number.isFinite(nx)) break;
        const ny = safeF(nx);
        if (Number.isFinite(ny) && Math.abs(ny) <= Math.abs(y)) x = nx;
        else break;
      }
      if (Math.abs(x) < 1e-12 && Math.abs(safeF(0)) <= Math.max(1e-12, Math.abs(safeF(x))))
        return 0;
      const rnd = Math.round(x);
      if (
        Math.abs(x - rnd) < 1e-11 * Math.max(1, Math.abs(rnd)) &&
        Math.abs(safeF(rnd)) <= 1e-11
      )
        return rnd;
      return x;
    };
    const isRoot = (x) => {
      const y = safeF(x);
      if (!Number.isFinite(y)) return false;
      const d = safeDeriv(x);
      const scale = Math.max(1, Math.abs(d) * Math.max(1, Math.abs(x)));
      return Math.abs(y) <= 1e-8 * Math.min(scale, 1e6);
    };
    const newtonFrom = (start) => {
      let x = start;
      let y = safeF(x);
      if (!Number.isFinite(y)) return NaN;
      if (Math.abs(y) === 0) return x;
      for (let i = 0; i < 120; i++) {
        if (Math.abs(y) <= 1e-13) return polish(x);
        const d = safeDeriv(x);
        if (!Number.isFinite(d) || Math.abs(d) < 1e-15) break;
        const step = y / d;
        if (!Number.isFinite(step)) break;
        const maxStep = Math.max(100, Math.abs(x) * 20);
        const clamped = Math.max(-maxStep, Math.min(maxStep, step));
        let alpha = 1,
          accepted = false;
        for (let ls = 0; ls < 8; ls++) {
          const nx = x - alpha * clamped;
          const ny = safeF(nx);
          if (
            Number.isFinite(ny) &&
            (Math.abs(ny) < Math.abs(y) ||
              Math.abs(nx - x) <= 1e-13 * (1 + Math.abs(nx)))
          ) {
            const dx = Math.abs(nx - x);
            x = nx;
            y = ny;
            accepted = true;
            if (dx <= 1e-12 * (1 + Math.abs(x)) && isRoot(x)) return polish(x);
            break;
          }
          alpha *= 0.5;
        }
        if (!accepted) break;
      }
      return isRoot(x) ? polish(x) : NaN;
    };
    const brent = (a, b) => {
      let fa = safeF(a),
        fb = safeF(b);
      if (!Number.isFinite(fa) || !Number.isFinite(fb)) return NaN;
      if (Math.abs(fa) === 0) return a;
      if (Math.abs(fb) === 0) return b;
      if (Math.sign(fa) === Math.sign(fb)) return NaN;
      let c = a,
        fc = fa,
        d = b - a,
        e = d;
      for (let iter = 0; iter < 100; iter++) {
        if (Math.sign(fb) === Math.sign(fc)) {
          c = a;
          fc = fa;
          d = e = b - a;
        }
        if (Math.abs(fc) < Math.abs(fb)) {
          a = b;
          b = c;
          c = a;
          fa = fb;
          fb = fc;
          fc = fa;
        }
        const tol = 2e-14 * Math.abs(b) + 1e-15;
        const m = 0.5 * (c - b);
        if (Math.abs(m) <= tol || fb === 0) {
          const r = polish(b);
          return isRoot(r) ? r : NaN;
        }
        if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
          let s = fb / fa,
            p,
            q;
          if (a === c) {
            p = 2 * m * s;
            q = 1 - s;
          } else {
            q = fa / fc;
            const r = fb / fc;
            p = s * (2 * m * q * (q - r) - (b - a) * (r - 1));
            q = (q - 1) * (r - 1) * (s - 1);
          }
          if (p > 0) q = -q;
          p = Math.abs(p);
          if (
            2 * p <
            Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))
          ) {
            e = d;
            d = p / q;
          } else {
            d = m;
            e = m;
          }
        } else {
          d = m;
          e = m;
        }
        a = b;
        fa = fb;
        b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol;
        fb = safeF(b);
        if (!Number.isFinite(fb)) return NaN;
      }
      const r = polish(b);
      return isRoot(r) ? r : NaN;
    };

    const x0 = real(guess);
    const y0 = safeF(x0);
    if (Number.isFinite(y0) && Math.abs(y0) === 0) return x0;

    // 1. Try damped Newton directly from guess (if derivative is healthy)
    const direct = newtonFrom(x0);
    if (Number.isFinite(direct)) return direct;

    // 2. Try tiny & moderate perturbations around guess (handles f'(0)=0 like x^2-4=3, or domain edge like ln(0))
    const offsets = [
      1e-3, -1e-3, 0.25, -0.25, 1, -1, 2.5, -2.5, 10, -10, 50, -50,
    ];
    for (const off of offsets) {
      const r = newtonFrom(x0 + off);
      if (Number.isFinite(r)) return r;
    }

    // 3. Expanding sign-change bracket search + Brent's method centered on guess
    const radii = [
      0.01, 0.05, 0.15, 0.4, 1, 2.5, 6, 15, 40, 100, 300, 1000, 5000,
    ];
    let prevPos = x0,
      fPrevPos = safeF(x0);
    let prevNeg = x0,
      fPrevNeg = fPrevPos;
    for (const rad of radii) {
      const xp = x0 + rad,
        fp = safeF(xp);
      if (
        Number.isFinite(fPrevPos) &&
        Number.isFinite(fp) &&
        Math.sign(fPrevPos) !== Math.sign(fp)
      ) {
        const r = brent(prevPos, xp);
        if (Number.isFinite(r)) return r;
      }
      if (Number.isFinite(fp)) {
        prevPos = xp;
        fPrevPos = fp;
      }
      const xn = x0 - rad,
        fn = safeF(xn);
      if (
        Number.isFinite(fPrevNeg) &&
        Number.isFinite(fn) &&
        Math.sign(fPrevNeg) !== Math.sign(fn)
      ) {
        const r = brent(xn, prevNeg);
        if (Number.isFinite(r)) return r;
      }
      if (Number.isFinite(fn)) {
        prevNeg = xn;
        fPrevNeg = fn;
      }
    }

    fail("Can't Solve. Try another initial value.");
  }

  function ratio(x) {
    if (!Number.isFinite(x) || x === 0) return x === 0 ? [0, 1] : null;
    const sign = Math.sign(x),
      n = Math.abs(x);
    let v = n,
      p0 = 0,
      p1 = 1,
      q0 = 1,
      q1 = 0;
    for (let k = 0; k < 28; k++) {
      const a = Math.floor(v),
        p = a * p1 + p0,
        q = a * q1 + q0;
      if (q > 100000 || p > 1e11) return null;
      if (Math.abs(n - p / q) <= 2e-13 * n) return [sign * p, q];
      [p0, p1] = [p1, p];
      [q0, q1] = [q1, q];
      v = 1 / (v - a);
    }
    return null;
  }

  function rawNumber(n, opts = {}) {
    if (Object.is(n, -0)) n = 0;
    if (opts.format === "Fix" && Math.abs(n) < 1e21)
      return n.toFixed(opts.digits ?? 3);
    if (opts.format === "Sci")
      return n.toExponential((opts.digits || 10) - 1).replace("e+", "e");
    if (
      n !== 0 &&
      (Math.abs(n) >= 1e10 || Math.abs(n) < (opts.norm === 2 ? 1e-9 : 1e-2))
    )
      return Number(n.toPrecision(10)).toExponential().replace("e+", "e");
    return String(Number(n.toPrecision(10)));
  }

  function engMantissa(n, opts = {}) {
    if (!Number.isFinite(n)) return String(n);
    if (n === 0 || Object.is(n, -0)) return "0";
    const neg = n < 0;
    const abs = Math.abs(n);
    let raw;
    if (abs >= 1) {
      const intDigits = Math.floor(Math.log10(abs)) + 1;
      const dec = Math.max(0, 10 - intDigits);
      raw = abs.toFixed(dec);
    } else {
      raw = abs.toFixed(9);
    }
    if (raw.includes(".")) raw = raw.replace(/\.?0+$/, "");
    if (!raw || raw === "0") return "0";
    const [whole, fraction] = raw.split(".");
    const formatted =
      (opts.groupDigits ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : whole) +
      (fraction !== undefined
        ? (opts.decimalComma ? "," : ".") + fraction
        : "");
    return (neg ? "−" : "") + formatted;
  }

  function number(n, opts = {}) {
    let [mantissa, exponent] = rawNumber(n, opts).split("e");
    const [whole, fraction] = mantissa.split(".");
    mantissa =
      (opts.groupDigits ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : whole) +
      (fraction !== undefined
        ? (opts.decimalComma ? "," : ".") + fraction
        : "");
    return mantissa + (exponent !== undefined ? "e" + exponent : "");
  }

  function format(v, opts = {}) {
    if (math.isMatrix(v)) v = v.toArray();
    if (Array.isArray(v))
      return (
        "[" +
        v.map((x) => format(x, opts)).join(opts.decimalComma ? "; " : ", ") +
        "]"
      );
    if (math.isComplex(v)) {
      if (!v.im) return number(v.re, opts);
      if (opts.polar)
        return (
          number(v.abs(), opts) +
          " ∠ " +
          number(
            v.arg() /
              (opts.angle === "RAD"
                ? 1
                : opts.angle === "GRA"
                  ? Math.PI / 200
                  : Math.PI / 180),
            opts,
          )
        );
      const im =
        Math.abs(v.im) === 1 ? "i" : number(Math.abs(v.im), opts) + "i";
      return (
        (v.re
          ? number(v.re, opts) + (v.im < 0 ? " − " : " + ")
          : v.im < 0
            ? "−"
            : "") + im
      );
    }
    return typeof v === "number" ? number(v, opts) : String(v);
  }

  function exact(n) {
    if (typeof n !== "number" || !Number.isFinite(n) || Number.isInteger(n))
      return null;
    const r = ratio(n);
    if (r && r[1] === 1) return { text: String(r[0]) };
    if (r && r[1] !== 1) return { text: r.join("/"), fraction: r };
    const p = ratio(n / Math.PI);
    if (p && Math.abs(p[0]) < 1000 && p[1] < 1000)
      return {
        text:
          (p[0] === 1 ? "" : p[0] === -1 ? "−" : p[0]) +
          "π" +
          (p[1] === 1 ? "" : "/" + p[1]),
      };
    const sq = ratio(n * n);
    if (sq && sq[0] < 10000 && sq[1] < 10000) {
      let a = 1,
        d = sq[0] * sq[1];
      for (let i = 2; i * i <= d; i++)
        while (d % (i * i) === 0) {
          a *= i;
          d /= i * i;
        }
      const g = math.gcd(a, sq[1]),
        num = a / g,
        den = sq[1] / g;
      return {
        text:
          (n < 0 ? "−" : "") +
          (num === 1 ? "" : num) +
          "√" +
          d +
          (den === 1 ? "" : "/" + den),
      };
    }
    // Special Casio exact trig / quadratic irrationals: (±√6 ± √2)/4, (a ± b√d)/c
    const specials = [
      [(Math.sqrt(6) - Math.sqrt(2)) / 4, "(√6 − √2)/4"],
      [(Math.sqrt(6) + Math.sqrt(2)) / 4, "(√6 + √2)/4"],
      [-(Math.sqrt(6) - Math.sqrt(2)) / 4, "(−√6 + √2)/4"],
      [-(Math.sqrt(6) + Math.sqrt(2)) / 4, "(−√6 − √2)/4"],
      [2 - Math.sqrt(3), "2 − √3"],
      [2 + Math.sqrt(3), "2 + √3"],
      [-2 + Math.sqrt(3), "−2 + √3"],
      [-2 - Math.sqrt(3), "−2 − √3"],
    ];
    for (const [val, label] of specials) {
      if (Math.abs(n - val) <= 1e-12 * Math.max(1, Math.abs(val)))
        return { text: label };
    }
    return null;
  }

  // Keep short sums of unlike radicals exact when every coefficient can be
  // represented as a small rational number, preserving Casio display order.
  function radicalSum(source, target, ctx) {
    if (!source || !Number.isFinite(target) || !/[+−\-*/÷×]/.test(source))
      return null;
    try {
      const scalar = (v) => {
        const r = ratio(v);
        if (!r || Math.abs(r[0]) > 1000000 || r[1] > 10000) throw 0;
        return new Map([[1, v]]);
      };
      function product(a, b) {
        const out = new Map();
        for (const [i, x] of a)
          for (const [j, y] of b) {
            const d = math.gcd(i, j),
              r = (i / d) * (j / d);
            if (r > 1000000) throw 0;
            out.set(r, (out.get(r) || 0) + x * y * d);
          }
        return out;
      }
      function symbolic(n) {
        if (!n.op) return scalar(real(evaluate(n, ctx)));
        if (n.op === "call" && n.name === "sqrt") {
          const v = real(evaluate(n.args[0], ctx)),
            r = ratio(v);
          if (!r || v < 0 || r[0] * r[1] > 1000000) throw 0;
          let d = r[0] * r[1],
            c = 1;
          if (!d) return scalar(0);
          for (let i = 2; i * i <= d; i++)
            while (d % (i * i) === 0) {
              d /= i * i;
              c *= i;
            }
          return new Map([[d, c / r[1]]]);
        }
        const a = symbolic(n.args[0]);
        if (n.op === "unary+") return a;
        if (n.op === "unary-") return product(a, scalar(-1));
        if (n.args.length !== 2) throw 0;
        const b = symbolic(n.args[1]);
        if (n.op === "+" || n.op === "-") {
          for (const [d, v] of b)
            a.set(d, (a.get(d) || 0) + (n.op === "+" ? v : -v));
          return a;
        }
        if (n.op === "*" || n.op === "implicit") return product(a, b);
        if (n.op === "/") {
          const terms = [...b].filter(([, v]) => v !== 0);
          if (!terms.length || terms.length > 2) throw 0;
          const conjugate = new Map(terms.map(([d, v], i) => [d, i ? -v : v]));
          const den = product(b, conjugate).get(1);
          if (!den) throw 0;
          return product(product(a, conjugate), scalar(1 / den));
        }
        throw 0;
      }
      const entries = [...symbolic(parse(source))].filter(([, v]) => v !== 0);
      if (entries.length < 2 || entries.length > 3) return null;
      const approx = entries.reduce((s, [d, v]) => s + v * Math.sqrt(d), 0);
      if (Math.abs(approx - target) > 1e-13 * Math.max(1, Math.abs(target)))
        return null;
      const terms = entries.map(([d, v]) => {
        const [n, q] = ratio(v) || [];
        if (!q || Math.abs(n) > 10000 || q > 1000) throw 0;
        return { d, n, q };
      });
      const den = terms.reduce((s, t) => math.lcm(s, t.q), 1);
      const text = terms
        .map(({ d, n, q }, i) => {
          const a = (Math.abs(n) * den) / q;
          return (
            (n < 0 ? (i ? " − " : "−") : i ? " + " : "") +
            (d === 1 ? String(a) : (a === 1 ? "" : a) + "√" + d)
          );
        })
        .join("");
      return den === 1 ? text : "(" + text + ")/" + den;
    } catch {
      return null;
    }
  }

  function factors(n) {
    integer(n, 1, 9999999999);
    let parts = [];
    for (let p = 2; p * p <= n; p += p === 2 ? 1 : 2) {
      let count = 0;
      while (n % p === 0) {
        n /= p;
        count++;
      }
      if (count) parts.push(p + (count > 1 ? "^" + count : ""));
    }
    if (n > 1 || !parts.length) parts.push(n);
    return parts.join(" × ");
  }

  function classifyError(e) {
    const s = String(e?.message || e || "").trim();
    const low = s.toLowerCase();
    if (/^(syntax|math|dimension|argument|memory|stack|circular|range|variable)\s+error$/i.test(s)) {
      return s.replace(/error$/i, "ERROR");
    }
    if (/^not defined$/i.test(s)) return "Not Defined";
    if (/^cannot solve$/i.test(s)) return "Cannot Solve";
    if (/can['’]?t solve/i.test(s)) return "Can't Solve";
    if (/insufficient mem/i.test(s)) return "Insufficient MEM";
    if (/memory error/i.test(s)) return "Memory ERROR";
    if (/circular/i.test(low)) return "Circular ERROR";
    if (/work limit|time out/i.test(low)) return "Time Out";
    if (
      /dimension|square matrix|must be square|columns|cannot multiply|matrix size|vector/i.test(low) &&
      !/zero vector/.test(low)
    ) {
      return "Dimension ERROR";
    }
    if (
      /invalid .*range|tolerance must|0 ≤ p ≤ 1|λ must|σ must|upper precedes|0 < area/i.test(low)
    ) {
      return "Argument ERROR";
    }
    if (/cell outside|empty range/i.test(low)) return "Range ERROR";
    if (
      /empty box|unexpected|missing closing|parenthes|enter a number|enter f\(x\)|enter a function|one equals|unknown variable|unknown unit|unknown engineering|check the .*argument|digit outside|invalid digit|whole[- ]number|expression too long|syntax/i.test(low)
    ) {
      return "Syntax ERROR";
    }
    return "Math ERROR";
  }

  return {
    parse,
    splitImplicitCall,
    evaluate,
    displayOverride,
    real,
    integer,
    integrate,
    derivative,
    solve,
    ratio,
    number,
    engMantissa,
    format,
    exact,
    radicalSum,
    factors,
    classifyError,
    fail,
  };
})();

/* Interactive parts of the companion page. Formulas live in greeks.js. */
(function () {
  "use strict";
  const G = window.Greeks;
  const SVGNS = "http://www.w3.org/2000/svg";

  // One fixed color per maturity, matching the paper's figures.
  const MATS = {
    long:  { tau: G.TAU,       label: "Jan 2028 (416 days)",   short: "Jan 2028", cls: "long" },
    half:  { tau: 0.5,         label: "0.5 years",             short: "0.5 yr",   cls: "half" },
    short: { tau: G.TAU_SHORT, label: "45 days (illustrative)", short: "45-day",  cls: "short" },
  };
  const ORDER = ["long", "half", "short"];
  const X_MIN = 650, X_MAX = 1450;

  // ---------- formatting ----------
  const minus = (s) => s.replace(/^-/, "−");
  const fmt = (v, d) => minus(v.toFixed(d)).replace(/^\u2212(0\.?0*)$/, "$1");
  const money = (v, d = 2) => (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v, d = 1) => (v > 0 ? "+" : "") + minus(v.toFixed(d)) + "%";

  // ---------- tiny SVG line-chart helper ----------
  function el(name, attrs, parent) {
    const node = document.createElementNS(SVGNS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function niceTicks(lo, hi, n) {
    const span = hi - lo;
    const step0 = span / n;
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const norm = step0 / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const ticks = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step) ticks.push(+t.toPrecision(12));
    return ticks;
  }

  function makeChart(svg, opts) {
    const W = opts.width || 560, H = opts.height || 320;
    const m = { l: 62, r: 14, t: 12, b: 42 };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const chart = {
      svg, W, H, m, pw, ph,
      xlo: opts.xlo, xhi: opts.xhi, ylo: 0, yhi: 1,
      sx(x) { return m.l + (x - this.xlo) / (this.xhi - this.xlo) * pw; },
      sy(y) { return m.t + (1 - (y - this.ylo) / (this.yhi - this.ylo)) * ph; },
    };
    chart.gGrid = el("g", { class: "grid" }, svg);
    chart.gRef = el("g", {}, svg);
    chart.gLines = el("g", {}, svg);
    chart.gMark = el("g", {}, svg);
    chart.gAxes = el("g", { class: "axes" }, svg);
    chart.yFormat = opts.yFormat || ((v) => String(v));
    chart.xLabel = opts.xLabel || "";
    chart.yLabel = opts.yLabel || "";
    return chart;
  }

  function drawAxes(c) {
    c.gGrid.innerHTML = ""; c.gAxes.innerHTML = "";
    for (const t of niceTicks(c.xlo, c.xhi, 6)) {
      const x = c.sx(t);
      el("line", { x1: x, x2: x, y1: c.m.t, y2: c.m.t + c.ph }, c.gGrid);
      const tx = el("text", { x, y: c.m.t + c.ph + 16, "text-anchor": "middle" }, c.gAxes);
      tx.textContent = "$" + t.toLocaleString("en-US");
    }
    for (const t of niceTicks(c.ylo, c.yhi, 5)) {
      const y = c.sy(t);
      el("line", { x1: c.m.l, x2: c.m.l + c.pw, y1: y, y2: y }, c.gGrid);
      const ty = el("text", { x: c.m.l - 8, y: y + 4, "text-anchor": "end" }, c.gAxes);
      ty.textContent = c.yFormat(t);
    }
    el("line", { x1: c.m.l, x2: c.m.l + c.pw, y1: c.m.t + c.ph, y2: c.m.t + c.ph, class: "axis" }, c.gAxes);
    el("line", { x1: c.m.l, x2: c.m.l, y1: c.m.t, y2: c.m.t + c.ph, class: "axis" }, c.gAxes);
    const xl = el("text", { x: c.m.l + c.pw / 2, y: c.H - 6, "text-anchor": "middle", class: "label" }, c.gAxes);
    xl.textContent = c.xLabel;
    const yl = el("text", { x: 14, y: c.m.t + c.ph / 2, "text-anchor": "middle", class: "label", transform: `rotate(-90 14 ${c.m.t + c.ph / 2})` }, c.gAxes);
    yl.textContent = c.yLabel;
  }

  function vline(c, x, cls) {
    if (x < c.xlo || x > c.xhi) return;
    el("line", { x1: c.sx(x), x2: c.sx(x), y1: c.m.t, y2: c.m.t + c.ph, class: cls }, c.gRef);
  }

  function pathFor(c, xs, ys) {
    let d = "";
    for (let i = 0; i < xs.length; i++) {
      const y = Math.min(Math.max(ys[i], c.ylo - (c.yhi - c.ylo)), c.yhi + (c.yhi - c.ylo));
      d += (i ? "L" : "M") + c.sx(xs[i]).toFixed(2) + "," + c.sy(y).toFixed(2);
    }
    return d;
  }

  function addClip(c) {
    const id = "clip-" + c.svg.id;
    const defs = el("defs", {}, c.svg);
    const cp = el("clipPath", { id }, defs);
    el("rect", { x: c.m.l, y: c.m.t, width: c.pw, height: c.ph }, cp);
    c.gLines.setAttribute("clip-path", `url(#${id})`);
  }

  const grid = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));

  // ---------- Section 2: Delta and Gamma explorer ----------
  const spot = document.getElementById("spot");
  const spotOut = document.getElementById("spotOut");
  const boxes = { long: document.getElementById("showLong"), half: document.getElementById("showHalf"), short: document.getElementById("showShort") };
  const readout = document.getElementById("readout");
  const insight = document.getElementById("insight");

  const xs = grid(X_MIN, X_MAX, 401);
  const curves = {};
  for (const k of ORDER) {
    const t = MATS[k].tau;
    curves[k] = { delta: xs.map((x) => G.delta(x, t)), gamma: xs.map((x) => G.gamma(x, t)) };
  }

  const deltaChart = makeChart(document.getElementById("deltaChart"), {
    xlo: X_MIN, xhi: X_MAX, xLabel: "COST stock price x", yLabel: "Delta", yFormat: (v) => fmt(v, 1),
  });
  const gammaChart = makeChart(document.getElementById("gammaChart"), {
    xlo: X_MIN, xhi: X_MAX, xLabel: "COST stock price x", yLabel: "Gamma (per dollar)", yFormat: (v) => v.toFixed(3),
  });
  addClip(deltaChart); addClip(gammaChart);

  function shown() { return ORDER.filter((k) => boxes[k].checked); }

  function drawGreekCharts() {
    const ks = shown();
    deltaChart.ylo = -1; deltaChart.yhi = 0;
    let gmax = 0;
    for (const k of ks) for (const g of curves[k].gamma) gmax = Math.max(gmax, g);
    gammaChart.ylo = 0; gammaChart.yhi = (gmax || 0.002) * 1.08;
    for (const [c, key] of [[deltaChart, "delta"], [gammaChart, "gamma"]]) {
      drawAxes(c);
      c.gRef.innerHTML = ""; c.gLines.innerHTML = "";
      vline(c, G.K, "ref strike");
      vline(c, G.S0, "ref spot");
      for (const k of ks) el("path", { d: pathFor(c, xs, curves[k][key]), class: "curve " + MATS[k].cls }, c.gLines);
    }
  }

  function drawMarkers(x) {
    const ks = shown();
    for (const [c, fn] of [[deltaChart, (k) => G.delta(x, MATS[k].tau)], [gammaChart, (k) => G.gamma(x, MATS[k].tau)]]) {
      c.gMark.innerHTML = "";
      el("line", { x1: c.sx(x), x2: c.sx(x), y1: c.m.t, y2: c.m.t + c.ph, class: "cursor" }, c.gMark);
      for (const k of ks) el("circle", { cx: c.sx(x), cy: c.sy(fn(k)), r: 5, class: "dot " + MATS[k].cls }, c.gMark);
    }
  }

  const americanCache = new Map();
  function american(x, k) {
    const key = k + ":" + x.toFixed(2);
    if (!americanCache.has(key)) {
      if (americanCache.size > 2000) americanCache.clear();
      americanCache.set(key, G.crr(x, MATS[k].tau, 200, true));
    }
    return americanCache.get(key);
  }

  function updateReadout(x) {
    const ks = shown();
    if (!ks.length) {
      readout.innerHTML = "<tbody><tr><td>Select at least one maturity.</td></tr></tbody>";
      insight.textContent = "";
      return;
    }
    const v = {};
    for (const k of ks) {
      const t = MATS[k].tau;
      v[k] = { u: G.price(x, t), d: G.delta(x, t), g: G.gamma(x, t), th: G.thetaCourse(x, t) / 365, am: american(x, k) };
    }
    const head = "<thead><tr><th>Per share, at x = " + money(x) + "</th>" +
      ks.map((k) => `<th class="col-${MATS[k].cls}">${MATS[k].label}</th>`).join("") + "</tr></thead>";
    const rows = [
      ["European put value u", (k) => money(v[k].u, 4)],
      ["Delta Δ", (k) => fmt(v[k].d, 4)],
      ["Gamma Γ (per dollar)", (k) => v[k].g.toFixed(6)],
      ["Course Theta Θ per day", (k) => fmt(v[k].th, 4)],
      ["Shares to delta-hedge one long contract", (k) => (-100 * v[k].d).toFixed(1)],
      ["Change in hedge for a further $1 move (shares)", (k) => (100 * v[k].g).toFixed(2)],
      ["American value (CRR, 200 steps)", (k) => money(v[k].am, 2)],
    ];
    readout.innerHTML = head + "<tbody>" + rows.map(([name, f]) => "<tr><td>" + name + "</td>" + ks.map((k) => "<td>" + f(k) + "</td>").join("") + "</tr>").join("") + "</tbody>";

    // A short, hedged plain-language reading of the current numbers.
    const parts = [];
    if (v.long) {
      parts.push(`For the January 2028 put at ${money(x)}, a $1 rise in COST lowers the model value by about ${money(-v.long.d, 2)} per share, and a hedger holding one long contract would own about ${(-100 * v.long.d).toFixed(1)} shares.`);
    }
    if (v.long && v.short) {
      const ratio = v.short.g / v.long.g;
      parts.push(ratio >= 1
        ? `Here the illustrative 45-day put's Gamma is about ${ratio.toFixed(1)} times the long put's, so its hedge would need adjusting faster.`
        : `Here the illustrative 45-day put's Gamma is only about ${ratio.toFixed(2)} times the long put's: away from the strike, short-dated Gamma falls toward zero.`);
    }
    const peakL = G.gammaPeak(G.TAU), peakS = G.gammaPeak(G.TAU_SHORT);
    parts.push(`Gamma peaks near ${money(peakL, 0)} for January 2028 and near ${money(peakS, 0)} for 45 days.`);
    insight.textContent = parts.join(" ");
  }

  function onSpot() {
    const x = parseFloat(spot.value);
    spotOut.textContent = money(x);
    drawMarkers(x);
    updateReadout(x);
  }

  spot.addEventListener("input", onSpot);
  document.getElementById("resetSpot").addEventListener("click", () => { spot.value = String(G.S0); onSpot(); });
  for (const k of ORDER) boxes[k].addEventListener("change", () => { drawGreekCharts(); onSpot(); });

  // ---------- Section 3: Taylor approximation ----------
  const move = document.getElementById("move");
  const moveOut = document.getElementById("moveOut");
  const taylorTable = document.getElementById("taylorTable");
  const TX_LO = 0.8 * G.S0, TX_HI = 1.2 * G.S0;
  const taylorChart = makeChart(document.getElementById("taylorChart"), {
    width: 900, height: 340, xlo: TX_LO, xhi: TX_HI, xLabel: "COST stock price x", yLabel: "Put value per share ($)", yFormat: (v) => "$" + v,
  });
  addClip(taylorChart);

  function taylorKey() { return document.querySelector('input[name="taylorTau"]:checked').value; }

  function drawTaylor() {
    const k = taylorKey(), t = MATS[k].tau;
    const u0 = G.price(G.S0, t), D = G.delta(G.S0, t), Gm = G.gamma(G.S0, t);
    const tx = grid(TX_LO, TX_HI, 301);
    const exact = tx.map((x) => G.price(x, t));
    const lin = tx.map((x) => u0 + D * (x - G.S0));
    const quad = tx.map((x) => u0 + D * (x - G.S0) + 0.5 * Gm * (x - G.S0) ** 2);
    const c = taylorChart;
    c.ylo = 0; c.yhi = Math.max(...exact) * 1.1;
    drawAxes(c);
    c.gRef.innerHTML = ""; c.gLines.innerHTML = "";
    vline(c, G.K, "ref strike");
    vline(c, G.S0, "ref spot");
    el("path", { d: pathFor(c, tx, exact), class: "curve exact " + MATS[k].cls }, c.gLines);
    el("path", { d: pathFor(c, tx, lin), class: "curve linear" }, c.gLines);
    el("path", { d: pathFor(c, tx, quad), class: "curve quad" }, c.gLines);
    const lg = el("g", { class: "legend", transform: `translate(${c.m.l + c.pw - 230}, ${c.m.t + 10})` }, c.gLines);
    [["Full repricing", "exact " + MATS[k].cls], ["Delta (linear)", "linear"], ["Delta–Gamma (quadratic)", "quad"]].forEach(([name, cls], i) => {
      el("line", { x1: 0, x2: 26, y1: i * 20, y2: i * 20, class: "curve " + cls }, lg);
      const tt = el("text", { x: 34, y: i * 20 + 4 }, lg); tt.textContent = name;
    });
    updateTaylor();
  }

  function updateTaylor() {
    const k = taylorKey(), t = MATS[k].tau;
    const p = parseFloat(move.value);
    moveOut.textContent = pct(p);
    const h = p / 100 * G.S0, x1 = G.S0 + h;
    const u0 = G.price(G.S0, t), D = G.delta(G.S0, t), Gm = G.gamma(G.S0, t);
    const exact = G.price(x1, t) - u0;
    const lin = D * h, quad = lin + 0.5 * Gm * h * h;
    const rel = (e) => (exact === 0 ? "" : ` (${(100 * Math.abs(e) / Math.abs(exact)).toFixed(1)}%)`);
    taylorTable.innerHTML =
      `<thead><tr><th>${MATS[k].label}, h = ${money(h)}</th><th>Change in put value</th><th>Error vs full repricing</th></tr></thead><tbody>` +
      `<tr><td>Full repricing</td><td>${money(exact, 4)}</td><td>—</td></tr>` +
      `<tr><td>Delta (linear) Δh</td><td>${money(lin, 4)}</td><td>${money(lin - exact, 4)}${rel(lin - exact)}</td></tr>` +
      `<tr><td>Delta–Gamma (quadratic) Δh + ½Γh²</td><td>${money(quad, 4)}</td><td>${money(quad - exact, 4)}${rel(quad - exact)}</td></tr>` +
      `</tbody>`;
    const c = taylorChart;
    c.gMark.innerHTML = "";
    el("line", { x1: c.sx(x1), x2: c.sx(x1), y1: c.m.t, y2: c.m.t + c.ph, class: "cursor" }, c.gMark);
    el("circle", { cx: c.sx(x1), cy: c.sy(u0 + exact), r: 5, class: "dot " + MATS[k].cls }, c.gMark);
    el("circle", { cx: c.sx(x1), cy: c.sy(u0 + lin), r: 4, class: "dot linear" }, c.gMark);
    el("circle", { cx: c.sx(x1), cy: c.sy(u0 + quad), r: 4, class: "dot quad" }, c.gMark);
  }

  move.addEventListener("input", updateTaylor);
  document.querySelectorAll('input[name="taylorTau"]').forEach((r) => r.addEventListener("change", drawTaylor));

  // ---------- start ----------
  drawGreekCharts();
  onSpot();
  drawTaylor();
})();

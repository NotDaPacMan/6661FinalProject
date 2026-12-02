/* dualsimplex.js — small tableau implementation of the dual (and primal) simplex method.
 *
 * Convention (see notes/sources.md):
 *   (P) min c^T x  s.t. A x = b, x >= 0          (D) max b^T y  s.t. A^T y <= c
 *   Tableau T is (m+1) x (N+1):
 *     row 0     = [ cbar_1 ... cbar_N | -z ]       cbar = c - A^T y,  z = c_B^T x_B
 *     row i>=1  = [ alpha_i1 ... alpha_iN | x_B(i) ]  alpha = A_B^{-1} A
 *   Dual simplex: leaving row = most negative x_B(i) (ties: smallest variable index);
 *                 entering col = argmin { cbar_j / |alpha_rj| : alpha_rj < 0 } (ties: smallest index).
 *
 * Works in the browser (window.DS) and is loaded unchanged by verify/harness.html.
 */
(function (global) {
  'use strict';
  const EPS = 1e-9;

  const clone2 = (T) => T.map((r) => r.slice());
  const zeros = (n) => new Array(n).fill(0);
  const clean = (v) => (Math.abs(v) < EPS ? 0 : v);

  /* ---------- Problem construction ---------------------------------------- */

  /** Turn an inequality-form LP into the standard (min, equality) form.
   *  lp = { sense:'min'|'max', c:[...], cons:[{a:[...], rel:'<='|'>=', b, label?}], sym?:'x' }
   *  A '>=' row is multiplied by -1 before its slack is added (as in [T] §6.2), so
   *  every slack column is +e_i and the slack basis has A_B = I.
   *  geo[j] describes variable j as a half-plane g.x >= h in the original x-space:
   *  x_j >= 0 for original variables, the constraint itself for slacks. */
  function standardize(lp) {
    const n = lp.c.length, m = lp.cons.length, N = n + m;
    const sgn = lp.sense === 'max' ? -1 : 1;
    const sym = lp.sym || 'x';
    const c = lp.c.map((v) => sgn * v).concat(zeros(m));
    const A = [], b = [], geo = [];
    for (let k = 0; k < n; k++) {
      const g = zeros(n); g[k] = 1;
      geo.push({ g, h: 0, label: `${sym}${k + 1} ≥ 0`, kind: 'var' });
    }
    lp.cons.forEach((con, i) => {
      const s = con.rel === '>=' ? -1 : 1;
      const row = con.a.map((v) => s * v).concat(zeros(m));
      row[n + i] = 1;
      A.push(row); b.push(s * con.b);
      geo.push({ g: con.a.map((v) => -s * v), h: -s * con.b, label: con.label || consLabel(con, sym), kind: 'con', row: i });
    });
    const names = [];
    for (let j = 0; j < N; j++) names.push(sym + (j + 1));
    return {
      n, m, N, A, b, c, sgn, geo, names, lp,
      slackCols: Array.from({ length: m }, (_, i) => n + i), // columns that form I in A
    };
  }

  /** Standard-form problem given directly (A has an identity in columns basis0). */
  function fromStandard({ A, b, c, names, sense, basis0 }) {
    const m = A.length, N = A[0].length;
    return {
      n: N, m, N, A: clone2(A), b: b.slice(), c: c.slice(), sgn: sense === 'max' ? -1 : 1,
      geo: null, names: names || Array.from({ length: N }, (_, j) => 'x' + (j + 1)),
      lp: null, slackCols: basis0.slice(),
    };
  }

  function consLabel(con, sym) {
    const terms = [];
    con.a.forEach((v, k) => {
      if (v === 0) return;
      const coef = Math.abs(v) === 1 ? '' : String(Math.abs(v));
      terms.push({ s: v < 0 ? '−' : '+', t: `${coef}${sym}${k + 1}` });
    });
    let out = terms.map((t, i) => (i === 0 ? (t.s === '−' ? '−' : '') + t.t : ` ${t.s} ${t.t}`)).join('');
    return `${out || '0'} ${con.rel === '>=' ? '≥' : '≤'} ${fmt(con.b)}`;
  }

  /* ---------- Tableau states ---------------------------------------------- */

  /** Build the tableau of basis `basis` from scratch: A_B^{-1}[A | b], row 0 = [c - A^T y | -c_B^T x_B]. */
  function tableauForBasis(P, basis) {
    const m = P.m, N = P.N;
    // Gauss-Jordan on [A | b] to make columns `basis` the identity.
    const T = P.A.map((row, i) => row.concat([P.b[i]]));
    for (let i = 0; i < m; i++) {
      const col = basis[i];
      let piv = -1, best = EPS;
      for (let r = i; r < m; r++) if (Math.abs(T[r][col]) > best) { best = Math.abs(T[r][col]); piv = r; }
      if (piv < 0) throw new Error('Columns do not form a basis');
      [T[i], T[piv]] = [T[piv], T[i]];
      const p = T[i][col];
      for (let j = 0; j <= N; j++) T[i][j] /= p;
      for (let r = 0; r < m; r++) if (r !== i && T[r][col] !== 0) {
        const f = T[r][col];
        for (let j = 0; j <= N; j++) T[r][j] -= f * T[i][j];
      }
    }
    const row0 = P.c.concat([0]);
    for (let i = 0; i < m; i++) {
      const cb = P.c[basis[i]];
      if (cb !== 0) for (let j = 0; j <= N; j++) row0[j] -= cb * T[i][j];
    }
    return { P, T: [row0].concat(T).map((r) => r.map(clean)), basis: basis.slice() };
  }

  const initialState = (P) => tableauForBasis(P, P.slackCols.slice());

  /** Pivot on (row r >= 1, column k). Returns a new state. */
  function pivot(state, r, k) {
    const T = clone2(state.T), N = state.P.N;
    const p = T[r][k];
    for (let j = 0; j <= N; j++) T[r][j] /= p;
    for (let i = 0; i < T.length; i++) {
      if (i === r || T[i][k] === 0) continue;
      const f = T[i][k];
      for (let j = 0; j <= N; j++) T[i][j] -= f * T[r][j];
    }
    const basis = state.basis.slice();
    basis[r - 1] = k;
    return { P: state.P, T: T.map((row) => row.map(clean)), basis };
  }

  /* ---------- Reading a state --------------------------------------------- */

  function xFull(s) {
    const x = zeros(s.P.N);
    s.basis.forEach((j, i) => { x[j] = s.T[i + 1][s.P.N]; });
    return x;
  }
  const point = (s) => xFull(s).slice(0, s.P.lp ? s.P.lp.c.length : s.P.N);
  const zStd = (s) => clean(-s.T[0][s.P.N]);              // objective of the min form
  const zOrig = (s) => clean(s.P.sgn * zStd(s));          // objective in the user's sense
  const cbar = (s) => s.T[0].slice(0, s.P.N);
  /** Dual solution y of the standard form: y_i = -cbar(slack column of row i). */
  const yStd = (s) => s.P.slackCols.map((j) => clean(-s.T[0][j]));
  /** A_B^{-1}: the columns of the tableau under the original identity columns. */
  const Binv = (s) => s.T.slice(1).map((row) => s.P.slackCols.map((j) => row[j]));
  const isDualFeasible = (s) => cbar(s).every((v) => v >= -EPS);
  const isPrimalFeasible = (s) => s.T.slice(1).every((row) => row[s.P.N] >= -EPS);
  const negativeRows = (s) => s.T.slice(1).map((row, i) => i + 1).filter((r) => s.T[r][s.P.N] < -EPS);
  const infeasibility = (s) => s.T.slice(1).reduce((acc, row) => acc + Math.max(0, -row[s.P.N]), 0);

  /* ---------- Dual simplex ------------------------------------------------- */

  /** Choose the leaving row. rule: 'most-negative' | 'smallest-index' | {seq:[names], at:iteration} | row number. */
  function chooseLeaving(s, rule) {
    const rows = negativeRows(s);
    if (!rows.length) return null;
    if (typeof rule === 'number') return rows.includes(rule) ? rule : null;
    if (rule && rule.name) {
      const r = s.basis.findIndex((j) => s.P.names[j] === rule.name) + 1;
      return rows.includes(r) ? r : null;
    }
    const val = (r) => s.T[r][s.P.N];
    const idx = (r) => s.basis[r - 1];
    if (rule === 'smallest-index') return rows.reduce((a, r) => (idx(r) < idx(a) ? r : a));
    return rows.reduce((a, r) => (val(r) < val(a) - EPS || (Math.abs(val(r) - val(a)) <= EPS && idx(r) < idx(a)) ? r : a));
  }

  /** Dual ratio test over row r. Returns {cands:[{j,cbar,alpha,ratio}], k} (k = null if no alpha_rj < 0). */
  function dualRatioTest(s, r) {
    const basic = new Set(s.basis);
    const cands = [];
    for (let j = 0; j < s.P.N; j++) {
      if (basic.has(j)) continue;
      const a = s.T[r][j];
      if (a < -EPS) cands.push({ j, cbar: s.T[0][j], alpha: a, ratio: clean(s.T[0][j] / -a) });
    }
    let k = null, best = Infinity;
    for (const c of cands) if (c.ratio < best - EPS) { best = c.ratio; k = c.j; }
    return { cands, k };
  }

  /** One dual simplex iteration from s. Returns {status, r, k, cands, next}. */
  function dualStep(s, rule) {
    if (!isDualFeasible(s)) return { status: 'not-dual-feasible' };
    if (isPrimalFeasible(s)) return { status: 'optimal' };
    const r = chooseLeaving(s, rule || 'most-negative');
    if (r === null) return { status: 'invalid-row' };
    const { cands, k } = dualRatioTest(s, r);
    if (k === null) return { status: 'infeasible', r, cands, ray: dualRay(s, r) };
    return { status: 'pivot', r, k, cands, next: pivot(s, r, k) };
  }

  /** Improving ray of the dual (max b^T y, A^T y <= c) certifying primal infeasibility:
   *  d = -(row r of A_B^{-1});  A^T d = -alpha_r <= 0  and  b^T d = -x_B(r) > 0. */
  function dualRay(s, r) { return Binv(s)[r - 1].map((v) => clean(-v)); }

  /** Run the dual simplex to termination. opts.rule as in chooseLeaving, or opts.seq = [leaving names...]. */
  function runDual(s0, opts = {}) {
    const steps = [];
    let s = s0;
    for (let it = 0; it < 100; it++) {
      const rule = opts.seq && it < opts.seq.length ? { name: opts.seq[it] } : (opts.rule || 'most-negative');
      const st = dualStep(s, rule);
      steps.push({ state: s, ...st });
      if (st.status !== 'pivot') return { steps, status: st.status };
      s = st.next;
    }
    return { steps, status: 'iteration-limit' };
  }

  /* ---------- Primal simplex (for comparison, Section 5, and the cut demo's base LP) ---- */

  function primalStep(s) {
    if (!isPrimalFeasible(s)) return { status: 'not-primal-feasible' };
    const N = s.P.N, basic = new Set(s.basis);
    let k = null, best = -EPS;
    for (let j = 0; j < N; j++) if (!basic.has(j) && s.T[0][j] < best - EPS) { best = s.T[0][j]; k = j; }
    if (k === null) return { status: 'optimal' };
    const cands = [];
    for (let i = 1; i < s.T.length; i++) {
      const a = s.T[i][k];
      if (a > EPS) cands.push({ r: i, x: s.T[i][N], alpha: a, ratio: clean(s.T[i][N] / a) });
    }
    if (!cands.length) return { status: 'unbounded', k, cands };
    let r = null, bestR = Infinity;
    for (const c of cands) {
      if (c.ratio < bestR - EPS || (Math.abs(c.ratio - bestR) <= EPS && s.basis[c.r - 1] < s.basis[r - 1])) { bestR = c.ratio; r = c.r; }
    }
    return { status: 'pivot', r, k, cands, next: pivot(s, r, k) };
  }

  function runPrimal(s0) {
    const steps = [];
    let s = s0;
    for (let it = 0; it < 100; it++) {
      const st = primalStep(s);
      steps.push({ state: s, ...st });
      if (st.status !== 'pivot') return { steps, status: st.status };
      s = st.next;
    }
    return { steps, status: 'iteration-limit' };
  }

  /* ---------- Warm-start operations ---------------------------------------- */

  /** Add the inequality cut (a.x rel beta) to an (optimal) state, [T] §7.2:
   *  the new slack becomes basic; its row is expressed in the current basis by
   *  subtracting multiples of the rows of basic variables. */
  function addCut(s, cut) {
    const P = s.P, n = P.lp.c.length, N = P.N + 1, m = P.m + 1;
    const sgnRow = cut.rel === '>=' ? -1 : 1;
    const A = P.A.map((row) => row.concat([0]));
    const newRow = zeros(N);
    cut.a.forEach((v, k) => { newRow[k] = sgnRow * v; });
    newRow[N - 1] = 1;
    A.push(newRow);
    const sym = P.lp.sym || 'x';
    const lp = { ...P.lp, cons: P.lp.cons.concat([{ a: cut.a.slice(), rel: cut.rel, b: cut.b, label: cut.label }]) };
    const geo = P.geo.concat([{ g: cut.a.map((v) => -sgnRow * v), h: -sgnRow * cut.b, label: cut.label || consLabel(cut, sym), kind: 'cut', row: m - 1 }]);
    const P2 = {
      ...P, N, m, A, b: P.b.concat([sgnRow * cut.b]), c: P.c.concat([0]), geo, lp,
      names: P.names.concat([sym + N]), slackCols: P.slackCols.concat([N - 1]),
    };
    // Extend the old tableau with a zero column for the new slack, then append the new row.
    const T = s.T.map((row) => row.slice(0, P.N).concat([0, row[P.N]]));
    const r = newRow.concat([sgnRow * cut.b]);
    s.basis.forEach((j, i) => {
      const f = r[j];
      if (f !== 0) for (let q = 0; q <= N; q++) r[q] -= f * T[i + 1][q];
    });
    T.push(r.map(clean));
    return { P: P2, T, basis: s.basis.concat([N - 1]) };
  }

  /** Replace the right-hand sides of the original constraints (values in the user's
   *  inequality form) and recompute x_B = A_B^{-1} b and -z; row 0 is untouched. */
  function changeRHS(s, newB) {
    const P = s.P;
    const lp = { ...P.lp, cons: P.lp.cons.map((con, i) => ({ ...con, b: newB[i], label: undefined })) };
    const P2 = standardize(lp);
    const T = clone2(s.T);
    const Bi = Binv(s);
    for (let i = 0; i < P.m; i++) T[i + 1][P.N] = clean(Bi[i].reduce((acc, v, q) => acc + v * P2.b[q], 0));
    let z = 0;
    s.basis.forEach((j, i) => { z += P.c[j] * T[i + 1][P.N]; });
    T[0][P.N] = clean(-z);
    return { P: P2, T, basis: s.basis.slice() };
  }

  /** The dual of  max c^T x s.t. A x <= b, x >= 0  as an inequality LP:
   *  min b^T y s.t. A^T y >= c, y >= 0  (variables named with `sym`). */
  function dualOfMaxLE(lp, sym) {
    const n = lp.c.length, m = lp.cons.length;
    const cons = [];
    for (let k = 0; k < n; k++) cons.push({ a: lp.cons.map((con) => con.a[k]), rel: '>=', b: lp.c[k] });
    return { sense: 'min', c: lp.cons.map((con) => con.b), cons, sym: sym || 'y' };
  }

  /* ---------- Formatting ---------------------------------------------------- */

  /** Best rational approximation p/q with q <= maxDen (continued fractions). */
  function toFrac(v, maxDen = 1000) {
    if (!isFinite(v)) return null;
    const sign = v < 0 ? -1 : 1;
    let x = Math.abs(v);
    let h0 = 0, h1 = 1, k0 = 1, k1 = 0;
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(x);
      const h2 = a * h1 + h0, k2 = a * k1 + k0;
      if (k2 > maxDen) break;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (Math.abs(x - a) < 1e-12) break;
      x = 1 / (x - a);
    }
    if (Math.abs(sign * h1 / k1 - v) > 1e-7) return null;
    return [sign * h1, k1];
  }

  /** Format a number: exact fraction when it has a small denominator, else 3 decimals. */
  function fmt(v, mode) {
    v = clean(v);
    if (mode === 'dec') return (Math.round(v * 1000) / 1000).toString().replace('-', '−');
    const f = toFrac(v);
    if (!f) return (Math.round(v * 1000) / 1000).toString().replace('-', '−');
    const s = f[1] === 1 ? String(Math.abs(f[0])) : `${Math.abs(f[0])}/${f[1]}`;
    return (f[0] < 0 ? '−' : '') + s;
  }
  /** Same, as a TeX string. */
  function tex(v) {
    v = clean(v);
    const f = toFrac(v);
    if (!f) return String(Math.round(v * 1000) / 1000);
    if (f[1] === 1) return String(f[0]);
    return (f[0] < 0 ? '-' : '') + `\\tfrac{${Math.abs(f[0])}}{${f[1]}}`;
  }

  /** JSON-friendly snapshot of a run (used by the verifier). */
  function serializeRun(run, kind) {
    const P = run.steps[0].state.P;
    return {
      kind, status: run.status,
      problem: { A: P.A, b: P.b, c: P.c, names: P.names, slackCols: P.slackCols, sgn: P.sgn, zConst: P.zConst || 0, lp: P.lp },
      steps: run.steps.map((st) => ({
        basis: st.state.basis.slice(), T: st.state.T, status: st.status,
        r: st.r ?? null, k: st.k ?? null,
        cands: (st.cands || []).map((c) => ({ ...c })),
        x: xFull(st.state), z: zStd(st.state), y: yStd(st.state),
        ray: st.ray || null,
      })),
    };
  }

  global.DS = {
    EPS, standardize, fromStandard, tableauForBasis, initialState, pivot,
    xFull, point, zStd, zOrig, cbar, yStd, Binv, isDualFeasible, isPrimalFeasible,
    negativeRows, infeasibility, chooseLeaving, dualRatioTest, dualStep, dualRay, runDual,
    primalStep, runPrimal, addCut, changeRHS, dualOfMaxLE, consLabel,
    toFrac, fmt, tex, serializeRun,
  };
})(typeof window !== 'undefined' ? window : globalThis);

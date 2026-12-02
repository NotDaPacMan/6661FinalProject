/* examples.js — every LP shown on the site, and computeAll(), which runs the solver
 * on each one. The page reads ALL displayed numbers from the object computeAll()
 * returns; verify/verify.py checks that same object against scipy and an
 * independent exact-arithmetic implementation. */
(function (global) {
  'use strict';
  const DS = global.DS;

  const EX = {
    /* E1 — [T] §6.2 (Tovey's full-tableau dual simplex example). */
    E1: {
      title: 'E1 · Tovey §6.2', source: '[T] §6.2',
      lp: {
        sense: 'min', c: [40, 50],
        cons: [
          { a: [1, 2], rel: '>=', b: 60 },
          { a: [-3, 5], rel: '>=', b: 15 },
          { a: [4, 3], rel: '>=', b: 90 },
        ],
      },
    },
    /* E2 — [T] §6.2.1 (primal simplex on the primal, dual simplex on the dual). */
    E2: {
      title: 'E2 · Tovey §6.2.1', source: '[T] §6.2.1',
      lp: {
        sense: 'max', c: [3, 5],
        cons: [
          { a: [1, 2], rel: '<=', b: 32 },
          { a: [1, 1], rel: '<=', b: 20 },
        ],
      },
    },
    /* E3 — [N] §4.3.5.1 numerical illustration, converted to min form (c -> -c). */
    E3: {
      title: 'E3 · Nemirovski §4.3.5.1', source: '[N] §4.3.5.1',
      std: {
        A: [
          [1, 2, 2, 1, 0, 0],
          [-2, -1, 2, 0, 1, 0],
          [2, 2, -1, 0, 0, 1],
        ],
        b: [20, -20, -1],
        c: [1, 1, 2, 0, 0, 0],
        basis0: [3, 4, 5],
      },
    },
    /* Practice problems */
    P1: { title: 'Tovey §6.8 Problem 4', lp: { sense: 'min', c: [20, 32, 45], cons: [
      { a: [1, 1, 2], rel: '>=', b: 10 }, { a: [3, 1, 1], rel: '>=', b: 12 }] } },
    P2: { title: 'Tovey §6.8 Problem 5', lp: { sense: 'min', c: [1, 1], cons: [
      { a: [1, 1], rel: '>=', b: 20 }, { a: [-3, -2], rel: '>=', b: 5 }] } },
    /* [N] Exercise 4.3, tableau A, converted to the site's convention (max -> min flips row 0). */
    P3: {
      title: 'Nemirovski Exercise 4.3 (tableau A)',
      tableau: {
        basis: [2, 0, 3, 5], // x3, x1, x4, x6
        T: [
          [0, 2, 0, 0, 4, 0, -16],
          [0, -2, 1, 0, 5, 0, 5],
          [1, 3, 0, 0, -6, 0, 2],
          [0, 1, 0, 1, 4, 0, 3],
          [0, 1, 0, 0, -2, 1, -1],
        ],
      },
    },
  };

  /** Cuts offered in the add-a-cut demo (all violated by E2's optimum (8, 12)). */
  const CUTS = [
    { id: 'c1', a: [0, 1], rel: '<=', b: 10, why: 'branch-and-bound: the "down" branch x₂ ≤ 10' },
    { id: 'c2', a: [1, 0], rel: '>=', b: 9, why: 'branch-and-bound: the "up" branch x₁ ≥ 9' },
    { id: 'c3', a: [1, 3], rel: '<=', b: 40, why: 'a general cutting plane x₁ + 3x₂ ≤ 40' },
    { id: 'c4', a: [2, 3], rel: '<=', b: 50, why: 'a shallow cut 2x₁ + 3x₂ ≤ 50' },
  ];

  /** Second-level branch used to show stacking cuts. */
  const SECOND_CUT = { a: [1, 0], rel: '<=', b: 9 };

  function stateOf(ex) {
    if (ex.lp) return DS.initialState(DS.standardize(ex.lp));
    if (ex.std) {
      const P = DS.fromStandard({ ...ex.std, sense: 'min' });
      return DS.initialState(P);
    }
    // a given tableau (P3): reconstruct a standard-form problem whose initial tableau it is
    const { T, basis } = ex.tableau;
    const m = T.length - 1, N = T[0].length - 1;
    const P = DS.fromStandard({
      A: T.slice(1).map((r) => r.slice(0, N)), b: T.slice(1).map((r) => r[N]),
      c: T[0].slice(0, N), basis0: basis, sense: 'min',
    });
    // The objective constant (−z = −16 ⇒ z = 16) is not part of c; keep it in the tableau.
    const s = DS.tableauForBasis(P, basis);
    s.T[0][N] = T[0][N];
    P.zConst = -T[0][N];
    return s;
  }

  function computeAll() {
    const R = { runs: {}, meta: {}, live: {} };
    const ser = (key, run, kind, extra) => {
      R.runs[key] = Object.assign(DS.serializeRun(run, kind), extra || {});
      R.live[key] = Object.assign({ kind }, run, extra || {});
      return run;
    };

    // E1: most-negative rule and Tovey's look-ahead path (x5 then x3 leave)
    const e1 = stateOf(EX.E1);
    ser('E1', DS.runDual(e1), 'dual');
    ser('E1_tovey', DS.runDual(e1, { seq: ['x5', 'x3'] }), 'dual');
    ser('E1_bland', DS.runDual(e1, { rule: 'smallest-index' }), 'dual', { rule: 'smallest-index' });
    // Degenerate optimum of E1: an extra dual pivot on the x1 row (RHS 0) gives another dual optimum
    const e1run = DS.runDual(e1);
    const e1opt = e1run.steps[e1run.steps.length - 1].state;
    const rx1 = e1opt.basis.indexOf(0) + 1;
    const rt = DS.dualRatioTest(e1opt, rx1);
    const e1alt = DS.pivot(e1opt, rx1, rt.k);
    const degRun = { steps: [
      { state: e1opt, status: 'pivot', r: rx1, k: rt.k, cands: rt.cands },
      { state: e1alt, status: 'optimal' }], status: 'optimal' };
    R.runs.E1_degenerate = Object.assign(DS.serializeRun(degRun, 'forced-pivot'), { forced: true });
    R.live.E1_degenerate = Object.assign({ kind: 'forced-pivot' }, degRun);

    // E2: primal simplex on the primal; dual simplex on its dual (named π as in Tovey)
    const e2 = stateOf(EX.E2);
    const e2run = ser('E2_primal', DS.runPrimal(e2), 'primal');
    const d2lp = DS.dualOfMaxLE(EX.E2.lp, 'π');
    R.meta.D2lp = d2lp;
    ser('D2_dual', DS.runDual(DS.initialState(DS.standardize(d2lp))), 'dual');
    const e2opt = e2run.steps[e2run.steps.length - 1].state;

    // E3: Nemirovski's illustration -> infeasible
    ser('E3', DS.runDual(stateOf(EX.E3)), 'dual');

    // Section 1 / cut demo: each preset cut added to E2's optimum, then dual simplex
    CUTS.forEach((cut) => ser('CUT_' + cut.id, DS.runDual(DS.addCut(e2opt, cut)), 'dual', { warm: true }));
    // a second cut on top of the first (branch-and-bound depth 2): x2 <= 10, then x1 <= 9
    const c1run = DS.runDual(DS.addCut(e2opt, CUTS[0]));
    const c1opt = c1run.steps[c1run.steps.length - 1].state;
    ser('CUT_c1_then', DS.runDual(DS.addCut(c1opt, SECOND_CUT)), 'dual', { warm: true });
    // cold-start comparison for cut c1: primal simplex from the slack basis of E2 + cut
    const lpC1 = { ...EX.E2.lp, cons: EX.E2.lp.cons.concat([CUTS[0]]) };
    ser('CUT_c1_cold', DS.runPrimal(DS.initialState(DS.standardize(lpC1))), 'primal');

    // Section 1: RHS change in E2 (b1: 32 -> 44)
    ser('RHS_E2', DS.runDual(DS.changeRHS(e2opt, [44, 20])), 'dual', { warm: true });

    // Practice
    ser('P1', DS.runDual(stateOf(EX.P1)), 'dual');
    ser('P2', DS.runDual(stateOf(EX.P2)), 'dual');
    ser('P3', DS.runDual(stateOf(EX.P3)), 'dual');
    const p4cut = { a: [0, 1], rel: '<=', b: 25 };
    ser('P4', DS.runDual(DS.addCut(e1opt, p4cut)), 'dual', { warm: true });
    ser('P5', DS.runDual(DS.changeRHS(e2opt, [32, 34])), 'dual', { warm: true });
    return R;
  }

  global.DSX = { EX, CUTS, SECOND_CUT, stateOf, computeAll };
})(typeof window !== 'undefined' ? window : globalThis);

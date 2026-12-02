/* app.js — wires the page: every number shown comes from DSX.computeAll() (verified by
 * verify/verify.py) or from the same DS functions run live on user input. */
(function () {
  'use strict';
  const R = DSX.computeAll();
  const L = R.live;
  const EX = DSX.EX;
  const $ = (id) => document.getElementById(id);
  const math = (el) => { if (window.renderMathInElement && el) window.renderMathInElement(el, TAB.KATEX_OPTS); };
  const last = (run) => run.steps[run.steps.length - 1].state;
  const f = (v) => TAB.f(v);
  const nmTex = TAB.nameTex;

  /* ------------------------------------------------------------ theme + TOC */
  $('theme-toggle').addEventListener('click', () => {
    const root = document.documentElement;
    const cur = root.getAttribute('data-theme') ||
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('ds-theme', next); } catch (e) { /* ignore */ }
  });
  const links = Array.from(document.querySelectorAll('#toc a'));
  const targets = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  const spy = () => {
    let cur = targets[0];
    for (const t of targets) if (t.getBoundingClientRect().top < 120) cur = t;
    links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + cur.id));
  };
  window.addEventListener('scroll', spy, { passive: true });
  spy();

  /* ------------------------------------------------------------ prose numbers */
  const NUMS = {
    'E2.x1': () => DS.point(last(L.E2_primal))[0],
    'E2.x2': () => DS.point(last(L.E2_primal))[1],
    'E2.z': () => DS.zOrig(last(L.E2_primal)),
    'E1.x1': () => DS.point(last(L.E1))[0],
    'E1.x2': () => DS.point(last(L.E1))[1],
    'E1t.x1after1': () => { const s = L.E1_tovey.steps[1].state; return DS.xFull(s)[0]; },
    'E1.row0': () => DS.cbar(L.E1.steps[0].state),
    'E1.xB0': () => L.E1.steps[0].state.T.slice(1).map((r) => r[r.length - 1]),
    'E1.cb1': () => DS.cbar(L.E1.steps[0].state)[0],
    'E1.cb2': () => DS.cbar(L.E1.steps[0].state)[1],
    // reduced cost of x1 if x2 (not the min-ratio column) entered in E1's first step
    'E1.wrong': () => { const st = L.E1.steps[0], c2 = st.cands.find((c) => c.j === 1); return st.state.T[0][0] + c2.ratio * st.state.T[st.r][0]; },
  };
  const NUMTXT = {
    'E1.piv': () => L.E1.steps.length - 1,
    'E1t.piv': () => L.E1_tovey.steps.length - 1,
    'E1b.piv': () => L.E1_bland.steps.length - 1,
  };
  document.querySelectorAll('[data-numtxt]').forEach((el) => { el.textContent = NUMTXT[el.dataset.numtxt](); });
  document.querySelectorAll('[data-num]').forEach((el) => {
    const v = NUMS[el.dataset.num]();
    el.replaceWith(document.createTextNode(Array.isArray(v) ? v.map(DS.tex).join(',') : DS.tex(v)));
  });
  document.body.normalize();

  /* ------------------------------------------------------------ shared legend */
  function legendHTML(kind) {
    return [
      '<span><span class="area"></span>feasible region</span>',
      '<span><span class="dot" style="background:var(--critical)"></span>basic solution, primal infeasible</span>',
      '<span><span class="dot" style="background:var(--good)"></span>basic solution, primal feasible</span>',
      `<span><span class="sw" style="border-color:var(--series-2)"></span>${kind === 'primal' ? 'leaving var: its constraint becomes binding' : 'leaving var: violated constraint becomes binding'}</span>`,
      '<span><span class="sw dash" style="border-color:var(--series-3)"></span>entering var: constraint released</span>',
      '<span><span class="sw dash" style="border-color:var(--series-1)"></span>objective contour cᵀx = z</span>',
      '<span><span class="sw" style="border-color:var(--text-primary)"></span>cone: binding normals g (×c̄ⱼ) and c</span>',
    ].join('');
  }

  /* ------------------------------------------------------------ small line chart */
  function lineChart(el, pts, opts = {}) {
    el.innerHTML = '';
    const W = 420, H = 190, m = { t: 14, r: 16, b: 28, l: 54 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', opts.aria || 'line chart');
    el.style.position = 'relative';
    if (!pts.length) return;
    const xs = d3.scaleLinear().domain([0, Math.max(1, pts.length - 1)]).range([m.l, W - m.r]);
    const vals = pts.map((p) => p.v).concat(opts.ref != null ? [opts.ref] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.1;
    const ys = d3.scaleLinear().domain([lo - pad, hi + pad]).nice().range([H - m.b, m.t]);
    svg.append('g').selectAll('line').data(ys.ticks(4)).join('line').attr('class', 'gridline')
      .attr('x1', m.l).attr('x2', W - m.r).attr('y1', (d) => ys(d)).attr('y2', (d) => ys(d));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
      .call(d3.axisBottom(xs).ticks(Math.min(pts.length, 8)).tickFormat(d3.format('d')).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`)
      .call(d3.axisLeft(ys).ticks(4).tickSizeOuter(0).tickFormat((d) => DS.fmt(d, 'dec')));
    svg.append('text').attr('class', 'ref-label').attr('x', W - m.r).attr('y', H - 2).attr('text-anchor', 'end').text('iteration');
    if (opts.ref != null) {
      svg.append('line').attr('class', 'ref').attr('x1', m.l).attr('x2', W - m.r).attr('y1', ys(opts.ref)).attr('y2', ys(opts.ref));
      svg.append('text').attr('class', 'ref-label').attr('x', m.l + 4).attr('y', ys(opts.ref) - 5).text(opts.refLabel || '');
    }
    svg.append('path').attr('class', 'line').attr('d', d3.line().x((p) => xs(p.i)).y((p) => ys(p.v))(pts));
    svg.selectAll('circle.mk').data(pts).join('circle').attr('class', (p) => 'mk' + (p.i === opts.cur ? ' cur' : ''))
      .attr('cx', (p) => xs(p.i)).attr('cy', (p) => ys(p.v)).attr('r', (p) => (p.i === opts.cur ? 6 : 4.5));
    const tip = d3.select(el).append('div').attr('class', 'tooltip');
    const cross = svg.append('line').attr('class', 'crosshair').attr('y1', m.t).attr('y2', H - m.b);
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b)
      .attr('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [mx] = d3.pointer(ev);
        const i = Math.max(0, Math.min(pts.length - 1, Math.round(xs.invert(mx))));
        const p = pts[i];
        cross.attr('x1', xs(p.i)).attr('x2', xs(p.i)).style('opacity', 1);
        const sc = el.clientWidth / W;
        tip.html(`iteration ${p.i}<br><b>${f(p.v)}</b>${p.note ? '<br>' + p.note : ''}`).style('opacity', 1)
          .style('left', (xs(p.i) * sc + 10) + 'px').style('top', (ys(p.v) * sc - 30) + 'px');
      })
      .on('mouseleave', () => { cross.style('opacity', 0); tip.style('opacity', 0); });
  }

  /* ------------------------------------------------------------ Section 3: c̄_j(t) chart */
  function ratioChart(el, legendEl, s, st) {
    el.innerHTML = '';
    const P = s.P, r = st.r, k = st.k, lv = s.basis[r - 1];
    const tStar = st.cands.find((c) => c.j === k).ratio;
    const tMax = tStar * 1.7;
    const nb = [];
    for (let j = 0; j < P.N; j++) if (!s.basis.includes(j)) nb.push(j);
    const lines = nb.map((j) => ({ j, c0: s.T[0][j], a: s.T[r][j] })).concat([{ j: lv, c0: 0, a: 1 }]);
    const color = (ln) => (ln.j === k ? 'var(--series-3)' : ln.j === lv ? 'var(--series-2)' : ln.a < 0 ? 'var(--series-1)' : 'var(--text-secondary)');
    const W = 420, H = 230, m = { t: 14, r: 64, b: 30, l: 44 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', 'Reduced costs as linear functions of the dual step t');
    const xs = d3.scaleLinear().domain([0, tMax]).range([m.l, W - m.r]);
    const ys0 = lines.flatMap((ln) => [ln.c0, ln.c0 + tMax * ln.a]);
    const ys = d3.scaleLinear().domain([Math.min(0, ...ys0), Math.max(...ys0)]).nice().range([H - m.b, m.t]);
    svg.append('g').selectAll('line').data(ys.ticks(5)).join('line').attr('class', 'gridline')
      .attr('x1', m.l).attr('x2', W - m.r).attr('y1', (d) => ys(d)).attr('y2', (d) => ys(d));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${ys(0)})`).call(d3.axisBottom(xs).ticks(5).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(ys).ticks(5).tickSizeOuter(0));
    svg.append('text').attr('class', 'ref-label').attr('x', W - m.r).attr('y', ys(0) + 26).attr('text-anchor', 'end').text('t');
    svg.append('line').attr('class', 'ref').attr('x1', xs(tStar)).attr('x2', xs(tStar)).attr('y1', m.t).attr('y2', H - m.b);
    svg.append('text').attr('class', 'ref-label').attr('x', xs(tStar) + 4).attr('y', m.t + 10).text(`t* = ${DS.fmt(tStar)}`);
    lines.forEach((ln) => {
      svg.append('line').attr('x1', xs(0)).attr('y1', ys(ln.c0)).attr('x2', xs(tMax)).attr('y2', ys(ln.c0 + tMax * ln.a))
        .attr('stroke', color(ln)).attr('stroke-width', 2);
      svg.append('text').attr('class', 'ref-label').attr('x', xs(tMax) + 4).attr('y', ys(ln.c0 + tMax * ln.a) + 4)
        .style('fill', 'var(--text-primary)').text(`c̄(${P.names[ln.j]})`);
    });
    svg.append('circle').attr('cx', xs(tStar)).attr('cy', ys(0)).attr('r', 5).attr('fill', 'var(--series-3)')
      .attr('stroke', 'var(--surface-1)').attr('stroke-width', 2);
    legendEl.innerHTML = [
      `<span><span class="sw" style="border-color:var(--series-3)"></span>entering ${P.names[k]} (first to hit 0)</span>`,
      '<span><span class="sw" style="border-color:var(--series-1)"></span>other candidates (ᾱᵣⱼ &lt; 0)</span>',
      `<span><span class="sw" style="border-color:var(--series-2)"></span>leaving ${P.names[lv]}: c̄ = t</span>`,
      '<span><span class="sw" style="border-color:var(--text-secondary)"></span>ᾱᵣⱼ ≥ 0 (never blocks)</span>',
    ].join('');
  }

  /* ------------------------------------------------------------ static renders */
  function renderStatic() {
    // Section 1: RHS change
    TAB.renderSequence($('seq-rhs'), L.RHS_E2, { firstTitle: 'Old optimal basis {x₂, x₁} with b = (44, 20): x_B recomputed' });
    // Section 2
    $('tab-s2').innerHTML = TAB.tableHTML(L.E1.steps[0].state, {});
    // Section 3
    const st0 = L.E1.steps[0];
    $('tab-s3').innerHTML = TAB.tableHTML(st0.state, { step: st0, kind: 'dual' });
    $('narr-s3').innerHTML = TAB.narrateDual(st0.state, st0, { rule: 'most-negative' });
    math($('narr-s3'));
    ratioChart($('chart-ratio'), $('chart-ratio-legend'), st0.state, st0);
    // Section 4, 7
    TAB.renderSequence($('seq-e3'), L.E3, { firstTitle: 'Initial tableau (basis x₄, x₅, x₆)' });
    TAB.renderSequence($('seq-e1'), L.E1, { rule: 'most-negative' });
    TAB.renderSequence($('seq-e1t'), L.E1_tovey, { rule: 'seq' });
    TAB.renderSequence($('seq-d2'), L.D2_dual, { rule: 'most-negative' });
    // Section 8: forced degenerate pivot
    renderDegenerate();
    // Practice
    renderPractice();
  }

  function renderDegenerate() {
    const [a, b] = L.E1_degenerate.steps;
    const xa = DS.point(a.state), xb = DS.point(b.state);
    const ya = DS.yStd(a.state), yb = DS.yStd(b.state);
    const kc = a.cands.find((c) => c.j === a.k);
    const P = a.state.P;
    $('seq-deg').innerHTML =
      `<div class="tab-seq"><div class="stepbox"><h5>E1 optimum: the basic variable x₁ is 0 (primal degenerate)</h5>${TAB.tableHTML(a.state, { step: a, kind: 'dual' })}` +
      `<div class="narration"><p>Force row $${nmTex(P.names[a.state.basis[a.r - 1]])}$ as pivot row (its RHS is $0$, not negative). Ratio test: $${a.cands.map((c) => `${nmTex(P.names[c.j])}:\\ ${TAB.t(c.cbar)}/|${TAB.t(c.alpha)}| = ${TAB.t(c.ratio)}`).join(',\\ ')}$, so $${nmTex(P.names[a.k])}$ enters with $t^* = ${TAB.t(kc.ratio)}$. The objective changes by $t^*\\cdot|x_{B(r)}| = ${TAB.t(kc.ratio)}\\cdot 0 = 0$.</p></div></div>` +
      `<div class="stepbox"><h5>After the degenerate pivot</h5>${TAB.tableHTML(b.state, {})}` +
      `<div class="narration"><p>Same primal point $x = (${xa.map(TAB.t).join(',')}) = (${xb.map(TAB.t).join(',')})$ and same $z = ${TAB.t(DS.zStd(b.state))}$, but the dual solution moved from $y = (${ya.map(TAB.t).join(',')})$ to $y = (${yb.map(TAB.t).join(',')})$. Both have $\\bar c\\ge 0$, so both are dual optimal.</p></div></div></div>`;
    math($('seq-deg'));
  }

  /* ------------------------------------------------------------ practice */
  const P3_ALL = (() => {
    // [N] Exercise 4.3 tableaux A–D, as printed (max form), converted to min form by negating row 0.
    const base = EX.P3.tableau.T.map((r) => r.slice());
    const mk = (row0max, x1row6) => {
      const T = base.map((r) => r.slice());
      T[0] = row0max.map((v) => -v).concat([-16]);
      T[2][5] = x1row6;
      return T;
    };
    return {
      A: mk([0, -2, 0, 0, -4, 0], 0),
      B: mk([0, -2, 0, 0, -4, -1], 0),
      C: mk([0, -2, 0, 0, 4, 0], 0),
      D: mk([0, -2, 0, 0, -4, 0], -1),
    };
  })();

  function tableauChecks(T, basis) {
    const N = T[0].length - 1, issues = [];
    basis.forEach((j, i) => {
      if (Math.abs(T[0][j]) > 1e-9) issues.push(`row 0 is not 0 on the basic column ${'x' + (j + 1)}`);
      for (let q = 1; q < T.length; q++) {
        const want = q === i + 1 ? 1 : 0;
        if (Math.abs(T[q][j] - want) > 1e-9) { issues.push(`basic column x${j + 1} is not a unit vector`); break; }
      }
    });
    for (let j = 0; j < N; j++) if (T[0][j] < -1e-9) issues.push(`c̄ of x${j + 1} is negative (not dual feasible)`);
    return issues;
  }

  function seqHTML(run, opts) { const d = document.createElement('div'); TAB.renderSequence(d, run, opts); return d.outerHTML; }

  function renderPractice() {
    // P1
    {
      const s0 = L.P1.steps[0].state, xb = s0.basis.map((j, i) => `${nmTex(s0.P.names[j])} = ${TAB.t(s0.T[i + 1][s0.P.N])}`);
      const st0 = L.P1.steps[0];
      $('sol-p1').innerHTML = `<p>(a) Negate both rows and add slacks $x_4,x_5$. The slack basis gives $${xb.join(',\\ ')}$ (infeasible) and $y = A_B^{-\\mathsf T}c_B = (${DS.yStd(s0).map(TAB.t).join(',')})$, with $\\bar c = c = (${DS.cbar(s0).map(TAB.t).join(',')})\\ge 0$ (dual feasible).</p>` +
        `<p>(b) Leaving: $${nmTex(s0.P.names[s0.basis[st0.r - 1]])}$; entering: $${nmTex(s0.P.names[st0.k])}$.</p><p>(c) Full run:</p>` + seqHTML(L.P1, {});
    }
    // P2
    {
      const fin = L.P2.steps[L.P2.steps.length - 1];
      const cons = EX.P2.lp.cons;
      const piDir = fin.ray.map((v, i) => (cons[i].rel === '>=' ? -v : v));
      $('sol-p2').innerHTML = seqHTML(L.P2, {}) +
        `<p>In Tovey's variables (the dual of the $\\ge$-form LP is $\\max 20\\pi_1 + 5\\pi_2$ s.t. $\\pi_1 - 3\\pi_2\\le 1$, $\\pi_1 - 2\\pi_2\\le 1$, $\\pi\\ge0$, with $\\pi = -y$ because our rows were negated), the direction of unboundedness is $\\pi = (${piDir.map(TAB.t).join(',')})$: it keeps both dual constraints satisfied (their left sides change by $${cons.map((_, q) => TAB.t(cons.reduce((acc, c, i) => acc + c.a[q] * piDir[i], 0))).join(',\\ ')}\\le 0$) and raises the dual objective at rate $${TAB.t(cons.reduce((acc, c, i) => acc + c.b * piDir[i], 0))}$.</p>`;
    }
    // P3
    {
      const basis = EX.P3.tableau.basis;
      const mkState = (T) => ({ P: { N: T[0].length - 1, names: ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'] }, T, basis });
      $('p3-tabs').innerHTML = Object.entries(P3_ALL).map(([k, T]) => `<div class="tab-caption"><b>Student ${k}</b></div>` + TAB.tableHTML(mkState(T), {})).join('');
      const verdicts = Object.entries(P3_ALL).map(([k, T]) => {
        const iss = tableauChecks(T, basis);
        return `<li><b>${k}</b>: ${iss.length ? 'invalid, ' + [...new Set(iss)].join('; ') : 'valid (basic columns are unit vectors with zero reduced cost, and row 0 ≥ 0)'}</li>`;
      }).join('');
      $('sol-p3').innerHTML = `<ul>${verdicts}</ul><p>Completing from tableau A:</p>` + seqHTML(L.P3, { firstTitle: 'Tableau A' }) +
        '<p class="small muted">The objective entry includes the constant 16 carried in the corner of the printed tableau.</p>';
    }
    // P4
    $('sol-p4').innerHTML = '<p>Append $x_2 + x_6 = 25$, make $x_6$ basic, and eliminate the basic variable $x_2$ from the new row. Then run dual simplex:</p>' +
      seqHTML(L.P4, { firstTitle: 'E1 optimal tableau + new row (x₆ basic)' });
    // P5
    {
      const s0 = L.P5.steps[0].state, Bi = DS.Binv(s0);
      $('sol-p5').innerHTML = `<p>From the optimal tableau, $A_B^{-1}$ (the slack columns, rows ordered as the basis $${s0.basis.map((j) => nmTex(s0.P.names[j])).join(',')}$) is $\\begin{pmatrix}${Bi.map((r) => r.map(TAB.t).join('&')).join('\\\\')}\\end{pmatrix}$, so $x_B = A_B^{-1}(32,34)^{\\mathsf T} = (${s0.T.slice(1).map((r) => TAB.t(r[s0.P.N])).join(',')})$. A negative entry means the basis is no longer primal feasible, but row 0 is unchanged and still $\\ge 0$, so dual simplex applies:</p>` +
        seqHTML(L.P5, { firstTitle: 'Old optimal basis, new b' });
    }
    document.querySelectorAll('.solution').forEach(math);
  }

  /* ------------------------------------------------------------ the lab */
  const lab = { key: 'E1', rule: 'most-negative', states: [], steps: [], idx: 0, P: null, customLP: null };
  const labPlot = new LPPlot($('lab-plot'), { onSelect: (i) => { lab.idx = i; renderLab(); } });
  $('lab-legend').innerHTML = legendHTML('dual');

  function labStart() {
    if (lab.key === 'E1') return DSX.stateOf(EX.E1);
    if (lab.key === 'D2') return DS.initialState(DS.standardize(R.meta.D2lp));
    if (lab.key === 'P2lab') return DSX.stateOf(EX.P2);
    return DS.initialState(DS.standardize(lab.customLP));
  }
  function labRuleAt(i) {
    if (lab.rule === 'seq') return lab.key === 'E1' && i < 2 ? { name: ['x5', 'x3'][i] } : 'most-negative';
    return lab.rule;
  }
  function labLoad() {
    const s0 = labStart();
    lab.P = s0.P;
    lab.states = [s0]; lab.idx = 0; lab.steps = [];
    // fix the window from complete runs under the automatic rules
    const pts = [];
    for (const rule of ['most-negative', 'smallest-index']) {
      if (!DS.isDualFeasible(s0)) break;
      DS.runDual(s0, { rule }).steps.forEach((st) => pts.push(st.state));
    }
    if (lab.key === 'E1') DS.runDual(s0, { seq: ['x5', 'x3'] }).steps.forEach((st) => pts.push(st.state));
    labPlot.o.axisNames = lab.key === 'D2' ? ['π₁', 'π₂'] : ['x₁', 'x₂'];
    labPlot.setExtent(lab.P.geo, pts.length ? pts : [s0]);
    // optimum for the reference line
    const full = DS.isDualFeasible(s0) ? DS.runDual(s0) : null;
    lab.ref = full && full.status === 'optimal' ? DS.zStd(last(full)) : null;
    lab.refStatus = full ? full.status : 'not-dual-feasible';
    analyzeLab();
    renderLab();
  }
  function analyzeLab() {
    const s = lab.states[lab.idx];
    if (lab.rule === 'manual' && DS.isDualFeasible(s) && !DS.isPrimalFeasible(s)) {
      lab.steps[lab.idx] = lab.steps[lab.idx] && lab.steps[lab.idx].manual ? lab.steps[lab.idx] : null;
    } else {
      lab.steps[lab.idx] = DS.dualStep(s, labRuleAt(lab.idx));
    }
  }
  function renderLab() {
    const s = lab.states[lab.idx], st = lab.steps[lab.idx];
    labPlot.render({ P: lab.P, states: lab.states, idx: lab.idx, step: st, showCone: $('lab-cone').checked, kind: 'dual' });
    const manualPick = lab.rule === 'manual' && DS.isDualFeasible(s) && !DS.isPrimalFeasible(s);
    TAB.renderTableau($('lab-tab'), s, {
      step: st || {}, kind: 'dual',
      clickable: manualPick ? DS.negativeRows(s) : [],
      onRowClick: manualPick ? (r) => {
        lab.states = lab.states.slice(0, lab.idx + 1); lab.steps = lab.steps.slice(0, lab.idx);
        lab.steps[lab.idx] = Object.assign(DS.dualStep(s, r), { manual: true });
        renderLab();
      } : null,
      caption: `Basis {${s.basis.map((j) => lab.P.names[j]).join(', ')}} · basic solution ${lab.idx}`,
    });
    let narr = st ? TAB.narrateDual(s, st, { rule: lab.rule }) :
      '<p><b>Manual mode:</b> click one of the rows with a red (negative) right-hand side to make it the pivot row. Any negative row is a legal choice.</p>';
    $('lab-narr').innerHTML = narr; math($('lab-narr'));
    const status = !DS.isDualFeasible(s) ? '<span class="badge bad">✗ not dual feasible</span>' :
      DS.isPrimalFeasible(s) ? '<span class="badge good">✓ optimal</span>' :
        st && st.status === 'infeasible' ? '<span class="badge bad">✗ primal infeasible</span>' :
          `<span class="badge neutral">pivot ${lab.idx} · ${DS.negativeRows(s).length} violated</span>`;
    $('lab-status').innerHTML = status;
    $('lab-back').disabled = lab.idx === 0;
    $('lab-next').disabled = !(lab.idx < lab.states.length - 1 || (st && st.status === 'pivot'));
    // charts
    const pts = lab.states.map((q, i) => ({ i, v: DS.zStd(q), note: DS.isPrimalFeasible(q) ? 'primal feasible' : 'primal infeasible' }));
    const minNote = lab.P.sgn < 0 ? ' (min form)' : '';
    lineChart($('chart-z'), pts, {
      cur: lab.idx, ref: lab.ref,
      refLabel: lab.ref != null ? `optimum ${f(lab.ref)}${minNote}` : '',
      aria: 'Objective value at each basis',
    });
    lineChart($('chart-inf'), lab.states.map((q, i) => ({ i, v: DS.infeasibility(q) })), { cur: lab.idx, ref: 0, refLabel: 'feasible', aria: 'Primal infeasibility at each basis' });
  }
  $('lab-next').addEventListener('click', () => {
    if (lab.idx < lab.states.length - 1) { lab.idx++; analyzeLab(); return renderLab(); }
    const st = lab.steps[lab.idx];
    if (!st || st.status !== 'pivot') return;
    lab.states.push(st.next); lab.idx++;
    analyzeLab(); renderLab();
  });
  $('lab-back').addEventListener('click', () => { if (lab.idx > 0) { lab.idx--; analyzeLab(); renderLab(); } });
  $('lab-reset').addEventListener('click', labLoad);
  $('lab-cone').addEventListener('change', renderLab);
  $('lab-ex').addEventListener('change', (e) => {
    if (e.target.value === 'custom' && !lab.customLP) { $('editor').open = true; readEditor(true); return; }
    lab.key = e.target.value; labLoad();
  });
  $('lab-rule').addEventListener('change', (e) => { lab.rule = e.target.value; labLoad(); });

  /* ------------------------------------------------------------ editor */
  function editorRow(con) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input type="number" step="any" value="${con.a[0]}" aria-label="a1"> x₁ +</td>` +
      `<td><input type="number" step="any" value="${con.a[1]}" aria-label="a2"> x₂</td>` +
      `<td><select aria-label="relation"><option value=">="${con.rel === '>=' ? ' selected' : ''}>≥</option><option value="<="${con.rel === '<=' ? ' selected' : ''}>≤</option></select></td>` +
      `<td><input type="number" step="any" value="${con.b}" aria-label="b"></td><td><button type="button" aria-label="remove constraint">✕</button></td>`;
    tr.querySelector('button').addEventListener('click', () => { tr.remove(); });
    $('ed-rows').appendChild(tr);
  }
  function setEditor(lp) {
    $('ed-sense').value = lp.sense; $('ed-c1').value = lp.c[0]; $('ed-c2').value = lp.c[1];
    $('ed-rows').innerHTML = ''; lp.cons.forEach(editorRow);
  }
  function readEditor(load) {
    const msg = $('ed-msg');
    const num = (el) => parseFloat(el.value);
    const lp = { sense: $('ed-sense').value, c: [num($('ed-c1')), num($('ed-c2'))], cons: [] };
    $('ed-rows').querySelectorAll('tr').forEach((tr) => {
      const ins = tr.querySelectorAll('input');
      lp.cons.push({ a: [num(ins[0]), num(ins[1])], rel: tr.querySelector('select').value, b: num(ins[2]) });
    });
    const bad = (v) => !isFinite(v);
    if (bad(lp.c[0]) || bad(lp.c[1]) || lp.cons.some((c) => bad(c.a[0]) || bad(c.a[1]) || bad(c.b))) {
      msg.className = 'msg bad'; msg.textContent = 'Every coefficient must be a number.'; return;
    }
    if (!lp.cons.length || lp.cons.length > 6) { msg.className = 'msg bad'; msg.textContent = 'Use between 1 and 6 constraints.'; return; }
    if (lp.cons.some((c) => c.a[0] === 0 && c.a[1] === 0)) { msg.className = 'msg bad'; msg.textContent = 'A constraint needs a nonzero coefficient.'; return; }
    const sg = lp.sense === 'max' ? -1 : 1;
    if (sg * lp.c[0] < 0 || sg * lp.c[1] < 0) {
      msg.className = 'msg bad';
      msg.textContent = `The slack basis is not dual feasible: in min form the costs are (${DS.fmt(sg * lp.c[0])}, ${DS.fmt(sg * lp.c[1])}), and dual simplex needs them ≥ 0. ` +
        (lp.sense === 'max' ? 'For a max problem use costs ≤ 0.' : 'Use nonnegative costs.') + ' (Otherwise run primal simplex / Phase I first.)';
      return;
    }
    const s0 = DS.initialState(DS.standardize(lp));
    const run = DS.runDual(s0);
    msg.className = 'msg good';
    msg.textContent = `Loaded. From the slack basis, dual simplex ${run.status === 'optimal' ? `reaches the optimum in ${run.steps.length - 1} pivot(s), objective ${DS.fmt(DS.zOrig(last(run)))}` : run.status === 'infeasible' ? `proves infeasibility after ${run.steps.length - 1} pivot(s)` : run.status}.`;
    if (load !== false) {
      lab.customLP = lp; lab.key = 'custom'; $('lab-ex').value = 'custom'; labLoad();
    }
  }
  $('ed-add').addEventListener('click', () => { if ($('ed-rows').querySelectorAll('tr').length < 6) editorRow({ a: [1, 1], rel: '>=', b: 10 }); });
  $('ed-run').addEventListener('click', () => readEditor(true));
  $('ed-e1').addEventListener('click', () => setEditor(EX.E1.lp));
  setEditor(EX.E1.lp);

  /* ------------------------------------------------------------ add-a-cut demo */
  const cut = { states: [], steps: [], idx: 0 };
  const cutPlot = new LPPlot($('cut-plot'), { onSelect: (i) => { cut.idx = i; renderCut(); } });
  $('cut-legend').innerHTML = legendHTML('dual') + '<span><span class="sw dash" style="border-color:var(--text-primary);border-top-style:dotted"></span>added cut</span>';
  const e2opt = last(L.E2_primal);
  const cutText = (c) => DS.consLabel(c, 'x');
  {
    const x = DS.point(e2opt);
    $('cut-base-text').innerHTML = `E2 <span class="cite">T §6.2.1</span>: max 3x₁ + 5x₂ s.t. x₁ + 2x₂ ≤ 32, x₁ + x₂ ≤ 20, x ≥ 0. Optimum (${x.map(f).join(', ')}), value ${f(DS.zOrig(e2opt))}, solved by primal simplex.`;
  }
  DSX.CUTS.forEach((c) => {
    const o = document.createElement('option'); o.value = c.id; o.textContent = `${cutText(c)} (${c.why})`;
    $('cut-preset').appendChild(o);
  });
  const presetGeo = DSX.CUTS.map((c) => ({ g: c.rel === '>=' ? c.a : c.a.map((v) => -v), h: c.rel === '>=' ? c.b : -c.b }));
  let pendingCut = DSX.CUTS[0];
  $('cut-preset').addEventListener('change', (e) => { pendingCut = DSX.CUTS.find((c) => c.id === e.target.value); });
  $('cut-custom').addEventListener('click', () => {
    const c = { a: [parseFloat($('cut-a1').value), parseFloat($('cut-a2').value)], rel: $('cut-rel').value, b: parseFloat($('cut-b').value) };
    if (![c.a[0], c.a[1], c.b].every(isFinite) || (c.a[0] === 0 && c.a[1] === 0)) { $('cut-stats').textContent = 'Custom cut: enter numbers, with at least one nonzero coefficient.'; return; }
    pendingCut = c; $('cut-stats').textContent = `Custom cut ready: ${cutText(c)}. Press “Add cut”.`;
  });

  function cutReset() {
    cut.states = [e2opt]; cut.steps = [DS.dualStep(e2opt, 'most-negative')]; cut.idx = 0; cut.cuts = [];
    cutPlot.setExtent(e2opt.P.geo.concat(presetGeo), L.E2_primal.steps.map((s) => s.state));
    $('cut-stats').textContent = 'Pick a cut and press “Add cut”. You can stack several cuts, as in a branch-and-bound dive.';
    renderCut();
  }
  function renderCut() {
    const s = cut.states[cut.idx], st = cut.steps[cut.idx];
    cutPlot.render({ P: s.P, states: cut.states, idx: cut.idx, step: st, showCone: $('cut-cone').checked, kind: 'dual' });
    TAB.renderTableau($('cut-tab'), s, { step: st, kind: 'dual', caption: `Basis {${s.basis.map((j) => s.P.names[j]).join(', ')}}` });
    $('cut-narr').innerHTML = cut.states.length === 1 && cut.cuts.length === 0
      ? '<p>This is the optimal tableau of the base LP. Add a cut that the current point violates: the new slack becomes basic with a negative value, while row 0 (and so dual feasibility) is untouched.</p>'
      : (cut.idx === 0 && cut.cuts.length ? `<p>Added <b>${cutText(cut.cuts[cut.cuts.length - 1])}</b>; the new slack $${nmTex(s.P.names[s.P.N - 1])}$ is basic with value $${TAB.t(DS.xFull(s)[s.P.N - 1])}$.</p>` : '') + TAB.narrateDual(s, st, { rule: 'most-negative' });
    math($('cut-narr'));
    $('cut-status').innerHTML = DS.isPrimalFeasible(s) ? '<span class="badge good">✓ optimal</span>' :
      st.status === 'infeasible' ? '<span class="badge bad">✗ infeasible</span>' : '<span class="badge bad">✗ primal infeasible</span>';
    $('cut-back').disabled = cut.idx === 0;
    $('cut-next').disabled = !(cut.idx < cut.states.length - 1 || st.status === 'pivot');
    $('cut-add').disabled = !(DS.isPrimalFeasible(s) && cut.idx === cut.states.length - 1);
  }
  $('cut-add').addEventListener('click', () => {
    const s = cut.states[cut.idx];
    const sNew = DS.addCut(s, pendingCut);
    cut.cuts.push(pendingCut);
    const run = DS.runDual(sNew);
    cut.states = [sNew]; cut.steps = [run.steps[0]]; cut.idx = 0;
    cutPlot.setExtent(e2opt.P.geo.concat(presetGeo), [e2opt].concat(run.steps.map((q) => q.state)), []);
    const warm = run.steps.length - 1;
    let cold = '';
    const allLE = sNew.P.lp.cons.every((c) => c.rel === '<=' && c.b >= 0);
    if (allLE) {
      const cr = DS.runPrimal(DS.initialState(DS.standardize(sNew.P.lp)));
      cold = ` A cold start (primal simplex from the slack basis of the enlarged LP) needs ${cr.steps.length - 1} pivots.`;
    } else cold = ' A cold start would first need Phase I, because the slack basis of the enlarged LP is not primal feasible.';
    $('cut-stats').textContent = `Warm start after this cut: ${warm} dual simplex pivot(s) to ${run.status === 'optimal' ? 'the new optimum, objective ' + DS.fmt(DS.zOrig(last(run))) : run.status === 'infeasible' ? 'a proof of infeasibility (prune this node)' : run.status}.` + cold;
    renderCut();
  });
  $('cut-next').addEventListener('click', () => {
    if (cut.idx < cut.states.length - 1) { cut.idx++; return renderCut(); }
    const st = cut.steps[cut.idx];
    if (st.status !== 'pivot') return;
    cut.states.push(st.next); cut.steps.push(DS.dualStep(st.next, 'most-negative')); cut.idx++;
    renderCut();
  });
  $('cut-back').addEventListener('click', () => { if (cut.idx > 0) { cut.idx--; renderCut(); } });
  $('cut-reset').addEventListener('click', cutReset);
  $('cut-cone').addEventListener('change', renderCut);

  /* ------------------------------------------------------------ side-by-side (Section 5) */
  const sbs = { idx: 0 };
  const plotP = new LPPlot($('sbs-plot-p'), { width: 480, height: 400, axisNames: ['x₁', 'x₂'] });
  const plotD = new LPPlot($('sbs-plot-d'), { width: 480, height: 400, axisNames: ['π₁', 'π₂'] });
  const runP = L.E2_primal, runD = L.D2_dual;
  plotP.setExtent(runP.steps[0].state.P.geo, runP.steps.map((s) => s.state));
  plotD.setExtent(runD.steps[0].state.P.geo, runD.steps.map((s) => s.state));

  // partner map: primal x_j (j < n) <-> dual surplus π_{m+j};  primal slack x_{n+i} <-> dual π_i
  function partnerOf(j, n, m) { return j < n ? m + j : j - n; }
  function correspondence() {
    const n = 2, m = 2, rows = [];
    for (let t = 0; t < runP.steps.length; t++) {
      const sp = runP.steps[t].state, sd = runD.steps[t].state, stp = runP.steps[t], std = runD.steps[t];
      const Np = []; for (let j = 0; j < sp.P.N; j++) if (!sp.basis.includes(j)) Np.push(j);
      const compl = Np.map((j) => partnerOf(j, n, m)).sort();
      const basisOK = JSON.stringify(compl) === JSON.stringify(sd.basis.slice().sort());
      let tabOK = true;
      sp.basis.forEach((b, i) => Np.forEach((v) => {
        const rd = sd.basis.indexOf(partnerOf(v, n, m)) + 1;
        if (Math.abs(sd.T[rd][partnerOf(b, n, m)] + sp.T[i + 1][v]) > 1e-9) tabOK = false;
        if (Math.abs(sd.T[rd][sd.P.N] - sp.T[0][v]) > 1e-9) tabOK = false;      // dual x_B = primal c̄
        if (Math.abs(sd.T[0][partnerOf(b, n, m)] - sp.T[i + 1][sp.P.N]) > 1e-9) tabOK = false; // dual c̄ = primal x_B
      }));
      if (Math.abs(sd.T[0][sd.P.N] + sp.T[0][sp.P.N]) > 1e-9) tabOK = false;
      let pv = '—', dv = '—', pivOK = '';
      if (stp.status === 'pivot') {
        const enter = sp.P.names[stp.k], leave = sp.P.names[sp.basis[stp.r - 1]];
        const dLeave = sd.P.names[sd.basis[std.r - 1]], dEnter = sd.P.names[std.k];
        pv = `${enter} enters, ${leave} leaves`;
        dv = `${dLeave} leaves, ${dEnter} enters`;
        pivOK = partnerOf(stp.k, n, m) === sd.basis[std.r - 1] && partnerOf(sp.basis[stp.r - 1], n, m) === std.k;
      } else { pv = 'optimal'; dv = 'optimal'; pivOK = stp.status === std.status; }
      rows.push({ t, pv, dv, basisOK, tabOK, pivOK, p: [sp.basis.map((j) => sp.P.names[j]), sd.basis.map((j) => sd.P.names[j])] });
    }
    return rows;
  }
  function renderSbs() {
    const i = sbs.idx;
    const sp = runP.steps[i], sd = runD.steps[i];
    plotP.render({ P: sp.state.P, states: runP.steps.map((s) => s.state), idx: i, step: sp, showCone: false, kind: 'primal' });
    plotD.render({ P: sd.state.P, states: runD.steps.map((s) => s.state), idx: i, step: sd, showCone: false, kind: 'dual' });
    $('sbs-tab-p').innerHTML = TAB.tableHTML(sp.state, { step: sp, kind: 'primal' });
    $('sbs-tab-d').innerHTML = TAB.tableHTML(sd.state, { step: sd, kind: 'dual' });
    $('sbs-narr-p').innerHTML = TAB.narratePrimal(sp.state, sp);
    $('sbs-narr-d').innerHTML = TAB.narrateDual(sd.state, sd, { rule: 'most-negative' });
    math($('sbs-narr-p')); math($('sbs-narr-d'));
    $('sbs-back').disabled = i === 0; $('sbs-next').disabled = i === runP.steps.length - 1;
    $('sbs-status').textContent = `basis ${i} of ${runP.steps.length - 1}`;
    const ok = (b) => (b ? '<span class="badge good">✓</span>' : '<span class="badge bad">✗</span>');
    $('sbs-corr').innerHTML = '<h4>Correspondence, computed from the two runs</h4><table class="plain"><thead><tr><th>basis</th><th>primal basis (E2)</th><th>dual basis (D2)</th><th>complementary?</th><th>pivot on primal</th><th>pivot on dual</th><th>partners match?</th><th>dual tableau = −(primal tableau)ᵀ?</th></tr></thead><tbody>' +
      correspondence().map((r) => `<tr${r.t === i ? ' style="background:var(--surface-2)"' : ''}><td>${r.t}</td><td>{${r.p[0].join(', ')}}</td><td>{${r.p[1].join(', ')}}</td><td>${ok(r.basisOK)}</td><td>${r.pv}</td><td>${r.dv}</td><td>${ok(r.pivOK)}</td><td>${ok(r.tabOK)}</td></tr>`).join('') +
      '</tbody></table><p class="small muted">Pairs: x₁↔π₃, x₂↔π₄ (primal variables ↔ dual surplus), x₃↔π₁, x₄↔π₂ (primal slacks ↔ dual variables). The last column checks, for every primal basic row i and nonbasic column v: dual entry (row partner(v), column partner(i)) = −ᾱᵢᵥ, dual x_B = primal c̄, dual c̄ = primal x_B, and the corners are negatives of each other.</p>';
  }
  $('sbs-next').addEventListener('click', () => { if (sbs.idx < runP.steps.length - 1) { sbs.idx++; renderSbs(); } });
  $('sbs-back').addEventListener('click', () => { if (sbs.idx > 0) { sbs.idx--; renderSbs(); } });

  /* ------------------------------------------------------------ Section 2 figures */
  const figA = new LPPlot($('fig-s2a'), { width: 460, height: 400 });
  const figB = new LPPlot($('fig-s2b'), { width: 460, height: 400 });
  function renderFigs() {
    const e1states = L.E1.steps.map((s) => s.state);
    [figA, figB].forEach((p) => p.setExtent(L.E1.steps[0].state.P.geo, e1states));
    figA.render({ P: e1states[1].P, states: e1states, idx: 1, step: null, showCone: true, kind: 'dual' });
    figB.render({ P: e1states[0].P, states: e1states, idx: e1states.length - 1, step: null, showCone: true, kind: 'dual' });
  }

  /* ------------------------------------------------------------ in-page self-check */
  function selfCheck() {
    let n = 0, bad = [];
    for (const [key, run] of Object.entries(R.runs)) {
      const fin = run.steps[run.steps.length - 1];
      if (run.status !== 'optimal' || run.kind === 'forced-pivot') continue;
      const { A, b, c } = run.problem, x = fin.x, y = fin.y, N = c.length;
      const cb = fin.T[0].slice(0, N);
      const ok = A.every((row, i) => Math.abs(row.reduce((s, a, j) => s + a * x[j], 0) - b[i]) < 1e-7) &&
        x.every((v) => v >= -1e-9) && cb.every((v) => v >= -1e-9) && x.every((v, j) => Math.abs(v * cb[j]) < 1e-7) &&
        Math.abs(c.reduce((s, cj, j) => s + cj * x[j], 0) - b.reduce((s, bi, i) => s + bi * y[i], 0)) < 1e-7;
      n++; if (!ok) bad.push(key);
    }
    $('live-check').innerHTML = bad.length ? `<span class="badge bad">✗ in-browser check failed for ${bad.join(', ')}</span>` :
      `<span class="badge good">✓</span> In-browser re-check just now: all ${n} optimal runs on this page satisfy $Ax=b$, $x\\ge0$, $\\bar c\\ge0$, $x_j\\bar c_j=0$ and $c^{\\mathsf T}x=b^{\\mathsf T}y$.`;
    math($('live-check'));
  }

  /* ------------------------------------------------------------ boot */
  function renderAll() {
    renderStatic(); renderFigs(); renderSbs(); renderLab(); renderCut();
  }
  $('num-mode').addEventListener('change', (e) => { TAB.NUM.mode = e.target.value; renderAll(); });
  math(document.body);
  labLoad();
  cutReset();
  renderStatic(); renderFigs(); renderSbs();
  selfCheck();
})();

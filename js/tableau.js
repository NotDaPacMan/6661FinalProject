/* tableau.js — render a tableau state with pivot highlighting, and narrate a step.
 * All numbers are read from the DS state / step objects. */
(function (global) {
  'use strict';
  const DS = global.DS;
  const NUM = { mode: 'frac' };

  const f = (v) => DS.fmt(v, NUM.mode);
  const t = (v) => (NUM.mode === 'dec' ? DS.fmt(v, 'dec').replace('−', '-') : DS.tex(v));
  const nameTex = (nm) => nm.replace(/^([a-zπ]+)(\d+)$/i, (_, a, d) => `${a === 'π' ? '\\pi' : a}_{${d}}`);

  /** Build the HTML table for state s. opts: {step, kind:'dual'|'primal', clickable:[rows], caption} */
  function tableHTML(s, opts = {}) {
    const P = s.P, N = P.N, st = opts.step || {}, kind = opts.kind || 'dual';
    const basic = new Set(s.basis);
    const isPivot = st.status === 'pivot' || st.status === 'infeasible';
    const r = isPivot ? st.r : null, k = st.status === 'pivot' ? st.k : null;
    const cands = new Set(kind === 'dual' ? (st.cands || []).map((c) => c.j) : []);
    const pcands = new Set(kind === 'primal' ? (st.cands || []).map((c) => c.r) : []);
    const clickable = new Set(opts.clickable || []);
    let h = '<div class="tab-wrap"><table class="tab"><thead><tr><th class="lbl">basis</th>';
    for (let j = 0; j < N; j++) h += `<th class="${j === k ? 'pivot-col' : ''}">${P.names[j]}</th>`;
    h += '<th class="rhs">RHS</th>' + (kind === 'primal' && isPivot ? '<th>ratio</th>' : '') + '</tr></thead><tbody>';
    // row 0
    h += '<tr class="row0"><td class="lbl" title="row 0: reduced costs c̄, with −z in the corner">row 0: c̄ | −z</td>';
    for (let j = 0; j < N; j++) {
      const v = s.T[0][j];
      const cls = [j === k ? 'pivot-col' : '', v < -DS.EPS ? 'neg' : '', basic.has(j) ? 'basic-col' : ''].join(' ');
      h += `<td class="${cls}">${f(v)}</td>`;
    }
    h += `<td class="rhs">${f(s.T[0][N])}</td>` + (kind === 'primal' && isPivot ? '<td></td>' : '') + '</tr>';
    for (let i = 1; i < s.T.length; i++) {
      const rowCls = [i === r ? 'pivot-row' : '', clickable.has(i) ? 'clickable' : ''].join(' ');
      h += `<tr class="${rowCls}" data-row="${i}"${clickable.has(i) ? ' tabindex="0" role="button" aria-label="choose this row as pivot row"' : ''}><td class="lbl">${P.names[s.basis[i - 1]]}</td>`;
      for (let j = 0; j < N; j++) {
        const v = s.T[i][j];
        const cls = [j === k ? 'pivot-col' : '', i === r && cands.has(j) ? 'cand' : '', i === r && j === k ? 'pivot-el' : '',
          kind === 'primal' && j === k && pcands.has(i) ? 'cand' : ''].join(' ');
        h += `<td class="${cls}">${f(v)}</td>`;
      }
      const rhs = s.T[i][N];
      h += `<td class="rhs ${rhs < -DS.EPS ? 'neg' : ''}">${f(rhs)}</td>`;
      if (kind === 'primal' && isPivot) {
        const c = (st.cands || []).find((q) => q.r === i);
        h += `<td class="${i === r ? 'pivot-col' : ''}" style="font-style:italic">${c ? f(c.ratio) : ''}</td>`;
      }
      h += '</tr>';
    }
    if (kind === 'dual' && isPivot) {
      h += '<tr class="ratio"><td class="lbl">c̄ⱼ / |ᾱᵣⱼ|</td>';
      for (let j = 0; j < N; j++) {
        const c = (st.cands || []).find((q) => q.j === j);
        h += `<td class="${j === k ? 'min' : ''}">${c ? f(c.ratio) : ''}</td>`;
      }
      h += `<td class="rhs">${st.status === 'infeasible' ? 'none' : ''}</td></tr>`;
    }
    h += '</tbody></table></div>';
    if (opts.caption) h = `<div class="tab-caption">${opts.caption}</div>` + h;
    return h;
  }

  function renderTableau(el, s, opts = {}) {
    el.innerHTML = tableHTML(s, opts);
    if (opts.onRowClick) {
      el.querySelectorAll('tr.clickable').forEach((tr) => {
        const go = () => opts.onRowClick(+tr.dataset.row);
        tr.addEventListener('click', go);
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    }
  }

  const ruleText = {
    'most-negative': 'the most negative basic variable',
    'smallest-index': 'the negative basic variable with the smallest index',
    manual: 'your choice',
    seq: 'Tovey’s look-ahead choice',
  };

  /** Narrate one dual-simplex step (returns HTML with TeX). */
  function narrateDual(s, st, opts = {}) {
    const P = s.P, N = P.N, nm = (j) => nameTex(P.names[j]);
    const zNow = DS.zStd(s);
    const out = [];
    if (st.status === 'not-dual-feasible') {
      return '<p>This basis is <b>not dual feasible</b> (some $\\bar c_j<0$), so the dual simplex method cannot start here.</p>';
    }
    if (st.status === 'optimal') {
      const x = DS.point(s);
      out.push(`<p><span class="badge good">✓ optimal</span> Every basic variable is $\\ge 0$ and every $\\bar c_j \\ge 0$, so this basis is primal <em>and</em> dual feasible, which means it is optimal.</p>`);
      if (P.lp) out.push(`<p>$(${x.map((_, j) => nm(j)).join(',')})^* = (${x.map(t).join(',\\,')})$, objective $= ${t(DS.zOrig(s))}$` + (P.sgn < 0 ? ' (max form)' : '') + '.</p>');
      else out.push(`<p>Objective (min form) $z^* = ${t(zNow)}$.</p>`);
      return out.join('');
    }
    const negs = DS.negativeRows(s).map((r) => `${nm(s.basis[r - 1])} = ${t(s.T[r][N])}`);
    const lv = s.basis[st.r - 1];
    out.push(`<p>Negative basic variables: $${negs.join(',\\; ')}$. Leaving row: $${nm(lv)}$ (${ruleText[opts.rule] || ruleText['most-negative']}).</p>`);
    if (st.status === 'infeasible') {
      out.push(`<p><span class="badge bad">✗ primal infeasible</span> Row $${nm(lv)}$ has no negative entry $\\bar\\alpha_{rj}$, so it reads $${nm(lv)} + \\sum_{j\\in N}\\bar\\alpha_{rj}x_j = ${t(s.T[st.r][N])}$ with all $\\bar\\alpha_{rj}\\ge 0$, which no $x\\ge 0$ satisfies. Equivalently, the dual can move along $d = (${st.ray.map(t).join(',\\,')})$ forever: $A^{\\mathsf T}d\\le 0$ and $b^{\\mathsf T}d = ${t(-s.T[st.r][N])} > 0$. Since the current $y$ is dual feasible, the dual problem is unbounded.</p>`);
      return out.join('');
    }
    const cl = st.cands.map((c) => `${nm(c.j)}:\\ ${t(c.cbar)}/|${t(c.alpha)}| = ${t(c.ratio)}`);
    const kc = st.cands.find((c) => c.j === st.k);
    out.push(`<p>Ratio test over the negative entries of that row: $${cl.join(',\\quad ')}$. The minimum is attained by $${nm(st.k)}$, which <b>enters</b>; the pivot element is $\\bar\\alpha_{r,${nm(st.k)}} = ${t(kc.alpha)}$.</p>`);
    out.push(`<p>Step length in the dual: $t^* = ${t(kc.ratio)}$. Dual objective $b^{\\mathsf T}y$ goes from $${t(zNow)}$ to $${t(zNow)} + ${t(kc.ratio)}\\cdot|${t(s.T[st.r][N])}| = ${t(zNow + kc.ratio * -s.T[st.r][N])}$` +
      (P.sgn < 0 ? ' (min-form values)' : '') + '.</p>');
    if (P.geo) {
      out.push(`<p class="small muted">Geometry: the violated constraint <b style="color:var(--series-2)">${P.geo[lv].label}</b> becomes binding, and <b style="color:var(--series-3)">${P.geo[st.k].label}</b> is released.</p>`);
    }
    return out.join('');
  }

  function narratePrimal(s, st) {
    const P = s.P, N = P.N, nm = (j) => nameTex(P.names[j]);
    if (st.status === 'optimal') {
      const x = DS.point(s);
      return `<p><span class="badge good">✓ optimal</span> All $\\bar c_j\\ge 0$. $x^* = (${x.map(t).join(',\\,')})$, objective $${t(DS.zOrig(s))}$${P.sgn < 0 ? ' (max form)' : ''}.</p>`;
    }
    if (st.status !== 'pivot') return `<p>${st.status}</p>`;
    const cl = st.cands.map((c) => `${nm(s.basis[c.r - 1])}:\\ ${t(c.x)}/${t(c.alpha)} = ${t(c.ratio)}`);
    return `<p>Most negative reduced cost: $\\bar c_{${nm(st.k)}} = ${t(s.T[0][st.k])}$, so $${nm(st.k)}$ <b>enters</b>. ` +
      `Ratio test over positive column entries: $${cl.join(',\\quad ')}$, so $${nm(s.basis[st.r - 1])}$ <b>leaves</b>.</p>`;
  }

  /** Render a whole run as a sequence of tableaux with narration. */
  function renderSequence(el, run, opts = {}) {
    const kind = run.kind === 'primal' ? 'primal' : 'dual';
    el.classList.add('tab-seq');
    el.innerHTML = run.steps.map((st, i) => {
      const title = opts.titles && opts.titles[i] ? opts.titles[i] : (i === 0 ? (opts.firstTitle || 'Initial tableau') : `After pivot ${i}`);
      const narr = kind === 'primal' ? narratePrimal(st.state, st) : narrateDual(st.state, st, { rule: opts.rule });
      return `<div class="stepbox"><h5>${title}</h5>${tableHTML(st.state, { step: st, kind })}<div class="narration">${narr}</div></div>`;
    }).join('');
    if (global.renderMathInElement) global.renderMathInElement(el, KATEX_OPTS);
  }

  const KATEX_OPTS = {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
    throwOnError: false,
  };

  global.TAB = { NUM, tableHTML, renderTableau, narrateDual, narratePrimal, renderSequence, KATEX_OPTS, nameTex, f, t };
})(window);

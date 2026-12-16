/* plot.js — D3 drawing of a 2-variable LP and the basic solutions visited by a simplex run.
 * Every coordinate comes from the solver states (DS); nothing is typed in by hand. */
(function (global) {
  'use strict';
  const DS = global.DS;
  let uid = 0;

  /** Keep the part of polygon `poly` with g.p >= h (Sutherland–Hodgman, one half-plane). */
  function clipPolygon(poly, g, h) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length];
      const fp = g[0] * P[0] + g[1] * P[1] - h, fq = g[0] * Q[0] + g[1] * Q[1] - h;
      if (fp >= -1e-12) out.push(P);
      if ((fp >= -1e-12) !== (fq >= -1e-12)) {
        const t = fp / (fp - fq);
        out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
      }
    }
    return out;
  }

  /** Segment of the line g.x = h inside the box [x0,x1]x[y0,y1] (or null). */
  function lineInBox(g, h, [x0, x1, y0, y1]) {
    const pts = [];
    if (Math.abs(g[1]) > 1e-12) {
      for (const x of [x0, x1]) { const y = (h - g[0] * x) / g[1]; if (y >= y0 - 1e-9 && y <= y1 + 1e-9) pts.push([x, y]); }
    }
    if (Math.abs(g[0]) > 1e-12) {
      for (const y of [y0, y1]) { const x = (h - g[1] * y) / g[0]; if (x >= x0 - 1e-9 && x <= x1 + 1e-9) pts.push([x, y]); }
    }
    const uniq = [];
    for (const p of pts) if (!uniq.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9)) uniq.push(p);
    return uniq.length >= 2 ? [uniq[0], uniq[1]] : null;
  }

  /** Data extent: intersections of constraint lines (in the closed first quadrant) plus the given points. */
  function extentFor(geo, points) {
    const pts = points.slice();
    for (let i = 0; i < geo.length; i++) for (let j = i + 1; j < geo.length; j++) {
      const a = geo[i], b = geo[j];
      const det = a.g[0] * b.g[1] - a.g[1] * b.g[0];
      if (Math.abs(det) < 1e-12) continue;
      const x = (a.h * b.g[1] - a.g[1] * b.h) / det, y = (a.g[0] * b.h - a.h * b.g[0]) / det;
      if (x >= -1e-9 && y >= -1e-9 && x < 1e4 && y < 1e4) pts.push([x, y]);
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    let x0 = Math.min(0, ...xs), x1 = Math.max(1, ...xs), y0 = Math.min(0, ...ys), y1 = Math.max(1, ...ys);
    const px = (x1 - x0) * 0.1, py = (y1 - y0) * 0.1;
    return [x0 - (x0 < 0 ? px : px * 0.35), x1 + px, y0 - (y0 < 0 ? py : py * 0.35), y1 + py];
  }

  class LPPlot {
    constructor(el, opts = {}) {
      this.el = el;
      this.o = Object.assign({ width: 540, height: 460, margin: { t: 12, r: 14, b: 38, l: 46 }, axisNames: null, onSelect: null }, opts);
      this.id = 'lp' + (++uid);
      el.classList.add('plot-wrap');
      const { width, height } = this.o;
      this.svg = d3.select(el).append('svg').attr('class', 'lp-plot').attr('viewBox', `0 0 ${width} ${height}`)
        .attr('role', 'img');
      const defs = this.svg.append('defs');
      const mk = (id, cls) => defs.append('marker').attr('id', id).attr('viewBox', '0 0 10 10').attr('refX', 8).attr('refY', 5)
        .attr('markerWidth', 7).attr('markerHeight', 7).attr('orient', 'auto-start-reverse')
        .append('path').attr('d', 'M0,0 L10,5 L0,10 z').attr('style', cls);
      mk(this.id + '-c', 'fill: var(--series-1)');
      mk(this.id + '-n', 'fill: var(--text-primary)');
      defs.append('clipPath').attr('id', this.id + '-clip').append('rect');
      this.gGrid = this.svg.append('g');
      this.gAxes = this.svg.append('g');
      const inner = this.svg.append('g').attr('clip-path', `url(#${this.id}-clip)`);
      this.gFeas = inner.append('g');
      this.gCons = inner.append('g');
      this.gContour = inner.append('g');
      this.gCone = inner.append('g');
      this.gPath = inner.append('g');
      this.gLabels = this.svg.append('g');
      this.gIter = this.svg.append('g');
      this.tip = d3.select(el).append('div').attr('class', 'tooltip');
    }

    /** Fix the coordinate window from a problem and a set of states (equal x/y scale). */
    setExtent(geo, states, extraPoints = []) {
      const pts = states.map((s) => DS.point(s)).concat(extraPoints);
      let [x0, x1, y0, y1] = extentFor(geo, pts);
      const { width, height, margin: m } = this.o;
      const W = width - m.l - m.r, H = height - m.t - m.b;
      const unit = Math.max((x1 - x0) / W, (y1 - y0) / H);
      x1 = x0 + unit * W; y1 = y0 + unit * H;
      this.box = [x0, x1, y0, y1];
      this.x = d3.scaleLinear().domain([x0, x1]).range([m.l, m.l + W]);
      this.y = d3.scaleLinear().domain([y0, y1]).range([m.t + H, m.t]);
      this.svg.select(`#${this.id}-clip rect`).attr('x', m.l).attr('y', m.t).attr('width', W).attr('height', H);
      this.drawAxes();
    }

    drawAxes() {
      const { x, y } = this, m = this.o.margin;
      const names = this.o.axisNames || ['x₁', 'x₂'];
      this.gGrid.selectAll('*').remove(); this.gAxes.selectAll('*').remove();
      this.gGrid.selectAll('line.v').data(x.ticks(8)).join('line').attr('class', 'gridline')
        .attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', y.range()[0]).attr('y2', y.range()[1]);
      this.gGrid.selectAll('line.h').data(y.ticks(8)).join('line').attr('class', 'gridline')
        .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).attr('x1', x.range()[0]).attr('x2', x.range()[1]);
      this.gAxes.append('g').attr('class', 'axis').attr('transform', `translate(0,${y.range()[0]})`).call(d3.axisBottom(x).ticks(8).tickSizeOuter(0));
      this.gAxes.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(8).tickSizeOuter(0));
      this.gAxes.append('text').attr('class', 'cons-label').attr('x', x.range()[1]).attr('y', y.range()[0] + 32).attr('text-anchor', 'end').text(names[0]);
      this.gAxes.append('text').attr('class', 'cons-label').attr('x', m.l - 34).attr('y', m.t + 4).attr('text-anchor', 'start').text(names[1]);
    }

    /** Place a text label, nudging it down until it does not overlap labels placed earlier. */
    placeLabel(layer, placed, x0, y0, text, anchor, cls) {
      const w = text.length * 6.1, h = 12;
      let y = y0;
      const box = (yy) => { const l = anchor === 'end' ? x0 - w : x0; return { l, r: l + w, t: yy - h, b: yy + 2 }; };
      for (let tries = 0; tries < 10; tries++) {
        const b = box(y);
        if (!placed.some((q) => b.l < q.r && b.r > q.l && b.t < q.b && b.b > q.t)) break;
        y += 13;
      }
      placed.push(box(y));
      return layer.append('text').attr('class', cls).attr('x', x0).attr('y', y).attr('text-anchor', anchor).text(text);
    }

    /** Draw run `states[0..idx]` with step info `step` (transition out of states[idx]). */
    render({ P, states, idx, step, showCone, kind }) {
      const { x, y } = this, box = this.box;
      const geo = P.geo, s = states[idx];
      // feasible region
      let poly = [[box[0], box[2]], [box[1], box[2]], [box[1], box[3]], [box[0], box[3]]];
      geo.forEach((c) => { poly = clipPolygon(poly, c.g, c.h); });
      this.gFeas.selectAll('*').remove();
      if (poly.length >= 3) this.gFeas.append('path').attr('class', 'feasible').attr('d', 'M' + poly.map((p) => `${x(p[0])},${y(p[1])}`).join('L') + 'Z');

      // constraints (index j of geo = standard-form variable j)
      const leaving = step && (step.status === 'pivot' || step.status === 'infeasible') && kind !== 'primal' ? s.basis[step.r - 1] : null;
      const entering = step && step.status === 'pivot' ? (kind === 'primal' ? step.k : step.k) : null;
      // in the primal simplex the *entering* variable's constraint is released and the leaving one becomes binding
      const leavingP = step && step.status === 'pivot' && kind === 'primal' ? s.basis[step.r - 1] : null;
      const becomesBinding = kind === 'primal' ? leavingP : leaving;
      const released = entering;
      this.gCons.selectAll('*').remove(); this.gLabels.selectAll('*').remove();
      const placed = [];
      geo.forEach((c, j) => {
        const seg = lineInBox(c.g, c.h, box);
        if (!seg) return;
        const cls = 'cons' + (c.kind === 'cut' ? ' cut' : '') + (j === becomesBinding ? ' leaving' : j === released ? ' entering' : '');
        this.gCons.append('line').attr('class', cls)
          .attr('x1', x(seg[0][0])).attr('y1', y(seg[0][1])).attr('x2', x(seg[1][0])).attr('y2', y(seg[1][1]));
        // label at the end with the larger screen-y-up / right position
        const end = seg.slice().sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]))[0];
        let lx = x(end[0]), ly = y(end[1]);
        const m = this.o.margin;
        let anchor = 'start';
        if (c.kind === 'var') { // axes: label near the far end
          if (c.g[0] === 1) { lx = x(0) + 5; ly = m.t + 26; } else { lx = x.range()[1] - 4; ly = y(0) - 6; anchor = 'end'; }
        } else {
          ly = Math.max(m.t + 11, Math.min(ly + 12, y.range()[0] - 4));
          if (lx > x.range()[1] - 150) { anchor = 'end'; lx -= 4; } else lx += 5;
        }
        const lcls = 'cons-label' + (j === becomesBinding ? ' leaving' : j === released ? ' entering' : '');
        this.placeLabel(this.gLabels, placed, lx, ly, `${c.label}  (${P.names[j]})`, anchor, lcls);
      });

      // objective contour through the current basic solution: c.x = z
      const c2 = P.c.slice(0, 2), z = DS.zStd(s) - (P.zConst || 0);
      this.gContour.selectAll('*').remove();
      const cseg = (Math.abs(c2[0]) + Math.abs(c2[1]) > 0) ? lineInBox(c2, z, box) : null;
      if (cseg) {
        this.gContour.append('line').attr('class', 'contour')
          .attr('x1', x(cseg[0][0])).attr('y1', y(cseg[0][1])).attr('x2', x(cseg[1][0])).attr('y2', y(cseg[1][1]));
      }

      // cone of the vectors orthogonal to the binding (nonbasic) constraints, and the min-form cost vector c
      this.gCone.selectAll('*').remove();
      const p = DS.point(s);
      if (showCone) {
        const L = (box[1] - box[0]) * 0.16;
        const nb = [];
        for (let j = 0; j < P.N; j++) if (!s.basis.includes(j)) nb.push(j);
        const unit = (v) => { const r = Math.hypot(v[0], v[1]); return [v[0] / r, v[1] / r]; };
        const us = nb.map((j) => unit(geo[j].g));
        if (us.length === 2) {
          const mid = unit([us[0][0] + us[1][0], us[0][1] + us[1][1]]);
          const wedge = [p, [p[0] + L * us[0][0], p[1] + L * us[0][1]], [p[0] + L * mid[0], p[1] + L * mid[1]], [p[0] + L * us[1][0], p[1] + L * us[1][1]]];
          this.gCone.append('path').attr('class', 'cone').attr('d', 'M' + wedge.map((q) => `${x(q[0])},${y(q[1])}`).join('L') + 'Z');
        }
        nb.forEach((j, t) => {
          const u = us[t], e = [p[0] + L * u[0], p[1] + L * u[1]];
          this.gCone.append('line').attr('class', 'normal').attr('marker-end', `url(#${this.id}-n)`)
            .attr('x1', x(p[0])).attr('y1', y(p[1])).attr('x2', x(e[0])).attr('y2', y(e[1]));
          this.placeLabel(this.gCone, placed, x(e[0]) + 4, y(e[1]) - 4, `${P.names[j]}: c̄ = ${DS.fmt(s.T[0][j])}`, 'start', 'vec-label');
        });
        const cu = unit(c2), ce = [p[0] + L * 1.15 * cu[0], p[1] + L * 1.15 * cu[1]];
        this.gCone.append('line').attr('class', 'cvec').attr('marker-end', `url(#${this.id}-c)`)
          .attr('x1', x(p[0])).attr('y1', y(p[1])).attr('x2', x(ce[0])).attr('y2', y(ce[1]));
        this.placeLabel(this.gCone, placed, x(ce[0]) + 5, y(ce[1]) + 12, P.sgn < 0 ? '−c (min form)' : 'c', 'start', 'vec-label cvec-label');
      }

      // path of iterates
      const pts = states.slice(0, idx + 1).map((st) => DS.point(st));
      this.gPath.selectAll('*').remove();
      if (pts.length > 1) this.gPath.append('path').attr('class', 'path').attr('d', d3.line().x((q) => x(q[0])).y((q) => y(q[1]))(pts));
      this.gIter.selectAll('*').remove();
      const self = this;
      const labelled = [];
      pts.forEach((q, i) => {
        const st = states[i], feas = DS.isPrimalFeasible(st);
        const cx = x(q[0]), cy = y(q[1]);
        const inside = cx >= x.range()[0] - 1 && cx <= x.range()[1] + 1 && cy >= y.range()[1] - 1 && cy <= y.range()[0] + 1;
        if (!inside) return;
        const g = this.gIter.append('g');
        g.append('circle').attr('class', `iter ${feas ? 'feasible' : 'infeasible'}${i < idx ? ' past' : ''}`)
          .attr('cx', cx).attr('cy', cy).attr('r', i === idx ? 7.5 : 5);
        const dup = labelled.filter((l) => Math.hypot(l[0] - cx, l[1] - cy) < 10).length;
        labelled.push([cx, cy]);
        g.append('text').attr('class', 'iter-label').attr('x', cx + 9).attr('y', cy - 8 - 13 * dup).text(i);
        g.append('circle').attr('class', 'hit').attr('cx', cx).attr('cy', cy).attr('r', 14)
          .on('mouseenter', function () {
            const tipHtml = `<b>basic solution ${i}</b><br>(${P.names[0]}, ${P.names[1]}) = (${DS.fmt(q[0])}, ${DS.fmt(q[1])})` +
              `<br>objective = ${DS.fmt(DS.zOrig(st))}<br>${feas ? '✓ primal feasible' : '✗ primal infeasible'}`;
            self.tip.html(tipHtml).style('opacity', 1)
              .style('left', (cx / self.o.width * self.el.clientWidth + 12) + 'px')
              .style('top', (cy / self.o.height * self.el.clientWidth * self.o.height / self.o.width - 10) + 'px');
          })
          .on('mouseleave', () => self.tip.style('opacity', 0))
          .on('click', () => self.o.onSelect && self.o.onSelect(i));
      });
      this.svg.attr('aria-label', `Plot of the LP with ${idx + 1} basic solutions; current point (${DS.fmt(p[0])}, ${DS.fmt(p[1])}).`);
    }
  }

  global.LPPlot = LPPlot;
})(window);

/* Tally figures, the pictures that check a linear model (catalogue 1.10) and the run chart (catalogue 22.6)
   (Oscail Office, 26 November 2026). Load after graphs-relate.js (and stats.js, for the Q-Q plotting positions).
   F.make(description, data) sends these graph names here, through graphs-relate.js; the look is the graph
   builder's own (Daniel, 26 Nov 2026: "current graph builder style is fine, go ahead").
   Pure drawing: every number drawn is handed in by the caller, unchanged from the engine:
   tally/engine/lm/lm.mjs fit(), tally/engine/lm/influence.mjs influence(fit), tally/engine/qc/runchart.mjs runChart().
   The one thing worked out here is where the points of a Q-Q plot sit across: Blom's plotting positions,
   z_i = normInv((i - 3/8) / (n + 1/4)) for the i-th smallest of n values, with a line through the quartiles
   (type 7) of the values and of the normal, exactly as source/web/charts.js qq() and stats.js (Shapiro-Wilk) do.
   The Cook's distance contours of the leverage plot are lines of the engine's own formula,
   D = r^2 h / (p (1 - h)), solved for r: r = +-sqrt(D p (1 - h) / h) (R's plot.lm draws the same lines).

   description.graph and the data each one needs:
   - 'qq' (normal Q-Q plot of the residuals): data = { influence, xTitle, yTitle, desc }. influence: the result of
       influence(fit). Drawn: each row's standardised residual (influence rows[].standardised) against its Blom
       position, and the line through the quartiles. A row with leverage 1 has no standardised residual and is
       left out (warning 'leverage-one-left-out').
   - 'resid-hist' (histogram of the residuals): data = { influence, xTitle, yTitle, desc }. Drawn: the residuals
       (rows[].residual, in the data's units) in the bins of the graph builder's histogram (graphs-extra.js), bars
       from zero; the corner where the axes meet stays square (TF-S-5: bars stand on the base line).
   - 'resid-fit' (residuals against fitted values): data = { fit, xTitle, yTitle, desc }. fit: the result of
       fit(model, data). Drawn: residuals[i] against fitted[i] for every row in fit.usedRows, and a dashed line at 0.
   - 'leverage' (leverage against standardised residual): data = { influence, xTitle, yTitle, desc }. Drawn: each
       row's standardised residual against its leverage, dashed Cook's distance contours at
       description.leverage.levels (default [0.5, 1]), each with its level beside its line where it is clearest
       (never on an axis, a line, a point or another label), and the rows the engine flags ('cook' or 'leverage' in rows[].flags) in the second colour with their row
       number (engine row + 1, the number the sheet shows).
   - 'run' (run chart): data = { run, xTitle, yTitle, desc }. run: the result of runChart(...). Drawn: the plotted
       points in time order joined by a thin line, the centre line (run.centre.value: the median, or the value the
       person gave), and, when the engine reports a run longer than its limit (run.anhoj.longestRunSignal), the
       points of every such run in the second colour. A run is a stretch of points on one side of the centre line;
       points on the line neither end a run nor join it (as the engine counts them, Anhoej and Olesen 2014).
   Section: F.checks.SECTION lists the graphs that check a method; the graph menu shows them in their own closed
   section "Checks of the method", never among the result graphs (TF-G-6). The run chart is a result graph.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  if (!F.relate || !F.relate.plans) throw new Error('figure: graphs-relate.js must be loaded before graphs-checks.js');
  const MAX_POINTS = 20000, MAX_LEVELS = 4, CONTOUR_STEPS = 240;
  const mm = v => F.units.mmToPt(v);
  const bad = reason => ({ ok: false, reason });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const mix = (hex, k) => (HEX.test(hex) ? '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * k + 255 * (1 - k)).toString(16).padStart(2, '0')).join('') : '#d9d9d9');
  const span = () => { let lo = Infinity, hi = -Infinity; const f = v => { if (v < lo) lo = v; if (v > hi) hi = v; }; f.ends = () => ({ lo, hi }); return f; };
  const SECTION = { id: 'checks', closed: true, graphs: ['qq', 'resid-hist', 'resid-fit', 'leverage'] };

  /* The points of graphs-relate.js (the same painter and air), so the look is the builder's own. */
  const painter = (...a) => F.relate.painter(...a), clearOf = d => F.relate.clearOf(d);
  const hit = (d, list) => list.map((p, k) => ({ g: 0, k, x: p[0], y: p[1], r: mm(d.points.size) / 2, dx: 0 }));

  /* The rows of an influence result, checked. */
  function influenceRows(inf) {
    if (!isObj(inf)) return bad('bad-input');
    if (inf.ok !== true) return bad('not-computed');
    if (!Array.isArray(inf.rows) || !fin(inf.p) || inf.p < 1) return bad('bad-input');
    if (!inf.rows.length) return bad('no-data');
    if (inf.rows.length > MAX_POINTS) return bad('too-many-points');
    for (const r of inf.rows) {
      if (!isObj(r) || !Number.isInteger(r.row) || !fin(r.leverage) || !fin(r.residual)) return bad('bad-input');
      if (r.standardised !== null && !fin(r.standardised)) return bad('not-finite');
    }
    return { ok: true, rows: inf.rows };
  }

  /* Blom's plotting positions and the line through the quartiles (charts.js qq(), stats.js). */
  function qqPositions(values) {
    const S = root.Stats;
    if (!S || typeof S.normInv !== 'function' || typeof S.quantile !== 'function') return bad('no-stats');
    const order = values.map((v, i) => i).sort((a, b) => values[a] - values[b] || a - b), n = values.length;
    const z = new Array(n);
    order.forEach((i, k) => { z[i] = S.normInv((k + 1 - 0.375) / (n + 0.25)); });
    const q1 = S.quantile(values, 0.25), q3 = S.quantile(values, 0.75), z1 = S.normInv(0.25), z3 = S.normInv(0.75);
    const slope = (q3 - q1) / (z3 - z1);
    return { ok: true, z, line: { slope, intercept: q1 - slope * z1 } };
  }

  /* The pieces of a line of (x, y) that lie inside lo..hi of y, each cut exactly where it leaves. */
  function inside(line, lo, hi) {
    const pieces = []; let cur = [];
    const isIn = p => p.y >= lo && p.y <= hi;
    for (let i = 0; i < line.length; i++) {
      const p = line[i], q = line[i - 1];
      if (q && isIn(q) !== isIn(p)) {
        const edge = isIn(q) ? (p.y > hi ? hi : lo) : (q.y > hi ? hi : lo), t = (edge - q.y) / (p.y - q.y);
        cur.push({ x: q.x + t * (p.x - q.x), y: edge });
        if (isIn(q)) { pieces.push(cur); cur = []; }
      }
      if (isIn(p)) cur.push(p);
    }
    if (cur.length) pieces.push(cur);
    return pieces.filter(s => s.length > 1);
  }

  function qq(d, data) {
    const got = influenceRows(data.influence);
    if (!got.ok) return got;
    const rows = got.rows.filter(r => r.standardised !== null), left = got.rows.length - rows.length;
    if (rows.length < 3) return bad('too-few-values');
    const v = rows.map(r => r.standardised), pos = qqPositions(v);
    if (!pos.ok) return pos;
    const sx = span(), sy = span();
    v.forEach((val, i) => { sx(pos.z[i]); sy(val); });
    const ends = sx.ends(), L = pos.line, lineAt = z => L.intercept + L.slope * z;
    return { ok: true, n: 1, warnings: left ? ['leverage-one-left-out'] : [],
      x: Object.assign({ type: 'linear', clear: clearOf(d) }, ends), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, parts = [], pt = painter(d, c.st, fr.look, c.colours[0]), yt = fr.yTicks;
        const seg = inside([{ x: ends.lo, y: lineAt(ends.lo) }, { x: ends.hi, y: lineAt(ends.hi) }], Math.min(yt.from, yt.to), Math.max(yt.from, yt.to))[0] || null;
        if (seg) parts.push(['line', S.line(fr.x(seg[0].x), fr.y(seg[0].y), fr.x(seg[1].x), fr.y(seg[1].y), fr.look.ink, c.st.lines.data, { 'stroke-dasharray': '4 2' })]);
        const xy = v.map((val, i) => [fr.x(pos.z[i]), fr.y(val)]);
        parts.push(['points', xy.map(p => pt(p[0], p[1])).join('')]);
        const drawn = { points: rows.map((r, i) => ({ row: r.row, x: pos.z[i], y: v[i] })), line: { slope: L.slope, intercept: L.intercept }, lineEnds: seg ? seg.map(p => ({ x: p.x, y: p.y })) : null, leftOut: left };
        return { parts, drawn, points: hit(d, xy) };
      } };
  }

  function residHist(d, data) {
    const got = influenceRows(data.influence);
    if (!got.ok) return got;
    const v = got.rows.map(r => r.residual);
    if (v.length < 2) return bad('too-few-values');
    if (!F.graphs || typeof F.graphs.histBins !== 'function') return bad('no-histogram');
    const b = F.graphs.histBins(v), counts = new Array(b.count).fill(0);
    for (const x of v) counts[Math.min(b.count - 1, Math.max(0, Math.floor((x - b.lo) / b.width + 1e-9)))]++;   // as graphs-extra.js hist()
    const peak = Math.max(1, ...counts);
    const raw = peak * 1.15 / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = Math.max(1, (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 5 ? 5 : 10) * mag);
    const top = Math.ceil(peak / step) * step;
    return { ok: true, n: 1, warnings: [],
      x: { type: 'linear', clear: 0, lo: b.lo, hi: b.lo + b.count * b.width }, y: { clear: 0, lo: 0, hi: top, zeroBase: true, fixed: { from: 0, to: top, step } },
      draw(fr, c) {
        const S = F.svg, col = c.colours[0], base = fr.y(0);
        let bars = '';
        counts.forEach((k, i) => {
          if (!k) return;
          const x1 = fr.x(b.lo + i * b.width), x2 = fr.x(b.lo + (i + 1) * b.width), y = fr.y(k);
          bars += `<rect${S.attrs({ x: x1, y, width: x2 - x1, height: base - y, fill: mix(col, 0.3), stroke: col, 'stroke-width': 0.75 })}/>`;
        });
        return { parts: [['bars', bars]], drawn: { bins: { lo: b.lo, width: b.width, count: b.count }, counts: counts.slice(), n: v.length }, points: [] };
      } };
  }

  function residFit(d, data) {
    const f = data.fit;
    if (!isObj(f) || !isList(f.fitted) || !isList(f.residuals) || !isList(f.usedRows) || f.fitted.length !== f.residuals.length) return bad('bad-input');
    if (!f.usedRows.length) return bad('no-data');
    if (f.usedRows.length > MAX_POINTS) return bad('too-many-points');
    const pts = [];
    for (const i of f.usedRows) {
      if (!Number.isInteger(i) || i < 0 || i >= f.fitted.length) return bad('bad-input');
      if (!fin(f.fitted[i]) || !fin(f.residuals[i])) return bad('not-finite');
      pts.push({ row: i, x: f.fitted[i], y: f.residuals[i] });
    }
    const sx = span(), sy = span(); sy(0);
    for (const p of pts) { sx(p.x); sy(p.y); }
    return { ok: true, n: 1, warnings: [],
      x: Object.assign({ type: 'linear', clear: clearOf(d) }, sx.ends()), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, pt = painter(d, c.st, fr.look, c.colours[0]), y0 = fr.y(0), xy = pts.map(p => [fr.x(p.x), fr.y(p.y)]);
        const parts = [['zero', S.line(fr.plot.x, y0, fr.plot.x + fr.plot.w, y0, fr.look.ink, c.st.lines.data, { 'stroke-dasharray': '4 2' })], ['points', xy.map(p => pt(p[0], p[1])).join('')]];
        return { parts, drawn: { points: pts.map(p => ({ row: p.row, x: p.x, y: p.y })), zero: 0 }, points: hit(d, xy) };
      } };
  }

  /* Label placing (UI review 26 Nov: no label on an axis, a tick number, a line or a point). Boxes in pt:
     { x0, y0, x1, y1 }. A label goes where its clearance from every line, point and other label is largest, keeping
     `gap` from both axes; where no place keeps `gap` everywhere, it gets a white backing. */
  const boxGap = (b, x, y) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
  function segGap(b, a, c) {
    // 0 when the segment a-c crosses the box; otherwise the least distance between them
    const inside = q => q[0] >= b.x0 && q[0] <= b.x1 && q[1] >= b.y0 && q[1] <= b.y1;
    if (inside(a) || inside(c)) return 0;
    const cross = (p, q, r, t) => { const o = (u, v, w) => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])); return o(p, q, r) * o(p, q, t) < 0 && o(r, t, p) * o(r, t, q) < 0; };
    const k = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
    for (let i = 0; i < 4; i++) if (cross(a, c, k[i], k[(i + 1) % 4])) return 0;
    const ptSeg = (q, u, v) => { const dx = v[0] - u[0], dy = v[1] - u[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / L)) : 0; return Math.hypot(q[0] - u[0] - t * dx, q[1] - u[1] - t * dy); };
    return Math.min(boxGap(b, a[0], a[1]), boxGap(b, c[0], c[1]), ...k.map(q => ptSeg(q, a, c)));
  }
  function clearance(b, ob) {
    let m = Infinity;
    for (const l of ob.lines) for (let i = 1; i < l.length; i++) { m = Math.min(m, segGap(b, l[i - 1], l[i])); if (m <= 0) return 0; }
    for (const q of ob.dots) m = Math.min(m, boxGap(b, q[0], q[1]) - q[2]);
    for (const o of ob.boxes) m = Math.min(m, Math.max(o.x0 - b.x1, b.x0 - o.x1, o.y0 - b.y1, b.y0 - o.y1));
    return m;
  }
  /* The best of the candidate places (baseline points, left-aligned) for a text of width w and cap height h. */
  function place(cands, w, h, plot, gap, ob) {
    let best = null;
    for (const [x, y] of cands) {
      const b = { x0: x, y0: y - h, x1: x + w, y1: y };
      if (b.x0 < plot.x + gap || b.x1 > plot.x + plot.w || b.y0 < plot.y || b.y1 > plot.y + plot.h - gap) continue;
      const c = clearance(b, ob);
      if (!best || c > best.c) best = { x, y, b, c };
    }
    return best;
  }

  function leverage(d, data, opt) {
    const got = influenceRows(data.influence);
    if (!got.ok) return got;
    const p = data.influence.p, rows = got.rows.filter(r => r.standardised !== null), left = got.rows.length - rows.length;
    if (!rows.length) return bad('no-data');
    const o = isObj(opt.leverage) ? opt.leverage : {};
    const levels = Array.isArray(o.levels) ? o.levels : [0.5, 1];
    if (levels.length > MAX_LEVELS || !levels.every(l => fin(l) && l > 0)) return bad('bad-value');
    const sx = span(), sy = span(); sx(0); sy(0);
    for (const r of rows) { sx(r.leverage); sy(r.standardised); }
    const flagged = r => r.flags && (r.flags.includes('cook') || r.flags.includes('leverage'));
    return { ok: true, n: 2, warnings: left ? ['leverage-one-left-out'] : [],
      x: Object.assign({ type: 'linear', clear: clearOf(d), zeroBase: true, max: 1 }, sx.ends()), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, parts = [], ink = fr.look.ink, xt = fr.xTicks, yt = fr.yTicks, lSize = d.text.tick;
        const hiCol = c.colours[1] || c.colours[0], pt = painter(d, c.st, fr.look, c.colours[0]), ptHi = painter(d, c.st, fr.look, hiCol);
        const yLo = Math.min(yt.from, yt.to), yHi = Math.max(yt.from, yt.to), h0 = Math.max(xt.from, 1e-9), h1 = Math.min(xt.to, 1);
        const cap = F.text.capHeight(lSize), gap = mm(1.1), drawnContours = [], lines = [];
        let contours = '';
        for (const D of levels) for (const sign of [1, -1]) {
          // the contour falls as h grows: it is inside the plot from where |r| reaches the y axis end, h = D p / (r^2 + D p)
          const edge = sign > 0 ? yHi : -yLo;
          if (!(edge > 0)) continue;
          const hs = Math.max(h0, D * p / (edge * edge + D * p));
          if (!(h1 > hs)) continue;
          const piece = [];
          for (let k = 0; k <= CONTOUR_STEPS; k++) { const h = hs + (h1 - hs) * k / CONTOUR_STEPS; if (h < 1) piece.push({ x: h, y: sign * Math.sqrt(D * p * (1 - h) / h) }); }
          if (piece.length > 1) {
            const scr = piece.map(q => [fr.x(q.x), fr.y(q.y)]);
            contours += `<path${S.attrs({ d: scr.map((q, i) => (i ? 'L' : 'M') + S.num(q[0]) + ' ' + S.num(q[1])).join(''), fill: 'none', stroke: ink, 'stroke-width': c.st.lines.data, 'stroke-dasharray': '4 2', 'data-cook': D })}/>`;
            lines.push({ level: D, sign, scr });
            const end = piece[piece.length - 1];
            drawnContours.push({ level: D, sign, from: { x: piece[0].x, y: piece[0].y }, to: { x: end.x, y: end.y } });
          }
        }
        const xy = rows.map(r => [fr.x(r.leverage), fr.y(r.standardised)]), rad = mm(d.points.size) / 2;
        const ob = { lines: lines.map(l => l.scr), dots: xy.map(q => [q[0], q[1], rad]), boxes: [] }, texts = [], placed = [];
        const put = (str, cands, kind) => {
          const w = F.text.width(str, lSize), best = place(cands, w, cap, fr.plot, gap, ob);
          if (!best) return;
          ob.boxes.push(best.b); placed.push({ kind, text: str, box: best.b, clearance: best.c });
          const back = best.c < gap ? `<rect${S.attrs({ x: best.b.x0 - mm(0.3), y: best.b.y0 - mm(0.3), width: w + mm(0.6), height: cap + mm(0.6), fill: fr.look.background || '#ffffff' })}/>` : '';
          texts.push(back + S.text(best.x, best.y, str, { size: lSize, colour: '#404040' }));
        };
        // each contour's level, beside its own line on the side away from the middle; candidates along the whole line
        for (const l of lines) {
          const str = String(l.level), w = F.text.width(str, lSize), cands = [];
          for (let i = 0; i < l.scr.length; i += 3) { const [x, y] = l.scr[i]; cands.push(l.sign > 0 ? [x + gap, y - gap] : [x + gap, y + gap + cap], l.sign > 0 ? [x - gap - w, y - gap] : [x - gap - w, y + gap + cap]); }
          put(str, cands, 'cook-level');
        }
        let labels = texts.join(''); texts.length = 0;
        if (contours) parts.push(['cook', contours], ['cook-levels', labels]);
        parts.push(['points', rows.map((r, i) => (flagged(r) ? '' : pt(xy[i][0], xy[i][1]))).join('')]);
        const marked = rows.map((r, i) => (flagged(r) ? i : -1)).filter(i => i >= 0);
        for (const i of marked) {
          const str = String(rows[i].row + 1), w = F.text.width(str, lSize), [x, y] = xy[i], o = rad + mm(0.5);
          put(str, [[x + o, y - mm(0.3)], [x + o, y + cap + mm(0.3)], [x - o - w, y - mm(0.3)], [x - o - w, y + cap + mm(0.3)], [x - w / 2, y - o], [x - w / 2, y + o + cap]], 'row');
        }
        if (marked.length) parts.push(['flagged', marked.map(i => ptHi(xy[i][0], xy[i][1])).join('') + texts.join('')]);
        const drawn = { points: rows.map(r => ({ row: r.row, x: r.leverage, y: r.standardised, flagged: !!flagged(r) })), p, levels: levels.slice(), contours: drawnContours, labels: placed, leftOut: left };
        return { parts, drawn, points: hit(d, xy) };
      } };
  }

  /* The runs about the centre line, from the sides the engine gave each point (side 0: on the line). */
  function runsOf(points) {
    const runs = []; let cur = null;
    points.forEach((q, i) => {
      if (q.side === 0) return;
      if (cur && cur.side === q.side) cur.points.push(i);
      else { cur = { side: q.side, points: [i] }; runs.push(cur); }
    });
    return runs;
  }

  function run(d, data) {
    const R = data.run;
    if (!isObj(R)) return bad('bad-input');
    if (R.ok !== true) return bad('not-computed');
    if (!Array.isArray(R.points) || !isObj(R.centre) || !fin(R.centre.value)) return bad('bad-input');
    if (R.points.length < 3) return bad('too-few-values');
    if (R.points.length > MAX_POINTS) return bad('too-many-points');
    for (const q of R.points) { if (!isObj(q) || !Number.isInteger(q.index) || ![1, 0, -1].includes(q.side)) return bad('bad-input'); if (!fin(q.value)) return bad('not-finite'); }
    const A = isObj(R.anhoj) ? R.anhoj : null, limit = A && Number.isInteger(A.longestRunLimit) ? A.longestRunLimit : null;
    const runs = runsOf(R.points), long = A && A.longestRunSignal === true && limit !== null ? runs.filter(r => r.points.length > limit) : [];
    const signal = new Set(); for (const r of long) for (const i of r.points) signal.add(i);
    const sx = span(), sy = span(); sy(R.centre.value);
    for (const q of R.points) { sx(q.index); sy(q.value); }
    return { ok: true, n: 2, warnings: [],
      x: Object.assign({ type: 'linear', clear: clearOf(d) }, sx.ends()), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, ink = fr.look.ink, hiCol = c.colours[1] || c.colours[0], pt = painter(d, c.st, fr.look, c.colours[0]), ptHi = painter(d, c.st, fr.look, hiCol);
        const xy = R.points.map(q => [fr.x(q.index), fr.y(q.value)]), yc = fr.y(R.centre.value);
        const parts = [
          ['centre', S.line(fr.plot.x, yc, fr.plot.x + fr.plot.w, yc, ink, c.st.lines.data * 1.25, { 'data-line': 'centre' })],
          ['lines', `<path${S.attrs({ d: xy.map((p, i) => (i ? 'L' : 'M') + S.num(p[0]) + ' ' + S.num(p[1])).join(''), fill: 'none', stroke: mix(c.colours[0], 0.6), 'stroke-width': c.st.lines.data * 0.75, 'stroke-linejoin': 'round' })}/>`],
          ['points', xy.map((p, i) => (signal.has(i) ? '' : pt(p[0], p[1]))).join('')]];
        if (signal.size) parts.push(['signal', xy.map((p, i) => (signal.has(i) ? ptHi(p[0], p[1]) : '')).join('')]);
        const drawn = { points: R.points.map((q, i) => ({ index: q.index, value: q.value, side: q.side, signal: signal.has(i) })), centre: R.centre.value,
          runs: runs.map(r => ({ side: r.side, length: r.points.length })), longestRun: runs.reduce((m, r) => Math.max(m, r.points.length), 0), limit, signalRuns: long.length };
        return { parts, drawn, points: hit(d, xy) };
      } };
  }

  const PLANS = { qq, 'resid-hist': residHist, 'resid-fit': residFit, leverage, run };
  for (const k of Object.keys(PLANS)) { F.relate.KINDS.push(k); F.relate.plans[k] = PLANS[k]; }
  F.checks = { SECTION, GRAPHS: Object.keys(PLANS), qqPositions, runsOf, inside };
})(typeof globalThis !== 'undefined' ? globalThis : this);

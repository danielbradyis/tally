/* Tally figures, marks drawn from a figure record (Oscail Office). Block F2 gives the point marks and a dot plot
   with summary marks, to prove the core end to end; the graphs of section 7.2 are block F3.
   Order of drawing: axes, then summary marks, then points, so no point is ever covered (points.js).
   Colours, sizes and weights come from the record's style and overrides; look values (ink, surface) from the look.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};

  /* One point mark of diameter d (pt) at (x, y). paint: { fill, stroke, strokeWidth, alpha }. */
  function mark(shape, x, y, d, paint) {
    const S = F.svg, r = d / 2;
    const a = { fill: paint.fill, stroke: paint.stroke, 'stroke-width': paint.stroke === 'none' ? null : paint.strokeWidth,
      'fill-opacity': paint.fill === 'none' ? null : typeof paint.fillAlpha === 'number' ? (paint.fillAlpha < 1 ? paint.fillAlpha : null) : paint.alpha < 1 ? paint.alpha : null,
      'stroke-opacity': paint.stroke === 'none' ? null : typeof paint.strokeAlpha === 'number' ? (paint.strokeAlpha < 1 ? paint.strokeAlpha : null) : paint.alpha < 1 ? paint.alpha : null };
    if (shape === 'square') { const s = d * 0.886; return `<rect${S.attrs({ x: x - s / 2, y: y - s / 2, width: s, height: s, ...a })}/>`; }   // same area as the circle
    if (shape === 'triangle') { const s = r * 1.347; return `<path${S.attrs({ d: `M${S.num(x)} ${S.num(y - s)}L${S.num(x + s * 0.866)} ${S.num(y + s / 2)}L${S.num(x - s * 0.866)} ${S.num(y + s / 2)}Z`, ...a })}/>`; }
    if (shape === 'diamond') { const s = r * 1.253; return `<path${S.attrs({ d: `M${S.num(x)} ${S.num(y - s)}L${S.num(x + s)} ${S.num(y)}L${S.num(x)} ${S.num(y + s)}L${S.num(x - s)} ${S.num(y)}Z`, ...a })}/>`; }
    if (shape === 'plus' || shape === 'cross' || shape === 'star') {   // editor shapes (19 November 2026): closed outlines, so fill and border work as for a circle
      const pts = [];
      if (shape === 'star') { for (let k = 0; k < 10; k++) { const R = k % 2 ? r * 0.56 : r * 1.3, t = -Math.PI / 2 + k * Math.PI / 5; pts.push([x + R * Math.cos(t), y + R * Math.sin(t)]); } }
      else {
        const L = r * 1.2, w = r * 0.42, rot = shape === 'cross' ? Math.PI / 4 : 0, c = Math.cos(rot), n = Math.sin(rot);
        [[-w, -L], [w, -L], [w, -w], [L, -w], [L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w]].forEach(q => pts.push([x + q[0] * c - q[1] * n, y + q[0] * n + q[1] * c]));
      }
      return `<path${S.attrs({ d: pts.map((q, k) => (k ? 'L' : 'M') + S.num(q[0]) + ' ' + S.num(q[1])).join('') + 'Z', ...a })}/>`;
    }
    return S.circle(x, y, r, a);
  }
  const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'plus', 'cross', 'star'];

  /* One point with the person's own look (style.marks, optional; 19 November 2026): marks.groups["<group index>"] and
     marks.points["<group index>:<point index>"], each { shape, size (mm), fill, outline, outlineWidth (pt) }, any
     part left out. The point's own entry wins over its group's. Only the drawing changes: a point's value never moves; `dx` (mm, -5 to 5) draws it a little to the left or right.
     Without style.marks the output is exactly mark(shape, x, y, d, paint). */
  function styled(fig, gi, k, shape, x, y, d, paint) {
    const m = fig && fig.style && fig.style.marks;
    if (!m) return mark(shape, x, y, d, paint);
    const g = m.groups && m.groups[gi], p = m.points && m.points[gi + ':' + k];
    if (!g && !p) return mark(shape, x, y, d, paint);
    const s = Object.assign({}, g, p), out = Object.assign({}, paint);
    if (s.hidden === true) return '';   // hidden from view only: its value still counts in every number (figure menu, 28 Nov 2026)
    const A = v => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
    if (A(s.alpha) !== null) out.fillAlpha = A(s.alpha);
    if (A(s.outlineAlpha) !== null) out.strokeAlpha = A(s.outlineAlpha);
    if (s.fill) { out.fill = s.fill; if (s.fill === 'none' && !s.outline && (paint.stroke === 'none' || paint.fill !== 'none')) { out.stroke = paint.fill !== 'none' ? paint.fill : paint.stroke; out.strokeWidth = fig.style.lines.data * 0.75; } }
    if (s.outline) out.stroke = s.outline;
    if (typeof s.outlineWidth === 'number') out.strokeWidth = s.outlineWidth;
    if (out.stroke !== 'none' && !(out.strokeWidth > 0)) out.stroke = 'none';
    const nx = typeof s.dx === 'number' && Number.isFinite(s.dx) ? x + F.units.mmToPt(Math.max(-5, Math.min(5, s.dx))) : x;   // a sideways nudge (mm): where the point is drawn, never its value
    const dd = typeof s.size === 'number' ? F.units.mmToPt(s.size) : d, one = mark(SHAPES.includes(s.shape) ? s.shape : shape, nx, y, dd, out);
    // a ring: a circle round the point in the figure's ink, clear of the mark
    return s.ring === true ? one + F.svg.circle(nx, y, dd * 0.95, { fill: 'none', stroke: '#000000', 'stroke-width': fig.style.lines.data * 0.75 }) : one;
  }

  /* The paint of points of one group, from style.points: fill 'group' | 'none' | '#hex', outline 'surface' | 'group' | 'none' | '#hex'. */
  function pointPaint(style, colour, look, auto) {
    const p = style.points, open = p.fill === 'none' || (auto && auto.fill === 'open');
    const fill = open ? 'none' : p.fill === 'group' ? colour : p.fill;
    let stroke = p.outline === 'surface' ? look.surface : p.outline === 'group' ? colour : p.outline;
    if (open) stroke = p.outline === 'none' || p.outline === 'surface' ? colour : stroke;   // an open marker needs a coloured ring
    const strokeWidth = open ? style.lines.data * 0.75 : style.lines.data / 4;
    return { fill, stroke, strokeWidth, alpha: auto && auto.alpha < 1 ? Math.min(p.alpha, auto.alpha) : p.alpha };
  }

  /* A swarm in every group costs up to 300^3 / 4 steps a group; past 3,000 points in all, an even spread is used. */
  const MAX_SWARM_TOTAL = 3000;
  function swarmSpread(spread, groups) {
    let n = 0; for (const g of groups) n += g.values.length;
    return spread === 'swarm' && n > MAX_SWARM_TOTAL ? 'jitter' : spread;
  }

  /* A dot plot: groups [{ name, values[], summary: { at, lo, hi } in data units or null }], yTitle, xTitle.
     Values and summaries come from stats.js; this only places them. Returns { ok, svg, layout } or { ok: false, reason }: reasons are codes ('no-data', 'not-finite',
     'log-not-above-zero', 'too-small', 'axis-range'), worded by the screen (block F4) through tr(). */
  function dotFigure(fig, input, lookIn) {
    const vals = [];
    for (const g of input.groups) { for (const v of g.values) vals.push(v); if (g.summary) vals.push(g.summary.at, g.summary.lo, g.summary.hi); }
    if (!input.groups.length || !vals.length) return { ok: false, reason: 'no-data' };
    if (!vals.every(v => typeof v === 'number' && Number.isFinite(v))) return { ok: false, reason: 'not-finite' };
    if (fig.style.ticks.y.scale === 'log' && !vals.every(v => v > 0)) return { ok: false, reason: 'log-not-above-zero' };
    let lo = vals[0], hi = vals[0];
    for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }   // no spread of a large array into Math.min
    let fr;
    try { fr = F.frame(fig, { x: { type: 'band', categories: input.groups.map(g => g.name) }, y: { type: fig.style.ticks.y.scale, lo, hi }, xTitle: input.xTitle, yTitle: input.yTitle }, lookIn); }
    catch (e) { return { ok: false, reason: 'axis-range' }; }
    if (!fr.ok) return fr;
    const look = fr.look, st = fig.style, d = F.units.mmToPt(st.points.size), ov = id => fig.overrides[id] || {};
    const lay = F.points.dots(input.groups.map(g => ({ ys: g.values.map(v => fr.y(v)), summary: g.summary ? { at: fr.y(g.summary.at), lo: fr.y(g.summary.lo), hi: fr.y(g.summary.hi) } : null })),
      { band: fr.x.bandwidth, centres: input.groups.map((g, i) => fr.x(i)), diameter: d, gap: st.lines.data / 4, spread: swarmSpread(st.points.spread, input.groups), markWidth: F.units.mmToPt(2.4), markGap: F.units.mmToPt(1) });
    let marks = '', pts = '';
    lay.forEach((g, i) => {
      const colour = ov('points').colour || st.colours[i % st.colours.length];
      if (g.mark && !ov('summary').hidden) {
        const ink = ov('summary').colour || look.ink;
        marks += F.svg.line(g.mark.x, g.mark.lo, g.mark.x, g.mark.hi, ink, st.lines.bar) + F.svg.line(g.mark.x1, g.mark.at, g.mark.x2, g.mark.at, ink, st.lines.data * 1.5);
      }
      const auto = g.overlapping ? F.points.scatterMarks(g.points, d) : null;
      const paint = pointPaint(st, colour, look, auto);
      if (!ov('points').hidden) pts += g.points.map(p => mark(st.points.shape, p.x, p.y, d, paint)).join('');
    });
    const body = fr.axes + (marks ? F.svg.group('summary', marks) : '') + (pts ? F.svg.group('points', pts) : '');
    return { ok: true, svg: F.svg.doc(fig.size.w, fig.size.h, body, { title: fig.name, desc: input.desc || '', font: st.font, background: look.background }), layout: lay, frame: fr };
  }

  F.draw = { mark, styled, SHAPES, pointPaint, dotFigure };
})(typeof globalThis !== 'undefined' ? globalThis : this);

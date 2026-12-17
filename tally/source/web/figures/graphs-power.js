/* Tally figures, the group-size planner graph (Oscail Office, 19 November 2026).
   Load after graphs-relate.js. F.make(description, data) sends the graph name 'power' here.
   Pure drawing: this file works out NO statistics. The numbers come from tally/engine/power (tDetectable: the
   noncentral t, two-sided, Bonferroni alpha / comparisons, 80% power), worked out when the page is built and
   stored for a standard deviation of 1. The method is solved in units of the standard deviation, so the only
   work left here is to multiply by the standard deviation in use (F.power.curve) and to read the table.

   F.power.curve(table, { sd, sdDf, comparisons }) -> { ok, rows: [{ n, detectable: [lo, hi], margin: [lo, hi] }], sdUpper }
       table: { ns: [3, 4, ...], comparisons: [1, 2, ...], detectable: { m: [per unit SD, one for each n] },
                margin: { m: [...] }, sdFactor: { df: upper limit of the SD / the SD } }.
       lo: at the standard deviation given; hi: at its cautious upper limit (sd times sdFactor[sdDf]).
   F.power.reach(rows, difference) -> { from, to }: the smallest n whose detectable difference is no larger than
       `difference`, at the standard deviation given (from) and at its upper limit (to); null where the table ends first.
   description.graph 'power': data = { rows, chosen, reach, n, upTo, xTitle, yTitle, desc }.
       rows: from F.power.curve. chosen: the person's smallest difference that matters, or null. reach: from
       F.power.reach, or null. n: the group size the person is looking at, or null. upTo: the largest n drawn (30).
       Drawn: the margin band and the detectable-difference band (each from lo to hi), the chosen difference as a
       dashed line across the plot, a heavy bar on that line over the group sizes in `reach`, and a thin upright
       line at n. An axis end the person sets cuts the bands at that end.
   The result's `drawn` holds the values drawn, in the data's units, as the other graphs in graphs-relate.js do.
   Every text is escaped by core.js (AGENTS.md rule 6). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  if (!F.relate || !F.relate.plans) throw new Error('figure: graphs-relate.js must be loaded before graphs-power.js');
  const MAX_ROWS = 400;
  const bad = reason => ({ ok: false, reason });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const pair = v => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]) && v[0] >= 0 && v[1] >= v[0];
  const HEX = /^#[0-9a-fA-F]{6}$/;

  /* The stored table times the standard deviation in use. Nothing else is worked out. */
  function curve(table, o) {
    if (!isObj(table) || !isObj(o) || !Array.isArray(table.ns) || !isObj(table.detectable) || !isObj(table.margin) || !isObj(table.sdFactor)) return bad('bad-input');
    if (!fin(o.sd) || o.sd <= 0) return bad('no-spread');
    const det = table.detectable[o.comparisons], mar = table.margin[o.comparisons], factor = table.sdFactor[o.sdDf];
    if (!Array.isArray(det) || !Array.isArray(mar) || det.length !== table.ns.length || mar.length !== table.ns.length) return bad('comparisons-not-stored');
    if (!fin(factor) || factor < 1) return bad('spread-df-not-stored');
    const sdUpper = o.sd * factor;
    return { ok: true, sdUpper, rows: table.ns.map((n, i) => ({ n, detectable: [det[i] * o.sd, det[i] * sdUpper], margin: [mar[i] * o.sd, mar[i] * sdUpper] })) };
  }
  /* Reading the rows: the first group size at which the detectable difference is no larger than the one chosen. */
  function reach(rows, difference) {
    if (!Array.isArray(rows) || !fin(difference) || difference <= 0) return { from: null, to: null };
    const first = k => { const r = rows.find(q => q.detectable[k] <= difference); return r ? r.n : null; };
    return { from: first(0), to: first(1) };
  }

  /* A line of (x, y) cut where it leaves the range lo..hi of y: the crossing itself is kept, so the cut is exact
     for the straight pieces that are drawn. Returns the pieces that stay inside. */
  function cutY(line, lo, hi) {
    const clamp = v => Math.min(hi, Math.max(lo, v)), out = [];
    for (let i = 0; i < line.length; i++) {
      const p = line[i], q = line[i - 1];
      if (q) for (const edge of [lo, hi]) if ((q.y - edge) * (p.y - edge) < 0) { const t = (edge - q.y) / (p.y - q.y); out.push({ x: q.x + t * (p.x - q.x), y: edge }); }
      out.push({ x: p.x, y: clamp(p.y) });
    }
    return out;
  }

  function power(d, data, opt) {
    if (!Array.isArray(data.rows)) return bad('bad-input');
    if (data.rows.length > MAX_ROWS) return bad('too-many-points');
    for (const r of data.rows) if (!isObj(r) || !fin(r.n) || r.n < 2 || !pair(r.detectable) || !pair(r.margin)) return bad('not-finite');
    const xa = isObj(opt.xAxis) ? opt.xAxis : {}, ya = isObj(opt.yAxis) ? opt.yAxis : {};
    const upTo = fin(data.upTo) && data.upTo >= 4 ? data.upTo : 30;
    const x0 = fin(xa.from) ? xa.from : 0, x1 = fin(xa.to) ? xa.to : upTo;
    const rows = data.rows.filter(r => r.n >= x0 && r.n <= x1).sort((a, b) => a.n - b.n);
    if (rows.length < 2) return bad('no-data');
    const chosen = fin(data.chosen) && data.chosen > 0 ? data.chosen : null;
    let top = 0; for (const r of rows) top = Math.max(top, r.detectable[1], r.margin[1]);
    if (chosen !== null) top = Math.max(top, chosen);
    const y0 = fin(ya.from) ? ya.from : 0, y1 = fin(ya.to) ? ya.to : top;
    if (!(y1 > y0)) return bad('axis-range');
    if (chosen !== null && (chosen < y0 || chosen > y1)) return bad('axis-hides-data');
    const at = fin(data.n) && data.n >= rows[0].n && data.n <= rows[rows.length - 1].n ? data.n : null;
    const rc = isObj(data.reach) && chosen !== null ? data.reach : null;
    return { ok: true, n: 1,
      x: { type: 'linear', clear: 0, lo: rows[0].n, hi: rows[rows.length - 1].n, fixed: fin(xa.from) || fin(xa.to) ? null : { from: 0, to: upTo, step: upTo <= 30 ? 5 : 10 } },
      y: { clear: 0, lo: Math.max(y0, 0), hi: y1, zeroBase: true },
      draw(fr, c) {
        const S = F.svg, parts = [], ink = fr.look.ink, hue = HEX.test(c.colours[0]) ? c.colours[0] : ink, lw = c.st.lines.data;
        const band = (key, colour, alpha, id) => {
          const up = cutY(rows.map(r => ({ x: r.n, y: r[key][1] })), y0, y1), down = cutY(rows.map(r => ({ x: r.n, y: r[key][0] })), y0, y1);
          const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + S.num(fr.x(p.x)) + ' ' + S.num(fr.y(p.y))).join('');
          const shape = path(up) + down.slice().reverse().map(p => 'L' + S.num(fr.x(p.x)) + ' ' + S.num(fr.y(p.y))).join('') + 'Z';
          return `<path${S.attrs({ d: shape, fill: colour, 'fill-opacity': alpha, stroke: 'none', 'data-band': id })}/>` +
            [up, down].map(pts => `<path${S.attrs({ d: path(pts), fill: 'none', stroke: colour, 'stroke-width': lw * 0.75, 'stroke-linejoin': 'round', 'data-band': id })}/>`).join('');
        };
        parts.push(['margin', band('margin', ink, 0.14, 'margin')]);
        parts.push(['detectable', band('detectable', hue, 0.3, 'detectable')]);
        const px1 = fr.plot.x, px2 = fr.plot.x + fr.plot.w;
        if (at !== null) parts.push(['group-size', S.line(fr.x(at), fr.plot.y, fr.x(at), fr.plot.y + fr.plot.h, ink, lw * 0.75, { 'stroke-dasharray': '1 1.5', 'data-line': 'n' })]);
        let bar = null;
        if (chosen !== null) {
          const y = fr.y(chosen);
          let marks = S.line(px1, y, px2, y, ink, lw, { 'stroke-dasharray': '4 2', 'data-line': 'chosen' });
          const last = rows[rows.length - 1].n;
          if (rc && fin(rc.from) && rc.from <= last) {
            bar = [Math.max(rc.from, rows[0].n), fin(rc.to) && rc.to <= last ? rc.to : last];
            const a = fr.x(bar[0]), b = fr.x(bar[1]), t = lw * 2.2;
            marks += S.line(a, y, b, y, ink, lw * 2.6, { 'stroke-linecap': 'butt', 'data-line': 'reach' }) + S.line(a, y - t, a, y + t, ink, lw * 1.25, { 'data-line': 'reach-end' });
            if (fin(rc.to) && rc.to <= last) marks += S.line(b, y - t, b, y + t, ink, lw * 1.25, { 'data-line': 'reach-end' });
          }
          parts.push(['chosen', marks]);
        }
        const drawn = { rows: rows.map(r => ({ n: r.n, detectable: r.detectable.slice(), margin: r.margin.slice() })), chosen, reach: bar, n: at };
        return { parts, drawn, points: [] };
      } };
  }

  F.relate.KINDS.push('power');
  F.relate.plans.power = power;
  F.power = { curve, reach };
})(typeof globalThis !== 'undefined' ? globalThis : this);

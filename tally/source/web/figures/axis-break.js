/* Tally figures, a y axis with a break (figure page, round 20 design G-3, 22 November 2026).
   Daniel, 21 Nov: "Axis break must be an option with fine control (where exactly the break occurs, how far the range is)."
   description.yBreak = { on: true, from, to, gap (mm, 1 to 10, 3 unless said), style ('slash' or 'zigzag') }, with
   yAxis.from the start of the whole axis (0 unless said, when every value is above 0). The axis runs from yAxis.from
   up to `from`, stops, leaves `gap` mm with the break mark, and starts again at `to` up to yAxis.to. The part above
   the break is drawn by F.make as usual (its own scale, ticks and P brackets); the short part below it carries the
   axis start only, so a reader sees the axis does not start at `to`.
   Rules: every value and every interval end must lie at or above `to` (a value inside or below the break would be
   hidden: refused 'break-hides-data'); bars are refused ('break-not-for-bars': a bar's length is read from the axis
   start); from < to and yAxis.from <= from ('break-range'). The figure keeps its height: the plot above the break is
   made shorter by the gap and the part below it.
   F.make hands a description with yBreak.on true to F.axisBreak (this file). Load after figure.js.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const LOWER = 5;                                  // mm: the length of the axis below the break
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const mm = v => F.units.mmToPt(v);
  const bad = reason => ({ ok: false, reason });

  function axisBreak(description, data, lookIn) {
    const b = description.yBreak, y = isObj(description.yAxis) ? description.yAxis : {};
    if (!isObj(data) || !Array.isArray(data.groups)) return bad('bad-input');
    if (['bar', 'bardots'].includes(description.graph)) return bad('break-not-for-bars');
    if (!['dots', 'box', 'violin', undefined].includes(description.graph)) return bad('break-not-for-graph');
    if (!fin(b.from) || !fin(b.to) || !(b.from < b.to)) return bad('break-range');
    const gap = fin(b.gap) ? Math.max(1, Math.min(10, b.gap)) : 3, style = b.style === 'zigzag' ? 'zigzag' : 'slash';
    const values = data.groups.flatMap(g => (Array.isArray(g.values) ? g.values.filter(fin) : []));
    if (!values.length) return bad('no-data');
    const start = fin(y.from) ? y.from : Math.min(0, b.from);
    if (start > b.from) return bad('break-range');
    if (values.some(v => v < b.to)) return bad('break-hides-data');
    const size = Object.assign({ h: 70 }, isObj(description.size) ? description.size : null), drop = gap + LOWER;
    const upper = Object.assign({}, description, { yBreak: null, size: Object.assign({}, size, { h: size.h - drop }), yAxis: Object.assign({}, y, { from: b.to, cut: false }) });
    const r = F.make(upper, data, lookIn);
    if (!r.ok) return r;
    if (Array.isArray(r.numbers) && r.numbers.some(n => isObj(n) && fin(n.lo) && n.lo < b.to)) return bad('break-hides-data');
    // the text and lines as drawn above: the y axis's tick length, line weight and label size
    const s = r.svg, yAxis = /<g data-el="y-axis">([\s\S]*?)<\/g>/.exec(s), lab = /<g data-el="y-labels"><text x="([\d.-]+)"[^>]*font-size="([\d.]+)"/.exec(s);
    const ticks = yAxis ? [...yAxis[1].matchAll(/<line x1="([\d.-]+)" y1="[\d.-]+" x2="([\d.-]+)" y2="[\d.-]+" stroke="[^"]*" stroke-width="([\d.]+)"/g)] : [];
    if (!r.plot || ticks.length < 2 || !lab) return bad('break-not-for-graph');
    const lw = +ticks[0][3], tick = +ticks[1][2] - +ticks[1][1], labelX = +lab[1], labelSize = +lab[2];
    const S = F.svg, ink = '#000000', x = r.plot.x, top = r.plot.y + r.plot.h, g0 = top + mm(gap), base = top + mm(drop);
    const places = v => { for (let k = 0; k <= 6; k++) if (Math.abs(Math.round(v * 10 ** k) - v * 10 ** k) < 1e-9 * 10 ** k) return k; return 6; };
    const dec = Math.max(r.axis ? places(r.axis.step) : 0, Number.isInteger(y.decimals) ? y.decimals : 0);
    // the axis below the break: its line, a tick and the label of its start
    let low = S.line(x, g0, x, base, ink, lw, { 'stroke-linecap': 'square' }) + S.line(x - tick, base, x, base, ink, lw)
      + S.text(labelX, base + F.text.capHeight(labelSize) / 2, F.ticks.format(start, dec), { size: labelSize, anchor: 'end' });
    // the break mark: two short strokes across the axis at each end of the gap (slash), or a zigzag joining them
    const w = mm(2.4), sl = mm(1.2);   // big enough to see at a small print size (UI review 22 Nov)
    const mark = style === 'zigzag'
      ? `<path${S.attrs({ d: `M${S.num(x)} ${S.num(top)}L${S.num(x - w / 2)} ${S.num(top + mm(gap) / 3)}L${S.num(x + w / 2)} ${S.num(top + 2 * mm(gap) / 3)}L${S.num(x)} ${S.num(g0)}`, fill: 'none', stroke: ink, 'stroke-width': lw })}/>`
      : S.line(x - w / 2, top + sl / 2, x + w / 2, top - sl / 2, ink, lw) + S.line(x - w / 2, g0 + sl / 2, x + w / 2, g0 - sl / 2, ink, lw);
    low = `<g data-el="axis-break">${low}${mark}</g>`;
    // the x axis and the group names move down to the axis start
    const move = id => out => out.replace(`<g data-el="${id}">`, `<g data-el="${id}" transform="translate(0 ${S.num(mm(drop))})">`);
    let out = move('x-axis')(move('x-labels')(s));
    const H = mm(size.h);
    out = out.replace(/^<svg([^>]*) height="[\d.]+mm" viewBox="0 0 ([\d.]+) [\d.]+"/, (m, a, vw) => `<svg${a} height="${S.num(size.h)}mm" viewBox="0 0 ${vw} ${S.num(H)}"`)
      .replace(/<rect width="([\d.]+)" height="[\d.]+"/, (m, rw) => `<rect width="${rw}" height="${S.num(H)}"`);
    out = out.slice(0, out.lastIndexOf('</svg>')) + low + '</svg>';
    return Object.assign({}, r, { svg: out, h: size.h, plot: Object.assign({}, r.plot, { h: r.plot.h + mm(drop) }), broken: { from: b.from, to: b.to, start, gap, style, base: base } });
  }
  F.axisBreak = axisBreak;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* Tally figures, four graphs for analyses that are not "values in groups" (Oscail Office, 19 November 2026).
   Load after figure.js. F.make(description, data) sends these four graph names here; nothing else changes.
   Pure drawing: this file works out NO statistics. Every number drawn is handed in by the caller, who gets it
   from tally/engine/plotdata (checked against SciPy and R). The caller passes plotdata's result unchanged.

   description.graph and the data each one needs:
   - 'relate' (two measures): data = { points: [{ x, y }], fit, xTitle, yTitle, desc }.
       fit: the result of plotdata scatterFit(x, y); used here: fit.band [{ x, fit, ciLo, ciHi }] (2 rows or more).
       Drawn: every point, the least-squares line from the first band row to the last, and the confidence band
       (ciLo to ciHi). fit may be left out: points only. description.fit { line, band } (false hides one); fit.curve true draws the line through every band row (a curve).
   - 'counts' (how many of each): data = { rows, yTitle, desc }.
       rows: the result of plotdata shareIntervals([{ name, k, n }]): [{ name, k, n, share, lo, hi }].
       Drawn: one bar a row from zero, with its interval. description.counts { show: 'percent' (default: share,
       lo and hi times 100) | 'count' (k, with lo and hi times n: the same interval in units of items),
       labels (default true: "k/n" above each bar) }. A row with n 0 has a name and no bar.
   - 'survival' (time to an event): data = { curve, xTitle, yTitle, desc }.
       curve: the result of plotdata survivalCurve({ time, event, group, atRiskAt }): curve.groups [{ group,
       steps [{ t, s, lo, hi }], censorMarks [{ t, s }], atRisk [{ t, nRisk }] or null }].
       Drawn: one step curve a group (1 from time 0 to the first step), a tick where an item left unobserved,
       the interval as a pale band (it stops where plotdata gives null), each group's name at the right, and under
       the axis the numbers still at risk at the times the caller asked plotdata for (F.relate.times gives the
       axis's own numbers, so the table stands under them). description.survival { band, atRisk } (false hides
       one); description.words.atRisk: the table's heading (from the caller: no words here).
   - 'agreement' (two methods on the same items, Bland-Altman): data = { ba, xTitle, yTitle, desc }.
       ba: the result of plotdata blandAltman(a, b): ba.points [{ mean, diff }], ba.meanDiff, ba.ciMeanDiff,
       ba.limits [lower, upper], ba.ciLowerLimit, ba.ciUpperLimit.
       Drawn: every point (difference against mean), the mean difference as a solid line, the two limits of
       agreement as dashed lines, and the interval of each of the three as a pale band across the plot.
       description.agreement { intervals } (false hides the bands).
   All four: description.xAxis { from, to, step } (as yAxis; not for counts), and everything figure.js takes for
   size, text, titles, lines, points, colours and the key. Unset axis ends are round numbers that leave a whole
   point clear of both axes. The result adds `drawn`: the values that were drawn, in the data's own units, with
   `scale` (the two axes: data ends and their places in pt), so a test can compare them with plotdata's output.
   Every text is escaped by core.js (AGENTS.md rule 6). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  if (!F.make || !F.make.parts) throw new Error('figure: figure.js must be loaded before graphs-relate.js');
  const KINDS = ['relate', 'counts', 'survival', 'agreement', 'timecourse'];
  const MAX_POINTS = 20000, MAX_ROWS = 40, MAX_CURVES = 8, MAX_STEPS = 20000, MAX_AT = 30;
  const DASHES = [null, '4 2', '1 1.5', '6 2 1 2'];
  const mm = v => F.units.mmToPt(v), toMm = pt => pt / F.units.mmToPt(1);
  const bad = reason => ({ ok: false, reason });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const pair = v => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]);
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const mix = (hex, k) => (HEX.test(hex) ? '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * k + 255 * (1 - k)).toString(16).padStart(2, '0')).join('') : '#d9d9d9');
  const darker = hex => (HEX.test(hex) ? '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * 0.6).toString(16).padStart(2, '0')).join('') : '#000000');
  const tidy = v => Number(v.toPrecision(12));
  const str = (v, n) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '').slice(0, n || 200);
  const span = () => { let lo = Infinity, hi = -Infinity; const f = v => { if (v < lo) lo = v; if (v > hi) hi = v; }; f.ends = () => ({ lo, hi }); return f; };

  /* The numbers the time axis will carry for times from 0 to `max` (xAxis: the person's own ends and step, if any).
     The caller asks plotdata for the numbers at risk at exactly these times. */
  function times(max, xAxis) {
    if (!fin(max) || max < 0) return [];
    const a = isObj(xAxis) ? xAxis : {};
    try { return F.ticks.linear(0, max, { from: fin(a.from) ? a.from : null, to: fin(a.to) ? a.to : null, step: fin(a.step) && a.step > 0 ? a.step : null }).ticks.map(t => t.value).filter(v => v >= 0).slice(0, MAX_AT); }
    catch (e) { return []; }
  }

  /* One soft point, as the editor draws them: see-through, with a thin darker outline of its own colour. */
  function painter(d, st, look, colour) {
    const shape = F.draw.SHAPES.includes(d.points.shape) ? d.points.shape : 'circle', size = mm(d.points.size);
    const fill = d.points.fill === 'none' ? 'none' : HEX.test(d.points.fill) ? d.points.fill : colour;
    const soft = d.points.outline === 'darker';
    const stroke = soft ? darker(fill === 'none' ? colour : fill) : d.points.outline === 'surface' ? look.surface : d.points.outline === 'none' ? (fill === 'none' ? colour : 'none') : HEX.test(d.points.outline) ? d.points.outline : colour;
    const strokeWidth = fin(d.points.outlineWidth) ? d.points.outlineWidth : fill === 'none' ? st.lines.data * 0.75 : soft ? 0.5 : st.lines.data / 4;
    const alpha = fin(d.points.alpha) && d.points.alpha >= 0.2 && d.points.alpha <= 1 ? d.points.alpha : 1;
    return (x, y) => F.draw.mark(shape, x, y, size, { fill, stroke, strokeWidth, alpha });
  }
  const clearOf = d => mm(d.points.size) * 0.65 + mm(0.9);
  /* One point with its own marks from the figure page (route sweep, 16 Dec 2026): hidden from view (its value still counts
     in every number, as the caption says) or ringed in the figure's ink, as draw.js does for the group graphs. */
  function onePoint(d, gi, k, pt, x, y, r, st) {
    const m = d.marks && isObj(d.marks.points) ? d.marks.points[gi + ':' + k] : null;
    if (m && m.hidden === true) return '';
    const one = pt(x, y);
    return m && m.ring === true ? one + F.svg.circle(x, y, r * 1.9, { fill: 'none', stroke: '#000000', 'stroke-width': st.lines.data * 0.75 }) : one;
  }
  /* Labels beside points on these graphs, as figure.js draws them on the group graphs: dragged ones keep a leader line. */
  function pointLabels(d, pts, labels) {
    if (!labels || !Object.keys(labels).length || !Array.isArray(pts)) return '';
    const S = F.svg, ls = Math.max(6, d.text.tick * 0.85), lpos = isObj(d.labelPos) ? d.labelPos : null;
    let txt = '';
    for (const p of pts) {
      const key = p.g + ':' + p.k, w0 = labels[key]; if (!w0) continue;
      const pm = d.marks && isObj(d.marks.points) ? d.marks.points[key] : null; if (pm && pm.hidden === true) continue;   // no label beside a point hidden from view
      const lp = lpos && isObj(lpos[key]) ? lpos[key] : null;
      const ox = lp && fin(lp.dx) ? mm(Math.max(-80, Math.min(80, lp.dx))) : 0, oy = lp && fin(lp.dy) ? mm(Math.max(-80, Math.min(80, lp.dy))) : 0;
      const lx = p.x + p.r + mm(0.8) + ox, ly = p.y + F.text.capHeight(ls) / 2 + oy;
      let item = '';
      if (Math.hypot(ox, oy) > mm(1.5)) {
        const tx = lx - mm(0.6), ty = ly - F.text.capHeight(ls) * 0.35, dist = Math.hypot(tx - p.x, ty - p.y) || 1, gap = p.r + mm(0.4);
        if (dist > gap + mm(0.6)) item += S.line(p.x + (tx - p.x) / dist * gap, p.y + (ty - p.y) / dist * gap, tx, ty, '#64748b', 0.5);
      }
      item += `<text${S.attrs({ x: lx, y: ly, 'font-size': ls, 'pointer-events': 'all' })}>${S.esc(w0)}</text>`;
      txt += `<g${S.attrs({ 'data-ptlabel': key })}>${item}</g>`;
    }
    return txt ? S.group('labels', txt) : '';
  }   // pt: half a point and air, as figure.js

  function xyLegendSpec(d, series, show) {
    if (!show || !series.length) return null;
    const L = isObj(d.legend) ? d.legend : {};
    const place = ['top', 'below', 'right', 'inside'].includes(L.place) ? L.place : 'top';
    const size = fin(L.size) && L.size >= 5 && L.size <= 72 ? L.size : (d.text.group || d.text.tick);
    const frame = L.frame === true || (L.frame !== false && place === 'inside');
    const names = series.map((s, i) => {
      const own = Array.isArray(L.names) && typeof L.names[i] === 'string' ? L.names[i].replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) : '';
      return own || s.name || ('Group ' + (i + 1));
    });
    const order = names.map((_, i) => i);
    if (L.order === 'az') order.sort((a, b) => names[a].localeCompare(names[b]));
    const cap = F.text.capHeight(size), swatchW = mm(4.2), gapIn = mm(1.2), gapOut = mm(3.6), pad = frame ? mm(1.2) : 0;
    const rowH = cap * 1.85;
    const items = order.map(gi => ({ gi, name: names[gi], w: swatchW + gapIn + F.text.width(names[gi], size, false) * 1.03 }));
    const horizW = items.reduce((a, it) => a + it.w, 0) + gapOut * Math.max(0, items.length - 1) + 2 * pad;
    const vertW = Math.max(...items.map(it => it.w)) + 2 * pad;
    const vertH = items.length * rowH + 2 * pad - (rowH - cap * 1.35);
    const topSpace = place === 'top' ? cap + mm(3.2) + 2 * pad : 0;
    const rightSpace = place === 'right' ? vertW + mm(2.5) : 0;
    const bottomSpace = place === 'below' ? cap + mm(4.2) + 2 * pad : 0;
    return { place, size, frame, cap, swatchW, gapIn, gapOut, pad, rowH, items, horizW, vertW, vertH, topSpace, rightSpace, bottomSpace };
  }
  function xyLegendSvg(lg, fr, c, swatchAt, opts) {
    if (!lg) return '';
    const S = F.svg, o = opts || {};
    let out = '';
    if (lg.place === 'top' || lg.place === 'below') {
      const yText = lg.place === 'top'
        ? Math.max(lg.cap + mm(1.2) + lg.pad, lg.size + mm(0.4) + lg.pad, fr.plot.y - (o.topOffset || mm(2.2)) - lg.pad)
        : (c.frameBottom || (fr.plot.y + fr.plot.h)) + lg.cap + mm(1.6) + lg.pad;
      const boxW = lg.horizW, boxH = lg.cap * 1.45 + 2 * lg.pad;
      let lx = Math.max(fr.plot.x, fr.plot.x + (fr.plot.w - boxW) / 2);
      if (lg.frame) out += `<rect${S.attrs({ x: lx, y: yText - lg.cap * 1.1 - lg.pad, width: boxW, height: boxH, rx: 1.5, fill: fr.look.background || '#ffffff', stroke: fr.look.ink || '#000000', 'stroke-width': c.st.lines.axis * 0.65 })}/>`;
      lx += lg.pad;
      lg.items.forEach(it => {
        const midY = yText - lg.cap * 0.36;
        out += swatchAt(it.gi, lx, midY, lg.swatchW);
        out += S.text(lx + lg.swatchW + lg.gapIn, yText, it.name, { size: lg.size, colour: fr.look.ink });
        lx += it.w + lg.gapOut;
      });
    } else {
      const x0 = lg.place === 'right'
        ? fr.plot.x + fr.plot.w + mm(2.2)
        : fr.plot.x + fr.plot.w - lg.vertW - mm(1.6);
      const y0 = lg.place === 'right' ? fr.plot.y : fr.plot.y + mm(1.6);
      if (lg.frame) out += `<rect${S.attrs({ x: x0, y: y0, width: lg.vertW, height: lg.vertH, rx: 1.5, fill: fr.look.background || '#ffffff', 'fill-opacity': lg.place === 'inside' ? 0.88 : 1, stroke: fr.look.ink || '#000000', 'stroke-width': c.st.lines.axis * 0.65 })}/>`;
      lg.items.forEach((it, idx) => {
        const yText = y0 + lg.pad + lg.cap + idx * lg.rowH, midY = yText - lg.cap * 0.36, lx = x0 + lg.pad;
        out += swatchAt(it.gi, lx, midY, lg.swatchW);
        out += S.text(lx + lg.swatchW + lg.gapIn, yText, it.name, { size: lg.size, colour: fr.look.ink });
      });
    }
    return out;
  }
  function fmtCoef(v) {
    if (!fin(v) || Math.abs(v) < 1e-12) return '0';
    const a = Math.abs(v);
    if (a >= 1e5 || a < 1e-3) return v.toExponential(2);
    return String(Number(v.toPrecision(3)));
  }
  function fmtFitEq(s, grouped) {
    if (!fin(s.slope) || !fin(s.intercept)) return '';
    const mStr = fmtCoef(s.slope);
    const bSign = s.intercept < 0 ? ' \u2212 ' : ' + ';
    const bStr = fmtCoef(Math.abs(s.intercept));
    const r2Str = fin(s.r2) ? `, R\u00b2 = ${s.r2.toFixed(s.r2 >= 0.995 ? 3 : 2)}` : '';
    const eq = `y = ${mStr}x${bSign}${bStr}${r2Str}`;
    return grouped && s.name ? `${s.name}: ${eq}` : eq;
  }

  /* ---------- the four plans: what is checked, how far the axes must reach, and the drawing ---------- */
  function relate(d, data, opt) {
    const o = isObj(opt.fit) ? opt.fit : {};
    const hasSeries = Array.isArray(data.series) && data.series.length > 0;
    const rawSeries = hasSeries ? data.series : [{ name: '', points: data.points, fit: data.fit }];
    if (rawSeries.length > MAX_CURVES) return bad('too-many-groups');
    const series = [];
    let totalPts = 0;
    for (const s of rawSeries) {
      if (!isObj(s) || !Array.isArray(s.points)) return bad('bad-input');
      if (!s.points.length) { if (!hasSeries) return bad('no-data'); continue; }
      totalPts += s.points.length;
      if (totalPts > MAX_POINTS) return bad('too-many-points');
      for (const p of s.points) { if (!isObj(p)) return bad('bad-input'); if (!fin(p.x) || !fin(p.y)) return bad('not-finite'); }
      let band = null, slope = null, intercept = null, r2 = null;
      if (s.fit !== undefined && s.fit !== null) {
        if (!isObj(s.fit) || !Array.isArray(s.fit.band) || s.fit.band.length < 2 || s.fit.band.length > MAX_POINTS) return bad('bad-input');
        for (const b of s.fit.band) if (!isObj(b) || !fin(b.x) || !fin(b.fit) || !fin(b.ciLo) || !fin(b.ciHi)) return bad('not-finite');
        band = s.fit.band.slice().sort((a, b) => a.x - b.x);
        if (fin(s.fit.slope)) slope = s.fit.slope;
        if (fin(s.fit.intercept)) intercept = s.fit.intercept;
        if (fin(s.fit.r2)) r2 = s.fit.r2;
      }
      series.push({ name: str(s.name, 80), points: s.points, band, slope, intercept, r2 });
    }
    if (!series.length) return bad('no-data');
    const grouped = hasSeries && series.length > 1;
    const showLineOf = s => !!(s.band && o.line !== false);
    const showBandOf = s => !!(s.band && o.band !== false);
    const sx = span(), sy = span();
    for (const s of series) {
      for (const p of s.points) { sx(p.x); sy(p.y); }
      if (s.band) for (const b of s.band) { sx(b.x); if (showLineOf(s)) sy(b.fit); if (showBandOf(s)) { sy(b.ciLo); sy(b.ciHi); } }
    }
    const showLegend = grouped && !(isObj(d.key) && d.key.show === false) && !(isObj(d.legend) && d.legend.show === false);
    const legSpec = xyLegendSpec(d, series, showLegend);
    return { ok: true, n: series.length, topSpace: legSpec ? legSpec.topSpace : 0, right: legSpec ? legSpec.rightSpace : 0, bottom: legSpec ? legSpec.bottomSpace : 0, x: Object.assign({ type: 'linear', clear: clearOf(d) }, sx.ends()), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, parts = [];
        let bandsSvg = '', bandEdgesSvg = '', ptsSvg = '', linesSvg = '', legendSvg = '';
        const allPtsOut = [];
        const drawnSeries = [];
        const fallbackPal = (F.make && Array.isArray(F.make.HUES) && F.make.HUES.length >= 2) ? F.make.HUES : ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000'];
        const pal = (Array.isArray(c.colours) && new Set(c.colours.map(x => String(x).toLowerCase())).size >= Math.min(series.length, 2)) ? c.colours : fallbackPal;
        const colOf = gi => {
          const gm = d.marks && d.marks.groups && d.marks.groups[gi];
          return gm && /^#[0-9a-f]{6}$/i.test(gm.fill) ? gm.fill : pal[gi % pal.length];
        };
        const fitDash = (style, wd) => (style === 'dashed' ? `${S.num(wd * 4)} ${S.num(wd * 2.2)}` : style === 'dotted' ? `${S.num(wd)} ${S.num(wd * 2)}` : null);
        const fitStyleOf = gi => {
          const fg = isObj(o.groups) && isObj(o.groups[gi]) ? o.groups[gi] : null;
          const defCol = grouped ? colOf(gi) : fr.look.ink;
          const defWd = c.st.lines.data * (grouped ? 1.45 : 1.25);
          const colour = (fg && HEX.test(fg.colour)) ? fg.colour : (HEX.test(o.colour) ? o.colour : defCol);
          const width = (fg && fin(fg.width)) ? Math.max(0.25, Math.min(6, fg.width)) : (fin(o.width) ? Math.max(0.25, Math.min(6, o.width)) : defWd);
          const stName = (fg && ['solid', 'dashed', 'dotted'].includes(fg.style)) ? fg.style : (['solid', 'dashed', 'dotted'].includes(o.style) ? o.style : null);
          const dash = stName ? fitDash(stName, width) : (gi >= 4 ? DASHES[(gi - 3) % DASHES.length] : null);
          const bandColour = (fg && HEX.test(fg.bandColour)) ? fg.bandColour : (HEX.test(o.bandColour) ? o.bandColour : colour);
          const defAlpha = grouped ? 0.22 : 0.20;
          const bandAlpha = (fg && fin(fg.bandAlpha)) ? Math.max(0.05, Math.min(0.8, fg.bandAlpha)) : (fin(o.bandAlpha) ? Math.max(0.05, Math.min(0.8, o.bandAlpha)) : defAlpha);
          const bandOutline = (fg && typeof fg.bandOutline === 'boolean') ? fg.bandOutline : (o.bandOutline === true);
          return { colour, width, dash, bandColour, bandAlpha, bandOutline };
        };
        series.forEach((s, gi) => {
          const col = colOf(gi);
          const gm = (d.marks && d.marks.groups && d.marks.groups[gi]) || {};   // per-group shape, size and see-through, as the time-course
          const dForG = Object.assign({}, d, { points: Object.assign({}, d.points, gm.shape ? { shape: gm.shape } : null, Number.isFinite(gm.size) ? { size: gm.size } : null, Number.isFinite(gm.alpha) ? { alpha: gm.alpha } : null) });
          const pt = painter(dForG, c.st, fr.look, col);
          const fs = fitStyleOf(gi);
          const lineCol = fs.colour;
          const bandCol = fs.bandColour;
          const sBand = showBandOf(s), sLine = showLineOf(s);
          let drawnBand = null, drawnLine = null;
          if (sBand) {
            const up = s.band.map((b, i) => (i ? 'L' : 'M') + S.num(fr.x(b.x)) + ' ' + S.num(fr.y(b.ciHi))).join('');
            const down = s.band.slice().reverse().map(b => 'L' + S.num(fr.x(b.x)) + ' ' + S.num(fr.y(b.ciLo))).join('');
            bandsSvg += `<path${S.attrs({ d: up + down + 'Z', fill: bandCol, 'fill-opacity': fs.bandAlpha, stroke: 'none', 'data-group': gi })}/>`;
            if (fs.bandOutline) {
              const loPath = s.band.map((b, i) => (i ? 'L' : 'M') + S.num(fr.x(b.x)) + ' ' + S.num(fr.y(b.ciLo))).join('');
              bandEdgesSvg += `<path${S.attrs({ d: up, fill: 'none', stroke: bandCol, 'stroke-width': 0.75, 'stroke-dasharray': '3 2', 'stroke-opacity': Math.min(0.95, fs.bandAlpha + 0.5), 'data-group': gi })}/>`;
              bandEdgesSvg += `<path${S.attrs({ d: loPath, fill: 'none', stroke: bandCol, 'stroke-width': 0.75, 'stroke-dasharray': '3 2', 'stroke-opacity': Math.min(0.95, fs.bandAlpha + 0.5), 'data-group': gi })}/>`;
            }
            drawnBand = s.band.map(b => ({ x: b.x, lo: b.ciLo, hi: b.ciHi }));
          }
          ptsSvg += s.points.map((p, k) => {
            const px = fr.x(p.x), py = fr.y(p.y), r0 = mm(dForG.points.size) / 2;
            allPtsOut.push({ g: gi, k, x: px, y: py, r: r0, dx: 0 });
            return onePoint(d, gi, k, pt, px, py, r0, c.st);
          }).join('');
          if (sLine && o.curve === true) {   // a fitted curve (the figure page's dose curve, 5 Dec 2026): a line through every band row
            linesSvg += `<path${S.attrs({ d: s.band.map((q, i) => (i ? 'L' : 'M') + S.num(fr.x(q.x)) + ' ' + S.num(fr.y(q.fit))).join(''), fill: 'none', stroke: lineCol, 'stroke-width': fs.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': fs.dash, 'pointer-events': 'stroke', 'data-group': gi })}/>`;
            drawnLine = s.band.map(q => ({ x: q.x, y: q.fit }));
          } else if (sLine) {
            const a = s.band[0], b = s.band[s.band.length - 1];
            linesSvg += S.line(fr.x(a.x), fr.y(a.fit), fr.x(b.x), fr.y(b.fit), lineCol, fs.width, { 'stroke-linecap': 'round', 'stroke-dasharray': fs.dash, 'pointer-events': 'stroke', 'data-group': gi });
            drawnLine = [{ x: a.x, y: a.fit }, { x: b.x, y: b.fit }];
          }
          drawnSeries.push({ name: s.name, points: s.points.map(p => ({ x: p.x, y: p.y })), line: drawnLine, band: drawnBand });
        });
        if (legSpec) {
          legendSvg = xyLegendSvg(legSpec, fr, c, (gi, lx, midY, sw) => {
            const s = series[gi], col = colOf(gi), fs = fitStyleOf(gi);
            const kg = (d.marks && d.marks.groups && d.marks.groups[gi]) || {};   // the key's mark takes the group's own shape when one is set
            const mkSvg = kg.shape && kg.shape !== 'circle' && F.draw.SHAPES.includes(kg.shape)
              ? F.draw.mark(kg.shape, lx + sw / 2, midY, mm(1.7), { fill: col, stroke: darker(col), strokeWidth: 0.45, alpha: 1 })
              : `<circle${S.attrs({ cx: lx + sw / 2, cy: midY, r: mm(0.85), fill: col, stroke: darker(col), 'stroke-width': 0.45 })}/>`;
            return S.line(lx, midY, lx + sw, midY, showLineOf(s) ? fs.colour : col, Math.min(2.5, showLineOf(s) ? fs.width : c.st.lines.data * 1.45), { 'stroke-linecap': 'round', 'stroke-dasharray': showLineOf(s) ? fs.dash : null }) + mkSvg;
          });
        }
        let eqSvg = '';
        if (o.showEq === true && o.curve !== true) {
          const eqLines = [];
          series.forEach((s, gi) => {
            if (!showLineOf(s)) return;
            const txt = fmtFitEq(s, grouped);
            if (txt) eqLines.push({ gi, text: txt, col: fitStyleOf(gi).colour });
          });
          if (eqLines.length) {
            const eqSz = Math.max(6, Math.min(12, (d.text.tick || 8) * 0.92));
            const cap = F.text.capHeight(eqSz), rowH = cap * 1.7, pad = mm(1.2);
            const maxW = Math.max(...eqLines.map(e => F.text.width(e.text, eqSz, false) * 1.04));
            const boxW = maxW + 2 * pad, boxH = eqLines.length * rowH + 2 * pad - (rowH - cap * 1.25);
            const avgSlope = series.reduce((a, s) => a + (fin(s.slope) ? s.slope : 0), 0);
            const mgn = mm(1.6);
            const cTL = { x: fr.plot.x + mgn, y: fr.plot.y + mgn };
            const cBR = { x: fr.plot.x + fr.plot.w - boxW - mgn, y: fr.plot.y + fr.plot.h - boxH - mgn };
            const cTR = { x: fr.plot.x + fr.plot.w - boxW - mgn, y: fr.plot.y + mgn };
            const cBL = { x: fr.plot.x + mgn, y: fr.plot.y + fr.plot.h - boxH - mgn };
            const order = avgSlope >= 0 ? [cTL, cBR, cBL, cTR] : [cTR, cBL, cTL, cBR];
            const hits = c0 => allPtsOut.filter(p => p.x >= c0.x - 3 && p.x <= c0.x + boxW + 3 && p.y >= c0.y - 3 && p.y <= c0.y + boxH + 3).length;
            let best = order[0], bestH = hits(best);
            for (let ci = 1; ci < order.length; ci++) {
              const h = hits(order[ci]);
              if (h < bestH) { best = order[ci]; bestH = h; }
            }
            const ep = isObj(o.eqPos) ? o.eqPos : null;
            const dxPt = ep && fin(ep.dx) ? mm(Math.max(-120, Math.min(120, ep.dx))) : 0;
            const dyPt = ep && fin(ep.dy) ? mm(Math.max(-120, Math.min(120, ep.dy))) : 0;
            const ex = best.x + dxPt;
            const ey = best.y + dyPt;
            eqSvg += `<rect${S.attrs({ x: ex, y: ey, width: boxW, height: boxH, rx: 1.5, fill: fr.look.background || '#ffffff', 'fill-opacity': 0.9, stroke: fr.look.ink || '#000000', 'stroke-opacity': 0.22, 'stroke-width': 0.5 })}/>`;
            eqLines.forEach((e, idx) => {
              eqSvg += S.text(ex + pad, ey + pad + cap + idx * rowH, e.text, { size: eqSz, colour: e.col, 'data-group': e.gi });
            });
          }
        }
        if (bandsSvg) parts.push(['band', bandsSvg]);
        parts.push(['points', ptsSvg]);
        if (bandEdgesSvg) parts.push(['band-edges', bandEdgesSvg]);
        if (linesSvg) parts.push(['fit-line', linesSvg]);
        if (eqSvg) parts.push(['fit-eq', eqSvg]);
        if (legendSvg) parts.push(['legend', legendSvg]);
        const drawn = grouped
          ? { points: drawnSeries.flatMap(s => s.points), line: drawnSeries[0].line, band: drawnSeries[0].band, series: drawnSeries }
          : { points: drawnSeries[0].points, line: drawnSeries[0].line, band: drawnSeries[0].band };
        return { parts, drawn, points: allPtsOut };
      } };
  }

  function agreement(d, data, opt) {
    const ba = data.ba;
    if (!isObj(ba) || !Array.isArray(ba.points)) return bad('bad-input');
    if (!ba.points.length) return bad('no-data');
    if (ba.points.length > MAX_POINTS) return bad('too-many-points');
    for (const p of ba.points) { if (!isObj(p)) return bad('bad-input'); if (!fin(p.mean) || !fin(p.diff)) return bad('not-finite'); }
    if (!fin(ba.meanDiff) || !pair(ba.limits) || !pair(ba.ciMeanDiff) || !pair(ba.ciLowerLimit) || !pair(ba.ciUpperLimit)) return bad('not-finite');
    const bands = !(isObj(opt.agreement) && opt.agreement.intervals === false);
    const sx = span(), sy = span();
    for (const p of ba.points) { sx(p.mean); sy(p.diff); }
    sy(ba.meanDiff); sy(ba.limits[0]); sy(ba.limits[1]);
    if (bands) for (const v of [ba.ciMeanDiff, ba.ciLowerLimit, ba.ciUpperLimit]) { sy(v[0]); sy(v[1]); }
    return { ok: true, n: 1, x: Object.assign({ type: 'linear', clear: clearOf(d) }, sx.ends()), y: Object.assign({ clear: clearOf(d) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, parts = [], ink = fr.look.ink, x1 = fr.plot.x, x2 = fr.plot.x + fr.plot.w, pt = painter(d, c.st, fr.look, c.colours[0]);
        const rows = [{ id: 'bias', at: ba.meanDiff, ci: ba.ciMeanDiff, dash: null }, { id: 'lower', at: ba.limits[0], ci: ba.ciLowerLimit, dash: DASHES[1] }, { id: 'upper', at: ba.limits[1], ci: ba.ciUpperLimit, dash: DASHES[1] }];
        if (bands) parts.push(['intervals', rows.map(r => { const a = fr.y(r.ci[1]), b = fr.y(r.ci[0]); return `<rect${S.attrs({ x: x1, y: Math.min(a, b), width: x2 - x1, height: Math.abs(b - a), fill: ink, 'fill-opacity': 0.1, 'data-line': r.id })}/>`; }).join('')]);
        parts.push(['points', ba.points.map(p => pt(fr.x(p.mean), fr.y(p.diff))).join('')]);
        parts.push(['lines', rows.map(r => S.line(x1, fr.y(r.at), x2, fr.y(r.at), ink, c.st.lines.data * (r.dash ? 1 : 1.25), { 'stroke-dasharray': r.dash, 'data-line': r.id })).join('')]);
        const drawn = { points: ba.points.map(p => ({ x: p.mean, y: p.diff })), bias: ba.meanDiff, limits: [ba.limits[0], ba.limits[1]],
          intervals: bands ? { bias: ba.ciMeanDiff.slice(), lower: ba.ciLowerLimit.slice(), upper: ba.ciUpperLimit.slice() } : null };
        return { parts, drawn, points: ba.points.map((p, k) => ({ g: 0, k, x: fr.x(p.mean), y: fr.y(p.diff), r: mm(d.points.size) / 2, dx: 0 })) };
      } };
  }

  function counts(d, data, opt) {
    if (!Array.isArray(data.rows)) return bad('bad-input');
    if (!data.rows.length) return bad('no-data');
    if (data.rows.length > MAX_ROWS) return bad('too-many-groups');
    const o = isObj(opt.counts) ? opt.counts : {}, asCount = o.show === 'count', rows = [];
    for (const r of data.rows) {
      if (!isObj(r) || typeof r.name !== 'string' || !Number.isInteger(r.k) || !Number.isInteger(r.n) || r.k < 0 || r.k > r.n) return bad('bad-input');
      if (r.n === 0) { rows.push({ name: r.name, k: 0, n: 0, at: null, lo: null, hi: null }); continue; }
      if (!fin(r.share) || !fin(r.lo) || !fin(r.hi)) return bad('not-finite');
      const f = asCount ? r.n : 100;
      rows.push({ name: r.name, k: r.k, n: r.n, at: asCount ? r.k : r.share * f, lo: r.lo * f, hi: r.hi * f });
    }
    const sy = span(); sy(0);
    for (const r of rows) if (r.at !== null) { sy(r.at); sy(r.hi); }
    const lSize = d.text.tick, labels = o.labels !== false;
    return { ok: true, n: rows.length, x: { type: 'band', categories: rows.map(r => r.name.slice(0, 200)) }, y: Object.assign({ clear: mm(0.9), zeroBase: true, max: asCount ? null : 100 }, sy.ends()),
      topSpace: labels ? F.text.capHeight(lSize) + mm(1.6) : 0,
      draw(fr, c) {
        const S = F.svg, ink = fr.look.ink, base = fr.y(Math.max(0, fr.yTicks.from)), bw = fr.x.bandwidth * 0.62, cap = Math.min(mm(1.2), bw / 3);
        let bars = '', ivs = '', texts = '';
        rows.forEach((r, i) => {
          if (r.at === null) return;
          const x = fr.x(i), y = fr.y(r.at), col = c.colours[i % c.colours.length], lo = fr.y(r.lo), hi = fr.y(r.hi);
          bars += `<rect${S.attrs({ x: x - bw / 2, y: Math.min(y, base), width: bw, height: Math.abs(base - y), fill: mix(col, 0.3), stroke: col, 'stroke-width': d.lines.axis, 'data-group': i })}/>`;
          ivs += `<path${S.attrs({ d: `M${S.num(x - cap)} ${S.num(hi)}H${S.num(x + cap)}M${S.num(x)} ${S.num(hi)}V${S.num(lo)}M${S.num(x - cap)} ${S.num(lo)}H${S.num(x + cap)}`, fill: 'none', stroke: ink, 'stroke-width': d.lines.data, 'data-group': i })}/>`;
          if (labels) texts += S.text(x, hi - mm(1), r.k + '/' + r.n, { size: lSize, anchor: 'middle', colour: '#404040' });
        });
        const parts = [['bars', bars], ['interval', ivs]];
        if (texts) parts.push(['counts', texts]);
        return { parts, drawn: { unit: asCount ? 'count' : 'percent', rows: rows.map(r => ({ name: r.name, k: r.k, n: r.n, at: r.at, lo: r.lo, hi: r.hi })) }, points: [] };
      } };
  }

  function survival(d, data, opt) {
    const cv = data.curve;
    if (!isObj(cv) || !Array.isArray(cv.groups)) return bad('bad-input');
    if (!cv.groups.length) return bad('no-data');
    if (cv.groups.length > MAX_CURVES) return bad('too-many-groups');
    const o = isObj(opt.survival) ? opt.survival : {}, groups = [], sx = span(); sx(0);
    let total = 0;
    for (const g of cv.groups) {
      if (!isObj(g) || !Array.isArray(g.steps) || !g.steps.length) return bad('bad-input');
      total += g.steps.length;
      if (total > MAX_STEPS) return bad('too-many-points');
      let last = 0;
      for (const s of g.steps) {
        if (!isObj(s) || !fin(s.t) || !fin(s.s)) return bad('not-finite');
        if (s.t < last || s.s < 0 || s.s > 1) return bad('bad-input');
        if (!((s.lo === null || s.lo === undefined) && (s.hi === null || s.hi === undefined)) && !(fin(s.lo) && fin(s.hi))) return bad('not-finite');
        last = s.t; sx(s.t);
      }
      const marks = Array.isArray(g.censorMarks) ? g.censorMarks : [];
      for (const m of marks) if (!isObj(m) || !fin(m.t) || !fin(m.s)) return bad('not-finite');
      let at = null;
      if (Array.isArray(g.atRisk) && g.atRisk.length) { at = g.atRisk.slice(0, MAX_AT); for (const a of at) if (!isObj(a) || !fin(a.t) || !Number.isInteger(a.nRisk)) return bad('bad-input'); }
      groups.push({ name: str(g.group), steps: g.steps, marks, at });
    }
    const showBand = o.band !== false, table = o.atRisk !== false && groups.every(g => g.at);
    const named = groups.length > 1 || groups[0].name !== '';
    const nSize = d.text.group, bold = d.groupNames.bold === true, tSize = d.text.tick, rowH = F.text.capHeight(tSize) * 1.9;
    const head = table && isObj(d.words) && typeof d.words.atRisk === 'string' ? d.words.atRisk.trim().slice(0, 100) : '';
    const swatch = mm(5), nameW = named ? Math.max(...groups.map(g => F.text.width(g.name, tSize) * 1.03)) : 0;
    const right = named && groups.length > 1 ? Math.max(...groups.map(g => F.text.width(g.name, nSize, bold) * 1.03)) + mm(2) : 0;
    const widestN = table ? Math.max(...groups.map(g => Math.max(...g.at.map(a => F.text.width(String(a.nRisk), tSize) * 1.03)))) : 0;
    return { ok: true, n: groups.length, x: Object.assign({ type: 'linear', clear: 0, zeroBase: true, tight: true }, sx.ends()), y: { lo: 0, hi: 1, clear: 0, fixed: { from: 0, to: 1, step: 0.2 } },
      right, bottom: table ? (head ? rowH : 0) + groups.length * rowH + mm(1.5) : 0, leftMin: table ? mm(1.2) + swatch + mm(1) + nameW + mm(1.5) + widestN / 2 : 0,
      draw(fr, c) {
        const S = F.svg, x0 = fr.x(Math.max(0, fr.xTicks.from)), y1 = fr.y(1), tick = mm(0.9);
        let bandsSvg = '', curves = '', censor = '', names = '', tableSvg = '';
        const drawn = { groups: [], atRisk: table ? [] : null };
        const ends = [];
        groups.forEach((g, i) => {
          const col = c.colours[i % c.colours.length], dash = DASHES[i % DASHES.length];
          let path = `M${S.num(x0)} ${S.num(y1)}`;
          for (const s of g.steps) path += `H${S.num(fr.x(s.t))}V${S.num(fr.y(s.s))}`;
          curves += `<path${S.attrs({ d: path, fill: 'none', stroke: col, 'stroke-width': c.st.lines.data * 1.25, 'stroke-dasharray': dash, 'stroke-linejoin': 'round', 'data-group': i })}/>`;
          let shown = [];
          if (showBand) {
            const cut = g.steps.findIndex(s => !(fin(s.lo) && fin(s.hi))), ok = cut < 0 ? g.steps : g.steps.slice(0, cut);
            if (ok.length) {
              const endX = fr.x(cut < 0 ? ok[ok.length - 1].t : g.steps[cut].t);
              let up = `M${S.num(x0)} ${S.num(y1)}`;
              for (const s of ok) up += `H${S.num(fr.x(s.t))}V${S.num(fr.y(s.hi))}`;
              up += `H${S.num(endX)}V${S.num(fr.y(ok[ok.length - 1].lo))}`;
              for (let k = ok.length - 1; k >= 0; k--) up += `H${S.num(fr.x(ok[k].t))}V${S.num(k ? fr.y(ok[k - 1].lo) : y1)}`;
              bandsSvg += `<path${S.attrs({ d: up + 'Z', fill: col, 'fill-opacity': 0.12, stroke: 'none', 'data-group': i })}/>`;
              shown = ok.map(s => ({ t: s.t, lo: s.lo, hi: s.hi }));
            }
          }
          for (const m of g.marks) censor += S.line(fr.x(m.t), fr.y(m.s) - tick, fr.x(m.t), fr.y(m.s) + tick, col, c.st.lines.data * 0.75, { 'data-group': i });
          const lastS = g.steps[g.steps.length - 1];
          ends.push({ i, x: fr.x(lastS.t), y: fr.y(lastS.s) });
          drawn.groups.push({ name: g.name, start: { t: 0, s: 1 }, steps: g.steps.map(s => ({ t: s.t, s: s.s })), band: showBand ? shown : null, censor: g.marks.map(m => ({ t: m.t, s: m.s })) });
        });
        if (right > 0) {
          /* Each name stands at the end of its own curve (just right of it, level with it). Where it would lie on
             another curve or on another name there, it moves up or down by the least amount that clears both;
             only when no place is free does it go to the right edge of the plot. */
          const capH = F.text.capHeight(nSize), half = capH / 2 + mm(0.5), floor = fr.plot.y + fr.plot.h - (fin(o.nameClear) && o.nameClear > 0 ? mm(Math.min(o.nameClear, 10)) : 0), air = mm(0.6);   // option survival.nameClear (mm): names stay this far above the x-axis line
          // the heights (pt) another curve passes through between two x positions: null when it is not there
          const span = (g, xa, xb) => {
            let lo = Infinity, hi = -Infinity, at = y1;
            const see = y => { if (y < lo) lo = y; if (y > hi) hi = y; };
            for (const s of g.steps) { const x = fr.x(s.t); if (x <= xa) { at = fr.y(s.s); continue; } if (x > xb) break; see(at); at = fr.y(s.s); see(at); }
            if (fr.x(g.steps[g.steps.length - 1].t) > xa) see(at);
            return hi >= lo ? { lo, hi } : null;
          };
          const boxes = [];
          const free = (e, w, x, y) => {
            if (y - half < fr.plot.y - half || y + capH / 2 > floor) return false;
            for (const b of boxes) if (x < b.x2 + air && b.x1 < x + w + air && Math.abs(y - b.y) < 2 * half) return false;
            for (let j = 0; j < groups.length; j++) { if (j === e.i) continue; const q = span(groups[j], x - air, x + w + air); if (q && y - half < q.hi + air && q.lo - air < y + half) return false; }
            return true;
          };
          for (const e of ends.slice().sort((a, b) => b.x - a.x || a.y - b.y)) {   // the curve that runs furthest first
            const w = F.text.width(groups[e.i].name, nSize, bold) * 1.03, x = e.x + mm(1.2);
            let y = null;
            for (let k = 0; k <= 80 && y === null; k++) for (const sgn of k ? [-1, 1] : [1]) { const t = e.y + sgn * k * mm(0.5); if (y === null && free(e, w, x, t)) y = t; }
            let at = x;
            if (y === null) { at = fr.plot.x + fr.plot.w + mm(1.2); y = Math.min(floor - capH / 2, e.y); for (let k = 0; k < 80 && boxes.some(b => at < b.x2 + air && b.x1 < at + w + air && Math.abs(y - b.y) < 2 * half); k++) y -= mm(0.5); }
            boxes.push({ x1: at, x2: at + w, y });
            names += S.text(at, y + capH / 2, groups[e.i].name, { size: nSize, bold, 'data-group': e.i });
          }
        }
        if (table) {
          const cap = F.text.capHeight(tSize), left = mm(1.2), lo = fr.xTicks.from, hi = fr.xTicks.to, eps = (hi - lo) * 1e-9;
          let y = c.frameBottom + cap + mm(0.6);
          if (head) { tableSvg += S.text(left, y, head, { size: tSize }); y += rowH; }
          groups.forEach((g, i) => {
            const col = c.colours[i % c.colours.length];
            tableSvg += S.line(left, y - cap / 2, left + swatch, y - cap / 2, col, c.st.lines.data * 1.25, { 'stroke-dasharray': DASHES[i % DASHES.length] });
            if (named) tableSvg += S.text(left + swatch + mm(1), y, g.name, { size: tSize });
            const row = g.at.filter(a => a.t >= lo - eps && a.t <= hi + eps);
            for (const a of row) tableSvg += S.text(fr.x(a.t), y, String(a.nRisk), { size: tSize, anchor: 'middle' });
            drawn.atRisk.push(row.map(a => ({ t: a.t, nRisk: a.nRisk })));
            y += rowH;
          });
        }
        const parts = [];
        if (bandsSvg) parts.push(['band', bandsSvg]);
        parts.push(['curves', curves]);
        if (censor) parts.push(['censored', censor]);
        if (names) parts.push(['group-name', names]);
        if (tableSvg) parts.push(['at-risk', tableSvg]);
        return { parts, drawn, points: [] };
      } };
  }
  function timecourse(d, data, opt) {
    if (!Array.isArray(data.categories) || data.categories.length < 2 || data.categories.length > MAX_ROWS) return bad('bad-input');
    if (!Array.isArray(data.series) || !data.series.length) return bad('no-data');
    if (data.series.length > MAX_CURVES) return bad('too-many-groups');
    const cats = data.categories.map(x => str(x, 80));
    const series = [];
    const sy = span();
    for (const s of data.series) {
      if (!isObj(s) || !Array.isArray(s.points)) return bad('bad-input');
      const pts = [];
      for (const p of s.points) {
        if (!isObj(p) || !Number.isInteger(p.x) || p.x < 0 || p.x >= cats.length || !fin(p.y)) continue;
        const lo = fin(p.lo) ? p.lo : p.y, hi = fin(p.hi) ? p.hi : p.y;
        pts.push({ x: p.x, y: p.y, lo: Math.min(lo, p.y), hi: Math.max(hi, p.y), n: Number.isInteger(p.n) ? p.n : 0 });
        sy(p.y); sy(lo); sy(hi);
      }
      if (!pts.length) continue;
      pts.sort((a, b) => a.x - b.x);
      const tracks = Array.isArray(s.tracks) ? s.tracks.slice(0, 400).map(tr => Array.isArray(tr) ? tr.filter(q => isObj(q) && Number.isInteger(q.x) && q.x >= 0 && q.x < cats.length && fin(q.y)) : []).filter(tr => tr.length >= 2) : [];
      if (opt && opt.showIndiv === true) {
        for (const tr of tracks) for (const q of tr) sy(q.y);
      }
      series.push({ name: str(s.name, 80), points: pts, tracks });
    }
    if (!series.length) return bad('no-data');
    const grouped = series.length > 1;
    const showLegend = grouped && !(isObj(d.key) && d.key.show === false) && !(isObj(d.legend) && d.legend.show === false);
    const legSpec = xyLegendSpec(d, series, showLegend);
    const pMarks = Array.isArray(data.pMarks) ? data.pMarks : [];
    const showP = grouped && pMarks.length > 0 && !(opt && opt.pMarks === 'off');
    const starSize = d.text.p || d.text.tick || 9;
    const topSpace = (legSpec ? legSpec.topSpace : 0) + (showP ? F.text.capHeight(starSize) + mm(2.2) : 0);
    const showErr = !(opt && opt.errorBar === 'none');
    const showIndiv = !!(opt && opt.showIndiv === true);
    const HEXC = /^#[0-9a-f]{6}$/i;
    const grpMarks = isObj(opt && opt.marks && opt.marks.groups) ? opt.marks.groups : {};
    return {
      ok: true, n: cats.length, topSpace, right: legSpec ? legSpec.rightSpace : 0, bottom: legSpec ? legSpec.bottomSpace : 0,
      x: { type: 'band', categories: cats },
      y: Object.assign({ clear: Math.max(clearOf(d), showP ? mm(2.2) : 0) }, sy.ends()),
      draw(fr, c) {
        const S = F.svg, parts = [];
        let indivSvg = '', errSvg = '', linesSvg = '', ptsSvg = '', legendSvg = '', starsSvg = '';
        const allPtsOut = [];
        const fallbackPal = (F.make && Array.isArray(F.make.HUES) && F.make.HUES.length >= 2) ? F.make.HUES : ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000'];
        const pal = (Array.isArray(c.colours) && new Set(c.colours.map(x => String(x).toLowerCase())).size >= Math.min(series.length, 2)) ? c.colours : fallbackPal;
        const capW = Math.min(mm(1.5), Math.max(mm(0.8), fr.x.bandwidth * 0.14));
        const dodgeStep = grouped ? Math.min(mm(1.1), fr.x.bandwidth * 0.08) : 0;
        const dxOf = gi => (gi - (series.length - 1) / 2) * dodgeStep;
        const drawnSeries = [];
        const colOf = gi => {
          const gm = grpMarks[gi];
          return gm && typeof gm.fill === 'string' && HEXC.test(gm.fill) ? gm.fill : pal[gi % pal.length];
        };
        series.forEach((s, gi) => {
          const col = colOf(gi), dx = dxOf(gi);
          const gm = grpMarks[gi] || {};
          const dForG = Object.assign({}, d, { points: Object.assign({}, d.points, gm.shape ? { shape: gm.shape } : null, Number.isFinite(gm.size) ? { size: gm.size } : null, Number.isFinite(gm.alpha) ? { alpha: gm.alpha } : null) });
          const pt = painter(dForG, c.st, fr.look, col);
          if (showIndiv && s.tracks.length) {
            for (const tr of s.tracks) {
              const path = tr.map((q, i) => (i ? 'L' : 'M') + S.num(fr.x(q.x) + dx) + ' ' + S.num(fr.y(q.y))).join('');
              indivSvg += `<path${S.attrs({ d: path, fill: 'none', stroke: col, 'stroke-opacity': 0.22, 'stroke-width': Math.max(0.45, c.st.lines.data * 0.55), 'data-group': gi })}/>`;
            }
          }
          if (showErr) {
            for (const p of s.points) {
              if (p.hi <= p.lo) continue;
              const px = fr.x(p.x) + dx, yLo = fr.y(p.lo), yHi = fr.y(p.hi);
              errSvg += `<path${S.attrs({ d: `M${S.num(px - capW)} ${S.num(yHi)}H${S.num(px + capW)}M${S.num(px)} ${S.num(yHi)}V${S.num(yLo)}M${S.num(px - capW)} ${S.num(yLo)}H${S.num(px + capW)}`, fill: 'none', stroke: col, 'stroke-width': Math.max(0.75, c.st.lines.data * 0.9), 'data-group': gi })}/>`;
            }
          }
          if (s.points.length >= 2) {
            const path = s.points.map((p, i) => (i ? 'L' : 'M') + S.num(fr.x(p.x) + dx) + ' ' + S.num(fr.y(p.y))).join('');
            linesSvg += `<path${S.attrs({ d: path, fill: 'none', stroke: col, 'stroke-width': c.st.lines.data * 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': gi >= 4 ? DASHES[(gi - 3) % DASHES.length] : null, 'data-group': gi })}/>`;
          }
          s.points.forEach((p, k) => {
            const px = fr.x(p.x) + dx, py = fr.y(p.y);
            allPtsOut.push({ g: gi, k, x: px, y: py, r: mm(dForG.points.size) / 2, dx: 0 });
            ptsSvg += onePoint(d, gi, k, pt, px, py, mm(dForG.points.size) / 2, c.st);
          });
          drawnSeries.push({ name: s.name, points: s.points.map(p => ({ x: p.x, y: p.y, lo: p.lo, hi: p.hi, n: p.n })) });
        });
        if (showP) {
          for (const pm of pMarks) {
            if (!isObj(pm) || !Number.isInteger(pm.x) || pm.x < 0 || pm.x >= cats.length || !pm.label) continue;
            let topV = -Infinity;
            for (const s of series) {
              const found = s.points.find(p => p.x === pm.x);
              if (found && found.hi > topV) topV = found.hi;
            }
            if (Number.isFinite(topV)) {
              const py = Math.max(fr.plot.y - mm(0.8), fr.y(topV) - mm(2.2));
              starsSvg += S.text(fr.x(pm.x), py, str(pm.label, 20), { size: starSize, bold: true, anchor: 'middle', colour: fr.look.ink });
            }
          }
        }
        if (legSpec) {
          legendSvg = xyLegendSvg(legSpec, fr, c, (gi, lx, midY, sw) => {
            const col = colOf(gi), kg = grpMarks[gi] || {};   // the key's mark takes the group's own shape when one is set
            const mkSvg = kg.shape && kg.shape !== 'circle' && F.draw.SHAPES.includes(kg.shape)
              ? F.draw.mark(kg.shape, lx + sw / 2, midY, mm(1.7), { fill: col, stroke: darker(col), strokeWidth: 0.45, alpha: 1 })
              : `<circle${S.attrs({ cx: lx + sw / 2, cy: midY, r: mm(0.85), fill: col, stroke: darker(col), 'stroke-width': 0.45 })}/>`;
            return S.line(lx, midY, lx + sw, midY, col, c.st.lines.data * 1.5, { 'stroke-linecap': 'round' }) + mkSvg;
          }, { topOffset: showP ? F.text.capHeight(starSize) + mm(3.6) : mm(2.2) });
        }
        if (indivSvg) parts.push(['tracks', indivSvg]);
        if (errSvg) parts.push(['interval', errSvg]);
        if (linesSvg) parts.push(['fit-line', linesSvg]);
        parts.push(['points', ptsSvg]);
        if (starsSvg) parts.push(['brackets', starsSvg]);
        if (legendSvg) parts.push(['legend', legendSvg]);
        return { parts, drawn: { categories: cats, series: drawnSeries }, points: allPtsOut };
      },
    };
  }
  const PLANS = { relate, counts, survival, agreement, timecourse };

  /* An axis the person has not set: round ends that leave `clear` pt between the data and both ends. k: the ticks
     of a first drawing; len: the axis's length in pt. */
  function autoEnds(a, user, k, len, isY) {
    const step = fin(user.step) && user.step > 0 ? user.step : a.fixed ? a.fixed.step : k.step;
    if (a.fixed) return { from: fin(user.from) ? user.from : a.fixed.from, to: fin(user.to) ? user.to : a.fixed.to, step };
    // the y axis follows the one value-axis rule (core.js, F.ticks.valueAxis); the x axis of a scatter keeps its own padding
    if (isY) {
      const ax = F.ticks.valueAxis(a.lo, a.hi, { bars: !!a.zeroBase, from: user.from, to: user.to, step: user.step, max: a.max });
      if (ax && ax.to > ax.from) return { from: ax.from, to: ax.to, step: fin(user.step) && user.step > 0 ? user.step : ax.step };
    }
    let from = fin(user.from) ? user.from : k.from, to = fin(user.to) ? user.to : k.to;
    for (let turn = 0; turn < 3; turn++) {
      const pad = a.clear / Math.max(1, len) * (to - from);
      if (!fin(user.from)) {
        if (a.zeroBase && a.lo >= 0) from = 0;
        else { from = tidy(Math.floor((a.lo - pad) / step + 1e-9) * step); if (a.lo >= 0 && from < 0) from = tidy(-pad * 1.05); }
      }
      if (!fin(user.to)) { to = tidy(Math.ceil((a.hi + pad) / step - 1e-9) * step); if (fin(a.max) && to > a.max && a.hi <= a.max) to = a.max; }
    }
    return to > from ? { from, to, step } : { from: fin(user.from) ? user.from : null, to: fin(user.to) ? user.to : null, step: fin(user.step) && user.step > 0 ? user.step : null };
  }

  function make(description, data, lookIn) {
    const P = F.make.parts;
    if (!isObj(description) || !isObj(data)) return bad('bad-input');
    const d = P.merged(description), why = P.check(d);
    if (why) return bad(why);
    if (!KINDS.includes(d.graph)) return bad('unknown-graph');
    const preset = F.make.preset;
    if (!preset) return bad('no-preset');
    const plan = PLANS[d.graph](d, data, description);
    if (!plan.ok) return plan;
    const band = plan.x.type === 'band', right = plan.right || 0, bottom = plan.bottom || 0;
    const userX = isObj(description.xAxis) ? description.xAxis : {}, userY = d.yAxis;
    const xTitle = typeof d.titles.x === 'string' ? d.titles.x.trim().slice(0, 200) : str(data.xTitle);
    const dd = Object.assign({}, d, { graph: 'dots', marks: null, nudges: null, points: Object.assign({}, d.points, { outline: d.points.outline === 'darker' ? 'group' : d.points.outline }) });
    const set = a => ({ from: fin(a.from) ? a.from : null, to: fin(a.to) ? a.to : null, step: fin(a.step) && a.step > 0 ? a.step : null });
    const build = (w, hPt, ends, plotW) => {
      const fig = P.record(dd, preset, w - toMm(right), toMm(hPt), plan.n), v = F.model.validateFigure(Object.assign({}, fig, { created: P.NOW, changed: P.NOW, saved: null }));
      if (!v.ok) return bad('bad-description');
      const st = fig.style;
      Object.assign(st.ticks.y, set(ends.y), { cut: false });
      if (!band) {
        Object.assign(st.ticks.x, set(ends.x), { len: st.ticks.y.len });
        if (Number.isInteger(userX.decimals) && userX.decimals >= 0 && userX.decimals <= 6) st.ticks.x.decimals = userX.decimals;
        fig.overrides['x-labels'] = { size: d.text.tick };
      }
      fig.overrides['x-title'] = xTitle ? { text: xTitle } : { hidden: true };
      if (plotW) fig.size.plotW = plotW;
      let fr;
      try { fr = F.frame(fig, { x: band ? { type: 'band', categories: plan.x.categories } : { type: 'linear', lo: plan.x.lo, hi: plan.x.hi }, y: { type: 'linear', lo: plan.y.lo, hi: plan.y.hi }, xTitle: '', yTitle: str(data.yTitle), topSpace: plan.topSpace || 0 }, lookIn); }
      catch (e) { return bad('axis-range'); }
      if (!fr.ok) return bad(fr.reason || 'too-small');
      return { ok: true, fig, fr };
    };
    const kSize = Math.max(6, Math.round(d.text.tick * 0.8 * 10) / 10), kLine = F.text.capHeight(kSize) * 1.75;
    const keyText = isObj(d.key) && d.key.show !== false && typeof d.key.text === 'string' ? d.key.text.trim() : '';
    const H = mm(d.size.h), raw = { x: userX, y: plan.y.fixed ? autoEnds(plan.y, userY, null, 1) : userY };
    let w = d.size.w;
    if (w === null && band) {   // the width follows the number of groups, as for the other graphs with groups
      const probe = build(120, Math.max(mm(20), H - bottom), raw);
      if (!probe.ok) return probe;
      const pl = probe.fr.plot;
      let gw = mm(d.size.groupWidth);
      for (const nm of plan.x.categories) gw = Math.max(gw, F.text.width(nm, d.text.group, d.groupNames.bold) * 1.03 + mm(1.5));
      w = Math.max(20, Math.min(500, Math.round(toMm(pl.x + plan.n * gw + (mm(120) - (pl.x + pl.w))) * 100) / 100));
    } else if (w === null) w = Math.min(500, 85 + Math.round(toMm(right)));
    const kLines = keyText ? P.keyLines(keyText, kSize, mm(w) - mm(2.4)) : [];
    const keyH = kLines.length ? kLines.length * kLine + mm(1) : 0, hIn = H - bottom - keyH;
    if (hIn < mm(15)) return bad('too-small');
    let res = build(w, hIn, raw);
    if (!res.ok) return res;
    const ends = { x: band ? null : autoEnds(plan.x, userX, res.fr.xTicks, res.fr.plot.w), y: autoEnds(plan.y, userY, res.fr.yTicks, res.fr.plot.h, true) };
    res = build(w, hIn, ends);
    if (!res.ok) return res;
    if (plan.leftMin && res.fr.plot.x < plan.leftMin) {   // room at the left for the names beside the numbers at risk
      res = build(w, hIn, ends, toMm(res.fr.plot.w - (plan.leftMin - res.fr.plot.x)));
      if (!res.ok) return res;
    }
    const fr = res.fr, fig = res.fig, xt = fr.xTicks, yt = fr.yTicks;
    // nothing drawn may fall outside an axis the person set
    const e = (a, t) => a.lo < t.from - (t.to - t.from) * 1e-9 || a.hi > t.to + (t.to - t.from) * 1e-9;
    if ((!band && e(plan.x, xt)) || e(plan.y, yt)) return bad('axis-hides-data');
    const out = plan.draw(fr, { st: fig.style, colours: fig.style.colours, frameBottom: hIn });
    let body = fr.axes + out.parts.map(p => F.svg.group(p[0], p[1])).join('');
    if (['relate', 'timecourse'].includes(d.graph) && typeof P.labelsOf === 'function') {   // the graphs the figure page offers labels on
      const labels = P.labelsOf(d);
      if (typeof labels === 'string') return bad(labels);
      body += pointLabels(d, out.points, labels);
    }
    if (kLines.length) body += F.svg.group('key', kLines.map((line, i) => F.svg.text(mm(1.2), H - mm(1.2) - (kLines.length - 1 - i) * kLine, line, { size: kSize, colour: '#404040' })).join(''));
    const svg = F.svg.doc(w, d.size.h, body, { title: fig.name, desc: str(data.desc, 2000), font: fig.style.font, background: fr.look.background });
    const scale = { x: band ? null : { from: xt.from, to: xt.to, p0: fr.x(xt.from), p1: fr.x(xt.to) }, y: { from: yt.from, to: yt.to, p0: fr.y(yt.from), p1: fr.y(yt.to) } };
    return { ok: true, svg, w, h: d.size.h, points: out.points, numbers: out.drawn, drawn: out.drawn, scale, pairs: null,
      plot: { x: fr.plot.x, y: fr.plot.y, w: fr.plot.w, h: fr.plot.h }, axis: { from: yt.from, to: yt.to, step: yt.step }, xAxis: band ? null : { from: xt.from, to: xt.to, step: xt.step }, warnings: Array.isArray(plan.warnings) ? plan.warnings.slice() : [] };
  }

  F.relate = { KINDS, make, times, plans: PLANS, painter, clearOf };   // plans: graphs-power.js and graphs-checks.js add their own graphs here; painter, clearOf: the same points for them
})(typeof globalThis !== 'undefined' ? globalThis : this);

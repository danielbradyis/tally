// The share figures (job share-figure-build, 6 Dec 2026; Daniel 6 Dec liked mockup "paired A", tally/docs/jobs/share-figure-2026-12-06):
// a share of yes per holder (vial) drawn in %, as SVG strings, in the look of Tally's other figures (Inter, black axes, both axis lines).
//  paired(o) (mockup "paired B", after the evidence check of 6 Dec 2026, share-figure-evidence-2026-12-06): every holder its own faint
//    line, tied shares side by side, bold bars of the means (or medians) joined; no interval on a side
//    (figures spec row 2; Cumming and Finch 2005). Right panel (two conditions only): each holder's difference in percentage points, the
//    engine's mean difference with its 95% CI, a dashed line at 0.
//  forest(o): the paired differences of a repeated design, each pair's estimate and 95% CI, a dashed line at no difference (7 Dec 2026).
//  groups(o): each holder's share, tied shares side by side, dots of one size (the evidence check: no support for area by count); a bold mark per group from marks
//    (each { at, lo, hi }, proportions; lo and hi optional), so the mark can be changed without touching the drawing.
// No statistic is computed here: the shares and the marks come from the caller (the engine's numbers). Every name is escaped.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const INK = '#000000', LINE = '#9a9a9a', DOT = '#c4c4c4', FS = 12;
  const n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const ln = (x1, y1, x2, y2, w, o) => `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke="${(o && o.c) || INK}" stroke-width="${n1(w)}"${o && o.dash ? ' stroke-dasharray="4 3"' : ''}${o && o.cap ? ` stroke-linecap="${o.cap}"` : ''}/>`;
  const tx = (x, y, t, o) => `<text x="${n1(x)}" y="${n1(y)}" font-size="${FS}" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const dot = (x, y, r, fill) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}" stroke="${INK}" stroke-width="1"/>`;
  const ytitle = (x, y, t) => `<text transform="translate(${n1(x)} ${n1(y)}) rotate(-90)" text-anchor="middle" font-size="${FS}" fill="${INK}">${esc(t)}</text>`;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const key = v => (Math.round(v * 1e9) / 1e9).toString();
  /* the value axis: line, ticks out and their numbers, at x0 from y top to bottom */
  function yAxis(x0, Y, ticks) { return ln(x0, Y(ticks[ticks.length - 1]), x0, Y(ticks[0]), 1, { cap: 'square' }) + ticks.map(t => ln(x0 - 4, Y(t), x0, Y(t), 1) + tx(x0 - 7, Y(t) + 4, String(t).replace('-', '−'), ' text-anchor="end"')).join(''); }
  /* ticks for percentage points: a round step (5, 10, 20, 25 or 50) that covers lo to hi with 3 to 6 ticks, always 0 */
  function ppTicks(lo, hi) {
    lo = Math.min(0, lo); hi = Math.max(0, hi); if (hi - lo < 1e-9) hi = lo + 10;
    const step = [5, 10, 20, 25, 50, 100].find(s => (Math.ceil(hi / s) - Math.floor(lo / s)) <= 5) || 100, out = [];
    /* a step of room under the lowest value, so that the dashed 0 never sits on the x axis line */
    let v0 = Math.floor(lo / step) * step; if (lo - v0 < step * 0.2) v0 -= step;
    for (let v = v0; v <= Math.ceil(hi / step) * step + 1e-9; v += step) out.push(Math.round(v));
    return out;
  }
  /* a ring of the x positions of m tied dots of radius r, centred at cx */
  const row = (cx, m, gap) => Array.from({ length: m }, (_, j) => cx + (j - (m - 1) / 2) * gap);
  const svgOf = (w, h, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(w)} ${n1(h)}" font-family="Inter,Lexend,sans-serif" role="img" aria-label="${esc(label || '')}">${body}</svg>`;

  /* o: { names [k], shares [k][G] (0 to 1, holder i at place i), centre [k] (means or medians, 0 to 1), yTitle, diff: { at, lo, hi, title } | null, label }
     -> { svg, unitLines (holders joined), dots (all drawn), diffDots } */
  function paired(o) {
    const k = o.names.length, G = o.shares[0].length, PH = 220, T0 = 12, yb = T0 + PH, L0 = 62, PW = k === 2 ? 200 : 90 * k, Y = v => yb - PH * v / 100;
    const X = i => L0 + PW * (i + 0.5) / k;
    /* every holder its own faint line; tied shares side by side, ordered by the holder's share in the next (or last) condition so lines cross least */
    const pos = o.shares.map((col, i) => { const at = new Map(), out = new Array(G), other = o.shares[i + 1 < k ? i + 1 : i - 1] || col;
      col.forEach((v, h) => { const kk = key(v); if (!at.has(kk)) at.set(kk, []); at.get(kk).push(h); });
      const gap = Math.min(10, (PW / k) * 0.85 / Math.max(...[...at.values()].map(q => q.length)));
      for (const hs of at.values()) { hs.sort((x, y) => other[x] - other[y] || x - y); row(X(i), hs.length, gap).forEach((x, j) => { out[hs[j]] = x; }); }
      return out; });
    let s = '', drawn = 0;
    for (let h = 0; h < G; h++) for (let i = 0; i + 1 < k; i++) { s += ln(pos[i][h], Y(100 * o.shares[i][h]), pos[i + 1][h], Y(100 * o.shares[i + 1][h]), 1, { c: '#c8c8c8' }).replace('<line', '<line data-unit="1"'); if (!i) drawn++; }
    for (let i = 0; i < k; i++) for (let h = 0; h < G; h++) s += `<circle cx="${n1(pos[i][h])}" cy="${n1(Y(100 * o.shares[i][h]))}" r="4" fill="${LINE}" data-dot="1"/>`;
    /* the bold bars of the means (or medians), joined */
    const hw = (PW / k) * 0.32;
    for (let i = 0; i < k; i++) if (fin(o.centre[i])) {
      s += ln(X(i) - hw, Y(100 * o.centre[i]), X(i) + hw, Y(100 * o.centre[i]), 3).replace('<line', '<line data-centre="1"');
      if (i + 1 < k && fin(o.centre[i + 1])) s += ln(X(i) + hw, Y(100 * o.centre[i]), X(i + 1) - hw, Y(100 * o.centre[i + 1]), 2);
    }
    /* the axes: both lines, the conditions under the x axis */
    s += yAxis(L0, Y, [0, 25, 50, 75, 100]) + ln(L0, yb, L0 + PW, yb, 1, { cap: 'square' });
    o.names.forEach((nm, i) => { s += tx(X(i), yb + 18, cut(nm, 14), ' text-anchor="middle"'); });
    s += ytitle(16, T0 + PH / 2, o.yTitle);
    let W = L0 + PW + 12, dots = 0;
    if (o.diff && k === 2) {
      const d = o.shares[1].map((v, i) => 100 * (v - o.shares[0][i])), e = o.diff, all = d.concat([e.at, e.lo, e.hi].filter(fin).map(v => 100 * v));
      const ticks = ppTicks(Math.min(...all), Math.max(...all)), lo = ticks[0], hi = ticks[ticks.length - 1], D = v => yb - PH * (v - lo) / (hi - lo);
      const L1 = L0 + PW + 92, PW2 = 150, xd = L1 + PW2 * 0.32, xm = L1 + PW2 * 0.75;
      s += ln(L1, D(0), L1 + PW2, D(0), 1, { c: '#555555', dash: true });
      const at = new Map(); d.forEach(v => at.set(key(v), (at.get(key(v)) || 0) + 1));
      for (const [v, c] of at) row(xd, c, 10).forEach(x => { s += `<circle cx="${n1(x)}" cy="${n1(D(Number(v)))}" r="4" fill="${LINE}" data-diff="1"/>`; dots++; });
      if (fin(e.lo) && fin(e.hi)) s += ln(xm, D(100 * e.lo), xm, D(100 * e.hi), 1.5) + ln(xm - 6, D(100 * e.lo), xm + 6, D(100 * e.lo), 1.5) + ln(xm - 6, D(100 * e.hi), xm + 6, D(100 * e.hi), 1.5);
      if (fin(e.at)) s += ln(xm - 13, D(100 * e.at), xm + 13, D(100 * e.at), 3);
      s += yAxis(L1, D, ticks) + ln(L1, yb, L1 + PW2, yb, 1, { cap: 'square' }) + ytitle(L1 - 44, T0 + PH / 2, e.title);
      W = L1 + PW2 + 10;
    }
    return { svg: svgOf(W, yb + 30, s, o.label), unitLines: drawn, dots: G * k, diffDots: dots };
  }

  /* o: { groups: [{ name, holders: [{ share (0 to 1) }] }], marks: [{ at, lo, hi }] (proportions; null for none), yTitle, label }
     -> { svg, dots: [count per group], marks: [the drawn mark's value in %] } */
  function groups(o) {
    const gs = o.groups, PH = 220, T0 = 12, yb = T0 + PH, L0 = 62, GW = 130, PW = GW * gs.length, Y = v => yb - PH * v / 100;
    const rMax = 4.5, room = GW * 0.85, perRow = Math.max(1, Math.floor(room / (2 * rMax + 1)));
    let s = ''; const dots = [], marks = [];
    gs.forEach((g, i) => {
      const cx = L0 + GW * (i + 0.5), at = new Map();
      g.holders.forEach(h => { const kk = key(h.share); if (!at.has(kk)) at.set(kk, []); at.get(kk).push(h); });
      let c = 0;
      /* tied shares side by side, the gap shrunk to keep them in the column; more than a row holds wrap into rows about the value, kept inside the plot (code review, 6 Dec 2026) */
      for (const [v, hs] of at) {
        const m = hs.length, nRows = Math.ceil(m / perRow), dy = 2 * rMax + 1, y0 = Y(100 * Number(v));
        const off = q => (q - (nRows - 1) / 2) * dy; const lo = y0 + off(0), hi = y0 + off(nRows - 1), shift = hi > yb ? yb - hi : lo < T0 ? T0 - lo : 0;
        for (let q = 0; q < nRows; q++) { const inRow = Math.min(perRow, m - q * perRow);
          row(cx, inRow, Math.min(2 * rMax + 2, room / inRow)).forEach(x => { s += dot(x, y0 + off(q) + shift, rMax, DOT); c++; }); }
      }
      dots.push(c);
      const m = o.marks && o.marks[i];
      if (m && fin(m.at)) {
        if (fin(m.lo) && fin(m.hi)) { const xb = cx + GW * 0.36; s += ln(xb, Y(100 * m.lo), xb, Y(100 * m.hi), 1.5) + ln(xb - 5, Y(100 * m.lo), xb + 5, Y(100 * m.lo), 1.5) + ln(xb - 5, Y(100 * m.hi), xb + 5, Y(100 * m.hi), 1.5); }
        s += ln(cx - GW * 0.32, Y(100 * m.at), cx + GW * 0.32, Y(100 * m.at), 3) .replace('<line', '<line data-mark="1"'); marks.push(100 * m.at);
      } else marks.push(null);
      s += tx(cx, yb + 18, cut(g.name, 16), ' text-anchor="middle"');
    });
    s += yAxis(L0, Y, [0, 25, 50, 75, 100]) + ln(L0, yb, L0 + PW, yb, 1, { cap: 'square' }) + ytitle(16, T0 + PH / 2, o.yTitle);
    return { svg: svgOf(L0 + PW + 12, yb + 30, s, o.label), dots, marks };
  }

  /* ticks for any unit: a 1, 2 or 5 times a power of ten step, 3 to 6 ticks, covering lo to hi and always the reference */
  function niceTicks(lo, hi, ref) {
    lo = Math.min(lo, ref); hi = Math.max(hi, ref); if (hi - lo < 1e-12) { lo = ref - 1; hi = ref + 1; }
    const raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(m => m * mag).find(v => v >= raw - 1e-12);
    const out = []; let v0 = Math.floor(lo / step + 1e-9) * step; if (lo - v0 < step * 0.2) v0 -= step;   /* room under the lowest value, so the dashed line never sits on the x axis */
    for (let v = v0; v <= Math.ceil(hi / step - 1e-9) * step + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
    const dp = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); return out.map(v => Number(v.toFixed(dp)));
  }
  function logTicks(lo, hi) {
    const seq = []; for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)) + 1; e++) [1, 2, 5].forEach(m => seq.push(Number((m * Math.pow(10, e)).toPrecision(3))));
    const first = seq.reduce((a, v, k) => (v <= lo * 0.999 ? k : a), 0), last = seq.findIndex(v => v >= hi * 1.001);
    return seq.slice(first, (last < 0 ? seq.length - 1 : last) + 1);
  }
  /* o: { items: [{ label, at, lo, hi }] (lo and hi optional), ref (0, or 1 for ratios), yTitle, label }
     The paired differences of a repeated design (Daniel, 7 Dec 2026): each pair's estimate as a bold mark with its 95% CI bracket, a dashed line at no difference,
     the numbers the table lists; nothing is computed here. -> { svg, marks (drawn estimates) } */
  function forest(o) {
    const k = o.items.length, PH = 220, T0 = 12, yb = T0 + PH, L0 = 62, GW = Math.max(96, 6.4 * Math.max(...o.items.map(q => Math.max(...[].concat(q.label).map(t => String(t).length)))) + 14), PW = GW * k, ref = fin(o.ref) ? o.ref : 0;
    const all = [ref]; o.items.forEach(q => [q.at, q.lo, q.hi].forEach(v => { if (fin(v)) all.push(v); }));
    /* ratios (ref 1, o.log): a log axis, so a ratio of 2 and one of 1/2 lie the same distance from 1; ticks at 1, 2 and 5 times a power of ten */
    const log = o.log === true && all.every(v => v > 0);
    const ticks = log ? logTicks(Math.min(...all), Math.max(...all)) : niceTicks(Math.min(...all), Math.max(...all), ref), lo = ticks[0], hi = ticks[ticks.length - 1];
    const Y = log ? v => yb - PH * (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) : v => yb - PH * (v - lo) / (hi - lo);
    let s = ln(L0, Y(ref), L0 + PW, Y(ref), 1, { c: '#555555', dash: true }), marks = 0;
    o.items.forEach((q, i) => { const x = L0 + GW * (i + 0.5);
      if (fin(q.lo) && fin(q.hi)) s += ln(x, Y(q.lo), x, Y(q.hi), 1.5) + ln(x - 6, Y(q.lo), x + 6, Y(q.lo), 1.5) + ln(x - 6, Y(q.hi), x + 6, Y(q.hi), 1.5);
      if (fin(q.at)) { s += ln(x - 13, Y(q.at), x + 13, Y(q.at), 3).replace('<line', '<line data-mark="1"'); marks++; }
      [].concat(q.label).forEach((t, j) => { s += tx(x, yb + 18 + 15 * j, cut(t, 26), ' text-anchor="middle"'); }); });
    s += yAxis(L0, Y, ticks) + ln(L0, yb, L0 + PW, yb, 1, { cap: 'square' }) + ytitle(16, T0 + PH / 2, o.yTitle);
    return { svg: svgOf(L0 + PW + 12, yb + 46, s, o.label), marks };
  }

  root.TallyShareFigure = Object.freeze({ paired, groups, forest });
  if (typeof module === 'object' && module.exports) module.exports = root.TallyShareFigure;
})(typeof window !== 'undefined' ? window : globalThis);

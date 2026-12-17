/* Tally figures, two more graphs for the figure editor (Oscail Office; editor revision, 19 November 2026).
   Load after graphs.js. Both follow the rules of graphs.js: codes, no words (any word drawn is handed in by the
   caller), every text escaped by core.js, every number checked before drawing.
   - hist: one histogram for each group, one above the other on a shared x axis, so the groups can be compared.
     Bins: NumPy's "auto" rule on all the values together (the narrower of Sturges and Freedman-Diaconis), never
     narrower than 1 for whole numbers ("Which graph when", Histogram). Bars start at zero, as counts must.
   - pie: one slice for each part of a whole (one value for each group, none below zero), clockwise from the top in
     the order of the data, each slice named beside it with its share.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const G = F.graphs;
  if (!G || !G.parts) throw new Error('figure: graphs.js must be loaded before graphs-extra.js');
  const mm = v => F.units.mmToPt(v), bad = reason => ({ ok: false, reason });
  const MAX_BINS = 40, MIN_HIST = 2, MAX_SLICES = 12;
  const tint = hex => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * 0.3 + 255 * 0.7).toString(16).padStart(2, '0')).join('');
  const copy = o => JSON.parse(JSON.stringify(o));

  /* Bin edges shared by every group. Returns { lo, width, count }. */
  function bins(all) {
    const n = all.length, sorted = all.slice().sort((a, b) => a - b), lo = sorted[0], hi = sorted[n - 1];
    const q = p => { const t = (n - 1) * p, i = Math.floor(t); return sorted[i] + (sorted[Math.min(n - 1, i + 1)] - sorted[i]) * (t - i); };
    const span = hi - lo;
    if (!(span > 0)) return { lo: lo - 0.5, width: 1, count: 1 };
    const iqr = q(0.75) - q(0.25), fd = iqr > 0 ? 2 * iqr / Math.cbrt(n) : Infinity, sturges = span / (Math.log2(n) + 1);
    let width = Math.min(fd, sturges);
    if (all.every(Number.isInteger)) width = Math.max(1, Math.round(width));
    else { const mag = Math.pow(10, Math.floor(Math.log10(width))), k = width / mag; width = (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * mag; }   // a round width, so the bars meet the axis numbers
    let start = Math.floor(lo / width + 1e-9) * width, count = Math.max(1, Math.ceil((hi - start) / width - 1e-9));
    if (start + count * width <= hi) count++;                    // the largest value falls inside the last bar
    if (count > MAX_BINS) { width = span / MAX_BINS; start = lo; count = MAX_BINS; }
    return { lo: start, width, count };
  }

  /* fig: the figure record (size in mm, style); data: { groups: [{ name, values }], yTitle (the measurement) };
     words: { count } (the title of the count axis, from the caller). */
  function hist(fig, data, lookIn, words) {
    const read = G.readGroups(data);
    if (!read.ok) return read;
    const groups = read.groups;
    if (groups.some(g => g.values.length < MIN_HIST)) return bad('too-few-values');
    const all = [];
    for (const g of groups) for (const v of g.values) all.push(v);
    const b = bins(all), S = F.svg, st = fig.style;
    const counts = groups.map(g => { const c = new Array(b.count).fill(0); for (const v of g.values) c[Math.min(b.count - 1, Math.max(0, Math.floor((v - b.lo) / b.width + 1e-9)))]++; return c; });
    let peak = 1;
    for (const c of counts) for (const v of c) if (v > peak) peak = v;
    const title = String((words && words.count) || ''), tSize = st.sizes.axis;
    const strip = title ? F.text.ascent(tSize) + F.text.descent(tSize) + mm(1.8) : 0;
    // the count axis: whole numbers, two to four of them, with room above the tallest bar for the group's name
    const raw = peak * 1.3 / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), yStep = Math.max(1, (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 5 ? 5 : 10) * mag), yTop = Math.ceil(peak * 1.3 / yStep) * yStep;
    const panel = (hMm, last) => {
      const f = copy(fig);
      f.size = { w: fig.size.w - strip / mm(1), h: hMm, plotW: null, plotH: null };
      Object.assign(f.style.ticks.y, { from: 0, to: yTop, step: yStep, cut: null, offset: 0 });
      Object.assign(f.style.ticks.x, { from: null, to: null, step: null, len: st.ticks.y.len });
      f.overrides = Object.assign({}, f.overrides, { 'y-title': { hidden: true }, 'x-labels': last ? { size: st.sizes.tick } : { hidden: true }, 'x-axis': last ? {} : { hidden: true }, 'x-title': last && data.yTitle ? { text: String(data.yTitle).slice(0, 200) } : { hidden: true } });
      let fr;
      try { fr = F.frame(f, { x: { type: 'linear', lo: b.lo, hi: b.lo + b.count * b.width }, y: { type: 'linear', lo: 0, hi: yTop }, xTitle: '', yTitle: '', topSpace: mm(1.5) }, lookIn); }
      catch (e) { return bad('axis-range'); }
      return fr;
    };
    // every panel's plot is the same height: the last panel is taller by the room its numbers and title take
    const H = fig.size.h, G0 = groups.length, pA = panel(H, true), pB = panel(H, false);
    if (!pA.ok) return pA; if (!pB.ok) return pB;
    const extra = (pB.plot.h - pA.plot.h) / mm(1), hp = (H - extra) / G0;
    if (hp < 12) return bad('too-small');
    let body = '', y0 = 0, frLast = null;
    const nSize = (fig.overrides['x-labels'] && fig.overrides['x-labels'].size) || st.sizes.tick, bold = !!(fig.overrides['x-labels'] && fig.overrides['x-labels'].bold);
    for (let i = 0; i < G0; i++) {
      const last = i === G0 - 1, fr = panel(last ? hp + extra : hp, last);
      if (!fr.ok) return fr;
      const c = st.colours[i % st.colours.length], base = fr.y(0);
      let bars = '';
      counts[i].forEach((n, k) => {
        if (!n) return;
        const x1 = fr.x(b.lo + k * b.width), x2 = fr.x(b.lo + (k + 1) * b.width), y = fr.y(n);
        bars += `<rect${S.attrs({ x: x1, y, width: x2 - x1, height: base - y, fill: tint(c), stroke: c, 'stroke-width': 0.75 })}/>`;
      });
      const name = S.text(fr.plot.x + fr.plot.w, fr.plot.y + F.text.capHeight(nSize), groups[i].name, { size: nSize, anchor: 'end', bold });
      const baseLine = last ? '' : S.line(fr.plot.x, base, fr.plot.x + fr.plot.w, base, fr.look.ink, st.lines.axis, { 'stroke-linecap': 'square' });   // the upper panels: a plain base line, numbers only under the last
      body += `<g${S.attrs({ transform: `translate(${S.num(strip)} ${S.num(mm(y0))})`, 'data-group': i })}>${S.group('bars', bars)}${fr.axes}${baseLine}${S.group('group-name', name)}</g>`;
      y0 += last ? hp + extra : hp; frLast = fr;
    }
    if (title) body += S.group('y-title', S.text(F.text.ascent(tSize) + mm(0.6), mm(H - extra) / 2, title, { size: tSize, anchor: 'middle', rotate: -90 }));
    const svg = S.doc(fig.size.w, H, body, { title: fig.name, desc: read.titles.desc, font: st.font, background: frLast.look.background });
    return { ok: true, svg, numbers: groups.map((g, i) => ({ n: g.values.length, counts: counts[i] })), bins: b, layout: [], frame: frLast, warnings: [] };
  }

  /* fig: the record (size.h in mm sets the circle; the width is worked out and returned as `w` in mm);
     data: { groups: [{ name, values: [one value] }] }. */
  function pie(fig, data, lookIn) {
    const read = G.readGroups(data);
    if (!read.ok) return read;
    const parts = read.groups;
    if (parts.length < 2 || parts.length > MAX_SLICES) return bad('not-parts');
    if (parts.some(g => g.values.length !== 1 || !(g.values[0] >= 0))) return bad('not-parts');
    let sum = 0;
    for (const g of parts) sum += g.values[0];
    if (!(sum > 0) || !Number.isFinite(sum)) return bad('not-parts');
    const S = F.svg, st = fig.style, size = (fig.overrides['x-labels'] && fig.overrides['x-labels'].size) || st.sizes.tick, bold = !!(fig.overrides['x-labels'] && fig.overrides['x-labels'].bold);
    const H = mm(fig.size.h), m = mm(2), lineH = F.text.capHeight(size) * 1.9;
    const R = Math.max(mm(6), Math.min(mm(24), (H - 2 * m) / 2 - lineH));
    const share = parts.map(g => g.values[0] / sum);
    const pct = s => { const p = s * 100; return (p > 0 && p < 0.5 ? '< 1' : String(Math.round(p))) + '%'; };
    const labels = parts.map((g, i) => ({ name: g.name, pct: pct(share[i]), w: F.text.width(g.name + ' ', size, bold) * 1.03 + F.text.width(pct(share[i]), size) * 1.03 }));
    let a = -Math.PI / 2;
    const slices = share.map((s, i) => { const a1 = a, a2 = a + s * 2 * Math.PI; a = a2; return { a1, a2, mid: (a1 + a2) / 2, i }; });
    // names stand left or right of the circle, level with their slice; names that would meet are moved apart
    const gap = mm(3.5), sideW = side => Math.max(0, ...slices.filter(s => (Math.cos(s.mid) >= 0) === side).map(s => labels[s.i].w));
    const wL = sideW(false), wR = sideW(true), cx = m + (wL ? wL + gap : 0) + R, cy = H / 2, W = cx + R + (wR ? gap + wR : 0) + m;
    const place = side => {
      const list = slices.filter(s => share[s.i] > 0 && (Math.cos(s.mid) >= 0) === side).map(s => ({ s, y: cy + Math.sin(s.mid) * (R + mm(1)) })).sort((p, q) => p.y - q.y);
      for (let k = 1; k < list.length; k++) if (list[k].y - list[k - 1].y < lineH) list[k].y = list[k - 1].y + lineH;
      const over = list.length ? list[list.length - 1].y - (H - m - lineH / 2) : 0;
      if (over > 0) { for (const p of list) p.y -= over; for (let k = list.length - 2; k >= 0; k--) if (list[k + 1].y - list[k].y < lineH) list[k].y = list[k + 1].y - lineH; }
      return list;
    };
    let wedges = '', names = '', leads = '';
    const bg = (lookIn && lookIn.background) || '#ffffff', ink = (lookIn && lookIn.ink) || '#000000';
    slices.forEach(s => {
      if (!(share[s.i] > 0)) return;
      const c = st.colours[s.i % st.colours.length];
      if (share[s.i] > 1 - 1e-12) { wedges += S.circle(cx, cy, R, { fill: c }); return; }
      const p1 = [cx + R * Math.cos(s.a1), cy + R * Math.sin(s.a1)], p2 = [cx + R * Math.cos(s.a2), cy + R * Math.sin(s.a2)];
      wedges += `<path${S.attrs({ d: `M${S.num(cx)} ${S.num(cy)}L${S.num(p1[0])} ${S.num(p1[1])}A${S.num(R)} ${S.num(R)} 0 ${s.a2 - s.a1 > Math.PI ? 1 : 0} 1 ${S.num(p2[0])} ${S.num(p2[1])}Z`, fill: c, stroke: bg, 'stroke-width': 0.75, 'stroke-linejoin': 'round' })}/>`;
    });
    for (const side of [false, true]) for (const p of place(side)) {
      const s = p.s, L = labels[s.i], ex = cx + Math.cos(s.mid) * R, ey = cy + Math.sin(s.mid) * R, tx = side ? cx + R + gap : cx - R - gap;
      leads += `<path${S.attrs({ d: `M${S.num(ex)} ${S.num(ey)}L${S.num(tx + (side ? -mm(0.8) : mm(0.8)))} ${S.num(p.y)}`, fill: 'none', stroke: ink, 'stroke-width': 0.5 })}/>`;
      const x = side ? tx : tx - L.w, y = p.y + F.text.capHeight(size) / 2;
      names += S.text(x, y, L.name, { size, anchor: 'start', bold }) + S.text(x + L.w, y, L.pct, { size, anchor: 'end' });
    }
    const w = Math.round(W / mm(1) * 100) / 100;
    const svg = S.doc(w, fig.size.h, S.group('slices', wedges) + S.group('leaders', leads) + S.group('slice-names', names), { title: fig.name, desc: read.titles.desc, font: st.font, background: bg });
    return { ok: true, svg, w, numbers: parts.map((g, i) => ({ value: g.values[0], share: share[i] })), layout: [], warnings: [] };
  }

  G.hist = hist;
  G.pie = pie;
  G.histBins = bins;
})(typeof globalThis !== 'undefined' ? globalThis : this);

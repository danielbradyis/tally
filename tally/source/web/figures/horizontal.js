/* Tally figures, the groups drawn side-on: horizontal (Part A, 4 Dec 2026).
   Daniel, 4 Dec 2026: "switch orientation where appropriate". description.orientation = 'horizontal' turns a graph of
   groups so the groups run down the page and the values run along it (dots, box, violin, bar with dots, bar). The
   graph itself (points, box, violin, bars, interval, P brackets) is drawn by F.make as always, upright, at the size that
   gives the plot the right length and breadth; its plot is then turned a quarter turn clockwise, so a larger value is
   further right and the first group is at the top, and the axes, numbers, group names and titles are drawn again here
   so every word stays upright. P values go to the right of their brackets. F.make hands a description with
   orientation 'horizontal' to F.horizontal (this file). Load after figure.js.
   Not for pairs, joined dots, differences, histograms, pies, graphs of two measures, or a broken axis: they are refused
   ('horizontal-not-for-graph'); the figure page does not offer the switch for them. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const GRAPHS = ['dots', 'box', 'violin', 'bardots', 'bar'];
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const mm = v => F.units.mmToPt(v), toMm = pt => pt / F.units.mmToPt(1);
  const bad = reason => ({ ok: false, reason });
  const places = v => { for (let k = 0; k <= 6; k++) if (Math.abs(Math.round(v * 10 ** k) - v * 10 ** k) < 1e-9 * 10 ** k) return k; return 6; };
  const GROUPS_OUT = ['y-axis', 'y-labels', 'y-title', 'x-axis', 'x-labels', 'x-title', 'key', 'legend'];   // drawn again here, or not wanted
  const WIDTH = 89;   // mm: one column, the width a horizontal figure is drawn to unless the description names one

  /* can this description be drawn side-on? (the figure page asks, to show or hide its switch) */
  function allowed(d) {
    if (!isObj(d)) return false;
    const g = d.graph === undefined ? 'dots' : d.graph;
    if (!GRAPHS.includes(g) || (g === 'dots' && d.unitLines === true)) return false;
    return !(isObj(d.yBreak) && d.yBreak.on === true);
  }
  const attrsOf = s => { const o = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) o[m[1]] = m[2]; return o; };

  function horizontal(description, data, lookIn) {
    if (!allowed(description)) return bad('horizontal-not-for-graph');
    if (!isObj(data) || !Array.isArray(data.groups)) return bad('bad-input');
    const d = F.make.parts.merged(description), n = data.groups.length, S = F.svg, T = F.text;
    if (n < 1) return bad('no-data');
    const bold = d.groupNames.bold !== false, tickSz = d.text.tick, grpSz = d.text.group, titSz = d.text.title;
    const yT = typeof description.titles === 'object' && description.titles && typeof description.titles.y === 'string' ? description.titles.y : (data.yTitle || '');
    const xT = typeof description.titles === 'object' && description.titles && typeof description.titles.x === 'string' ? description.titles.x : (typeof data.xTitle === 'string' ? data.xTitle : '');
    const clean = s => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
    const yTitle = clean(yT), xTitle = clean(xT), ink = '#000000';
    const names = data.groups.map(g => clean(g.name));
    // margins (pt): names and the group title on the left, numbers and the value title under the plot
    const lw = d.lines.axis, tick = mm(1.2), band = Math.max(titSz, 6) * 1.25;
    const widest = Math.max(0, ...names.map(s => T.width(s, grpSz, bold) * 1.03));
    const Ml = mm(0.8) + (xTitle ? band + mm(0.6) : 0) + widest + tick + 4, Mt = mm(0.8);
    const Mb = tick + 3 + tickSz * 0.9 + (yTitle ? 3 + band : 0) + mm(0.8);
    const slot = mm(d.size.groupWidth), off = Math.max(0, mm(fin(d.yAxis.offset) ? d.yAxis.offset : 0));
    const hSet = isObj(description.size) && fin(description.size.h);
    const C = hSet ? Math.max(mm(15), mm(d.size.h) - Mt - Mb) : n * slot + off;   // the breadth of the plot (pt): where the groups stand
    const Wt = mm(isObj(description.size) && fin(description.size.w) ? description.size.w : WIDTH);
    const vdata = Object.assign({}, data, { xTitle: '', yTitle: '' });
    const vdesc = (wv, hv) => Object.assign({}, description, { orientation: undefined, key: { show: false, text: null }, legend: { show: false }, yBreak: null,
      titles: Object.assign({}, description.titles, { y: '', x: '' }), brackets: Object.assign({}, description.brackets, { tier: 5 }), size: Object.assign({}, description.size, { w: toMm(wv), h: toMm(hv) }) });
    // draw upright until the plot is C wide and Lv long (Lv: what is left of the width after the margins and the room for the P values)
    let Mr = mm(2.5), Lv = Math.max(mm(30), Wt - Ml - Mr - mm(12)), wv = C + mm(40), hv = Lv + mm(20), r = null;
    for (let k = 0; k < 5; k++) {
      r = F.make(vdesc(wv, hv), vdata, lookIn);
      if (!r.ok || !r.plot) return r.ok ? bad('horizontal-not-for-graph') : r;
      const ps = [...r.svg.matchAll(/<g data-el="pairs">([\s\S]*?)<\/g>/g)].flatMap(m => [...m[1].matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map(t => t[1].replace(/<[^>]+>/g, '')));
      const pw = ps.length ? Math.max(...ps.map(s => T.width(s, d.text.p) * 1.05)) + mm(1.2) : 0;
      Mr = Math.max(mm(2.5), r.plot.y + pw);
      const L2 = Math.max(mm(30), Wt - Ml - Mr);
      const dw = C - r.plot.w, dh = L2 - r.plot.h;
      if (Math.abs(dw) < 0.05 && Math.abs(dh) < 0.05) { Lv = L2; break; }
      wv += dw; hv += dh; Lv = L2;
    }
    const s = r.svg, X0 = Ml, Y0 = Mt, px = r.plot.x, py = r.plot.y, ph = r.plot.h;
    const e = X0 + py + ph, f = Y0 - px;   // x' = e - y; y' = x + f
    const to = (x, y) => [e - y, x + f];
    // what the upright drawing knew: group centres, tick length, and its P texts
    const lab = /<g data-el="x-labels">([\s\S]*?)<\/g>/.exec(s), cx = lab ? [...lab[1].matchAll(/<text x="([\d.-]+)"/g)].map(m => +m[1]) : [];
    const centres = cx.length === n ? cx : data.groups.map((g, i) => px + off + (i + 0.5) * ((r.plot.w - off) / n));
    // the upright body: all but the axes, numbers and titles, turned; every <text> left in it is set down again upright
    let body = s.slice(s.indexOf('/>', s.indexOf('<rect')) + 2, s.lastIndexOf('</svg>'));
    for (const id of GROUPS_OUT) body = body.replace(new RegExp('<g data-el="' + id + '">[\\s\\S]*?</g>', 'g'), '');
    let words = '';
    body = body.replace(/<text([^>]*)>([\s\S]*?)<\/text>/g, (m, a, inner) => {
      const o = attrsOf(a), size = +o['font-size'] || tickSz, [nx, ny] = to(+o.x, +o.y);
      const t = Object.assign({}, o, { x: nx, y: ny + T.capHeight(size) / 2 }); delete t.transform;
      if (t['text-anchor'] === 'middle' || !t['text-anchor']) delete t['text-anchor']; else if (t['text-anchor'] === 'end') t['text-anchor'] = 'end';
      words += `<text${S.attrs(t)}>${inner}</text>`;
      return '';
    });
    const yAx = d.yAxis, ax = r.axis || { from: 0, to: 1, step: 0.2 }, dec = Math.max(places(ax.step), Number.isInteger(yAx.decimals) ? yAx.decimals : 0);
    const xAt = v => X0 + (v - ax.from) / (ax.to - ax.from) * Lv, base = Y0 + C;
    let lines = S.line(X0, Y0, X0, base, ink, lw, { 'stroke-linecap': 'square' }) + S.line(X0, base, X0 + Lv, base, ink, lw, { 'stroke-linecap': 'square' }), nums = '';
    for (let k = 0; ax.from + k * ax.step <= ax.to + ax.step * 1e-9 && k < 200; k++) {
      const v = Number((ax.from + k * ax.step).toPrecision(12));
      lines += S.line(xAt(v), base, xAt(v), base + tick, ink, lw);
      nums += S.text(xAt(v), base + tick + 2 + T.capHeight(tickSz), F.ticks.format(v, dec), { size: tickSz, anchor: 'middle' });
    }
    let nm = '';
    names.forEach((t, i) => { nm += S.text(X0 - tick - 2, centres[i] + f + T.capHeight(grpSz, bold) / 2, t, { size: grpSz, anchor: 'end', bold }); });
    let titles = '';
    if (yTitle) titles += S.group('y-title', S.text(X0 + Lv / 2, base + tick + 2 + T.capHeight(tickSz) + 3 + T.capHeight(titSz, true) + (band - T.capHeight(titSz, true)) / 2, yTitle, { size: titSz, anchor: 'middle', bold: true }));
    if (xTitle) { const tx = mm(0.8) + T.capHeight(titSz, true) + (band - T.capHeight(titSz, true)) / 2; titles += S.group('x-title', S.text(tx, Y0 + C / 2, xTitle, { size: titSz, anchor: 'middle', bold: true, rotate: -90 })); }
    const W = Ml + Lv + Mr, H = Mt + C + Mb;
    const wMm = Math.round(toMm(W) * 100) / 100, hMm = Math.round(toMm(H) * 100) / 100;
    const out = S.doc(wMm, hMm, `<g transform="matrix(0 1 -1 0 ${S.num(e)} ${S.num(f)})">${body}</g>` + S.group('y-axis', lines) + S.group('x-labels', nm) + S.group('y-labels', nums) + titles + S.group('figure-words', words),
      { title: r.fig ? r.fig.name : '', desc: data.desc || '', font: F.make.preset && F.make.preset.font && typeof F.make.preset.font.family === 'string' ? F.make.preset.font.family : undefined });
    const points = (r.points || []).map(p => { const [x, y] = to(p.x, p.y); return Object.assign({}, p, { x, y }); });
    return Object.assign({}, r, { ok: true, svg: out, w: wMm, h: hMm, points, plot: { x: X0, y: Y0, w: Lv, h: C }, yTitle: yTitle ? { size: titSz, lines: 1 } : null, orientation: 'horizontal' });
  }
  F.horizontal = horizontal;
  F.horizontal.allowed = allowed;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* Tally figures, the graphs of section 7.2 (Oscail Office), block F3.
   Specification: tally/docs/design/2026-11-12 Figures (specification).md, section 7.2 (graph ids), 7.1 (the figure
   record), TF-D-5 (every number drawn comes from stats.js), TF-C-3 (intervals are 95%).
   Each graph is a function (figure record, data, look) -> { ok, svg, numbers, layout, frame, warnings } or
   { ok: false, reason }. Reasons and warnings are codes, worded by the screen (block F4) through tr(); no visible
   word is made here. Data: { groups: [{ name, values: [numbers] }], yTitle, xTitle, desc }. Every text is escaped by
   core.js; every number is checked here before anything is drawn (AGENTS.md rule 6).
   Built in F3 so far: `dots` (every point with a summary), `box` (box with dots) and `violin` (violin with dots). The rest: NOTES-F3.md.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};

  const MAX_VALUES = 200000;    // values in one figure; above this the figure is refused, not slowed (review F3: 1,000,000 froze for a minute)
  const MAX_POINTS = 20000;     // points drawn in one figure; above this an even pick by rank is drawn (SVG stays under about 3 MB)
  const MAX_GROUPS = 100;       // as model.js
  const MAX_TEXT = 500, MAX_NAME = 200;
  const WHISKER = 1.5;          // Tukey (1977) box: whiskers reach the furthest value within 1.5 IQR of the box

  function stats() {
    const S = root.Stats;
    if (!S || typeof S.describe !== 'function') throw new Error('figure: stats.js must be loaded before graphs.js');
    return S;
  }

  /* Checks the data of any group graph. Returns { ok, groups, total, titles } or { ok: false, reason }. */
  function readGroups(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.groups)) return { ok: false, reason: 'bad-input' };
    if (!data.groups.length) return { ok: false, reason: 'no-data' };
    if (data.groups.length > MAX_GROUPS) return { ok: false, reason: 'too-many-groups' };
    for (const k of ['yTitle', 'xTitle', 'desc']) {
      const t = data[k];
      if (t !== undefined && t !== null && (typeof t !== 'string' || t.length > MAX_TEXT)) return { ok: false, reason: 'bad-input' };
    }
    let total = 0;
    const groups = [];
    for (const g of data.groups) {
      if (!g || typeof g !== 'object' || typeof g.name !== 'string' || g.name.length > MAX_NAME || !Array.isArray(g.values)) return { ok: false, reason: 'bad-input' };
      total += g.values.length;
      if (total > MAX_VALUES) return { ok: false, reason: 'too-many-values' };
      for (const v of g.values) if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, reason: 'not-finite' };
      groups.push({ name: g.name, values: g.values });
    }
    if (!total) return { ok: false, reason: 'no-data' };
    // Summaries always use every value; only the drawn points are thinned, by an even pick of ranks that keeps the
    // smallest and largest value of each group, so the spread and the extremes stay visible.
    const thinned = total > MAX_POINTS;
    for (const g of groups) {
      const n = g.values.length, keep = thinned ? Math.max(Math.min(n, 2), Math.floor(n * MAX_POINTS / total)) : n;
      if (keep >= n) { g.shown = g.values; continue; }
      const sorted = Float64Array.from(g.values).sort(), shown = [];
      for (let k = 0; k < keep; k++) shown.push(sorted[Math.round(k * (n - 1) / (keep - 1))]);
      g.shown = shown;
    }
    return { ok: true, groups, total, thinned, titles: { y: data.yTitle || '', x: data.xTitle || '', desc: data.desc || '' } };
  }

  /* The summary a `dots` figure shows, from options.average and options.intervals (7.1).
     average: 'mean' (default) or 'median'; intervals: 'ci95' (default for a mean), 'sd', 'quartiles' (default for a
     median) or 'none'. SEM is not offered (PLOS Biology: SD or CI, not SEM); a mean with quartiles or a median with
     a CI or SD is refused, since the two would not belong together. */
  function summaryKind(options) {
    const o = options || {}, average = o.average || 'mean';
    if (average !== 'mean' && average !== 'median' && average !== 'geometric') return { ok: false, reason: 'option-not-allowed' };
    const intervals = o.intervals || (average === 'mean' ? 'ci95' : average === 'geometric' ? 'none' : 'quartiles');
    const allowed = average === 'geometric' ? ['none'] : average === 'mean' ? ['ci95', 'sd', 'none'] : ['quartiles', 'none'];
    if (!allowed.includes(intervals)) return { ok: false, reason: 'option-not-allowed' };
    return { ok: true, average, intervals };
  }

  /* The numbers of one group, all from stats.js (TF-D-5). Returns { n, at, lo, hi } in data units; lo and hi are null
     when the interval cannot be computed (no values, or one value for a CI or SD). */
  function summarise(values, kind) {
    const d = stats().describe(values, 0.95), n = d.n;
    if (!n) return { n: 0, at: null, lo: null, hi: null };
    if (kind.average === 'geometric') return d.min > 0 ? { n, at: Math.exp(values.reduce((a, v) => a + Math.log(v), 0) / n), lo: null, hi: null } : { n: 0, at: null, lo: null, hi: null };
    if (kind.average === 'median') {
      return kind.intervals === 'quartiles' ? { n, at: d.median, lo: d.q1, hi: d.q3 } : { n, at: d.median, lo: null, hi: null };
    }
    if (kind.intervals === 'ci95' && d.ci) return { n, at: d.mean, lo: d.ci[0], hi: d.ci[1] };
    if (kind.intervals === 'sd' && d.sd !== null) return { n, at: d.mean, lo: d.mean - d.sd, hi: d.mean + d.sd };
    return { n, at: d.mean, lo: null, hi: null };
  }

  /* The numbers of a Tukey box: quartiles (Hyndman and Fan type 7, as stats.js), whisker ends at the furthest values
     within 1.5 IQR of the box, and the values beyond them. */
  function boxNumbers(values) {
    const d = stats().describe(values, 0.95), n = d.n;
    if (!n) return { n: 0, median: null, q1: null, q3: null, lo: null, hi: null, beyond: 0 };
    const iqr = d.q3 - d.q1, fenceLo = d.q1 - WHISKER * iqr, fenceHi = d.q3 + WHISKER * iqr;
    let lo = d.q1, hi = d.q3, beyond = 0;
    for (const v of values) {
      if (v < fenceLo || v > fenceHi) { beyond++; continue; }
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return { n, median: d.median, q1: d.q1, q3: d.q3, lo, hi, beyond };
  }

  function range(list) {
    let lo = Infinity, hi = -Infinity;
    for (const v of list) { if (v < lo) lo = v; if (v > hi) hi = v; }   // a loop: no spread of a large array
    return [lo, hi];
  }

  /* The axes of a group graph, or a reason. ends: every value the graph will draw, in data units. */
  function groupFrame(fig, read, ends, lookIn, ats) {
    if (fig.style.ticks.y.scale === 'log' && !ends.every(v => v > 0)) return { ok: false, reason: 'log-not-above-zero' };
    const [lo, hi] = range(ends);
    let fr;
    try { fr = F.frame(fig, { x: { type: 'band', categories: read.groups.map(g => g.name) }, y: { type: fig.style.ticks.y.scale, lo, hi }, xTitle: read.titles.x, yTitle: read.titles.y }, lookIn); }
    catch (e) { return { ok: false, reason: 'axis-range' }; }
    return fr.ok ? axisCheck(fig, fr, ends, ats || []) : fr;
  }

  /* ---------- F4: the y axis the person set (TF-E-3: start, end, tick step; TF-I-5: never cut off a value without
     the axis-break mark). style.ticks.y { from, to, step, cut }.
     - A start, end or step that the tick code would have to drop (end not above start, a step giving under 1 or over
       200 ticks, a step on a log axis, a log end not above zero) is refused (axis-range, bad-step), never ignored.
     - cut false: ends that would hide a value or an interval end are refused (axis-hides-data).
       cut true: they are allowed; what lies beyond is cut off at the plot edge (clip path) and the cut end of the
       axis carries the standard break mark (two slanted strokes across the axis line, element `axis-cut`). An average
       beyond the ends is still refused (axis-hides-summary): the figure would not show its main mark. Summaries are
       always computed from every value (TF-D-5).
       cut absent or null: as before F4 (values outside are drawn and warned of, `outside-axis`).
     Sets fr.cut = { low, high } (values cut below and above) when something is cut. ends: every value the graph draws
     (points and interval ends); ats: the averages. Returns fr, or { ok: false, reason }. */
  const given = v => typeof v === 'number' && Number.isFinite(v);
  function axisCheck(fig, fr, ends, ats) {
    const t = fig.style.ticks.y, k = fr.yTicks, stepGiven = t.step !== null && t.step !== undefined;
    if (k.scale === 'log') {
      if (stepGiven) return { ok: false, reason: 'bad-step' };
      if ((t.from !== null && t.from !== undefined && !(t.from > 0)) || (t.to !== null && t.to !== undefined && !(t.to > 0))) return { ok: false, reason: 'axis-range' };
    } else {
      if (given(t.from) && given(t.to) && t.from >= t.to) return { ok: false, reason: 'axis-range' };
      if ((given(t.from) && k.from !== t.from) || (given(t.to) && k.to !== t.to)) return { ok: false, reason: 'axis-range' };
      if (stepGiven && k.step !== t.step) return { ok: false, reason: 'bad-step' };
    }
    if (t.cut === undefined || t.cut === null) return fr;
    const a = Math.min(k.from, k.to), b = Math.max(k.from, k.to), tol = (b - a) * 1e-9;
    let low = 0, high = 0;
    for (const v of ends) { if (v < a - tol) low++; else if (v > b + tol) high++; }
    if (!low && !high) return fr;
    if (t.cut !== true) return { ok: false, reason: 'axis-hides-data' };
    for (const v of ats) if (typeof v === 'number' && (v < a - tol || v > b + tol)) return { ok: false, reason: 'axis-hides-summary' };
    fr.cut = { low, high };
    return fr;
  }

  /* The drawn parts of a cut figure: clipped at the cut end(s) of the plot, then the break mark over the axis line.
     The clip path's id is made from its rectangle, so two figures on one page that share an id share the rectangle. */
  function cutBody(fig, fr, inner) {
    if (!fr.cut || !inner) return inner;
    const S = F.svg, mm = F.units.mmToPt, p = fr.plot, H = mm(fig.size.h), W = mm(fig.size.w);
    const y1 = fr.cut.high ? p.y : 0, y2 = fr.cut.low ? p.y + p.h : H;
    const id = 'tally-cut-' + [y1, y2, W].map(v => S.num(v).replace(/[^0-9]/g, '_')).join('-');
    let marks = '';
    const ink = fr.look.ink, w = fig.style.lines.axis, half = mm(1.1), rise = mm(0.45), gap = mm(0.6);
    for (const [on, yc] of [[fr.cut.low, p.y + p.h - mm(1.6)], [fr.cut.high, p.y + mm(1.6)]]) {
      if (!on) continue;
      const x = p.x, a1 = yc + gap / 2, a2 = yc - gap / 2;
      marks += `<path${S.attrs({ d: `M${S.num(x - half)} ${S.num(a1 + rise)}L${S.num(x + half)} ${S.num(a1 - rise)}L${S.num(x + half)} ${S.num(a2 - rise)}L${S.num(x - half)} ${S.num(a2 + rise)}Z`, fill: fr.look.background })}/>`;
      marks += S.line(x - half, a1 + rise, x + half, a1 - rise, ink, w) + S.line(x - half, a2 + rise, x + half, a2 - rise, ink, w);
    }
    return `<defs><clipPath${S.attrs({ id })}><rect${S.attrs({ x: 0, y: y1, width: W, height: y2 - y1 })}/></clipPath></defs>`
      + `<g${S.attrs({ 'clip-path': `url(#${id})` })}>${inner}</g>` + S.group('axis-cut', marks);
  }

  /* Warnings shared by the group graphs: a value outside the person's axis ends, and groups with too few values. */
  function groupWarnings(fr, read, needs) {
    const out = [], t = fr.yTicks, a = Math.min(t.from, t.to), b = Math.max(t.from, t.to);
    read.groups.forEach((g, i) => {
      const n = g.values.length;
      if (!n) out.push({ code: 'empty-group', group: i });
      else if (n < needs) out.push({ code: 'too-few-values', group: i });
      for (const v of g.values) if (v < a || v > b) { out.push({ code: 'outside-axis', group: i }); break; }
    });
    if (read.thinned) out.push({ code: 'points-thinned', group: null });
    if (fr.cut) out.push({ code: 'axis-cut', group: null, low: fr.cut.low, high: fr.cut.high });   // F4
    return out;
  }

  const ov = (fig, id) => (fig.overrides && fig.overrides[id]) || {};
  /* the mean mark and its gap grow with points larger than the 1.7 mm default (a poster's points: fix round, 5 Dec 2026); never shrink */
  const markGrow = st => Math.max(1, (st && st.points && st.points.size > 0 ? st.points.size : 1.7) / 1.7);
  /* One look for the points of every group in a figure: when any group's points overlap, every group takes the
     strongest treatment needed (see-through over open over solid, points.scatterMarks), so groups look alike. */
  const FEW = 30;
  const OPEN_ALPHA = 1;   /* a light overlap stays a plain filled point, like every other figure (a 0.6 fill looked pale beside the Result page's solid ones); only a heavy overlap is see-through */
  function sharedAuto(lays, d) {
    const rank = a => (a.alpha < 1 ? 2 + (1 - a.alpha) : a.fill === 'open' ? 1 : 0);
    let best = null;
    /* a few points per group (30 or fewer) stay solid: they are spread in a swarm, and a see-through look that came and went with the panel's width
       made one preset's blue paler than another's (fix round, 5 Dec 2026) */
    const stacked = g => { const seen = new Set(); for (const q of g.points) { const k = Math.round(q.x * 10) + ',' + Math.round(q.y * 10); if (seen.has(k)) return true; seen.add(k); } return false; };   // points exactly on each other (joined readings) stay see-through
    if (lays.every(g => g.points.length <= FEW && !stacked(g))) return null;
    for (const g of lays) if (g.overlapping && g.points.length) { const a = F.points.scatterMarks(g.points, d); if (!best || rank(a) > rank(best)) best = a; }
    /* one point style on every figure (Daniel, 2 Dec 2026, raw/2026-12-02-daniel-paired-figure-standard-*; style A, 30 Nov: one colour, no outlines): never open rings; light overlap stays solid */
    if (best && best.fill === 'open') best = Object.assign({}, best, { fill: 'solid', alpha: OPEN_ALPHA });
    return best;
  }
  function allPoints(fig, st, look, lays, d) {
    if (ov(fig, 'points').hidden) return '';
    const auto = sharedAuto(lays, d);
    return lays.map((g, i) => {
      const paint = F.draw.pointPaint(st, ov(fig, 'points').colour || st.colours[i % st.colours.length], look, auto);
      return g.points.map((p, k) => F.draw.styled(fig, i, k, st.points.shape, p.x, p.y, d, paint)).join('');
    }).join('');
  }
  const spreadOf = (st, total) => (st.points.spread === 'swarm' && total > 3000 ? 'jitter' : st.points.spread);

  function finish(fig, fr, read, parts) {
    const body = fr.axes + cutBody(fig, fr, parts.filter(p => p[1]).map(p => F.svg.group(p[0], p[1])).join(''));
    return F.svg.doc(fig.size.w, fig.size.h, body, { title: fig.name, desc: read.titles.desc, font: fig.style.font, background: fr.look.background });
  }

  /* ---------- dots: every point with an average and its interval beside it ---------- */
  function dots(fig, data, lookIn) {
    const read = readGroups(data);
    if (!read.ok) return read;
    const kind = summaryKind(fig.options);
    if (!kind.ok) return kind;
    const numbers = read.groups.map(g => summarise(g.values, kind));
    const ends = [];
    read.groups.forEach((g, i) => { for (const v of g.values) ends.push(v); const s = numbers[i]; if (s.lo !== null) ends.push(s.lo, s.hi); });
    const fr = groupFrame(fig, read, ends, lookIn, numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = F.units.mmToPt(st.points.size);
    const lay = F.points.dots(read.groups.map((g, i) => ({ ys: g.shown.map(v => fr.y(v)), summary: numbers[i].n ? { at: fr.y(numbers[i].at), lo: fr.y(numbers[i].lo === null ? numbers[i].at : numbers[i].lo), hi: fr.y(numbers[i].hi === null ? numbers[i].at : numbers[i].hi) } : null })),
      { band: fr.x.bandwidth, centres: read.groups.map((g, i) => fr.x(i)), diameter: d, gap: st.lines.data / 4, spread: spreadOf(st, read.total), markWidth: F.units.mmToPt(2.4 * markGrow(st)), markGap: F.units.mmToPt(1 * markGrow(st)) });
    const ink = ov(fig, 'summary').colour || look.ink, inkI = ov(fig, 'interval').colour || look.ink;
    let avg = '', intv = '';
    lay.forEach((g, i) => {
      if (g.mark && numbers[i].lo !== null && kind.intervals !== 'none') intv += F.svg.line(g.mark.x, g.mark.lo, g.mark.x, g.mark.hi, inkI, st.lines.bar);
      if (g.mark) avg += F.svg.line(g.mark.x1, g.mark.at, g.mark.x2, g.mark.at, ink, st.lines.data * 1.5);
    });
    const pts = allPoints(fig, st, look, lay, d);
    const warnings = groupWarnings(fr, read, kind.intervals === 'none' || kind.average === 'median' ? 1 : 2);
    const svg = finish(fig, fr, read, [['interval', ov(fig, 'interval').hidden ? '' : intv], ['summary', ov(fig, 'summary').hidden ? '' : avg], ['points', pts]]);
    return { ok: true, svg, numbers, kind, layout: lay, frame: fr, warnings };
  }

  /* ---------- box: Tukey box with every point over it ----------
     The box (quartiles), median line and whiskers are drawn first, with no fill, and the points last, so no point is
     ever covered (points.js). The points' swarm is kept inside the box's width. */
  function box(fig, data, lookIn) {
    const read = readGroups(data);
    if (!read.ok) return read;
    const numbers = read.groups.map(g => boxNumbers(g.values));
    const ends = [];
    for (const g of read.groups) for (const v of g.values) ends.push(v);
    const fr = groupFrame(fig, read, ends, lookIn, numbers.map(s => s.median));
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = F.units.mmToPt(st.points.size), r = d / 2;
    const boxW = fr.x.bandwidth * 0.5, cap = boxW * 0.5;
    const ink = ov(fig, 'summary').colour || look.ink, inkI = ov(fig, 'interval').colour || look.ink;
    const spread = spreadOf(st, read.total);
    let boxes = '', whiskers = '', medians = '';
    const layout = read.groups.map((g, i) => {
      const c = fr.x(i), b = numbers[i];
      const ys = g.shown.map(v => fr.y(v));
      const lay = F.points.group(ys, { diameter: d, gap: st.lines.data / 4, spread, maxHalf: Math.max(0, boxW / 2 - r) });
      const out = { points: ys.map((y, k) => ({ x: c + lay.x[k], y })), overlapping: lay.overlapping, squeezed: lay.squeezed, box: null };
      if (b.n) {
        const yq1 = fr.y(b.q1), yq3 = fr.y(b.q3), ym = fr.y(b.median), ylo = fr.y(b.lo), yhi = fr.y(b.hi);
        const x1 = c - boxW / 2, x2 = c + boxW / 2;
        out.box = { x1, x2, q1: yq1, q3: yq3, median: ym, lo: ylo, hi: yhi };
        if (b.q3 > b.q1) boxes += `<rect${F.svg.attrs({ x: x1, y: Math.min(yq1, yq3), width: boxW, height: Math.abs(yq1 - yq3), fill: 'none', stroke: ink, 'stroke-width': st.lines.bar })}/>`;
        medians += F.svg.line(x1, ym, x2, ym, ink, st.lines.data * 1.5);
        if (b.hi > b.q3) whiskers += F.svg.line(c, yq3, c, yhi, inkI, st.lines.bar) + F.svg.line(c - cap / 2, yhi, c + cap / 2, yhi, inkI, st.lines.bar);
        if (b.lo < b.q1) whiskers += F.svg.line(c, yq1, c, ylo, inkI, st.lines.bar) + F.svg.line(c - cap / 2, ylo, c + cap / 2, ylo, inkI, st.lines.bar);
      }
      return out;
    });
    const pts = allPoints(fig, st, look, layout, d);
    const warnings = groupWarnings(fr, read, 5);
    /* the median line over the dots, so a dot never hides it (5 Dec 2026: with the numbers further from the axis the dots of one group covered half its median) */
    const svg = finish(fig, fr, read, [['summary', ov(fig, 'summary').hidden ? '' : boxes], ['points', pts], ['summary', ov(fig, 'summary').hidden ? '' : medians], ['interval', ov(fig, 'interval').hidden ? '' : whiskers]]);   /* the whiskers over the dots: a thin line, so every dot stays visible, and a dot on a whisker end no longer hides it (2 Dec 2026) */
    return { ok: true, svg, numbers, layout, frame: fr, warnings };
  }

  /* ---------- violin: density outline with every point over it ----------
     Gaussian kernel density from stats.js (Silverman's rule of thumb, stats.bandwidth; TF-D-5), drawn only over the
     range of the values (no outline where there are none), on GRID heights. One density scale for every group, so
     each outline has the same area and widths compare across groups. The outline has no fill and the points are
     drawn last, in a narrow swarm on the centre line, so no point is covered. */
  const GRID = 128;
  function violinNumbers(values) {
    const S = stats(), n = values.length;
    if (n < 2) return { n, bw: null, at: [], density: [] };
    const [lo, hi] = range(values);
    if (!(hi > lo)) return { n, bw: null, at: [], density: [] };
    const bw = S.bandwidth(values), at = [];
    for (let k = 0; k < GRID; k++) at.push(lo + (hi - lo) * k / (GRID - 1));
    return { n, bw, at, density: S.kde(values, at, bw) };
  }

  function violin(fig, data, lookIn) {
    const read = readGroups(data);
    if (!read.ok) return read;
    const numbers = read.groups.map(g => violinNumbers(g.values));
    const ends = [];
    for (const g of read.groups) for (const v of g.values) ends.push(v);
    const fr = groupFrame(fig, read, ends, lookIn);
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = F.units.mmToPt(st.points.size), r = d / 2;
    const half = fr.x.bandwidth * 0.4;
    let peak = 0;
    for (const nb of numbers) for (const v of nb.density) if (v > peak) peak = v;
    const k = peak > 0 ? half / peak : 0, spread = spreadOf(st, read.total), S = F.svg;
    let outlines = '';
    const layout = read.groups.map((g, i) => {
      const c = fr.x(i), nb = numbers[i], colour = ov(fig, 'summary').colour || look.ink;
      const ys = g.shown.map(v => fr.y(v));
      const lay = F.points.group(ys, { diameter: d, gap: st.lines.data / 4, spread, maxHalf: Math.max(0, half * 0.6 - r) });
      const out = { points: ys.map((y, j) => ({ x: c + lay.x[j], y })), overlapping: lay.overlapping, squeezed: lay.squeezed, outline: null };
      if (nb.at.length) {
        const right = nb.at.map((t, j) => [c + nb.density[j] * k, fr.y(t)]), left = right.slice().reverse().map(([x, y]) => [2 * c - x, y]);
        const p = right.concat(left);
        out.outline = { x: right.map(q => q[0]), y: right.map(q => q[1]) };
        outlines += `<path${S.attrs({ d: 'M' + p.map(q => S.num(q[0]) + ' ' + S.num(q[1])).join('L') + 'Z', fill: 'none', stroke: colour, 'stroke-width': st.lines.bar, 'stroke-linejoin': 'round' })}/>`;
      }
      return out;
    });
    const pts = allPoints(fig, st, look, layout, d);
    const warnings = groupWarnings(fr, read, 2);
    numbers.forEach((nb, i) => { if (read.groups[i].values.length >= 2 && !nb.at.length) warnings.push({ code: 'no-spread', group: i }); });
    const svg = finish(fig, fr, read, [['summary', ov(fig, 'summary').hidden ? '' : outlines], ['points', pts]]);
    return { ok: true, svg, numbers, scale: k, layout, frame: fr, warnings };
  }

  F.graphs = { dots, box, violin, summarise, summaryKind, boxNumbers, violinNumbers, readGroups, MAX_VALUES, MAX_POINTS, WHISKER, GRID };
  // Added in F3 task 2: the shared helpers, for graphs-more.js (loaded after this file).
  F.graphs.parts = { groupFrame, axisCheck, cutBody, groupWarnings, allPoints, sharedAuto, spreadOf, finish, range, ov, MAX_GROUPS, MAX_TEXT, MAX_NAME };
})(typeof globalThis !== 'undefined' ? globalThis : this);

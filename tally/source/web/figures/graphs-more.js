/* Tally figures, more of the graphs of section 7.2 (Oscail Office), block F3 task 2. Load after graphs.js.
   Specification: tally/docs/design/2026-11-12 Figures (specification).md, section 7.2 (graph ids), 7.1 (the figure
   record, style.interval { shape, place }), TF-S-6 (interval placement and shape), the graph table rows 2, 4, 5 and
   10, TF-N-4 (a SuperPlot needs 2 or more values in each unit), TF-D-5 (every number drawn comes from stats.js).
   Adds to `dots`: the interval placed over or behind the points (beside stays task 1's code, unchanged), the six
   interval shapes, `by` (each dot marked by sex or block, with shape and colour, and a key) and `spread: columns`
   (a dot histogram, Wilkinson 1999). New graphs: `holder` (holder dots, Lord et al. 2020), `paired` (before-and-after
   lines) and `diff` (difference with its 95% CI, paired or from the first side).
   Same rules as graphs.js: codes, no words; every text escaped by core.js; every number checked before drawing.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const G = F.graphs;
  if (!G || !G.parts) throw new Error('figure: graphs.js must be loaded before graphs-more.js');
  const P = G.parts, ov = P.ov, mm = v => F.units.mmToPt(v), EPS = 1e-9;

  const PLACES = ['beside', 'over', 'behind'];
  const SHAPES = ['caps', 'bracket', 'gap', 'cross', 'diamond', 'slim'];
  const BY_SHAPES = ['circle', 'triangle', 'square', 'diamond'];   // one shape per level, so colour is never the only cue
  const MAX_LEVELS = BY_SHAPES.length;                             // more levels would repeat a shape (WCAG 2.2 1.4.1)
  const MAX_HOLDERS = 500;                                         // holders in one figure
  const MIN_IN_HOLDER = 2;                                         // TF-N-4: a SuperPlot needs 2 or more values inside each unit (Lord 2020)
  const SEE_THROUGH = 0.5;                                         // fill of points under an interval drawn over them
  const BEHIND = 0.45;                                             // opacity of an interval drawn behind the points
  // Extent of each interval shape left and right of its centre line, in mm (signatures v2, sig2.js, HALF);
  // null is task 1's plain line with a 2.4 mm mean line.
  const EXTENT = { plain: [1.2, 1.2], caps: [1.3, 1.3], gap: [0.6, 0.6], cross: [1.4, 1.4], bracket: [2.3, 0], diamond: [0.6, 0.6], slim: [1.2, 1.2] };

  function stats() {
    const S = root.Stats;
    if (!S || typeof S.describe !== 'function') throw new Error('figure: stats.js must be loaded before graphs-more.js');
    return S;
  }
  const bad = reason => ({ ok: false, reason });
  /* Review F3 task 2: finite values near 1.7e308 can give a non-finite mean, difference or interval; refuse them. */
  const finiteSummaries = list => list.every(s => [s.at, s.lo, s.hi].every(v => v === null || v === undefined || Number.isFinite(v)));

  /* style.interval (7.1, added 13 November): { shape, place }. Absent: beside, the plain line. */
  function intervalStyle(fig) {
    const iv = fig.style && fig.style.interval;
    if (iv === undefined || iv === null) return { ok: true, place: 'beside', shape: null, band: null };
    if (typeof iv !== 'object') return bad('option-not-allowed');
    const place = iv.place === undefined || iv.place === null ? 'beside' : iv.place;
    const shape = iv.shape === undefined || iv.shape === null ? null : iv.shape;
    if (!PLACES.includes(place) || (shape !== null && !SHAPES.includes(shape))) return bad('option-not-allowed');
    // F4: band (optional). Behind the points the interval is a light band unless band is false, when the chosen shape
    // (or the plain line) is drawn behind, lighter. A band over or beside the points is refused: over it would tint
    // the points it should leave clear, beside it is only a wide bar (choose `slim`).
    const band = iv.band === undefined || iv.band === null ? null : iv.band;
    if (band !== null && typeof band !== 'boolean') return bad('option-not-allowed');
    if (band === true && place !== 'behind') return bad('band-needs-behind');
    return { ok: true, place, shape, band };
  }

  /* Indices of the values drawn: all, or above MAX_POINTS an even pick by rank keeping both extremes (as readGroups). */
  function shownIndex(values, total) {
    const n = values.length, keep = total > G.MAX_POINTS ? Math.max(Math.min(n, 2), Math.floor(n * G.MAX_POINTS / total)) : n;
    const all = values.map((v, i) => i);
    if (keep >= n) return all;
    all.sort((a, b) => values[a] - values[b] || a - b);
    const out = [];
    for (let k = 0; k < keep; k++) out.push(all[Math.round(k * (n - 1) / (keep - 1))]);
    return out;
  }

  /* The axes, with room kept above the plot for a key (top, pt). */
  function frameFor(fig, categories, ends, titles, lookIn, top, ats) {
    if (fig.style.ticks.y.scale === 'log' && !ends.every(v => v > 0)) return bad('log-not-above-zero');
    const [lo, hi] = P.range(ends);
    let fr;
    try { fr = F.frame(fig, { x: { type: 'band', categories }, y: { type: fig.style.ticks.y.scale, lo, hi }, xTitle: titles.x, yTitle: titles.y, topSpace: top || 0 }, lookIn); }
    catch (e) { return bad('axis-range'); }
    return fr.ok ? P.axisCheck(fig, fr, ends, ats || []) : fr;   // F4: the person's axis ends, step and cut
  }
  function finish(fig, fr, desc, parts) {
    const drawn = parts.filter(p => p[1]), g = p => F.svg.group(p[0], p[1], p[2]);
    const body = fr.axes + P.cutBody(fig, fr, drawn.filter(p => p[0] !== 'legend').map(g).join('')) + drawn.filter(p => p[0] === 'legend').map(g).join('');
    return F.svg.doc(fig.size.w, fig.size.h, body, { title: fig.name, desc, font: fig.style.font, background: fr.look.background });
  }
  /* A point mark whose fill is see-through and whose outline stays whole (TF-S-6 "over"). */
  /* how much larger than the 1.7 mm default the points are (never below 1): a poster's marks grow with its points (fix round, 5 Dec 2026) */
  const grow = st => Math.max(1, (st && st.points && st.points.size > 0 ? st.points.size : 1.7) / 1.7);
  function withFillOpacity(markSvg, a) { return a < 1 ? markSvg.replace(/\/>$/, ` fill-opacity="${F.svg.num(a)}"/>`) : markSvg; }

  /* ---------- interval shapes (TF-S-6; signatures v2 section 1) ----------
     Draws one interval (lo, hi) and its average (at), all in pt, centred on x. p: { ink, inkI, colour, bg, w (the
     style's bar line), wd (data line) }. Returns { interval, mean, boxes } where boxes are the drawn extents (pt),
     used by the tests to prove no point is ever fully covered. */
  function drawInterval(shape, x, at, lo, hi, p) {
    const S = F.svg, w = p.w, boxes = [], hasI = lo !== null && hi !== null, mm = v => F.units.mmToPt(v * (p.k > 1 ? p.k : 1));   /* marks grow with large points (a poster's; 5 Dec 2026) */
    const line = (x1, y1, x2, y2, c, sw) => { boxes.push({ x1: Math.min(x1, x2) - (y1 === y2 ? 0 : sw / 2), x2: Math.max(x1, x2) + (y1 === y2 ? 0 : sw / 2), y1: Math.min(y1, y2) - (y1 === y2 ? sw / 2 : 0), y2: Math.max(y1, y2) + (y1 === y2 ? sw / 2 : 0) }); return S.line(x1, y1, x2, y2, c, sw); };
    const rect = (x1, y1, wd, ht, fill) => { boxes.push({ x1, x2: x1 + wd, y1, y2: y1 + ht }); return `<rect${S.attrs({ x: x1, y: y1, width: wd, height: ht, fill })}/>`; };
    const capped = (half, sw) => line(x, lo, x, hi, p.inkI, sw) + line(x - half, lo, x + half, lo, p.inkI, sw) + line(x - half, hi, x + half, hi, p.inkI, sw);
    const top = hasI ? Math.min(lo, hi) : at, bottom = hasI ? Math.max(lo, hi) : at;
    let interval = '', mean = '';
    switch (shape) {
      case 'caps':
        if (hasI) interval = capped(mm(0.7), w * 1.25);
        mean = line(x - mm(1.3), at, x + mm(1.3), at, p.ink, w * 2.4); break;
      case 'cross':
        if (hasI) interval = capped(mm(0.6), w);
        mean = line(x - mm(1.4), at, x + mm(1.4), at, p.ink, w * 1.6); break;
      case 'diamond': {
        if (hasI) interval = capped(mm(0.6), w * 0.75);
        const d = mm(0.55);
        boxes.push({ x1: x - d, x2: x + d, y1: at - d, y2: at + d });
        mean = `<path${S.attrs({ d: `M${S.num(x)} ${S.num(at - d)}L${S.num(x + d)} ${S.num(at)}L${S.num(x)} ${S.num(at + d)}L${S.num(x - d)} ${S.num(at)}Z`, fill: p.ink })}/>`; break;
      }
      case 'bracket': {
        const a = mm(0.9);
        if (hasI) {
          boxes.push({ x1: x - a - w / 2, x2: x + w / 2, y1: top - w / 2, y2: bottom + w / 2 });
          interval = `<path${S.attrs({ d: `M${S.num(x - a)} ${S.num(lo)}H${S.num(x)}V${S.num(hi)}H${S.num(x - a)}`, fill: 'none', stroke: p.inkI, 'stroke-width': w, 'stroke-linecap': 'square', 'stroke-linejoin': 'miter' })}/>`;
        }
        mean = line(x - mm(2.3), at, x, at, p.ink, w * 2.4); break;   // a clearly visible mean line as wide as the mark's room (29 Nov 2026: it was a tick of 1.4 mm)
      }
      case 'gap':
        if (hasI && bottom > top) {
          interval = rect(x - mm(0.39), top, mm(0.78), bottom - top, p.inkI);
          mean = rect(x - mm(0.6), at - mm(0.22), mm(1.2), mm(0.44), p.bg);   // the white gap at the mean (Tufte's quartile plot)
        } else mean = line(x - mm(0.6), at, x + mm(0.6), at, p.ink, w * 1.5);    // no bar to cut: a short mean line
        break;
      case 'slim':
        if (hasI && bottom > top) interval = rect(x - mm(0.4), top, mm(0.8), bottom - top, p.colour);
        mean = line(x - mm(1.2), at, x + mm(1.2), at, p.ink, w * 1.5); break;
      default:   // task 1's plain line, as graphs.js draws it beside the points
        if (hasI) interval = line(x, lo, x, hi, p.inkI, w);
        mean = line(x - mm(1.2), at, x + mm(1.2), at, p.ink, p.wd * 1.5);
    }
    return { interval, mean, boxes };
  }

  /* Behind the points (TF-S-6): a thin interval on the centre line would be hidden by the points over it (seen on the
     task 2 sheet), so behind draws the interval as a light band and the average as a line, both 1 mm wider than the
     points on each side, so they show around the points. The shape setting does not apply here. */
  function drawBehind(points, d, at, lo, hi, ink, inkI, st) {
    let a = Infinity, b = -Infinity;
    for (const p of points) { if (p.x < a) a = p.x; if (p.x > b) b = p.x; }
    if (!points.length) { a = b = 0; }
    const x1 = a - d / 2 - mm(1), x2 = b + d / 2 + mm(1), S = F.svg, boxes = [];
    let interval = '';
    if (lo !== null && hi !== null && lo !== hi) {
      const y1 = Math.min(lo, hi), h = Math.abs(lo - hi);
      boxes.push({ x1, x2, y1, y2: y1 + h });
      interval = `<rect${S.attrs({ x: x1, y: y1, width: x2 - x1, height: h, fill: inkI, 'fill-opacity': 0.35 })}/>`;
    }
    const w = st.lines.data * 1.5;
    boxes.push({ x1, x2, y1: at - w / 2, y2: at + w / 2 });
    return { interval, mean: S.line(x1, at, x2, at, ink, w), boxes };
  }

  /* ---------- dot histogram (spread: columns) ----------
     Wilkinson (1999), "Dot plots", The American Statistician 53: 276-281, dot-density stacking: values in order; a
     stack starts at the smallest value not yet stacked and takes every value less than one point (plus gap) above it;
     the stack sits at the middle of its smallest and largest value, and its points stand side by side. Tied values
     stay exactly at their value; no point moves more than half a point along the value axis. ys in pt. */
  function columns(ys, d, gap, maxHalf) {
    const D = d + gap, n = ys.length, order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b);
    let x = new Array(n), y = new Array(n), half = 0, squeezed = false, k = 0;
    while (k < n) {
      let j = k;
      const s = ys[order[k]];
      while (j + 1 < n && ys[order[j + 1]] - s < D - EPS) j++;
      const at = (s + ys[order[j]]) / 2, m = j - k + 1;
      for (let t = 0; t < m; t++) { const i = order[k + t]; y[i] = at; x[i] = (t - (m - 1) / 2) * D; if (Math.abs(x[i]) > half) half = Math.abs(x[i]); }
      k = j + 1;
    }
    if (half > Math.max(0, maxHalf) + EPS) { const f = Math.max(0, maxHalf) / half; x = x.map(v => v * f); half = Math.max(0, maxHalf); squeezed = true; }
    return { x, y, half, squeezed, overlapping: F.points.overlaps(x, y, d) };
  }

  /* Places one group's points and its summary mark in a band (pt). o: { centre, usable, d, gap, spread, place,
     extent: [left, right] of the mark, gapM, hasMark }. Returns { points: [{x, y}], markX, squeezed, overlapping }. */
  function placeGroup(ys, o) {
    const r = o.d / 2, markW = o.extent[0] + o.extent[1], beside = o.place === 'beside' && o.hasMark;
    const room = beside ? o.usable - o.gapM - markW - o.d : o.usable - o.d;
    const lay = o.spread === 'columns' ? columns(ys, o.d, o.gap, room / 2)
      : Object.assign(F.points.group(ys, { diameter: o.d, gap: o.gap, spread: o.spread, maxHalf: Math.max(0, room / 2) }), { y: ys });
    let pc = o.centre, markX = o.centre;
    if (beside) {
      const total = 2 * lay.half + o.d + o.gapM + markW;
      pc = o.centre - total / 2 + r + lay.half;
      markX = pc + lay.half + r + o.gapM + o.extent[0];
      // the agreed 19 Nov style (figure-style-compare make.js): the bracket hugs the rightmost point, its mean line
      // starting `hug` pt to the right of it, whichever way the swarm leans
      if (o.hug > 0) { let right = 0; for (const v of lay.x) if (v > right) right = v; markX = pc + right + r + o.hug + o.extent[0]; }
    }
    return { points: ys.map((v, i) => ({ x: pc + lay.x[i], y: lay.y[i] })), markX, squeezed: lay.squeezed, overlapping: lay.overlapping };
  }

  /* `by` (row 5): each group's by[] gives each value's sex or block, as text. Levels in order of first appearance. */
  function readBy(data, read) {
    const has = data.groups.map(g => g.by !== undefined && g.by !== null);
    if (!has.some(Boolean)) return { ok: true, levels: null };
    if (!has.every(Boolean)) return bad('bad-input');
    const levels = [], codes = [];
    for (let i = 0; i < data.groups.length; i++) {
      const by = data.groups[i].by;
      if (!Array.isArray(by) || by.length !== read.groups[i].values.length) return bad('bad-input');
      const c = [];
      for (const b of by) {
        if (typeof b !== 'string' || b.length > P.MAX_NAME) return bad('bad-input');
        let k = levels.indexOf(b);
        if (k < 0) { if (levels.length >= MAX_LEVELS) return bad('too-many-levels'); levels.push(b); k = levels.length - 1; }
        c.push(k);
      }
      codes.push(c);
    }
    return { ok: true, levels, codes };
  }

  /* A key of the by-levels above the plot: rows of (mark, name), wrapped to `width` pt. */
  function keyRows(levels, st, width) {
    const size = st.sizes.legend, d = mm(st.points.size), rows = [[]];
    let used = 0;
    for (let k = 0; k < levels.length; k++) {
      const w = d + 2 + F.text.width(levels[k], size) * 1.03 + 6;
      if (used > 0 && used + w > width) { rows.push([]); used = 0; }
      rows[rows.length - 1].push({ k, x: used, w }); used += w;
    }
    const rowH = Math.max(d, F.text.capHeight(size) + F.text.descent(size)) + 3;
    return { rows, rowH, height: rows.length * rowH + 2 };
  }
  function drawKey(levels, st, look, fig, x0, key) {
    const size = st.sizes.legend, d = mm(st.points.size), S = F.svg, k0 = ov(fig, 'legend');
    let out = '';
    key.rows.forEach((row, ri) => {
      const cy = look.margin + ri * key.rowH + key.rowH / 2;
      for (const it of row) {
        const colour = st.colours[it.k % st.colours.length];
        out += F.draw.mark(BY_SHAPES[it.k], x0 + it.x + d / 2, cy, d, F.draw.pointPaint(st, colour, look, null));
        out += S.text(x0 + it.x + d + 2, cy + F.text.capHeight(size) / 2, levels[it.k], { size: k0.size || size, colour: k0.colour || look.ink });
      }
    });
    return out;
  }

  /* Points of every group; per point colour and shape from `by` when given. see: fill see-through, outline whole. */
  function pointsSvg(fig, st, look, lays, d, see) {
    if (ov(fig, 'points').hidden) return '';
    const auto = P.sharedAuto(lays, d);
    let out = '';
    lays.forEach((g, i) => {
      g.points.forEach((p, j) => {
        const level = g.levels ? g.levels[j] : null;
        const colour = ov(fig, 'points').colour || st.colours[(level === null ? i : level) % st.colours.length];
        const shape = level === null ? st.points.shape : BY_SHAPES[level];
        let paint = F.draw.pointPaint(st, colour, look, auto);
        if (see) {
          const a = Math.min(SEE_THROUGH, paint.alpha);
          paint = Object.assign({}, paint, { alpha: 1, stroke: colour, strokeWidth: st.lines.data * 0.5 });
          out += paint.fill === 'none' ? F.draw.mark(shape, p.x, p.y, d, paint) : withFillOpacity(F.draw.mark(shape, p.x, p.y, d, paint), a);
        } else out += F.draw.styled(fig, i, j, shape, p.x, p.y, d, paint);
      });
    });
    return out;
  }

  const UNIT_LINE = { colour: '#bfbfbf', width: 0.5 };   /* light grey, 0.5 pt */
  /* ---------- dots with the task 2 options ---------- */
  const dotsBeside = G.dots;
  function dots(fig, data, lookIn) {
    const iv = intervalStyle(fig);
    if (!iv.ok) return iv;
    const spreadOpt = fig.options ? fig.options.spread : null;
    const hasBy = !!(data && Array.isArray(data.groups) && data.groups.some(g => g && g.by !== undefined && g.by !== null));
    if (iv.place === 'beside' && !iv.shape && (spreadOpt === null || spreadOpt === undefined) && !hasBy) return dotsBeside(fig, data, lookIn);
    return dotsMore(fig, data, lookIn, iv, null);
  }

  /* extra: { zero: true } draws a line at zero and keeps zero on the axis (used by `diff`). */
  function dotsMore(fig, data, lookIn, iv, extra) {
    const read = G.readGroups(data);
    if (!read.ok) return read;
    const kind = G.summaryKind(fig.options);
    if (!kind.ok) return kind;
    const spreadOpt = fig.options && fig.options.spread !== undefined ? fig.options.spread : null;
    if (spreadOpt !== null && spreadOpt !== 'columns') return bad('option-not-allowed');
    const by = readBy(data, read);
    if (!by.ok) return by;
    /* extra.given (a paired diff): the caller's own estimate and interval (the engine's), drawn as they are; extra.ref: where the dashed line is (0, or 1 for ratios) */
    const ref = extra && Number.isFinite(extra.ref) ? extra.ref : 0;
    const numbers = extra && extra.given ? [Object.assign({ n: read.groups[0].values.length }, extra.given)] : read.groups.map(g => G.summarise(g.values, kind));
    if (!finiteSummaries(numbers)) return bad('not-finite');
    const ends = extra && extra.zero ? [ref] : [];
    read.groups.forEach((g, i) => { for (const v of g.values) ends.push(v); const s = numbers[i]; if (s.lo !== null) ends.push(s.lo, s.hi); });
    const st = fig.style, W = mm(fig.size.w);
    const key = by.levels ? keyRows(by.levels, st, W - 4) : null;
    const fr = frameFor(fig, read.groups.map(g => g.name), ends, read.titles, lookIn, key ? key.height : 0, numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const look = fr.look, d = mm(st.points.size);
    const shape = iv.shape || 'plain', extent = EXTENT[shape].map(v => mm(v * grow(st))), spread = spreadOpt === 'columns' ? 'columns' : P.spreadOf(st, read.total);
    const showI = kind.intervals !== 'none';
    const ink = ov(fig, 'summary').colour || look.ink, inkI = ov(fig, 'interval').colour || look.ink;
    let intv = '', avg = '';
    const marks = [];
    const layout = read.groups.map((g, i) => {
      const idx = shownIndex(g.values, read.total), s = numbers[i];
      const lay = placeGroup(idx.map(j => fr.y(g.values[j])), { centre: fr.x(i), usable: fr.x.bandwidth * 0.7, d, gap: st.lines.data / 4, spread, place: iv.place, extent, gapM: mm(1 * grow(st)), hug: shape === 'bracket' ? mm(0.4) : 0, hasMark: s.n > 0 });
      if (by.levels) lay.levels = idx.map(j => by.codes[i][j]);
      lay.values = idx.map(j => g.values[j]);
      if (s.n) {
        const lo = showI && s.lo !== null ? fr.y(s.lo) : null, hi = showI && s.hi !== null ? fr.y(s.hi) : null;
        const m = iv.place === 'behind' && iv.band !== false ? drawBehind(lay.points, d, fr.y(s.at), lo, hi, ink, inkI, st)
          : drawInterval(shape, lay.markX, fr.y(s.at), lo, hi, { ink, inkI, colour: ov(fig, 'interval').colour || st.colours[i % st.colours.length], bg: look.background, w: st.lines.bar, wd: st.lines.data, k: grow(st) });
        intv += m.interval; avg += m.mean;
        lay.mark = { x: lay.markX, at: fr.y(s.at), lo, hi, boxes: m.boxes };
      } else lay.mark = null;
      marks.push(lay.mark);
      return lay;
    });
    /* spread 'ties' (paired and repeated figures): points solid, exactly at their value, the average and its mark drawn over them */
    const exact = spread === 'ties', see = iv.place === 'over' && !exact;
    const pts = pointsSvg(fig, st, look, layout, d, see);
    let zero = '';
    if (extra && extra.zero && !ov(fig, 'zero').hidden) zero = F.svg.line(fr.plot.x, fr.y(ref), fr.plot.x + fr.plot.w, fr.y(ref), look.ink, st.lines.axis * 0.75, { 'stroke-dasharray': '3 2' });
    // the key starts over the plot when it fits there in the rows kept for it, else at the figure's left margin
    let keySvg = '';
    if (key && !ov(fig, 'legend').hidden) {
      const atPlot = keyRows(by.levels, st, W - fr.plot.x - look.margin);
      keySvg = atPlot.rows.length === key.rows.length ? drawKey(by.levels, st, look, fig, fr.plot.x, atPlot) : drawKey(by.levels, st, look, fig, look.margin, key);
    }
    const iPart = ['interval', ov(fig, 'interval').hidden ? '' : intv, iv.place === 'behind' ? { opacity: BEHIND } : undefined];
    const sPart = ['summary', ov(fig, 'summary').hidden ? '' : avg, iv.place === 'behind' ? { opacity: BEHIND } : undefined];
    /* data.unitLines (the dots graph of a paired or repeated figure): a thin light-grey line from each unit's point in one column to its
       point in the next, ending at the points' own (jittered) places and drawn first, so the points, the mean or median line and its
       bracket sit on top (Weissgerber 2015; Daniel, 2 Dec 2026). values[i] of every column is one unit; a thinned column draws none. */
    let units = '';
    if (data.unitLines === true && !extra && layout.length > 1 && layout.every((l, i) => l.points.length === read.groups[i].values.length && l.points.length === read.groups[0].values.length))
      for (let i = 0; i + 1 < layout.length; i++) for (let k = 0; k < layout[i].points.length; k++) units += F.svg.line(layout[i].points[k].x, layout[i].points[k].y, layout[i + 1].points[k].x, layout[i + 1].points[k].y, UNIT_LINE.colour, UNIT_LINE.width);
    const parts = (see || (exact && iv.place === 'over') ? [['zero', zero], ['points', pts], iPart, sPart] : [['zero', zero], iPart, sPart, ['points', pts]]);
    if (units) parts.unshift(['unitlines', units]);
    if (keySvg) parts.push(['legend', keySvg]);
    const warnings = P.groupWarnings(fr, read, kind.intervals === 'none' || kind.average === 'median' ? 1 : 2);
    return { ok: true, svg: finish(fig, fr, read.titles.desc, parts), numbers, kind, interval: iv, levels: by.levels, layout, frame: fr, warnings };
  }

  /* ---------- holder: holder dots (rows 4 and 4d; Lord et al. 2020, SuperPlots) ----------
     data: { groups: [{ name, holders: [{ name, values }] }], yTitle, xTitle, desc }. Within each side every holder
     has its own narrow column (position marks the holder, so colour is never the only cue), its values as small
     points and its mean as one large mark of the same colour and shape. The side's average and interval are computed
     from the holder means, the holder being the unit (C38): n is the number of holders. */
  function readHolders(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.groups)) return bad('bad-input');
    if (!data.groups.length) return bad('no-data');
    if (data.groups.length > P.MAX_GROUPS) return bad('too-many-groups');
    for (const k of ['yTitle', 'xTitle', 'desc']) {
      const t = data[k];
      if (t !== undefined && t !== null && (typeof t !== 'string' || t.length > P.MAX_TEXT)) return bad('bad-input');
    }
    let total = 0, count = 0, few = false;
    const groups = [];
    for (const g of data.groups) {
      if (!g || typeof g !== 'object' || typeof g.name !== 'string' || g.name.length > P.MAX_NAME || !Array.isArray(g.holders)) return bad('bad-input');
      count += g.holders.length;
      if (count > MAX_HOLDERS) return bad('too-many-holders');
      const hs = [];
      for (const h of g.holders) {
        if (!h || typeof h !== 'object' || typeof h.name !== 'string' || h.name.length > P.MAX_NAME || !Array.isArray(h.values)) return bad('bad-input');
        total += h.values.length;
        if (total > G.MAX_VALUES) return bad('too-many-values');
        for (const v of h.values) if (typeof v !== 'number' || !Number.isFinite(v)) return bad('not-finite');
        if (h.values.length < MIN_IN_HOLDER) few = true;
        hs.push({ name: h.name, values: h.values });
      }
      groups.push({ name: g.name, holders: hs, values: [] });
    }
    if (!total) return bad('no-data');
    if (few) return bad('too-few-in-holder');
    for (const g of groups) for (const h of g.holders) { h.shown = shownIndex(h.values, total).map(j => h.values[j]); for (const v of h.values) g.values.push(v); }
    return { ok: true, groups, total, thinned: total > G.MAX_POINTS, titles: { y: data.yTitle || '', x: data.xTitle || '', desc: data.desc || '' } };
  }

  function holder(fig, data, lookIn) {
    const read = readHolders(data);
    if (!read.ok) return read;
    const kind = G.summaryKind(fig.options);
    if (!kind.ok) return kind;
    const iv = intervalStyle(fig);
    if (!iv.ok) return iv;
    const S = stats();
    const numbers = read.groups.map(g => {
      const means = g.holders.map(h => S.describe(h.values).mean);
      return Object.assign(G.summarise(means, kind), { holderMeans: means });
    });
    if (!finiteSummaries(numbers) || !numbers.every(s => s.holderMeans.every(Number.isFinite))) return bad('not-finite');
    const ends = [];
    read.groups.forEach((g, i) => { for (const v of g.values) ends.push(v); const s = numbers[i]; if (s.lo !== null) ends.push(s.lo, s.hi); });
    const fr = frameFor(fig, read.groups.map(g => g.name), ends, read.titles, lookIn, 0, numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = mm(st.points.size), r = d / 2, gap = st.lines.data / 4;
    // F4: the side's average and interval beside the holders (default), over them (centred, on top, small points
    // see-through with whole outlines) or behind them (centred, lighter; a band unless style.interval.band is false)
    const beside = iv.place === 'beside', see = iv.place === 'over', asBand = iv.place === 'behind' && iv.band !== false;
    const shape = iv.shape || 'plain', extent = EXTENT[shape].map(v => mm(v * grow(st))), gapM = mm(1 * grow(st)), spread = P.spreadOf(st, read.total);
    const ink = ov(fig, 'summary').colour || look.ink, inkI = ov(fig, 'interval').colour || look.ink;
    let big = '', intv = '', avg = '';
    const layout = read.groups.map((g, i) => {
      const c = fr.x(i), usable = fr.x.bandwidth * 0.7, s = numbers[i], H = g.holders.length;
      const area = beside ? usable - gapM - extent[0] - extent[1] : usable, cw = H ? area / H : 0, left = c - usable / 2;
      const D2 = Math.max(d * 1.2, Math.min(d * 2.2, cw * 0.95));
      const out = { points: [], holders: [], overlapping: false, squeezed: false, mark: null };
      g.holders.forEach((h, k) => {
        const hx = left + cw * (k + 0.5), ys = h.shown.map(v => fr.y(v));
        const lay = F.points.group(ys, { diameter: d, gap, spread, maxHalf: Math.max(0, cw / 2 - r) });
        const colour = st.colours[k % st.colours.length], hShape = BY_SHAPES[k % BY_SHAPES.length];
        const pts = ys.map((y, j) => ({ x: hx + lay.x[j], y }));
        out.holders.push({ x: hx, mean: fr.y(s.holderMeans[k]), size: D2, colour, shape: hShape, points: pts, width: cw });
        out.points.push(...pts);
        out.overlapping = out.overlapping || lay.overlapping || cw < d;
        out.squeezed = out.squeezed || lay.squeezed;
        if (!ov(fig, 'holders').hidden) big += withFillOpacity(F.draw.mark(hShape, hx, fr.y(s.holderMeans[k]), D2, { fill: colour, stroke: colour, strokeWidth: st.lines.data * 0.75, alpha: 1 }), 0.3);
      });
      if (s.n) {
        const x = beside ? left + area + gapM + extent[0] : c;
        const lo = kind.intervals !== 'none' && s.lo !== null ? fr.y(s.lo) : null, hi = kind.intervals !== 'none' && s.hi !== null ? fr.y(s.hi) : null;
        const m = asBand ? drawBehind(out.holders.flatMap(h => [{ x: h.x - h.size / 2 + d / 2, y: 0 }, { x: h.x + h.size / 2 - d / 2, y: 0 }]).concat(out.points), d, fr.y(s.at), lo, hi, ink, inkI, st)
          : drawInterval(shape, x, fr.y(s.at), lo, hi, { ink, inkI, colour: st.colours[i % st.colours.length], bg: look.background, w: st.lines.bar, wd: st.lines.data, k: grow(st) });
        intv += m.interval; avg += m.mean;
        out.mark = { x, at: fr.y(s.at), lo, hi, boxes: m.boxes };
      }
      return out;
    });
    // points: each holder's colour and shape; one overlap treatment for the whole figure
    let pts = '';
    if (!ov(fig, 'points').hidden) {
      const auto = P.sharedAuto(layout, d);
      for (const g of layout) for (const h of g.holders) {
        const colour = ov(fig, 'points').colour || h.colour;
        let paint = F.draw.pointPaint(st, colour, look, auto), a = 1;
        if (see) { a = Math.min(SEE_THROUGH, paint.alpha); paint = Object.assign({}, paint, { alpha: 1, stroke: colour, strokeWidth: st.lines.data * 0.5 }); }
        for (const p of h.points) pts += see && paint.fill !== 'none' ? withFillOpacity(F.draw.mark(h.shape, p.x, p.y, d, paint), a) : F.draw.mark(h.shape, p.x, p.y, d, paint);
      }
    }
    const warnRead = { groups: read.groups.map(g => ({ values: g.holders.length ? g.values : [] })), thinned: read.thinned };
    const warnings = P.groupWarnings(fr, warnRead, 1);
    read.groups.forEach((g, i) => { if (g.holders.length && g.holders.length < 2 && kind.intervals !== 'none') warnings.push({ code: 'too-few-holders', group: i }); });
    const op = iv.place === 'behind' ? { opacity: BEHIND } : undefined;
    const iPart = ['interval', ov(fig, 'interval').hidden ? '' : intv, op], sPart = ['summary', ov(fig, 'summary').hidden ? '' : avg, op];
    const parts = see ? [['holders', big], ['points', pts], iPart, sPart] : iv.place === 'behind' ? [iPart, sPart, ['holders', big], ['points', pts]] : [['holders', big], iPart, sPart, ['points', pts]];
    const svg = finish(fig, fr, read.titles.desc, parts);
    return { ok: true, svg, numbers, kind, interval: iv, layout, frame: fr, warnings };
  }

  /* ---------- paired: before-and-after lines (row 2) ----------
     data: { groups: [{ name, values }] } with two or more sides, the k-th value of every side from the same one
     (matched by the caller, by subject). Each one's values are joined by a thin line; the side means are joined by a
     bold line (the medians with options.average 'median'; options.intervals 'ci95' adds each mean's 95% CI bar, 29 Nov 2026).
     Without it no interval on each side: it would not show the paired effect (CF05); `diff` draws that. Points sit
     exactly at their side (no sideways spread, so the lines meet them); ties take the see-through treatment. */
  function paired(fig, data, lookIn) {
    const read = G.readGroups(data);
    if (!read.ok) return read;
    if (read.groups.length < 2) return bad('too-few-sides');
    const n = read.groups[0].values.length;
    if (read.groups.some(g => g.values.length !== n)) return bad('unequal-pairs');
    const o = fig.options || {};
    /* the mean with its 95% CI bar (a rank test draws the median line only: no interval) */
    if (o.intervals !== undefined && o.intervals !== null && o.intervals !== 'none' && !(o.intervals === 'ci95' && (o.average === undefined || o.average === null || o.average === 'mean'))) return bad('option-not-allowed');
    const kind = G.summaryKind({ average: o.average, intervals: o.intervals === 'ci95' ? 'ci95' : 'none' });
    if (!kind.ok) return kind;
    const S = stats();
    const numbers = read.groups.map(g => G.summarise(g.values, kind));
    const differences = read.groups.slice(1).map(g => { const dd = S.describe(g.values.map((v, k) => v - read.groups[0].values[k])); return { n: dd.n, mean: dd.mean, lo: dd.ci ? dd.ci[0] : null, hi: dd.ci ? dd.ci[1] : null }; });
    const ends = [];
    for (const g of read.groups) for (const v of g.values) ends.push(v);
    for (const s of numbers) for (const v of [s.lo, s.hi]) if (v !== null && v !== undefined) ends.push(v);
    const fr = frameFor(fig, read.groups.map(g => g.name), ends, read.titles, lookIn, 0, numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = mm(st.points.size), Sv = F.svg;
    // which ones are drawn: all, or above MAX_POINTS an even pick ordered by the first side (both extremes kept)
    const keep = read.total > G.MAX_POINTS ? Math.max(2, Math.floor(G.MAX_POINTS / read.groups.length)) : n;
    const who = keep >= n ? read.groups[0].values.map((v, k) => k) : shownIndex(read.groups[0].values, n * G.MAX_POINTS / keep);
    const xs = read.groups.map((g, i) => fr.x(i));
    let lines = '';
    if (!ov(fig, 'lines').hidden) for (const k of who) lines += `<path${Sv.attrs({ d: 'M' + read.groups.map((g, i) => Sv.num(xs[i]) + ' ' + Sv.num(fr.y(g.values[k]))).join('L'), fill: 'none', stroke: ov(fig, 'lines').colour || look.ink, 'stroke-width': st.lines.data * 0.5, 'stroke-opacity': 0.45 })}/>`;
    const ink = ov(fig, 'summary').colour || look.ink, half = mm(1.2);
    let avg = `<path${Sv.attrs({ d: 'M' + numbers.map((s, i) => Sv.num(xs[i]) + ' ' + Sv.num(fr.y(s.at))).join('L'), fill: 'none', stroke: ink, 'stroke-width': st.lines.data * 2.5, 'stroke-linejoin': 'round' })}/>`;
    numbers.forEach((s, i) => { avg += Sv.line(xs[i] - half, fr.y(s.at), xs[i] + half, fr.y(s.at), ink, st.lines.data * 2.5); });
    /* the 95% CI bar of each mean, with caps, in the interval's ink */
    if (kind.intervals === 'ci95') {
      const inkI = ov(fig, 'interval').colour || look.ink;
      numbers.forEach((s, i) => { if (s.lo !== null && s.hi !== null) avg += G.drawInterval('caps', xs[i], fr.y(s.at), fr.y(s.lo), fr.y(s.hi), { ink, inkI, colour: inkI, bg: look.background, w: st.lines.bar, wd: st.lines.data, k: grow(st) }).interval; });
    }
    const layout = read.groups.map((g, i) => {
      const pts = who.map(k => ({ x: xs[i], y: fr.y(g.values[k]) }));
      return { points: pts, overlapping: F.points.overlaps(pts.map(() => 0), pts.map(p => p.y), d), squeezed: false, mean: fr.y(numbers[i].at) };
    });
    const pts = pointsSvg(fig, st, look, layout, d, false);
    const warnings = P.groupWarnings(fr, read, 2);
    const svg = finish(fig, fr, read.titles.desc, [['lines', lines], ['summary', ov(fig, 'summary').hidden ? '' : avg], ['points', pts]]);
    return { ok: true, svg, numbers, differences, shown: who, layout, frame: fr, warnings };
  }

  /* ---------- diff: difference with its 95% CI (rows 1, 2 and 3) ----------
     data.paired true: two sides of equal length, matched by position; the differences (second minus first) are drawn
     as dots with their mean and 95% CI (the paired t interval). Two more for a paired diff (3 Dec 2026, the Result page's panel):
     data.summary { at, lo, hi } is an estimate and its interval worked out elsewhere (Tally's engine: the Hodges-Lehmann estimate, the
     ratio), drawn in place of the mean and its interval (lo and hi both null: the line alone); data.ratio true draws each pair's ratio
     (second over first, every value above zero) and the dashed line at 1. Otherwise: each side after the first minus the first
     (the control), as the difference of means with its Welch 95% CI (Tally's default two-group test), no points.
     A dashed line marks zero (no difference). Categories are "<side> − <first side>" (the names are data). */
  const MINUS = '−';
  function diff(fig, data, lookIn) {
    if (data && typeof data === 'object' && data.paired !== undefined && typeof data.paired !== 'boolean') return bad('bad-input');
    const read = G.readGroups(data);
    if (!read.ok) return read;
    if (read.groups.length < 2) return bad('too-few-sides');
    const kind = G.summaryKind(fig.options);
    if (!kind.ok) return kind;
    if (kind.average !== 'mean' || kind.intervals !== 'ci95') return bad('option-not-allowed');
    const iv = intervalStyle(fig);
    if (!iv.ok) return iv;
    const g0 = read.groups[0];
    if (data.paired) {
      if (read.groups.length !== 2) return bad('too-many-sides');
      const g1 = read.groups[1];
      if (g1.values.length !== g0.values.length) return bad('unequal-pairs');
      if (data.ratio !== undefined && typeof data.ratio !== 'boolean') return bad('bad-input');
      const ratio = data.ratio === true, s = data.summary, num = v => typeof v === 'number' && Number.isFinite(v);
      let given = null;
      if (s !== undefined && s !== null) {
        if (typeof s !== 'object' || !num(s.at) || !((s.lo === null && s.hi === null) || (num(s.lo) && num(s.hi) && s.lo <= s.at && s.at <= s.hi))) return bad('bad-input');
        given = { at: s.at, lo: s.lo, hi: s.hi };
      }
      if (ratio && !(g0.values.every(v => v > 0) && g1.values.every(v => v > 0))) return bad('ratio-not-above-zero');
      const dv = g1.values.map((v, k) => (ratio ? v / g0.values[k] : v - g0.values[k]));
      const label = (g1.name + ' ' + (ratio ? '/' : MINUS) + ' ' + g0.name).slice(0, P.MAX_NAME);
      const r = dotsMore(fig, { yTitle: data.yTitle, xTitle: data.xTitle, desc: data.desc, groups: [{ name: label, values: dv }] }, lookIn, iv, { zero: true, ref: ratio ? 1 : 0, given });
      if (r.ok) { r.differences = dv; r.ref = ratio ? 1 : 0; }
      return r;
    }
    const S = stats();
    const numbers = read.groups.slice(1).map(g => {
      const w = S.welch(g.values, g0.values);
      if (!w.ok && w.status === 'overflow') return null;   /* stats.js refuses arithmetic that overflows */
      return w.ok ? { n1: w.n1, n2: w.n2, at: w.diff, lo: w.ci[0], hi: w.ci[1], df: w.df } : { n1: g.values.length, n2: g0.values.length, at: null, lo: null, hi: null, df: null };
    });
    if (numbers.includes(null) || !finiteSummaries(numbers)) return bad('not-finite');
    const ends = [0];
    for (const s of numbers) if (s.at !== null) ends.push(s.at, s.lo, s.hi);
    const cats = read.groups.slice(1).map(g => (g.name + ' ' + MINUS + ' ' + g0.name).slice(0, P.MAX_NAME));
    const fr = frameFor(fig, cats, ends, read.titles, lookIn, 0, numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const st = fig.style, look = fr.look, d = mm(st.points.size);
    const shape = iv.shape || 'caps', ink = ov(fig, 'summary').colour || look.ink, inkI = ov(fig, 'interval').colour || look.ink;
    let intv = '', est = '';
    const warnings = [];
    const layout = numbers.map((s, i) => {
      if (s.at === null) { warnings.push({ code: 'too-few-values', group: i + 1 }); return { mark: null }; }
      const x = fr.x(i), m = drawInterval(shape, x, fr.y(s.at), fr.y(s.lo), fr.y(s.hi), { ink, inkI, colour: st.colours[(i + 1) % st.colours.length], bg: look.background, w: st.lines.bar, wd: st.lines.data, k: grow(st) });
      intv += m.interval; est += m.mean;
      return { mark: { x, at: fr.y(s.at), lo: fr.y(s.lo), hi: fr.y(s.hi), boxes: m.boxes } };
    });
    const t = fr.yTicks, a = Math.min(t.from, t.to), b = Math.max(t.from, t.to);
    numbers.forEach((s, i) => { if (s.at !== null && [s.at, s.lo, s.hi].some(v => v < a || v > b)) warnings.push({ code: 'outside-axis', group: i + 1 }); });
    if (fr.cut) warnings.push({ code: 'axis-cut', group: null, low: fr.cut.low, high: fr.cut.high });   // F4
    const zero = ov(fig, 'zero').hidden ? '' : F.svg.line(fr.plot.x, fr.y(0), fr.plot.x + fr.plot.w, fr.y(0), look.ink, st.lines.axis * 0.75, { 'stroke-dasharray': '3 2' });
    const svg = finish(fig, fr, read.titles.desc, [['zero', zero], ['interval', ov(fig, 'interval').hidden ? '' : intv], ['summary', ov(fig, 'summary').hidden ? '' : est]]);
    return { ok: true, svg, numbers, layout, frame: fr, warnings };
  }

  Object.assign(G, { dots, dotsBeside, holder, paired, diff, intervalStyle, drawInterval, columns, PLACES, SHAPES, BY_SHAPES, MAX_LEVELS, MAX_HOLDERS, MIN_IN_HOLDER });

  /* ---------- paired `by` (row 2b, crossover lines; F3 task 3) ----------
     data.by: one text per individual (the k-th entry belongs to the k-th value of every side), for example which
     treatment came first. Each level has its own colour, dash and point shape (colour is never the only cue), and a
     key above the plot. `byLevel` returns, per level, the differences of each side from the first with their paired
     95% t interval (stats.describe), so an order effect can be seen and checked. Without data.by the output is task
     2's paired graph, byte for byte. At most MAX_LEVELS levels (`too-many-levels`). */
  const DASHES = [null, '4 2', '1 1.5', '6 2 1 2'];
  const pairedPlain = G.paired;
  function pairedBy(fig, data, lookIn) {
    if (!data || typeof data !== 'object' || data.by === undefined || data.by === null) return pairedPlain(fig, data, lookIn);
    const base = pairedPlain(fig, Object.assign({}, data, { by: undefined }), lookIn);
    if (!base.ok) return base;
    const read = G.readGroups(data), n = read.groups[0].values.length;
    if (!Array.isArray(data.by) || data.by.length !== n) return bad('bad-input');
    const levels = [], codes = [];
    for (const b of data.by) {
      if (typeof b !== 'string' || b.length > P.MAX_NAME) return bad('bad-input');
      let k = levels.indexOf(b);
      if (k < 0) { if (levels.length >= MAX_LEVELS) return bad('too-many-levels'); levels.push(b); k = levels.length - 1; }
      codes.push(k);
    }
    const S = stats(), st = fig.style, W = mm(fig.size.w), d = mm(st.points.size), Sv = F.svg;
    const byLevel = levels.map((name, L) => {
      const idx = codes.map((c, k) => (c === L ? k : -1)).filter(k => k >= 0);
      return { level: name, n: idx.length, differences: read.groups.slice(1).map(g => {
        const dd = S.describe(idx.map(k => g.values[k] - read.groups[0].values[k]));
        return { n: dd.n, mean: dd.mean, lo: dd.ci ? dd.ci[0] : null, hi: dd.ci ? dd.ci[1] : null };
      }) };
    });
    if (!byLevel.every(b => b.differences.every(x => Number.isFinite(x.mean) && [x.lo, x.hi].every(v => v === null || Number.isFinite(v))))) return bad('not-finite');
    // the key: a short line in the level's dash and colour, the level's mark, its name
    const sample = mm(4), size = st.sizes.legend;
    const wrap = width => {
      const rows = [[]];
      let used = 0;
      for (let k = 0; k < levels.length; k++) {
        const w = sample + 2 + F.text.width(levels[k], size) * 1.03 + 6;
        if (used > 0 && used + w > width) { rows.push([]); used = 0; }
        rows[rows.length - 1].push({ k, x: used }); used += w;
      }
      return rows;
    };
    let rows = ov(fig, 'legend').hidden ? [] : wrap(W - 4);   // review: no room is kept for a hidden key
    const rowH = Math.max(d, F.text.capHeight(size) + F.text.descent(size)) + 3, keyH = rows.length ? rows.length * rowH + 2 : 0;
    const ends = [];
    for (const g of read.groups) for (const v of g.values) ends.push(v);
    const fr = frameFor(fig, read.groups.map(g => g.name), ends, read.titles, lookIn, keyH, base.numbers.map(s => s.at));
    if (!fr.ok) return fr;
    const look = fr.look, xs = read.groups.map((g, i) => fr.x(i)), who = base.shown;
    const colourOf = L => st.colours[L % st.colours.length];
    let lines = '';
    if (!ov(fig, 'lines').hidden) for (const k of who) {
      const L = codes[k], a = { d: 'M' + read.groups.map((g, i) => Sv.num(xs[i]) + ' ' + Sv.num(fr.y(g.values[k]))).join('L'), fill: 'none', stroke: ov(fig, 'lines').colour || colourOf(L), 'stroke-width': st.lines.data * 0.6, 'stroke-opacity': 0.7 };
      if (DASHES[L]) a['stroke-dasharray'] = DASHES[L];
      lines += `<path${Sv.attrs(a)}/>`;
    }
    const ink = ov(fig, 'summary').colour || look.ink, half = mm(1.2), numbers = base.numbers;
    let avg = `<path${Sv.attrs({ d: 'M' + numbers.map((s, i) => Sv.num(xs[i]) + ' ' + Sv.num(fr.y(s.at))).join('L'), fill: 'none', stroke: ink, 'stroke-width': st.lines.data * 2.5, 'stroke-linejoin': 'round' })}/>`;
    numbers.forEach((s, i) => { avg += Sv.line(xs[i] - half, fr.y(s.at), xs[i] + half, fr.y(s.at), ink, st.lines.data * 2.5); });
    const layout = read.groups.map((g, i) => {
      const pts = who.map(k => ({ x: xs[i], y: fr.y(g.values[k]) }));
      return { points: pts, levels: who.map(k => codes[k]), overlapping: F.points.overlaps(pts.map(() => 0), pts.map(p => p.y), d), squeezed: false, mean: fr.y(numbers[i].at) };
    });
    const pts = pointsSvg(fig, st, look, layout, d, false);
    let keySvg = '';
    if (!ov(fig, 'legend').hidden) {
      // as dots `by`: the key starts over the plot (clear of the y labels) when it fits there in the rows kept for it
      const k0 = ov(fig, 'legend'), atPlot = wrap(W - fr.plot.x - look.margin);
      let x0Key = look.margin;
      if (atPlot.length === rows.length) { rows = atPlot; x0Key = fr.plot.x; }
      rows.forEach((row, ri) => {
        const cy = look.margin + ri * rowH + rowH / 2;
        for (const it of row) {
          const x0 = x0Key + it.x, a = { stroke: colourOf(it.k) };
          keySvg += Sv.line(x0, cy, x0 + sample, cy, colourOf(it.k), st.lines.data * 0.9, DASHES[it.k] ? { 'stroke-dasharray': DASHES[it.k] } : undefined);
          keySvg += F.draw.mark(BY_SHAPES[it.k], x0 + sample / 2, cy, d, F.draw.pointPaint(st, a.stroke, look, null));
          keySvg += Sv.text(x0 + sample + 2, cy + F.text.capHeight(size) / 2, levels[it.k], { size: k0.size || size, colour: k0.colour || look.ink });
        }
      });
    }
    const parts = [['lines', lines], ['summary', ov(fig, 'summary').hidden ? '' : avg], ['points', pts]];
    if (keySvg) parts.push(['legend', keySvg]);
    const svg = finish(fig, fr, read.titles.desc, parts);
    return { ok: true, svg, numbers, differences: base.differences, byLevel, levels, shown: who, layout, frame: fr, warnings: P.groupWarnings(fr, read, 2) };
  }
  G.paired = pairedBy;
  G.pairedPlain = pairedPlain;
  G.DASHES = DASHES;
})(typeof globalThis !== 'undefined' ? globalThis : this);

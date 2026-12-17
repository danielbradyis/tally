/* Tally figures, one call for a whole graph (Oscail Office; editor part 1, 19 November 2026).
   F.make(description, data) -> { ok, svg, w, h, points, numbers, pairs, warnings } or { ok: false, reason }.
   description: plain JSON, every part optional but `graph` (see DEFAULTS below). data: { groups: [{ name, values }],
   yTitle }. The screen that edits a figure keeps only the description; this file knows nothing about any screen.
   The look is the one agreed on 19 November 2026 (figure-style-compare-2026-11-19): interval bracket beside the
   points, bold group names, a plain continuous base line, large text, brackets with Holm-adjusted P above the plot.
   The graphs themselves are drawn by graphs.js and graphs-more.js; this file sets up the record, sizes the figure so
   the groups stand close together, and adds the P brackets. Load after stats.js (read only), graphs.js and graphs-more.js.
   File name: figure.js (not make.js, which is the style-compare drawing script).
   Editor revision (19 November 2026, Daniel's review):
   - points may be see-through with a thin darker outline of their own colour and no white ring (points.alpha,
     points.outline 'darker'), and a box may be pale (box.ink), so the points over it stay the main thing. The caller
     asks for these; the defaults draw as before. Sources: Weissgerber 2015 (show the points), Wilke, "Fundamentals
     of Data Visualization", the chapter on overlapping points (partial transparency), Krzywinski and Altman 2014 (box plots);
   - `nudges` { "<group>:<point>": mm } draws a point a little to the left or right (at most NUDGE mm, and never onto
     the y axis). Drawing only: values, summaries and P values are worked out before and without them;
   - the y axis, when the person has not set it, starts at a round value just below the data (zero only for bars: a
     bar's length is read from zero) and keeps room for a whole point above the highest and below the lowest value,
     so no point meets an axis;
   - `key` { show, text }: one small line under the graph saying what the summary mark is (the words come from the caller);
   - three more graphs: pairs (before-and-after lines, graphs-more.js), hist and pie (graphs-extra.js).
   Panels (editor part 2, 19 November 2026): `lines` { axis, data } sets the line weights (pt), so a panel can give
   every figure on a page the same ones (panel.js). The defaults draw as before.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const GRAPHS = ['dots', 'box', 'violin', 'diff', 'bardots', 'bar', 'pairs', 'hist', 'pie'];
  const OWN = ['bardots', 'bar', 'pairs', 'hist', 'pie'];   // drawn here or by a function the figure record has no id for
  const NUDGE = 2.5;                    // mm: the furthest a point may be drawn from where the swarm put it
  const BARS = ['bardots', 'bar'];   // a bar from the axis start to each mean: with every point (bardots) or alone (bar)
  const NOW = '2026-01-01T00:00:00Z';   // the record is rebuilt on every call; a fixed time keeps the SVG stable
  const MAX_PAIR_GROUPS = 4;            // 6 brackets at most; more would bury the graph
  const DEFAULTS = {
    graph: 'dots',
    name: '',
    size: { h: 70, groupWidth: 17, w: null },            // mm; w null: the width follows the number of groups (17, was 18: groups closer, Daniel 22 Nov; narrower stacks the P brackets of neighbours)
    text: { tick: 8, group: 8, title: 9, p: 8 },          // pt: axis numbers, group names, axis titles, P values (journal sizes at 89 mm, Daniel 4 Dec 2026: "1, journal sizes with zoom"; replaces the 1 Dec 16 and 12 pt)
    titles: { y: null, x: null },                         // y null: the data's own title; x null or '': no x title
    rich: {},                                             // formatted words (Part B): { 'y-title': runs, 'x-title': runs, 'x-labels': [runs per group drawn] }
    groupNames: { bold: true },
    yAxis: { from: null, to: null, step: null, cut: false, offset: 0 },
    points: { shape: 'circle', size: 1.7, fill: 'group', outline: 'surface', outlineWidth: null, alpha: null, spread: 'swarm' },   // outlineWidth null: the module's own; outline 'darker': a darker shade of each point's own colour; alpha null: solid
    box: { ink: null },                                   // box graph: the colour of the box and whiskers; null: the figure's ink
    nudges: null,                                         // { "0:3": 1.2 }: mm to the right (left when negative), drawing only
    key: { show: true, text: null },                      // text null or '': no key
    words: { count: '' },                                 // hist: the title of the count axis
    colours: null,                                        // null: Okabe-Ito in the agreed order
    marks: null,                                          // { groups: { "0": {...} }, points: { "0:3": {...} } }
    interval: { shape: 'bracket', place: 'beside' },
    comparisons: 'pairs',                                 // 'pairs' or 'none'
    pMarks: 'exact',                                      // above each bracket: 'exact' P or 'stars' (STARS; Daniel's DECISIONS 5 Dec 2026: Exact, Stars or Off, Off being comparisons 'none'); anything else: exact
    average: null,                                        // dots and pairs graphs: 'median' marks the medians (with their quartiles on dots), for rank tests; null: the means
    unitLines: false,                                     // dots graph: a thin light-grey line joins each unit's points across the columns (values[i] of every column is one unit); paired and repeated figures
    intervals: null,                                      // pairs graph: 'ci95' draws each mean's 95% CI bar; dots graph: 'sd' or 'none' (null: 95% CI for a mean, quartiles for a median)
    lines: { axis: 1.6, data: 1 },                        // pt (style A, Daniel 30 Nov 2026: axes 1.6 pt): axes, ticks, brackets and bar outlines; summary marks and data lines (a panel sets both for all its figures)
    brackets: { tier: 0, ends: 'short' },                 // tier: mm added between stacked P bracket tiers (the figure page asks for 0.8, UI review 22 Nov); ends: 'flat' (none), 'short' (1.4 mm) or 'long' (down to the data; Daniel, 5 Dec 2026)
    // figure menu (28 Nov 2026, still 05): a legend of the groups, each with its own mark; names null: the groups' own
    legend: { show: false, place: 'below', names: null, size: null, frame: true, order: 'graph' },
    links: null,                                          // [{ a: "g:k", b: "g:k", style, colour, width, arrow, label }]: lines between two points (still 08), drawing only
    refs: null,                                           // { average, value, range }: reference lines across the plot (still 11); see refLines
    labels: null,                                         // { "<group>:<point>": "text" }: a word beside a point (still 04); drawing only
    labelPos: null,                                       // { "<group>:<point>": { dx, dy } }: mm offset for a dragged point label; drawing only
  };
  const HUES = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#f0e442', '#000000'];   // Okabe-Ito, blue first (stats screen 09)
  const bad = reason => ({ ok: false, reason });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const mm = v => F.units.mmToPt(v), toMm = pt => pt / F.units.mmToPt(1);
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const darker = hex => (HEX.test(hex) ? '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * 0.6).toString(16).padStart(2, '0')).join('') : '#000000');
  const tidy = v => Number(v.toPrecision(12));
  function niceStep(span, count) { const raw = span / Math.max(1, count), mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; }

  function merged(d) {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) {
      const dv = DEFAULTS[k], v = d[k];
      out[k] = isObj(dv) ? Object.assign({}, dv, isObj(v) ? v : null) : (v === undefined ? dv : v);
    }
    return out;
  }

  function record(d, preset, w, h, groups) {
    const fig = F.model.newFigure({ id: 'figure', analysis: 'figure', name: String(d.name || '').slice(0, 200), graph: OWN.includes(d.graph) ? 'dots' : d.graph, preset, now: NOW, data: {} });
    fig.size = { w, h, plotW: null, plotH: null };
    const st = fig.style, t = d.text;
    st.sizes.tick = t.tick; st.sizes.axis = t.title;
    st.lines.axis = d.lines.axis; st.lines.tick = d.lines.axis; st.lines.bar = d.lines.data; st.lines.data = d.lines.data;
    /* style A (Daniel, 30 Nov 2026): one blue for a plain plot, the group names say which is which; a shown key, or a pie, needs a colour for each */
    st.colours = Array.isArray(d.colours) && d.colours.length ? d.colours.slice() : d.legend.show === true || d.graph === 'pie' ? HUES.slice(0, Math.max(1, Math.min(groups, HUES.length))) : [HUES[0]];
    const base = ['circle', 'square', 'triangle', 'diamond'].includes(d.points.shape);
    const soft = d.points.outline === 'darker';
    Object.assign(st.points, { shape: base ? d.points.shape : 'circle', size: d.points.size, fill: d.points.fill, outline: soft ? 'group' : d.points.outline, spread: d.points.spread });
    if (fin(d.points.alpha) && d.points.alpha >= 0.2 && d.points.alpha <= 1) st.points.alpha = d.points.alpha;
    if (d.graph === 'bar') { st.interval = { shape: 'caps', place: 'over' }; fig.overrides.points = { hidden: true }; }
    else if (d.interval && d.graph !== 'box' && d.graph !== 'violin') st.interval = { shape: d.interval.shape, place: d.interval.place };
    if (d.graph === 'pairs' || d.graph === 'dots') { if (d.average === 'median' || d.average === 'geometric') fig.options.average = d.average; }
    if (d.graph === 'pairs' && d.intervals === 'ci95' && d.average !== 'median') fig.options.intervals = 'ci95';
    // error bars on a dots graph (Daniel, 4 Dec 2026): SD with a mean, or none; a median keeps its quartiles (summaryKind refuses a mean with quartiles or a median with an SD)
    if (d.graph === 'dots' && ((d.intervals === 'sd' && d.average !== 'median') || d.intervals === 'none')) fig.options.intervals = d.intervals;
    if ((d.graph === 'box' || d.graph === 'violin') && isObj(d.box) && HEX.test(d.box.ink)) { fig.overrides.summary = { colour: d.box.ink }; fig.overrides.interval = { colour: d.box.ink }; }
    if (isObj(d.marks) && d.graph !== 'diff') st.marks = JSON.parse(JSON.stringify(d.marks));
    // a shape or border width for every point that style.points cannot hold goes to each group's own entry
    const every = {};
    if (!base) every.shape = d.points.shape;
    if (fin(d.points.outlineWidth)) every.outlineWidth = d.points.outlineWidth;
    if ((Object.keys(every).length || soft) && d.graph !== 'diff') {
      const m = st.marks = isObj(st.marks) ? st.marks : {};
      m.groups = isObj(m.groups) ? m.groups : {};
      for (let g = 0; g < groups; g++) {
        const own = isObj(m.groups[g]) ? m.groups[g] : null, e = Object.assign({}, every);
        // the outline is a darker shade of what is inside it: the group's colour, or the fill the person chose
        if (soft) { const c = own && HEX.test(own.fill) ? own.fill : HEX.test(d.points.fill) ? d.points.fill : st.colours[g % st.colours.length]; e.outline = darker(c); }
        m.groups[g] = Object.assign(e, own);
      }
      if (soft && isObj(m.points)) for (const k of Object.keys(m.points)) { const p = m.points[k]; if (isObj(p) && HEX.test(p.fill) && !p.outline) p.outline = darker(p.fill); }
    }
    // sideways nudges: drawing only (draw.js `styled` reads marks.points[key].dx)
    if (isObj(d.nudges) && ['dots', 'box', 'violin', 'bardots'].includes(d.graph)) {
      const m = st.marks = isObj(st.marks) ? st.marks : {};
      m.points = isObj(m.points) ? m.points : {};
      for (const k of Object.keys(d.nudges)) {
        const v = d.nudges[k];
        if (!/^\d{1,3}:\d{1,6}$/.test(k) || !fin(v)) continue;
        m.points[k] = Object.assign({}, isObj(m.points[k]) ? m.points[k] : null, { dx: Math.max(-NUDGE, Math.min(NUDGE, v)) });
      }
    }
    const y = d.yAxis;
    Object.assign(st.ticks.y, { from: fin(y.from) ? y.from : null, to: fin(y.to) ? y.to : null, step: fin(y.step) && y.step > 0 ? y.step : null, cut: y.cut === true });
    if (y.scale === 'log') st.ticks.y.scale = 'log';   /* a log axis (the log tests' figures, 7 Dec 2026) */
    if (fin(y.offset) && y.offset !== 0) st.ticks.y.offset = y.offset;
    if (Number.isInteger(y.decimals) && y.decimals >= 0 && y.decimals <= 6) st.ticks.y.decimals = y.decimals;
    st.ticks.x.len = 0;   // a plain base line: no tick under a group's name
    fig.overrides['x-labels'] = d.groupNames.bold ? { size: t.group, bold: true } : { size: t.group };
    // axis titles take the group names' weight (bold, figure style A, Daniel 30 Nov; "consistent size", x as the y, Daniel 1 Dec)
    const tb = d.groupNames.bold ? { bold: true } : {};
    fig.overrides['y-title'] = typeof d.titles.y === 'string' ? Object.assign({ text: d.titles.y.slice(0, 200) }, tb) : Object.assign({}, tb);
    if (typeof d.titles.x === 'string' && d.titles.x.trim()) fig.overrides['x-title'] = Object.assign({ text: d.titles.x.slice(0, 200) }, tb);
    else fig.overrides['x-title'] = { hidden: true };
    /* formatted words (Part B): drawn by the axis only while they are the words drawn (core.js rich.fits) */
    const R = isObj(d.rich) ? d.rich : {};
    for (const id of ['y-title', 'x-title']) if (Array.isArray(R[id]) && !fig.overrides[id].hidden) fig.overrides[id].runs = R[id];
    if (Array.isArray(R['x-labels'])) fig.overrides['x-labels'].runs = R['x-labels'].slice(0, 200).map(x => (Array.isArray(x) ? x : null));
    return fig;
  }

  /* Welch's t test for every pair of groups (the paired t test for before-and-after lines), Holm-adjusted (as the agreed drawing). Null when not asked for, not
     possible (a group under 2 values) or too many groups. */
  function pairTests(d, groups) {
    if (d.comparisons !== 'pairs' || ['diff', 'hist', 'pie'].includes(d.graph) || groups.length < 2 || groups.length > MAX_PAIR_GROUPS) return null;
    const S = root.Stats;
    if (!S || !S.welch || !S.holm) return null;
    const pairs = [], raw = [];
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      const r = d.graph === 'pairs' ? (S.pairedT ? S.pairedT(groups[a].values, groups[b].values) : null) : S.welch(groups[a].values, groups[b].values);
      if (!r || !r.ok || !fin(r.p)) return null;
      pairs.push({ a, b }); raw.push(r.p);
    }
    const adj = S.holm(raw);
    return pairs.map((p, k) => Object.assign(p, { p: adj[k], raw: raw[k] }));
  }
  /* the P of a bracket as the text beside the figure gives it (job text-fixes, 2 Dec 2026; was two decimals, 0.10 beside the text's
     0.098): the engine's shown digits (engine/results/results.mjs pDisplay: 2 significant figures, '1.0' at 1, a floor of 1e-15),
     written as every Result page writes P (families/registry.js P.text: 9.1 × 10⁻⁸). The figure's Welch and Holm P is the engine's. */
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  function pText(p) {
    const below = !(p >= 1e-15), shown = below ? '1e-15' : p >= 1 ? '1.0' : p.toPrecision(2), R = root.TallyResultFamilies;
    const sci = t => { const m = /^(\d+(?:\.\d+)?)e([-+]?\d+)$/i.exec(t); return m ? `${m[1]}\u00a0×\u00a010${String(Number(m[2])).replace(/./g, c => SUP[c])}` : t; };
    /* below 0.001 a figure prints "P < 0.001", as journals do (job figure-words, 5 Dec 2026; APA 7th ed. 6.36; registry.js P.cell) */
    if (below || p < 0.001) return '<\u00a00.001';
    const v = R && R.P ? R.P.text(p, shown, below) : sci(shown);
    return v.startsWith('<') ? v : '= ' + v;
  }
  /* Stars (DECISIONS 5 Dec 2026: "P on figures: user picks Exact, Stars (* to ****) or Off"): * P < 0.05, ** P < 0.01,
     *** P < 0.001, **** P < 0.0001 (the GraphPad-style four levels, stated in the caption); P of 0.05 or more: ns.
     The P is the bracket's own (Welch, Holm-adjusted), so the stars never disagree with the exact P. */
  const STARS = [[0.0001, '****'], [0.001, '***'], [0.01, '**'], [0.05, '*']];
  /* "ns" is a word, so it goes through the page's tr() when the page has one (trial-gaps h, 5 Dec 2026); the figure code alone keeps it */
  const trWord = w => (root.TALLY_T && typeof root.TALLY_T.tr === 'function' ? root.TALLY_T.tr(w) : w);
  const starOf = p => { for (const [t, s] of STARS) if (p < t) return s; return trWord('ns'); };
  const starsOn = d => d.pMarks === 'stars';
  /* the words above one bracket, as plain text (for widths) */
  const markText = (p, d) => (starsOn(d) ? starOf(p) : 'P ' + pText(p));

  /* Levels for the brackets: narrow pairs lowest; a bracket takes the lowest level where neither its line nor its
     words meet another's. cx: the centre of each group (pt). Returns the pairs with x1, x2, tx (pt) and level. */
  function placeBrackets(pairs, cx, size, d) {
    const inset = mm(0.6), padW = mm(0.4);
    const list = pairs.map(p => {
      const x1 = cx[p.a] + inset, x2 = cx[p.b] - inset, tw = (F.text.width(markText(p.p, d), size) * 1.03) / 2 + padW, mid = (x1 + x2) / 2;
      return Object.assign({}, p, { x1, x2, tx: mid, lo: Math.min(x1 - padW, mid - tw), hi: Math.max(x2 + padW, mid + tw), span: p.b - p.a });
    }).sort((p, q) => p.span - q.span || p.a - q.a);
    const levels = [];
    for (const p of list) {
      let lv = 0;
      while (levels[lv] && levels[lv].some(q => p.lo < q.hi && q.lo < p.hi)) lv++;
      (levels[lv] = levels[lv] || []).push(p); p.level = lv;
    }
    return { list, levels: levels.length };
  }

  const inner = svg => svg.slice(svg.indexOf('/>', svg.indexOf('</desc>')) + 2, svg.length - '</svg>'.length);

  /* The y axis when the person has not set it (editor revision). probe: a first drawing with the module's automatic
     axis. Returns the yAxis part to draw with: `from` a round value just below the data (zero for bars; never a
     negative number for data that are all zero or more: there the axis line runs a little below its zero), `to` a
     round value above, both far enough from the data for a whole point (and its outline) to stand clear. */
  function autoAxis(d, data, probe, lost) {
    const y = d.yAxis, k = probe.frame && probe.frame.yTicks;
    if (!k || k.scale === 'log' || (fin(y.from) && fin(y.to))) return y;
    let lo = Infinity, hi = -Infinity;
    const see = v => { if (fin(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    if (d.graph !== 'diff') for (const g of data.groups) for (const v of g.values) see(v);
    /* a paired diff draws a dot for each pair, so the axis holds them too; its dashed line is at 0, or at 1 for ratios */
    if (d.graph === 'diff') { see(fin(probe.ref) ? probe.ref : 0); if (data.paired === true) for (const v of probe.differences || []) see(v); }
    if (!['box', 'violin', 'pairs'].includes(d.graph)) for (const s of probe.numbers || []) if (s) { see(s.at); see(s.lo); see(s.hi); }
    for (const r of refLines(d, data)) see(r.at);   // a reference line always lies inside the axis
    if (!(hi >= lo)) return y;
    const bars = BARS.includes(d.graph);
    // the one value-axis rule (core.js, F.ticks.valueAxis): zero for bars and for data near zero, a close range otherwise, the top at the first nice tick
    const ax = F.ticks.valueAxis(lo, hi, { bars, from: y.from, to: y.to, step: y.step });
    if (!ax || !(ax.to > ax.from)) return y;
    let from = ax.from, to = ax.to;
    const step = ax.step;
    /* a diff graph's dashed line (0, or 1 for ratios) never lies on the axis line, where it cannot be seen (Q244, 3 Dec 2026):
       when the chosen axis ends exactly at it, that end moves one step further; an end the person set is kept */
    if (d.graph === 'diff') {
      const r = fin(probe.ref) ? probe.ref : 0, near = v => Math.abs(v - r) <= step * 1e-9;
      if (!fin(y.from) && near(from)) from = Number((from - step).toPrecision(12));
      if (!fin(y.to) && near(to)) to = Number((to + step).toPrecision(12));
    }
    return Object.assign({}, y, { from, to, step: fin(y.step) && y.step > 0 ? y.step : step });
  }

  /* The legend (still 05): each group's mark and name, in the graph's order or A to Z; below the graph in rows that fit
     its width, at the right in one column, or inside the plot at its top right. Names are the person's own where typed
     (text only, escaped when drawn). Returns null when there is none to draw. Sizes in pt. */
  function legendBox(d, data, wMm) {
    const L = d.legend;
    if (!isObj(L) || L.show !== true || ['diff', 'hist', 'pie'].includes(d.graph) || !data.groups.length) return null;
    const place = ['right', 'inside'].includes(L.place) ? L.place : 'below', size = fin(L.size) && L.size >= 5 && L.size <= 72 ? L.size : d.text.tick;
    const names = data.groups.map((g, i) => { const own = Array.isArray(L.names) && typeof L.names[i] === 'string' ? L.names[i].replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) : ''; return own || String(g.name); });
    const order = names.map((n, i) => i);
    if (L.order === 'az') order.sort((a, b) => names[a].localeCompare(names[b]));
    const dm = Math.min(mm(d.points.size), size * 0.8), pad = L.frame === false ? 0 : mm(1.2), rowH = F.text.capHeight(size) * 1.9, gap = mm(3);
    const entries = order.map(i => ({ i, name: names[i], w: dm + mm(1.2) + F.text.width(names[i], size) * 1.03 }));
    let rows = [];
    if (place === 'below') {
      const room = mm(wMm) - mm(2.4) - 2 * pad;
      let cur = [], cw = 0;
      for (const e of entries) { const add = (cur.length ? gap : 0) + e.w; if (cur.length && cw + add > room) { rows.push(cur); cur = []; cw = 0; } cur.push(e); cw += (cur.length > 1 ? gap : 0) + e.w; }
      if (cur.length) rows.push(cur);
    } else rows = entries.map(e => [e]);
    const widthOf = r => r.reduce((a, e, k) => a + e.w + (k ? gap : 0), 0);
    return { place, size, dm, pad, rowH, gap, rows, frame: L.frame !== false, w: Math.max(...rows.map(widthOf)) + 2 * pad, h: rows.length * rowH + 2 * pad - (rowH - F.text.capHeight(size) * 1.4) };
  }
  function legendSvg(lg, at, fig, look) {
    const S = F.svg, st = fig.style;
    let out = lg.frame ? `<rect${S.attrs({ x: at.x, y: at.y, width: lg.w, height: lg.h, fill: look.background || '#ffffff', stroke: look.ink || '#000000', 'stroke-width': st.lines.axis })}/>` : '';
    lg.rows.forEach((row, r) => {
      let x = at.x + lg.pad;
      const cy = at.y + lg.pad + r * lg.rowH + F.text.capHeight(lg.size) * 0.7;
      for (const e of row) {
        const colour = st.colours[e.i % st.colours.length];
        out += F.draw.styled(fig, e.i, -1, st.points.shape, x + lg.dm / 2, cy, lg.dm, F.draw.pointPaint(st, colour, look, null));
        out += S.text(x + lg.dm + mm(1.2), cy + F.text.capHeight(lg.size) / 2, e.name, { size: lg.size });
        x += e.w + lg.gap;
      }
    });
    return S.group('legend', out);
  }

  /* The key: words broken into lines that fit `width` pt. */
  function keyLines(textIn, size, width) {
    const words = String(textIn).slice(0, 300).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? cur + ' ' + w : w;
      if (cur && F.text.width(next, size) * 1.03 > width) { lines.push(cur); cur = w; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 4);
  }

  /* Text sizes, figure size and line weights of a merged description: a reason code, or null when all are usable. */
  function check(d) {
    for (const k of ['tick', 'group', 'title', 'p']) if (!fin(d.text[k]) || d.text[k] < 2 || d.text[k] > 72) return 'bad-text-size';
    if (!fin(d.size.h) || d.size.h < 20 || d.size.h > 500 || !fin(d.size.groupWidth) || d.size.groupWidth < 4 || d.size.groupWidth > 100) return 'bad-size';
    if (d.size.w !== null && (!fin(d.size.w) || d.size.w < 20 || d.size.w > 500)) return 'bad-size';
    for (const k of ['axis', 'data']) if (!fin(d.lines[k]) || d.lines[k] < 0.25 || d.lines[k] > 4) return 'bad-line';
    return null;
  }

  /* Dashes long enough to see at print size (review, 28 Nov 2026): dashed 5 widths on, 3 off (at least 3 and 2 pt);
     dotted round dots 2.5 widths apart (at least 1.5 pt). */
  function dashOf(style, wd) {
    const S = F.svg;
    if (style === 'dashed') return { 'stroke-dasharray': S.num(Math.max(3, wd * 5)) + ' ' + S.num(Math.max(2, wd * 3)) };
    if (style === 'dotted') return { 'stroke-dasharray': S.num(wd * 0.01) + ' ' + S.num(Math.max(1.5, wd * 2.5)), 'stroke-linecap': 'round' };
    return {};
  }
  /* Reference lines (still 11): the average of every value, a line at a value the person types (with its own word),
     and the two lines of a normal range. Each { on, style 'solid'|'dashed'|'dotted', colour '#rrggbb', width pt }.
     Returns [{ at, style, colour, width, word }] in data units, or [] when none is on. */
  function refLines(d, data) {
    const R = isObj(d.refs) ? d.refs : {}, out = [], ok = v => fin(v) && Math.abs(v) < 1e15;
    const look = (r, word) => ({ style: ['dashed', 'dotted'].includes(r.style) ? r.style : 'solid', colour: HEX.test(r.colour) ? r.colour : '#000000', width: fin(r.width) ? Math.max(0.25, Math.min(4, r.width)) : d.lines.data, word: typeof word === 'string' ? word.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '' });
    if (isObj(R.average) && R.average.on === true) {
      let sum = 0, n = 0; for (const g of data.groups) for (const v of g.values) if (fin(v)) { sum += v; n++; }
      if (n) out.push(Object.assign({ at: sum / n }, look(R.average, R.average.word)));
    }
    if (isObj(R.value) && R.value.on === true && ok(R.value.at)) out.push(Object.assign({ at: R.value.at }, look(R.value, R.value.label)));
    if (isObj(R.range) && R.range.on === true && ok(R.range.from) && ok(R.range.to)) for (const at of [R.range.from, R.range.to]) out.push(Object.assign({ at }, look(R.range, '')));
    return out;
  }
  /* Labels beside points: only plain short text; words that read like a result are refused (TF-E-9). */
  function labelsOf(d) {
    if (!isObj(d.labels)) return null;
    const out = {};
    for (const k of Object.keys(d.labels).slice(0, 200)) {
      const t = d.labels[k];
      if (!/^\d{1,3}:\d{1,6}$/.test(k) || typeof t !== 'string') continue;
      const w = t.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
      if (!w) continue;
      if (F.model.looksLikeResult(w)) return 'label-looks-like-a-result';
      out[k] = w;
    }
    return out;
  }
  function make(description, data, lookIn) {
    if (isObj(description) && description.orientation === 'horizontal' && typeof F.horizontal === 'function') return F.horizontal(description, data, lookIn);   // the groups down the page (horizontal.js)
    if (isObj(description) && isObj(description.yBreak) && description.yBreak.on === true && typeof F.axisBreak === 'function') return F.axisBreak(description, data, lookIn);   // a y axis with a break (axis-break.js)
    // the y title fills the axis height unless the description says titles.fit false (figure page, 22 Nov 2026)
    // titles.fit: true (unless said) grows the title towards the axis height and wraps a long one; 'wrap' only wraps; false: as before
    const tf = isObj(description) && isObj(description.titles) ? description.titles.fit : undefined;
    if (isObj(description) && tf !== false) lookIn = Object.assign({ yTitleFit: true }, tf === 'wrap' ? { yTitleGrow: 1 } : null, lookIn);
    /* titles.names 'kept': the group names keep the size the person typed, even when they touch (5 Dec 2026); else they step down to stay apart */
    if (isObj(description) && isObj(description.titles) && description.titles.names === 'kept') lookIn = Object.assign({}, lookIn, { nameFit: false });
    /* titles.names 'angled': the names at 45 degrees as the other panels of the figure (round 2, 5 Dec 2026: one panel angled beside one straight) */
    if (isObj(description) && isObj(description.titles) && description.titles.names === 'angled') lookIn = Object.assign({}, lookIn, { nameAngle: true });
    // relate, counts, survival, agreement: drawn by graphs-relate.js from the numbers the caller hands in
    if (isObj(description) && F.relate && F.relate.KINDS.includes(description.graph)) return F.relate.make(description, data, lookIn);
    if (!isObj(description) || !isObj(data) || !Array.isArray(data.groups)) return bad('bad-input');
    // every group: an object with a name (text) and a list of values; anything else is refused here, never thrown later
    for (const g of data.groups) if (!isObj(g) || typeof g.name !== 'string' || !Array.isArray(g.values)) return bad('bad-input');
    const d = merged(description);
    /* no x title typed: the data's own (the group column's title, names.js); '' typed hides it */
    if ((d.titles.x === null || d.titles.x === undefined) && typeof data.xTitle === 'string' && data.xTitle.trim()) d.titles = Object.assign({}, d.titles, { x: data.xTitle.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200) });
    if (!GRAPHS.includes(d.graph)) return bad('unknown-graph');
    const why = check(d), labels = labelsOf(d);
    if (why) return bad(why);
    if (typeof labels === 'string') return bad(labels);
    const preset = F.make.preset;
    if (!preset) return bad('no-preset');
    const G = F.graphs, n = d.graph === 'diff' ? data.groups.length - 1 : data.groups.length;
    if (n < 1) return bad(d.graph === 'diff' ? 'too-few-sides' : 'no-data');
    const input = { groups: data.groups, yTitle: data.yTitle || '', xTitle: '', desc: data.desc || '', unitLines: d.graph === 'dots' && d.unitLines === true };
    /* a paired diff (the Result page's difference panel): the pairs, and the estimate and interval given with them, reach the graph (3 Dec 2026: `paired` was dropped here, so the panel drew the unpaired Welch interval) */
    if (d.graph === 'diff' && data.paired === true) Object.assign(input, { paired: true, summary: data.summary, ratio: data.ratio });
    const bars = BARS.includes(d.graph), banded = d.graph !== 'hist' && d.graph !== 'pie';
    const fn = bars ? G.dots : d.graph === 'pairs' ? G.paired : d.graph === 'hist' ? (fig, inp, look) => G.hist(fig, inp, look, { count: isObj(d.words) && typeof d.words.count === 'string' ? d.words.count.slice(0, 100) : '' }) : G[d.graph];
    if (typeof fn !== 'function') return bad('unknown-graph');
    const pairs = pairTests(d, data.groups);
    /* bk: the gaps of a bracket grow with P text above 10 pt (a poster's 16 pt: 1.6 times), so a P value never sits on its bracket; journal sizes keep theirs (polish round 3, 5 Dec 2026) */
    const pSize = d.text.p, bk = Math.max(1, pSize / 10), rowH = F.text.capHeight(pSize) + mm(1.0 * bk) + mm(1.4 * bk) + mm(1.6 * bk) + mm(fin(d.brackets.tier) ? Math.max(0, Math.min(5, d.brackets.tier)) : 0);   // words, gap, bracket arms, space below
    const draw = (w, h) => {
      const fig = record(d, preset, w, h, data.groups.length), v = F.model.validateFigure(Object.assign({}, fig, { created: NOW, changed: NOW, saved: null }));
      if (!v.ok) return bad('bad-description');
      return Object.assign(fn(fig, input, lookIn), { fig });
    };
    // pass 1: how much room the axis takes; then the width that gives each group `groupWidth`
    const hFixed = isObj(description.size) && fin(description.size.h), h0 = d.size.h;   // a height the person set is kept
    let lost0 = 0, w = d.size.w, widen = null;   // widen(): makes every group a quarter wider (to 60 mm at most); false when it cannot
    const kSize = Math.max(6, Math.round(d.text.tick * 0.8 * 10) / 10), kLine = F.text.capHeight(kSize) * 1.75;
    const keyText = d.graph !== 'pie' && isObj(d.key) && d.key.show !== false && typeof d.key.text === 'string' ? d.key.text.trim() : '';
    if (banded) {
      let first = draw(w === null ? 120 : w, Math.max(20, d.size.h));
      if (!first.ok) return first;
      // the automatic y axis is settled on this first drawing (the room the brackets and the key will take is allowed for)
      const lost = lost0 = (pairs ? pairs.length * rowH : 0) + (keyText ? 2 * kLine + mm(1) : 0);   // the most room the brackets and the key can take from the plot
      const auto = autoAxis(d, data, first, lost);
      if (auto !== d.yAxis) { d.yAxis = auto; first = draw(w === null ? 120 : w, Math.max(20, d.size.h)); if (!first.ok) return first; }
      if (w === null) {
        const pl = first.frame.plot, right = mm(120) - (pl.x + pl.w);
        // a group is never narrower than its own name (plus 1.5 mm of air)
        let gw = mm(d.size.groupWidth);
        const names = d.graph === 'diff' ? first.frame.x.domain : data.groups.map(g => (g && g.name) || '');
        // ... or than its longest word (a name wider than its group wraps at its spaces, with one space between neighbours)
        for (const nm of names) for (const wd of String(nm).split(' ')) gw = Math.max(gw, F.text.width(wd, d.text.group, d.groupNames.bold) * 1.03 + F.text.width(" ", d.text.group, d.groupNames.bold) * 1.03 + mm(1.5));
        const widthRaw = g => Math.max(20, Math.min(500, Math.round(toMm(pl.x + n * g + Math.max(0, mm(fin(d.yAxis.offset) ? d.yAxis.offset : 0)) + right) * 100) / 100));
        // the axis takes more room at the final size than at the first (a y title on several lines): draw, measure the real group width and widen until each group has `g`
        const widthFor = g => {
          let ww = widthRaw(g);
          for (let k = 0; k < 8; k++) {
            const t = draw(ww, Math.max(20, d.size.h - toMm(lost)));
            if (!t.ok && t.reason === 'too-small') { ww = Math.min(500, Math.round((ww + toMm(g * n * 0.5)) * 100) / 100); continue; }   // the axis alone takes more than the width (one group, a long name): widen and look again
            if (!t.ok || !t.frame) break;
            const slot = (t.frame.plot.w - Math.max(0, mm(fin(d.yAxis.offset) ? d.yAxis.offset : 0))) / n;
            if (slot >= g - 0.05) break;
            ww = Math.min(500, Math.round((ww + toMm((g - slot) * n)) * 100) / 100);
          }
          return ww;
        };
        w = widthFor(gw);
        // points that do not fit side by side would be pushed over each other: the groups are made wider (up to 60 mm
        // each) until every point of the swarm has its own place
        for (let tries = 0; tries < 8 && gw < mm(60) && ['dots', 'box', 'violin', 'bardots'].includes(d.graph); tries++) {
          const t = draw(w, Math.max(20, d.size.h - toMm(lost)));   // at the lowest the plot can be: a lower plot packs the swarm tighter
          if (!t.ok || !(t.layout || []).some(g => g && g.squeezed)) break;
          gw = Math.min(mm(60), gw * 1.25); w = widthFor(gw);
        }
        widen = () => { if (gw >= mm(60) - 1e-9) return false; gw = Math.min(mm(60), gw * 1.25); w = widthFor(gw); return true; };
      }
    } else if (w === null) w = d.graph === 'hist' ? 85 : 100;   // pie: the drawing returns its own width
    // group names on several lines make the figure taller, not the plot lower: the plot keeps the height it has with one line (a height the person set stays)
    if (!hFixed && banded && d.graph !== 'pie') {
      for (let k = 0; k < 3; k++) {
        const t = draw(w, Math.max(20, d.size.h - toMm(lost0)));
        if (!t.ok || !t.frame) break;
        const nh = Math.round((h0 + toMm(t.frame.xExtra || 0)) * 100) / 100;
        if (Math.abs(nh - d.size.h) < 0.01) break;
        d.size.h = nh;
      }
    }
    const kLines = keyText ? keyLines(keyText, kSize, mm(w) - mm(2.4)) : [];
    const keyH = kLines.length ? kLines.length * kLine + mm(1) : 0;
    const leg = legendBox(d, data, w), legBelow = leg && leg.place === 'below' ? leg.h + mm(1.5) : 0;
    let res, top = 0, placed = null;
    // the brackets' height is known only once they are placed; start from the most levels there can be and settle
    for (let wide = 0; wide < 8; wide++) {
    placed = null;
    for (let levels = pairs ? pairs.length : 0, tries = 0; tries < 3; tries++) {
      top = levels * rowH;
      const hIn = d.size.h - toMm(top + keyH + legBelow);
      if (hIn < 15) return bad('too-small');
      res = draw(w, hIn);
      if (!res.ok) return res;
      if (!pairs) break;
      const cx = res.layout.map((g, i) => {
        if (g && g.points && g.points.length && fin(g.markX)) { let lo = Infinity; for (const p of g.points) if (p.x < lo) lo = p.x; return (lo + g.markX) / 2; }
        return res.frame.x(i);
      });
      placed = placeBrackets(pairs, cx, pSize, d);
      if (placed.levels === levels) break;
      levels = placed.levels;
    }
    // the swarm is packed for the plot's final height: if a group's points still do not fit side by side, wider groups and once more
    if (!widen || !['dots', 'box', 'violin', 'bardots'].includes(d.graph) || !(res.layout || []).some(g => g && g.squeezed) || !widen()) break;
    }
    // a nudge never carries a point onto the y axis: such a nudge is cut back and the figure drawn once more
    if (isObj(d.nudges) && res.frame && res.fig.style.marks && res.fig.style.marks.points) {
      const mp = res.fig.style.marks.points, edge = res.frame.plot.x + mm(0.5), fixed = Object.assign({}, d.nudges);
      let again = false;
      (res.layout || []).forEach((g, gi) => ((g && g.points) || []).forEach((p, k) => {
        const m = mp[gi + ':' + k];
        if (!m || !fin(m.dx) || m.dx >= 0) return;
        const r = mm(fin(m.size) ? m.size : d.points.size) * 0.65 + 0.5, most = Math.min(0, toMm(edge + r - p.x));
        if (m.dx < most - 1e-9) { fixed[gi + ':' + k] = most; again = true; }
      }));
      if (again) { d.nudges = fixed; const r2 = draw(w, d.size.h - toMm(top + keyH + legBelow)); if (r2.ok) res = r2; }
    }
    if (d.graph === 'pie') w = res.w;
    let body = inner(res.svg), brackets = '';
    if (bars) {   // drawn first, so the axes, the interval and every point lie over the bars
      const S = F.svg, fr = res.frame, st = res.fig.style, floor = fr.plot.y + fr.plot.h, base = Math.max(fr.plot.y, Math.min(floor, fr.y(0))), bw = fr.x.bandwidth * 0.62;   // a bar runs from zero (the base line, unless the axis goes below zero)
      const tint = hex => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * 0.3 + 255 * 0.7).toString(16).padStart(2, '0')).join('');
      let rects = '';
      res.numbers.forEach((s, i) => {
        if (!s || !fin(s.at)) return;
        const y = Math.max(fr.plot.y, Math.min(floor, fr.y(s.at))), c = st.colours[i % st.colours.length];
        rects += `<rect${S.attrs({ x: fr.x(i) - bw / 2, y: Math.min(y, base), width: bw, height: Math.abs(base - y), fill: tint(c), stroke: c, 'stroke-width': d.lines.axis })}/>`;
      });
      body = S.group('bars', rects) + body;
    }
    if (placed) {
      const S = F.svg, ink = res.frame.look.ink, plotTop = top + res.frame.plot.y;
      /* the ends of a bracket (Daniel, 5 Dec 2026: "A straight line, more of an angle line like you have here, or a long line the whole way down"):
         flat, short (1.4 mm, as before) or long, each end running down to just above the highest mark of its group (a value, the mean or its interval) */
      const ends = ['flat', 'long'].includes(d.brackets.ends) ? d.brackets.ends : 'short';
      const topOf = i => { let v = -Infinity; for (const x of (data.groups[i] || {}).values || []) if (fin(x) && x > v) v = x; const n = res.numbers && res.numbers[i]; if (n) for (const x of [n.at, n.hi]) if (fin(x) && x > v) v = x; return fin(v) ? top + res.frame.y(v) - mm((fin(d.points.size) ? d.points.size / 2 : 0.85) + 1.2) : null; };   /* a clear gap (1.2 mm) above the highest point's edge */
      const yOf = p => plotTop - mm(1.6 * bk) - mm(1.4 * bk) - p.level * rowH, arm = mm(1.4 * bk);   /* the short ends grow with a poster's P text, as the gaps do (5 Dec 2026) */
      /* a long end stops above a lower bracket (its P words or its line) that stands in its way, never running through it */
      const blocked = (p, x) => { let b = Infinity; for (const q of placed.list) if (q.level < p.level && x >= q.lo && x <= q.hi) b = Math.min(b, yOf(q) - mm(1.0 * bk) - (F.text.ascent ? F.text.ascent(pSize) : F.text.capHeight(pSize) * 1.4) - mm(0.6));   /* above the words' whole box (ascent), not only their capitals */ return b; };
      placed.list.forEach(p => {
        const y = yOf(p);
        const down = (i, x) => { if (ends === 'flat') return y; if (ends === 'short') return y + arm; if (blocked(p, x) < Infinity) return y + arm; const t = topOf(i); return t === null ? y + arm : Math.max(y + arm, t); };   /* a lower P value in the column: a short end there (round 2, 5 Dec 2026: a long leg beside the words read as a line through them) */
        const path = ends === 'flat' ? `M${S.num(p.x1)} ${S.num(y)}H${S.num(p.x2)}` : `M${S.num(p.x1)} ${S.num(down(p.a, p.x1))}V${S.num(y)}H${S.num(p.x2)}V${S.num(down(p.b, p.x2))}`;
        brackets += `<path${S.attrs({ d: path, fill: 'none', stroke: ink, 'stroke-width': d.lines.axis, 'data-ends': ends })}/>`
          + `<text${S.attrs({ x: p.tx, y: y - mm(1.0 * bk), 'font-size': pSize, 'text-anchor': 'middle', 'data-mark': starsOn(d) ? 'stars' : null })}>${starsOn(d) ? S.esc(starOf(p.p)) : `<tspan font-style="italic">P</tspan> ${S.esc(pText(p.p))}`}</text>`;
      });
    }
    if (top > 0) body = `<g${F.svg.attrs({ transform: `translate(0 ${F.svg.num(top)})` })}>${body}</g>`;
    if (placed) body += F.svg.group('pairs', brackets);
    if (kLines.length) {
      const H = mm(d.size.h);
      body += F.svg.group('key', kLines.map((line, i) => F.svg.text(mm(1.2), H - mm(1.2) - (kLines.length - 1 - i) * kLine, line, { size: kSize, colour: '#404040' })).join(''));
    }
    const look = res.frame ? res.frame.look : { background: '#ffffff' };
    const refs = res.frame && banded ? refLines(d, data) : [];
    let refRoom = 0;   // pt: how far right the reference lines' words reach
    if (refs.length) {
      const S = F.svg, pl = res.frame.plot, ls = Math.max(6, d.text.tick * 0.85);
      let out = '';
      for (const r of refs) {
        const y = top + res.frame.y(r.at);
        if (!(y >= top + pl.y - 0.01 && y <= top + pl.y + pl.h + 0.01)) continue;
        out += S.line(pl.x, y, pl.x + pl.w, y, r.colour, r.width, dashOf(r.style, r.width));
        // the word outside the plot on its right (still 11); the figure grows by the longest word
        if (r.word) { out += S.text(pl.x + pl.w + mm(1), y + F.text.capHeight(ls) / 2, r.word, { size: ls, colour: r.colour === '#ffffff' ? null : r.colour }); refRoom = Math.max(refRoom, pl.x + pl.w + mm(1) + F.text.width(r.word, ls) * 1.03 + mm(1)); }
      }
      body = S.group('reference-lines', out) + body;
    }
    if (labels && Object.keys(labels).length && ['dots', 'box', 'violin', 'bardots', 'pairs'].includes(d.graph)) {
      const S = F.svg, mp = res.fig.style.marks && res.fig.style.marks.points, ls = Math.max(6, d.text.tick * 0.85);
      const lpos = isObj(d.labelPos) ? d.labelPos : null;
      let txt = '';
      (res.layout || []).forEach((g, gi) => ((g && g.points) || []).forEach((p, k) => {
        const key = gi + ':' + k, w0 = labels[key]; if (!w0) return;
        const m = mp && mp[key], dx = m && fin(m.dx) ? mm(m.dx) : 0, sz = m && fin(m.size) ? mm(m.size) : mm(d.points.size);
        const lp = lpos && isObj(lpos[key]) ? lpos[key] : null;
        const ox = lp && fin(lp.dx) ? mm(Math.max(-80, Math.min(80, lp.dx))) : 0;
        const oy = lp && fin(lp.dy) ? mm(Math.max(-80, Math.min(80, lp.dy))) : 0;
        const px = p.x + dx, py = p.y + top;
        const lx = px + sz / 2 + mm(0.8) + ox, ly = py + F.text.capHeight(ls) / 2 + oy;
        let item = '';
        if (Math.hypot(ox, oy) > mm(1.5)) {
          const tx = lx - mm(0.6), ty = ly - F.text.capHeight(ls) * 0.35;
          const dist = Math.hypot(tx - px, ty - py) || 1, gap = sz / 2 + mm(0.4);
          if (dist > gap + mm(0.6)) {
            item += S.line(px + (tx - px) / dist * gap, py + (ty - py) / dist * gap, tx, ty, '#64748b', 0.5);
          }
        }
        item += `<text${S.attrs({ x: lx, y: ly, 'font-size': ls, 'pointer-events': 'all' })}>${S.esc(w0)}</text>`;
        txt += `<g${S.attrs({ 'data-ptlabel': key })}>${item}</g>`;
      }));
      if (txt) body += F.svg.group('labels', txt);
    }
    // lines between two points the person picked (still 08): drawn under the points' labels, over everything else
    if (Array.isArray(d.links) && d.links.length && ['dots', 'box', 'violin', 'bardots', 'pairs'].includes(d.graph)) {
      const S = F.svg, mp = res.fig.style.marks && res.fig.style.marks.points, at = {};
      (res.layout || []).forEach((g, gi) => ((g && g.points) || []).forEach((p, k) => { const m = mp && mp[gi + ':' + k]; at[gi + ':' + k] = { x: p.x + (m && fin(m.dx) ? mm(m.dx) : 0), y: p.y + top }; }));
      let out = '';
      for (const L of d.links.slice(0, 50)) {
        if (!isObj(L) || !at[L.a] || !at[L.b] || L.a === L.b) continue;
        const A = at[L.a], B = at[L.b], col = HEX.test(L.colour) ? L.colour : '#000000', wd = fin(L.width) ? Math.max(0.25, Math.min(4, L.width)) : d.lines.data;
        const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / len, uy = (B.y - A.y) / len, gapEnd = mm(d.points.size) * 0.6;
        const both = L.arrow === 'both', one = both || L.arrow === true || L.arrow === 'end', head = one ? Math.max(mm(1.4), wd * 4) : 0;
        const sA = gapEnd + (both ? head * 0.8 : 0), sB = gapEnd + head * 0.8;
        out += S.line(A.x + ux * sA, A.y + uy * sA, B.x - ux * sB, B.y - uy * sB, col, wd, dashOf(L.style, wd));
        const tip = (P, sx, sy) => { const tx = P.x - sx * gapEnd, ty = P.y - sy * gapEnd, bx = tx - sx * head, by = ty - sy * head, w2 = head * 0.45; return `<path${S.attrs({ d: `M${S.num(tx)} ${S.num(ty)}L${S.num(bx - sy * w2)} ${S.num(by + sx * w2)}L${S.num(bx + sy * w2)} ${S.num(by - sx * w2)}Z`, fill: col })}/>`; };
        if (one) out += tip(B, ux, uy);
        if (both) out += tip(A, -ux, -uy);
        const word = typeof L.label === 'string' ? L.label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '';
        if (word && !F.model.looksLikeResult(word)) out += S.text((A.x + B.x) / 2, (A.y + B.y) / 2 - mm(1), word, { size: Math.max(6, d.text.tick * 0.85), anchor: 'middle', colour: col === '#ffffff' ? null : col });
      }
      if (out) body += S.group('point-lines', out);
    }
    let wOut = w;
    if (leg && res.frame) {
      const pl = res.frame.plot, at = leg.place === 'right' ? { x: mm(w) + mm(1), y: top + pl.y } : leg.place === 'inside' ? { x: pl.x + pl.w - leg.w - mm(1), y: top + pl.y + mm(1) } : { x: Math.max(mm(1.2), (mm(w) - leg.w) / 2), y: mm(d.size.h) - keyH - leg.h - mm(0.5) };
      body += legendSvg(leg, at, res.fig, look);
      if (leg.place === 'right') wOut = Math.round((w + toMm(leg.w) + 2) * 100) / 100;
    }
    if (refRoom > mm(wOut)) wOut = Math.ceil(toMm(refRoom) * 100) / 100;
    const svg = top > 0 || placed || kLines.length || bars || leg || (labels && Object.keys(labels).length) || refs.length || (Array.isArray(d.links) && d.links.length) ? F.svg.doc(wOut, d.size.h, body, { title: res.fig.name, desc: input.desc, font: res.fig.style.font, background: look.background }) : res.svg;
    // where each point is in the finished figure (pt), for a screen that lets the person pick one; `dx` is the
    // nudge that was drawn (pt), already inside x
    const points = [], d0 = mm(d.points.size), marks = res.fig.style.marks, nudged = ['dots', 'box', 'violin', 'bardots'].includes(d.graph);
    if (!['diff', 'bar', 'hist', 'pie'].includes(d.graph)) (res.layout || []).forEach((g, gi) => { ((g && g.points) || []).forEach((p, k) => {
      const m = nudged && marks && marks.points && marks.points[gi + ':' + k], dx = m && fin(m.dx) ? mm(m.dx) : 0;
      points.push({ g: gi, k, x: p.x + dx, y: p.y + top, r: d0 / 2, dx });
    }); });
    const pl = res.frame ? res.frame.plot : null;
    w = wOut;
    return { ok: true, svg, w, h: d.size.h, yTitle: res.frame && res.frame.yTitle ? { size: res.frame.yTitle.size, lines: res.frame.yTitle.lines.length } : null, points, numbers: res.numbers, pairs: pairs ? pairs.map(p => ({ a: p.a, b: p.b, p: p.p, raw: p.raw })) : null,
      plot: pl ? { x: pl.x, y: pl.y + top, w: pl.w, h: pl.h } : null, axis: res.frame && res.frame.yTicks ? { from: res.frame.yTicks.from, to: res.frame.yTicks.to, step: res.frame.yTicks.step } : null, warnings: res.warnings || [] };
  }

  F.make = make;
  F.make.preset = null;   // set once by the page or the caller: one preset object from presets.json
  F.make.DEFAULTS = DEFAULTS;
  F.make.GRAPHS = GRAPHS;
  F.make.HUES = HUES;
  F.make.NUDGE = NUDGE;
  F.make.STARS = STARS;
  F.make.starOf = starOf;
  F.make.parts = { merged, check, record, keyLines, NOW, labelsOf };   // shared with graphs-relate.js
})(typeof globalThis !== 'undefined' ? globalThis : this);

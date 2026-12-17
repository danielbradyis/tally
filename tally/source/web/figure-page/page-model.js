/* Tally figure page, the record and the drawing (no screen code; tested in Node).
   TallyFigurePage.model:
   - start(study) -> a page record { figures: [figure], current }; a figure is { id, name, panels: [{ measure, d }],
     layout: { rows, cols, gap, width, origin, empty }, letters, key, caption }. d is an F.make description; only
     what the person changed is kept in it, so every default stays the figures module's own;
   - draw(figure, study, F) -> { ok, svg, w, h, items, caption } or { ok: false, reason }: the panels drawn by
     F.panel on a page the width of the figure, lined up by their axes (origin 'common': the x axes of a row level,
     the y axes of a column level; Daniel, 21 Nov: "the 0,0 point of the graphs always... default to that point");
   - history(): undo and redo of the figures (100 steps), and reset(page) with nothing kept to undo.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => root.TALLY_T.tr(text, vars);   // looked up on each use, so a new language applies at once
  const N_ = (root.TALLY_T && root.TALLY_T.N_) || (text => text);   // marks words made at load; tr() is applied where they are shown
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));
  const WIDTHS = { one: 89, onehalf: 120, two: 183 };          // mm: journal column widths (one column, 1.5, two columns)
  /* pt. One size larger than the 4 Dec journal sizes (8 and 9 pt), and P at the size of the axis numbers (Daniel, 5 Dec 2026: "the writing for the
     y-axis and x-axis labels are too small. Should be a size larger. The p-value sizes are huge, so make it that size") */
  const TALLY_STYLE = { tick: 9, group: 8, title: 10, p: 9, titleWrap: true };   // group names (bold) stay 8 pt: the brief names axis numbers and titles; at 9 pt the names of two panels at 89 mm ran together
  const POINT_TEXT = 8;   // pt: the text size the default point size goes with (a poster's points grow from it, 5 Dec 2026)
  /* a journal's sizes one size larger, never above the journal's own largest size (Nature 7 pt, Cell 8 pt: kept at their limit); a preset that
     states its own sizes (the posters) keeps them. P values at the size of the axis numbers. */
  const journalText = P => {
    const f = P.font.default, max = P.font.max > 0 ? P.font.max : Infinity, own = P.font.title > 0;
    const up = v => (own ? v : Math.min(v + 1, Math.max(max, v)));
    return { tick: up(f), group: f, title: up(own ? P.font.title : f), p: up(f) };
  };
  /* one text size for everything (the Text row, the publication view): it replaces the separate sizes of a new figure */
  const withText = (style, v) => { const s = Object.assign({}, style, { text: v }); for (const k of ['tick', 'group', 'title', 'p']) delete s[k]; return s; };
  const LETTER_ROOM = 6;
  const SQ = 2;                                              // mm: the panel grid's square (panel.js takes 2 at least)                                     // mm above each panel for its letter
  const MAX_UNDO = 100;

  /* The figure's own bracket test is Welch's t-test with Holm's adjustment. It is drawn, and the caption says so, only when that is the test
     the Result used (Welch's t-test or Welch's ANOVA, which uses Holm-adjusted pairwise Welch's t-tests; or none is known: the example study).
     For any other planned test (rank, classic ANOVA, repeated, paired, ...) no bracket is drawn and nothing is said about one. */
  const bracketsAllowed = study => !study || (study.figureOnly !== true && (!study.planned || study.planned === 'welch' || study.planned === 'welchanova'));

  /* a new panel's graph: the first of "Best for these data" in the graph table (graph-table.js; TF-G-2, job figure-fix 5 Dec 2026) */
  /* the Result page's look for a test that joins each unit's readings (paired, repeated, crossover): the family's own words say so (families/*.js report.figure), the look is
     registry.js joinedLook, so the Figures page opens on the figure the Result page shows (Daniel, 7 Dec 2026). null for any other test. */
  function joinedFor(study, m) {
    const R = root.TallyResultFamilies, id = study && typeof study.planned === 'string' ? study.planned : '', f = R && id && typeof R.of === 'function' ? R.of(id) : null;
    const w = f && f.report && typeof f.report.figure === 'function' ? f.report.figure({ id }) : null;
    return w && w.unitLines && typeof R.joinedLook === 'function' ? R.joinedLook(w.median === true, ((m && m.groups) || []).map(g => g.name), ['logpairedt', 'logrmanova', 'logxover'].includes(id)) : null;
  }
  const DEFAULT_POINTS = { outline: 'surface', outlineWidth: 0.35, alpha: 1 };
  function firstLook(study, id) {
    const ch = study && typeof study.chartChoice === 'string' ? study.chartChoice : '';
    if (study && study.timeCourse) {
      return { graph: 'timecourse', comparisons: 'none', errorBar: study.timeCourse.errorBar || (study.figureOnly ? 'sd' : 'ci95'), showIndiv: !!study.timeCourse.showIndiv };
    }
    if (study && study.relate) {
      const wantFit = ch === 'fit'
        ? true
        : ch === 'scatter'
          ? false
          : (study.figureOnly === true
            ? false
            : (study.relate.showLine !== false || study.relate.groupCol >= 0 || study.planned === 'regression'));
      return { graph: wantFit ? 'fit' : 'scatter', comparisons: 'none', fit: { line: wantFit, band: study.relate.showBand !== false } };
    }
    const joined = joinedFor(study, measureOf(study, id));
    if (joined) return joined;
    const old = study.paired === true ? { graph: 'dots', comparisons: 'none', unitLines: true, points: { spread: 'ties' } } : bracketsAllowed(study) ? { graph: 'dots' } : { graph: 'dots', comparisons: 'none' };
    const G = root.TallyFigurePage && root.TallyFigurePage.graphTable, m = measureOf(study, id);
    if (!G || !m) return old;
    const choiceId = ch && G.CHOICES && G.CHOICES[ch] ? ch : G.defaultFor(study, m);
    const d = G.apply(old, choiceId);
    if (d.unitLines === true || study.figureOnly === true) d.comparisons = 'none';   // a Welch bracket is not the paired test (2 Dec 2026) and never drawn on a figure-only plot
    if (study.figureOnly === true && (d.graph || 'dots') === 'dots' && !d.average && !d.intervals && choiceId === 'dots') {
      const eb = errorBars(study, m);
      if (eb && eb.ranked && eb.ranked[0]) Object.assign(d, withErrorBar(d, eb.ranked[0]));
    }
    return d;
  }
  function newFigure(study, n, measures) {
    const ids = measures || (study && (study.relate || study.timeCourse) ? [study.measures[0].id] : study.measures.slice(0, 2).map(m => m.id));
    const defW = study && study.timeCourse && Array.isArray(study.timeCourse.categories) && study.timeCourse.categories.length >= 6 ? WIDTHS.onehalf : WIDTHS.one;
    const fig = {
      id: 'f' + n, name: tr('Figure {n}', { n }),
      /* a paired design: the readings of each unit are joined and no Welch bracket is drawn (a Welch test is not the paired test; the Result page draws the same, 2 Dec 2026) */
      panels: ids.map(id => ({ measure: id, d: firstLook(study, id) })),
      layout: { rows: 1, cols: Math.max(1, Math.min(4, ids.length)), gap: 5, width: defW, origin: 'common', empty: 'leave' },
      /* Single-panel figures omit panel letter A by default; multi-panel figures automatically show A, B, ... */
      letters: { on: ids.length > 1, size: 9 },
      /* journal sizes for a new figure (Daniel, 4 Dec 2026: "1, journal sizes with zoom"), one size larger since 5 Dec 2026: axis titles 10 pt, numbers and P values 9 pt, group names 8 pt; a saved figure without these keeps the old sizes */
      style: Object.assign({}, TALLY_STYLE),
      key: { show: false, auto: true },          // off when the x axis already names the groups (Round 21); auto: on while the graph uses more than one colour (Daniel, 4 Dec 2026), until the person sets it
      caption: { show: true },
    };
    return withMine(fig);
  }
  /* a new figure starts from the person's default style (looks.js mine), or Tally's own when there is none or it is bad */
  const mineStore = () => { try { return root.localStorage || null; } catch (e) { return null; } };
  function withMine(fig) { const L = root.TallyFigurePage && root.TallyFigurePage.mine, m = L ? L.read(mineStore()) : null; return m ? L.apply(fig, m) : fig; }
  function start(study) { return { figures: [newFigure(study, 1)], current: 0 }; }

  /* More than one colour on the graph: a custom colour list with two or more different colours, groups given different
     fills, or a pie. Then the key is on until the person sets it (key.auto, Daniel, 4 Dec 2026: "full legend on by default
     when there is more than one colour"). */
  const HEXC = /^#[0-9a-f]{6}$/i;
  function manyColours(fig) {
    return (fig.panels || []).some(p => {
      const d = p && p.d; if (!isObj(d)) return false;
      if (d.graph === 'pie') return true;
      const fills = isObj(d.marks) && isObj(d.marks.groups) ? Object.values(d.marks.groups).map(g => g && g.fill).filter(c => HEXC.test(c)) : [];
      const list = Array.isArray(d.colours) ? d.colours.filter(c => HEXC.test(c)) : [];
      return new Set(fills.map(c => c.toLowerCase())).size > 1 || new Set(list.map(c => c.toLowerCase())).size > 1;
    });
  }
  const keyShown = fig => !!(fig && isObj(fig.key) && (fig.key.show === true || (fig.key.auto === true && manyColours(fig))));

  /* Error bars on a dots graph: the four choices, best first, and one plain sentence for why the first is best.
     Aim and design come from the study (paired, planned test, aim 'describe' where the flow knows it); a rank test or lopsided
     values (skewness beyond 1 with 8 or more values) point to the median and IQR. The choice itself is read from the
     description: median is Median + IQR, intervals 'sd' is SD, intervals 'none' is none, else the 95% CI. */
  const skewed = m => (m && m.groups || []).some(g => {
    const v = (g.values || []).filter(x => typeof x === 'number' && Number.isFinite(x)), n = v.length;
    if (n < 8) return false;
    const mu = v.reduce((a, b) => a + b, 0) / n, m2 = v.reduce((a, b) => a + (b - mu) ** 2, 0) / n, m3 = v.reduce((a, b) => a + (b - mu) ** 3, 0) / n;
    return m2 > 0 && Math.abs(m3 / Math.pow(m2, 1.5)) > 1;
  });
  const ERRORBAR_IDS = ['ci95', 'sd', 'iqr', 'none'];
  const errorBarOf = d => (d && d.intervals === 'none' ? 'none' : d && d.average === 'median' ? 'iqr' : d && d.intervals === 'sd' ? 'sd' : 'ci95');
  function errorBars(study, m) {
    const G = root.TallyFigurePage && root.TallyFigurePage.graphTable, row = G && G.rowOf ? G.rowOf(study, m) : '';
    const paired = !!(study && study.paired === true);
    let top = 'ci95', why = paired ? N_('Paired readings: the 95% CI shows how sure each average is; the joined lines show each change.') : N_('Comparing averages: 95% CI shows how sure each average is.');
    if (study && study.aim === 'describe') { top = 'sd'; why = N_('Describing the spread: SD shows how far the values lie from the average.'); }
    if (row === 'rank' || row === 'pairedRank') { top = 'iqr'; why = N_('The groups are compared by rank: median and IQR show the middle of each group.'); }
    else if (skewed(m)) { top = 'iqr'; why = N_('The values are lopsided: median and IQR are not pulled by the long tail.'); }
    return { ranked: [top, ...['ci95', 'sd', 'iqr'].filter(x => x !== top), 'none'], why };
  }
  /* a choice laid on a description: only the average and the intervals change */
  function withErrorBar(d, id) {
    const out = Object.assign({}, d);
    if (id === 'iqr') { out.average = 'median'; delete out.intervals; }
    else { if (id === 'ci95' || id === 'sd') delete out.average; if (id === 'ci95') delete out.intervals; else out.intervals = id; }
    return out;
  }

  const measureOf = (study, id) => study.measures.find(m => m.id === id) || null;
  const titleOf = m => m.name + (m.unit ? ' (' + m.unit + ')' : '');   // a measure without a unit carries no empty brackets
  /* the order the groups stand in on this panel: d.groupOrder, a list of the groups' places (a person's own order); not a whole list of places, or a repeated one, is no order */
  const orderOf = (d, n) => { const o = d && d.groupOrder; return Array.isArray(o) && o.length === n && o.every(i => Number.isInteger(i) && i >= 0 && i < n) && new Set(o).size === n ? o : null; };
  const ordered = (m, d) => { const o = orderOf(d, m.groups.length); return o ? o.map(i => m.groups[i]) : m.groups; };
  const relateGroups = (study, d) => {
    const rel = study && study.relate;
    if (!rel) return null;
    const X = root.TallyFigurePage && root.TallyFigurePage.xy;
    const rr = X && X.resolveRelate ? X.resolveRelate(d, rel) : null;
    const yName = rr ? rr.yName : (d && d.swapXY === true ? rel.xName : rel.yName);
    const yUnit = rr ? rr.yUnit : (d && d.swapXY === true ? rel.xUnit : rel.yUnit);
    const effRows = rr ? rr.rows : (rel.rows || []);
    const gCol = d && d.splitGroup !== undefined ? d.splitGroup : rel.groupCol;
    const gChoice = (rel.groupChoices || []).find(c => c.col === gCol);
    const gName = Number.isInteger(gCol) && gCol >= 0 ? (gChoice ? gChoice.name : rel.groupName) : '';
    const yTitle = yName + (yUnit ? ' (' + yUnit + ')' : '');
    if (Number.isInteger(gCol) && gCol >= 0) {
      const by = new Map();
      for (const r of effRows) {
        const gn = r.g && r.g[gCol] ? String(r.g[gCol]).trim() : '';
        if (!gn || typeof r.y !== 'number' || !Number.isFinite(r.y)) continue;
        if (!by.has(gn)) by.set(gn, []);
        by.get(gn).push(r.y);
      }
      const raw = [...by.entries()].map(([name, values]) => ({ name, values }));
      if (raw.length) {
        const o = orderOf(d, raw.length);
        return { yTitle, xTitle: gName || '', yName, gName, groups: o ? o.map(i => raw[i]) : raw };
      }
    }
    const vals = effRows.map(r => r.y).filter(v => typeof v === 'number' && Number.isFinite(v));
    return { yTitle, xTitle: '', yName, gName: '', groups: [{ name: yName, values: vals }] };
  };
  const dataOf = (m, study, d) => {
    if (study && study.relate && (!d || !['scatter', 'fit', 'curve', 'timecourse'].includes(d.graph))) {
      const rg = relateGroups(study, d);
      if (rg) return { yTitle: rg.yTitle, xTitle: rg.xTitle, groups: rg.groups.map(g => ({ name: g.name, values: g.values.slice() })) };
    }
    return { yTitle: study && study.fig && study.fig.y && study.measures && study.measures[0] === m ? study.fig.y : titleOf(m),   /* the y title as checked in the panel (C18), for the first measurement */ xTitle: study && typeof study.xTitle === 'string' ? study.xTitle : '', groups: ordered(m, d).map(g => ({ name: g.name, values: g.values.slice() })) };
  };

  /* The cells in mm: columns of equal width across the figure, rows tall enough for the tallest panel. */
  /* The journals (Daniel, 4 Dec 2026: "automatic switching of the design to meet the journals requirments"): every preset of
     figures/presets.json (the page carries them as TALLY_FIGURE_PRESETS) plus Tally's own sizes. */
  const journals = () => (Array.isArray(root.TALLY_FIGURE_PRESETS) ? root.TALLY_FIGURE_PRESETS : []);
  /* 'poster' (the 5 Dec morning's one Poster preset, never released) reads as Poster (A1), the sizes it was closest to */
  const OLD_IDS = { poster: 'poster-a1' }, idOf = id => (typeof id === 'string' && OLD_IDS[id]) || id;
  const journalOf = fig => (isObj(fig) && typeof fig.journal === 'string' ? journals().find(p => p.id === idOf(fig.journal)) || null : null);
  function applyJournal(fig, id) {
    const P = journals().find(p => p.id === idOf(id)), L = fig.layout;
    delete fig.journal;
    if (!P) {
      fig.style = Object.assign({}, fig.style, TALLY_STYLE); L.width = WIDTHS.one;
      fig.letters = { on: fig.letters.on !== false, size: 9 };
      for (const p of fig.panels) { const sz = Object.assign({}, p.d.size); if (isLarge(sz.h)) delete sz.h; p.d = Object.assign({}, p.d, { lines: { axis: 1.6, data: 1 }, size: sz }); }
      unLarge(fig);
      return fig;
    }
    const f = P.font.default;
    fig.journal = P.id;
    fig.style = Object.assign({}, fig.style, journalText(P), { titleWrap: true });   // a preset's own title size (Poster: 22 pt)
    L.width = P.widths.single;
    fig.letters = { on: fig.letters.on !== false, size: P.letters.size, case: P.letters.case, bold: P.letters.bold, brackets: P.letters.brackets };
    for (const p of fig.panels) p.d = Object.assign({}, p.d, { lines: { axis: P.lines.axis, data: P.lines.data } });
    /* poster sizes of text (16 pt and up) need a taller panel, or the titles would shrink to fit a journal's 70 mm (polish, 5 Dec 2026);
       a journal again takes the height back */
    for (const p of fig.panels) {
      const sz = Object.assign({}, p.d.size);
      if (f >= 12) { if (!(sz.h > 0) || isLarge(sz.h)) sz.h = largeH(f); } else if (isLarge(sz.h)) delete sz.h;   /* a height the person typed is theirs (review, 5 Dec 2026) */
      p.d = Object.assign({}, p.d, { size: sz });
    }
    /* and points and lines in proportion to the text (review, 5 Dec 2026: tiny marks beside 16 to 22 pt words); only where the person set none */
    const D0 = root.TallyFigures && root.TallyFigures.panel && root.TallyFigures.panel.DEFAULTS ? root.TallyFigures.panel.DEFAULTS.style : { point: 1.7 };
    if (f >= 12) { unLarge(fig); const k = f / POINT_TEXT; if (!(fig.style.point > 0)) fig.style.point = largePoint(D0, k); if (!(fig.style.line > 0)) fig.style.line = P.lines.axis; }
    else unLarge(fig);
    return fig;
  }
  const largePoint = (D0, k) => Math.round(D0.point * k * 100) / 100;
  /* back from a poster: the scaled points and lines go, the journal's or Tally's own apply again */
  function unLarge(fig) {
    const D0 = root.TallyFigures && root.TallyFigures.panel && root.TallyFigures.panel.DEFAULTS ? root.TallyFigures.panel.DEFAULTS.style : { point: 1.7 };
    /* every poster's (A0, A1, and the 16 pt of the 5 Dec morning's Poster): from one poster to the other, or back to a journal */
    const big = journals().filter(p => p.font && p.font.default >= 12);
    if ([16].concat(big.map(p => p.font.default)).some(f => fig.style.point === largePoint(D0, f / POINT_TEXT))) delete fig.style.point;
    if (big.some(p => fig.style.line === p.lines.axis)) delete fig.style.line;
  }
  /* mm: a poster panel, a journal's 70 mm grown with its text (A1 17 pt: 149 mm; A0 24 pt: 210 mm; 140 mm the 5 Dec morning's Poster, still taken back) */
  const largeH = f => Math.round(70 * f / POINT_TEXT), LARGE_HS = [140, largeH(17), largeH(24)], isLarge = h => LARGE_HS.includes(h);
  function draw(fig, study, F) {
    const jp = journalOf(fig);
    if (!jp) return drawIn(fig, study, F);
    const before = F.make.preset;
    F.make.preset = jp;
    try { return drawIn(fig, study, F); } finally { F.make.preset = before; }
  }
  function drawIn(fig, study, F) {
    if (!isObj(fig) || !Array.isArray(fig.panels) || !fig.panels.length) return { ok: false, reason: 'no-panels' };
    const L = fig.layout, cols = L.cols, rows = L.rows, W = L.width, gap = L.gap;
    const colW = Math.floor((W - gap * (cols - 1)) / cols);
    const items = [];
    for (let i = 0; i < fig.panels.length && i < rows * cols; i++) {
      const p = fig.panels[i], m = measureOf(study, p.measure);
      if (!m) return { ok: false, reason: 'no-measure', at: i };
      // tiers of P brackets kept 0.8 mm further apart, so a lower P never meets the bracket above (UI review 22 Nov)
      // Key on: the legend of the groups (still 05), with the figure's place, names, size, frame and order
      const refs = isObj(p.d.refs) && isObj(p.d.refs.average) ? { refs: Object.assign({}, p.d.refs, { average: Object.assign({}, p.d.refs.average, { word: tr('Average') }) }) } : null;   // the average line's word, in the person's language
      const X = root.TallyFigurePage && root.TallyFigurePage.xy;
      const ptsWithDefault = Object.assign({}, DEFAULT_POINTS, isObj(p.d.points) ? p.d.points : null);
      if (X && X.GRAPHS.includes(p.d.graph)) {   // a response against amounts or two continuous variables (xy.js): the relate graph
        const r = X.panel(p.d, m, study);
        if (!r.ok) return { ok: false, reason: r.reason, words: r.words, at: i };
        const hasSeries = Array.isArray(r.data && r.data.series) && r.data.series.length > 1;
        const showKey = hasSeries && !(isObj(fig.key) && fig.key.show === false && fig.key.auto !== true);
        const legOpts = Object.assign({}, isObj(fig.legend) ? fig.legend : null, { show: showKey });
        items.push({ description: Object.assign({}, r.description, { points: ptsWithDefault, key: { show: showKey }, legend: legOpts }), data: r.data, left: r.left, at: { col: i % cols, row: Math.floor(i / cols) } });
        continue;
      }
      const joined = p.d.graph === 'pairs' || (p.d.graph === 'dots' && p.d.unitLines === true);   // joined readings carry no Welch bracket (bug 5 Dec 2026: the pairs graph's brackets are paired t, not Welch)
      items.push({ description: Object.assign({}, p.d, { points: ptsWithDefault, brackets: Object.assign({ tier: 0.8 }, isObj(p.d.brackets) ? p.d.brackets : null) }, bracketsAllowed(study) && !joined ? null : { comparisons: 'none' }, refs, { key: Object.assign({}, p.d.key, { show: keyShown(fig) }), legend: Object.assign({}, isObj(fig.legend) ? fig.legend : null, { show: keyShown(fig) }) }), data: Object.assign(dataOf(m, study, p.d), p.d.graph === 'diff' && study.paired === true ? { paired: true } : null), at: { col: i % cols, row: Math.floor(i / cols) } });
      { const rr = richOf(p.d, m); if (rr) items[items.length - 1].description = Object.assign({}, items[items.length - 1].description, { rich: rr }); }
    }
    /* one y axis for the figures of one measure (fig.sharedY, set by share.sameY): a range the person typed stays theirs */
    if (isObj(fig.sharedY)) items.forEach((it, i) => { const y = fig.sharedY[fig.panels[i].measure], own = it.description.yAxis || {}; if (isObj(y) && !Number.isFinite(own.from) && !Number.isFinite(own.to)) it.description = Object.assign({}, it.description, { yAxis: Object.assign({}, own, y) }); });
    // first pass: each panel alone, for its size
    // one style for every panel (the figure's own, over the panel module's defaults)
    const st = isObj(fig.style) ? fig.style : {}, D = F.panel.DEFAULTS.style, t = st.text > 0 ? st.text : D.text.tick;
    const own = k => (st[k] >= 5 && st[k] <= 72 ? st[k] : null);   // the Axes tab's own sizes (pt) over the one text size
    const hasGroupedRelate = items.some(it => Array.isArray(it.data && it.data.series) && it.data.series.length > 1);
    const keyOn = fig.key.show === true || (hasGroupedRelate && !(isObj(fig.key) && fig.key.show === false && fig.key.auto !== true));
    const style = { text: { tick: own('tick') || t, group: own('group') || t, title: own('title') || t, p: own('p') || Math.max(6, t - 2) }, point: st.point > 0 ? st.point : D.point, alpha: st.alpha > 0 ? st.alpha : 0.82, line: st.line > 0 ? st.line : D.line, key: keyOn };
    /* a group name size the person typed (not the journal's or Tally's own) is kept as typed */
    const jp0 = journalOf(fig), typedGroup = own('group') && own('group') !== (jp0 ? journalText(jp0).group : TALLY_STYLE.group);
    const alone = d => { const x = F.panel.styled(d, style); x.titles = Object.assign({}, x.titles, { fit: own('title') ? (st.titleWrap === true ? 'wrap' : false) : true }, typedGroup ? { names: 'kept' } : null); return x; };
    if (typedGroup) items.forEach(it => { it.description = Object.assign({}, it.description, { titles: Object.assign({}, it.description.titles, { names: 'kept' }) }); });   // a title size typed is kept as typed
    const groupOf = svg => { const m = /<g data-el="x-labels"[^>]*>[\s\S]*?font-size="([\d.]+)"/.exec(svg || ''); return m ? Number(m[1]) : null; };   // the group names' size a panel drew
    let sizes = items.map(it => { const r = F.make(alone(it.description), it.data); return r.ok ? { w: r.w, h: r.h, title: r.yTitle ? r.yTitle.size : null, axis: r.axis, xAxis: r.xAxis || null, group: groupOf(r.svg) } : null; });
    // Share y axis: panels of the same measure that ask for it take one range, the widest of their own (Daniel, 21 Nov:
    // panels that are compared "must share one y axis... otherwise, that's misleading")
    if (sizes.every(Boolean)) {
      const sets = {};
      fig.panels.slice(0, items.length).forEach((p, i) => { if (p.shareY === true) (sets[p.measure] = sets[p.measure] || []).push(i); });
      let again = false;
      for (const set of Object.values(sets)) {
        if (set.length < 2 || !set.every(i => sizes[i].axis)) continue;
        const own = set.map(i => items[i].description.yAxis || {});
        const from = Math.min(...set.map((i, k) => (Number.isFinite(own[k].from) ? own[k].from : sizes[i].axis.from)));
        const to = Math.max(...set.map((i, k) => (Number.isFinite(own[k].to) ? own[k].to : sizes[i].axis.to)));
        const step = Math.max(...set.map(i => sizes[i].axis.step)), decs = own.map(o => o.decimals).filter(Number.isInteger);
        const shared = Object.assign({ from, to, step }, decs.length ? { decimals: Math.max(...decs) } : null);
        for (const i of set) items[i].description = Object.assign({}, items[i].description, { yAxis: Object.assign({}, items[i].description.yAxis, shared) });
        again = true;
      }
      if (again) sizes = items.map(it => { const r = F.make(alone(it.description), it.data); return r.ok ? { w: r.w, h: r.h, title: r.yTitle ? r.yTitle.size : null, axis: r.axis, xAxis: r.xAxis || null, group: groupOf(r.svg) } : null; });
    }
    /* a panel wider than its cell is drawn at the cell's width, never cut at the cell's edge (polish, 5 Dec 2026: Daniel saw
       the third group and its P values cut off on the right); a width the person set for the panel is kept */
    if (sizes.every(Boolean)) {
      let narrowed = false;
      items.forEach((it, i) => { const sz = it.description.size || {}; if (sizes[i].w > colW + 0.01 && !(sz.w > 0)) { it.description = Object.assign({}, it.description, { size: Object.assign({}, sz, { w: colW }) }); narrowed = true; } });
      if (narrowed) sizes = items.map(it => { const r = F.make(alone(it.description), it.data); return r.ok ? { w: r.w, h: r.h, title: r.yTitle ? r.yTitle.size : null, axis: r.axis, xAxis: r.xAxis || null, group: groupOf(r.svg) } : null; });
      /* a key on the right adds its own width beside the plot: take that much off the plot as well, so the key stays on the page (route sweep, 16 Dec 2026) */
      if (narrowed && sizes.every(Boolean)) {
        let again = false;
        items.forEach((it, i) => { const sz = it.description.size || {}; if (sizes[i].w > colW + 0.01 && sz.w > 0 && sz.w <= colW + 0.01) { it.description = Object.assign({}, it.description, { size: Object.assign({}, sz, { w: Math.max(20, Math.floor((sz.w - (sizes[i].w - colW)) * 100) / 100) }) }); again = true; } });
        if (again) sizes = items.map(it => { const r = F.make(alone(it.description), it.data); return r.ok ? { w: r.w, h: r.h, title: r.yTitle ? r.yTitle.size : null, axis: r.axis, xAxis: r.xAxis || null, group: groupOf(r.svg) } : null; });
      }
    }
    /* panels that still do not fit their cells side by side (names already at an angle) reflow: one panel fewer per row, never overlapping (fix round, 5 Dec 2026) */
    if (sizes.every(Boolean) && cols > 1 && sizes.some(z => z.w > colW + 0.5) && !fig._reflowed) {
      const g = clone(fig); g.layout.cols = cols - 1; g.layout.rows = Math.ceil(fig.panels.length / (cols - 1)); g._reflowed = true;
      const r2 = drawIn(g, study, F); if (r2.ok) return Object.assign(r2, { reflowed: { cols: g.layout.cols, rows: g.layout.rows } });
    }
    /* names at an angle in one panel: in every panel of the figure (round 2, 5 Dec 2026) */
    const angledIn = it => { const r = F.make(alone(it.description), it.data); return r.ok && /data-el="x-labels"[^>]*>[^]*?rotate\(-45/.test(r.svg.split('data-el="x-title"')[0]); };
    if (sizes.every(Boolean) && items.length > 1 && !typedGroup) {
      const ang = items.map(angledIn);
      if (ang.some(Boolean) && !ang.every(Boolean)) {
        items.forEach(it => { it.description = Object.assign({}, it.description, { titles: Object.assign({}, it.description.titles, { names: 'angled' }) }); });
        sizes = items.map(it => { const r = F.make(alone(it.description), it.data); return r.ok ? { w: r.w, h: r.h, title: r.yTitle ? r.yTitle.size : null, axis: r.axis, xAxis: r.xAxis || null, group: groupOf(r.svg) } : null; });
      }
    }
    const bad = sizes.findIndex(s => !s);
    if (bad >= 0) return { ok: false, reason: F.make(alone(items[bad].description), items[bad].data).reason, at: bad };
    const rowH = []; items.forEach((it, i) => { rowH[it.at.row] = Math.max(rowH[it.at.row] || 0, Math.ceil(sizes[i].h + LETTER_ROOM + 2)); });
    const rowsUsed = rowH.length, H = rowH.reduce((a, v) => a + v, 0) + gap * (rowsUsed - 1);
    const grown = sizes.map(z => z.title).filter(v => v > 0), titleSize = grown.length ? Math.min(...grown) : null;
    /* the group names at one size in every panel: the smallest a panel had to take so its names do not touch (5 Dec 2026) */
    const gs = sizes.map(z => z.group).filter(v => v > 0), groupSize = gs.length ? Math.min(...gs) : null;
    const layout = {
      page: { w: W, h: Math.max(50, H) }, margins: { top: 0, right: 0, bottom: 0, left: 0 }, grid: { square: SQ },
      // the y titles fill their axes (Round 22), at one size for every panel: the smallest any panel grows to
      style: Object.assign({}, style, { titleFit: 'wrap', text: Object.assign({}, style.text, titleSize && !own('title') ? { title: titleSize } : null, groupSize && groupSize < style.text.group ? { group: groupSize } : null) }),
      letters: { on: fig.letters.on !== false, start: fig.letters.case === 'lower' ? 'a' : 'A', size: fig.letters.size, bold: fig.letters.bold !== false, brackets: fig.letters.brackets === true },
    };
    const sq = v => Math.floor(v / SQ + 1e-9);
    const cellOf = at => ({ col: sq(at.col * (colW + gap)), row: sq(rowH.slice(0, at.row).reduce((a, v) => a + v + gap, 0)), cols: sq(colW), rows: sq(rowH[at.row]) });
    let placed = items.map(it => ({ description: it.description, data: it.data, cell: cellOf(it.at) }));
    // origin 'common': x axes level along each row and y axes along each column; 'row': rows only; 'free' or align
    // 'edges': each panel at the top left of its cell
    if ((L.origin === 'common' || L.origin === 'row') && L.align !== 'edges' && placed.length > 1) {
      const rowSets = [], colSets = [];
      items.forEach((it, i) => { (rowSets[it.at.row] = rowSets[it.at.row] || []).push(i); if (L.origin === 'common') (colSets[it.at.col] = colSets[it.at.col] || []).push(i); else colSets.push([i]); });
      const t = F.panel.tidy(layout, placed, { axes: true, rows: rowSets.filter(Boolean), cols: colSets.filter(Boolean) });
      if (t.ok) placed = placed.map((p, i) => Object.assign({}, p, { shift: t.shifts[i] }));
    }
    // the cells no panel uses, in mm (the screen outlines them when the grid is shown)
    const emptyCells = () => { const out = []; for (let i = items.length; i < cols * rows; i++) { const c = i % cols, w = Math.floor(i / cols); if (w >= rowH.length) break; out.push({ letter: String.fromCharCode(65 + i), x: c * (colW + gap), y: rowH.slice(0, w).reduce((a, v) => a + v + gap, 0), w: colW, h: rowH[w] }); } return out; };
    let r = F.panel(layout, placed), used = placed;
    if (!r.ok) return r;
    // the page ends under the lowest panel, so the figure carries no empty band
    const bottom = SQ * Math.ceil((Math.max(...r.items.filter(x => x.ok).map(x => x.y + x.h)) + 1) / SQ);
    if (bottom < layout.page.h || r.items.some(x => x.ok && x.y + x.h > layout.page.h)) {
      layout.page.h = Math.max(50, bottom);
      used = placed.map(p => Object.assign({}, p, { cell: Object.assign({}, p.cell, { rows: Math.max(1, Math.min(p.cell.rows, layout.page.h / SQ - p.cell.row)) }) }));
      r = F.panel(layout, used);
      if (!r.ok) return r;
    }
    const nb = notesBelow(fig, F, W);
    if (nb) {
      layout.page.h += nb.h;
      r = F.panel(layout, used);
      if (!r.ok) return r;
      r = Object.assign({}, r, { svg: r.svg.replace(/<\/svg>$/, nb.svg(layout.page.h) + '</svg>') });
    }
    const drawnItems = r.items.map((x, i) => Object.assign({}, x, { axisNow: sizes[i] ? sizes[i].axis : null, xAxisNow: sizes[i] ? sizes[i].xAxis : null, data: items[i] ? items[i].data : null }));
    return { ok: true, svg: r.svg, notes: nb ? nb.at(layout.page.h) : [], w: r.w, h: r.h, items: drawnItems, cells: placed.map(p => p.cell), empty: emptyCells(), caption: hiddenNote(titled(caption(fig, study, drawnItems), fig), fig, drawnItems.length) };
  }

  /* Notes on the figure (TF-G-4; job figure-fix, 5 Dec 2026): a graph chosen although it does not fit these data
     adds one note naming the problem, as ordinary text under the panels, so it is in the figure on screen and in every
     export; the person can delete it. fig.notes: [{ panel, graph, text }]. Text is escaped by the figures module. */
  const NOTE_PT = 8;
  function notesBelow(fig, F, W) {
    const notes = Array.isArray(fig.notes) ? fig.notes.filter(n => isObj(n) && typeof n.text === 'string' && n.text) : [];
    if (!notes.length) return null;
    const mmToPt = 72 / 25.4, perLine = Math.max(20, Math.floor(W * mmToPt / (NOTE_PT * 0.52))), lineMm = NOTE_PT * 1.3 / mmToPt;
    const wrap = t => { const out = []; let line = ''; for (const w of t.slice(0, 400).split(/\s+/)) { if (line && (line + ' ' + w).length > perLine) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; } if (line) out.push(line); return out; };
    const blocks = notes.map(n => ({ n, lines: wrap(n.text) }));
    const h = Math.ceil(blocks.reduce((a, b) => a + b.lines.length, 0) * lineMm + 3);
    return {
      h,
      svg(pageH) {
        let y = pageH - h + 1, out = '';
        blocks.forEach((b, i) => {
          const body = b.lines.map((l, k) => F.svg.text(0, (y + lineMm * (k + 0.8)) * mmToPt, l, { size: NOTE_PT, colour: '#1d2b3a' })).join('');
          out += F.svg.group('note', body, { 'data-note': i });
          y += b.lines.length * lineMm;
        });
        return out;
      },
      at(pageH) { let y = pageH - h + 1; return blocks.map((b, i) => { const at = { i, y, h: b.lines.length * lineMm }; y += at.h; return at; }); },
    };
  }

  /* The caption's title as the person wrote it on the figure (Part B: double-click to edit in place, with the format bar):
     fig.caption.title, runs, after "Figure 1. "; every other word stays the analysis's own. Pieces of the title carry
     edit: 'title' (the page edits them); text that reads like a result is never drawn. */
  function titled(pieces, fig) {
    const F = root.TallyFigures, t = isObj(fig.caption) ? fig.caption.title : null, head = pieces[0], pre = String(fig.name || '') + '. ';
    if (!Array.isArray(t) || !F || !F.rich || !head || !head.bold || !head.text.startsWith(pre)) return pieces;
    const runs = F.rich.clean(t);
    if (!runs || !runs.length || (F.model && F.model.looksLikeResult(F.rich.plain(runs)))) return pieces;
    return [{ text: pre, bold: true }].concat(runs.map(r => Object.assign({}, r, { edit: 'title' })), pieces.slice(1));
  }
  /* formatted words of a panel (d.rich, kept by the page) as the figures module draws them: group names in the order drawn */
  function richOf(d, m) {
    const r = isObj(d.rich) ? d.rich : null; if (!r) return null;
    const out = {};
    for (const k of ['y-title', 'x-title']) if (Array.isArray(r[k])) out[k] = r[k];
    if (isObj(r.groups)) out['x-labels'] = ordered(m, d).map(g => { const x = r.groups[m.groups.indexOf(g)]; return Array.isArray(x) ? x : null; });
    return out;
  }
  /* Points hidden from view (figure menu, still 01) still count in every number; the caption says so, so no reader
     takes the drawn dots for the whole sample. */
  function hiddenNote(pieces, fig, n) {
    let k = 0;
    for (const p of fig.panels.slice(0, n)) { const mp = p.d && p.d.marks && p.d.marks.points; if (mp) for (const m of Object.values(mp)) if (m && m.hidden === true) k++; }
    if (!k) return pieces;
    return pieces.concat([{ text: ' ' + (k === 1 ? tr('1 point is hidden. All statistics include it.') : tr('{n} points are hidden. All statistics include them.', { n: k })) }]);
  }

  /* What the marks over the dots are, for the graph each panel draws (job figure-edit, fault 7: Box and dots was
     captioned as Dots). The box words are the report's own (report-writer.js); panels drawn differently say theirs by letter. */
  const MARKS = {
    dots: N_('Bracket: mean and 95% CI.'),
    box: N_('Line in the box: median. Box: quartiles. Whiskers: the furthest values within 1.5 times the height of the box.'),
    violin: N_('Outline: how the values are spread.'),
    bardots: N_('Bar and bracket: mean and 95% CI.'),
    bar: N_('Bar and bracket: mean and 95% CI.'),
    median: N_('Bracket: median and quartiles.'),
    dotsSd: N_('Bracket: mean and SD.'),
    dotsNone: N_('No error bars are drawn.'),
    pairs: N_('Thin lines join the readings of each unit; the bold line joins the means.'),
    pairsMedian: N_('Thin lines join the readings of each unit; the bold line joins the medians.'),
    diff: N_('Bracket: difference from the first group and its 95% CI.'),
    diffPaired: N_('Each dot: the difference for one unit. Bracket: mean difference and 95% CI.'),
    hist: N_('Bars: how many values fall in each range.'),
    pie: N_('Slices: each group\u2019s share of the total.'),
    scatter: N_('Each dot: one value at its amount.'),
    fit: N_('Line: least-squares fit with its 95% confidence band.'),
    curve: N_('Curve: four-parameter logistic fit; amounts on a log10 scale.'),
  };
  const markKey = (d, study) => { const g = (d && d.graph) || 'dots'; if (g === 'dots' && d.intervals === 'none') return 'dotsNone'; if (g === 'dots' && d.intervals === 'sd' && d.average !== 'median') return 'dotsSd'; return g === 'dots' && d.average === 'median' ? 'median' : g === 'pairs' && d.average === 'median' ? 'pairsMedian' : g === 'diff' && study && study.paired === true ? 'diffPaired' : g; };
  const INTERVAL_KEYS = new Set(['dots', 'bardots', 'bar', 'median', 'dotsSd', 'diff', 'diffPaired']);
  function panelHasInterval(p, study) {
    const m = study && p ? measureOf(study, p.measure) : null;
    if (!m || !Array.isArray(m.groups) || !m.groups.length) return true;
    return m.groups.some(g => Array.isArray(g.values) && g.values.filter(Number.isFinite).length >= 2);
  }
  function marksOf(fig, items, study) {
    const ws = fig.panels.slice(0, items.length).map(p => {
      const k = markKey(p && p.d, study);
      if (INTERVAL_KEYS.has(k) && !panelHasInterval(p, study)) {
        return k === 'bar' || k === 'bardots'
          ? tr('Bar: single value per group (no interval can be estimated with n = 1).')
          : tr('No interval is drawn (too few values per group to estimate an interval).');
      }
      return tr(MARKS[k] || MARKS.dots);
    });
    return ws.every(w => w === ws[0]) ? ws[0] : ws.map((w, i) => (items[i].letter ? items[i].letter + ': ' : '') + w).join(' ');
  }

  /* Stars above the brackets (DECISIONS 5 Dec 2026: Exact, Stars (* to ****) or Off): when a panel with brackets shows stars, the
     legend states their levels, from the figures module's own table (F.make.STARS), each P in italic:
     " * P < 0.05, ** P < 0.01, *** P < 0.001, **** P < 0.0001; ns, P ≥ 0.05". */
  const starred = (fig, items) => items.some((it, i) => Array.isArray(it.pairs) && it.pairs.length && fig.panels[i] && isObj(fig.panels[i].d) && fig.panels[i].d.pMarks === 'stars');
  function starKey() {
    const F = root.TallyFigures, S = (F && F.make && F.make.STARS) || [[0.0001, '****'], [0.001, '***'], [0.01, '**'], [0.05, '*']];
    const out = [];
    [...S].reverse().forEach(([t, s], i) => out.push({ text: (i ? ', ' : ' ') + s + ' ' }, { text: 'P', italic: true }, { text: ' < ' + String(t) }));
    return out.concat([{ text: '; ' + tr('ns') + ', ' }, { text: 'P', italic: true }, { text: ' \u2265 0.05' }]);
  }

  /* The caption: a bold title naming each panel's measure and letter, then what the marks and P values are.
     Returned as pieces { text, bold, italic } so the screen builds it without markup from data. */
  function caption(fig, study, items) {
    const ms = fig.panels.slice(0, items.length).map(p => measureOf(study, p.measure));
    const named = ms.map((m, i) => (i && study.own !== true ? m.name.toLowerCase() : m.name) + (items.length > 1 && items[i].letter ? ' (' + items[i].letter + ')' : ''));
    const list = named.length === 1 ? named[0] : named.length === 2 ? tr('{a} and {b}', { a: named[0], b: named[1] }) : tr('{list} and {last}', { list: named.slice(0, -1).join(', '), last: named[named.length - 1] });
    if (study.own === true) return ownCaption(fig, study, items, ms, list);
    const out = [{ text: tr('{name}. {list} of {subject} {on}.', { name: fig.name, list, subject: study.subject, on: study.on }), bold: true }];
    const defs = ms.filter((m, i) => m.define && ms.indexOf(m) === i).map(m => tr(m.define));
    const ns = [...new Set(ms[0].groups.map(g => g.values.length))];
    const nWords = ns.length === 1 ? tr('n = {n} {units} per {group}', { n: ns[0], units: ns[0] === 1 ? study.unit : study.units, group: study.groupWord }) : ms[0].groups.map(g => g.name + ' n = ' + g.values.length).join(', ');
    let body = ' ' + defs.join(' ') + (defs.length ? ' ' : '') + tr('Each dot is one {unit}, {note} ({n}).', { unit: study.unit, note: study.note, n: nWords }) + ' ' + marksOf(fig, items, study);
    const pairs = items.some(it => Array.isArray(it.pairs) && it.pairs.length);
    if (!pairs) return out.concat([{ text: body }]);
    body += ' ' + tr("Brackets above: Welch\u2019s t-test for each pair of {groups}, Holm-adjusted", { groups: study.groupsWord }) + ' ';
    if (starred(fig, items)) return out.concat([{ text: body }, { text: 'P', italic: true }, { text: ';' }, ...starKey(), { text: '.' }]);
    return out.concat([{ text: body }, { text: 'P', italic: true }, { text: '.' }]);
  }

  /* what the marks above a time course compared at each timepoint (the groups with 2 or more readings, the rest named as left out of that test),
     so the caption never claims a group comparison the figure did not run */
  function markIntro(data, cats, xWord) {
    const pt = data && Array.isArray(data.pTests) ? data.pTests : [];
    const sig = t => JSON.stringify([t.tested, t.excluded.map(e => e.name + '|' + e.n)]);
    const all = data && Number.isFinite(data.nGroups) ? data.nGroups : 0;
    if (!pt.length || (pt.every(t => t.tested.length === all && !t.excluded.length) && pt.some(t => t.tested.length))) {
      return tr('Marks above curves: Holm-adjusted group comparison at each {x}', { x: xWord });
    }
    const kind = t => (t.tested.length >= 3 ? tr('Welch\u2019s ANOVA') : tr('Welch\u2019s t-test'));
    const left = t => t.excluded.map(e => e.name + ' (n = ' + e.n + ')').join(', ');
    const detail = t => (t.tested.length
      ? (t.excluded.length ? tr('{tested} only; {left} excluded from test', { tested: t.tested.join(' vs '), left: left(t) }) : tr('all groups'))
      : tr('no test (fewer than two groups with two or more values)') + (t.excluded.length ? '; ' + tr('{left} excluded from test', { left: left(t) }) : ''));
    const what = t => (t.tested.length ? kind(t) + ', ' : '') + detail(t);
    const bySig = new Map();
    pt.forEach(t => { const k = sig(t) + (t.tested.length >= 3 ? 'a' : 'w'); if (!bySig.has(k)) bySig.set(k, { t, days: [] }); bySig.get(k).days.push(cats[t.ci] !== undefined ? cats[t.ci] : String(t.ci + 1)); });
    const parts = [...bySig.values()];
    if (parts.length === 1) return parts[0].t.tested.length
      ? tr('Marks above curves: Holm-adjusted {kind} at each {x}, {detail}', { kind: kind(parts[0].t), x: xWord, detail: detail(parts[0].t) })
      : tr('Marks above curves: {detail}', { detail: detail(parts[0].t) });
    return tr('Marks above curves: Holm-adjusted tests, {list}', { list: parts.map(q => q.days.join(', ') + ': ' + what(q.t)).join('; ') });
  }

  /* The caption of the user's own data (study.js): only their labels and general words. What a dot is and how many
     were counted are the hand-over's facts (measure.counted and the values drawn), so the n written is the n drawn. */
  function ownCaption(fig, study, items, ms, list) {
    if (study && study.timeCourse) {
      const tc = study.timeCourse, p0 = fig.panels[0], d0 = p0 ? p0.d : {};
      const gCol = d0.splitGroup !== undefined ? d0.splitGroup : tc.groupCol;
      const gChoice = (tc.groupChoices || []).find(c => c.col === gCol);
      const gName = gCol >= 0 ? (gChoice ? gChoice.name : tc.groupName) : '';
      const span = tc.categories.length >= 2 ? `${tc.categories[0]} to ${tc.categories[tc.categories.length - 1]}` : (tc.categories[0] || '');
      const head = gName
        ? tr('{name}. {y} over time ({span}) by {g}.', { name: fig.name, y: tc.yName || tr('Measurement'), span, g: gName })
        : tr('{name}. {y} over time ({span}).', { name: fig.name, y: tc.yName || tr('Measurement'), span });
      const eb = d0.errorBar || tc.errorBar || 'ci95';
      const item0 = items && items[0] && items[0].data && Array.isArray(items[0].data.series) ? items[0].data.series : null;
      const eligibleRows = Number.isInteger(gCol) && gCol >= 0
        ? (tc.rows || []).filter(r => r.g && String(r.g[gCol] || '').trim() !== '')
        : (tc.rows || []);
      const cats = Array.isArray(tc.categories) ? tc.categories : [];
      const dayCounts = item0 && cats.length
        ? cats.map((name, ci) => ({ name, n: item0.reduce((acc, s) => { const pt = (s.points || []).find(q => q.x === ci); return acc + (pt && Number.isFinite(pt.n) ? pt.n : 0); }, 0) }))
        : cats.length
          ? cats.map((name, ci) => ({ name, n: eligibleRows.filter(r => r.vals && r.vals[ci] !== null && Number.isFinite(r.vals[ci])).length }))
          : (Array.isArray(tc.dayCounts) ? tc.dayCounts : []);
      const allPts = item0 ? item0.flatMap(s => s.points || []) : [];
      const hasInterval = allPts.length ? allPts.some(pt => pt && pt.n >= 2) : (eligibleRows.length >= 2);
      const hasSingleton = allPts.length ? allPts.some(pt => pt && pt.n < 2) : false;
      const baseEbTxt = eb === 'iqr' ? tr('median and IQR') : eb === 'sd' ? tr('mean and SD') : eb === 'none' ? tr('group means') : tr('mean and 95% CI');
      const ebTxt = eb !== 'none' && !hasInterval
        ? tr('single values (no interval can be estimated with n = 1)')
        : eb !== 'none' && hasSingleton
          ? baseEbTxt + ' (' + tr('single value where n = 1') + ')'
          : baseEbTxt;
      const ns = dayCounts.length
        ? dayCounts.map(dc => dc.name + ' n = ' + dc.n)
        : (ms[0] && ms[0].groups ? ms[0].groups.map(g => g.name + ' n = ' + g.values.length) : []);
      const nLine = ns.length > 4 ? `${ns[0]}, \u2026, ${ns[ns.length - 1]}` : ns.join(', ');
      const body = ' ' + tr('Points show {eb} ({n}).', { eb: ebTxt, n: nLine || ('n = ' + eligibleRows.length) })
        + (d0.showIndiv || tc.showIndiv ? ' ' + tr('Faint lines show individual trajectories.') : '')
        + (study.figureOnly === true ? ' ' + tr('Descriptive figure only; no statistical test has been run.') : '');
      const pmMode = study.figureOnly === true ? 'off' : (d0.pMarks || 'stars');
      if (gName && pmMode !== 'off') {
        const xWord = String(tc.xLabel || tr('timepoint')).toLowerCase();
        const starIntro = ' ' + markIntro(items[0] && items[0].data, tc.categories, xWord);
        if (pmMode === 'stars') {
          const sk = starKey();
          if (sk.length && typeof sk[0].text === 'string') sk[0] = Object.assign({}, sk[0], { text: sk[0].text.replace(/^\s+/, '') });
          return [{ text: head, bold: true }, { text: body + starIntro + ' (' }, ...sk, { text: ').' }];
        }
        return [{ text: head, bold: true }, { text: body + starIntro + ' (exact ' }, { text: 'P', italic: true }, { text: ').' }];
      }
      return [{ text: head, bold: true }, { text: body }];
    }
    if (study && study.relate) {
      const rel = study.relate, p0 = fig.panels[0], d0 = p0 ? p0.d : {};
      if (!['scatter', 'fit', 'curve'].includes(d0.graph)) {
        const rg = relateGroups(study, d0);
        if (rg) {
          const head = rg.gName
            ? tr('{name}. {y} by {g}.', { name: fig.name, y: rg.yName, g: rg.gName })
            : tr('{name}. {y}.', { name: fig.name, y: rg.yName });
          const nStr = rg.groups.length > 1
            ? rg.groups.map(g => g.name + ' n = ' + g.values.length).join(', ')
            : 'n = ' + (rg.groups[0] ? rg.groups[0].values.length : 0);
          const nTxt = tr('Each dot is one row of the datasheet ({n}).', { n: nStr });
          const noTest = study.figureOnly === true ? ' ' + tr('Descriptive figure only; no statistical test has been run.') : '';
          return [{ text: head, bold: true }, { text: ' ' + nTxt + ' ' + marksOf(fig, items, study) + noTest }];
        }
      }
      const X = root.TallyFigurePage && root.TallyFigurePage.xy;
      const rr = X && X.resolveRelate ? X.resolveRelate(d0, rel) : null;
      const swap = d0.swapXY === true;
      const yName = rr ? rr.yName : (swap ? rel.xName : rel.yName), xName = rr ? rr.xName : (swap ? rel.yName : rel.xName);
      const effRows = rr ? rr.rows : rel.rows;
      const gCol = d0.splitGroup !== undefined ? d0.splitGroup : rel.groupCol;
      const gChoice = (rel.groupChoices || []).find(c => c.col === gCol);
      const gName = gCol >= 0 ? (gChoice ? gChoice.name : rel.groupName) : '';
      const head = gName
        ? tr('{name}. {y} against {x} by {g}.', { name: fig.name, y: yName, x: xName, g: gName })
        : tr('{name}. {y} against {x}.', { name: fig.name, y: yName, x: xName });
      const relData = items && items[0] && items[0].data ? items[0].data : null;
      const relSeries = relData && Array.isArray(relData.series) ? relData.series : null;
      const shownN = relSeries ? relSeries.reduce((acc, s) => acc + (Array.isArray(s.points) ? s.points.length : 0), 0)
        : (Number.isInteger(gCol) && gCol >= 0 ? effRows.filter(r => r.g && String(r.g[gCol] || '').trim() !== '').length : effRows.length);
      const nTxt = tr('Each dot is one row of the datasheet (n = {n}).', { n: shownN });
      const hasVisibleFit = relSeries ? relSeries.some(s => !!s.fit) : !!(relData && relData.fit);
      const lineOn = !(d0.fit && d0.fit.line === false), bandOn = !(d0.fit && d0.fit.band === false);
      const mk = d0.graph === 'curve' && hasVisibleFit && !relSeries
        ? tr(MARKS.curve)
        : d0.graph === 'fit' && hasVisibleFit && (lineOn || bandOn)
          ? (lineOn && bandOn ? tr(MARKS.fit) : lineOn ? tr('Line: least-squares fit.') : tr('Band: 95% confidence band of the least-squares fit.'))
          : tr(MARKS.scatter);
      const noTest = study.figureOnly === true ? ' ' + tr('Descriptive figure only; no statistical test has been run.') : '';
      return [{ text: head, bold: true }, { text: ' ' + nTxt + ' ' + mk + noTest }];
    }
    const tr0 = root.TALLY_T ? root.TALLY_T.tr : (x, v) => x.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
    const said = x => (x.k === 'started' ? tr0('started {v}', { v: x.text }) : x.k === 'by' ? tr0('measured by {v}', { v: x.text }) : x.text);
    const chosen = study.fig && Array.isArray(study.fig.legend) ? study.fig.legend : null;   /* the fields chosen for the legend in the panel (C18) */
    const c0 = ms[0].counted || {}, who = chosen ? chosen.map(said).join(', ') : [study.species, study.strain].filter(x => typeof x === 'string' && x).join(', ');
    /* the species and strain from the title row beside what one is (Part B, must-have 4): "mice (Mus musculus, C57BL/6)" */
    const many = c0.level === 'one' && c0.many ? (who ? tr('{many} ({who})', { many: c0.many, who }) : c0.many) : who;
    const own = study.fig && study.fig.title ? study.fig.title : '';   /* the title as checked in the panel (C18): the legend's first sentence */
    const head = own ? (who ? tr('{name}. {title} ({who}).', { name: fig.name, title: own, who }) : tr('{name}. {title}.', { name: fig.name, title: own }))
      : many && study.given ? tr('{name}. {list} of {many} by {given}.', { name: fig.name, list, many, given: study.given })
      : study.given ? tr('{name}. {list} by {given}.', { name: fig.name, list, given: study.given })
        : many ? tr('{name}. {list} of {many}.', { name: fig.name, list, many }) : tr('{name}. {list}.', { name: fig.name, list });
    const dot = m => {
      const c = m.counted || {}, ns = [...new Set(m.groups.map(g => g.values.length))];
      const n = ns.length > 1 ? m.groups.map(g => g.name + ' n = ' + g.values.length).join(', ')
        : m.groups.length > 1 ? (c.level === 'one' && c.many ? tr('n = {n} {u} per group', { n: ns[0], u: c.many }) : tr('n = {n} per group', { n: ns[0] })) : 'n = ' + ns[0];
      if (!c.averaged && c.uniqueIds > 0 && c.uniqueIds < c.rows) {
        return tr('Each dot is one reading ({n}; {u} unique IDs, technical replicates are not averaged in this descriptive plot).', { n, u: c.uniqueIds });
      }
      return c.averaged ? tr('Each dot is one {one}, the mean of its rows ({n}).', { one: c.one, n })
        : c.one ? tr('Each dot is one {one} ({n}).', { one: c.one, n }) : study.grouped && !study.given ? tr('Each dot is one value ({n}).', { n }) : tr('Each dot is one row of the datasheet ({n}).', { n });
    };
    const dots = ms.map(dot), same = dots.every(d => d === dots[0]);
    let body = ' ' + (same ? dots[0] : dots.map((d, i) => (items[i].letter ? items[i].letter + ': ' : '') + d).join(' ')) + ' ' + marksOf(fig, items, study);
    /* the legend's first sentence, the species in it italic (its Latin parts only; polish, 5 Dec 2026: the full name in each legend) */
    const SP = root.TallySpecies, sp = typeof study.species === 'string' ? study.species : '', at = sp && SP && SP.isLatin(sp) ? head.indexOf(sp) : -1;
    const top = at < 0 ? [{ text: head, bold: true }] : [{ text: head.slice(0, at), bold: true }, ...SP.unit([sp]).say(sp).map(r => Object.assign({ text: r.text, bold: true }, r.italic ? { italic: true } : null)), { text: head.slice(at + sp.length), bold: true }].filter(r => r.text);
    if (!items.some(it => Array.isArray(it.pairs) && it.pairs.length)) {
      return [...top, { text: body + (study.figureOnly === true ? ' ' + tr('Descriptive figure only; no statistical test has been run.') : '') }];
    }
    /* the Result page's own two sentences (result.js): one pair is one test, with nothing to adjust */
    const multi = Math.max(...ms.map(m => m.groups.length)) > 2;
    if (starred(fig, items)) return [...top, { text: body + ' ' + (multi ? tr("Stars above are from Welch's t-test for each pair, Holm-adjusted:") : tr("The stars above are from Welch's t-test:")) }, ...starKey(), { text: '.' }];
    body += ' ' + (multi ? tr("P values above are from Welch's t-test for each pair, Holm-adjusted.") : tr("The P value above is from Welch's t-test."));
    return [...top, { text: body }];
  }

  /* Undo and redo of the figures. reset() leaves nothing to undo: the dialog says so. A step can carry a name typed
     on the page and kept in the sheet (tag: { kind: 'title' | 'group', col, value, was, now }); undo and redo hand it
     back so the page writes the old or new name through its host. saved() and history(page, saved) carry the steps
     over when the host draws the page again from the sheet (job figure-edit, fault 6). */
  function history(page, saved) {
    const ok = a => Array.isArray(a) && a.length <= MAX_UNDO && a.every(e => isObj(e) && typeof e.f === 'string');
    const okNames = s => isObj(s) && ok(s.back) && ok(s.fwd);
    const back = okNames(saved) ? saved.back.map(e => Object.assign({}, e)) : [], fwd = okNames(saved) ? saved.fwd.map(e => Object.assign({}, e)) : [];
    const now = () => JSON.stringify(page.figures);
    return {
      change(fn) { back.push({ f: now() }); if (back.length > MAX_UNDO) back.shift(); fwd.length = 0; fn(page); },
      tag(name) { if (back.length && isObj(name)) back[back.length - 1].name = Object.assign({}, name); },
      undo() { if (!back.length) return false; const e = back.pop(); fwd.push({ f: now(), name: e.name }); page.figures = JSON.parse(e.f); page.current = Math.min(page.current, page.figures.length - 1); return e.name ? { name: e.name } : true; },
      dropRedo() { fwd.length = 0; },
      redo() { if (!fwd.length) return false; const e = fwd.pop(); back.push({ f: now(), name: e.name }); page.figures = JSON.parse(e.f); page.current = Math.min(page.current, page.figures.length - 1); return e.name ? { name: e.name } : true; },
      reset(study) { const f = page.figures[page.current], n = page.current + 1, fresh = newFigure(study, n, f.panels.map(p => p.measure)); fresh.id = f.id; fresh.name = f.name; page.figures[page.current] = fresh; back.length = 0; fwd.length = 0; },
      saved() { return { back: back.map(e => Object.assign({}, e)), fwd: fwd.map(e => Object.assign({}, e)) }; },
      get canUndo() { return back.length > 0; }, get canRedo() { return fwd.length > 0; },
    };
  }

  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  NS.model = { richOf, titled, withText, journals, journalOf, applyJournal, TALLY_STYLE, keyShown, manyColours, errorBars, errorBarOf, withErrorBar, ERRORBAR_IDS, orderOf, ordered, start, newFigure, draw, caption, history, clone, WIDTHS, titleOf, bracketsAllowed };
})(typeof window !== 'undefined' ? window : globalThis);

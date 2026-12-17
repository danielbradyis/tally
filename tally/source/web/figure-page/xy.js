/* Tally figure page, the graphs of a response against amounts (job figure-fix, 5 Dec 2026): scatter, scatter with a
   fitted straight line and its 95% band, and the dose curve (four-parameter logistic). The groups are amounts
   (graphTable.amounts): every value is a point at its group's amount. No screen code; tested in Node.
   Numbers: the straight line is Stats.linreg (stats.js); its pointwise 95% confidence band is
   fit ± t(0.975, n − 2) · s · √(1/n + (x − x̄)² / Sxx), checked against statsmodels in test/graph-xy.test.mjs on the
   reference values of tally/engine/plotdata/test/refs.json. The curve is Stats.fourPL (the Result's own fit), drawn
   on log10 of the amount, as the fit itself is; amounts of zero cannot sit on that axis and are left out, and the
   result says how many. NS.xy.panel(d, m, study) -> { ok, description, data, left } or { ok: false, reason }.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => root.TALLY_T.tr(text, vars);
  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  const GRAPHS = ['scatter', 'fit', 'curve', 'timecourse'];
  const GRID = 60;

  function points(m) {
    const at = NS.graphTable.amounts(m);
    if (!at) return null;
    const out = [];
    m.groups.forEach((g, i) => { for (const v of g.values) if (Number.isFinite(v)) out.push({ x: at[i], y: v }); });
    return out;
  }
  /* the least-squares line and its pointwise confidence band at GRID amounts from the smallest to the largest */
  function lineBand(x, y, conf = 0.95, at = null) {
    const S = root.Stats, f = S.linreg(x, y, { conf });
    if (!f.ok) return { ok: false, reason: f.status || 'no-fit' };
    const tc = S.tInv(1 - (1 - conf) / 2, f.df), lo = Math.min(...x), hi = Math.max(...x);
    const xs = at || Array.from({ length: GRID }, (_, i) => lo + (hi - lo) * i / (GRID - 1));
    const band = xs.map(x0 => {
      const fit = f.intercept + f.slope * x0, c = tc * f.s * Math.sqrt(1 / f.n + (x0 - f.mx) ** 2 / f.sxx);
      return { x: x0, fit, ciLo: fit - c, ciHi: fit + c };
    });
    return { ok: true, band, slope: f.slope, intercept: f.intercept, r2: f.r2 };
  }
  /* the four-parameter curve on log10 amounts */
  function curve(x, y) {
    const S = root.Stats, f = S.fourPL(x, y);
    if (!f.ok) return { ok: false, reason: f.status || 'no-fit', words: f.message || '' };
    const lx = x.filter(v => v > 0).map(Math.log10), lo = Math.min(...lx), hi = Math.max(...lx);
    const band = Array.from({ length: GRID }, (_, i) => {
      const x0 = lo + (hi - lo) * i / (GRID - 1), fit = f.bottom + (f.top - f.bottom) / (1 + 10 ** ((f.logEC50 - x0) * f.hill));
      return { x: x0, fit, ciLo: fit, ciHi: fit };
    });
    return { ok: true, band, ec50: f.ec50, fit: f };
  }
  function pairedMeasures(m, study) {
    if (!study || study.grouped || !Array.isArray(study.measures) || study.measures.length < 2) return null;
    if (NS.graphTable && typeof NS.graphTable.rowOf === 'function' && NS.graphTable.rowOf(study, m) !== 'relate') return null;
    const xm = study.measures[0], ym = study.measures[1];
    const xg = xm && xm.groups && xm.groups[0] && xm.groups[0].values, yg = ym && ym.groups && ym.groups[0] && ym.groups[0].values;
    if (!Array.isArray(xg) || !Array.isArray(yg)) return null;
    const n = Math.min(xg.length, yg.length), pts = [];
    for (let i = 0; i < n; i++) if (Number.isFinite(xg[i]) && Number.isFinite(yg[i])) pts.push({ x: xg[i], y: yg[i] });
    return pts.length >= 3 ? { pts, xTitle: NS.model.titleOf(xm), yTitle: NS.model.titleOf(ym) } : null;
  }
  function resolveRelate(d, rel) {
    if (!rel) return null;
    const choices = Array.isArray(rel.numChoices) ? rel.numChoices : [];
    const byCol = c => choices.find(x => x.col === c) || null;
    let xCol = Number.isInteger(d && d.xCol) && byCol(d.xCol) ? d.xCol : rel.xCol;
    let yCol = Number.isInteger(d && d.yCol) && byCol(d.yCol) ? d.yCol : rel.yCol;
    if (d && d.swapXY === true) { const tmp = xCol; xCol = yCol; yCol = tmp; }
    const xm = byCol(xCol), ym = byCol(yCol);
    const xName = xm ? xm.name : (xCol === rel.yCol ? rel.yName : rel.xName);
    const xUnit = xm ? xm.unit : (xCol === rel.yCol ? rel.yUnit : rel.xUnit);
    const yName = ym ? ym.name : (yCol === rel.xCol ? rel.xName : rel.yName);
    const yUnit = ym ? ym.unit : (yCol === rel.xCol ? rel.xUnit : rel.yUnit);
    const customCols = Array.isArray(rel.allRows) && (xCol !== rel.xCol || yCol !== rel.yCol) && !(xCol === rel.yCol && yCol === rel.xCol);
    let rows;
    if (customCols) {
      rows = [];
      for (const r of rel.allRows) {
        const xv = r.vals ? r.vals[xCol] : null, yv = r.vals ? r.vals[yCol] : null;
        if (typeof xv === 'number' && Number.isFinite(xv) && typeof yv === 'number' && Number.isFinite(yv)) {
          rows.push({ x: xv, y: yv, g: r.g });
        }
      }
    } else if (xCol === rel.yCol && yCol === rel.xCol) {
      rows = (rel.rows || []).map(r => ({ x: r.y, y: r.x, g: r.g }));
    } else {
      rows = rel.rows || [];
    }
    return { xCol, yCol, xName, xUnit, yName, yUnit, rows };
  }
  function relatePanel(d, study) {
    const rel = study && study.relate;
    if (!rel || !Array.isArray(rel.rows) || rel.rows.length < 3) return null;
    const res = resolveRelate(d, rel);
    if (!res || res.rows.length < 3) return { ok: false, reason: 'no-data', words: tr('Need at least three complete X-Y pairs to draw this scatter plot.') };
    const title = (nm, u) => nm + (u ? ' (' + u + ')' : '');
    const xTitle = title(res.xName, res.xUnit);
    const yTitle = title(res.yName, res.yUnit);
    const gCol = d.splitGroup !== undefined ? d.splitGroup : rel.groupCol;
    const base = Object.assign({}, d, { graph: 'relate', comparisons: 'none' });
    if (Number.isInteger(gCol) && gCol >= 0) {
      if (d.graph === 'curve') {
        return { ok: false, reason: 'grouped_curve_unsupported', words: tr('Dose-response 4PL curve is only available for an unsplit series.') };
      }
      const by = new Map();
      let eligible = 0;
      for (const row of res.rows) {
        const gn = row.g && row.g[gCol] ? String(row.g[gCol]).trim() : '';
        if (!gn) continue;
        eligible++;
        if (!by.has(gn)) by.set(gn, []);
        by.get(gn).push({ x: row.x, y: row.y });
      }
      const entries = [...by.entries()].filter(([, pts]) => pts.length >= 1);
      if (entries.length < 2) {
        return { ok: false, reason: 'split_too_few_groups', words: tr('Split by group needs at least two groups with eligible rows.') };
      }
      if (entries.length > 8) {
        return { ok: false, reason: 'split_too_many_groups', words: tr('Too many groups ({n}) to split on one chart (maximum 8).', { n: entries.length }) };
      }
      const fitOff = !!(d.fit && d.fit.line === false && d.fit.band === false);
      const series = entries.map(([name, pts]) => {
        let fit = null;
        if (d.graph === 'fit' && !fitOff && pts.length >= 3) {
          const L = lineBand(pts.map(p => p.x), pts.map(p => p.y));
          if (L.ok) fit = { band: L.band, slope: L.slope, intercept: L.intercept, r2: L.r2 };
        }
        return { name, points: pts, fit };
      });
      return { ok: true, description: base, data: { series, xTitle, yTitle }, left: res.rows.length - eligible };
    }
    const pts = res.rows.map(r => ({ x: r.x, y: r.y }));
    if (d.graph === 'scatter') return { ok: true, description: base, data: { points: pts, xTitle, yTitle }, left: 0 };
    if (d.graph === 'fit') {
      const L = lineBand(pts.map(p => p.x), pts.map(p => p.y));
      if (!L.ok) return { ok: false, reason: L.reason };
      return { ok: true, description: base, data: { points: pts, fit: { band: L.band, slope: L.slope, intercept: L.intercept, r2: L.r2 }, xTitle, yTitle }, left: 0 };
    }
    const C = curve(pts.map(p => p.x), pts.map(p => p.y));
    if (!C.ok) return { ok: false, reason: C.reason, words: C.words };
    const shown = pts.filter(p => p.x > 0).map(p => ({ x: Math.log10(p.x), y: p.y }));
    return { ok: true, description: Object.assign(base, { fit: Object.assign({}, d.fit, { band: false, curve: true }) }), data: { points: shown, fit: { band: C.band }, xTitle: tr('log10 of {title}', { title: xTitle }), yTitle }, left: pts.length - shown.length, ec50: C.ec50 };
  }
  function timeCoursePanel(d, study) {
    const tc = study && study.timeCourse;
    if (!tc || !Array.isArray(tc.categories) || tc.categories.length < 2 || !Array.isArray(tc.rows) || !tc.rows.length) return null;
    const S = root.Stats;
    const eb = ['ci95', 'sd', 'iqr', 'none'].includes(d.errorBar) ? d.errorBar : (tc.errorBar || 'ci95');
    const showIndiv = d.showIndiv !== undefined ? d.showIndiv === true : tc.showIndiv === true;
    const gCol = d.splitGroup !== undefined ? d.splitGroup : tc.groupCol;
    const summarise = vals => {
      const n = vals.length;
      if (!n) return null;
      const desc = S && S.describe ? S.describe(vals) : null;
      const mean = desc ? desc.mean : vals.reduce((a, b) => a + b, 0) / n;
      const sd = desc && Number.isFinite(desc.sd) ? desc.sd : 0;
      if (eb === 'iqr') {
        const med = desc && Number.isFinite(desc.median) ? desc.median : mean;
        const q1 = desc && Number.isFinite(desc.q1) ? desc.q1 : med;
        const q3 = desc && Number.isFinite(desc.q3) ? desc.q3 : med;
        return { y: med, lo: q1, hi: q3, n };
      }
      if (eb === 'sd') return { y: mean, lo: mean - sd, hi: mean + sd, n };
      if (eb === 'none' || n < 2) return { y: mean, lo: mean, hi: mean, n };
      const tc95 = S && S.tInv ? S.tInv(0.975, n - 1) : 1.96;
      const half = tc95 * sd / Math.sqrt(n);
      return { y: mean, lo: mean - half, hi: mean + half, n };
    };
    const buildSeries = (name, rowList) => {
      const points = [];
      for (let ci = 0; ci < tc.categories.length; ci++) {
        const vals = rowList.map(r => r.vals[ci]).filter(v => typeof v === 'number' && Number.isFinite(v));
        const st = summarise(vals);
        if (st) points.push({ x: ci, y: st.y, lo: st.lo, hi: st.hi, n: st.n });
      }
      const tracks = showIndiv ? rowList.map(r => r.vals.map((v, ci) => (typeof v === 'number' && Number.isFinite(v) ? { x: ci, y: v } : null)).filter(Boolean)).filter(tr => tr.length >= 2) : [];
      return { name, points, tracks };
    };
    let series = [];
    const grpRows = [];
    let left = 0;
    if (Number.isInteger(gCol) && gCol >= 0) {
      const by = new Map();
      let eligible = 0;
      for (const r of tc.rows) {
        const gn = r.g && r.g[gCol] ? String(r.g[gCol]).trim() : '';
        if (!gn) continue;
        eligible++;
        if (!by.has(gn)) by.set(gn, []);
        by.get(gn).push(r);
      }
      const entries = [...by.entries()].filter(([, list]) => list.length >= 1);
      if (entries.length < 2) {
        return { ok: false, reason: 'split_too_few_groups', words: tr('Split by group needs at least two groups with eligible rows.') };
      }
      if (entries.length > 8) {
        return { ok: false, reason: 'split_too_many_groups', words: tr('Too many groups ({n}) to split on one chart (maximum 8).', { n: entries.length }) };
      }
      series = entries.map(([name, list]) => buildSeries(name, list));
      entries.forEach(([name, list]) => grpRows.push({ name, list }));
      left = tc.rows.length - eligible;
    }
    if (!series.length) series = [buildSeries(tc.yName || tr('All data'), tc.rows)];
    /* Compute Holm-adjusted per-timepoint significance marks for Figures editor when a real test was run (never in figureOnly mode) */
    const pMarksMode = study && study.figureOnly === true ? 'off' : (d.pMarks || 'stars');
    const pMarks = [], pTests = [];
    if (pMarksMode !== 'off' && grpRows.length >= 2 && S) {
      const rawPs = [];
      for (let ci = 0; ci < tc.categories.length; ci++) {
        let pVal = NaN;
        /* only groups with 2 or more readings at this timepoint can be tested; the rest are named, never dropped silently */
        const per = grpRows.map(g => ({ name: g.name, vals: g.list.map(r => r.vals[ci]).filter(v => typeof v === 'number' && Number.isFinite(v)) }));
        const usable = per.filter(g => g.vals.length >= 2);
        const left = per.filter(g => g.vals.length < 2).map(g => ({ name: g.name, n: g.vals.length }));
        if (usable.length === 2 && S.welch) {
          const w = S.welch(usable[0].vals, usable[1].vals); if (w && w.ok) pVal = w.p;
        } else if (usable.length >= 3 && S.welchAnova) {
          const w = S.welchAnova(usable.map(g => g.vals)); if (w && w.ok) pVal = w.p;
        }
        pTests.push({ ci, tested: Number.isFinite(pVal) ? usable.map(g => g.name) : [], excluded: left, kind: usable.length >= 3 ? 'anova' : 'welch' });
        rawPs.push({ ci, p: pVal });
      }
      const tested = rawPs.filter(x => Number.isFinite(x.p));
      let adjList = tested.map(x => x.p);
      if (tested.length && S.holm) {
        const adj = S.holm(tested.map(x => x.p));
        adjList = Array.isArray(adj) ? adj : (adj && Array.isArray(adj.adjusted) ? adj.adjusted : (adj && Array.isArray(adj.p) ? adj.p : adjList));
      }
      tested.forEach((x, idx) => {
        const pa = Number.isFinite(adjList[idx]) ? adjList[idx] : x.p;
        if (pa < 0.05) {
          const lbl = pMarksMode === 'exact'
            ? (pa < 0.001 ? 'P < 0.001' : 'P = ' + pa.toFixed(pa < 0.01 ? 3 : 2))
            : (pa < 0.0001 ? '****' : pa < 0.001 ? '***' : pa < 0.01 ? '**' : '*');
          pMarks.push({ x: x.ci, p: pa, label: lbl });
        }
      });
    }
    const yTitle = typeof (d.titles || {}).y === 'string' && d.titles.y.trim()
      ? d.titles.y.trim()
      : (tc.yName || tr('Measurement')) + (tc.yUnit ? ' (' + tc.yUnit + ')' : '');
    const defaultX = (study && typeof study.xTitle === 'string') ? study.xTitle : (tc.xLabel || tr('Timepoint'));
    const xTitle = typeof (d.titles || {}).x === 'string' ? d.titles.x : defaultX;
    const base = Object.assign({}, d, { graph: 'timecourse', comparisons: 'none', errorBar: eb, showIndiv, pMarks: pMarksMode });
    return { ok: true, description: base, data: { categories: tc.tickLabels || tc.categories, series, xTitle, yTitle, pMarks, pTests, nGroups: grpRows.length }, left };
  }
  function panel(d, m, study) {
    if (!GRAPHS.includes(d.graph)) return { ok: false, reason: 'not-xy' };
    if (d.graph === 'timecourse') {
      const tp = timeCoursePanel(d, study);
      return tp || { ok: false, reason: 'no-data' };
    }
    const rp = relatePanel(d, study);
    if (rp) return rp;
    let pts = points(m), xTitle = study && typeof study.xTitle === 'string' && study.xTitle ? study.xTitle : tr('Amount'), yTitle = NS.model.titleOf(m);
    if (!pts || pts.length < 3) {
      const pm = pairedMeasures(m, study);
      if (!pm) return { ok: false, reason: 'not-amounts' };
      pts = pm.pts; xTitle = pm.xTitle; yTitle = pm.yTitle;
    }
    const base = Object.assign({}, d, { graph: 'relate', comparisons: 'none' });
    if (d.graph === 'scatter') return { ok: true, description: base, data: { points: pts, xTitle, yTitle }, left: 0 };
    if (d.graph === 'fit') {
      const L = lineBand(pts.map(p => p.x), pts.map(p => p.y));
      if (!L.ok) return { ok: false, reason: L.reason };
      return { ok: true, description: base, data: { points: pts, fit: { band: L.band, slope: L.slope, intercept: L.intercept, r2: L.r2 }, xTitle, yTitle }, left: 0 };
    }
    const C = curve(pts.map(p => p.x), pts.map(p => p.y));
    if (!C.ok) return { ok: false, reason: C.reason, words: C.words };
    const shown = pts.filter(p => p.x > 0).map(p => ({ x: Math.log10(p.x), y: p.y }));
    return { ok: true, description: Object.assign(base, { fit: Object.assign({}, d.fit, { band: false, curve: true }) }), data: { points: shown, fit: { band: C.band }, xTitle: tr('log10 of {title}', { title: xTitle }), yTitle }, left: pts.length - shown.length, ec50: C.ec50 };
  }
  NS.xy = { GRAPHS, points, lineBand, curve, panel, resolveRelate };
})(typeof window !== 'undefined' ? window : globalThis);

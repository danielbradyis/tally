/* Tally Descriptives (Patch 0A; Daniel, 8 Dec 2026, TASK 2): the values of each group described, with no test of a difference.
   One module for every page that shows them: the live pane beside the sheet (quick.js), the Result page (result.js), the Figures page
   (shell.js) and the Report (report-page.js), so each number is worked out once, in one place, and read the same way everywhere.
   Every number comes from code tested elsewhere:
     n, mean, SD, SEM, 95% CI of the mean (t), median, quartiles (type 7), min, max, range, CV, skewness G1, excess kurtosis G2:
       Stats.describe (stats.js; tests/stats.test.mjs); geometric mean, geometric SD and 95% CI: Stats.describe of the natural logs,
       transformed back; Shapiro-Wilk: Stats.shapiroWilk (Royston 1995, as R and SciPy); Brown-Forsythe: Stats.brownForsythe;
     the engine (engine/results): skewness (D'Agostino 1970 and Anscombe-Glynn 1983 z values), anderson_darling (Stephens' P),
       lilliefors (Dallal-Wilkinson P), two_variances (F test and Bonett 2006).
   Two pieces are new here, each checked against SciPy in tests/descriptives.test.mjs (tests/descriptives/refs.json):
     the 95% CI of the median, distribution-free, from the order statistics x(k) and x(n - k + 1) with k = qbinom(0.025, n, 0.5)
       (as DescTools MedianCI method "exact"; coverage at least 95%, none below 6 values), and
     the D'Agostino-Pearson omnibus K2 = z(skewness)^2 + z(kurtosis)^2, P = exp(-K2 / 2) (chi-squared, 2 df; SciPy normaltest),
       from the engine's two z values, so only from 20 values (the engine's kurtosis test needs 20).
   Wording (SAMPL 2015, ASA 2019): mean (SD), never a plus-minus sign; P to 2 significant figures, "< 0.001" below that
   (registry.js P.two); a normality test never "shows" the values are normal. Every text from the sheet reaches the page as
   text only (UI.el) and is escaped in every SVG (charts.js esc) and Word part (report-docx.js).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const T = () => root.TALLY_T || { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m)) };
  const tr = (s, v) => T().tr(s, v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  /* an extra table is shown when its option (key), or any of the options it answers (any), is ticked */
  const on = (o, x) => (x.any ? x.any.some(k => o[k]) : !!o[x.key]);

  /* ---------- the options: core location and spread on by default ---------- */
  const OPTIONS = [
    ['core', 'Mean, SD, median, IQR', true], ['medianci', '95% CI of the median', false], ['range', 'Range', false], ['geo', 'Geometric mean', false],
    ['cv', 'CV (%)', false], ['shape', 'Skewness and kurtosis', false], ['sw', 'Shapiro-Wilk', false], ['dag', "D'Agostino-Pearson", false],
    ['ad', 'Anderson-Darling', false], ['lil', 'Lilliefors', false], ['var', 'Compare spread', false],
    ['robust', 'Robust location', false], ['table1', 'Table 1 by group', false], ['rowcol', 'Column and row summaries', false],
    ['ratio', 'Ratio of two columns', false], ['linear', 'Linearising plot of two columns', false],
    ['sp_bf', 'Brown-Forsythe (equal spread, robust)', false], ['sp_lev', 'Levene (equal spread)', false], ['sp_bart', 'Bartlett (equal spread, normal values)', false], ['sp_bon', 'Bonett (equal spread, two groups)', false], ['sp_lvl', 'Spread versus level (plot)', false],
    ['ou_hamp', 'Hampel (robust outlier rule)', false], ['ou_grubbs', 'Grubbs (one outlier per group)', false], ['ou_rout', 'ROUT (outliers from a curve fit)', false], ['ou_dixon', 'Dixon (3 to 30 values)', false], ['assump', 'Assumption report', false],
  ];
  /* the options in groups (one fieldset each); everything beyond the core is off until ticked */
  /* the groups inside "More options" (job stats-g1-s3): checks of spread, outlier flags and the assumption report, each off until ticked */
  const CHECK_GROUPS = [['Spread', ['sp_bf', 'sp_lev', 'sp_bart', 'sp_bon', 'sp_lvl']], ['Outliers', ['ou_hamp', 'ou_grubbs', 'ou_rout', 'ou_dixon']], ['Assumptions', ['assump']]];
  const GROUPS = [['Show', ['core', 'medianci', 'range', 'geo', 'cv', 'shape', 'sw', 'dag', 'ad', 'lil', 'var', 'robust']], ['More tables', ['table1', 'rowcol', 'ratio', 'linear']]];
  /* values changed before they are described (engine transform_columns); a value it cannot take counts as missing */
  const TRANSFORMS = [['none', 'No transform'], ['log10', 'log10'], ['ln', 'ln'], ['log2', 'log2'], ['sqrt', 'Square root'], ['reciprocal', 'Reciprocal'], ['square', 'Square'], ['logit', 'Logit'], ['exp10', '10 to the power']];
  const PLOTS = [['scatchard', 'Scatchard'], ['lineweaver_burk', 'Lineweaver-Burk'], ['eadie_hofstee', 'Eadie-Hofstee'], ['hanes_woolf', 'Hanes-Woolf'], ['hill', 'Hill']];
  const PRESETS = { 'desc:summary': ['core'], 'desc:dist': ['core', 'shape', 'sw'] };
  const FIGS = [['dots', 'Dots'], ['box', 'Box'], ['violin', 'Violin'], ['hist', 'Histogram'], ['qq', 'Q-Q'], ['ecdf', 'ECDF'], ['stem', 'Stem-and-leaf'], ['sym', 'Symmetry plot']];

  /* per project, in memory (as the pane's own state, quick.js): on (true: Descriptives chosen in the bar; false: a test chosen since;
     undefined: neither, so the plan decides), the options, the figure kind */
  const memo = new Map();
  const st = p => { if (!memo.has(p.id)) memo.set(p.id, { on: undefined, opts: base(['core']), fig: 'dots', tf: 'none', a: '', b: '', x: '', y: '', plot: 'scatchard', ymax: '', more: false }); return memo.get(p.id); };
  function base(on) { const o = {}; for (const [k] of OPTIONS) o[k] = on.includes(k); return o; }
  /* Descriptives chosen in the bar (preset: its menu item) or a test chosen (null) */
  function use(p, preset) {
    if (!p) return;
    const s = st(p);
    if (!preset) { s.on = false; return; }
    s.on = true;
    s.opts = base(PRESETS[preset] || ['core']);
    s.fig = preset === 'desc:dist' ? 'box' : 'dots';
  }
  /* the plan from the questions names no test and describes the values (plan.js analysis: none, describe) */
  function planDescribes(p) {
    try { const a = p.plan && p.plan.answers, PL = root.TallyPlan; if (!a || !a.flow || !PL || !PL.analysis) return false; const an = PL.analysis(a); return !!(an && an.none && an.describe && !(Array.isArray(an.tied) && an.tied.length)); }
    catch { return false; }
  }
  const active = p => !!p && (memo.has(p.id) && st(p).on !== undefined ? st(p).on === true : planDescribes(p));

  /* ---------- the numbers ---------- */
  /* the distribution-free CI of the median: x(k) to x(n - k + 1), k the smallest whole number with P(X <= k) >= (1 - conf) / 2
     (R qbinom; DescTools MedianCI "exact"); coverage 1 - 2 P(X <= k - 1). null below 6 values at 95% (k = 0) */
  function medianCI(values, conf = 0.95) {
    const s = Array.from(values).filter(fin).sort((a, b) => a - b), n = s.length, a2 = (1 - conf) / 2;
    if (!n) return null;
    /* the binomial terms added once, in one pass (science review: a fresh sum for every k took 11 s at 20,000 values); cum = P(X <= k - 1) */
    let k = 0, cum = 0, lp = -n * Math.LN2;
    for (;;) { const t = Math.exp(lp); if (k >= n || cum + t >= a2 * (1 - 64 * Number.EPSILON)) break; cum += t; k++; lp += Math.log((n - k + 1) / k); }
    if (k < 1 || n - k < k - 1) return null;
    return { ci: [s[k - 1], s[n - k]], k, coverage: 1 - 2 * cum, conf };
  }
  function geometric(S, values) {
    if (!values.length || !values.every(v => v > 0)) return null;
    const L = S.describe(values.map(Math.log));
    return { mean: Math.exp(L.mean), sd: fin(L.sd) ? Math.exp(L.sd) : null, ci: Array.isArray(L.ci) ? [Math.exp(L.ci[0]), Math.exp(L.ci[1])] : null };
  }
  const safe = fn => { try { const r = fn(); return r && typeof r.then === 'function' ? r.catch(() => null) : Promise.resolve(r); } catch { return Promise.resolve(null); } };
  /* one group's values (finite numbers) -> every summary; E: the engine's front door (or null: its parts are then left out) */
  async function one(S, E, values) {
    const d = S.describe(values), n = d.n;
    const out = { n, d, medianCI: medianCI(values), geo: geometric(S, values), cv: n > 1 && values.every(v => v > 0) && fin(d.cv) ? 100 * d.cv : null,
      sw: n >= 3 ? S.shapiroWilk(values) : null, dag: null, ad: null, lil: null };
    if (E && n >= 3) {
      const [sk, ad, lil] = await Promise.all([safe(() => E.skewness(values)), n >= 8 ? safe(() => E.anderson_darling(values)) : null, n >= 5 ? safe(() => E.lilliefors(values)) : null]);
      const zs = sk && sk.ok !== false && sk.tests && sk.tests.skewness, zk = sk && sk.ok !== false && sk.tests && sk.tests.kurtosis;
      if (zs && zk && fin(zs.value) && fin(zk.value)) { const K2 = zs.value * zs.value + zk.value * zk.value; out.dag = { K2, p: Math.exp(-K2 / 2) }; }
      if (ad && ad.ok !== false && ad.test) out.ad = { A2: ad.test.value, p: ad.test.p, below: ad.test.belowFloor === true };
      if (lil && lil.ok !== false && lil.test) out.lil = { D: lil.test.value, p: lil.test.p, above: lil.test.pAbove === 0.1, below: lil.test.belowFloor === true };
    }
    /* robust location (engine mestimators, trimmedmean, winsorised) and the stem-and-leaf and symmetry-plot records (stem_and_leaf, symmetry_plot) */
    if (E && n >= 3) {
      const good = r => (r && r.ok !== false ? r : null);
      const [me, tm, wz, st, sy] = (await Promise.all([safe(() => E.mestimators(values)), safe(() => E.trimmedmean(values)), safe(() => E.winsorised(values)), safe(() => E.stem_and_leaf(values)), safe(() => E.symmetry_plot(values))])).map(good);
      out.robust = { huber: me && me.huber, biweight: me && me.biweight, trimmed: tm && fin(tm.trimmedMean) ? { mean: tm.trimmedMean, se: tm.se, trim: tm.trim } : null, winsor: wz && fin(wz.mean) ? { mean: wz.mean, sd: wz.sd, trim: wz.trim } : null };
      out.stem = st; out.sym = sy;
    }
    return out;
  }
  /* the gather record (result.js gather) -> the groups' values. Rows that share a holder (a cage, a pot): the holder is the unit, so
     each group's values are its holders' means (as the described page, result.js describePage) */
  function groupsOf(S, d) {
    const numOf = x => Number(x.num !== undefined ? x.num : x.value);
    const used = x => !x.mark && !x.unused && String(x.value).trim() !== '' && fin(numOf(x));
    return d.order.map(name => {
      const rows = d.rows.filter(x => x.group === name), live = rows.filter(used);
      let values = live.map(numOf), where = live.map(x => String(x.row + 1));
      if (d.holder) { const m = new Map(); for (const x of live) { if (!x.holder) continue; if (!m.has(x.holder)) m.set(x.holder, []); m.get(x.holder).push(numOf(x)); } values = [...m.values()].map(v => S.mean(v)); where = [...m.keys()]; }
      /* a value whose holder cell is empty is left out of the holder means, so it counts as missing (science review) */
      return { name, values, where, raw: live.map(numOf), missing: rows.length - live.filter(x => !d.holder || x.holder).length };
    });
  }
  /* groups [{ name, values, missing }] -> the full record. paired: conditions of the same units (no pooled column, no spread test) */
  async function compute(groups, { S, E, paired = false } = {}) {
    const G = [];
    for (const g of groups) G.push(Object.assign({ name: g.name, missing: g.missing || 0, values: g.values, where: g.where || g.values.map((_, i) => String(i + 1)) }, await one(S, E, g.values)));
    const live = G.filter(g => g.n > 0);
    const all = !paired && live.length >= 2 ? Object.assign({ name: tr('All'), missing: G.reduce((a, g) => a + g.missing, 0), values: live.flatMap(g => g.values), pooled: true }, await one(S, null, live.flatMap(g => g.values))) : null;
    let spread = null;
    if (!paired && live.length === 2 && live.every(g => g.n >= 2)) {
      const r = E ? await safe(() => E.two_variances({ x: live[0].values, y: live[1].values })) : null;
      if (r && r.ok !== false && r.f) spread = { kind: 'two', a: live[0].name, b: live[1].name, ratio: r.ratio, ci: r.f.ci, F: r.f.statistic, df: [r.f.df1, r.f.df2], p: r.f.p,
        bonett: r.bonett && fin(r.bonett.p) ? { p: r.bonett.p, ci: r.bonett.ci } : null };
    } else if (!paired && live.length >= 3 && live.every(g => g.n >= 2)) {
      const r = S.brownForsythe(live.map(g => g.values));
      if (r && r.ok) spread = { kind: 'many', F: r.F, df: [r.df1, r.df2], p: r.p };
    }
    return { ok: live.length > 0, groups: G, all, spread, paired };
  }
  /* ---------- the sheet's own columns, for the tables that read more than the measure (Table 1, summaries, two columns) ---------- */
  const numOrNull = v => { const t = String(v == null ? '' : v).trim(); if (t === '') return undefined; const x = Number(t); return fin(x) ? x : null; };
  /* every column: its name, its trimmed cells and, when every filled cell is a number, the numbers (blank cells null). skip: the sheet rows the
     main table leaves out (marked out or died, or not used by the test), blanked here too so every table counts the same values */
  function sheetCols(skip, cells0) {
    const t = root.TallyApp && root.TallyApp.table && root.TallyApp.table(); if (!t || !t.cols) return [];
    return t.cols.map(c => {
      const cells = c.cells.slice(0, t.rows).map((v, r) => ((skip && skip.has(r)) || (cells0 && cells0.has(r + '\u0000' + String(c.name || '').trim())) ? '' : String(v == null ? '' : v).trim())), filled = cells.filter(v => v !== '');
      const nums = filled.length && filled.every(v => numOrNull(v) !== null) ? cells.map(v => (v === '' ? null : Number(v))) : null;
      return { name: String(c.name || '').trim(), cells, nums, filled: filled.length };
    }).filter(c => c.name !== '' || c.filled);
  }
  /* decimals typed in a column (at most 4), so each variable of an extra table is shown as it was entered, plus one for a mean */
  const colDec = c => Math.min(4, c.cells.reduce((m, v) => { const k = /\.(\d+)/.exec(v); return k ? Math.max(m, k[1].length) : m; }, 0));
  const REASONS = { denominator_not_positive: 'every value in the second column must be above 0', lengths_differ: 'the columns differ in length', too_few_values: 'at least 2 pairs are needed', median_not_positive: 'the median ratio must be above 0', ratio_overflow: 'a ratio is too large',
    ymax_needed: 'the Hill plot needs the largest response', bad_ymax: 'the largest response must be above every value', x_y_lengths_differ: 'the columns differ in length', group_missing_values: 'every row needs a group' };
  const why = r => tr('Not calculated: {r}.', { r: tr(REASONS[r] || 'the values do not fit this calculation') });
  const capRows = 50;
  const ROLES = { scatchard: ['Free (F)', 'Bound (B)'], lineweaver_burk: ['Substrate (S)', 'Rate (v)'], eadie_hofstee: ['Substrate (S)', 'Rate (v)'], hanes_woolf: ['Substrate (S)', 'Rate (v)'], hill: ['Dose (x)', 'Response (y)'] };
  const plainScale = R => !R.transform || R.transform === 'none';
  /* the extra tables, each { key, title, columns, rows, notes, methods, results }, built from the sheet for the options ticked */
  async function extras(p, R, E, o) {
    const out = [], cols = sheetCols(R.skip, R.skipCells), s = st(p), onScale = !plainScale(R);
    const add = x => { const e = Object.assign({ notes: [] }, x); if (onScale && e.rows.length) e.notes = e.notes.concat(tr('Shown on the original scale, not {t}.', { t: tr(TRANSFORMS.find(q => q[0] === R.transform)[1]) })); out.push(e); };
    const T1 = tr('Characteristics by group');
    if (o.table1) {
      const gi = cols.findIndex(c => c.name === R.groupCol), notId = c => c.nums || new Set(c.cells.filter(v => v !== '')).size < c.filled;
      if (!E) add({ key: 'table1', title: T1, columns: [], rows: [], notes: [tr('Not calculated: the statistics engine did not load.')] });
      else if (gi < 0) add({ key: 'table1', title: T1, columns: [], rows: [], notes: [tr('Table 1 needs a group column in the datasheet.')] });
      else {
        /* the measurement is the summary above, so it is not repeated here */
        const keep = cols.map((c, i) => i).filter(i => i !== gi && cols[i].name !== R.measureCol && cols[i].filled && notId(cols[i]));
        const live = cols[gi].cells.map((g, r) => (g !== '' ? r : -1)).filter(r => r >= 0), variables = Object.create(null), categorical = [], decs = Object.create(null);
        for (const i of keep) {
          const c = cols[i]; let nm = c.name || tr('Column {n}', { n: i + 1 }); if (nm in variables) nm = `${nm} (${i + 1})`;
          variables[nm] = live.map(r => (c.nums ? c.nums[r] : c.cells[r] === '' ? null : c.cells[r])); decs[nm] = colDec(c) + 1; if (!c.nums) categorical.push(nm);
        }
        const r = Object.keys(variables).length ? await safe(() => E.table_1({ group: live.map(r2 => cols[gi].cells[r2]), variables }, { categorical })) : null;
        if (!Object.keys(variables).length) add({ key: 'table1', title: T1, columns: [], rows: [], notes: [tr('There are no other columns to describe; the measurement is in the table above.')] });
        else if (!r || r.ok === false) add({ key: 'table1', title: T1, columns: [], rows: [], notes: [why(r && r.reason)] });
        else {
          const names = r.groups.map(g => g.group), rows = [];
          for (const v of r.variables) {
            const cells = [...v.byGroup, v.overall], k0 = decs[v.name];
            if (v.overall.kind === 'numeric') {
              rows.push([tr('{v}, mean (SD)', { v: v.name }), ...cells.map(c => (c.n > 1 ? `${fx(c.mean, k0)} (${fx(c.sd, k0)})` : c.n ? fx(c.mean, k0) : ''))]);
            } else {
              rows.push([tr('{v}, n (%)', { v: v.name }), ...cells.map(() => '')]);
              v.overall.levels.forEach((l, k) => rows.push([' ' + l.level, ...cells.map(c => { const q = c.levels[k]; return q && c.n ? `${q.count} (${fx(q.percent, 1)})` : ''; })]));
            }
            if (cells.some(c => c.missing)) rows.push([tr('{v}, missing', { v: v.name }), ...cells.map(c => String(c.missing))]);
          }
          add({ key: 'table1', title: T1, columns: ['', ...r.groups.map(g => tr('{g} (n = {n})', { g: g.group, n: g.n })), tr('All (n = {n})', { n: r.n })], rows,
            methods: tr('The characteristics of each group are shown as the mean (SD) for a number and the count (percent of the values given) for a category, with no test of the difference between groups.'),
            results: tr('The characteristics table gives {k} variables for {g} groups.', { k: r.variables.length, g: names.length }) });
        }
      }
    }
    if (o.rowcol) {
      const num = cols.filter(c => c.nums), T2 = tr('Column and row summaries');
      if (!E || !num.length) add({ key: 'rowcol', title: T2, columns: [], rows: [], notes: [tr('There are no numeric columns to summarise.')] });
      else {
        const rows = [], kRow = Math.max(...num.map(colDec)) + 1, one = (q, k) => [String(q.n), fx(q.sum, k), fx(q.mean, k), fin(q.sd) ? fx(q.sd, k) : ''];
        for (const c of num) {
          const v = c.nums.filter(x => x != null), r = v.length ? await safe(() => E.row_column_summaries({ columns: { v } })) : null;
          rows.push([c.name, ...(r && r.ok !== false ? one(r.columns.v, colDec(c) + 1) : ['0', '', '', ''])]);
        }
        const eligible = num[0].nums.map((_, i) => i).filter(i => num.some(c => c.nums[i] != null));
        for (const i of eligible.slice(0, capRows)) {
          const v = num.map(c => c.nums[i]).filter(x => x != null), colsObj = {}; v.forEach((x, k) => { colsObj['c' + k] = [x]; });
          const r = await safe(() => E.row_column_summaries({ columns: colsObj }));
          rows.push([tr('Row {n}', { n: i + 1 }), ...(r && r.ok !== false ? one(r.rows[0], kRow) : ['0', '', '', ''])]);
        }
        add({ key: 'rowcol', title: T2, columns: ['', tr('n'), tr('Sum'), tr('Mean'), tr('SD')], rows,
          notes: eligible.length > capRows ? [tr('The first {n} of {t} rows are shown.', { n: capRows, t: eligible.length })] : [],
          methods: tr('Each numeric column and each row of the datasheet was summarised by its number of values, sum, mean and SD.'),
          results: tr('{c} columns and {r} rows were summarised.', { c: num.length, r: Math.min(eligible.length, capRows) }) });
      }
    }
    const num = cols.filter(c => c.nums), pick = (k, i) => num.find(c => c.name === s[k]) || num[i] || num[0];
    const pairsOf = (A, B) => { const pr = []; A.nums.forEach((x, i) => { if (x != null && B.nums[i] != null) pr.push({ row: i, x, y: B.nums[i] }); }); return { pr, dropped: A.nums.filter((x, i) => x != null || B.nums[i] != null).length - pr.length }; };
    if (o.ratio) {
      const A = pick('a', 0), B = pick('b', 1);
      if (!A || !B || A === B || !E) add({ key: 'ratio', title: tr('Ratio statistics'), columns: [], rows: [], notes: [tr('This needs two numeric columns in the datasheet.')] });
      else {
        const { pr, dropped } = pairsOf(A, B), r = await safe(() => E.ratio_statistics({ numerator: pr.map(q => q.x), denominator: pr.map(q => q.y) })), ok = r && r.ok !== false;
        add({ key: 'ratio', title: tr('Ratio statistics, {a} divided by {b}', { a: A.name, b: B.name }), columns: [tr('Statistic'), tr('Value')],
          rows: ok ? [[tr('n'), String(r.n)], [tr('Median ratio'), fx(r.median, 3)], [tr('Mean ratio'), fx(r.mean, 3)], [tr('Weighted mean ratio'), fx(r.weightedMean, 3)], [tr('Minimum to maximum'), to(fx(r.min, 3), fx(r.max, 3))],
            [tr('Coefficient of dispersion, COD (%)'), fx(r.cod, 2)], [tr('Price-related differential, PRD'), fx(r.prd, 3)], [tr('COV about the mean (%)'), fx(r.covMean, 2)], [tr('COV about the median (%)'), fx(r.covMedian, 2)]] : [],
          notes: ok ? (dropped ? [tr('{n} rows without both values were left out.', { n: dropped })] : []) : [why(r && r.reason)],
          methods: ok ? tr('Ratio statistics follow the IAAO (2013) standard: the ratio of {a} to {b} for each row; the COD is the mean absolute deviation of the ratios from their median as a percentage of the median; the PRD is the mean ratio divided by the weighted mean ratio.', { a: A.name, b: B.name }) : '',
          results: ok ? tr('Ratios of {a} to {b} (n = {n}): median {md}, COD {cod}%, PRD {prd}.', { a: A.name, b: B.name, n: r.n, md: fx(r.median, 3), cod: fx(r.cod, 2), prd: fx(r.prd, 3) }) : '' });
      }
    }
    if (o.linear) {
      const A = pick('x', 0), B = pick('y', 1);
      if (!A || !B || A === B || !E) add({ key: 'linear', title: tr('Linearising plot'), columns: [], rows: [], notes: [tr('This needs two numeric columns in the datasheet.')] });
      else {
        const { pr, dropped } = pairsOf(A, B), plot = PLOTS.some(q => q[0] === s.plot) ? s.plot : 'scatchard', ym = Number(s.ymax), opt = plot === 'hill' ? { plot, ymax: fin(ym) && String(s.ymax).trim() !== '' ? ym : undefined } : { plot };
        const r = await safe(() => E.linearise({ x: pr.map(q => q.x), y: pr.map(q => q.y) }, opt)), ok = r && r.ok !== false, name = tr(PLOTS.find(q => q[0] === plot)[1]);
        const H = { scatchard: ['B', 'B/F'], lineweaver_burk: ['1/S', '1/v'], eadie_hofstee: ['v/S', 'v'], hanes_woolf: ['S', 'S/v'], hill: ['log10 x', 'log10 (y / (ymax - y))'] }[plot];
        const bad = ok ? new Set(r.skipped) : new Set(), good = ok ? pr.map((q, i) => i).filter(i => !bad.has(i)) : [];
        add({ key: 'linear', title: tr('{p} plot of {a} (x) and {b} (y)', { p: name, a: A.name, b: B.name }), columns: [tr('Row'), H[0], H[1]],
          rows: ok ? good.slice(0, capRows).map(i => [String(pr[i].row + 1), fx(r.x[i], 4), fx(r.y[i], 4)]) : [],
          notes: ok ? (good.length > capRows ? [tr('The first {n} of {t} rows are shown.', { n: capRows, t: good.length })] : []).concat(bad.size ? [tr('{n} rows could not be transformed and are left out.', { n: bad.size })] : [], dropped ? [tr('{n} rows without both values were left out.', { n: dropped })] : []) : [why(r && r.reason)],
          methods: ok ? tr('The {p} transform was applied to the pairs for display only; no line was fitted to the transformed values.', { p: name }) : '',
          results: ok ? tr('{n} pairs were transformed for the {p} plot.', { n: good.length, p: name }) : '' });
      }
    }
    await checkExtras(R, E, o, add);
    return out;
  }
  /* ---------- checks of spread, outlier flags and the assumption report (job stats-g1-s3, 9 Dec 2026; catalogue rows 1.9, 1.11, 1.12, 1.13, 1.25) ----------
     Each is an extra table of the Descriptives screen, built from the groups the main table uses (marked rows and unused cells already left out),
     every number from the engine (E.brown_forsythe_spread, levene, bartlett, two_variances, outliers, rout, dixon_ratio, spread_versus_level,
     assumption_report). An outlier is only flagged, with the sheet row; nothing is removed. A check of independent groups is refused for paired
     conditions and for one group, and says so. The Results sentence of each only points to its table ({T}: its number, filled in by results()). */
  const SPREAD = [['sp_bf', 'Brown-Forsythe'], ['sp_lev', 'Levene'], ['sp_bart', 'Bartlett'], ['sp_bon', 'Bonett']];
  const OUTL = [['ou_hamp', 'Hampel'], ['ou_grubbs', 'Grubbs'], ['ou_rout', 'ROUT'], ['ou_dixon', 'Dixon']];
  const CHECK_WHY = { fewer_than_2_per_group: 'every group needs at least 2 values', no_spread: 'every value in the group is equal', too_few_values: 'it has too few values', fewer_than_3_values: 'it has fewer than 3 values',
    dixon_needs_3_to_30_values: 'Dixon’s test takes 3 to 30 values', fewer_than_2_groups: 'at least 2 groups are needed', too_few_groups: 'at least 3 groups are needed', all_values_equal: 'the values are all equal',
    mad_is_zero: 'the median absolute deviation is 0, because most values are equal', a_group_has_no_spread: 'every value in the group is equal', robust_spread_zero: 'most values are equal, so the robust spread is 0',
    needs_5_values_per_sample: 'each group needs at least 5 values' };
  const eqP = (p, below) => (/^[<>]/.test(P2(p, below)) ? `P ${P2(p, below)}` : `P = ${P2(p, below)}`);
  const cwhy = (r, name) => tr('{n}: not calculated, {r}.', { n: name, r: tr(CHECK_WHY[r] || REASONS[r] || 'the values do not fit this calculation') });
  const noEngine = () => tr('Not calculated: the statistics engine did not load.');
  async function checkExtras(R, E, o, add) {
    if (![...SPREAD, ...OUTL].some(q => o[q[0]]) && !o.sp_lvl && !o.assump) return;
    const live = R.groups.filter(g => g.n > 0), dec = R.decimals, unit = R.unit ? ` (${R.unit})` : '';
    const grp = live.map(g => ({ name: g.name, values: g.values }));
    const two = R.paired ? tr('These compare independent groups; the conditions here are measured on the same units.') : live.length < 2 ? tr('These compare two or more groups; there is one.') : '';
    /* spread tests */
    const sp = SPREAD.filter(q => o[q[0]]), spKeys = SPREAD.map(q => q[0]), TS = tr('Tests of equal spread');
    if (sp.length) {
      const small = live.find(g => g.n < 2);
      const bad = !E ? noEngine() : two || (small ? tr('Every group needs at least 2 values; {g} has {n}.', { g: small.name, n: small.n }) : '');
      if (bad) add({ key: 'spread', any: spKeys, group: true, title: TS, columns: [], rows: [], notes: [E ? tr('Not calculated: {r}', { r: bad }) : bad] });
      else {
        const rows = [], notes = [];
        const line = (t, k) => `${k} = ${fx(t.value, 2)}, df = ${[].concat(t.df).join(', ')}, ${eqP(t.p, t.belowFloor)}`;
        for (const [k, name] of sp) {
          if (k === 'sp_bon') {
            if (live.length !== 2) { notes.push(tr("Bonett's test compares two groups; there are {n}.", { n: live.length })); continue; }
            const r = await safe(() => E.two_variances({ x: live[0].values, y: live[1].values }));
            if (!r || r.ok === false || !r.bonett || !fin(r.bonett.p)) { notes.push(cwhy(r && (r.bonettReason || r.reason), name)); continue; }
            rows.push([name, tr('{a} / {b}: ratio of variances {r} (95% CI {lo} to {hi}), {p}', { a: live[0].name, b: live[1].name, r: fx(r.ratio, 2), lo: fx(r.bonett.ci[0], 2), hi: fx(r.bonett.ci[1], 2), p: eqP(r.bonett.p) })]); continue;
          }
          const id = { sp_bf: 'brown_forsythe_spread', sp_lev: 'levene', sp_bart: 'bartlett' }[k], r = await safe(() => E[id](grp));
          if (!r || r.ok === false || !r.test) { notes.push(cwhy(r && r.reason, name)); continue; }
          rows.push([name, line(r.test, k === 'sp_bart' ? 'K²' : 'F')]);
        }
        const MT = { 'Brown-Forsythe': tr("the Brown-Forsythe test (Levene's test about the median)"), Levene: tr("Levene's test about the mean"), Bartlett: tr("Bartlett's test, which assumes normal distributions"), Bonett: tr("Bonett's (2006) test, which does not assume normal distributions") };
        add({ key: 'spread', any: spKeys, group: true, wrap: true, title: TS, columns: [tr('Test'), tr('Result')], rows, notes,
          methods: tr('Spread. The spread of the groups was compared by {t}; a large P does not show that the spread is equal.', { t: list(sp.map(q => MT[q[1]])) }),
          results: rows.length ? tr('The tests of equal spread are in {T}.') : '' });
      }
    }
    /* spread versus level */
    if (o.sp_lvl) {
      const T = tr('Spread and level of each group'), bad = !E ? noEngine() : two ? tr('Not calculated: {r}', { r: two }) : '';
      const r = bad ? null : await safe(() => E.spread_versus_level(grp));
      if (bad || !r || r.ok === false) add({ key: 'sp_lvl', group: true, title: T, columns: [], rows: [], notes: [bad || cwhy(r && r.reason, T)] });
      else {
        const k = dec + 1, pts = r.groups.map(g => ({ x: g.logLevel, y: g.logSpread, name: g.name })), xs = pts.map(q => q.x), xm = (Math.max(...xs) - Math.min(...xs) || 1) * 0.12;
        const xd = [Math.min(...xs) - xm, Math.max(...xs) + xm], yl = xd.map(x => r.intercept + r.slope * x), ys = pts.map(q => q.y).concat(yl), ym = (Math.max(...ys) - Math.min(...ys) || 1) * 0.12, yd = [Math.min(...ys) - ym, Math.max(...ys) + ym];
        const n = r.groups.map(g => g.n).join(', ');
        add({ key: 'sp_lvl', group: true, title: T, columns: [tr('Group'), tr('Median{u}', { u: unit }), tr('IQR, weighted quartiles{u}', { u: unit })], rows: r.groups.map(g => [g.name, fx(g.level, k), fx(g.spread, k)]),
          fig: { caption: tr('n = {n}; slope {s}; suggested power {p}', { n, s: fx(r.slope, 2), p: fx(r.power, 2) }),
            report: tr('Spread against level: the natural log of the IQR against the natural log of the median of each group, with the least-squares line (slope {s}); the slope suggests a power of {p} (nearest convenient power {q}). n = {n}.', { s: fx(r.slope, 2), p: fx(r.power, 2), q: String(r.nearestPower), n }),
            draw: (th, w, h) => {
              const C = root.Charts, f = C.scatter(pts.map(q => ({ x: q.x, y: q.y, g: 0, tip: `${q.name}: ${C.num(q.x)}, ${C.num(q.y)}` })), th, w, h, { xDomain: xd, yDomain: yd, xTitle: tr('ln median'), yTitle: tr('ln IQR') });
              const line = `<line x1="${f.x(xd[0]).toFixed(1)}" y1="${f.y(yl[0]).toFixed(1)}" x2="${f.x(xd[1]).toFixed(1)}" y2="${f.y(yl[1]).toFixed(1)}" stroke="${th.muted}" stroke-width="1.5"/>`;
              const labels = pts.map(q => `<text x="${(f.x(q.x) + 7).toFixed(1)}" y="${(f.y(q.y) - 7).toFixed(1)}" fill="${th.ink}" font-size="11">${C.esc(q.name)}</text>`).join('');
              return { svg: f.svg.replace(/<\/svg>$/, line + labels + '</svg>') };
            } },
          methods: tr('Spread against level. The IQR (weighted quartiles) of each group was plotted against its median on natural-log axes; the least-squares slope gives the power transformation that would steady the spread (power = 1 minus slope).'),
          results: tr('The spread and level of each group are in {T}.') });
      }
    }
    /* outlier flags: a flag only, never removal; the sheet row (or the holder) says which. One row per flagged value, one column per method */
    const ou = OUTL.filter(q => o[q[0]]), ouKeys = OUTL.map(q => q[0]), TO = tr('Flagged values');
    if (ou.length) {
      if (!E) add({ key: 'outliers', any: ouKeys, group: true, title: TO, columns: [], rows: [], notes: [noEngine()] });
      else if (!live.length) add({ key: 'outliers', any: ouKeys, group: true, title: TO, columns: [], rows: [], notes: [tr('There are no values to check.')] });
      else {
        const many = live.length > 1, rowHead = R.holder ? R.holder.charAt(0).toUpperCase() + R.holder.slice(1) : tr('Row'), notes = [], used = [], flagsBy = new Map(), none = [];
        /* a value flagged by any method is one row; each method fills its own column (its statistic) */
        const hit = (name, g, i, value, stat) => { const key = live.indexOf(g) + '\u0000' + i; if (!flagsBy.has(key)) flagsBy.set(key, { g, i, value, by: {} }); flagsBy.get(key).by[name] = stat; };
        const skipNote = (name, g, reason) => notes.push(tr('{n}: {g} not checked, {r}.', { n: name, g: g.name, r: tr(CHECK_WHY[reason] || 'the values do not fit this calculation') }));
        for (const [k, name] of ou) {
          let checked = 0, found = 0;
          if (k === 'ou_hamp' || k === 'ou_grubbs') {
            const r = await safe(() => E.outliers(grp, { method: k === 'ou_hamp' ? 'hampel' : 'grubbs' }));
            if (!r || r.ok === false) { for (const g of live) skipNote(name, g, r && r.reason); }
            else {
              r.groups.forEach((q, i) => { if (q.tested === false) skipNote(name, live[i], q.reason); else checked++; });
              for (const f of r.flagged) { found++; hit(name, live[f.groupIndex], f.row, f.value, k === 'ou_hamp' ? tr('robust z = {z}', { z: fx(f.statisticValue, 1) }) : tr('G = {g} (critical {c})', { g: fx(f.statisticValue, 2), c: fx(f.critical, 2) })); }
            }
          } else {
            for (const g of live) {
              const r = await safe(() => (k === 'ou_rout' ? E.rout({ values: g.values }) : E.dixon_ratio({ values: g.values })));
              if (!r || r.ok === false) { skipNote(name, g, r && r.reason); continue; }
              checked++;
              if (k === 'ou_rout') for (const i of r.flagged) { found++; hit(name, g, i - 1, g.values[i - 1], '✓'); }
              else for (const f of r.flagged) { found++; hit(name, g, f.row, f.value, tr('{r} = {v} (critical {c})', { r: f.statistic, v: fx(f.statisticValue, 2), c: String(Number(f.critical.toPrecision(3))) })); }
            }
          }
          if (!checked) continue;
          used.push(name);
          if (!found) none.push(name);
        }
        const order = [...flagsBy.values()].sort((a, b) => live.indexOf(a.g) - live.indexOf(b.g) || a.i - b.i), cols = used.length ? used : [];
        const rows = order.map(f => [...(many ? [f.g.name] : []), String(f.g.where[f.i]), fx(f.value, dec), ...cols.map(m => f.by[m] || '')]);
        if (none.length) notes.push(tr('No value was flagged by {n}.', { n: list(none) }));
        const M = { Hampel: tr("Hampel's rule (a value more than 3 scaled median absolute deviations from the median)"), Grubbs: tr("Grubbs's test for one outlier in each group (alpha 0.05, two-sided)"),
          ROUT: tr('the ROUT method of Motulsky and Brown (2006) with Q = 1%'), Dixon: tr("Dixon's ratio test for one outlier at each end (alpha 0.05, 3 to 30 values)") };
        add({ key: 'outliers', any: ouKeys, group: true, wrap: true, title: TO, columns: rows.length ? [...(many ? [tr('Group')] : []), rowHead, tr('Value{u}', { u: unit }), ...cols] : [], rows, notes: used.length ? notes : notes.concat(tr('Not checked: no group had enough values.')),
          methods: used.length ? tr('Outliers. Values were checked by {t}. A flagged value is not removed; the rows are those of the datasheet{h}.', { t: list(used.map(n => M[n])), h: R.holder ? tr(', and each {h} counted once, as its mean', { h: R.holder.toLowerCase() }) : '' }) : '',
          results: used.length ? (order.length ? tr('Values flagged: {k}, listed in {T}.', { k: order.length }) : tr('No value was flagged.')) : '' });
      }
    }
    /* the assumption report: the engine's structured outcomes, worded here; a check that found no departure is never worded as proof */
    if (o.assump) {
      const T = tr('Assumption checks'), bad = !E ? noEngine() : R.paired ? tr('Not calculated: for paired values the checks are of the differences between the conditions, not of each condition.') : !live.length ? tr('There are no values to check.') : '';
      const spreadR = bad || live.length < 2 || live.some(g => g.n < 2) ? null : await safe(() => E.brown_forsythe_spread(grp));
      const rep = bad ? null : await safe(() => E.assumption_report({ normality: live.map(g => ({ name: g.name, result: Object.assign({ n: g.n }, g.sw || {}) })), spread: spreadR || undefined }));
      if (bad || !rep || rep.ok === false) add({ key: 'assump', group: true, title: T, columns: [], rows: [], notes: [bad || cwhy(rep && rep.reason, T)] });
      else {
        const a = String(rep.alpha), REASON = { too_few_to_judge: 'fewer than 12 values', p_not_given: 'no P value is given for this number of values', no_result: 'there is no result', not_computable: 'it cannot be calculated for these values' };
        const out = it => (it.outcome === 'not_run' ? tr('Not run, {r}', { r: tr(REASON[it.reason] || CHECK_WHY[it.reason] || 'the values do not fit this calculation') })
          : it.check === 'normality' ? (it.outcome === 'departure' ? tr('Departure from a normal distribution detected (alpha {a})', { a }) : tr('No departure from a normal distribution detected (alpha {a})', { a }))
            : (it.outcome === 'departure' ? tr('Difference in spread detected (alpha {a})', { a }) : tr('No difference in spread detected (alpha {a})', { a })));
        const nm = it => (it.check === 'normality' ? tr('Shapiro-Wilk, {g}', { g: it.group }) : tr('Brown-Forsythe, equal spread'));
        const res = it => (it.outcome === 'not_run' ? '' : it.check === 'normality' ? `W = ${fx(it.statistic, 3)}, ${eqP(it.p)}` : `F = ${fx(it.statistic, 2)}, ${eqP(it.p)}`);
        add({ key: 'assump', group: true, wrap: true, title: T, columns: [tr('Check'), tr('Outcome')], rows: rep.items.map(it => [nm(it), res(it) ? `${res(it)}; ${out(it).charAt(0).toLowerCase()}${out(it).slice(1)}` : out(it)]),
          notes: !spreadR && live.length > 1 ? [tr('Equal spread: not run, every group needs at least 2 values.')] : [],
          methods: tr('Assumptions. Each group was checked by the Shapiro-Wilk test (judged only with at least 12 values) and, for two or more groups, the Brown-Forsythe test of equal spread; the outcome says only whether the test detected a departure at alpha {a}.', { a }),
          results: tr('The assumption checks are in {T}.') });
      }
    }
  }
  /* why a transform left nothing to describe (a value it cannot take is missing) */
  const TF_NEEDS = { log10: 'values above 0', ln: 'values above 0', log2: 'values above 0', sqrt: 'values of 0 or more', reciprocal: 'values other than 0', logit: 'values between 0 and 1 (not 0 or 1)' };
  /* the rows with every value transformed first (engine transform_columns), so a holder's mean is the mean of its transformed values; a value the
     transform cannot take is left out and counted as missing (null: the engine did not answer) */
  async function applyTransform(d, E, tf) {
    const numOf = x => Number(x.num !== undefined ? x.num : x.value), live = d.rows.filter(x => !x.mark && !x.unused && String(x.value).trim() !== '' && fin(numOf(x)));
    if (!live.length) return d;
    const r = await safe(() => E.transform_columns({ columns: { v: live.map(numOf) } }, { fn: tf }));
    if (!r || r.ok === false || !r.columns || !r.columns.v) return null;
    const t = new Map(live.map((x, i) => [x, r.columns.v[i]]));
    return Object.assign({}, d, { rows: d.rows.map(x => (!t.has(x) ? x : t.get(x) !== null && fin(t.get(x)) ? Object.assign({}, x, { num: t.get(x) }) : Object.assign({}, x, { unused: true }))) });
  }
  /* the record for a project, from the Result page's own reader of the sheet */
  async function forProject(p) {
    const RS = root.TallyResult, S = root.Stats;
    let d = RS.gather(p);
    if (d.reason) {
      /* Plain numeric column(s) with no group column: summarise each numeric column directly instead of demanding a group column */
      const numCols = sheetCols().filter(c => c.nums && c.nums.some(v => v !== null));
      if (!numCols.length) return { ok: false, reason: d.reason };
      const rows = [];
      for (const c of numCols) {
        const gname = c.name || tr('Values');
        c.nums.forEach((v, r) => { rows.push({ row: r, group: gname, value: v === null ? '' : String(v), num: v === null ? NaN : v }); });
      }
      d = { wide: true, paired: false, order: numCols.map(c => c.name || tr('Values')), rows, measure: numCols.length === 1 ? numCols[0].name : tr('Measurements'), unitShort: '', decimals: Math.max(...numCols.map(colDec)), holder: '' };
    }
    if (d.timeToEvent) return { ok: false, reason: tr('Times to an event are described on the Result page of a survival test.') };
    let E = null; try { E = root.TallyEngine && root.TallyEngine.ready ? await root.TallyEngine.ready : null; } catch { E = null; }
    const s = st(p), tf = TRANSFORMS.some(x => x[0] === s.tf) ? s.tf : 'none';
    if (tf !== 'none' && !E) return { ok: false, keepOptions: true, reason: tr('The statistics engine did not load, so the values cannot be transformed.') };
    /* wide, unpaired sheet: each cell is its own unit, so a mark leaves out that cell (row and column), not the row */
    const cellWise = !!d.wide && !d.paired, left = d.rows.filter(x => (x.mark || x.unused) && x.row !== undefined);
    const skip = new Set(cellWise ? [] : left.map(x => x.row)), skipCells = new Set(cellWise ? left.map(x => x.row + '\u0000' + x.group) : []);
    const dd = tf === 'none' ? d : await applyTransform(d, E, tf);
    if (!dd) return { ok: false, keepOptions: true, reason: tr('The values could not be transformed.') };
    const R = await compute(groupsOf(S, dd), { S, E, paired: !!d.paired });
    if (!R.ok) return { ok: false, keepOptions: tf !== 'none', reason: tf !== 'none' ? tr('The {t} transform needs {n}; none of these values qualifies.', { t: tr(TRANSFORMS.find(x => x[0] === tf)[1]), n: tr(TF_NEEDS[tf] || 'other values') }) : tr('There are no numbers to describe yet.') };
    const tname = tf === 'none' ? '' : tr(TRANSFORMS.find(x => x[0] === tf)[1]);
    const rec = Object.assign(R, { measure: tname ? tr('{t} of {m}', { t: tname, m: String(d.measure || tr('Measurement')) }) : String(d.measure || ''), unit: tf === 'none' ? String(d.unitShort || '') : '', transform: tf,
      decimals: tf !== 'none' ? 2 : Number.isInteger(d.decimals) ? Math.min(8, Math.max(0, d.decimals)) : 2, holder: String(d.holder || ''), skip, skipCells,
      groupCol: d.wide || d.paired ? '' : String(d.groupCol || ''), measureCol: d.wide || d.paired ? '' : String(d.measureCol || ''), extras: [] });
    rec.extras = await extras(p, rec, E, s.opts);
    return rec;
  }

  /* ---------- the table: one row per statistic, one column per group (Table 1 layout) ---------- */
  const fx = (v, k) => (fin(v) ? v.toFixed(Math.max(0, Math.min(12, k))) : '');
  const P2 = (p, below) => { const RF = root.TallyResultFamilies; if (!fin(p) && below !== true) return ''; return RF && RF.P ? RF.P.two(p, undefined, below) : (p < 0.001 ? '< 0.001' : p.toPrecision(2)); };
  const to = (a, b) => (a === '' || b === '' ? '' : tr('{a} to {b}', { a, b }));
  const caption = R => (R.holder ? tr('{m}, the mean of each {h}', { m: measureTitle(R), h: R.holder.toLowerCase() }) : measureTitle(R));
  const measureTitle = R => (R.unit ? `${R.measure || tr('Measurement')} (${R.unit})` : R.measure || tr('Measurement'));
  /* -> { columns, rows: [[label, ...cells]], notes } */
  function rows(R, o, { pooled = true } = {}) {
    const dec = R.decimals, cols = R.groups.concat(R.all && pooled ? [R.all] : []);
    const out = [], add = (label, fn, pooledToo = true) => out.push([label, ...cols.map(g => (g.n && (pooledToo || !g.pooled) ? fn(g) : ''))]);
    const notes = [];
    add('n', g => String(g.n));
    if (o.core) {
      add(tr('Missing'), g => String(g.missing));
      add(tr('Mean (SD)'), g => (g.n > 1 ? `${fx(g.d.mean, dec + 1)} (${fx(g.d.sd, dec + 1)})` : fx(g.d.mean, dec + 1)));
      add('SEM', g => (g.n > 1 ? fx(g.d.sem, dec + 1) : ''));
      add(tr('95% CI of the mean'), g => (g.n > 1 && g.d.ci ? to(fx(g.d.ci[0], dec + 1), fx(g.d.ci[1], dec + 1)) : ''));
      add(tr('Median (Q1 to Q3)'), g => (g.n > 1 ? `${fx(g.d.median, dec + 1)} (${to(fx(g.d.q1, dec + 1), fx(g.d.q3, dec + 1))})` : fx(g.d.median, dec + 1)));
      add(tr('Minimum to maximum'), g => to(fx(g.d.min, dec), fx(g.d.max, dec)));
    }
    if (o.medianci) add(tr('95% CI of the median'), g => (g.medianCI ? to(fx(g.medianCI.ci[0], dec), fx(g.medianCI.ci[1], dec)) : '–'));
    if (o.range) add(tr('Range'), g => fx(g.d.range, dec));
    if (o.geo && plainScale(R)) {
      add(tr('Geometric mean (geometric SD)'), g => (g.geo ? (fin(g.geo.sd) ? `${fx(g.geo.mean, dec + 1)} (${fx(g.geo.sd, 2)})` : fx(g.geo.mean, dec + 1)) : '–'));
      add(tr('95% CI of the geometric mean'), g => (g.geo && g.geo.ci ? to(fx(g.geo.ci[0], dec + 1), fx(g.geo.ci[1], dec + 1)) : '–'));
    }
    if (o.cv && plainScale(R)) add(tr('CV (%)'), g => (fin(g.cv) ? fx(g.cv, 1) : '–'));
    if (o.shape) { add(tr('Skewness'), g => (fin(g.d.skewness) ? fx(g.d.skewness, 2) : '–')); add(tr('Excess kurtosis'), g => (fin(g.d.kurtosis) ? fx(g.d.kurtosis, 2) : '–')); }
    if (o.robust) {
      const pa = (m, e, k) => (fin(m) ? `${fx(m, k)} (${fin(e) ? fx(e, k) : '–'})` : '–'), rb = g => g.robust || {};
      add(tr('Huber M-estimate (scale)'), g => (rb(g).huber ? pa(rb(g).huber.location, rb(g).huber.scale, dec + 1) : '–'), false);
      add(tr('Tukey biweight (SE)'), g => (rb(g).biweight ? pa(rb(g).biweight.location, rb(g).biweight.se, dec + 1) : '–'), false);
      add(tr('{p}% trimmed mean (SE)', { p: 20 }), g => (rb(g).trimmed ? pa(rb(g).trimmed.mean, rb(g).trimmed.se, dec + 1) : '–'), false);
      add(tr('{p}% winsorised mean (SD)', { p: 20 }), g => (rb(g).winsor ? pa(rb(g).winsor.mean, rb(g).winsor.sd, dec + 1) : '–'), false);
    }
    if (o.sw) add('Shapiro-Wilk', g => (g.sw && g.sw.ok && !g.sw.pSuppressed ? `W = ${fx(g.sw.W, 3)}, P = ${P2(g.sw.p)}` : '–'), false);
    if (o.dag) add("D'Agostino-Pearson", g => (g.dag ? `K² = ${fx(g.dag.K2, 2)}, P = ${P2(g.dag.p)}` : '–'), false);
    if (o.ad) add('Anderson-Darling', g => (g.ad ? `A² = ${fx(g.ad.A2, 3)}, P = ${P2(g.ad.p, g.ad.below)}` : '–'), false);
    if (o.lil) add('Lilliefors', g => (g.lil ? `D = ${fx(g.lil.D, 3)}, P ${g.lil.above ? '> 0.1' : '= ' + P2(g.lil.p, g.lil.below)}` : '–'), false);
    /* "P = < 0.001" reads "P < 0.001" */
    for (const r of out) for (let i = 1; i < r.length; i++) r[i] = r[i].replace(/P = ([<>])/g, 'P $1');
    if (out.some(r => r.slice(1).includes('–'))) {
      const why = [];
      if (o.medianci && cols.some(g => g.n && !g.medianCI)) why.push(tr('the 95% CI of the median needs at least 6 values'));
      if ((o.geo || o.cv) && plainScale(R) && cols.some(g => g.n && !g.geo)) why.push(tr('the geometric mean and CV need every value above 0'));
      if (o.shape && cols.some(g => g.n && g.n < 4)) why.push(tr('skewness needs 3 values and kurtosis 4'));
      if (o.robust && cols.some(g => g.n && !g.pooled && !(g.robust && g.robust.huber && g.robust.biweight && g.robust.trimmed && g.robust.winsor))) why.push(tr('robust estimates need at least 3 values that are not mostly equal'));
      if (o.sw && cols.some(g => g.n && !g.pooled && !(g.sw && g.sw.ok && !g.sw.pSuppressed))) why.push(tr('Shapiro-Wilk needs 3 to 5,000 values that are not all equal'));
      if (o.dag && cols.some(g => g.n && !g.pooled && !g.dag)) why.push(tr("D'Agostino-Pearson needs 20 values that are not all equal"));
      if (o.ad && cols.some(g => g.n && !g.pooled && !g.ad)) why.push(tr('Anderson-Darling needs 8 values that are not all equal'));
      if (o.lil && cols.some(g => g.n && !g.pooled && !g.lil)) why.push(tr('Lilliefors needs 5 values that are not all equal'));
      if (why.length) notes.push('– ' + why.join('; ') + '.');
    }
    return { columns: ['', ...cols.map(g => g.name)], rows: out, notes };
  }
  /* the spread line: the ratio of variances with its CI and the F test (and Bonett's), or Brown-Forsythe for 3 or more groups */
  function spreadLine(R) {
    const v = R.spread; if (!v) return '';
    const eq = p => (/^[<>]/.test(P2(p)) ? `P ${P2(p)}` : `P = ${P2(p)}`);
    if (v.kind === 'two') return tr('Ratio of variances, {a} to {b}: {r} (95% CI {lo} to {hi}); F test {pf}', { a: v.a, b: v.b, r: fx(v.ratio, 2), lo: fx(v.ci[0], 2), hi: fx(v.ci[1], 2), pf: eq(v.p) })
      + (v.bonett ? '; ' + tr("Bonett's test {pb}", { pb: eq(v.bonett.p) }) : '');
    return tr('Brown-Forsythe test of equal spread: F = {F}, df = {a}, {b}, {p}', { F: fx(v.F, 2), a: v.df[0], b: v.df[1], p: eq(v.p) });
  }
  const tsv = (R, o) => { const t = rows(R, o), cell = s => String(s).replace(/[\t\r\n]+/g, ' '), grid = (c, r) => [c, ...r].map(x => x.map(cell).join('\t')).join('\n'); return [caption(R), grid(t.columns, t.rows), ...t.notes, ...(o.var && R.spread ? [spreadLine(R)] : []), ...(R.extras || []).filter(x => on(o, x)).flatMap(x => ['', x.title, ...(x.rows.length ? [grid(x.columns, x.rows)] : []), ...x.notes])].join('\n'); };

  /* ---------- figures (charts.js) ---------- */
  const shown = R => R.groups.filter(g => g.n > 0).map(g => ({ name: g.name, values: g.values }));
  /* one SVG of several panels side by side, each the chart of one group under its name */
  function panels(list, th, w, h, draw) {
    const C = root.Charts, k = list.length, pw = Math.max(160, Math.floor(w / Math.min(k, 3))), rowsN = Math.ceil(k / 3), ph = h - 18;
    const W = pw * Math.min(k, 3), H = (ph + 18) * rowsN;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${C.esc(th.font)}" font-size="12"><rect width="${W}" height="${H}" fill="${th.surface}"/>`;
    list.forEach((g, i) => {
      const x = (i % 3) * pw, y = Math.floor(i / 3) * (ph + 18), one = draw(g, pw, ph).svg.replace(/^<svg /, `<svg x="${x}" y="${y + 18}" `);
      s += `<text x="${x + pw / 2}" y="${y + 13}" text-anchor="middle" fill="${th.ink}" font-weight="600">${C.esc(g.name)}</text>` + one;
    });
    return { svg: s + '</svg>' };
  }
  /* stem-and-leaf: each group's lines as text in a monospace font, one panel per group (engine stem_and_leaf; the leaf unit is said under it) */
  function stemFigure(R, th, w) {
    const C = root.Charts, G = R.groups.filter(g => g.n > 0 && g.stem), lh = 15, mono = 'ui-monospace, Consolas, Menlo, monospace';
    if (!G.length) return null;
    const rowsOf = g => g.stem.lines.map(l => ({ depth: l.holdsMedian ? '(' + l.count + ')' : String(l.depth), stem: String(l.stem), leaves: l.leaves.join('') }));
    const pw = Math.max(200, Math.floor(w / Math.min(G.length, 2))), cols = Math.min(G.length, 2);
    const heights = G.map(g => 52 + rowsOf(g).length * lh), rowsN = Math.ceil(G.length / 2);
    const rowH = []; for (let r = 0; r < rowsN; r++) rowH.push(Math.max(...heights.slice(r * 2, r * 2 + 2)));
    const W = pw * cols, H = rowH.reduce((a, b) => a + b, 0);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${C.esc(mono)}" font-size="12"><rect width="${W}" height="${H}" fill="${th.surface}"/>`;
    G.forEach((g, i) => {
      const x = (i % 2) * pw + 14, y0 = rowH.slice(0, Math.floor(i / 2)).reduce((a, b) => a + b, 0), L = rowsOf(g), dw = Math.max(...L.map(l => l.depth.length)), sw = Math.max(...L.map(l => l.stem.length));
      svg += `<text x="${x}" y="${y0 + 16}" fill="${th.ink}" font-weight="600" font-family="inherit">${C.esc(g.name)}</text>`;
      L.forEach((l, k) => { svg += `<text x="${x}" y="${y0 + 36 + k * lh}" fill="${th.ink}" xml:space="preserve">${C.esc(l.depth.padStart(dw) + '  ' + l.stem.padStart(sw) + ' | ' + l.leaves)}</text>`; });
      svg += `<text x="${x}" y="${y0 + 36 + L.length * lh + 6}" fill="${th.muted}" font-size="11">${C.esc(tr('Leaf unit {u}', { u: String(g.stem.leafUnit) }))}</text>`;
    });
    return { svg: svg + '</svg>' };
  }
  /* symmetry plot: distance of each value below the median against its mirror above it (engine symmetry_plot); points on the line mean a symmetric sample */
  function symFigure(R, th, w, h) {
    const C = root.Charts, G = R.groups.filter(g => g.n > 0 && g.sym && g.sym.below && g.sym.below.length);
    if (!G.length) return null;
    const hi = Math.max(...G.flatMap(g => g.sym.below.concat(g.sym.above))) || 1, dom = [0, hi * 1.06];
    const pts = G.flatMap((g, gi) => g.sym.below.map((b, i) => ({ x: b, y: g.sym.above[i], g: gi, tip: `${g.name}: ${C.num(b)} below, ${C.num(g.sym.above[i])} above the median` })));
    const f = C.scatter(pts, th, w, h, { xDomain: dom, yDomain: dom, xTitle: tr('Distance below the median'), yTitle: tr('Distance above the median') });
    const line = `<line x1="${f.x(dom[0]).toFixed(1)}" y1="${f.y(dom[0]).toFixed(1)}" x2="${f.x(dom[1]).toFixed(1)}" y2="${f.y(dom[1]).toFixed(1)}" stroke="${th.muted}" stroke-width="1.5"/>`;
    let key = '';
    if (G.length > 1) { const x1 = w - 14, y0 = h - 50; key = G.map((g, i) => { const y = y0 - (G.length - 1 - i) * 16, col = C.esc(th.series[i % th.series.length]); return `<circle cx="${x1 - 110}" cy="${y - 4}" r="4" fill="${col}"/><text x="${x1 - 100}" y="${y}" fill="${th.ink}">${C.esc(g.name.length > 14 ? g.name.slice(0, 13) + '…' : g.name)}</text>`; }).join(''); }
    return { svg: f.svg.replace(/<\/svg>$/, line + key + '</svg>') };
  }
  function figure(R, kind, th, w = 520, h = 320) {
    const C = root.Charts, G = shown(R), yTitle = measureTitle(R), unit = R.unit || '';
    if (!G.length) return null;
    const all = G.flatMap(g => g.values), dom = C.domainOf(all);
    switch (kind) {
      case 'box': return C.boxPlot(G, th, w, h, { yTitle, unit });
      case 'violin': return C.violin(G, th, w, h, { yTitle, unit });
      case 'hist': {
        /* one bin width for every panel, so the groups can be compared: the Freedman-Diaconis rule on all the values together */
        const S = root.Stats, a = S.describe(all), fd = a.iqr > 0 ? 2 * a.iqr / Math.cbrt(a.n) : 0;
        const bins = Math.max(3, Math.min(40, fd > 0 ? Math.ceil((dom[1] - dom[0]) / fd) : Math.ceil(Math.log2(Math.max(2, a.n)) + 1)));
        /* one count scale for every panel (Daniel's live test, 8 Dec 2026): the tallest bin of any group, with the bins charts.js draws */
        const width = (dom[1] - dom[0]) / bins || 1, most = Math.max(1, ...G.map(g => { const c = new Array(bins).fill(0); for (const v of g.values) c[Math.min(bins - 1, Math.max(0, Math.floor((v - dom[0]) / width)))]++; return Math.max(...c); }));
        return panels(G, th, w, h, (g, pw, ph) => C.histogram(g.values, th, pw, ph, { xTitle: yTitle, yTitle: tr('Count'), domain: dom, bins, yMax: most * 1.12, color: th.series[G.indexOf(g) % th.series.length] }));
      }
      case 'stem': return stemFigure(R, th, w);
      case 'sym': return symFigure(R, th, w, h);
      case 'qq': return panels(G, th, w, h, (g, pw, ph) => C.qq(g.values, th, pw, ph, { yTitle, xTitle: tr('Normal quantile'), color: th.series[G.indexOf(g) % th.series.length] }));
      case 'ecdf': {
        /* each line named in a key at the lower right, where the curves start low */
        const f = C.ecdf(G, th, w, h, { xTitle: yTitle, yTitle: tr('Fraction at or below') }); if (G.length < 2) return f;
        const x1 = w - 14, y0 = h - 40;
        const key = G.map((g, i) => { const y = y0 - 10 - (G.length - 1 - i) * 16, col = C.esc(th.series[i % th.series.length]);
          return `<line x1="${x1 - 120}" x2="${x1 - 100}" y1="${y - 4}" y2="${y - 4}" stroke="${col}" stroke-width="2.5"/><text x="${x1 - 94}" y="${y}" fill="${th.ink}">${C.esc(g.name.length > 16 ? g.name.slice(0, 15) + '…' : g.name)}</text>`; }).join('');
        return Object.assign({}, f, { svg: f.svg.replace(/<\/svg>$/, key + '</svg>') });
      }
      default: return C.dotPlot(G, th, w, h, { yTitle, unit, label: tr('Every value') });
    }
  }
  /* the figure's legend, one sentence (n is in the table) */
  function legend(kind, R) {
    const by = R.groups.length > 1 ? (R.paired ? tr(', by condition') : tr(', by group')) : '';
    const L = {
      dots: tr('{m}{by}: each dot is one value.', { m: measureTitle(R), by }),
      box: tr('{m}{by}: box plots of the median and quartiles; whiskers reach the furthest value within 1.5 times the interquartile range of the box, and values beyond them are dots.', { m: measureTitle(R), by }),
      violin: tr('{m}{by}: violin plots of a kernel density estimate, with the median (dot) and quartiles (bar).', { m: measureTitle(R), by }),
      hist: tr('{m}{by}: histograms with one bin width for all, by the Freedman-Diaconis rule on all the values.', { m: measureTitle(R), by }),
      qq: tr('{m}{by}: normal Q-Q plots of each value against its expected place in a normal sample (Blom), with a line through the quartiles.', { m: measureTitle(R), by }),
      ecdf: tr('{m}{by}: empirical cumulative distribution.', { m: measureTitle(R), by }),
      stem: tr('{m}{by}: stem-and-leaf displays. Each line holds the leaves of the values on it, cut to the leaf unit; the left column counts values from the nearer end, and in brackets the count on the line that holds the median. n = {n}.', { m: measureTitle(R), by, n: R.groups.filter(g => g.n > 0).map(g => g.n).join(', ') }),
      sym: tr('{m}{by}: symmetry plot. Each point is a pair of values equally far from the median, one below and one above; points on the line mean a symmetric sample. n = {n}.', { m: measureTitle(R), by, n: R.groups.filter(g => g.n > 0).map(g => g.n).join(', ') }),
    };
    return L[kind] || L.dots;
  }
  const theme = () => { const C = root.Charts, dark = !!(root.document && root.document.documentElement.dataset.theme === 'dark'); return C.THEMES[dark ? 'dark' : 'light']; };

  /* ---------- the report: Methods and Results, in SAMPL and ASA wording ---------- */
  const list = xs => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  /* the Methods paragraphs: the main one, then one for each group of checks (Spread, Outliers, Assumptions) */
  function methodParts(R, o, kind) {
    const s = [], gs = [];
    const who = R.paired ? tr('each condition') : R.groups.length > 1 ? tr('each group') : tr('the values');
    if (o.core) s.push(tr('Values are summarised for {who} as the mean (SD), with the standard error of the mean (SEM) and the 95% confidence interval (CI) of the mean from the t distribution, and as the median (first to third quartile; quartiles by linear interpolation, type 7).', { who }));
    if (o.medianci) s.push(tr('The 95% CI of the median is distribution-free: the order statistics whose ranks come from the binomial distribution, with coverage of at least 95%.'));
    if (o.geo && plainScale(R)) s.push(tr('The geometric mean, geometric SD and the 95% CI of the geometric mean were calculated on the natural logarithms of the values and transformed back.'));
    if (R.transform && R.transform !== 'none') s.push(tr('Values were transformed ({t}) before they were described; a value the transform cannot take was counted as missing.', { t: tr(TRANSFORMS.find(x => x[0] === R.transform)[1]) }));
    if (o.robust) s.push(tr("Robust location was estimated by Huber's M-estimate (k = 1.5, scale from the median absolute deviation), by Tukey's biweight (c = 4.685, with its standard error), and by the 20% trimmed mean (standard error of Tukey and McLaughlin 1963) and the 20% winsorised mean (SD), each from the values of one group alone."));
    if (kind === 'stem') s.push(tr('Stem-and-leaf displays follow Tukey (1977), with the line width chosen by the rule of Velleman and Hoaglin (1981); values were cut to the leaf unit.'));
    if (kind === 'sym') s.push(tr('The symmetry plot (Chambers et al. 1983) pairs each value with the value equally far on the other side of the median.'));
    if (o.cv && plainScale(R)) s.push(tr('The coefficient of variation (CV) is the SD as a percentage of the mean.'));
    if (o.shape) s.push(tr('Skewness and excess kurtosis are the adjusted Fisher-Pearson estimates (G1 and G2).'));
    const tests = [o.sw ? tr('the Shapiro-Wilk test (Royston 1995)') : '', o.dag ? tr("D'Agostino and Pearson's omnibus test") : '', o.ad ? tr("the Anderson-Darling test with Stephens' P values") : '', o.lil ? tr("the Lilliefors test with Dallal and Wilkinson's P values") : ''].filter(Boolean);
    if (tests.length) s.push(tr('The shape of each distribution was compared with a normal distribution by {tests}, for description only.', { tests: list(tests) }));
    if (o.var && R.spread) s.push(R.spread.kind === 'two' ? tr("The spread of the two groups was compared by the ratio of their variances, with its F test, and by Bonett's (2006) test, which does not assume normal distributions.") : tr('The spread of the groups was compared by the Brown-Forsythe test (the ANOVA of the distances from each group median).'));
    for (const x of R.extras || []) if (x.methods && on(o, x)) (x.group ? gs : s).push(x.methods);
    if (R.holder) s.push(tr('Each {h} counted once: the mean of its values.', { h: R.holder.toLowerCase() }));
    s.push(tr('Calculations were done in Tally {v}.', { v: String(root.TALLY_VERSION || '') }).replace(/ \./, '.'));
    return [s.join(' '), ...gs];
  }
  const methods = (R, o, kind) => methodParts(R, o, kind).join(' ');
  function results(R, o) {
    const dec = R.decimals, s = [];
    for (const g of R.groups) {
      if (!g.n) { s.push(tr('{g} has no values.', { g: g.name })); continue; }
      if (g.n === 1) { s.push(tr('{g} has one value, {v}.', { g: g.name, v: fx(g.d.mean, dec) })); continue; }
      s.push(tr('{g} (n = {n}): mean {m} (SD {sd}), median {md} (Q1 to Q3, {q1} to {q3}).', { g: g.name, n: g.n, m: fx(g.d.mean, dec + 1), sd: fx(g.d.sd, dec + 1), md: fx(g.d.median, dec + 1), q1: fx(g.d.q1, dec + 1), q3: fx(g.d.q3, dec + 1) }));
    }
    const sw = R.groups.filter(g => g.sw && g.sw.ok && !g.sw.pSuppressed);
    if (o.sw && sw.length) {
      const eq = g => (/^[<>]/.test(P2(g.sw.p)) ? `P ${P2(g.sw.p)}` : `P = ${P2(g.sw.p)}`);
      s.push(tr('Shapiro-Wilk: {each}.', { each: list(sw.map(g => tr('{p} for {g}', { p: eq(g), g: g.name }))) }));
    }
    if (o.robust) {
      const rb = R.groups.filter(g => g.n > 0 && g.robust && g.robust.huber && g.robust.trimmed);
      if (rb.length) s.push(tr('Robust location: {each}.', { each: list(rb.map(g => tr('{g}, Huber {h}, trimmed mean {t}', { g: g.name, h: fx(g.robust.huber.location, dec + 1), t: fx(g.robust.trimmed.mean, dec + 1) }))) }));
    }
    let tn = 1;
    for (const x of R.extras || []) if (on(o, x)) { const t = x.rows.length ? tr('Table {n}', { n: ++tn }) : ''; if (x.results && (t || !/\{T\}/.test(x.results))) s.push(x.results.replace('{T}', t)); }
    if (o.sw || o.dag || o.ad || o.lil) s.push(tr('A large P from a normality test does not show that the values come from a normal distribution: it means only that the test did not detect a departure with this number of values.'));
    if (o.var && R.spread) s.push(spreadLine(R) + '.');
    return s.join(' ');
  }

  /* ---------- the page parts ---------- */
  const UI = () => root.UI;
  function optionsBar(p, again) {
    const { el } = UI(), s = st(p), label = k => OPTIONS.find(x => x[0] === k)[1], onTf = s.tf !== 'none';
    const box = k => el('label', { class: 'ds-opt' }, (() => { const c = el('input', { type: 'checkbox', 'data-opt': k }); c.checked = !!s.opts[k]; c.addEventListener('change', () => { s.opts[k] = c.checked; again(); }); return c; })(), el('span', { text: tr(label(k)) }));
    /* a select with its own visible label */
    const pick = (key, list, text) => { const sel = el('select', { 'data-sel': key }, list.map(([v, w]) => el('option', { value: v, text: tr(w) }))); sel.value = s[key]; sel.addEventListener('change', () => { s[key] = sel.value; again(); }); return el('label', { class: 'ds-sel' }, el('span', { text: text }), sel); };
    const num = sheetCols().filter(c => c.nums), colList = num.map(c => [c.name, c.name]);
    const cur = (k, i) => { const c = num.some(q => q.name === s[k]) ? s[k] : (num[i] || num[0] || { name: '' }).name; s[k] = c; return c; };
    const roles = ROLES[PLOTS.some(q => q[0] === s.plot) ? s.plot : 'scatchard'];
    const more = [];
    if (s.opts.ratio && num.length >= 2) { cur('a', 0); cur('b', 1); more.push(pick('a', colList, tr('Numerator')), pick('b', colList, tr('Denominator'))); }
    if (s.opts.linear) {
      more.push(pick('plot', PLOTS, tr('Plot type')));
      if (num.length >= 2) { cur('x', 0); cur('y', 1); more.push(pick('x', colList, tr(roles[0])), pick('y', colList, tr(roles[1]))); }
      if (s.plot === 'hill') { const i = el('input', { type: 'text', inputmode: 'decimal', 'data-sel': 'ymax', size: 8 }); i.value = s.ymax; i.addEventListener('change', () => { s.ymax = i.value; again(); }); more.push(el('label', { class: 'ds-sel' }, el('span', { text: tr('Largest response') }), i)); }
    }
    const [[tShow, kShow], [tMore, kMore]] = GROUPS;
    const det = el('details', { class: 'ds-more' }, el('summary', { text: tr('More options') }),
      CHECK_GROUPS.map(([t, ks]) => el('fieldset', { class: 'ds-opts ds-checks', 'data-group': t.toLowerCase() }, el('legend', { class: 'ds-legend', text: tr(t) }), el('div', { class: 'ds-grid' }, ks.map(box)))),
      el('fieldset', { class: 'ds-opts ds-checks', 'data-group': 'tables' }, el('legend', { class: 'ds-legend', text: tr('Tables from the datasheet') }), el('div', { class: 'ds-grid' }, kMore.map(box)), more));
    det.open = !!s.more || kMore.concat(...CHECK_GROUPS.map(g => g[1])).some(k => s.opts[k]);
    det.addEventListener('toggle', () => { s.more = det.open; });
    return el('div', { class: 'ds-optgroups' }, pick('tf', TRANSFORMS, tr('Transform')),
      el('fieldset', { class: 'ds-opts' }, el('legend', { class: 'ds-legend', text: tr(tShow) }), kShow.filter(k => !(onTf && (k === 'geo' || k === 'cv'))).map(box)), det);
  }
  /* an extra table (Table 1 by group, summaries, ratio statistics, linearising plot): a caption, the table, its notes */
  function extraNodes(R, o, titled) {
    const { el } = UI();
    return (R.extras || []).filter(x => on(o, x)).map(x => el('div', { class: 'ds-extra', 'data-extra': x.key },
      x.rows.length ? el('table', { class: 'ds-table' + (x.wrap ? ' ds-wrap' : '') }, titled ? null : el('caption', { text: x.title }),
        el('thead', {}, el('tr', {}, x.columns.map((c, i) => el('th', { scope: 'col', text: c })))),
        el('tbody', {}, x.rows.map(r => el('tr', {}, r.map((v, i) => (i ? el('td', { text: v }) : el('th', { scope: 'row', text: v })))))))
        : el('p', { class: 'ds-note', text: x.title }),
      x.fig ? el('figure', { class: 'rfig ds-fig', 'data-kind': x.key }, el('div', { class: 'svgbox', svg: x.fig.draw(theme(), 420, 280).svg }), el('figcaption', { text: titled ? tr('Figure 2. {c}', { c: x.fig.report || x.fig.caption }) : x.fig.caption })) : null,
      x.notes.map(n => el('p', { class: 'ds-note', text: n }))));
  }
  function tableNode(R, o, titled, narrow) {
    const { el } = UI(), t = rows(R, o, { pooled: !narrow });
    return el('table', { class: 'ds-table' }, titled ? null : el('caption', { text: caption(R) }),
      el('thead', {}, el('tr', {}, t.columns.map((x, i) => el('th', { scope: 'col', text: i ? x : '' })))),
      el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((x, i) => (i ? el('td', { text: x }) : el('th', { scope: 'row', text: x })))))));
  }
  const notesNodes = (R, o) => { const { el } = UI(); return rows(R, o).notes.map(x => el('p', { class: 'ds-note', text: x })).concat(o.var && R.spread ? [el('p', { class: 'qp-stat ds-spread', text: spreadLine(R) })] : []); };
  const copyBtn = (R, o) => { const { el } = UI(); return el('button', { type: 'button', class: 'btn ds-copy', onclick: () => root.TallyApp.copy(tsv(R, o)) }, tr('Copy table')); };
  function figTabs(p, again) {
    const { el } = UI(), s = st(p);
    return el('div', { class: 'ds-figs', role: 'group', 'aria-label': tr('Figure') }, FIGS.map(([k, w]) => el('button', { type: 'button', 'data-fig': k, 'aria-pressed': String(s.fig === k), onclick: () => { if (s.fig !== k) { s.fig = k; again(); } }, text: tr(w) })));
  }
  const figNode = (R, kind, w, h) => { const { el } = UI(), f = figure(R, kind, theme(), w, h); return f ? el('figure', { class: 'rfig ds-fig', 'data-kind': kind }, el('div', { class: 'svgbox', svg: f.svg })) : null; };

  /* the live pane (quick.js): the options, the table, the copy button and the figure; filled when the numbers are ready */
  let paneTurn = 0;
  function pane(p, host) {
    const { el } = UI(), box = el('div', { class: 'qp-res ds' }, el('p', { class: 'qp-busy', text: tr('Running…') }));
    const fill = () => { const me = ++paneTurn; return forProject(p).then(R => {
      if (me !== paneTurn) return;
      if (!R.ok) return box.replaceChildren(...(R.keepOptions ? [optionsBar(p, () => fill())] : []), el('p', { class: 'qp-why', text: R.reason }));
      const s = st(p), o = s.opts, again = () => fill();
      box.replaceChildren(optionsBar(p, again), tableNode(R, o, false, true), ...notesNodes(R, o), ...extraNodes(R, o), copyBtn(R, o), figTabs(p, again), figNode(R, s.fig, 420, 280));
    }).catch(e => { if (me === paneTurn) box.replaceChildren(el('p', { class: 'qp-why', text: tr('Could not describe the values: {m}', { m: (e && e.message) || String(e) }) })); }); };
    fill();
    return box;
  }
  /* a page filled when the numbers are ready: a placeholder marked with this turn first; the fill lands only while that placeholder is
     still the page shown (another page, project or test since: dropped), and an error is said in its place (code review, 8 Dec 2026) */
  let pageTurn = 0;
  function later(host, cls, title, p, fill) {
    const { el } = UI(), me = String(++pageTurn);
    host.replaceChildren(el('div', { class: cls, 'data-ds-turn': me }, el('h1', { class: 'big', text: title }), el('p', { class: 'qp-busy', text: tr('Running…') })));
    const mine = () => !!host.querySelector(`[data-ds-turn="${me}"]`) && (!root.TallyProjects || root.TallyProjects.project() === p) && active(p);
    return forProject(p).then(R => { if (mine()) fill(R); })
      .catch(e => { if (mine()) host.replaceChildren(el('div', { class: cls }, el('h1', { class: 'big', text: title }), el('p', { class: 'why', text: tr('Could not describe the values: {m}', { m: (e && e.message) || String(e) }) }))); });
  }
  /* the Result page */
  function resultPage(host, ctx) {
    const { el } = UI(), p = ctx.project, again = () => resultPage(host, ctx);
    return later(host, 'pg res ds-page', tr('Descriptive statistics'), p, R => {
      const go = v => () => (ctx.go ? ctx.go(v) : root.TallyShell && root.TallyShell.go(v));
      if (!R.ok) return host.replaceChildren(el('div', { class: 'pg res ds-page' }, el('h1', { class: 'big', text: tr('Descriptive statistics') }), ...(R.keepOptions ? [optionsBar(p, again)] : []), el('p', { class: 'why', text: R.reason }),
        el('button', { type: 'button', class: 'btn primary', text: tr('Go to the datasheet'), onclick: go('data') })));
      const s = st(p), o = s.opts;
      host.replaceChildren(el('div', { class: 'pg res ds-page' },
        el('h1', { class: 'big', text: tr('Descriptive statistics') }),
        optionsBar(p, again), tableNode(R, o), ...notesNodes(R, o), ...extraNodes(R, o),
        el('div', { class: 'ds-acts' }, copyBtn(R, o)),
        figTabs(p, again), figNode(R, s.fig, 560, 340)));
    });
  }
  /* the Figures page: the six kinds, SVG and PNG */
  function figuresPage(host, ctx) {
    const { el } = UI(), p = ctx.project, again = () => figuresPage(host, ctx);
    return later(host, 'pg res ds-page', tr('Figures'), p, R => {
      if (!R.ok) return host.replaceChildren(el('div', { class: 'pg res ds-page' }, el('h1', { class: 'big', text: tr('Figures') }), el('p', { class: 'why', text: R.reason })));
      const s = st(p), f = figure(R, s.fig, theme(), 640, 400), light = figure(R, s.fig, root.Charts.THEMES.light, 640, 400);
      const name = ext => `${String(p.name || 'Tally').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 60) || 'Tally'} - ${tr(FIGS.find(x => x[0] === s.fig)[1])}.${ext}`;
      host.replaceChildren(el('div', { class: 'pg res ds-page ds-figpage' },
        el('h1', { class: 'big', text: tr('Figures') }), figTabs(p, again),
        f ? el('figure', { class: 'rfig ds-fig', 'data-kind': s.fig }, el('div', { class: 'svgbox', svg: f.svg }), el('figcaption', { text: legend(s.fig, R) })) : null,
        el('div', { class: 'ds-acts' },
          el('button', { type: 'button', class: 'btn', 'data-save': 'svg', onclick: () => light && root.TallyApp.saveFile(name('svg'), light.svg, 'image/svg+xml') }, tr('Save SVG')),
          el('button', { type: 'button', class: 'btn', 'data-save': 'png', onclick: () => light && root.TallyApp.savePng(name('png'), light.svg, 300) }, tr('Save PNG (300 dpi)')))));
    });
  }
  /* the Report page: Methods, Results, Table 1 and Figure 1; Copy and Word */
  function reportBlocks(R, o, kind) {
    let tn = 1;
    const ex = (R.extras || []).filter(x => on(o, x)).map(x => Object.assign({}, x, { title: x.rows.length ? tr('Table {n}. {t}.', { n: ++tn, t: x.title }) : x.title, figTitle: x.fig ? tr('Figure 2. {c}', { c: x.fig.report || x.fig.caption }) : '' }));
    return { extras: ex, methods: methods(R, o, kind), methodParts: methodParts(R, o, kind), results: results(R, o), table: rows(R, o), tableTitle: tr('Table 1. {c}{by}.', { c: caption(R), by: R.groups.length > 1 ? (R.paired ? tr(', by condition') : tr(', by group')) : '' }), figTitle: tr('Figure 1. {l}', { l: legend(kind, R) }) };
  }
  function reportText(R, o, kind, title) {
    const b = reportBlocks(R, o, kind), cell = s => String(s).replace(/[\t\r\n]+/g, ' ');
    return [title, '', tr('Methods'), b.methods, '', tr('Results'), b.results, '', b.tableTitle, [b.table.columns, ...b.table.rows].map(r => r.map(cell).join('\t')).join('\n'), ...b.table.notes, ...b.extras.flatMap(x => ['', x.title, ...(x.rows.length ? [[x.columns, ...x.rows].map(r => r.map(cell).join('\t')).join('\n')] : []), ...x.notes]), '', b.figTitle].join('\n');
  }
  function reportPage(host, ctx) {
    const { el } = UI(), p = ctx.project;
    return later(host, 'pg rp ds-report', p.name, p, R => {
      if (!R.ok) return host.replaceChildren(el('div', { class: 'pg rp' }, el('h1', { text: p.name }), el('p', { class: 'why', text: R.reason })));
      const s = st(p), o = s.opts, b = reportBlocks(R, o, s.fig), f = figure(R, s.fig, root.Charts.THEMES.light, 560, 340);
      const fileBase = String(p.name || 'Tally').replace(/[\\/:*?"<>|\u0000-\u001f؜‎‏‪-‮⁦-⁩]+/g, ' ').trim().slice(0, 80) || 'Tally';
      const word = async () => {
        try {
          const blocks = [{ kind: 'title', text: p.title || p.name }, { kind: 'heading', text: tr('Methods') }, ...b.methodParts.map(m => ({ kind: 'para', runs: [m] })), { kind: 'heading', text: tr('Results') }, { kind: 'para', runs: [b.results] },
            { kind: 'table', title: [{ text: b.tableTitle, bold: true }], columns: b.table.columns, rows: b.table.rows, fit: true }, ...b.table.notes.map(x => ({ kind: 'para', runs: [x] })),
            ...b.extras.flatMap(x => (x.rows.length ? [{ kind: 'table', title: [{ text: x.title, bold: true }], columns: x.columns, rows: x.rows, fit: true }] : [{ kind: 'para', runs: [x.title] }]).concat(x.notes.map(n => ({ kind: 'para', runs: [n] }))))];
          if (f && root.TallyReport && root.TallyReport.raster) {
            const w = +(/width="([\d.]+)"/.exec(f.svg) || [0, 560])[1], h = +(/height="([\d.]+)"/.exec(f.svg) || [0, 340])[1], wMm = 150, hMm = Math.round(150 * h / w);
            const png = await root.TallyReport.raster(f.svg, wMm, hMm, 300);
            blocks.push({ kind: 'figure', png, svg: f.svg, wMm, hMm, caption: [[{ text: b.figTitle }]] });
          }
          for (const x of b.extras) if (x.fig && root.TallyReport && root.TallyReport.raster) {
            const g = x.fig.draw(root.Charts.THEMES.light, 560, 340), png = await root.TallyReport.raster(g.svg, 150, 91, 300);
            blocks.push({ kind: 'figure', png, svg: g.svg, wMm: 150, hMm: 91, caption: [[{ text: x.figTitle }]] });
          }
          const bytes = root.TallyReportDocx.build(blocks, { title: p.name });
          await root.TallyApp.saveFile(`${fileBase} - ${tr('Report')}.docx`, bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        } catch (x) { root.TallyApp.say(tr('Could not make the Word file: {m}', { m: (x && x.message) || String(x) }), 'error'); }
      };
      host.replaceChildren(el('div', { class: 'pg rp ds-report' },
        el('div', { class: 'rp-hd' }, el('h1', { text: p.name }),
          el('div', { class: 'rp-acts' },
            el('button', { type: 'button', class: 'btn', 'data-act': 'copy', onclick: () => root.TallyApp.copy(reportText(R, o, s.fig, p.title || p.name)) }, tr('Copy')),
            el('button', { type: 'button', class: 'btn primary', 'data-act': 'word', onclick: word }, tr('Word (.docx)')))),
        el('div', { class: 'rp-body' },
          el('h2', { text: tr('Methods') }), ...b.methodParts.map((m, i) => el('p', { class: i ? 'ds-methods ds-methods-more' : 'ds-methods', text: m })),
          el('h2', { text: tr('Results') }), el('p', { class: 'ds-results', text: b.results }),
          el('p', { class: 'ds-ttitle', text: b.tableTitle }), tableNode(R, o, true), ...b.table.notes.map(x => el('p', { class: 'ds-note', text: x })),
          ...b.extras.flatMap(x => [el('p', { class: 'ds-ttitle', text: x.title }), ...extraNodes(R, o, true).filter(n => n.dataset.extra === x.key)]),
          f ? el('figure', { class: 'rfig ds-fig' }, el('div', { class: 'svgbox', svg: f.svg }), el('figcaption', { text: b.figTitle })) : null)));
    });
  }

  root.TallyDescriptives = { OPTIONS, FIGS, use, active, state: p => st(p), medianCI, geometric, compute, groupsOf, forProject, rows, spreadLine, tsv, figure, legend, methods, results, reportText,
    pane, resultPage, figuresPage, reportPage, applyTransform, extras, sheetCols };
})(typeof globalThis !== 'undefined' ? globalThis : this);

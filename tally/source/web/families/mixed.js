// The between-within family (job mixed-route, 29 Nov 2026): the mixed between-within ANOVA (the engine's mixedanova).
// Groups of different units, every unit measured on each occasion (two sexes of larvae, each weighed every day). The
// result is the group x occasion interaction first, then the groups and the occasions, the tests over the occasions with
// the Huynh-Feldt correction always applied and Greenhouse-Geisser as the check; then the groups compared at each
// occasion, Holm-adjusted over all of them. A unit without a value on every occasion is left out whole and counted (the
// hand-over's rule). The datasheet is read here (gather): one row per reading, with a column that names the unit, a
// group column, a date column (the occasions) and a measurement column. Numbers come only from the engine; the figure
// (each group's mean with its 95% CI on each occasion) is drawn here from the engine's cells, since the figure code has
// no such graph. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = { mixedanova: { input: { kind: 'repeated' }, extra: [], report: true } };
  const NAMES = { mixedanova: 'Mixed between-within ANOVA' };
  const NB = ' ', MINUS = '−', TIMES = '×', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => (Number.isFinite(v) ? (v < 0 && +v.toFixed(d) !== 0 ? MINUS : '') + Math.abs(v).toFixed(d) : '');
  const sup = n => String(n).replace(/-/g, '⁻').replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  /* P as the engine shows it; below 0.0001 in powers of ten ("3.0 × 10⁻⁶"), as the two-factor family writes it */
  function pVal(p, shown) {
    if (!Number.isFinite(p)) return '';
    if (p < 0.001) return R.P.cell(p);   /* a table cell: "< 0.001" (job figure-words, 5 Dec 2026; registry.js P) */
    return typeof shown === 'string' && shown ? shown : p.toFixed(4);
  }
  /* in a sentence: "P < 0.001 (3.0 × 10⁻⁶)", the exact value in brackets (registry.js P.text) */
  const pEq = (p, shown) => (Number.isFinite(p) && p < 0.001 ? R.P.bound('P' + NB + '=' + NB + R.P.text(p, typeof shown === 'string' && shown ? shown : p >= 1e-4 ? String(Number(p.toPrecision(2))) : p.toExponential(1))) : 'P' + NB + '=' + NB + pVal(p, shown));
  /* the P of a check: two decimals, three below 0.01, a bound below 0.001 */
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  /* Mauchly's W: two decimals, and below 0.01 as a small P is written (never "0.00") */
  const wVal = v => (v >= 0.01 ? num(v, 2) : v >= 0.0001 ? v.toFixed(4) : (([m, e]) => m + NB + TIMES + NB + '10' + sup(+e))(v.toExponential(1).split('e')));   /* a W, not a P: never a bound */
  /* one decimal more than the datasheet shows, at most three (whole milligrams: means to 0.1 mg) */
  const places = d => (Number.isInteger(d) ? Math.min(3, d + 1) : 2);
  const bare = col => String(col || '').replace(/\s*\([^)]*\)\s*$/, '');
  const lower = t => (/^[A-Z][a-z]/.test(String(t)) ? String(t).charAt(0).toLowerCase() + String(t).slice(1) : String(t));

  /* ---------------- the input: the hand-over's columns { response, group, occasion, unit }, one row per reading ---------------- */
  const COLS = ['response', 'group', 'occasion', 'unit'];
  const fits = (id, input) => {
    if (!isRec(input) || !COLS.every(k => Array.isArray(input[k]))) return 'columns_not_lists';
    if (COLS.some(k => input[k].length !== input.response.length)) return 'columns_differ_in_length';
    return new Set(input.group.map(String)).size < 2 ? 'fewer_than_2_groups' : new Set(input.occasion.map(String)).size < 3 ? 'fewer_than_3_occasions' : null;
  };
  /* what the result keeps of the input: each group with one value per unit (its reading on the first occasion), so the pages
     count units; the occasions in order and the names of the group and the occasion columns */
  function input(b) {
    const I = b.input, o = b.options || {}, occ = (o.occasions || [...new Set(I.occasion)]).map(String), names = b.columns && Array.isArray(b.columns.names) ? b.columns.names.map(String) : [];
    const groups = (o.order || [...new Set(I.group)]).map(String).map(name => ({ name, values: I.response.filter((_, i) => String(I.group[i]) === name && String(I.occasion[i]) === occ[0]), occasions: occ, fac: names }));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* how many values each unit gives: one on each occasion. The Result page also asks with the list of group names, which
     cannot say (no finite number, so its own line on averaged readings is not shown: the checks here say it) */
  const perUnit = (id, input) => (isRec(input) && Array.isArray(input.occasion) ? new Set(input.occasion.map(String)).size : Infinity);
  async function runs(A, id, inp, options, unit, call) {
    const none = test => ({ test, result: null, reason: 'not_for_repeated_measures' });
    return { primary: await call(A, id, inp, options), robustness: [], power: none('power'), means: [] };
  }

  /* ---------------- the plan ---------------- */
  /* the question flow's choice runs as chosen: one thing separates the groups, nothing added to it */
  const plans = (c, g) => { const k = c.k || g.length;
    return c.factors === 'one' && k === g.length && k >= 2 && k <= 6 && !c.summary && !c.start && !c.blocks && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && !c.slope; };
  const planWords = (id, o, tr) => tr("Mixed between-within ANOVA with the Huynh-Feldt correction, then the groups compared at each occasion with Holm's correction, two-sided");
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}: the groups, the occasions and their interaction', { a: alpha }), comparisons: tr('The groups at each occasion, Holm-adjusted') });
  /* the engine's own record is the plan's: level, Type III, Huynh-Feldt always, Holm over the groups at each occasion */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.test && pr.test.alpha === an.alpha && pr.test.type === 3 && pr.test.correction === 'huynh_feldt_lecoutre'
    && pr.effect && pr.effect.family && pr.effect.family.adjustment === 'holm' && pr.effect.family.of === 'all_pairs_at_each_occasion');

  /* ---------------- the datasheet: one row per reading ---------------- */
  /* a date or a number to order the occasions by, as the hand-over orders them; NaN when neither */
  const when = v => { if (NUMERIC.test(v)) return Number(v); const t = Date.parse(v); return Number.isNaN(t) ? NaN : t; };
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named ? { order: groupNames, measure: named } : { order: groupNames } });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    const dc = (labels.cols || []).findIndex(c => c && c.role === 'date');
    if (!w.ok || w.group < 0 || w.id < 0 || dc < 0) return { reason: tr('Mark, in the datasheet, the column that names each one, a group column, a date column and a measurement column.') };
    const g = w.group, y = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim().replace(/\s+/g, ' ');
    const rows = [];
    for (let r = 0; r < t.rows; r++) {
      const grp = cell(g, r), v = cell(y, r);
      if (!grp && !v) continue;
      const lab = (labels.sheet.left || []).find(x => x.row === r && (x.col === undefined || x.col === y || x.col === id));
      const mk = X.mark(t, r, y) || X.mark(t, r, id) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ id: cell(id, r), group: grp, value: v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null, occasion: cell(dc, r) });
    }
    /* the occasions are those with a value; a unit without a value on every one is left out whole: its rows are not used (result.js counts the rows used) */
    const live = rows.filter(x => !x.mark && x.value !== '' && x.occasion !== '');
    const occasions = [...new Set(live.map(x => x.occasion))];
    if (occasions.every(o => Number.isFinite(when(o)))) occasions.sort((p, q) => when(p) - when(q));
    const has = new Map();
    for (const x of live) { const key = x.group + '\u0001' + x.id; if (!has.has(key)) has.set(key, new Set()); has.get(key).add(x.occasion); }
    for (const x of rows) { const s = has.get(x.group + '\u0001' + x.id); if (!s || s.size < occasions.length) x.unused = true; }
    const order = groupNames.length && groupNames.every(n => rows.some(x => x.group === n)) && rows.every(x => groupNames.includes(x.group)) ? groupNames : [...new Set(rows.map(x => x.group))];
    const head = X.header(t, y), others = (w.measures || []).filter(j => j !== y).map(j => t.cols[j].name);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[g].name, measureCol: t.cols[y].name,
      decimals: decimalsOf(X, t, y), others, holder: '', occasionCol: t.cols[dc].name, occasions };
  }
  /* the pages before the run */
  function screen(d, an, { tr, trn }) {
    const live = d.rows.filter(x => !x.mark && !x.unused && x.value !== '');
    const out = d.rows.filter(x => x.mark && x.mark.kind === 'out').length, died = d.rows.filter(x => x.mark && x.mark.kind === 'died').length;
    const units = g => new Set(live.filter(x => x.group === g).map(x => x.id)).size, gone = new Set(d.rows.filter(x => x.unused && !x.mark).map(x => x.group + '\u0001' + x.id)).size;
    const k = d.occasions.length, n = d.order.map(units), key = x => [x.group, x.id, x.occasion].join('\u0001');
    return { card: tr('Compare groups over time'), title: tr('Compare groups over time'),
      heads: [tr('Columns'), tr('Groups'), tr('Measured on every occasion, per group'), tr('Occasions'), tr('Left out or died')],
      cells: [[d.groupCol, d.occasionCol, d.measureCol].join(', '), d.order.join(', '), n.join(', '), d.occasions.join(', '),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : '', gone ? trn(gone, '1 without a value on every occasion', '{n} without a value on every occasion') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[d.order.length >= 2 && d.order.length <= 6, tr('{n} groups, different ones in each (2 to 6 groups)', { n: d.order.length })],
        [k >= 3 && k <= 10, tr('{n} occasions (3 to 10)', { n: k })],
        [n.every(x => x >= 2), tr('At least 2 in each group measured on every occasion')],
        [new Set(live.map(key)).size === live.length, tr('One value for each one on each occasion')],
        [live.every(x => NUMERIC.test(x.value)), tr('Numeric values')]] };
  }

  /* ---------------- what the pages say (the same words on the Result page and in the report) ---------------- */
  /* the facts of a result, from the engine's record: s { measure, groupCol, occasionCol, many } */
  function facts(pr, groups, s, tr) {
    const fac = (groups[0] && groups[0].fac) || [], G = bare(fac[0] || s.groupCol) || tr('Group'), O = bare(fac[1] || s.occasionCol) || tr('Occasion');
    const row = t => pr.test.rows.find(x => x.term === t), gl = pr.levels.group, ol = pr.levels.occasion;
    return { G, O, gl, ol, inter: row('group:occasion'), group: row('group'), occ: row('occasion'), eps: pr.test.epsilon, gg: pr.sensitivity && pr.sensitivity.result,
      cell: (g, o) => pr.cells.find(c => c.group === g && c.occasion === o), cons: pr.effect.contrasts, v: pr.variance, N: pr.counts.units, ns: pr.counts.byGroup };
  }
  const fTest = r => 'F(' + (Number.isInteger(r.df[0]) ? r.df[0] : num(r.df[0], 2)) + ', ' + (Number.isInteger(r.df[1]) ? r.df[1] : num(r.df[1], 2)) + ')' + NB + '=' + NB + num(r.F, 1) + ', ' + pEq(r.p, r.shown);
  /* the result in words: the interaction first, then the groups and the occasions, the effect size, and where the comparisons are */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each finding with its P; the F tests, the correction, Holm and which SD
     Hedges' g uses are in All the details. The report keeps the full sentence. */
  /* the two main effects, one sentence each, as a paper words them */
  function mainWords(k, alpha, tr, show) {
    const one = (r, name, which) => { const v = { x: lower(name), r: show(r) };
      return r.p < alpha ? tr('There was a significant main effect of {x} ({r}).', v) : tr('There was no significant main effect of {x} ({r}).', v); };
    return one(k.group, k.G) + ' ' + one(k.occ, k.O);
  }
  /* where the groups differed, with the largest adjusted P of the occasions named (no "(table)" placeholder) */
  function whereWords(k, alpha, tr, plain) {
    const sig = k.cons.filter(c => c.pHolm < alpha), at = [...new Set(sig.map(c => c.occasion))], o = lower(k.O);
    const worst = sig.reduce((w, c) => (c.pHolm > w.pHolm ? c : w), sig[0] || {});
    const pp = sig.length ? R.P.main(pEq(worst.pHolm, worst.pHolmShown)) : '', n = k.cons.length;
    const adj = plain ? tr('adjusted') : tr('Holm-adjusted');
    if (!sig.length) return plain ? tr('The groups did not differ significantly at any single occasion.') : tr('The groups did not differ significantly at any single occasion after Holm’s adjustment over all {n} comparisons.', { n });
    return at.length === k.ol.length ? tr('The groups differed at every occasion (largest {adj} {pp}).', { adj, pp: R.P.bound(pp) })
      : tr('The groups differed at {a} of the {b} occasions ({o} {list}; largest {adj} {pp}).', { a: at.length, b: k.ol.length, o, list: at.join(', '), adj, pp: R.P.bound(pp) });
  }
  function say(k, s, alpha, tr, plain) {
    const g = lower(k.G), o = lower(k.O), m = lower(s.measure), clear = k.inter.p < alpha;
    if (plain) {
      const v = { M: m, n: k.ol.length, k: k.gl.length, pp: pEq(k.inter.p, k.inter.shown) };
      const lead = clear ? tr('The change in {M} over the {n} occasions differed between the {k} groups ({pp}).', v) : tr('The change in {M} over the {n} occasions did not differ significantly between the {k} groups ({pp}).', v);
      const mains = mainWords(k, alpha, tr, r => pEq(r.p, r.shown));
      const e = k.v.interaction, size = tr('Partial η² of the interaction{nb}={nb}{e} (95%{nb}CI {lo} to {hi}).', { nb: NB, e: num(e.partialEtaSquared, 2), lo: num(e.ci && e.ci[0], 2), hi: num(e.ci && e.ci[1], 2) });
      const sig = k.cons.filter(c => c.pHolm < alpha), at = [...new Set(sig.map(c => c.occasion))];
      const where = whereWords(k, alpha, tr, true);
      return [R.P.bound([lead, mains, size, where].join(' '))];
    }
    const test = tr('mixed between-within ANOVA with Huynh-Feldt correction, ε{nb}={nb}{e}; {g}{nb}{x}{nb}{o} interaction: {F}', { nb: NB, e: num(k.eps, 2), g, o, x: TIMES, F: fTest(k.inter) });
    const lead = R.sciLine(clear ? tr('The change in {M} over the {n} occasions differed between the {k} groups', { M: m, n: k.ol.length, k: k.gl.length })
      : tr('The change in {M} over the {n} occasions did not differ significantly between the {k} groups', { M: m, n: k.ol.length, k: k.gl.length }), '(' + R.P.main(test) + ')');
    const mains = mainWords(k, alpha, tr, r => R.P.main(fTest(r)));
    const e = k.v.interaction, size = tr('Partial η² of the interaction{nb}={nb}{e} (95%{nb}CI {lo} to {hi}).', { nb: NB, e: num(e.partialEtaSquared, 2), lo: num(e.ci && e.ci[0], 2), hi: num(e.ci && e.ci[1], 2) });
    const sig = k.cons.filter(c => c.pHolm < alpha), at = [...new Set(sig.map(c => c.occasion))];
    const where = whereWords(k, alpha, tr, false);
    /* each comparison's Hedges' g (effect-gaps, 5 Dec 2026, Q190: every result shows its effect size): its SD and its unadjusted CI, said once */
    const gs = k.cons.some(c => c.standardised && Number.isFinite(c.standardised.estimate)) ? [tr('Hedges’ g and the 95% CIs of the differences, which are not adjusted for multiple comparisons, are in the table.')] : [];
    return [lead, mains, size, where, ...gs];
  }
  /* the checks, each with what was found: [label, text] */
  function checks(pr, k, s, alpha, tr) {
    const out = [], ck = pr.checks || [], mt = ck.find(x => x.id === 'sphericity'), sws = ck.filter(x => x.method === 'shapiro_wilk');
    if (mt) out.push([tr('Sphericity'), tr('Mauchly W{nb}={nb}{w}, {p}; Huynh-Feldt correction applied', { nb: NB, w: wVal(mt.value), p: pCheck(mt.p) })]);
    if (k.gg) { const gi = k.gg.rows.find(r => r.term === 'group:occasion'), go = k.gg.rows.find(r => r.term === 'occasion'), same = (gi.p < alpha) === (k.inter.p < alpha) && (go.p < alpha) === (k.occ.p < alpha);
      out.push([tr('Greenhouse-Geisser correction'), R.P.main(tr('ε{nb}={nb}{e}; interaction {pi}, {o} {po}; {c}.', { nb: NB, e: num(k.gg.epsilon, 2), pi: pEq(gi.p, gi.shown), o: lower(k.O), po: pEq(go.p, go.shown),
        c: same ? tr('the conclusions agree with Huynh-Feldt') : tr('the conclusions differ from Huynh-Feldt: read the result with care') }))]); }
    for (const sw of sws) {
      const label = sw.on === 'unit_means' ? tr('Normality of the {one} means (the test between groups)', { one: s.one }) : tr('Normality of the residuals (the tests over the occasions)');
      out.push([label, sw.outcome === 'not_run' ? tr('not run. With {n} {many}, this check cannot reliably tell normal from non-normal data.', { n: k.N, many: s.many })
        : !Number.isFinite(sw.p) ? tr('could not be worked out.')
        : tr('{what} (Shapiro-Wilk W{nb}={nb}{w}, {p}).', { nb: NB, what: sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('not consistent with a normal distribution'), w: num(sw.value, 2), p: pCheck(sw.p) })]);
    }
    return out;
  }
  /* the table of the groups at each occasion: the heads and the rows (two groups: one row per occasion, with their difference) */
  function tableData(k, s, tr) {
    const u = s.u, dd = s.dd, two = k.gl.length === 2, ms = g => tr('{g}: mean (SD) ({u})', { g, u });
    const cellTxt = (g, o) => { const c = k.cell(g, o); return c ? num(c.mean, dd) + ' (' + num(c.sd, dd) + ')' : ''; };
    const diff = c => num(c.estimate, dd) + ' (' + num(c.ci[0], dd) + ' ' + tr('to') + ' ' + num(c.ci[1], dd) + ')';
    /* each comparison's Hedges' g with its 95% CI (effect-gaps, 5 Dec 2026), a column only where the engine gives it */
    const z = c => c.standardised, hasG = k.cons.some(c => z(c) && Number.isFinite(z(c).estimate));
    const gTxt = c => (!z(c) || !Number.isFinite(z(c).estimate) ? '' : Array.isArray(z(c).ci) ? num(z(c).estimate, 2) + ' (' + num(z(c).ci[0], 2) + ' ' + tr('to') + ' ' + num(z(c).ci[1], 2) + ')' : num(z(c).estimate, 2));
    const gH = hasG ? [tr('Hedges’ g, 95% CI')] : [], gC = c => (hasG ? [gTxt(c)] : []);
    if (two) return { heads: [k.O, ...k.gl.map(ms), tr('{b} {minus} {a}, 95% CI ({u})', { b: k.gl[1], a: k.gl[0], minus: MINUS, u: s.du }), ...gH, tr('P (Holm)')],
      rows: k.ol.map(o => { const c = k.cons.find(x => x.occasion === o); return [o, ...k.gl.map(g => cellTxt(g, o)), diff(c), ...gC(c), pVal(c.pHolm, c.pHolmShown)]; }) };
    return { heads: [k.O, ...k.gl.map(ms)], rows: k.ol.map(o => [o, ...k.gl.map(g => cellTxt(g, o))]),
      pairs: { heads: [k.O, tr('Pair'), tr('Difference, 95% CI ({u})', { u: s.du }), ...gH, tr('P (Holm)')], rows: k.cons.map(c => [c.occasion, c.names[0] + ' ' + MINUS + ' ' + c.names[1], diff(c), ...gC(c), pVal(c.pHolm, c.pHolmShown)]) } };
  }
  /* the three tests, the interaction first: [name, the engine's row, its partial eta squared] */
  const terms = k => [[k.G + ' ' + TIMES + ' ' + k.O, k.inter, k.v.interaction], [k.G, k.group, k.v.group], [k.O, k.occ, k.v.occasion]];
  const dfTxt = r => (Number.isInteger(r.df[0]) ? String(r.df[0]) : num(r.df[0], 2)) + ', ' + (Number.isInteger(r.df[1]) ? String(r.df[1]) : num(r.df[1], 2));
  const etaTxt = (e, tr) => num(e.partialEtaSquared, 2) + (e.ci ? ' (' + num(e.ci[0], 2) + ' ' + tr('to') + ' ' + num(e.ci[1], 2) + ')' : '');
  /* as a table, for the report */
  const anovaData = (k, tr) => ({ heads: [tr('Effect'), tr('F (df)'), 'P', tr('Partial η² (95% CI)')], rows: terms(k).map(([name, r, e]) => [name, num(r.F, 2) + ' (' + dfTxt(r) + ')', pVal(r.p, r.shown), etaTxt(e, tr)]) });
  /* as rows of All the details: each test with its uncorrected and Greenhouse-Geisser P where it has them */
  const anovaRows = (k, tr) => terms(k).map(([name, r, e]) => [name, tr('F({df}) = {F}, {p}', { df: dfTxt(r), F: num(r.F, 2), p: pEq(r.p, r.shown) })
    + (r.stratum === 'within' ? '; ' + tr('uncorrected {u}; Greenhouse-Geisser {g}', { u: pEq(r.pUncorrected, ''), g: pEq(r.pGreenhouseGeisser, '') }) : '') + '; ' + tr('partial η² = {e} (95% CI {lo} to {hi})', { e: num(e.partialEtaSquared, 2), lo: num(e.ci && e.ci[0], 2), hi: num(e.ci && e.ci[1], 2) })]);

  /* ---------------- the figure: each group's mean with its 95% CI on each occasion, a line through the means ---------------- */
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const INK = '#1d2b3a', COLOURS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'];
  const W = 480, H = 300, L = 78, Rt = 460, T = 44, Bm = 236, f1 = v => v.toFixed(1);
  function mark(shape, x, y, c, r) {
    const st = 'fill="' + c + '" stroke="#fff" stroke-width="1.4"';
    if (shape === 0) return '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + r + '" ' + st + '/>';
    if (shape === 1) return '<rect x="' + f1(x - r) + '" y="' + f1(y - r) + '" width="' + 2 * r + '" height="' + 2 * r + '" ' + st + '/>';
    if (shape === 2) return '<polygon points="' + f1(x) + ',' + f1(y - r * 1.2) + ' ' + f1(x + r * 1.1) + ',' + f1(y + r * 0.9) + ' ' + f1(x - r * 1.1) + ',' + f1(y + r * 0.9) + '" ' + st + '/>';
    return '<polygon points="' + f1(x) + ',' + f1(y - r * 1.25) + ' ' + f1(x + r * 1.25) + ',' + f1(y) + ' ' + f1(x) + ',' + f1(y + r * 1.25) + ' ' + f1(x - r * 1.25) + ',' + f1(y) + '" ' + st + '/>';
  }
  function plot(k, yTitle) {
    const vals = []; for (const g of k.gl) for (const o of k.ol) { const c = k.cell(g, o); if (c) vals.push(c.mean, c.ci[0], c.ci[1]); }
    const fin = vals.filter(Number.isFinite); if (!fin.length) return '';
    const lo = Math.min(0, ...fin), hi = Math.max(...fin), span = (hi - lo) * 1.08 || 1, raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 5 ? 5 : 10) * mag;
    const y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil((lo + span) / step - 1e-9) * step, dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
    const yv = v => Bm - (v - y0) / (y1 - y0) * (Bm - T);
    let s = '';
    for (let v = y0; v <= y1 + step / 1e6; v += step) s += '<line x1="' + (L - 6) + '" x2="' + L + '" y1="' + f1(yv(v)) + '" y2="' + f1(yv(v)) + '" stroke="' + INK + '" stroke-width="1.5"/><text x="' + (L - 10) + '" y="' + f1(yv(v) + 6) + '" text-anchor="end" font-size="17" fill="' + INK + '">' + v.toFixed(dec) + '</text>';
    s += '<line x1="' + L + '" y1="' + (T - 6) + '" x2="' + L + '" y2="' + Bm + '" stroke="' + INK + '" stroke-width="1.5"/><line x1="' + L + '" y1="' + Bm + '" x2="' + Rt + '" y2="' + Bm + '" stroke="' + INK + '" stroke-width="1.5"/>';
    s += '<text transform="translate(18 ' + (T + Bm) / 2 + ') rotate(-90)" text-anchor="middle" font-size="17" fill="' + INK + '">' + esc(yTitle) + '</text>';
    const no = k.ol.length, ng = k.gl.length, slot = (Rt - L) / no, xs = k.ol.map((_, i) => L + slot * (i + 0.5)), gap = Math.min(9, slot * 0.5 / Math.max(ng - 1, 1));
    k.ol.forEach((o, i) => { s += '<line x1="' + f1(xs[i]) + '" x2="' + f1(xs[i]) + '" y1="' + Bm + '" y2="' + (Bm + 6) + '" stroke="' + INK + '" stroke-width="1.5"/><text x="' + f1(xs[i]) + '" y="' + (Bm + 25) + '" text-anchor="middle" font-size="' + (no > 7 ? 14 : 17) + '" fill="' + INK + '">' + esc(o) + '</text>'; });
    s += '<text x="' + (L + Rt) / 2 + '" y="' + (Bm + 52) + '" text-anchor="middle" font-size="17" fill="' + INK + '">' + esc(k.O) + '</text>';
    k.gl.forEach((g, j) => {
      const col = COLOURS[j % COLOURS.length], off = (j - (ng - 1) / 2) * gap, pts = [];
      k.ol.forEach((o, i) => { const c = k.cell(g, o); if (c && Number.isFinite(c.mean)) pts.push([xs[i] + off, c]); });
      if (pts.length > 1) s += '<polyline points="' + pts.map(q => f1(q[0]) + ',' + f1(yv(q[1].mean))).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.5"/>';
      for (const [x, c] of pts) {
        if (Number.isFinite(c.ci[0]) && Number.isFinite(c.ci[1])) s += '<path d="M' + f1(x - 5) + ' ' + f1(yv(c.ci[0])) + 'H' + f1(x + 5) + 'M' + f1(x) + ' ' + f1(yv(c.ci[0])) + 'V' + f1(yv(c.ci[1])) + 'M' + f1(x - 5) + ' ' + f1(yv(c.ci[1])) + 'H' + f1(x + 5) + '" stroke="' + col + '" stroke-width="2" fill="none"/>';
        s += mark(j % 4, x, yv(c.mean), col, 6);
      }
    });
    let lx = L + 16;
    k.gl.forEach((g, j) => { s += mark(j % 4, lx, 16, COLOURS[j % COLOURS.length], 6) + '<text x="' + (lx + 14) + '" y="22" font-size="17" fill="' + INK + '">' + esc(g) + '</text>'; lx += 40 + String(g).length * 9.5; });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(yTitle) + '">' + s + '</svg>';
  }
  const nWords = (k, many, tr) => { const lo = Math.min(...k.ns), hi = Math.max(...k.ns); return lo === hi ? tr('n = {n} {many} per group', { n: lo, many }) : tr('n = {lo} to {hi} {many} per group', { lo, hi, many }); };
  const caption = (k, yTitle, s, tr) => tr('{y} by {o} and {g} ({n}). Marks are means, joined by a line for each group; bars are the 95% CI of each mean. Every {one} was measured on each occasion.', { y: yTitle, o: lower(k.O), g: lower(k.G), n: nWords(k, s.many, tr), one: s.one });

  /* ---------------- the Result page ---------------- */
  const pageFacts = (p, kit) => {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, a = p.plan.answers, sj = PL().subj(a);
    const s = { measure: D.measure, groupCol: D.groupCol, occasionCol: '', one: sj.one, many: sj.many, u: D.unitShort, du: PL().diffUnit(D.unit), dd: places(D.decimals) };
    return { s, k: facts(R0.primary.result, D.groups, s, tr), alpha: (R0.planned && R0.planned.alpha) || R0.primary.result.test.alpha || 0.05 };
  };
  const tableNode = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.heads.map(x => el('th', { text: x })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map(v => el('td', { text: v }))))));
  function view(p, kit) {
    const { el, tr } = kit, R0 = p.result, pr = R0.primary.result, { s, k, alpha } = pageFacts(p, kit), t = tableData(k, s, tr);
    const words = say(k, s, alpha, tr, true);
    if (t.pairs) words.push(tr('Each pair of groups at each occasion is in All the details.'));
    const list = checks(pr, k, s, alpha, tr);
    if (R0.handover && R0.handover.unit && R0.handover.unit.averaged) list.push([tr('Several readings'), tr('several readings of one {one} on one occasion were averaged to one value.', { one: s.one })]);
    const yTitle = s.measure + (s.u ? ' (' + s.u + ')' : ''), svg = plot(k, yTitle);
    const figure = !svg ? el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }))
      : el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(k, yTitle, s, tr)), kit.editLink());
    return { words: [words.join(' ')], table: el('div', {}, tableNode(el, t), el('h3', { text: tr('Checks') }), ...list.map(([h, x]) => el('p', {}, el('b', { text: h + ':' }), ' ' + x))), figure };
  }

  /* ---------------- All the details ---------------- */
  function details(p, kit) {
    const { el, tr, kv } = kit, R0 = p.result, pr = R0.primary.result, { s, k } = pageFacts(p, kit), t = tableData(k, s, tr), dd = s.dd;
    const desc = { heads: [k.G, k.O, 'n', tr('Mean ({u})', { u: s.u }), tr('SD ({u})', { u: s.u }), tr('95% CI of mean ({u})', { u: s.u })].map(R.noEmpty),
      rows: k.gl.flatMap(g => k.ol.map(o => { const c = k.cell(g, o); return [g, o, String(c.n), num(c.mean, dd), num(c.sd, dd), num(c.ci[0], dd) + ' ' + tr('to') + ' ' + num(c.ci[1], dd)]; })) };
    const data = [el('h3', { text: tr('Descriptives') }), tableNode(el, desc)];
    const mt = (pr.checks || []).find(x => x.id === 'sphericity'), left = R0.handover && R0.handover.unit && R0.handover.unit.leftMissing;
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), planWords('mixedanova', {}, tr)],
        [tr('Sums of squares'), tr('Type III; the group tested between the {many}, the occasion and the interaction within them', { many: s.many })],
        [tr('Huynh-Feldt ε (at most 1)'), num(k.eps, 3)], k.gg ? [tr('Greenhouse-Geisser ε'), num(k.gg.epsilon, 3)] : null,
        mt && Number.isFinite(mt.p) ? [tr('Mauchly'), tr('Sphericity: W = {w}, {p}', { w: wVal(mt.value), p: pCheck(mt.p) })] : null,
        [tr('Left out'), left ? tr('{n} without a value on every occasion', { n: left }) : tr('None for a missing value')],
        R0.planned ? [tr('Significance level'), String(R0.planned.alpha)] : null]),
      el('h3', { text: tr('Estimate') }), kv(anovaRows(k, tr)),
      el('p', { class: 'note', text: tr('The degrees of freedom and P of the tests over the occasions are Huynh-Feldt corrected. The 95% CI of partial η² inverts the noncentral F: for the groups converted as λ/(λ + N); for the tests over the occasions on the Greenhouse-Geisser degrees of freedom, so approximate.') })];
    if (t.pairs) test.push(el('h3', { text: tr('The groups at each occasion') }), tableNode(el, t.pairs));
    test.push(el('p', { class: 'note', text: tr('Each comparison of groups uses the spread of that occasion alone, pooled over the groups (t with {d} degrees of freedom); P is Holm-adjusted over all {n} comparisons, the intervals are not adjusted.', { d: k.cons[0].df, n: k.cons.length }) }));
    return { data, test, analysed: tr('{r} readings of {n} {many}', { r: pr.counts.readings, n: k.N, many: s.many }) };
  }

  /* ---------------- the report (report-writer.js, report-page.js; families/registry.js reportDoc) ---------------- */
  const italicP = s => s.split(/(\bP)(?=[ \u00a0][=<])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  /* the facts from the writer's context c (the report's own results) */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, dd = places(m.decimals);
    const s = { measure: m.name, groupCol: '', occasionCol: '', one: c.one, many: c.many, u: m.unit || '', du: m.unit === '%' ? kit.tr('percentage points') : m.unit || '', dd };
    return { s, pr, k: facts(pr, r.input.groups, s, kit.tr), alpha: c.alpha, yTitle: m.unit ? kit.tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name };
  }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableData(x.k, x.s, tr), a = anovaData(x.k, tr);
      return { tables: [{ columns: t.heads, rows: t.rows }, { columns: a.heads, rows: a.rows }].concat(t.pairs ? [{ columns: t.pairs.heads, rows: t.pairs.rows }] : []),
        paragraphs: [italicP(say(x.k, x.s, x.alpha, tr).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    figure: (c, kit) => { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: caption(x.k, x.yTitle, x.s, kit.tr) }; },
    testRow: (c, { tr }) => tr('Mixed between-within ANOVA (Type III sums of squares): the {f} is tested between the {many}, the occasion and the {f} by occasion interaction within them, with the Huynh-Feldt correction always applied. Then the groups are compared at each occasion, with Holm’s adjustment over all the comparisons. Each {one} was measured on every occasion, so it is compared with itself over time',
      { f: c.fOne, one: c.one, many: c.many }),
    /* Methods: the units, the groups and the occasions; the readings used (a row of the datasheet is a reading, not a unit) */
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), pl = c.plan, who = c.who;
      const v = { n: c.total, who, latin: pl.latin ? kit.I(pl.latin) : '', per: kit.range(c.ns), k: c.k, groups: kit.list(c.groups), t: x.k.ol.length, o: lower(x.k.O), list: x.k.ol.join(', ') };
      return kit.rich(pl.latin ? '{n} {who} ({latin}) were studied, {per} in each of {k} groups ({groups}), each measured on {t} occasions ({o} {list}).' : '{n} {who} were studied, {per} in each of {k} groups ({groups}), each measured on {t} occasions ({o} {list}).', v);
    },
    usedSentence(c, kit) {
      const x = ofReport(c, kit), r = kit.R(c, c.measures[0]), left = r.unit && r.unit.leftMissing;
      return left ? kit.tr('{r} readings of {n} {many} were used; {m} without a value on every occasion left out whole (supplementary information).', { r: x.pr.counts.readings, n: x.k.N, many: c.many, m: left })
        : kit.tr('All {r} readings of the {n} {many} were used.', { r: x.pr.counts.readings, n: x.k.N, many: c.many });
    },
    tableTitle: (c, kit, { rows, what }) => kit.tr('The {n} readings of the {many}: {what}.', { n: rows, many: c.many, what }),
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone and measured on every occasion; the {one} is the unit, and its readings are analysed together, not as separate {many}', { one: c.one, kept: c.kept, many: c.many })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent unit measured on every occasion; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
        ...checks(x.pr, x.k, x.s, x.alpha, tr).map(([h, t]) => row(h, t.replace(/^[a-z]/, ch => ch.toUpperCase()).replace(/\.$/, ''))),
        row(tr('Several comparisons'), tr('The groups are compared at each of {n} occasions ({m} comparisons), so a small P can arise by chance. Holm’s adjustment was applied over all of them; the 95% CIs of the differences are not adjusted', { n: x.k.ol.length, m: x.k.cons.length }))];
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), v = x.k.v, e = q => num(q.partialEtaSquared, 2) + (q.ci ? ' (95% CI ' + num(q.ci[0], 2) + ' ' + tr('to') + ' ' + num(q.ci[1], 2) + ')' : '');
      return [row(tr('Partial eta squared'), tr('Interaction {i}; {f} {g}; occasion {o}. The share of the variation that goes with each effect, once the other effects and the {many} are allowed for. The intervals for the interaction and the occasion are approximate (Greenhouse-Geisser degrees of freedom)', { i: e(v.interaction), f: c.fOne, g: e(v.group), o: e(v.occasion), many: c.many })),
        row(tr('Differences'), x.k.cons.some(q => q.standardised && Number.isFinite(q.standardised.estimate))
          ? tr('The difference between the groups at each occasion and its Hedges’ g, each with its 95% CI, are in the Results tables. Hedges’ g is the difference over the SD of that occasion pooled over the groups, with a small-sample correction; its interval inverts the noncentral t and, like that of the difference, is for that comparison alone (not adjusted)')
          : tr('The difference between the groups at each occasion, with its 95% CI, is in the first table of the Results'))];
    },
    /* Figure 1 for the screen, A4 and Word: the inputs of report-page.js compute ({ plan, results, test }) */
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, reason: tr('The figure code is not in this page.') };
      const k = facts(pr, r.input.groups, { groupCol: '', occasionCol: '' }, tr), svg = plot(k, m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name);
      const w = Math.min(pageW, 120), h = Math.round(w * H / W * 10) / 10;
      return svg ? { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } } : { ok: false, reason: tr('no values') };
    },
  };

  R.register({ id: 'mixed', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, planCount, plannedAs, perUnit, input, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);

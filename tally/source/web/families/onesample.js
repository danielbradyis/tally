// The one-sample family (job fam-2, 29 Nov 2026): the one-sample t-test, the one-sample t-test on log values and the Wilcoxon
// signed-rank test against a value, for one column of values held against a reference value set before the data (the question
// flow's n_fixed, "Is there a fixed value you will hold {measure} against?", kept by qflow.js as choice.fixed and given to the
// engine by the hand-over as options.value). Input kind 'one': the hand-over gives { name, values }, a unit with no value left
// out and counted. No extra checks and no power, as the paired family. Numbers come only from the engine (A.onesample,
// A.logonesample, A.wilcoxon1). The figure: the dots with their mean and 95% CI (the median and its quartiles for the rank test,
// as the paired family) and a dashed line at the reference value. The contract: families/registry.js.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const IV = R.interval;   /* the Hodges-Lehmann interval's true level (registry.js interval) */
  const NB = '\u00a0';
  const TESTS = {
    onesample: { input: { kind: 'one' }, extra: [], report: true },
    logonesample: { input: { kind: 'one' }, extra: [], report: true },
    wilcoxon1: { input: { kind: 'one' }, extra: [], report: true },
  };
  const NAMES = { onesample: 'One-sample t-test', logonesample: 'One-sample t-test on log values', wilcoxon1: 'Wilcoxon signed-rank test against a value' };
  /* the names the question flow's chooser gives a test it runs exactly as chosen (tools/session-tester/observed.js, route 'fixed') */
  const CHOSEN = { onesample: ['the one-sample t test against the fixed value'], wilcoxon1: ['the Wilcoxon signed-rank test against the fixed value'], logonesample: [] };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRank = T => T === 'wilcoxon1';

  /* ---------------- the engine ---------------- */
  /* the planned test only: no extra checks, no power, no means (the engine's result holds the mean, SD and median) */
  async function runs(A, id, input, options, unit, call) {
    return { primary: await call(A, id, input, options), robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_one_sample_tests' }, means: [] };
  }
  /* input: the hand-over's one column, { name, values } */
  const fits = (id, input) => (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.values) ? 'test_not_in_adapter' : null);
  /* what the adapter's result keeps of the hand-over's input: the one column as the only group, and its empty cells */
  const input = b => ({ groups: [b.input], missing: b.missing || [{ name: b.input.name, count: 0 }] });
  /* the plan (plan.js): one column against the value the questions set, nothing added to the test; on log values the value is above zero */
  const plans = c => fin(c.fixed) && (c.id !== 'logonesample' || c.fixed > 0) && !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks)
    && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn;
  const named = id => (CHOSEN[id] || []).slice();
  const planWords = (id, o, tr) => (id === 'onesample' ? tr('One-sample t-test against the reference value, two-sided') : id === 'logonesample' ? tr('One-sample t-test on log values against the reference value, two-sided')
    : id === 'wilcoxon1' ? tr('Wilcoxon signed-rank test against the reference value, two-sided') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const perUnit = () => 1;
  /* the engine's own record is the plan's: its level, two-sided, and the column held against a fixed value */
  const plannedAs = (an, pr) => !!pr.test && pr.test.alpha === an.alpha && pr.test.sided === 'two' && !!pr.effect && Array.isArray(pr.effect.of) && pr.effect.of[1] === 'fixed_value' && fin(pr.effect.fixedValue);

  /* ---------------- the datasheet: one measurement column ---------------- */
  const norm = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');   /* as the hand-over names the column (handover.js norm) */
  function gather({ t, X, a, labels }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named0 = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named0 ? { measure: named0 } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const v = cell(y, r), mk0 = X.mark(t, r, y) || (id >= 0 ? X.mark(t, r, id) : null);
      if (!v && !mk0 && !(id >= 0 && cell(id, r))) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === y || (id >= 0 && q.col === id)));
      const mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const head = X.header(t, y), ch = a.flow && a.flow.choice;
    const others = named0 && norm(t.cols[y].name) === norm(named0) ? [] : (w.measures || []).filter(j => j !== y).map(j => t.cols[j].name);
    return { sheet: { cols, labels }, rows, order: [norm(t.cols[y].name)], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: decimalsOf(X, t, y), others, holder: '', fixed: ch && fin(ch.fixed) ? ch.fixed : null };
  }
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* the pages before the run: the card, the data and the conditions of the chosen test */
  function screen(d, an, { tr, trn, PL }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const ids = live.map(r => r.id), s = PL().subj({}), u = d.unitShort ? (d.unitShort === '%' ? '%' : NB + d.unitShort) : '';
    return { card: tr('Compare with a reference value'), title: tr('Compare with a reference value'),
      heads: [tr('Column'), tr('Values'), tr('Reference value'), tr('Left out or died')],
      cells: [d.measureCol, String(live.length), fin(d.fixed) ? String(d.fixed) + u : tr('Not set'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[new Set(ids).size === ids.length, tr('One value per {one}', { one: s.one })], [live.length >= 2, tr('At least two values')], [live.every(r => NUMERIC.test(r.value)), tr('Numeric values')],
        [fin(d.fixed) && (!an || an.id !== 'logonesample' || d.fixed > 0), fin(d.fixed) ? tr('Reference value set in your plan') : tr('No reference value in your plan')]] };
  }

  /* ---------------- the Result page ---------------- */
  /* what the Result page and All the details both read */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test, u = D.unitShort;
    return { Rs, D, pr, T, log: T === 'logonesample', rank: isRank(T), dd: Math.min(decimalsCap(D), Math.max(1, D.decimals || 0)), alpha: (Rs.planned && Rs.planned.alpha) || pr.test.alpha || 0.05,
      ut: u ? (u === '%' ? '%' : NB + u) : '', u, v: pr.effect.fixedValue, n: pr.groups[0].n };
  }
  /* the direction against the reference value: a rank test's from V against its middle value (n (n + 1) / 4 of the values that differ
     from it), as the paired family; the t-tests' from the estimate (a ratio against 1) */
  function way(T, res) {
    if (isRank(T)) { const t = res.test, n = t && t.n; return t && fin(t.value) && Number.isInteger(n) ? t.value - n * (n + 1) / 4 : NaN; }
    return res.effect && fin(res.effect.estimate) ? res.effect.estimate - (T === 'logonesample' ? 1 : 0) : NaN;
  }
  /* P as the other families write it (registry.js P): "P = 0.032", below the floor "P < 1 × 10⁻¹⁵" */
  const pEq = t => R.P.bound('P' + NB + '=' + NB + R.P.text(t.p, t.shown, t.belowFloor));
  const noEmpty = R.noEmpty;
  const sides = (tr, t) => (t.method === 'exact' ? tr('two-sided exact') : tr('two-sided'));
  const num = v => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const swP = p => (p < 0.001 ? 'P' + NB + '<' + NB + '0.001' : 'P' + NB + '=' + NB + p.toFixed(2));
  const small = v => String(Number(v.toPrecision(2)));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  /* the lead of the sentence, the same on the page and in the report */
  function lead(tr, name, T, pr, alpha, ref) {
    const w = way(T, pr), sig = pr.test.p < alpha, v = { m: name, ref };
    return sig && w > 0 ? tr('{m} was higher than the reference value of {ref}', v) : sig && w < 0 ? tr('{m} was lower than the reference value of {ref}', v)
      : sig ? tr('{m} differed from the reference value of {ref}', v) : tr('{m} did not differ significantly from the reference value of {ref}', v);
  }
  /* the estimate in words (the page's f or the report's fixed formats a number) */
  function estimate(tr, T, pr, fmt, dd, ut, ref) {
    const e = pr.effect, g = pr.groups[0], e95 = IV.ci95(e), log = T === 'logonesample';
    const ci = e95 ? { lo: fmt(e95[0], log ? 2 : dd), hi: fmt(e95[1], log ? 2 : dd) + (log ? '' : ut) } : null;
    if (isRank(T)) { const v = { ref, d: fmt(e.estimate, dd) + ut };
      return ci ? tr('median shift from {ref}, Hodges-Lehmann estimate: {d}, 95% CI {lo} to {hi}', { ...v, ...ci }) : tr('median shift from {ref}, Hodges-Lehmann estimate: {d}', v); }
    if (log) return tr('geometric mean {g}, ratio to {ref}: {r}, 95% CI {lo} to {hi}', { g: fmt(g.geometricMean, dd) + ut, ref, r: fmt(e.estimate, 2), ...(ci || { lo: '', hi: '' }) });
    return tr('mean {m}, mean difference from {ref}: {d}, 95% CI {lo} to {hi}', { m: fmt(g.mean, dd) + ut, ref, d: fmt(e.estimate, dd) + ut, ...(ci || { lo: '', hi: '' }) });
  }
  function view(p, kit) {
    const { el, tr } = kit, f = (v, d) => kit.f(v, d).replace('-', '−'), X = read(p, kit), { D, pr, T, log, rank, dd, alpha, ut } = X, t = pr.test, ref = String(X.v) + ut;
    /* plain words (job plain-words, 6 Dec 2026): the finding, then the estimate with its interval and P; the test, V or t, the
       Hodges-Lehmann estimator and Hedges' g are in All the details, the mean in the table */
    const e = pr.effect, e95 = IV.ci95(e), ci = e95 ? { lo: f(e95[0], log ? 2 : dd), hi: f(e95[1], log ? 2 : dd) + (log ? '' : ut) } : null, v = { ref, pp: pEq(t), ...(ci || {}) };
    const inner = rank ? (ci ? tr('(typical difference from {ref}, Hodges-Lehmann estimate: {d}, 95% CI {lo} to {hi}; {pp})', { ...v, d: f(e.estimate, dd) + ut }) : tr('(typical difference from {ref}, Hodges-Lehmann estimate: {d}; {pp})', { ...v, d: f(e.estimate, dd) + ut }))
      : log ? (ci ? tr('(ratio to {ref}: {d}, 95% CI {lo} to {hi}; {pp})', { ...v, d: f(e.estimate, 2) }) : tr('(ratio to {ref}: {d}; {pp})', { ...v, d: f(e.estimate, 2) }))
        : (ci ? tr('(mean difference from {ref}: {d}, 95% CI {lo} to {hi}; {pp})', { ...v, d: f(e.estimate, dd) + ut }) : tr('(mean difference from {ref}: {d}; {pp})', { ...v, d: f(e.estimate, dd) + ut }));
    const words = [R.sciLine(lead(tr, cap(D.measure), T, pr, alpha, ref), inner)];
    const heads = (rank ? [R.medHead(X.u, tr)] : log ? [tr('Geometric mean ({u})', { u: X.u })] : [tr('Mean ({u})', { u: X.u }), tr('SD ({u})', { u: X.u })]).map(noEmpty);
    const g = pr.groups[0], cells = rank ? [R.medCell(g.median, ((D.groups || [])[0] || {}).values, v => f(v, dd), tr)] : (log ? [g.geometricMean] : [g.mean, g.sd]).map(v => f(v, dd));
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Measurement'), 'n', ...heads].map(x => el('th', { text: x })))),
      el('tbody', {}, el('tr', {}, el('td', { text: D.measure }), el('td', { text: String(g.n) }), ...cells.map(v => el('td', { text: v })))));
    const lines = checks(X, kit, ref);
    return { words, table: el('div', {}, table, lines.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, lines.length ? el('ul', { class: 'chk' }, lines) : null), figure: drawn(kit, X, p) };
  }
  /* the checks, one line each, the conclusion first: a t-test's normality of the values; the rank test's smallest possible P and ties */
  function checks(X, kit, ref) {
    const { el, tr } = kit, { pr, rank, log, alpha } = X, ck = pr.checks || [], out = [], b = t => el('b', { text: t });
    if (!rank) {
      const sw = ck.find(c => c.method === 'shapiro_wilk'), name = log ? tr('Normality of the log values:') : tr('Normality of the values:');
      if (!sw) return out;
      if (sw.outcome === 'not_run') out.push(el('li', {}, b(name), ' ' + tr('not checked: {needs} or more values are needed to judge it, and there are {n}.', { needs: sw.needs, n: sw.n })));
      else if (sw.outcome === 'not_computable' || !fin(sw.value)) out.push(el('li', {}, b(name), ' ' + tr('could not be checked.')));
      else out.push(el('li', {}, b(name), ' ' + (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp}).', { w: sw.value.toFixed(2), pp: swP(sw.p) })
        : tr('not consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp}).', { w: sw.value.toFixed(2), pp: swP(sw.p) }))));
      return out;
    }
    const sm = ck.find(c => c.id === 'smallest_possible_p'), ties = ck.find(c => c.id === 'ties_or_zeros'), n = pr.test.n;
    if (sm) { const v = { p: small(sm.value), n, alpha, ref };
      out.push(el('li', {}, b(tr('Smallest possible P:')), ' ' + (sm.outcome === 'can_reach_alpha' ? tr('{p} with {n} values that differ from {ref}, so P below {alpha} could be reached.', v) : tr('{p} with {n} values that differ from {ref}, so P below {alpha} cannot be reached.', v)))); }
    if (ties) out.push(el('li', {}, b(tr('Ties or values equal to the reference value:')), ' ' + (ties.outcome === 'present' ? (ties.note ? tr('present, so the 95% CI is approximate.') : tr('present.')) : tr('none.'))));
    return out;
  }
  /* the figure description, the same on the page and in the report: the dots, the mean and its 95% CI (the median and its quartiles for the rank test), the reference value as a dashed line */
  /* the one column's name is the y title already: no name under its dots */
  const unnamed = g => ({ name: '', values: g.values });
  const figureOf = (rank, at, tr) => ({ graph: 'dots', key: { show: false }, comparisons: 'none', points: { spread: 'jitter' }, titles: { x: null },
    refs: { value: { on: true, at, label: tr('Reference value'), style: 'dashed' } }, ...(rank ? { average: 'median' } : {}) });
  function drawn(kit, X, p) {
    const { el, tr, PL } = kit, F = kit.root.TallyFigures, { D } = X;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const yTitle = D.measure + (D.unitShort ? ' (' + D.unitShort + ')' : '');
    const r = F.make(figureOf(X.rank, X.v, tr), { groups: D.groups.map(unnamed), yTitle });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const s = PL().subj(p.plan.answers);
    const legend = tr('{y} of each {one} (n = {n} {many}). Each dot is one {one}. Bracket: {mid} and {bar}. Dashed line: the reference value, {ref}.',
      { y: yTitle, one: s.one, many: s.many, n: X.n, mid: X.rank ? tr('median') : tr('mean'), bar: X.rank ? tr('quartiles') : tr('95% CI'), ref: String(X.v) + X.ut });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
  }

  /* ---------------- All the details ---------------- */
  /* D1 (families-r, 29 Nov 2026), as the paired family: the Hodges-Lehmann interval is exact or a normal approximation, as the engine's method says */
  const hlHow = (e, tr) => (/exact$/.test(String(e.method || '')) ? tr('Exact (achieved level {x}%)', { x: IV.level(e) }) : tr('Normal approximation'));
  function details(p, kit) {
    const { el, tr, f, kv } = kit, X = read(p, kit), { D, pr, T, log, rank, dd, u, v } = X, t = pr.test, e = pr.effect, g = pr.groups[0];
    const ciT = (c, d) => f(c[0], d) + ' ' + tr('to') + ' ' + f(c[1], d);
    /* the 95% CI of the mean (of the geometric mean on log values) is the engine's interval of the difference (ratio) moved back by the reference value */
    const mci = !rank && Array.isArray(e.ci) ? (log ? e.ci.map(x => x * v) : e.ci.map(x => x + v)) : null;
    const heads = (rank ? [tr('Median ({u})', { u })] : log ? [tr('Geometric mean ({u})', { u }), tr('95% CI of geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u }), tr('95% CI of mean ({u})', { u })]).map(noEmpty);
    const cells = rank ? [f(g.median, dd)] : log ? [f(g.geometricMean, dd), mci ? ciT(mci, dd) : ''] : [f(g.mean, dd), f(g.sd, dd), mci ? ciT(mci, dd) : ''];
    const data = [el('h3', { text: tr('Descriptives') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Measurement'), 'n', ...heads].map(x => el('th', { text: x })))),
        el('tbody', {}, el('tr', {}, el('td', { text: D.measure }), el('td', { text: String(g.n) }), ...cells.map(x => el('td', { text: x })))))];
    const stat = rank ? 'V = ' + num(t.value) : 't(' + t.df + ') = ' + f(t.value, 2);
    const lab = rank ? noEmpty(tr('Median shift from {v} ({u})', { v, u })) : log ? tr('Ratio to {v}', { v }) : noEmpty(tr('Difference from {v} ({u})', { v, u }));
    const reach = tr('{n} values', { n: t.n });
    const est = [[lab, IV.short(e) ? f(e.estimate, dd) + ', ' + IV.words(e, x => f(x, dd), reach, tr) : Array.isArray(e.ci) ? f(e.estimate, log ? 2 : dd) + ', 95% CI ' + ciT(e.ci, log ? 2 : dd) : f(e.estimate, dd)]];
    if (rank) est.push([tr('Estimator'), tr('Hodges-Lehmann estimate (a pseudo-median)')]);
    if (rank && Array.isArray(e.ci)) est.push([tr('Interval method'), hlHow(e, tr)]);
    if (rank) est.push([tr('Values equal to the reference value'), t.zeros ? tr('{n}, left out of the ranks', { n: t.zeros }) : tr('None')]);
    const sd = pr.standardised;
    if (!rank && sd && fin(sd.estimate)) est.push([tr('Hedges’ g'), sd.ci ? f(sd.estimate, 2) + ', 95% CI ' + ciT(sd.ci, 2) : f(sd.estimate, 2)]);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), planWords(T, {}, tr)], [tr('Reference value'), String(v) + X.ut], [tr('Statistic'), stat], [tr('P value'), R.P.text(t.p, t.shown, t.belowFloor)],
        rank ? [tr('Method'), t.method === 'exact' ? tr('Exact') : tr('Normal approximation')] : null, X.Rs.planned ? [tr('Significance level'), String(X.Rs.planned.alpha)] : null]),
      el('h3', { text: tr('Estimate') }), kv(est)];
    return { data, test };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  /* the facts of the report's own result c: the column, its result, the values used and the units left out for a missing value */
  function ofReport(c) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok) return null;
    const u = m.unit && m.unit !== '%' ? NB + m.unit : m.unit || '';
    return { m, r, pr, T: r.primary.test, n: pr.groups[0].n, left: r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0, v: pr.effect.fixedValue, u, ref: String(pr.effect.fixedValue) + u };
  }
  /* P as the report writes it (the writer's fmtP and bound; an engine bound wins) */
  const pRep = (t, kit) => (t && t.pBound === 'below_0_001' ? ['< 0.001'] : [(kit.fmtR ? kit.fmtR(t) : kit.fmtP(t && t.p))]);
  const testLong = (id, tr) => (id === 'wilcoxon1' ? tr('Wilcoxon signed-rank test against a value') : id === 'logonesample' ? tr('One-sample t-test on log values') : tr('One-sample t-test'));
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: isRank(tid), control: '', testThe: tid === 'wilcoxon1' ? tr('the Wilcoxon signed-rank test') : tr('the one-sample t-test'), testName: testLong(tid, tr),
      units: prim && prim.groups && prim.groups[0] && Number.isInteger(prim.groups[0].n) ? prim.groups[0].n : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr }) {
      return c.test === 'wilcoxon1' ? tr('Wilcoxon signed-rank test against the reference value, two-sided. It ranks the sizes of the differences from the reference value instead of using the values; values equal to it are left out')
        : c.test === 'logonesample' ? tr('One-sample t-test on log values against the reference value, two-sided. It tests whether the geometric mean equals the reference value, as a ratio')
        : tr('One-sample t-test against the reference value, two-sided. It tests whether the mean equals the reference value');
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: T => ({ rank: T.id === 'wilcoxon1', median: T.id === 'wilcoxon1', welchPairs: false }),
    /* "How the test was chosen": the question and the unit, for one column against a value */
    how(c, { tr }) {
      const x = ofReport(c); if (!x) return null;
      const before = !!(c.sealed && !(c.sealed.dataEntered));
      return { question: tr(before ? 'Whether {m} in the {many} differs from the reference value of {ref}, set before the data' : 'Whether {m} in the {many} differs from the reference value of {ref}', { m: c.measures[0].inText || c.measures[0].name.charAt(0).toLowerCase() + c.measures[0].name.slice(1), many: c.many, ref: x.ref }),
        unit: [tr('Measurement and unit'), tr('{m}, measured once on each of {n} {many}.', { m: x.m.name, n: x.n, many: c.many }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* the rows of "Assumption checks and what was found" (the missing-values row follows) */
    checkRows(c, { tr, rich, bound, P, fixed, fmtP, row }) {
      const x = ofReport(c), rows = [row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }))];
      if (!x) return rows;
      const ck = x.pr.checks || [];
      if (x.T === 'wilcoxon1') {
        rows.push(row(tr('Shape of the data'), tr('The Wilcoxon signed-rank test ranks the sizes of the differences from the reference value, so it does not assume a normal shape. It does assume that the values lie about evenly above and below their middle')));
        const k = ck.find(q => q.id === 'smallest_possible_p'), z = ck.find(q => q.id === 'ties_or_zeros');
        rows.push(row(tr('Smallest possible P'), k ? tr('{p} with {n} values that differ from {ref}; {what}', { p: small(k.value), n: x.pr.test.n, ref: x.ref, what: k.outcome === 'can_reach_alpha' ? tr('P below {a} could be reached', { a: c.alpha }) : tr('P below {a} cannot be reached', { a: c.alpha }) }) : tr('not known')));
        rows.push(row(tr('Ties'), !z ? tr('not known') : z.outcome !== 'present' ? tr('No tied values and no value equal to the reference value')
          : tr('{ties}{zeros}', { ties: z.note ? tr('Tied values are present, so the 95% CI is approximate') : tr('Tied values or values equal to the reference value are present'), zeros: x.pr.test.zeros ? tr('; {n} equal to the reference value, left out of the ranks', { n: x.pr.test.zeros }) : '' })));
      } else {
        const k = ck.find(q => q.method === 'shapiro_wilk'), on = x.T === 'logonesample' ? tr('the log values') : tr('the values');
        rows.push(row(tr('Normality'), !k ? tr('Shapiro-Wilk on {on}: not known. Until it is run, the report does not say they are normal', { on })
          : k.outcome === 'not_run' ? tr('Shapiro-Wilk on {on}: not run. {needs} or more values are needed to judge the shape, and there are {n}', { on, needs: k.needs, n: k.n })
          : !fin(k.value) ? tr('Shapiro-Wilk on {on}: not run. With {n} values this check cannot tell a normal shape from another', { on, n: x.n })
          : bound(rich('Shapiro-Wilk on {on}: W = {w}, {P} = {p}. {meaning}', { on, w: fixed(k.value, 2), P, p: fmtP(k.p), meaning: k.outcome === 'no_departure'
            ? tr('No sign that they depart from a normal shape. With {n} values this check can miss a departure', { n: x.n })
            : tr('They depart from a normal shape. {test} was kept, because Tally does not switch tests on a pre-test', { test: c.testName }) }))));
      }
      rows.push(row(tr('Several comparisons'), tr('Only one comparison is made, so no adjustment was needed')));
      return rows;
    },
    /* Figure 1: the Result page's figure (the dots, the mean or median, the reference value), set out by the report page's panel */
    draw(c, pageW, { tr, panel }) {
      const m = c.plan.measures[0], r = m && c.results[m.key], g = r && r.input && r.input.groups, pr = r && r.primary && r.primary.result;
      if (!g || g.length !== 1 || !pr || !pr.ok || typeof panel !== 'function') return { ok: false, reason: tr('no figure is drawn for this test') };
      return panel([{ description: Object.assign(figureOf(isRank(r.primary.test), pr.effect.fixedValue, tr), { size: { h: 60, w: 50 } }), data: { groups: g.map(unnamed), yTitle: m.unit ? m.name + ' (' + m.unit + ')' : m.name } }]);
    },
    section(id, c, kit) {
      const { tr, row, fixed, dp, rich, merge, bound, P } = kit, x = ofReport(c);
      if (!x) return null;
      const { pr, T, m } = x, rank = isRank(T), log = T === 'logonesample', t = pr.test, e = pr.effect, g = pr.groups[0], d = Math.min(3, Math.max(1, dp(m)));   /* the Result page's digits */
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: m.name, ref: x.ref };
        const tail = c.sealed && !(kit.afterData ? kit.afterData(c) : c.sealed.dataEntered)
          ? '{m} was measured on each and held against the reference value of {ref}, set before the data.'
          : '{m} was measured on each and held against the reference value of {ref}.';
        const first = rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. ' + tail
          : pl.latin ? '{n} {who} ({latin}) were studied. ' + tail
          : c.data.ids ? '{n} {who} ({ids}) were studied. ' + tail : '{n} {who} were studied. ' + tail, v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept })
          : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.n ? tr('{used} of {all} {many} had a value and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many })
          : tr('All {n} {many} had a value and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t1 = { columns: [tr('Measurement'), 'n', ...(rank ? [tr('Median')] : log ? [tr('Geometric mean')] : [tr('Mean'), tr('SD')])],
          rows: [[m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name, String(g.n), ...(rank ? [fixed(g.median, d)] : log ? [fixed(g.geometricMean, d)] : [fixed(g.mean, d), fixed(g.sd, d)])]] };
        const stat = rank ? tr('Wilcoxon V') + ' = ' + fixed(t.value, Number.isInteger(t.value) ? 0 : 1) : tr('t({df}) = {t}', { df: t.df, t: fixed(t.value, 2) });
        const out = bound(rich('{lead} ({est}; {stat}, {sides} {P} = {p}).', { lead: lead(tr, m.name, T, pr, c.alpha, x.ref), est: (estimate(tr, T, pr, fixed, d, x.u, x.ref)), stat, sides: sides(tr, t), P, p: pRep(t, kit)[0] }));
        const sd = pr.standardised;
        if (!rank && sd && fin(sd.estimate)) out.push(' ', ...rich('Hedges\u2019 g was {g}{ci}.', { g: fixed(sd.estimate, 2), ci: sd.ci ? tr(' (95% CI {lo} to {hi})', { lo: fixed(sd.ci[0], 2), hi: fixed(sd.ci[1], 2) }) : '' }));
        out.push(' ' + (x.left ? (x.left === 1 ? tr('{n} values were analysed; 1 {one} was left out because a value was missing.', { n: x.n, one: c.one }) : tr('{n} values were analysed; {k} {many} were left out because a value was missing.', { n: x.n, k: x.left, many: c.many }))
          : tr('{n} values were analysed.', { n: x.n })));
        return { id: 'results', heading: tr('Results'), tables: [t1], paragraphs: [merge(out), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') {
        const who = c.who;
        return { label: tr('Figure 1.'), caption: tr('{y} of {who} (n = {n} {many}). Each dot is one {one}. Bracket: {mid} and {bar}. Dashed line: the reference value, {ref}.',
          { y: m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name, who, n: x.n, many: c.many, one: c.one, mid: rank ? tr('median') : tr('mean'), bar: rank ? tr('quartiles') : tr('95% CI'), ref: x.ref }) };
      }
      if (id === 'effect') {
        const ciW = (q, dd) => (IV.short(q) ? ' (' + IV.words(q, v => fixed(v, dd), tr('{n} values', { n: t.n }), tr) + ')' : q && Array.isArray(q.ci) ? tr(' (95% CI {lo} to {hi})', { lo: fixed(q.ci[0], dd), hi: fixed(q.ci[1], dd) }) : tr(' (no 95% CI)'));
        const rows = [];
        if (rank) rows.push(row(tr('Median shift from the reference value'), (e.zerosDropped > 0 ? tr('{x}{u}{ci}. The Hodges-Lehmann estimate: the median of the averages of the pairs of the differences from the reference value that are not zero; {z} equal to the reference value left out', { x: fixed(e.estimate, d), u: x.u, ci: ciW(e, d), z: tr('{n} values', { n: e.zerosDropped }) }) : tr('{x}{u}{ci}. The Hodges-Lehmann estimate: the median of the averages of the pairs of the differences from the reference value that are not zero', { x: fixed(e.estimate, d), u: x.u, ci: ciW(e, d) }))),
          row(tr('Interval method'), Array.isArray(e.ci) ? hlHow(e, tr) : tr('no interval')));
        else if (log) rows.push(row(tr('Ratio to the reference value'), tr('{x}{ci}. The geometric mean divided by the reference value', { x: fixed(e.estimate, 2), ci: ciW(e, 2) })));
        else rows.push(row(tr('Difference from the reference value'), tr('{x}{u}{ci}, mean minus the reference value', { x: fixed(e.estimate, d), u: x.u, ci: ciW(e, d) })));
        const sd = pr.standardised;
        if (!rank) rows.push(row(tr('Hedges’ g'), sd && fin(sd.estimate) ? tr('{x}{ci}. The difference from the reference value divided by the SD, with a small-sample correction', { x: fixed(sd.estimate, 2), ci: ciW(sd, 2) }) : tr('not known')));
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(kit.cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with a value analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  R.register({ id: 'onesample', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, perUnit, plannedAs, input, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);

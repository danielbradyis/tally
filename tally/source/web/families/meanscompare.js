// Comparing group means by design (job stats-g5-s3, 10 Dec 2026; rows 5.15, 5.16, 5.19 and 5.21 of docs/STATS-PROGRESS.md). Each test id is the
// engine's own front-door id (engine/results/index.mjs), picked from the list of tests by design, never by the data:
//   williams_trend, shirley_williams  Williams' trend test and its rank form (Shirley-Williams) against a control (5.15; engine/results/williams.mjs): the
//              first group of the sheet is the control, the others are doses in the sheet's order, and the direction of the trend is set before the
//              data; step down from the top dose, each step at the plan's one-sided level
//   anom, anom_proportions  analysis of means (5.19; engine/results/anom.mjs): each group mean, or share of yes, against the grand mean of all the
//              values (each group weighted by its size), with Nelson's exact decision lines
//   hsu_mcb    Hsu's multiple comparisons with the best (5.21; engine/results/hsumcb.mjs): whether larger or smaller is better is set before the data
//   compact_letters  the compact letter display (5.16; engine/results/multit.mjs compactLetters) of Tukey-Kramer's pairs from one-way ANOVA (engine anova):
//              groups that share a letter were not shown to differ
// What is set before the data is the sealed plan's when its fingerprint checks and it was sealed before the data were entered, else the one chosen on the
// "You chose" page (with no default, so the data never choose it), and the result says which (handover.js g5s3Groups, unit.g5s3).
// The hand-over gives one value per unit (rule 3: a unit's rows averaged first). Numbers come only from the engine. Text from a file reaches the page only
// as text (kit.el; the figures escape it). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const IDS = ['williams_trend', 'shirley_williams', 'anom', 'anom_proportions', 'hsu_mcb', 'compact_letters'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, { input: { kind: 'groups', groups: 3 }, extra: [], report: true }]));
  const NAMES = { williams_trend: "Williams' trend test against a control", shirley_williams: 'Shirley-Williams trend test against a control', anom: 'Analysis of means (ANOM)',
    anom_proportions: 'Analysis of means of yes-or-no answers (ANOM)', hsu_mcb: "Hsu's comparisons with the best (MCB)", compact_letters: 'Compact letter display of Tukey-Kramer pairs' };
  const TREND = ['williams_trend', 'shirley_williams'], ALPHA = 0.05, NB = ' ', MAX_LETTER_GROUPS = 10, MAX_ANOM_GROUPS = 10;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;

  /* ---------------- the sealed plan (as families/padjust.js of job stats-g5-s1 reads it) ---------------- */
  /* a sealed record counts only when it still matches its fingerprint (WebCrypto, async: checked once per record and kept) and was sealed before the data */
  const CHECKED = new Map();
  const sealKey = s => (rec(s) && typeof s.sha256 === 'string' ? s.sha256 + '\u0000' + JSON.stringify(s.record === undefined ? null : s.record) : null);
  async function verify(s) {
    const k = sealKey(s); if (!k) return false;
    if (CHECKED.has(k)) return CHECKED.get(k);
    let ok = false;
    try { ok = !!root.TallySeal && rec(s.record) && (await root.TallySeal.fingerprint(s.record)).sha256 === s.sha256; } catch { ok = false; }
    if (CHECKED.size > 50) CHECKED.clear();
    CHECKED.set(k, ok);
    return ok;
  }
  const checkSeal = p => { const s = p && p.plan && p.plan.sealed, k = sealKey(s); return !k || CHECKED.has(k) ? null : verify(s); };
  /* { sealed, ok, issue ('' | 'unchecked' | 'fingerprint' | 'after_data'), choice (the sealed plan's choice, when ok) } */
  function sealState(s) {
    if (!s) return { sealed: false, ok: false, issue: '' };
    const k = sealKey(s), v = k && CHECKED.has(k) ? CHECKED.get(k) : k ? null : false;
    if (v === null) { verify(s); return { sealed: true, ok: false, issue: 'unchecked' }; }
    if (!v) return { sealed: true, ok: false, issue: 'fingerprint' };
    if (s.record.dataEntered) return { sealed: true, ok: false, issue: 'after_data' };
    const c = s.record.answers && s.record.answers.flow && s.record.answers.flow.choice;
    return { sealed: true, ok: true, issue: '', choice: rec(c) ? { trendDirection: c.trendDirection, bestIs: c.bestIs } : {} };
  }
  function buildOptions(p) {
    const P = root.TallyPlan, a = p && p.plan && p.plan.answers, an = P && P.analysis && a && a.flow ? P.analysis(a) : null;
    return { alpha: an && fin(an.alpha) && an.alpha > 0 && an.alpha < 0.5 ? an.alpha : ALPHA, g5s3Seal: sealState(p && p.plan && p.plan.sealed) };
  }

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, a = fin(o.alpha) && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : ALPHA;
    const groups = input.map(g => ({ name: g.name, values: g.values.slice() }));
    let primary;
    if (TREND.includes(id)) primary = await call(A, id, { groups }, { direction: o.direction, level: a });
    else if (id === 'hsu_mcb') primary = await call(A, id, groups, { best: o.best, level: 1 - a });
    else if (id === 'anom') primary = await call(A, id, groups, { alpha: a });
    else if (id === 'anom_proportions') primary = await call(A, id, groups.map(g => ({ name: g.name, n: g.values.length, events: g.values.filter(v => v === 1).length })), { alpha: a });
    else {
      /* the letters come from Tukey-Kramer's adjusted P of every pair (one-way ANOVA, engine anova), each pair at the plan's level */
      const t = await call(A, 'anova', groups), tp = t.result;
      const ps = tp && tp.ok && tp.effect && Array.isArray(tp.effect.pairs) ? tp.effect.pairs.filter(x => fin(x.pAdjusted)) : [];
      const nm = v => (typeof v === 'number' ? groups[v].name : String(v)), lv = tp && tp.effect && fin(tp.effect.level) ? tp.effect.level : null,
        pairs = ps.map(x => ({ a: nm(x.of[0]), b: nm(x.of[1]), estimate: x.estimate, ci: x.ci, level: lv, p: x.pAdjusted, shown: x.shown, below: x.belowFloor }));
      primary = !tp || !tp.ok ? { test: id, result: tp && tp.ok === false ? Object.assign({}, tp, { analysis: id }) : { ok: false, analysis: id, reason: 'pairs_not_found' } }
        : await call(A, id, { groups: groups.map(g => g.name), pairs: pairs.map(q => ({ a: q.a, b: q.b, p: q.p })) }, { alpha: a, test: 'Tukey-Kramer', level: 1 - a });
      primary.pairs = pairs;
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    /* 3 or more groups for all: with 2, ANOM is the t test and the others have nothing to compare (decision 14) */
    if (input.length < 3) return 'test_does_not_fit_the_groups';
    if (id === 'compact_letters' && input.length > MAX_LETTER_GROUPS) return 'letters_too_many_groups';
    if ((id === 'anom' || id === 'anom_proportions') && input.length > MAX_ANOM_GROUPS) return 'anom_too_many_groups';
    if (id === 'anom_proportions' && input.some(g => !g || !Array.isArray(g.values) || g.values.some(v => v !== 0 && v !== 1))) return 'values_not_0_or_1';
    return null;
  };
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  /* chosen from the list only: the choice's own name passes plan.js's name check (as families/posthoc.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const HOW = {
    williams_trend: 'each dose against the control, step down from the top dose, one-sided', shirley_williams: 'each dose against the control on ranks, step down from the top dose, one-sided',
    anom: 'each group mean against the grand mean, with exact decision lines', anom_proportions: 'each group share against the overall share, with exact decision lines',
    hsu_mcb: 'each group against the best of the others', compact_letters: 'every pair, adjusted by the Tukey-Kramer method',
  };
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, {how}', { a: alpha, how: tr(HOW[id]) }), comparisons: R.cap1(tr(HOW[id])) });
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;
  /* the page asks for what must be set before the data (the field on the "You chose" page) */
  /* one factor, each unit's mean, nothing else allowed for (as families/groupmeans.js) */
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const asks = code => code === 'trend_direction_missing' || code === 'best_missing';

  /* ---------------- the "You chose" page ---------------- */
  /* the plan's choice, and what was picked with no plan's choice to keep it (result.js picksOf), as families/blocks.js reads them */
  const projectOf = W => { try { return W.TallyProjects && W.TallyProjects.project(); } catch (e) { return null; } };
  const choiceOf = (p, W, id) => { try { const f = p && p.plan && p.plan.answers && p.plan.answers.flow, Rs = W.TallyResult;
    return Object.assign({}, Rs && Rs.picksOf && id ? Rs.picksOf(p, id) : {}, (f && f.choice) || {}); } catch (e) { return {}; } };
  const FIELD = { williams_trend: 'trendDirection', shirley_williams: 'trendDirection', hsu_mcb: 'bestIs' };
  const WORDS = {
    trendDirection: { label: 'Expected change with dose', choose: 'Not chosen', increase: 'Values rise with dose', decrease: 'Values fall with dose' },
    bestIs: { label: 'The best group has the', choose: 'Not chosen', largest: 'Largest mean', smallest: 'Smallest mean' },
  };
  const OPTS = { trendDirection: ['increase', 'decrease'], bestIs: ['largest', 'smallest'] };
  function screen(d, an, { tr, trn, el, list, PL, root: W }) {
    const id = (an && an.id) || '', live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark).length, k = d.order.length;
    const p = projectOf(W), c = choiceOf(p, W, id), st = sealState(p && p.plan && p.plan.sealed), key = FIELD[id];
    const per = g => (d.holder ? new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size : live.filter(r => r.group === g).length);
    const ids = live.map(r => r.id), unique = new Set(ids).size === ids.length;
    const yn = id === 'anom_proportions', values = yn ? live.length > 0 && live.every(r => r.value === '0' || r.value === '1') : live.length > 0 && live.every(r => NUMERIC.test(r.value));
    const checks = [d.holder ? [true, tr('One value per {one}: the mean of its rows', { one: String(d.holder).toLowerCase() })] : [unique, tr('One value per {one}', { one: PL().subj({}).one })],
      [k >= 3, tr('{n} groups', { n: k }), 'g5s3-chk-groups']];
    if (id === 'compact_letters') checks.push([k <= MAX_LETTER_GROUPS, tr('At most {m} groups', { m: MAX_LETTER_GROUPS }), 'g5s3-chk-most']);
    if (id === 'anom' || yn) checks.push([k <= MAX_ANOM_GROUPS, tr('At most {m} groups', { m: MAX_ANOM_GROUPS }), 'g5s3-chk-most']);
    checks.push([values, yn ? tr('Each value 0 (no) or 1 (yes)') : tr('Numeric values'), 'g5s3-chk-values']);
    if (TREND.includes(id) && k >= 1) checks.push([true, tr('Control: {c}; doses in the order of the datasheet', { c: d.order[0] })]);
    let more = null;
    if (key) {
      const sealedValue = st.ok && st.choice && OPTS[key].includes(st.choice[key]) ? st.choice[key] : null, v = sealedValue || (OPTS[key].includes(c[key]) ? c[key] : ''), rowId = 'g5s3-chk-' + key, w = WORDS[key];
      checks.push([!!v, v ? (sealedValue ? tr('{l}: {v}, set in the sealed plan', { l: tr(w.label), v: tr(w[v]) }) : tr('{l}: {v}', { l: tr(w.label), v: tr(w[v]) })) : tr('{l}: not chosen', { l: tr(w.label) }), rowId]);
      /* set once, before the data: a sealed plan that holds it shows no field */
      if (!sealedValue) more = save => el('div', { 'data-g5s3': '1' }, el('p', {}, el('label', {},
        el('select', { 'aria-label': tr(w.label), 'data-field': key, 'aria-invalid': v ? null : 'true', 'aria-describedby': rowId, onchange: e => save({ [key]: OPTS[key].includes(e.currentTarget.value) ? e.currentTarget.value : null }) },
          [el('option', { value: '', text: tr(w.choose), selected: v ? null : true })].concat(OPTS[key].map(o => el('option', { value: o, text: tr(w[o]), selected: v === o ? true : null })))))));
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr),
      heads: [tr('Columns'), tr('Groups'), d.holder ? tr('{u} per group', { u: d.holder }) : tr('Per group'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol].filter(Boolean).join(', '), d.order.join(', '), list(d.order.map(g => String(per(g)))), out ? trn(out, '1 left out', '{n} left out') : tr('None')],
      checks, more };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, groups = D.groups && D.groups.length ? D.groups : [];
    return facts(D, pr, Rs.primary.test, Rs.primary.pairs || [], (Rs.planned && Rs.planned.alpha) || ALPHA, groups, kit.PL().subj(p.plan.answers), (Rs.handover && Rs.handover.unit) || {});
  }
  function facts(D, pr, T, pairs, alpha, groups, s, unit) {
    const u = D.unitShort || '';
    /* alpha: the level the test used (half the plan's when the direction was chosen after the data; handover.js g5s3Groups) */
    if (rec(unit.g5s3) && fin(unit.g5s3.alphaUsed)) alpha = unit.g5s3.alphaUsed;
    return { D, pr, T, pairs, alpha, g: groups, s, u, ut: u ? (u === '%' ? '%' : NB + u) : '', names: groups.map(x => x.name), set: rec(unit.g5s3) ? unit.g5s3 : {}, half: rec(unit.g5s3) && (unit.g5s3.trendDirection === 'chosen' || unit.g5s3.bestIs === 'chosen'),
      dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)), m: R.lowName(D.measure) };
  }
  const mean = v => v.reduce((a, x) => a + x, 0) / v.length;
  const sdOf = v => { if (v.length < 2) return NaN; const m = mean(v); return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)); };
  const listAnd = (xs, tr) => (xs.length < 2 ? xs.join('') : tr('{a} and {b}', { a: xs.slice(0, -1).join(', '), b: xs[xs.length - 1] }));
  const nRange = (g, tr) => { const ns = g.map(x => x.values.length), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const pct = (v, d) => (v * 100).toFixed(d);
  const R1 = v => String(Math.round(v * 10) / 10);
  /* where the choice made before the data came from, in one plain line */
  function setLine(x, tr) {
    const k = TREND.includes(x.T) ? 'trendDirection' : x.T === 'hsu_mcb' ? 'bestIs' : null;
    if (!k) return '';
    const what = k === 'trendDirection' ? (x.pr.direction === 'decrease' ? tr('a fall with dose') : tr('a rise with dose')) : x.pr.best === 'smallest' ? tr('the smallest mean is best') : tr('the largest mean is best');
    if (x.set[k] === 'sealed') return tr('The direction ({w}) was set in the plan, sealed before the data were entered.', { w: what });
    /* chosen on the page, after the data could be seen: tested at half the level, which is what a two-sided test spends (decision 15) */
    return k === 'bestIs' ? tr('The direction ({w}) was chosen after the data were entered, so the intervals are at the {c}% level, the same as a two-sided test.', { w: what, c: R1(100 * (1 - x.alpha)) })
      : tr('The direction ({w}) was chosen after the data were entered, so it was tested at {a}, the same as a two-sided test.', { w: what, a: x.alpha });
  }

  /* a sealed plan that could not be confirmed, in one plain line (handover.js g5s3Groups: unit.g5s3.seal) */
  const sealNote = (x, tr) => (x.set.seal === 'fingerprint' ? tr('The sealed plan could not be confirmed against its fingerprint, so the direction counts as chosen after the data.')
    : x.set.seal === 'after_data' ? tr('The plan was sealed after the data were entered, so the direction counts as chosen after the data.') : '');

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr) {
    const { pr, T, m } = x;
    if (TREND.includes(T)) {
      const up = pr.direction !== 'decrease', v = { m, c: pr.control, d: pr.lowestEffectDose };
      if (pr.lowestEffectDose === null) return up ? tr('No dose raised {m} significantly above the control group', v) : tr('No dose lowered {m} significantly below the control group', v);
      return up ? tr('From {d} upwards, the doses raised {m} above the control group', v) : tr('From {d} upwards, the doses lowered {m} below the control group', v);
    }
    if (T === 'anom' || T === 'anom_proportions') {
      const off = pr.groups.filter(g => g.signal !== 'within'), v = { k: off.length, n: pr.groups.length, m, c: T === 'anom' ? pr.centre.toFixed(x.dd).replace('-', '−') + x.ut : pct(pr.centre, 1) + '%',
        list: listAnd(off.map(g => (g.signal === 'above' ? tr('{g} above', { g: g.name }) : tr('{g} below', { g: g.name }))), tr) };
      if (T === 'anom') return off.length ? tr('{k} of the {n} group means of {m} lay outside the decision lines around the grand mean, {c}: {list}', v) : tr('No group mean of {m} lay outside the decision lines around the grand mean, {c}', v);
      return off.length ? tr('{k} of the {n} groups had a share outside the decision lines around the overall share, {c}: {list}', v) : tr('No group had a share outside the decision lines around the overall share, {c}', v);
    }
    if (T === 'hsu_mcb') {
      const best = pr.groups.filter(g => g.verdict === 'the_best').map(g => g.name), may = pr.groups.filter(g => g.verdict === 'cannot_tell').map(g => g.name), not = pr.groups.filter(g => g.verdict === 'not_the_best').map(g => g.name);
      const v = { m, b: listAnd(best, tr), may: listAnd(may, tr), not: listAnd(not, tr), which: pr.best === 'smallest' ? tr('smallest') : tr('largest') };
      if (best.length) return tr('{b} had a significantly {which} mean {m} than every other group', v);
      return not.length ? tr('The group with the {which} mean {m} could be {may}; {not} could be ruled out', v) : tr('No group could be ruled out as the one with the {which} mean {m}', v);
    }
    /* the letters themselves are in the table and over the figure: the sentence gives how many pairs differed (said once) */
    const ps = (x.pairs || []).filter(q => fin(q.p)), k = ps.filter(q => q.p <= x.alpha).length;   /* P equal to alpha differs, as the engine (multit.mjs compactLetters) */
    return k ? tr('{k} of the {n} pairs of groups differed in {m}', { k, n: ps.length, m }) : tr('No two of the {g} groups differed significantly in {m}', { g: x.g.length, m });
  }
  function howLine(x, tr) {
    const v = { a: x.alpha, k: x.g.length };
    /* the level is given once: here when the direction was sealed, in the line that says why it was halved otherwise (setLine) */
    if (TREND.includes(x.T)) return x.half ? tr('Each dose was tested from the highest down, stopping at the first that did not differ.') : tr('Each dose was tested from the highest down at the one-sided {a} level, stopping at the first that did not differ.', v);
    if (x.T === 'anom' || x.T === 'anom_proportions') return tr('All groups at once: {p} (α = {a}).', Object.assign(v, { p: R.P.eq(x.pr.pOverall) }));
    if (x.T === 'hsu_mcb') return x.half ? tr('Each group was compared with the best of the others, with simultaneous intervals.') : tr('Each group was compared with the best of the others, with simultaneous {c}% intervals.', { c: R1(100 * (1 - x.alpha)) });
    /* what a shared letter means is said once, in the figure legend (capOf) */
    return tr('Every pair was compared by the Tukey-Kramer method (α = {a}).', v);
  }
  const sentence = (x, tr) => R.P.main(wordsOf(x, tr) + '. ' + howLine(x, tr));
  /* the plain check lines: what the test assumes that the data could break, and where the choice made before the data came from */
  function checkLines(x, tr) {
    const out = [], set = setLine(x, tr);
    if (TREND.includes(x.T)) out.push(tr('The test assumes {m} changes in one direction as the dose rises; a rise then a fall is not what it tests.', { m: x.m }));
    if (x.T === 'anom_proportions' && x.pr.checks && x.pr.checks.normal_approximation === 'doubtful') out.push(tr('Some groups have few yes or few no answers, so the normal approximation behind the lines is doubtful.'));
    if ((x.T === 'anom' || x.T === 'anom_proportions') && x.pr.groups.some(g => g.nearLine)) out.push(tr('A group mean lies so close to its line that above or below is not certain.'));
    const note = sealNote(x, tr); if (note) out.push(note);
    if (set) out.push(set);
    return out;
  }

  /* ---------------- the tables ---------------- */
  function groupTable(x, tr, f) {
    const un = x.u ? ' (' + x.u + ')' : '', pr = x.pr;
    if (x.T === 'anom_proportions') return { nowrap: true, head: [tr('Group'), 'n', tr('Yes'), tr('Share (%)'), tr('Lower line (%)'), tr('Upper line (%)'), tr('Outside')],
      rows: pr.groups.map(g => [g.name, String(g.n), String(Math.round(g.mean * g.n)), pct(g.mean, 1), pct(g.lower, 1), pct(g.upper, 1), g.signal === 'above' ? tr('Above') : g.signal === 'below' ? tr('Below') : tr('No')]) };
    if (x.T === 'anom') return { nowrap: true, head: [tr('Group'), 'n', tr('Mean{u}', { u: un }), tr('Lower line{u}', { u: un }), tr('Upper line{u}', { u: un }), tr('Outside')],
      rows: pr.groups.map(g => [g.name, String(g.n), f(g.mean, x.dd), f(g.lower, x.dd), f(g.upper, x.dd), g.signal === 'above' ? tr('Above') : g.signal === 'below' ? tr('Below') : tr('No')]) };
    if (x.T === 'hsu_mcb') return { nowrap: true, head: [tr('Group'), 'n', tr('Mean{u}', { u: un }), pr.best === 'smallest' ? tr('Smallest of the others minus the mean{u}', { u: un }) : tr('Mean minus the largest of the others{u}', { u: un }),
      tr('{c}% interval{u}', { c: R1(100 * (1 - x.alpha)), u: un }), tr('Verdict')],
      rows: pr.groups.map(g => [g.name, String(g.n), f(g.mean, x.dd), f(g.difference, x.dd), f(g.lower, x.dd) + ' ' + tr('to') + ' ' + f(g.upper, x.dd),
        g.verdict === 'the_best' ? tr('The best') : g.verdict === 'not_the_best' ? tr('Not the best') : tr('Cannot tell')]) };
    const head = [TREND.includes(x.T) ? tr('Dose') : tr('Group'), 'n', tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })].concat(x.T === 'compact_letters' ? [tr('Letters')] : []);
    return { head, rows: x.g.map((q, i) => [q.name, String(q.values.length), f(mean(q.values), x.dd), q.values.length > 1 ? f(sdOf(q.values), x.dd) : '–'].concat(x.T === 'compact_letters' ? [pr.letters[i] ? pr.letters[i].letters : ''] : [])) };
  }
  /* the second table: each step of the trend test, or each pair behind the letters; none for ANOM and Hsu's test */
  function stepTable(x, tr, f, pc) {
    const un = x.u ? ' (' + x.u + ')' : '';
    if (TREND.includes(x.T)) return { head: [tr('Dose'), x.T === 'shirley_williams' ? tr('Statistic (ranks)') : tr('Statistic'), tr('Critical value'), 'P', tr('Differs from the control')],
      rows: x.pr.steps.map(s => [s.dose, f(s.statistic, 3), f(s.critical, 3), pc(s.p), s.significant ? tr('Yes') : tr('No')]) };
    if (x.T === 'compact_letters') return { head: [tr('Comparison'), tr('Difference{u}', { u: un }), tr('P (adjusted)')], rows: x.pairs.map(q => [tr('Mean difference, {a} minus {b}', { a: q.a, b: q.b }), f(q.estimate, x.dd), pc(q.p, q.shown, q.below)]) };
    return null;
  }
  /* the Hsu and ANOM tables: an interval or line never wraps, the row's name level with its numbers (result.css .rtab.mc; polish round) */
  const tableEl = (el, t) => el('table', { class: t.nowrap ? 'rtab mc' : 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure ---------------- */
  const r1 = v => Math.round(v * 10) / 10;
  function capOf(x, tr) {
    const v = { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), one: x.s.one, many: x.s.many, n: nRange(x.g, tr), a: x.alpha };
    if (x.T === 'anom') return tr('Mean {y} of each group (n = {n} {many} per group). The solid line is the grand mean; the dashed lines are the decision lines at α = {a}.', v);
    if (x.T === 'anom_proportions') return tr('Share with a yes in each group (n = {n} {many} per group). The solid line is the overall share; the dashed lines are the decision lines at α = {a}.', v);
    if (x.T === 'compact_letters') return tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}; groups that share a letter did not differ significantly.', v);
    return tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}.', v);
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const yTitle = x.T === 'anom_proportions' ? tr('Share with a yes (%)') : x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : '');
    if (x.T === 'anom' || x.T === 'anom_proportions') {
      /* the decision chart: each group mean as a dot, the centre line and each group's own decision lines */
      const k100 = x.T === 'anom_proportions' ? 100 : 1, G = x.pr.groups, all = G.flatMap(g => [g.mean, g.lower, g.upper]).map(v => v * k100);
      const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08 || 1;
      const r = C.dotPlot(G.map(g => ({ name: g.name, values: [g.mean * k100] })), th, w, h, { yTitle, unit: x.T === 'anom_proportions' ? '%' : x.D.unitShort || '', label: tr('Decision chart'), domain: [lo - pad, hi + pad] });
      const band = (w - 56 - 14) / Math.max(1, G.length), half = band * 0.35, yc = r.y(x.pr.centre * k100);
      let s = `<line x1="56" x2="${w - 14}" y1="${r1(yc)}" y2="${r1(yc)}" stroke="${th.ink}" stroke-width="1.4"/>`;
      G.forEach((g, i) => { const c = r.centre(i);
        for (const v of [g.lower, g.upper]) s += `<line x1="${r1(c - half)}" x2="${r1(c + half)}" y1="${r1(r.y(v * k100))}" y2="${r1(r.y(v * k100))}" stroke="${th.muted}" stroke-width="1.4" stroke-dasharray="4 3"/>`; });
      return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
    }
    if (x.T === 'compact_letters') {
      /* every value, with each group's letters above it */
      const all = x.g.flatMap(q => q.values), lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
      const r = C.dotPlot(x.g, th, w, h, { yTitle, unit: x.D.unitShort || '', label: tr('Every value'), domain: [lo - span * 0.05, hi + span * 0.18] });
      const yt = r.y(hi + span * 0.11);
      const s = x.pr.letters.map((q, i) => `<text x="${r1(r.centre(i))}" y="${r1(yt)}" text-anchor="middle" fill="${th.ink}" font-size="13" font-weight="600">${C.esc(q.letters)}</text>`).join('');
      return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
    }
    const r = C.dotPlot(x.g, th, w, h, { yTitle, unit: x.D.unitShort || '', label: tr('Every value') });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = checkLines(x, tr), st = stepTable(x, tr, f, R.P.cell);
    return { words: [sentence(x, tr)], table: el('div', {}, tableEl(el, groupTable(x, tr, f)), st ? tableEl(el, st) : null,
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, T } = x;
    const rows = [[tr('Test'), nameOf(T, tr)], [tr('Comparisons'), tr(HOW[T])]];
    if (TREND.includes(T)) rows.push([tr('Control'), pr.control], [tr('Direction'), pr.direction === 'decrease' ? tr('Values fall with dose') : tr('Values rise with dose')],
      [tr('Critical values and P'), tr('{b} simulations of the Williams distribution, seed {s}', { b: pr.B, s: pr.seed })]);
    if (T === 'williams_trend') rows.push([tr('Pooled SD'), f(pr.s, x.dd + 1) + x.ut], [tr('Error degrees of freedom'), String(pr.df)]);
    if (T === 'anom') rows.push([tr('Grand mean'), f(pr.centre, x.dd) + x.ut], [tr('Pooled SD'), f(pr.sdPooled, x.dd + 1) + x.ut], [tr('Error degrees of freedom'), String(pr.df)]);
    if (T === 'anom_proportions') rows.push([tr('Overall share'), pct(pr.centre, 1) + '%']);
    if (T === 'anom' || T === 'anom_proportions') rows.push([tr('Critical value h'), f(pr.h, 4)]);
    if (T === 'hsu_mcb') rows.push([tr('The best group has the'), pr.best === 'smallest' ? tr('Smallest mean') : tr('Largest mean')], [tr('Pooled SD'), f(pr.sdPooled, x.dd + 1) + x.ut], [tr('Error degrees of freedom'), String(pr.df)]);
    if (T === 'compact_letters') rows.push([tr('Letters'), String(pr.letterCount)], [tr('Method'), tr('insert and absorb, then a sweep of letters not needed (Piepho 2004)')]);
    rows.push([tr('Significance level'), String(x.alpha)]);
    const ck = checkLines(x, tr), st = stepTable(x, tr, f, R.P.text);
    return { data: [el('h3', { text: tr('Descriptives') }), tableEl(el, groupTable(x, tr, f))],
      test: [el('h3', { text: tr('Test') }), kv(rows)].concat(st ? [tableEl(el, st)] : [], ck.length ? [el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>(])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups }, pr, c.test, r.primary.pairs || [], c.alpha || ALPHA, groups, { one: c.one, many: c.many }, r.unit || {});
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.mm = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const TEST_ROW = {
    williams_trend: tr => tr("Williams' test (Williams 1971, 1972): the dose means made to change in one direction, each dose step from the top against the control with one pooled SD, one-sided; critical values and P by simulation of the Williams distribution for these group sizes"),
    shirley_williams: tr => tr('The Shirley-Williams test (Shirley 1977): Williams\' test on ranks, re-ranked at each step from the top dose, one-sided; critical values and P by simulation'),
    anom: tr => tr('Analysis of means (Ott 1967; Nelson 1982, 1983): each group mean against the grand mean of all values, with one pooled SD and exact decision lines from the multivariate t distribution'),
    anom_proportions: tr => tr('Analysis of means for proportions (Nelson, Wludyka and Copeland 2005): each group share against the overall share, with decision lines from the normal approximation'),
    hsu_mcb: tr => tr("Hsu's constrained multiple comparisons with the best (Hsu 1984, 1996): each group mean against the best of the others, with one pooled SD and simultaneous intervals"),
    compact_letters: tr => tr('Compact letter display (Piepho 2004) of the Tukey-Kramer comparisons of every pair after one-way ANOVA: groups that share a letter did not differ significantly'),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), g = groupTable(x, tr, f), st = stepTable(x, tr, f, R.P.cell);
      const body = [wordsOf(x, tr) + '.', howLine(x, tr)].concat(checkLines(x, tr), x.left ? [tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many })] : []).join(' ');
      return { tables: [{ columns: g.head, rows: g.rows }].concat(st ? [{ columns: st.head, rows: st.rows }] : []), paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [st ? 2 : 1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pl = c.plan, n = x.g.reduce((s, q) => s + q.values.length, 0) + x.left;
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.mm.name, k: x.g.length, list: x.names.join(', ') };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return TREND.includes(c.test) ? rich(who + 'were studied in {k} groups, a control and doses in this order ({list}). {m} was measured on each.', v) : rich(who + 'were studied in {k} groups ({list}). {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), n = x.g.reduce((s, q) => s + q.values.length, 0);
      return x.left ? tr('{used} of {all} {many} had every value and were used; the others are described in the supplementary information.', { used: n, all: n + x.left, many: c.many }) : tr('All {n} {many} had every value and were used.', { n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return TEST_ROW[c.test] ? TEST_ROW[c.test](tr) : ''; },
    checkRows(c, kit) {
      const { tr, row } = kit, T = c.test, x = ofReport(c, kit), out = [];
      out.push(row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })));
      if (T === 'shirley_williams') out.push(row(tr('Shape of the data'), tr('The test uses only the order of the values, so it does not assume a normal shape')));
      else if (T === 'anom_proportions') out.push(row(tr('Shape of the data'), tr('Each answer is yes or no; the decision lines use the normal approximation to each share')));
      else out.push(row(tr('Shape of the data'), tr('The test assumes the values in each group are roughly normal')), row(tr('Spread'), tr('The test assumes the groups are equally variable and uses one pooled SD')));
      if (TREND.includes(T)) out.push(row(tr('Order of the doses'), tr('The test assumes the values change in one direction as the dose rises; the doses were taken in the order of the datasheet')));
      const set = [sealNote(x, tr), setLine(x, tr)].filter(Boolean).join(' '); if (set) out.push(row(tr('Direction'), set.replace(/\.$/, '')));
      return out;
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), pr = x.pr;
      if (TREND.includes(c.test)) return pr.steps.map(s => row(tr('{d} against {c}', { d: s.dose, c: pr.control }), tr('statistic {t}, critical value {k}', { t: f(s.statistic, 3), k: f(s.critical, 3) })));
      if (c.test === 'hsu_mcb') {
        /* the Result's column words, so the row says which difference it is (polish round) */
        const what = pr.best === 'smallest' ? tr('smallest of the others minus the mean') : tr('mean minus the largest of the others');
        return pr.groups.map(g => row(g.name, tr('{w} {d}, {c}% interval {lo} to {hi}', { w: what, d: f(g.difference, x.dd) + x.ut, c: R1(100 * (1 - x.alpha)), lo: f(g.lower, x.dd), hi: f(g.upper, x.dd) + x.ut })));
      }
      if (c.test === 'anom') return pr.groups.map(g => row(g.name, `${f(g.mean - pr.centre, x.dd)}${x.ut}`));
      if (c.test === 'anom_proportions') return pr.groups.map(g => row(g.name, tr('{d} percentage points', { d: f((g.mean - pr.centre) * 100, 1) })));
      return x.pairs.map(q => row(tr('Mean difference, {a} minus {b}', { a: q.a, b: q.b }), q.ci && fin(q.level) ? `${f(q.estimate, x.dd)}${x.ut}, ${tr('{c}% CI', { c: R1(100 * q.level) })} ${f(q.ci[0], x.dd)} ${tr('to')} ${f(q.ci[1], x.dd)}${x.ut}` : `${f(q.estimate, x.dd)}${x.ut}`));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, r.primary.pairs || [], ALPHA, r.input.groups, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' }, r.unit || {});
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, tr, C, th, 420, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'meanscompare', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, asks, screen, buildOptions, reportDoc,
    listOnly: true, checkSeal, reportOptions: true, wordsOf, checkLines, sealState });
})(typeof window !== 'undefined' ? window : globalThis);

// The paired family (job fam-paired, 29 Nov 2026): the paired t-test, the paired t-test on log values and the Wilcoxon
// signed-rank test, for two measurements of each unit (the hand-over gives two conditions, [{ name, values }], the readings of
// one unit at the same place in each list). No extra checks and no power: the approved screens (docs/mockups/result-families-2026-11-29,
// 1-paired-t and 1b-paired-wilcoxon) show none; each condition's mean with its 95% t interval (onesample against 0) is run
// for the report. Numbers come only from the engine. The contract: families/registry.js.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  if (!R) return;
  const IV = R.interval;   /* the Hodges-Lehmann interval's true level (registry.js interval) */
  const NB = ' ';
  const TESTS = {
    pairedt: { input: { kind: 'paired' }, extra: [], report: true },
    logpairedt: { input: { kind: 'paired' }, extra: [], report: true },
    wilcoxon: { input: { kind: 'paired' }, extra: [], report: true },
  };
  const NAMES = { pairedt: 'Paired t-test', logpairedt: 'Paired t-test on log values', wilcoxon: 'Wilcoxon signed-rank test' };

  /* the planned test, and each condition's mean with its 95% t interval (for the report's table); nothing else is run */
  async function runs(A, id, input, options, unit, call) {
    const primary = await call(A, id, input, options), means = [];
    /* job stats-g6-s1 (row 6.5): the signed-rank test's matched-pairs rank-biserial correlation with its interval, the engine's rankbiserialpaired
       door on the same two lists, paired by position (one value per unit, as the hand-over gives them) */
    if (id === 'wilcoxon' && primary.result && primary.result.ok) primary.rankBiserial = await call(A, 'rankbiserialpaired', input.map(x => ({ name: x.name, values: x.values })));
    for (const x of input) means.push(Object.assign({ name: x.name }, await call(A, 'onesample', { name: x.name, values: x.values }, { value: 0 })));
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_paired_tests' }, means };
  }
  /* input: the hand-over's two conditions, one reading of each unit at the same place in both lists */
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (input.length !== 2) return 'test_does_not_fit_the_groups';
    return input[0].values.length !== input[1].values.length ? 'unequal_lengths' : null;
  };
  /* the plan (plan.js): two conditions, one factor, nothing added to the test */
  const plans = (c, g) => {
    const k = c.k || g.length;
    return c.factors === 'one' && k === 2 && g.length === 2 && (!c.summary || c.summary === 'mean' || (c.summary === 'share' && c.id === 'pairedt')) && !c.slope && !c.start && !c.blocks && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn;
  };
  const planWords = (id, o, tr) => (id === 'pairedt' ? tr('Paired t-test, two-sided') : id === 'logpairedt' ? tr('Paired t-test on log values, two-sided') : id === 'wilcoxon' ? tr('Wilcoxon signed-rank test, two-sided') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const perUnit = () => 2;

  /* what the Result page and All the details both read: the result, the names (first condition B, second A: the engine's
     difference is A minus B), the digits, the units and which way the difference goes */
  const isRank = T => T === 'wilcoxon';
  /* the direction of the second condition over the first: a rank test's from V against its middle value (n (n + 1) / 4 of the
     non-zero differences), as the report says it; the t-tests' from the estimate (a ratio against 1) */
  function way(T, res) {
    if (isRank(T)) { const t = res.test, n = t && t.n; return t && Number.isFinite(t.value) && Number.isInteger(n) ? t.value - n * (n + 1) / 4 : NaN; }
    return res.effect && Number.isFinite(res.effect.estimate) ? res.effect.estimate - (T === 'logpairedt' ? 1 : 0) : NaN;
  }
  function read(p, kit) {
    const { PL, f } = kit, Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test, u = D.unitShort, du = PL().diffUnit(D.unit);
    return { Rs, D, pr, T, log: T === 'logpairedt', rank: isRank(T), dd: Math.min(decimalsCap(D), Math.max(1, D.decimals || 0)), alpha: (Rs.planned && Rs.planned.alpha) || pr.test.alpha || 0.05,
      ut: u ? (u === '%' ? '%' : NB + u) : '', dt: du ? NB + du : '', u, du, B: D.order[0], A: D.order[1], f };
  }
  /* P as the other families write it (registry.js P, results-r-1 N9): "P = 9.1 × 10⁻⁸", below the floor "P < 1 × 10⁻¹⁵" */
  const pEq = (kit, t) => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const noEmpty = R.noEmpty;   /* "Mean", not "Mean ()" (registry.js) */
  const num = v => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  /* the P of a Shapiro-Wilk check, as the mockups write it: "P = 0.37" */
  const swP = p => (p < 0.001 ? `P${NB}<${NB}0.001` : `P${NB}=${NB}${p.toFixed(2)}`);
  const small = v => String(Number(v.toPrecision(2)));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  /* job stats-g6-s1 (rows 6.2, 6.5): the test's own standardised effect size with its interval, the engine's: the t-tests Hedges' g for paired
     data (d_z with the small-sample correction: the mean difference over the SD of the differences; not comparable with g of independent groups),
     the signed-rank test the matched-pairs rank-biserial correlation (runs above). prim: the planned run. -> { name, est, ci, notes } or null;
     notes: the engine's validation and caution of the interval in words (registry.js ivNotes; fix round 1) */
  function pairEffect(T, prim, tr) {
    const fin = v => typeof v === 'number' && Number.isFinite(v), iv = e => (e && Array.isArray(e.ci) && e.ci.length === 2 && e.ci.every(fin) ? e.ci : null), pr = prim && prim.result;
    if (!pr || !pr.ok) return null;
    if (T === 'wilcoxon') { const x = prim.rankBiserial && prim.rankBiserial.result, e = x && x.ok ? x.effect : null;
      return e && fin(e.estimate) ? { name: tr('Matched-pairs rank-biserial correlation'), est: e.estimate, ci: iv(e), notes: R.ivNotes(e, tr), validation: e.validation, caution: e.caution } : null; }
    const g = pr.standardised;
    return g && fin(g.estimate) ? { name: T === 'logpairedt' ? tr('Hedges’ g for paired data on log values (SD of the differences)') : tr('Hedges’ g for paired data (SD of the differences)'), est: g.estimate, ci: iv(g), notes: [] } : null;
  }
  /* "0.42 (95% CI 0.10 to 0.66; interval checked by simulation only)" */
  const peVal = (pe, f, tr) => { const n = (pe.notes || []).join('; '), v = pe.ci ? { e: f(pe.est, 2), lo: f(pe.ci[0], 2), hi: f(pe.ci[1], 2), n } : { e: f(pe.est, 2), n };
    return pe.ci ? (n ? tr('{e} (95% CI {lo} to {hi}; {n})', v) : tr('{e} (95% CI {lo} to {hi})', v)) : n ? tr('{e} ({n})', v) : v.e; };

  /* the effect size as a sentence: "Hedges’ g for paired data was 0.22 (95% CI -0.26 to 0.69; SD of the differences)." */
  const peSentence = (pe, f, tr) => {
    const m = /^(.*?) \((.*)\)$/.exec(pe.name), base = m ? m[1] : pe.name, ci = pe.ci ? tr('95% CI {lo} to {hi}', { lo: f(pe.ci[0], 2), hi: f(pe.ci[1], 2) }) : '';
    const inner = [ci, m ? m[2] : '', ...(pe.notes || [])].filter(Boolean).join('; ');
    return tr('{name} was {e}{b}.', { name: base, e: f(pe.est, 2), b: inner ? ' (' + inner + ')' : '' });
  };

  /* the result in words, the table, the checks and the figure */
  function view(p, kit) {
    const { el, tr } = kit, f = (v, d) => kit.f(v, d).replace('-', '−'), X = read(p, kit), { D, pr, T, log, rank, dd, alpha, ut, dt, A, B } = X, t = pr.test, e = pr.effect;
    const w = way(T, pr), sig = t.p < alpha, m = cap(D.measure);
    const lead = sig && w > 0 ? tr('{m} was higher in the {a} readings than in the {b} readings', { m, a: A, b: B }) : sig && w < 0 ? tr('{m} was lower in the {a} readings than in the {b} readings', { m, a: A, b: B })
      : sig ? tr('{m} differed between {b} and {a}', { m, a: A, b: B }) : tr('{m} did not differ significantly between {b} and {a}', { m, a: A, b: B });
    const e95 = IV.ci95(e), ci = e95 ? { lo: f(e95[0], log ? 2 : dd), hi: f(e95[1], log ? 2 : dd) + (log ? '' : dt) } : null;   /* a shorter-level interval is not shown as a 95% CI */
    /* plain words (job plain-words, 6 Dec 2026): the finding, then the estimate with its interval and P; the test, V or t, the
       Hodges-Lehmann estimator and Hedges' gz are in All the details */
    const pp = pEq(kit, t), dv = { a: A, b: B, pp, ...(ci || {}) };
    /* the numbers in one bracket after the sentence (registry.js sciLine): "(mean difference, A minus B: 2.1 N, 95% CI 0.4 to 3.8 N, P = 0.02)" */
    const dwords = rank ? tr('Hodges-Lehmann shift, {a} minus {b}', dv) : tr('mean difference, {a} minus {b}', dv);
    const inner = log ? (ci ? tr('(ratio {a} over {b}: {d}, 95% CI {lo} to {hi}, {pp})', { ...dv, d: f(e.estimate, 2) }) : tr('(ratio {a} over {b}: {d}, {pp})', { ...dv, d: f(e.estimate, 2) }))
      : (ci ? tr('({w}: {d}, 95% CI {lo} to {hi}, {pp})', { ...dv, w: dwords, d: f(e.estimate, dd) + dt }) : tr('({w}: {d}, {pp})', { ...dv, w: dwords, d: f(e.estimate, dd) + dt }));
    const uw = R.unitWords(p, tr, kit.PL().subj(p.plan.answers)), sh = isShare(p, kit, log);
    const words = sh ? shareWords(kit, X, uw, w, sig, pp) : [R.sciLine(lead, inner)];
    /* not on a share per holder (job dead-paths-e2): there the rise in percentage points is the effect and method names stay in All the details */
    const pe = sh ? null : pairEffect(T, p.result.primary, tr);
    /* after the words that explain "A minus B" (result.js: the last `after` words follow that note; fix round 1) */
    if (pe) words.push(peSentence(pe, f, tr));
    const heads = (rank ? [R.medHead(sh ? '%' : X.u, tr)] : log ? [tr('Geometric mean ({u})', { u: X.u })] : [tr('Mean ({u})', { u: sh ? '%' : X.u }), tr('SD ({u})', { u: sh ? '%' : X.u })]).map(noEmpty);
    const cell = (g, i) => (rank ? [R.medCell(g.median, ((D.groups || [])[i] || {}).values, v => (sh ? f(100 * v, 1) : f(v, dd)), tr)] : (log ? [g.geometricMean] : [g.mean, g.sd]).map(v => (sh ? f(100 * v, 1) : f(v, dd))));
    /* a share per holder in % (job share-figure-build): 0.4 reads 40 */
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [D.groupCol || tr('Condition'), ...heads].map(x => el('th', { text: x })))),
      el('tbody', {}, D.order.map((g, i) => el('tr', {}, el('td', { text: g }), ...cell(pr.groups[i], i).map(v => el('td', { text: v }))))));
    const lines = checks(X, kit, kit.PL().subj(p.plan.answers));
    return { words, after: pe ? 1 : 0, table: el('div', {}, table, lines.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, lines.length ? el('ul', { class: 'chk' }, lines) : null), figure: drawn(kit, X, p) };
  }

  /* a share of yes per holder (job share-figure-build, 6 Dec 2026; tally/docs/jobs/share-figure-2026-12-06/REPORT.md): the finding first in the
     user's words, in %, then the average change per holder in percentage points with its 95% CI and P; the test, t and Hedges' gz are in
     All the details. Whole percentages unless the interval is narrower than 10 points. */
  /* one definition of a share page (code review, 6 Dec 2026): a share of yes per holder and not the log test; the Result page, the table,
     the figure and All the details then all say % and percentage points, the rank test too */
  const isShare = (p, kit, log) => !log && R.unitWords(p, kit.tr, kit.PL().subj(p.plan.answers)).share;
  function shareWords(kit, X, uw, w, sig, pp) {
    const { tr, f } = kit, e = X.pr.effect, g = X.pr.groups, rank = X.rank, S = uw.yTitle.charAt(0).toLowerCase() + uw.yTitle.slice(1), one = uw.one;
    /* the interval: 95% for the t-test; the rank test's at the level it reaches (registry.js interval) */
    const cI = Array.isArray(e.ci) && e.ci.length === 2 && e.ci.every(Number.isFinite) ? e.ci : null, lvl = rank && IV.short(e) ? IV.level(e) : '95';
    const dp = cI && 100 * (cI[1] - cI[0]) >= 10 ? 0 : 1, P = v => f(100 * v, dp), mA = P(rank ? g[1].median : g[1].mean), mB = P(rank ? g[0].median : g[0].mean);
    const v = { s: S, a: X.A, b: X.B, pa: mA, pb: mB, one, pp, lvl };
    const first = rank ? (sig && w > 0 ? tr('The {s} was higher in the {a} readings than in the {b} readings: medians {pa}% against {pb}%.', v)
      : sig && w < 0 ? tr('The {s} was lower in the {a} readings than in the {b} readings: medians {pa}% against {pb}%.', v)
        : tr('The {s} did not differ significantly between {b} and {a}: medians {pb}% and {pa}%.', v))
      : (sig && w > 0 ? tr('The {s} was higher in the {a} readings than in the {b} readings: {pa}% against {pb}%.', v)
        : sig && w < 0 ? tr('The {s} was lower in the {a} readings than in the {b} readings: {pa}% against {pb}%.', v)
          : tr('The {s} did not differ significantly between {b} and {a}: {pb}% and {pa}%.', v));
    const down = sig && w < 0, ci = cI ? (down ? { lo: P(-cI[1]), hi: P(-cI[0]) } : { lo: P(cI[0]), hi: P(cI[1]) }) : null, d = down ? P(-e.estimate) : P(e.estimate);
    const what = rank ? (sig && w > 0 ? tr('The typical rise per {one}', v) : down ? tr('The typical fall per {one}', v) : tr('The typical change per {one}, from {b} to {a},', v))
      : (sig && w > 0 ? tr('The average rise per {one}', v) : down ? tr('The average fall per {one}', v) : tr('The average change per {one}, from {b} to {a},', v));
    const second = ci ? tr('{what} was {d} percentage points ({lvl}% CI {lo} to {hi}; {pp}).', { ...v, what, d, ...ci }) : tr('{what} was {d} percentage points ({pp}).', { ...v, what, d });
    return [R.P.bound(first + ' ' + second)];
  }

  /* the checks, one line each, the conclusion first: a t-test's normality of the differences; the signed-rank test's smallest possible P and ties */
  function checks(X, kit, subj) {
    const { el, tr } = kit, { pr, rank, log, alpha } = X, ck = pr.checks || [], out = [], b = t => el('b', { text: t });
    if (!rank) {
      const sw = ck.find(c => c.method === 'shapiro_wilk'), name = log ? tr('Normality of the differences between log values:') : tr('Normality of the differences:');
      if (!sw) return out;
      if (sw.outcome === 'not_run') out.push(el('li', {}, b(name), ' ' + tr('not checked: {needs} or more pairs are needed to judge it, and there are {n}.', { needs: sw.needs, n: sw.n })));
      else if (sw.outcome === 'not_computable') out.push(el('li', {}, b(name), ' ' + tr('could not be checked with fewer than 3 pairs.')));
      else out.push(el('li', {}, b(name), ' ' + (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp}).', { w: sw.value.toFixed(2), pp: swP(sw.p) })
        : tr('not consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp}).', { w: sw.value.toFixed(2), pp: swP(sw.p) }))));
      return out;
    }
    const sm = ck.find(c => c.id === 'smallest_possible_p'), ties = ck.find(c => c.id === 'ties_or_zeros'), n = pr.test.n, mice = X.pr.groups[0].n, noun = n === mice ? subj.many : null;
    if (sm) {
      const v = { p: small(sm.value), n, alpha, many: noun };
      out.push(el('li', {}, b(tr('Smallest possible P:')), ' ' + (noun ? (sm.outcome === 'can_reach_alpha' ? tr('{p} with {n} {many}, so P below {alpha} could be reached.', v) : tr('{p} with {n} {many}, so P below {alpha} cannot be reached.', v))
        : (sm.outcome === 'can_reach_alpha' ? tr('{p} with {n} non-zero differences, so P below {alpha} could be reached.', v) : tr('{p} with {n} non-zero differences, so P below {alpha} cannot be reached.', v)))));
    }
    if (ties) out.push(el('li', {}, b(tr('Tied differences:')), ' ' + (ties.outcome === 'present' ? (ties.note ? (IV.short(pr.effect) ? tr('present, so the interval uses a normal approximation and returned a nominal {lvl}% CI rather than 95%.', { lvl: IV.level(pr.effect) }) : tr('present, so the confidence interval is approximate.')) : tr('present.')) : tr('none.'))));
    return out;
  }
  function drawn(kit, X, p) {
    const { el, tr, PL } = kit, F = kit.root.TallyFigures, { D, T } = X;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    /* a holder's mean or share when holders were counted (each dot one vial), the measure as a share of yes per holder (job dead-paths-e2, review round 1) */
    const uw = R.unitWords(p, tr, PL().subj(p.plan.answers)), yTitle = uw.share ? uw.yTitle : `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`;
    if (isShare(p, kit, X.log) && kit.root.TallyShareFigure) return shareFigure(kit, X, p, uw);
    /* the same simple figure as the independent groups: a column of dots for each condition, the mean (the median for a rank test) beside them with its bracket; thin light-grey lines join the readings of each unit, drawn under the dots and the mean (Daniel, 29 Nov 2026 asked for the simpler figure, 2 Dec 2026 for the lines back as the figure standard for paired data) */
    const r = F.make({ ...R.joinedLook(X.rank, D.groups.map(g => g.name), X.log), titles: { x: D.groupCol || null } }, { groups: D.groups, yTitle });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const s = uw, n = D.groups[0].values.length;
    const legend = tr('{y} of each {one} in {b} and in {a} (n = {n} {many}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { y: yTitle, one: s.one, many: s.many, n, a: X.A, b: X.B,
      mid: X.rank ? tr('median') : X.log ? tr('geometric mean') : tr('mean'), bar: X.rank ? tr('quartiles') : tr('95% CI') });
    const main = el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend));
    const edit = el('button', { type: 'button', class: 'lnk', text: tr('Edit figure'), onclick: () => { const sh = kit.root.TallyShell; if (sh && sh.go) sh.go('figures'); } });
    const dp = diffPanel(kit, X, p);
    return dp ? el('div', { class: 'rfigs' }, main, dp, el('div', {}, edit)) : el('div', {}, main, edit);
  }
  /* a share of yes per holder (job share-figure-build, 6 Dec 2026; mockup "paired B", chosen by the evidence check
     tally/docs/jobs/share-figure-evidence-2026-12-06): one figure of two panels, in %. Left: every holder its own faint line, tied dots side
     by side, bold bars of the means (medians for the rank test) joined; no interval on a side (figures spec row 2, Cumming and Finch 2005). Right: each holder's difference in percentage points, the engine's estimate with its interval, a dashed 0. */
  function shareFigure(kit, X, p, uw) {
    const { el, tr } = kit, { D, rank } = X, e = X.pr.effect, ci = IV.ci95(e) || (Array.isArray(e.ci) && e.ci.every(Number.isFinite) ? e.ci : null), n = D.groups[0].values.length;
    const centre = X.pr.groups.map(g => (rank ? g.median : g.mean)), yT = tr('{y} (%)', { y: uw.yTitle });
    const r = kit.root.TallyShareFigure.paired({ names: [X.B, X.A], shares: D.groups.map(g => g.values), centre, yTitle: yT,
      diff: Number.isFinite(e.estimate) ? { at: e.estimate, lo: ci ? ci[0] : null, hi: ci ? ci[1] : null, title: tr('{a} minus {b} (percentage points)', { a: X.A, b: X.B }) } : null, label: yT });
    const v = { y: yT, one: uw.one, many: uw.many, n, a: X.A, b: X.B };
    const legend = rank ? (ci ? tr('{y} in each {one}, {b} and {a} (n = {n} {many}); tied dots sit side by side. Black bars: medians. Right: difference for each {one}; bar: Hodges-Lehmann estimate, bracket: its CI.', v)
      : tr('{y} in each {one}, {b} and {a} (n = {n} {many}); tied dots sit side by side. Black bars: medians. Right: difference for each {one}; bar: Hodges-Lehmann estimate.', v))
      : tr('{y} in each {one}, {b} and {a} (n = {n} {many}); tied dots sit side by side. Black bars: means. Right: difference for each {one}; bar: mean, bracket: 95% CI.', v);
    const edit = el('button', { type: 'button', class: 'lnk', text: tr('Edit figure'), onclick: () => { const sh = kit.root.TallyShell; if (sh && sh.go) sh.go('figures'); } });
    return el('div', {}, el('figure', { class: 'rfig', 'data-share': 'paired' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend)), edit);
  }
  /* the difference panel beside the paired figure (graph-choice rule G3; figures spec row 2), for all three tests (Daniel, 2 Dec 2026: "It should
     be built in, no?"): one dot per unit and a dashed line at no difference, from the 'diff' graph the figure builder uses. The line and its bracket
     are the engine's own estimate and interval, the ones the Result text prints: the mean difference (paired t-test), the Hodges-Lehmann estimate
     (signed-rank test; its interval at the level it reaches) and the ratio, each dot a unit's ratio (log test). No statistic is computed here. */
  /* the one source of the difference panel, for the Result page and the report (Word too): what to draw and its legend. o: { D, e, log, rank, A, B, du, one } */
  function diffParts(tr, o) {
    const { D, log, rank, e, A, B } = o;
    if (!e || !Number.isFinite(e.estimate)) return null;
    const du = o.du ? ` (${o.du})` : '', ci = Array.isArray(e.ci) && e.ci.length === 2 && e.ci.every(Number.isFinite) ? e.ci : null;
    const description = { graph: 'diff', key: { show: false }, comparisons: 'none' };
    const data = { groups: D.groups, paired: true, ratio: log, summary: { at: e.estimate, lo: ci ? ci[0] : null, hi: ci ? ci[1] : null },
      yTitle: log ? tr('{a} / {b} (ratio)', { a: A, b: B }) : noEmpty(tr('{a} − {b}{u}', { a: A, b: B, u: du })) };
    const v = { a: A, b: B, one: o.one, lvl: IV.short(e) ? IV.level(e) : '95' };
    const legend = log ? tr('Ratio {a} over {b} for each {one}. Each dot is one {one}. Bracket: ratio and 95% CI. Dashed line: a ratio of 1.', v)
      : rank ? (ci ? tr('Difference {a} minus {b} for each {one}. Each dot is one {one}. Bracket: Hodges-Lehmann estimate and {lvl}% CI. Dashed line: no difference.', v)
        : tr('Difference {a} minus {b} for each {one}. Each dot is one {one}. Line: Hodges-Lehmann estimate. Dashed line: no difference.', v))
      : tr('Difference {a} minus {b} for each {one}. Each dot is one {one}. Bracket: mean difference and 95% CI. Dashed line: no difference.', v);
    return { description, data, legend };
  }
  function diffPanel(kit, X, p) {
    const { el, tr, PL } = kit, F = kit.root.TallyFigures;
    const q = F && F.make ? diffParts(tr, { D: X.D, e: X.pr.effect, log: X.log, rank: X.rank, A: X.A, B: X.B, du: X.du, one: R.unitWords(p, tr, PL().subj(p.plan.answers)).one }) : null;
    if (!q) return null;
    const r = F.make(q.description, q.data);
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));   // a refused panel says why (Q244)
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 2.') + ' ' }), q.legend));
  }
  /* the report's Figure 2 (7 Dec 2026): the same parts, from the report's inputs; one measure only. -> { item, caption } or null */
  function diffReport(inp, pageW, kit) {
    const { tr } = kit, T = inp.test || {}, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
    if (inp.plan.measures.length !== 1 || !pr || !pr.ok || !r.input || (inp.notes || []).includes('values_are_holder_shares')) return null;
    const g = r.input.groups, PLn = kit.root.TallyPlan, u = inp.plan.unit || {};
    const q = diffParts(tr, { D: { groups: g.map(x => ({ name: x.name, values: x.values })) }, e: pr.effect, log: T.id === 'logpairedt', rank: T.id === 'wilcoxon', A: g[1].name, B: g[0].name,
      du: PLn && PLn.diffUnit ? PLn.diffUnit(m.unit) : m.unit, one: u.one || tr('unit') });
    return q ? { item: { description: Object.assign({ size: { h: 70 } }, q.description), data: q.data }, caption: q.legend } : null;
  }

  /* All the details: the descriptives and the Q-Q plot of the differences (t-tests) under "Your data", the Test column */
  function details(p, kit) {
    const { el, tr, kv } = kit, X = read(p, kit), { Rs, D, pr, T, log, rank, A, B } = X, t = pr.test, e = pr.effect;
    /* a share of yes per holder: values in %, differences in percentage points (job share-figure-build; dd -1 marks a share) */
    const sh = isShare(p, kit, log), dd = sh ? -1 : X.dd, f = (v, d) => (d === -1 ? kit.f(100 * v, 1) : kit.f(v, d));
    const u = sh ? '%' : X.u, du = sh ? tr('percentage points') : X.du;
    const lab = log ? tr('{a} / {b} (ratio)', { a: A, b: B }) : noEmpty(tr('{a} − {b} ({du})', { a: A, b: B, du: du }));
    const ciT = c => `${f(c[0], log ? 2 : dd)} ${tr('to')} ${f(c[1], log ? 2 : dd)}`;
    const heads = (rank ? [tr('Median ({u})', { u })] : log ? [tr('Geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u }), tr('95% CI of mean ({u})', { u })]).map(noEmpty);
    const data = [el('h3', { text: tr('Descriptives') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [D.groupCol || tr('Condition'), ...heads].map(x => el('th', { text: x })))),
        el('tbody', {}, D.order.map((g, i) => { const g1 = pr.groups[i], m = Rs.means && Rs.means[i] && Rs.means[i].result && Rs.means[i].result.effect;
          return el('tr', {}, el('td', { text: g }), ...(rank ? [el('td', { text: f(g1.median, dd) })] : log ? [el('td', { text: f(g1.geometricMean, dd) })]
            : [el('td', { text: f(g1.mean, dd) }), el('td', { text: f(g1.sd, dd) }), el('td', { text: m && m.ci ? ciT(m.ci) : '' })])); })))];
    const Ch = kit.root.Charts;
    if (!rank && Ch && Ch.qq && Ch.THEMES) {
      const d = D.groups[1].values.map((v, i) => (log ? Math.log(v) - Math.log(D.groups[0].values[i]) : (sh ? 100 : 1) * (v - D.groups[0].values[i])));
      const r = Ch.qq(d, Ch.THEMES.light, 300, 240, { yTitle: log ? tr('Difference between log values') : noEmpty(tr('Difference ({u})', { u: du })) });
      if (r && r.svg) data.push(el('h3', { text: tr('Normal Q-Q plot') }), el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }),
        el('figcaption', { text: tr('Normal Q-Q plot of the {n} differences ({a} minus {b}).', { n: d.length, a: A, b: B }) })));
    }
    const stat = rank ? `V = ${num(t.value)}` : `t(${t.df}) = ${f(t.value, 2)}`;
    const nD = pr.differences && pr.differences.n, reach = tr('{n} pairs', { n: nD });
    const shortWhy = (e, fmt) => (/_normal$/.test(String(e && e.method || ''))
      ? tr('approximate {lvl}% CI {lo} to {hi}; a 95% interval was not supplied by the normal approximation for this sample', { lvl: IV.level(e), lo: fmt(e.ci[0]), hi: fmt(e.ci[1]) })
      : IV.words(e, fmt, reach, tr));
    const est = [[lab, IV.short(e) ? `${f(e.estimate, dd)}, ${shortWhy(e, v => f(v, dd))}` : e.ci ? `${f(e.estimate, log ? 2 : dd)}, 95% CI ${ciT(e.ci)}` : f(e.estimate, dd)]];
    if (rank && pr.meanDifference) est.push([noEmpty(tr('Mean difference ({du})', { du: du })), `${f(pr.meanDifference.estimate, dd)}, 95% CI ${ciT(pr.meanDifference.ci)}`]);
    if (!rank && pr.differences) est.push([log ? tr('SD of the differences between log values') : noEmpty(tr('SD of the differences ({du})', { du: du })), f(pr.differences.sd, log ? 3 : dd)]);
    if (rank) est.push([tr('Estimator'), tr('Hodges-Lehmann estimate (a pseudo-median)')]);
    if (rank && e.ci) est.push([tr('Interval method'), hlHow(e, tr)]);
    const sd = pr.standardised;
    if (!rank && sd && Number.isFinite(sd.estimate)) est.push([tr('Hedges’ gz'), sd.ci ? `${f(sd.estimate, 2)}, 95% CI ${f(sd.ci[0], 2)} ${tr('to')} ${f(sd.ci[1], 2)}` : f(sd.estimate, 2)],
      [tr('Standardised by'), tr('the SD of the differences; not comparable with g of independent groups')]);
    /* the signed-rank test's matched-pairs rank-biserial correlation (job stats-g6-s1) */
    const pe = rank ? pairEffect(T, Rs.primary, tr) : null;
    if (pe) est.push([pe.name, peVal(pe, f, tr)]);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), planWords(Rs.primary.test, {}, tr)], [tr('Statistic'), stat], [tr('P value'), R.P.text(t.p, t.shown, t.belowFloor)],
        rank ? [tr('Method'), t.method === 'exact' ? tr('Exact') : tr('Normal approximation')] : null, Rs.planned ? [tr('Significance level'), String(Rs.planned.alpha)] : null]),
      el('h3', { text: tr('Estimate') }), kv(est)];
    return { data, test };
  }

  /* ---------------- the report's words (report-writer.js) ---------------- */
  /* D1 (families-r, 29 Nov 2026): the Hodges-Lehmann interval is exact or a normal approximation, as the engine's method says */
  const hlHow = (e, tr) => (/exact$/.test(String(e.method || '')) ? tr('Exact (achieved level {x}%)', { x: IV.level(e) }) : tr('Normal approximation'));
  const way2 = (test, res) => (isRank(test) && res && res.test ? way(test, res) : undefined);
  const first = (c, m) => c.results[m.key].primary.result;
  const report = {
    about(tid, prim, groups, { tr }) {
      return { rank: isRank(tid), control: '', testThe: tid === 'wilcoxon' ? tr('the Wilcoxon signed-rank test') : tr('the paired t-test'),
        testName: tid === 'wilcoxon' ? tr('Wilcoxon signed-rank test') : tid === 'logpairedt' ? tr('Paired t-test on log values') : tr('Paired t-test') };
    },
    /* the one pair, the second condition against the first; a ratio has no difference to give, only its direction */
    pairs(entry, names, { norm }) {
      const res = entry && entry.result;
      if (!res || !res.ok) return null;
      if (entry.test === 'logpairedt') return [norm(res.effect.of, NaN, null, res.test.p, names, res.effect.estimate - 1)];
      const p0 = norm(res.effect.of, res.effect.estimate, IV.ci95(res.effect), res.test.p, names, way2(entry.test, res));
      if (IV.short(res.effect)) p0.shortCi = { ci: res.effect.ci, level: res.effect.achievedLevel };
      return [p0];
    },
    rankWay: (test, res) => way2(test, res),
    overall(c, { tr, rich, merge, bound, P, fixed, fmtP, fmtT, R, inText }) {
      const out = [];
      c.measures.forEach((m, i) => {
        const t = R(c, m).primary.result.test, name = c.measures.length > 1 ? inText(m) + ' ' : '';
        if (i) out.push('; ');
        out.push(...(c.test === 'wilcoxon' ? rich('{name}V = {V}, {P} = {p}', { name, V: fixed(t.value, Number.isInteger(t.value) ? 0 : 1), P, p: fmtT(t) })
          : rich('{name}t({d}) = {t}, {P} = {p}', { name, d: t.df, t: fixed(t.value, 2), P, p: fmtT(t) })));
      });
      return bound(merge([(c.test === 'wilcoxon' ? tr('Wilcoxon signed-rank test') : tr('Paired t-test')) + ': ', ...out, '.']));
    },
    testRow(c, nP, { tr }) {
      return c.test === 'wilcoxon' ? tr('Wilcoxon signed-rank test, two-sided. It ranks the sizes of the differences within each {one} instead of using the values', { one: c.one })
        : c.test === 'logpairedt' ? tr('Paired t-test on log values, two-sided. It tests whether the typical ratio within each {one} is 1', { one: c.one })
        : tr('Paired t-test, two-sided. It tests whether the average difference within each {one} is zero', { one: c.one });
    },
    shapeRow: (c, { tr }) => tr('The Wilcoxon signed-rank test ranks the sizes of the differences, so it does not assume a normal shape. It does assume that the differences lie about evenly above and below their middle'),
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    diffFigure: diffReport,
    figure: T => ({ rank: T.id === 'wilcoxon', median: T.id === 'wilcoxon', welchPairs: false, unitLines: true }),
    /* Methods, first sentence: the pairs of readings on the same units */
    methodsFirst(c, { tr, rich, I }) {
      const pl = c.plan, who = c.who, v = { n: c.ledgerWords && Number.isInteger(c.entered) ? c.entered : c.ns[0], who, latin: pl.latin ? I(pl.latin) : '', ids: c.data.ids || '', a: c.groups[0], b: c.groups[1] };
      return rich(pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) were studied, each measured twice on the same unit, under {a} and under {b}.' : pl.latin ? '{n} {who} ({latin}) were studied, each measured twice, under {a} and under {b}.'
        : v.ids ? '{n} {who} ({ids}) were studied, each measured twice, under {a} and under {b}.' : '{n} {who} were studied, each measured twice, under {a} and under {b}.', v);
    },
    /* Results: the Result page's sentence, with the difference and its 95% interval, then the effect size */
    resultsText(c, { tr, rich, merge, bound, P, fixed, fmtP, fmtT, fmtR, R, cap }) {
      const out = [], A = c.groups[1], B = c.groups[0];
      c.measures.forEach((m, i) => {
        const r = first(c, m), t = r.test, e = r.effect, w = way(c.test, r), d = Number.isInteger(m.decimals) ? Math.max(2, m.decimals) : 3, u = m.unit && m.unit !== '%' ? '\u00a0' + m.unit : m.unit || '';
        const name = m.name, lead = t.p < c.alpha ? (w > 0 ? tr('{name} was higher in the {a} readings than in the {b} readings', { name, a: A, b: B }) : w < 0 ? tr('{name} was lower in the {a} readings than in the {b} readings', { name, a: A, b: B }) : tr('{name} differed between {b} and {a}', { name, a: A, b: B }))
          : tr('{name} did not differ significantly between {b} and {a}', { name, a: A, b: B });
        const e95 = IV.ci95(e), ci = e95 ? tr(', 95% CI {lo} to {hi}', { lo: fixed(e95[0], c.test === 'logpairedt' ? 2 : d), hi: fixed(e95[1], c.test === 'logpairedt' ? 2 : d) })
          : IV.short(e) ? tr(', approximate {lvl}% CI {lo} to {hi}', { lvl: IV.level(e), lo: fixed(e.ci[0], c.test === 'logpairedt' ? 2 : d), hi: fixed(e.ci[1], c.test === 'logpairedt' ? 2 : d) }) : '';
        const est = c.test === 'wilcoxon' ? tr('Hodges-Lehmann shift, {a} minus {b}: {x}{u}{ci}', { a: A, b: B, x: fixed(e.estimate, d), u, ci })
          : c.test === 'logpairedt' ? tr('ratio {a} over {b}: {x}{ci}', { a: A, b: B, x: fixed(e.estimate, 2), ci })
          : tr('mean difference, {a} minus {b}: {x}{u}{ci}', { a: A, b: B, x: fixed(e.estimate, d), u, ci });
        const stat = c.test === 'wilcoxon' ? 'V = ' + fixed(t.value, Number.isInteger(t.value) ? 0 : 1) : tr('t({df}) = {t}', { df: t.df, t: fixed(t.value, 2) });
        const sd = r.standardised;
        out.push(...(i ? [' '] : []), ...bound(rich('{lead} ({est}; {stat}, {ex}{P} = {p}).', { lead, est, stat, ex: t.method === 'exact' ? tr('exact') + ' ' : '', P, p: (fmtR || fmtT)(t) })));
        if (c.test !== 'wilcoxon' && sd && Number.isFinite(sd.estimate)) out.push(' ', ...rich('Hedges\u2019 g for paired data was {g}{ci}.', { g: fixed(sd.estimate, 2), ci: sd.ci ? tr(' (95% CI {lo} to {hi})', { lo: fixed(sd.ci[0], 2), hi: fixed(sd.ci[1], 2) }) : '' }));
      });
      return merge(out);
    },
    figureCaption(c, { tr, list, withUnit }) {
      const which = c.measures.length > 1 ? list(c.measures.map(withUnit)) : c.measures[0] ? c.measures[0].name : '', who = c.who;
      return tr('{which} of {who} under {a} and under {b} (n = {n} {many}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { which, who, a: c.groups[0], b: c.groups[1], n: c.ns[0], many: c.many, one: c.one, mid: c.test === 'wilcoxon' ? tr('median') : c.test === 'logpairedt' ? tr('geometric mean') : tr('mean'), bar: c.test === 'wilcoxon' ? tr('quartiles') : tr('95% CI') });
    },
    /* the rows of "Assumption checks and what was found" (the missing-values row follows) */
    checkRows(c, { tr, rich, merge, bound, P, fixed, fmtP, R, inText, row }) {
      const ms = c.measures, rows = [row(tr('Pairing'), tr('Each {one} was measured under both conditions, and the test works on each {one}’s own difference', { one: c.one }))];
      const each = f => merge(ms.flatMap((m, i) => [i ? '; ' : '', ...(ms.length > 1 ? [inText(m) + ': '] : []), ...f(first(c, m), m)]));
      if (c.test === 'wilcoxon') {
        rows.push(row(tr('Shape of the data'), tr('The Wilcoxon signed-rank test ranks the sizes of the differences, so it does not assume a normal shape. It does assume that the differences lie about evenly above and below their middle')));
        rows.push(row(tr('Smallest possible P'), each(r => { const k = (r.checks || []).find(x => x.id === 'smallest_possible_p');
          return k ? [tr('{p} with {n} non-zero differences; {what}', { p: small(k.value), n: r.test.n, what: k.outcome === 'can_reach_alpha' ? tr('P below {a} could be reached', { a: c.alpha }) : tr('P below {a} cannot be reached', { a: c.alpha }) })] : [tr('not known')]; })));
        rows.push(row(tr('Ties'), each(r => { const k = (r.checks || []).find(x => x.id === 'ties_or_zeros');
          return [k ? (k.outcome === 'present' ? (k.note ? (IV.short(r.effect) ? tr('Tied or zero differences are present, so the interval uses a normal approximation and returned a nominal {lvl}% CI rather than 95%', { lvl: IV.level(r.effect) }) : tr('Tied or zero differences are present, so the confidence interval is approximate')) : tr('Tied or zero differences are present')) : tr('No tied or zero differences')) : tr('not known')]; })));
      } else {
        rows.push(row(tr('Normality'), bound(each((r, m) => {
          const k = (r.checks || []).find(x => x.method === 'shapiro_wilk'), n = r.differences ? r.differences.n : c.ns[0];
          if (!k) return [tr('Shapiro-Wilk on the differences: not known. Until it is run, the report does not say the differences are normal')];
          if (k.outcome === 'not_run') return [tr('Shapiro-Wilk on the differences: not run. {needs} or more pairs are needed to judge the shape, and there are {n}', { needs: k.needs, n: k.n })];
          if (k.outcome === 'not_computable') return [tr('Shapiro-Wilk on the differences: not run. With {n} pairs this check cannot tell a normal shape from another', { n })];
          return rich('Shapiro-Wilk on the differences: W = {w}, {P} = {p}. {meaning}', { w: fixed(k.value, 2), P, p: fmtP(k.p), meaning: k.outcome === 'no_departure'
            ? tr('The differences did not depart significantly from a normal shape. With {n} pairs this check can miss a departure', { n })
            : tr('The differences departed significantly from a normal shape. {test} was kept, because Tally does not switch tests on a pre-test', { test: c.testName }) });
        }))));
      }
      rows.push(row(tr('Several comparisons'), tr('Only one comparison is made, so no adjustment was needed')));
      return rows;
    },
    /* the rows that close "Effect sizes" */
    effectExtra(c, { tr, fixed, R, inText, row }) {
      const ms = c.measures, rows = [], each = f => ms.map((m, i) => (ms.length > 1 ? (i ? inText(m) : m.name) + ' ' : '') + f(first(c, m))).join('; ');
      const ci = (e, n) => (IV.short(e)
        ? '(' + (/_normal$/.test(String(e && e.method || ''))
          ? tr('approximate {lvl}% CI {lo} to {hi}; a 95% interval was not supplied by the normal approximation for this sample', { lvl: IV.level(e), lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2) })
          : IV.words(e, v => fixed(v, 2), tr('{n} pairs', { n }), tr)) + ')'
        : e && Array.isArray(e.ci) ? tr('(95% CI {lo} to {hi})', { lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2) }) : tr('(no 95% CI)'));
      if (c.test === 'logpairedt') rows.push(row(tr('Ratio'), each(r => tr('{a} over {b}: {x} {ci}', { a: c.groups[1], b: c.groups[0], x: fixed(r.effect.estimate, 2), ci: ci(r.effect, r.differences && r.differences.n) }))));
      if (c.test === 'wilcoxon') rows.push(row(tr('Median shift'), tr('{list}. The Hodges-Lehmann estimate: the median of the pairwise averages (Walsh averages, including self-pairs) of the non-zero differences',
        { list: each(r => tr('{x} {ci}', { x: fixed(r.effect.estimate, 2), ci: ci(r.effect, r.differences && r.differences.n) })) })),
        row(tr('Interval method'), each(r => r.effect && Array.isArray(r.effect.ci) ? hlHow(r.effect, tr) : tr('no interval'))));
      /* the matched-pairs rank-biserial correlation with its interval (job stats-g6-s1, row 6.5) */
      if (c.test === 'wilcoxon') rows.push(row(tr('Matched-pairs rank-biserial correlation'), tr('{list}. The share of the rank sum of the differences that is positive less the share that is negative, from −1 to 1',
        { list: ms.map((m, i) => (ms.length > 1 ? (i ? inText(m) : m.name) + ' ' : '') + (() => { const pe = pairEffect('wilcoxon', R(c, m).primary, tr);
          return pe ? (pe.ci ? peVal(pe, fixed, tr) : tr('{x} {ci}', { x: peVal(pe, fixed, tr), ci: tr('(no 95% CI)') })) : tr('not known'); })()).join('; ') })));
      else rows.push(row(tr('Hedges’ g for paired data'), tr(c.test === 'logpairedt'
        ? '{list}. The mean within-pair log difference divided by the SD of the log differences, with a small-sample correction; not comparable with g of independent groups'
        : '{list}. The mean difference divided by the SD of the differences, with a small-sample correction; not comparable with g of independent groups',
        { list: each(r => (r.standardised && Number.isFinite(r.standardised.estimate) ? tr('{x} {ci}', { x: fixed(r.standardised.estimate, 2), ci: ci(r.standardised) }) : tr('not known'))) })));
      return rows;
    },
  };

  R.register({ id: 'paired', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, perUnit, report });
})(typeof window !== 'undefined' ? window : globalThis);

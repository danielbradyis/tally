// The independent-groups family (job result-registry, 29 Nov 2026; moved unchanged from engine-adapter.js and
// result.js): Welch's t-test and the Mann-Whitney test for two groups, Welch's ANOVA (then Welch's t-test for each
// pair or each group against one, Holm-adjusted) and the Kruskal-Wallis test (then Dunn's test, Holm-adjusted) for
// three or more; the rank test and the permutation test as extra checks, the power, and each group's mean with its
// 95% t interval (onesample against 0). Numbers come only from the engine. The contract: families/registry.js.
// Job fam-1 (29 Nov 2026) adds their variants: Student's t-test, one-way ANOVA (then Tukey-Kramer for every pair), and
// Welch's t-test and Welch's ANOVA on log values, whose results are ratios of geometric means (each group's geometric
// mean with its 95% interval from logonesample against 1; the permutation test on the log values).
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const REG = R;   /* the registry; R is the result inside view() */
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const lowName = t => R.lowName(t);   /* a sheet name in a sentence (registry.js; trial-gaps b) */
  if (!R) return;
  const IV = R.interval;   /* the Hodges-Lehmann interval's true level (registry.js interval) */
  /* the planned tests: groups 2, exactly two; 3, three or more. extra: the extra checks the plan lists (moved from plan.js EXTRA) */
  const TESTS = {
    welch: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    mannwhitney: { input: { kind: 'groups', groups: 2 }, extra: ['permutation'], report: true },
    welchanova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true },
    kruskal: { input: { kind: 'groups', groups: 3 }, extra: ['permutation'], report: true },
    student: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    logwelch: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    anova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true },
    logwelchanova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true },
  };
  const NAMES = { welchanova: "Welch's ANOVA", welch: "Welch's t-test", kruskal: 'Kruskal-Wallis test', mannwhitney: 'Mann-Whitney test', permutation: 'Permutation test',
    student: "Student's t-test", anova: 'One-way ANOVA', logwelch: "Welch's t-test on log values", logwelchanova: "Welch's ANOVA on log values" };
  /* job fam-1's tests; the two on log values give ratios of geometric means */
  const VARIANT = new Set(['student', 'anova', 'logwelch', 'logwelchanova']);
  const isLog = T => T === 'logwelch' || T === 'logwelchanova';
  const PW = R.P;   /* P as every Result page writes it (registry.js P) */
  /* job stats-g6-s1 (rows 6.2 to 6.5, 6.7): the test's own standardised effect sizes, the engine's, each with its interval; which ones is set by
     the test (chosen before the data), never by the data: two groups Hedges' g on the pooled SD (the raw difference with its CI comes first, in
     the words above it); one-way ANOVA omega squared, less biased upward than eta squared (the details give both; the interval is the engine's
     noncentral F interval of the population value, which both estimate); Mann-Whitney the rank-biserial correlation (Cliff's delta, from the
     engine's rankbiserial door, runs above) and the probability of superiority; Kruskal-Wallis epsilon squared (no interval built).
     prim: the planned run { test, result, rankBiserial? }. -> [{ key, name, est, ci }] */
  function effects(T, prim, tr) {
    const pr = prim && prim.result, out = [], fin = v => typeof v === 'number' && Number.isFinite(v), iv = e => (e && Array.isArray(e.ci) && e.ci.length === 2 && e.ci.every(fin) ? e.ci : null);
    if (!pr || !pr.ok) return out;
    if (T === 'welch' || T === 'student' || T === 'logwelch') { const g = pr.standardised; if (g && fin(g.estimate)) out.push({ key: 'g', name: isLog(T) ? tr("Hedges' g on log values (pooled SD)") : tr("Hedges' g (pooled SD)"), est: g.estimate, ci: iv(g) }); }
    /* omega squared below 0 is shown as 0 by the engine (clampedAtZero), and the page says so (fix round 1) */
    if (T === 'anova' && pr.variance && fin(pr.variance.omegaSquared)) out.push({ key: 'omega', name: tr('Omega squared'), est: pr.variance.omegaSquared, ci: iv(pr.variance), notes: pr.variance.clampedAtZero === true ? [tr('below 0, shown as 0')] : [] });
    if (T === 'mannwhitney') {
      const rb = prim.rankBiserial && prim.rankBiserial.result, e = rb && rb.ok ? rb.effect : null, sp = pr.superiority;
      if (e && fin(e.estimate) && sp && sameOf(e.of, sp.of)) out.push({ key: 'rb', name: tr("Rank-biserial correlation (Cliff's delta)"), est: e.estimate, ci: iv(e), notes: REG.ivNotes(e, tr) });
      if (sp && fin(sp.estimate) && pr.effect && sameOf(sp.of, pr.effect.of)) out.push({ key: 'ps', name: tr('Probability of superiority'), est: sp.estimate, ci: iv(sp), notes: REG.ivNotes(sp, tr) });
    }
    if (T === 'kruskal' && pr.effect && pr.effect.kind === 'epsilon_squared' && fin(pr.effect.estimate)) out.push({ key: 'eps', name: tr('Epsilon squared'), est: pr.effect.estimate, ci: null });
    return out;
  }
  /* "0.42 (95% CI 0.10 to 0.66; interval checked by simulation only)": the value, its interval and what the engine says of it (notes, fix round 1) */
  const effVal = (x, f, tr) => { const n = (x.notes || []).join('; ');
    return x.ci ? (n ? tr('{e} (95% CI {lo} to {hi}; {n})', { e: f(x.est, 2), lo: f(x.ci[0], 2), hi: f(x.ci[1], 2), n }) : tr('{e} (95% CI {lo} to {hi})', { e: f(x.est, 2), lo: f(x.ci[0], 2), hi: f(x.ci[1], 2) }))
      : n ? tr('{e} ({n})', { e: f(x.est, 2), n }) : f(x.est, 2); };
  /* one sentence an effect size: "Hedges' g was 0.56 (95% CI -0.07 to 1.19; pooled SD)." (what it is standardised by moves into the bracket) */
  const effSentence = (x, f, tr) => {
    const m = /^(.*?) \((.*)\)$/.exec(x.name), base = m ? m[1] : x.name, inner = [x.ci ? tr('95% CI {lo} to {hi}', { lo: f(x.ci[0], 2), hi: f(x.ci[1], 2) }) : '', m ? m[2] : '', ...(x.notes || [])].filter(Boolean).join('; ');
    return tr('{name} was {e}{b}.', { name: base, e: f(x.est, 2), b: inner ? ' (' + inner + ')' : '' });
  };

  /* the planned test, the extra checks, the power and each group's mean, for groups = [{ name, values, holders? }].
     unit: what the hand-over says of the unit (handover.js). The rank test reads the unit as the planned test does. The
     doors behind the permutation test, the power and the group means read no unit (they would count rows), so with
     several rows in a unit they are not run on rows: { test, result: null, reason: 'does_not_read_the_unit' }. */
  async function runs(A, id, input, options, unit, call) {
    const k = input.length, opt = options && options.duplicates ? { duplicates: options.duplicates } : undefined;
    /* several rows in one unit: averaged by the planned test, or refused by it (an id typed twice) */
    let shared = !!(unit && (unit.averaged || (Number.isFinite(unit.n) && Number.isFinite(unit.rows) && unit.n < unit.rows))), bare = input.map(x => ({ name: x.name, values: x.values }));
    /* with the engine's own unit means (A.unitRows, once the pack hands it over) those three run on one value per unit */
    if (shared && unit.averaged && A && typeof A.unitRows === 'function' && input.every(x => Array.isArray(x.holders))) {
      const m = input.map(x => A.unitRows(x.holders, 'average', [{ values: x.values, how: 'mean' }]));
      if (m.every(r => !r.reason)) { bare = input.map((x, i) => ({ name: x.name, values: m[i].cols[0] })); shared = false; }
    }
    /* a test that reads no unit (Student's t-test, one-way ANOVA) has one value per unit from the hand-over already (handover.js rule 3):
       nothing is shared any more, when there are as many values as the hand-over counted units */
    if (shared && unit.averaged === true && input.every(x => !Array.isArray(x.holders)) && input.reduce((s, x) => s + x.values.length, 0) === unit.n) shared = false;
    const noUnit = (test, extra) => Object.assign({ test, result: null, reason: 'does_not_read_the_unit' }, extra || {});
    const primary = await call(A, id, input, options);
    /* job stats-g6-s1 (row 6.5): the Mann-Whitney test's rank-biserial correlation (Cliff's delta) with its interval, the engine's rankbiserial
       door on the same groups and unit (its holders read as the planned test reads them); kept beside the planned result */
    if (id === 'mannwhitney' && primary.result && primary.result.ok) primary.rankBiserial = await call(A, 'rankbiserial', input, opt);
    const robustness = [];
    const rank = k === 2 ? 'mannwhitney' : 'kruskal';
    if (id !== rank) robustness.push(await call(A, rank, input, opt));
    /* a test on log values: the permutation test on the log values too, and each group's geometric mean (logonesample against 1) */
    const log = isLog(id), mean1 = log ? 'logonesample' : 'onesample';
    robustness.push(shared ? noUnit('permutation') : await call(A, 'permutation', log ? bare.map(x => ({ name: x.name, values: x.values.map(Math.log) })) : bare));
    const power = shared ? noUnit('power') : await call(A, 'power', bare);
    const means = [];
    for (const x of bare) means.push(Object.assign({ name: x.name }, shared ? noUnit(mean1) : await call(A, mean1, { name: x.name, values: x.values }, { value: log ? 1 : 0 })));
    return { primary, robustness, power, means };
  }
  /* input: the hand-over's groups [{ name, values, holders? }] */
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    return (TESTS[id].input.groups === 2) !== (input.length === 2) ? 'test_does_not_fit_the_groups' : null;
  };
  /* the plan (plan.js): the flow's choice c runs exactly as chosen, one factor, the groups of the plan, nothing added
     (no start value, no further terms, no holder means, no repeats, one main result); the log scale only for a test on
     log values; one-way ANOVA compares every pair (Tukey-Kramer), so never each group against a named one */
  const plans = (c, g) => {
    const k = c.k || g.length;
    return c.factors === 'one' && k === g.length && k >= 2 && (k === 2) === (TESTS[c.id].input.groups === 2)
      && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.blocks && !c.sexWithin && !c.log === !isLog(c.id) && !c.reps && !c.period && !c.mixed && !c.family
      && !(c.id === 'anova' && c.follow === 'control' && c.controlNamed !== false);
  };
  function planWords(id, { control, on }, tr) {
    const many = control ? tr("for each group against {c} with Holm's correction, two-sided", { c: control }) : tr("for each pair with Holm's correction, two-sided");
    return id === 'welchanova' ? tr("Welch's ANOVA{on}, then Welch's t-test {many}", { on, many })
      : id === 'welch' ? tr("Welch's t-test{on}, two-sided", { on })
      : id === 'kruskal' ? tr("Kruskal-Wallis test, then Dunn's test {many}", { many })
      : id === 'mannwhitney' ? tr('Mann-Whitney test, two-sided')
      : id === 'student' ? tr("Student's t-test{on}, two-sided", { on })
      : id === 'logwelch' ? tr("Welch's t-test on log values{on}, two-sided", { on })
      : id === 'anova' ? tr('One-way ANOVA{on}, then the Tukey-Kramer comparison of each pair, two-sided', { on })
      : id === 'logwelchanova' ? tr("Welch's ANOVA on log values{on}, then Welch's t-test on log values {many}", { on, many }) : '';
  }
  /* the engine's own record pr is the plan an's (result.js run): the level, two sides and, with three or more groups, the
     comparisons: Holm and which ones, as result.js checks them, and for one-way ANOVA Tukey-Kramer over every pair */
  const plannedAs = (an, pr) => {
    const fam = (pr.effect && pr.effect.family) || pr.follow || null, names = (pr.groups || []).map(x => x.name);
    const how = !!fam && (an.id === 'anova' ? fam.adjustment === 'tukey_kramer' && fam.of === 'all_pairs' && !an.control
      : /^holm/.test(String(fam.adjustment)) && (an.control ? fam.control === names.indexOf(an.control) : fam.control == null));
    return pr.test.alpha === an.alpha && pr.test.sided === 'two' && (an.k < 3 || (how && (fam.pairs || pr.effect.pairs).length === an.pairs));
  };
  /* the planned comparisons: with three or more groups each against the first (the flow's "control") or every pair, else the one pair */
  const planCompares = (c, g, k, canRun) => {
    /* each against one only when the user named that one (qflow.js controlNamed); a plan from before the flag kept its control */
    const control = canRun && k > 2 && c.follow === 'control' && c.controlNamed !== false ? g[0] : '';
    return { control, pairs: k > 2 ? (control ? k - 1 : k * (k - 1) / 2) : 1 };
  };
  /* a plan from before the question flow: the Welch family by the number of groups */
  const oldPlan = k => (k === 2 ? 'welch' : 'welchanova');

  /* A-3: the result in words, the table and the figure */
  function view(p, kit) {
    const { el, tr, trn, PL, pTxt, list, cap } = kit, f = (v, d) => kit.f(v, d).replace('-', '−');
    const R = p.result, D = R.data, a = p.plan.answers, s = PL().subj(a), pr = R.primary.result, u = D.unitShort, du = PL().diffUnit(D.unit);
    const dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2));
    const T = R.primary.test, rank = T === 'kruskal' || T === 'mannwhitney', alpha = (R.planned && R.planned.alpha) || a.alpha || 0.05;
    const name = i => D.order[i], log = isLog(T), pv = pick(T, pTxt);
    /* the comparisons the engine made: every pair or each group against one (three or more groups), else the one pair */
    const pairs = T === 'welchanova' || T === 'logwelchanova' ? pr.effect.pairs : T === 'anova' ? tukey(pr) : T === 'kruskal' ? pr.follow.pairs.map(x => ({ of: x.of, estimate: x.effect.estimate, ci: x.effect.ci, method: x.effect.method, achievedLevel: x.effect.achievedLevel, pHolm: x.pHolm, pHolmShown: x.pHolmShown, src: x }))
      : [{ of: pr.effect.of, estimate: pr.effect.estimate, ci: pr.effect.ci, method: pr.effect.method, achievedLevel: pr.effect.achievedLevel, pHolm: pr.test.p, pHolmShown: pr.test.shown, belowFloor: pr.test.belowFloor, src: pr.effect }];
    /* the result in words, as a paper's Results: one sentence a comparison, the direction in the verb, the signed difference named in the brackets */
    const E = effects(T, R.primary, tr), eff = E.map(x => effSentence(x, f, tr));
    const m0 = D.measure.charAt(0).toUpperCase() + D.measure.slice(1);
    /* "on" a diet only when the groups were given something; "in" for groups that are what the ones measured were, such as sex or strain (result.js groupsGiven) */
    const on = D.given !== false;
    /* which way: a rank test's from its ranks, as the report says it (rankWay below, the report's own; a typical difference of
       0 with tied values said "lower on Blend"; job rank-words, 29 Nov 2026), any other test's from its difference */
    const way = x => { const w = rank ? rankWay(T, pr, x.src, D.order) : NaN; return Number.isFinite(w) && w !== 0 ? w : log ? x.estimate - 1 : x.estimate; };
    const adj = T === 'welchanova' || T === 'logwelchanova' || T === 'anova' || T === 'kruskal';
    const text = [];
    if (['welchanova', 'kruskal', 'logwelchanova', 'anova'].includes(T)) {
      const v = { m: m0, k: D.order.length, p: pv(pr.test.p, pr.test.shown, pr.test.belowFloor) };
      text.push(PW.bound(pr.test.p < alpha ? tr('{m} differed among the {k} groups (overall test, P = {p}).', v) : tr('{m} did not differ significantly among the {k} groups (overall test, P = {p}).', v)));
    }
    for (const x of pairs) {
      const v = { m: m0, b: name(x.of[0]), a: name(x.of[1]), d: f(x.estimate, dd), du: du ? ' ' + du : '', lo: f(x.ci && x.ci[0], dd), hi: f(x.ci && x.ci[1], dd), p: pv(x.pHolm, x.pHolmShown, x.belowFloor) };
      /* a ratio of geometric means, to two decimals as the paired test on log values gives it */
      if (log) Object.assign(v, { d: f(x.estimate, 2), lo: f(x.ci && x.ci[0], 2), hi: f(x.ci && x.ci[1], 2) });
      /* a rank interval of under 95% is not worded as a 95% CI; the details give it with its level */
      const ci = IV.short(x) ? '' : tr(', 95% CI {lo} to {hi}', v);
      const what = log ? tr('ratio of geometric means, {b} over {a}: {d}', v) : rank ? (T === 'mannwhitney' ? tr('Hodges-Lehmann estimate of the difference, {b} minus {a}: {d}{du}', v) : tr('typical difference, {b} minus {a}: {d}{du}', v)) : tr('mean difference, {b} minus {a}: {d}{du}', v);
      /* a rank test names each group's median, the higher group first: a shift of 0 beside "higher" is read from the medians */
      const mi = [x.of[0], x.of[1]], md = (way(x) > 0 ? mi : [mi[1], mi[0]]).map(i => ({ n: name(i), v: pr.groups && pr.groups[i] ? pr.groups[i].median : NaN })), meds = rank && md.every(q => Number.isFinite(q.v)) ? tr('medians, {g1} {v1}, {g2} {v2}; ', { g1: md[0].n, v1: f(md[0].v, dd) + v.du, g2: md[1].n, v2: f(md[1].v, dd) + v.du }) : '';
      const pp = adj ? tr('adjusted P = {p}', v) : tr('P = {p}', v);
      const dir = x.pHolm < alpha ? (way(x) > 0 ? (on ? tr('higher on {b} than on {a}', v) : tr('higher in the {b} group than in the {a} group', v)) : (on ? tr('lower on {b} than on {a}', v) : tr('lower in the {b} group than in the {a} group', v))) : '';
      text.push(PW.bound(dir ? tr('{m} was {dir} ({meds}{what}{ci}; {pp}).', { m: m0, dir, meds, what, ci, pp }) : on ? tr('{m} did not differ significantly between {a} and {b} ({meds}{what}{ci}; {pp}).', { m: m0, a: v.a, b: v.b, meds, what, ci, pp }) : tr('{m} did not differ significantly between the {a} and {b} groups ({meds}{what}{ci}; {pp}).', { m: m0, a: v.a, b: v.b, meds, what, ci, pp })));
    }
    const heads = (rank ? [REG.medHead(u, tr)] : log ? [tr('Geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u })]).map(REG.noEmpty);   /* no empty brackets when the sheet names no unit */
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Group'), D.holder || (!PL().unitIsHolder(a) && s.many === tr('subjects') ? 'n' : cap(PL().unitIsHolder(a) ? tr('cages') : s.many)), ...heads].map(t => el('th', { text: t })))),
      el('tbody', {}, D.order.map((g, i) => el('tr', {}, el('td', { text: g }), el('td', { text: String(pr.groups[i].n) }), ...(rank ? [REG.medCell(pr.groups[i].median, D.groups[i].values, v => f(v, dd), tr)] : (log ? [pr.groups[i].geometricMean] : [pr.groups[i].mean, pr.groups[i].sd]).map(v => f(v, dd))).map(v => el('td', { text: v }))))));
    const figure = drawn(kit, D, a, s, T === 'welch' || (T === 'welchanova' && !(R.planned && R.planned.control)), rank, log);
    return { words: [...text, ...eff], after: eff.length, table, figure };
  }

  /* P on the page: job fam-1's tests through the shared P words (registry.js P: powers of ten, the floor as a bound); the
     four tests before them keep the page's own pTxt, as their released pages show it */
  const pick = (T, pTxt) => (VARIANT.has(T) ? (p, shown, below) => PW.text(p, shown, below) : (p, shown) => pTxt(p, shown));
  /* one-way ANOVA's pairs, Tukey-Kramer: the adjusted P in the place of the Holm P of the other tests */
  const tukey = pr => pr.effect.pairs.map(x => ({ of: x.of, estimate: x.estimate, ci: x.ci, pHolm: x.p, pHolmShown: x.shown, belowFloor: x.belowFloor, src: x }));

  /* welchPairs: the brackets above the figure are Welch's t-test for each pair, Holm-adjusted (the figure code's own);
     they are drawn only when that is the planned comparison */
  /* a rank test's figure draws what its table lists: the median, with the quartiles as the bracket (7 Dec 2026; the legend said mean and 95% CI beside a table of medians);
     a log test's figure draws what its table lists: the geometric mean mark (no arithmetic mean bracket beside a table of geometric means) */
  function drawn(kit, D, a, s, welchPairs, rank, log) {
    const { el, tr, PL } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const yTitle = `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`;
    const r = F.make({ graph: 'dots', key: { show: false }, comparisons: welchPairs ? 'pairs' : 'none', ...(rank ? { average: 'median', intervals: 'quartiles' } : log ? { average: 'geometric', intervals: 'none' } : null), titles: { x: D.groupCol || null } }, { groups: D.groups, yTitle });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const n = D.groups.map(g => g.values.length), same = n.every(x => x === n[0]);
    const unitMany = PL().unitIsHolder(a) ? tr('cages') : s.many;
    const perGroup = D.order.map((g, i) => `${g} n = ${n[i]}`).join(', ');
    /* the legend's "by" is the user's own column (the x-axis title), never a fixed word (job figure-words, 5 Dec 2026; Daniel: "The figure title is incorrect. it must be built from the answers") */
    const given = a.given && !a.flow ? a.given : D.groupCol && D.groupCol !== tr('Group') ? R.lowName(D.groupCol) : tr('group');
    const mid = rank ? tr('median and quartiles') : tr('mean and 95% CI');
    const legend = (log
      ? (D.holder
        ? tr('{y} of {many} by {given}. Each dot is one {one}, the mean of its {many} ({n}). Bold mark: geometric mean.', { y: yTitle, many: s.many, given, one: D.holder.toLowerCase(), n: same ? tr('n = {n} per {g}', { n: n[0], g: given }) : perGroup })
        : tr('{y} of {many} by {given}. Each dot is one {one} ({n}). Bold mark: geometric mean.', {
          y: yTitle, many: s.many, given, one: PL().unitIsHolder(a) ? tr('cage') : s.one, n: same ? tr('n = {n} {u} per {g}', { n: n[0], u: unitMany, g: given }) : perGroup }))
      : (D.holder
        ? tr('{y} of {many} by {given}. Each dot is one {one}, the mean of its {many} ({n}). Bracket: {mid}.', { y: yTitle, many: s.many, given, mid, one: D.holder.toLowerCase(), n: same ? tr('n = {n} per {g}', { n: n[0], g: given }) : perGroup })
        : tr('{y} of {many} by {given}. Each dot is one {one} ({n}). Bracket: {mid}.', {
          y: yTitle, many: s.many, given, mid, one: PL().unitIsHolder(a) ? tr('cage') : s.one, n: same ? tr('n = {n} {u} per {g}', { n: n[0], u: unitMany, g: given }) : perGroup })))
      + (welchPairs ? ' ' + (D.groups.length > 2 ? tr("P values above are from Welch's t-test for each pair, Holm-adjusted.") : tr("The P value above is from Welch's t-test.")) : '');
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
  }

  /* A-3b: the descriptives and the assumption check under "Your data", and the Test column */
  function details(p, kit) {
    const { el, tr, PL, f, pTxt, kv } = kit;
    const R = p.result, D = R.data, pr = R.primary.result, u = D.unitShort, dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2));
    const T = R.primary.test, rank = T === 'kruskal' || T === 'mannwhitney', ctl = R.planned && R.planned.control;
    /* a ratio of geometric means to two decimals; P through the shared words for job fam-1's tests */
    const log = isLog(T), ed = log ? 2 : dd, pv = pick(T, pTxt);
    /* the interval of a pair: 95% CI, or (a rank interval the sample cannot take to 95%) its true level and why */
    const ivWords = x => (IV.short(x) ? IV.words(x, v => f(v, dd), tr('{a} and {b} values', { a: pr.groups[x.of[0]].n, b: pr.groups[x.of[1]].n }), tr) : `95% CI ${f(x.ci[0], ed)} ${tr('to')} ${f(x.ci[1], ed)}`);
    const data = [
      el('h3', { text: tr('Descriptives') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Group'), 'n', ...(rank ? [tr('Median ({u})', { u })] : log ? [tr('Geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u })]), log ? tr('95% CI of geometric mean ({u})', { u }) : tr('95% CI of mean ({u})', { u })].map(REG.noEmpty).map(t => el('th', { text: t })))),
        el('tbody', {}, D.order.map((g, i) => { const m = R.means[i] && R.means[i].result && R.means[i].result.effect; return el('tr', {}, el('td', { text: g }), el('td', { text: String(pr.groups[i].n) }), ...(rank ? [pr.groups[i].median] : log ? [pr.groups[i].geometricMean] : [pr.groups[i].mean, pr.groups[i].sd]).map(v => el('td', { text: f(v, dd) })), el('td', { text: m && m.ci ? `${f(m.ci[0], dd)} ${tr('to')} ${f(m.ci[1], dd)}` : '' })); }))),
      ...checksBlock(pr, kit)];
    const pairs = T === 'welchanova' || T === 'logwelchanova' ? pr.effect.pairs : T === 'anova' ? tukey(pr) : T === 'kruskal' ? pr.follow.pairs.map(x => ({ of: x.of, estimate: x.effect.estimate, ci: x.effect.ci, pHolm: x.pHolm, pHolmShown: x.pHolmShown })) : [];
    const one = T === 'welch' || T === 'mannwhitney' || T === 'student' || T === 'logwelch' ? pr.effect : null;
    /* the label of a pair: a difference in the measure's unit, or a ratio */
    const lab = x => (log ? tr('{a} / {b} (ratio)', { a: D.order[x.of[0]], b: D.order[x.of[1]] }) : `${D.order[x.of[0]]} − ${D.order[x.of[1]]} (${PL().diffUnit(D.unit)})`);
    /* eta squared as a plain row: its interval is the one shown with omega squared (fix round 1: each fact once) */
    const eta = T === 'anova' && pr.variance && Number.isFinite(pr.variance.etaSquared) ? f(pr.variance.etaSquared, 2) : null;
    /* the test's own standardised effect sizes, each with its interval (job stats-g6-s1; effects above) */
    const effRows = effects(T, R.primary, tr).map(x => [x.name, effVal(x, f, tr)]);
    const many = ctl ? tr('for each group against {c}, Holm-adjusted, two-sided', { c: ctl }) : tr('for each pair, Holm-adjusted, two-sided');
    const test = [
      el('h3', { text: tr('Test') }),
      kv([[tr('Test'), T === 'welchanova' ? tr("Welch's ANOVA, then Welch's t-test {many}", { many }) : T === 'kruskal' ? tr("Kruskal-Wallis test, then Dunn's test {many}", { many }) : T === 'mannwhitney' ? tr('Mann-Whitney test, two-sided')
        : T === 'logwelchanova' ? tr("Welch's ANOVA on log values, then Welch's t-test on log values {many}", { many }) : T === 'anova' ? tr('One-way ANOVA, then the Tukey-Kramer comparison of each pair, two-sided')
        : T === 'student' ? tr("Student's t-test, two-sided") : T === 'logwelch' ? tr("Welch's t-test on log values, two-sided") : tr("Welch's t-test, two-sided")],
        [tr('Statistic'), T === 'welchanova' || T === 'logwelchanova' ? `F(${pr.test.df[0]}, ${f(pr.test.df[1], 2)}) = ${f(pr.test.value, 2)}` : T === 'anova' ? `F(${pr.test.df[0]}, ${pr.test.df[1]}) = ${f(pr.test.value, 2)}`
          : T === 'kruskal' ? `H(${pr.test.df}) = ${f(pr.test.value, 2)}` : T === 'mannwhitney' ? `U = ${f(pr.test.value, 1)}` : T === 'student' ? `t(${pr.test.df}) = ${f(pr.test.value, 2)}` : `t(${f(pr.test.df, 2)}) = ${f(pr.test.value, 2)}`],
        [tr('P value'), pv(pr.test.p, pr.test.shown, pr.test.belowFloor)],
        R.planned ? [tr('Significance level'), String(R.planned.alpha)] : null]),
      el('h3', { text: tr('Estimate') }),
      kv(pairs.map(x => [lab(x), `${f(x.estimate, ed)}, ${ivWords(x)}; ${T === 'anova' ? tr('P (Tukey-Kramer)') : 'P (Holm)'} ${pv(x.pHolm, x.pHolmShown, x.belowFloor)}${T === 'kruskal' ? '; ' + tr('intervals not adjusted') : T === 'anova' ? '; ' + tr('intervals adjusted for the pairs') : ''}`])
        .concat(one ? [[lab(one), `${f(one.estimate, ed)}, ${ivWords(one)}`]] : [])
        .concat(effRows).concat(eta ? [[tr('Eta squared'), eta]] : effRows.length ? [] : [[tr('Overall effect'), tr('Not in this trial version')]])),
      el('h3', { text: tr('Extra checks, not planned in advance') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, el('th', { text: tr('Check') }), el('th', { text: 'P' }))),
        el('tbody', {}, R.robustness.map(x => el('tr', {}, el('td', { text: kit.name(x.test) || x.test }), el('td', { text: robP(x, kit, pv) }))))),
      el('p', { class: 'note', text: tr('They do not change the result above; they show whether it holds without the assumptions of the planned test.') })];
    return { data, test };
  }
  /* pv: the page's P words for the planned test (pick) */
  function robP(x, kit, pv) {
    const { tr, f } = kit, r = x.result; if (!r || !r.ok) return tr('not available');
    if (x.test === 'permutation') { const ps = (r.effect && r.effect.pairs) || []; return ps.length > 1 ? ps.map(q => `${q.of[0]} vs ${q.of[1]} ${q.shownHolm || f(q.pHolm, 4)}`).join('; ') : (r.test ? pv(r.test.p, r.test.shown, r.test.belowFloor) : ''); }
    return r.test ? pv(r.test.p, r.test.shown, r.test.belowFloor) : '';
  }
  /* a check with no W to give (not run, or no finite value) gives no line (job wrong-text-tests, Daniel 1 Dec 2026) */
  function checksBlock(pr, kit) {
    const { el, tr, f } = kit, sw = (pr.checks || []).find(c => c.method === 'shapiro_wilk');
    if (!sw || !Number.isFinite(sw.value)) return [];
    return [el('h3', { text: tr('Assumption check') }), el('dl', { class: 'srec kv' }, el('dt', { text: 'Shapiro-Wilk' }),
      el('dd', { text: tr('Residuals: W = {w}, P = {p}. {what}', { w: f(sw.value, 2), p: f(sw.p, 2), what: sw.outcome === 'no_departure' ? tr('The residuals did not depart significantly from a normal shape.') : tr('The residuals departed significantly from a normal distribution; the extra checks do not assume normality.') }) }))];
  }


  /* ---------------- the report's words for these tests (report-writer.js; moved there unchanged, job registry-2) ----------------
     kit: the writer's helpers (tr, rich, merge, bound, P, fixed, fmtP, NK, row, R, inText, sameOf, own, norm) */
  /* the direction of a rank test's pair, of[0] over of[1], from the ranks (report-writer.js norm): > 0 of[0] higher, < 0 lower,
     0 or NaN not known; undefined for a test that is not a rank test (its direction is the sign of its difference).
     q is the Mann-Whitney result's effect, or one of Kruskal-Wallis's follow.pairs. The Result page uses it too. */
  function rankWay(test, res, q, names) {
    const idx = v => (typeof v === 'number' ? v : names.indexOf(v));
    if (test === 'mannwhitney') { const sp = res && res.superiority; return sp && q && sameOf(sp.of, q.of) && Number.isFinite(sp.estimate) ? sp.estimate - 0.5 : NaN; }
    if (test === 'kruskal') {
      /* Dunn's z is of group b over group a (b the later group); `of` names the pair the other way round or not */
      if (!q || !Number.isFinite(q.z) || !Number.isInteger(q.a) || !Number.isInteger(q.b) || q.a >= q.b) return NaN;
      return Math.max(q.a, q.b) === idx(q.of[0]) ? q.z : -q.z;
    }
    return undefined;
  }
  const sameOf = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
  const VALIDATION_WORDS = REG.VALIDATION_WORDS;   /* shared with the paired family (registry.js; fix round 1) */
  const CHECK_NAME = {
    kruskal: tr => tr('Kruskal-Wallis test, which compares ranks instead of values'),
    mannwhitney: tr => tr('Mann-Whitney test, which compares ranks instead of values'),
    permutation: (tr, c) => tr('Permutation test, which reshuffles the {f} labels to see how often a difference this large arises by chance', { f: c.fOne }),
  };
  const CHECK_SHORT = { kruskal: tr => tr('Kruskal-Wallis'), mannwhitney: tr => tr('Mann-Whitney'), permutation: tr => tr('the permutation test') };
  const report = {
    /* what the report says of the test the engine ran (tid), from the engine's own record of its comparisons */
    about(tid, prim, groups, { tr }) {
      const fam = prim && prim.ok ? (tid === 'welchanova' || tid === 'logwelchanova' ? prim.effect && prim.effect.family : tid === 'kruskal' ? prim.follow : null) : null;
      const ctl = fam && Number.isInteger(fam.control) && fam.control >= 0 && fam.control < groups.length ? groups[fam.control] : '';
      return { rank: tid === 'kruskal' || tid === 'mannwhitney', shift: tid === 'mannwhitney', control: ctl,
        /* the test behind each pair's P: Dunn's test after Kruskal-Wallis, Welch's t-test after Welch's ANOVA */
        testThe: tid === 'mannwhitney' ? tr('the Mann-Whitney test') : tid === 'kruskal' ? tr("Dunn's test") : tid === 'student' ? tr("Student's t-test") : tid === 'anova' ? tr('the Tukey-Kramer comparison')
          : isLog(tid) ? tr("Welch's t-test on log values") : tr("Welch's t-test"),
        testName: tid === 'kruskal' ? tr("Dunn's test") : tid === 'mannwhitney' ? tr('Mann-Whitney test') : tid === 'student' ? tr("Student's t-test") : tid === 'anova' ? tr('Tukey-Kramer comparison')
          : isLog(tid) ? tr("Welch's t-test on log values") : tr("Welch's t-test"),
        /* the means of a test on log values are geometric means (logonesample) */
        meanName: isLog(tid) ? tr('geometric mean') : undefined };
    },
    /* every pair of a result (the planned test's or an extra check's), as the writer's norm gives it, or null */
    pairs(entry, names, { norm }) {
      const res = entry && entry.result;
      if (!res || !res.ok) return null;
      const out = [];
      /* each pair's Hedges' g with its 95% CI (the engine's; report-figures, 5 Dec 2026, Q190: every result shows its effect size), and for a
         test on logs the ratio with its 95% CI, both turned as the pair is (the later group against the earlier) */
      const ix = v => (typeof v === 'number' ? v : names.indexOf(v));
      const more = (o, of, s, ratio) => {
        const flip = ix(of[0]) < ix(of[1]);
        if (s && Number.isFinite(s.estimate)) o.g = { estimate: flip ? -s.estimate : s.estimate, ci: Array.isArray(s.ci) ? (flip ? [-s.ci[1], -s.ci[0]] : s.ci.slice()) : null };
        if (ratio && Number.isFinite(ratio.estimate)) o.ratio = { estimate: flip ? 1 / ratio.estimate : ratio.estimate, ci: Array.isArray(ratio.ci) ? (flip ? [1 / ratio.ci[1], 1 / ratio.ci[0]] : ratio.ci.slice()) : null };
        return o;
      };
      if (entry.test === 'welchanova') for (const q of res.effect.pairs) out.push(more(norm(q.of, q.estimate, q.ci, q.pHolm, names), q.of, q.standardised));
      else if (entry.test === 'welch' || entry.test === 'student') out.push(more(norm(res.effect.of, res.effect.estimate, res.effect.ci, res.test.p, names), res.effect.of, res.standardised));
      else if (entry.test === 'anova') for (const q of res.effect.pairs) out.push(more(norm(q.of, q.estimate, q.ci, q.p, names), q.of, q.standardised));
      /* a ratio has no difference to give, only its direction; its ratio and interval ride beside it */
      else if (entry.test === 'logwelchanova') for (const q of res.effect.pairs) out.push(more(norm(q.of, NaN, null, q.pHolm, names, q.estimate - 1), q.of, q.standardised, q));
      else if (entry.test === 'logwelch') out.push(more(norm(res.effect.of, NaN, null, res.test.p, names, res.effect.estimate - 1), res.effect.of, res.standardised, res.effect));
      else if (entry.test === 'mannwhitney') out.push(norm(res.effect.of, res.effect.estimate, IV.ci95(res.effect) || (IV.short(res.effect) ? null : res.effect.ci), res.test.p, names, rankWay('mannwhitney', res, res.effect, names)));
      else if (entry.test === 'kruskal') { if (res.follow && res.follow.pairs) for (const q of res.follow.pairs)
        out.push(norm(q.of, q.effect && q.effect.estimate, q.effect && (IV.short(q.effect) ? null : q.effect.ci), q.pHolm, names, rankWay('kruskal', res, q, names))); }
      else if (entry.test === 'permutation') {
        if (res.effect.pairs) for (const q of res.effect.pairs) out.push(norm(q.of, q.estimate, null, q.pHolm, names));
        else out.push(norm(res.effect.of, res.effect.estimate, null, res.test.p, names));
      }
      return out;
    },
    rankWay,
    /* the statistic of one pair (q: the report writer's { i, j }, the later group j against i) for the report's "did not differ
       clearly (...)" words: Welch's or Student's t(df), Welch's t of a pair after Welch's ANOVA, U, Dunn's z; '' for none */
    pairStat(test, res, q, names, { tr, fixed }) {
      const ix = v => (typeof v === 'number' ? v : names.indexOf(v)), same = of => Array.isArray(of) && [ix(of[0]), ix(of[1])].sort().join() === [q.i, q.j].join();
      const sign = of => (ix(of[0]) === q.j ? 1 : -1);
      if ((test === 'welch' || test === 'student') && res.test && res.effect && same(res.effect.of))
        return tr('t({df}) = {t}, ', { df: test === 'student' ? String(res.test.df) : fixed(res.test.df, 2), t: fixed(sign(res.effect.of) * res.test.value, 2) });
      if (test === 'welchanova' && res.effect && Array.isArray(res.effect.pairs)) {
        const x = res.effect.pairs.find(y => same(y.of));
        return x && Number.isFinite(x.t) ? tr('t({df}) = {t}, ', { df: fixed(x.df, 2), t: fixed(sign(x.of) * x.t, 2) }) : '';
      }
      /* Mann-Whitney: its U is written once, in the overall sentence, in the Result page's form (U = 14.0); not again for the pair (Daniel, 2 Dec 2026) */
      if (test === 'kruskal' && res.follow && Array.isArray(res.follow.pairs)) {
        const x = res.follow.pairs.find(y => same(y.of));
        return x && Number.isFinite(x.z) ? tr("Dunn's z = {z}, ", { z: fixed(sign(x.of) * x.z, 2) }) : '';
      }
      return '';
    },
    /* the rank test over all the groups as a sentence: "The Kruskal-Wallis test gave H(2) = 10.77, P = 0.0046." The Mann-Whitney U has no P of its own here:
       the pair's sentence beside the claim carries it */
    overall(c, { tr, rich, merge, bound, P, fixed, fmtP, fmtT, fmtR, R, inText }) {
      const ms = c.measures, out = [], kw = c.test === 'kruskal', isAnova = ['welchanova', 'logwelchanova', 'anova'].includes(c.test);
      if (!kw && !isAnova && c.test !== 'mannwhitney') return [];
      ms.forEach((m, i) => {
        const t = R(c, m).primary.result.test, name = ms.length > 1 ? ' ' + tr('for {m}', { m: inText(m) }) : '';
        if (!t) return;
        if (out.length) out.push(i === ms.length - 1 ? ' ' + tr('and') + ' ' : ', ');
        if (isAnova) {
          const dfs = Array.isArray(t.df) ? t.df : [t.df1, t.df2];
          out.push(...rich('F({d1}, {d2}) = {F}, {P} = {p}{name}', { name, d1: fixed(dfs[0], Number.isInteger(dfs[0]) ? 0 : 2), d2: fixed(dfs[1], Number.isInteger(dfs[1]) ? 0 : 2), F: fixed(t.value, 2), P, p: (fmtR || fmtT)(t) }));
        } else {
          out.push(...(kw ? rich('H({d}) = {H}, {P} = {p}{name}', { name, d: t.df, H: fixed(t.value, 2), P, p: (fmtR || fmtT)(t) }) : rich('{U}{name}', { name, U: fixed(t.value, 1) })));
        }
      });
      if (!out.length) return [];
      const lead = isAnova ? (c.test === 'anova' ? tr('One-way ANOVA gave ') : tr("Welch's ANOVA gave ")) : (kw ? tr('The Kruskal-Wallis test gave ') : tr('Mann-Whitney U was '));
      return bound(merge([lead, ...out, '.']));
    },
    /* the Test row of "How the test was chosen"; nP: the number of comparisons */
    testRow(c, nP, { tr, rich, P, fixed, R: Rc }) {
      const logWords = "On the log scale and without assuming equal spread, so each difference is a ratio of geometric means";
      if (c.test === 'student') return rich('{test}. It compares the two groups assuming equal spread in both', { test: c.testName });
      if (c.test === 'logwelch') return rich("{test}. " + logWords, { test: c.testName });
      if (c.test === 'anova') return rich('One-way ANOVA, then the Tukey-Kramer comparison of each of the {n} pairs of {many}, which adjusts each {P} and each 95% CI for all the pairs. Both assume equal spread in every {f}', { n: nP, many: c.fMany, P, f: c.fOne });
      if (c.test === 'logwelchanova') return c.control
        ? rich("Welch's ANOVA on log values, then {test} for each {f} against {c} ({n} comparisons), with Holm's adjustment of {P}. " + logWords, { test: c.testName, f: c.fOne, c: c.control, n: nP, P })
        : rich("Welch's ANOVA on log values, then {test} for each of the {n} pairs of {many}, with Holm's adjustment of {P}. " + logWords, { test: c.testName, n: nP, many: c.fMany, P });
      const waStat = (() => {
        if (c.test !== 'welchanova' || !c.measures || !c.measures.length || !Rc) return '';
        const t = Rc(c, c.measures[0]) && Rc(c, c.measures[0]).primary && Rc(c, c.measures[0]).primary.result && Rc(c, c.measures[0]).primary.result.test;
        if (!t || !Number.isFinite(t.value) || !Array.isArray(t.df)) return '';
        const d1 = fixed(t.df[0], Number.isInteger(t.df[0]) ? 0 : 2), d2 = fixed(t.df[1], Number.isInteger(t.df[1]) ? 0 : 2);
        return tr(' (F({d1}, {d2}) = {F})', { d1, d2, F: fixed(t.value, 2) });
      })();
      return c.test === 'mannwhitney' ? tr('Mann-Whitney test, two-sided. It compares ranks instead of values')
        : c.test === 'kruskal' ? (c.control
          ? rich("Kruskal-Wallis test, then Dunn's test for each {f} against {c} ({n} comparisons), with Holm's adjustment of {P}. Both compare ranks instead of values", { f: c.fOne, c: c.control, n: nP, P })
          : rich("Kruskal-Wallis test, then Dunn's test for each of the {n} pairs of {many}, with Holm's adjustment of {P}. Both compare ranks instead of values", { n: nP, many: c.fMany, P }))
        : c.control ? rich("Welch's ANOVA{wa}, then {test} for each {f} against {c} ({n} comparisons), with Holm's adjustment of {P}. Welch's test compares groups without assuming equal spread", { wa: waStat, test: c.testName, f: c.fOne, c: c.control, n: nP, P })
        : c.k > 2
        ? rich("Welch's ANOVA{wa}, then {test} for each of the {n} pairs of {many}, with Holm's adjustment of {P}. Welch's test compares groups without assuming equal spread", { wa: waStat, test: c.testName, n: c.k * (c.k - 1) / 2, many: c.fMany, P })
        : rich("{test}. It compares the two groups without assuming equal spread", { test: c.testName });
    },
    /* the shape row of the checks for a rank test (the writer words the others' spread and shape itself) */
    shapeRow(c, { tr }) {
      return tr('{test} compares ranks, not the values themselves, so it does not assume a normal shape. A difference it finds can come from the spread or the shape of the values as well as from their typical size',
        { test: c.test === 'kruskal' ? tr('The Kruskal-Wallis test') : tr('The Mann-Whitney test') });
    },
    /* a rank test's own effect sizes, the engine's (Daniel, 28 Nov 2026: every result shows its effect size, always), as rows */
    effectRows(c, { tr, fixed, NK, row, R, inText, own }) {
      const rows = [];
      const each = f => c.measures.map((m, i) => (c.measures.length > 1 ? (i ? inText(m) : m.name) + ' ' : '') + f(R(c, m).primary.result)).join('; ');
      if (c.test === 'kruskal') rows.push(row(tr('Epsilon squared'), tr('{list}. The share of the variation in ranks that goes with the {f}, from 0 (none) to 1 (all); no interval is given for it',
        { list: each(r => fixed(r.effect && r.effect.kind === 'epsilon_squared' ? r.effect.estimate : NaN, 2)), f: c.fOne })));
      if (c.test === 'mannwhitney') rows.push(row(tr('Probability of superiority'), tr('{list}. The chance that a value from {b} is higher than a value from {a}, counting a tie as half; 0.5 means neither group tends higher',
        { list: each(r => { const sp = r.superiority, ok = sp && sameOf(sp.of, r.effect.of) && Array.isArray(sp.ci); if (!ok) return NK();
          /* what the engine says of how its interval was checked (superiority.mjs `validation`), in plain words; a value without words here adds nothing */
          const how = typeof sp.validation === 'string' && own(VALIDATION_WORDS, sp.validation) ? tr(VALIDATION_WORDS[sp.validation]) : '';
          const v = { g: fixed(sp.estimate, 2), lo: fixed(sp.ci[0], 2), hi: fixed(sp.ci[1], 2), how };
          return how ? tr('{g} (95% CI {lo} to {hi}; {how})', v) : tr('{g} (95% CI {lo} to {hi})', v); }),
          b: c.groups[1], a: c.groups[0] })));
      /* the rank-biserial correlation, which is Cliff's delta, the engine's rankbiserial door on the same groups and unit (job stats-g6-s1, row 6.5) */
      if (c.test === 'mannwhitney') rows.push(row(tr("Rank-biserial correlation (Cliff's delta)"), tr('{list}. The chance that a value from {b} is higher than one from {a}, minus the chance that it is lower, from −1 to 1; 0 means neither group tends higher',
        { list: c.measures.map((m, i) => (c.measures.length > 1 ? (i ? inText(m) : m.name) + ' ' : '') + (() => { const P0 = R(c, m).primary, x = P0.rankBiserial && P0.rankBiserial.result, e = x && x.ok ? x.effect : null;
          if (!(e && Number.isFinite(e.estimate) && Array.isArray(e.ci))) return NK();
          /* what the engine says of how its interval was checked, as for the probability of superiority (fix round 1) */
          const how = REG.ivNotes(e, tr).join('; '), v = { g: fixed(e.estimate, 2), lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2), how };
          return how ? tr('{g} (95% CI {lo} to {hi}; {how})', v) : tr('{g} (95% CI {lo} to {hi})', v); })()).join('; '),
          b: c.groups[1], a: c.groups[0] })));
      return rows;
    },
    /* an extra check's own overall P, before its pairs: Kruskal-Wallis's */
    checkOverall: (e, { rich, P, fmtP }) => (e.test === 'kruskal' && e.result.test ? rich('{P} = {p} overall', { P, p: fmtP(e.result.test.p) }) : []),
    /* an extra check in words: in full, and short */
    checkName: (id, c, { tr }) => (CHECK_NAME[id] ? CHECK_NAME[id](tr, c) : null),
    checkShort: (id, { tr }) => (CHECK_SHORT[id] ? CHECK_SHORT[id](tr) : null),
    /* Figure 1 of the report (report-page.js): the box graph for a rank test, and the figure code's own brackets (Welch's
       t-test for each pair, Holm-adjusted) only when that is the test of the report. T: { id, control } */
    figure: T => ({ rank: T.id === 'kruskal' || T.id === 'mannwhitney', welchPairs: !T.id || T.id === 'welch' || (T.id === 'welchanova' && !T.control) }),
    /* job fam-1's tests word their Results, checks, effect sizes and Figure 1 caption themselves (below); the four before them keep the writer's */
    section(id, c, kit) {
      if (!VARIANT.has(c.test)) return null;
      return id === 'results' ? vResults(c, kit) : id === 'checks' ? vChecks(c, kit) : id === 'effect' ? vEffect(c, kit) : id === 'figure' ? vFigure(c, kit) : null;
    },
  };

  /* ---------------- the report of job fam-1's tests: Student's t-test, one-way ANOVA and Welch's tests on log values ----------------
     Every number is the engine's, as the Result page gives it: each pair's difference (or ratio of geometric means) with its 95% CI
     and its P (Holm, Tukey-Kramer or the one P of two groups), the overall F, the checks and the effect sizes. */
  /* the pairs of a result, later group first (the engine's `of`): { b, a, est, ci, p, up } */
  const vPairs = (c, r) => (r.effect.pairs ? r.effect.pairs.map(q => ({ of: q.of, est: q.estimate, ci: q.ci, p: c.test === 'anova' ? q.p : q.pHolm }))
    : [{ of: r.effect.of, est: r.effect.estimate, ci: r.effect.ci, p: r.test.p }]).map(q => Object.assign(q, { b: c.groups[q.of[0]], a: c.groups[q.of[1]], up: isLog(c.test) ? q.est > 1 : q.est > 0 }));
  function vResults(c, { tr, rich, merge, bound, P, fixed, fmtP, fmtR, R: Rc, withUnit, dp, cap, means, list, word }) {
    const ms = c.measures, log = isLog(c.test), k2 = c.k === 2, out = [];
    const t1 = { columns: [cap(c.fOne), cap(c.many), ...ms.map(m => (log ? tr('{name}, {what} (95% CI)', { name: withUnit(m), what: c.meanName }) : tr('{name}, mean (95% CI)', { name: withUnit(m) })))],
      rows: c.groups.map((g, gi) => [g, String(c.ns[gi]), ...ms.map(m => { const x = means(c, m)[gi]; return tr('{mean} ({lo} to {hi})', { mean: fixed(x.mean, dp(m)), lo: fixed(x.ci[0], dp(m)), hi: fixed(x.ci[1], dp(m)) }); })]) };
    const pw = t => (fmtR ? fmtR(t) : fmtP(t.p));   /* two significant figures, as the Result page words a P */
    ms.forEach((m, mi) => {
      const r = Rc(c, m).primary.result, t = r.test, ps = vPairs(c, r), d = dp(m), u = m.unit && m.unit !== '%' ? '\u00a0' + m.unit : m.unit || '';
      const stat = !k2 ? '' : c.test === 'student' ? tr('t({df}) = {t}, ', { df: t.df, t: fixed(t.value, 2) }) : tr('t({df}) = {t}, ', { df: fixed(t.df, 2), t: fixed(t.value, 2) });
      const adj = k2 ? '' : c.test === 'anova' ? tr('Tukey-Kramer-adjusted') + ' ' : tr('Holm-adjusted') + ' ';
      if (out.length) out.push(' ');
      if (!k2) out.push(...bound(rich('{lead} ({test}, F({d1}, {d2}) = {F}, {P} = {p}).', { lead: t.p < c.alpha ? tr('{name} differed among the {many}', { name: m.name, many: c.fMany }) : tr('{name} did not differ significantly among the {many}', { name: m.name, many: c.fMany }),
        test: c.test === 'anova' ? tr('one-way ANOVA') : tr("Welch's ANOVA on log values"), d1: t.df[0], d2: c.test === 'anova' ? t.df[1] : fixed(t.df[1], 2), F: fixed(t.value, 2), P, p: pw({ p: t.p }) })));
      if (!k2 && ps.every(q => !(q.p < c.alpha))) {
        /* nothing differed: one sentence for every pair, not the same clause once for each */
        const item = q => { const v = log ? { what: tr('{b} over {a}, {r}', { a: q.a, b: q.b, r: fixed(q.est, 2) }), lo: fixed(q.ci[0], 2), hi: fixed(q.ci[1], 2) } : { what: tr('{b} minus {a}, {d}', { a: q.a, b: q.b, d: fixed(q.est, d) + u }), lo: fixed(q.ci[0], d), hi: fixed(q.ci[1], d) };
          return rich('{what}, 95% CI {lo} to {hi}, {adj}{P} = {p}', Object.assign(v, { adj, P, p: pw({ p: q.p }) })); };
        const head = tr(log ? 'No pair differed significantly (ratios of geometric means: ' : 'No pair differed significantly (mean differences: ');
        out.push(' ', ...bound([head, ...ps.flatMap((q, i) => [i ? '; ' : '', ...item(q)]), ').']));
        return;
      }
      for (const q of ps) {
        const v = log ? { what: tr('ratio of geometric means, {b} over {a}: {r}', { a: q.a, b: q.b, r: fixed(q.est, 2) }), lo: fixed(q.ci[0], 2), hi: fixed(q.ci[1], 2) } : { what: tr('mean difference, {b} minus {a}: {d}', { a: q.a, b: q.b, d: fixed(q.est, d) + u }), lo: fixed(q.ci[0], d), hi: fixed(q.ci[1], d) };
        const lead = q.p < c.alpha ? tr('{name} was {way}', { name: m.name, way: q.up ? tr('higher {on} {b} than {on} {a}', { on: c.on, b: q.b, a: q.a }) : tr('lower {on} {b} than {on} {a}', { on: c.on, b: q.b, a: q.a }) })
          : tr('{name} did not differ significantly between {a} and {b}', { name: m.name, a: q.a, b: q.b });
        out.push(...(out.length ? [' '] : []), ...bound(rich('{lead} ({what}, 95% CI {lo} to {hi}; {stat}{adj}{P} = {p}).', Object.assign(v, { lead, stat, adj, P, p: pw({ p: q.p }) }))));
      }
    });
    if (!k2) out.push(' ', ...(c.test === 'anova' ? rich('The 95% CIs and the {P} values are adjusted for all the pairs.', { P }) : rich('The 95% CIs are for each pair alone and are not adjusted; the {P} values are.', { P })));
    return { id: 'results', heading: tr('Results'), tables: [t1], paragraphs: [merge(out), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
  }
  function vChecks(c, { tr, rich, merge, bound, P, fixed, fmtP, R: Rc, row, range, missingLine, cap, word }) {
    const ms = c.measures, log = isLog(c.test), k2 = c.k === 2, units = n => (n === 1 ? c.one : c.many);
    const each = f => merge(ms.flatMap((m, i) => [i ? '; ' : '', ...(ms.length > 1 ? [m.name + ': '] : []), ...[].concat(f(Rc(c, m).primary.result, m))]));
    const rows = [row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
      : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }))];
    /* the spread: Welch's tests on log values do not assume it the same; Student's t-test and one-way ANOVA do, and the engine gives Welch's version beside them */
    rows.push(row(tr('Spread'), log ? tr("The values are compared on the log scale, and Welch's test does not assume equal spread in every {f}", { f: c.fOne }) : bound(each((r, m) => {
      const s = r.groups.map(g => g.sd), w = r.sensitivity && r.sensitivity.result && r.sensitivity.result.test;
      const sd = tr('SD {values}{unit}; largest over smallest {r}. ', { values: c.groups.map((g, gi) => g + ' ' + fixed(s[gi], 2)).join(', '), unit: m.unit ? tr(' ({unit})', { unit: m.unit }) : '', r: fixed(Math.max(...s) / Math.min(...s), 1) });
      return [sd, ...(k2 ? (w ? rich("Student's t-test assumes equal spread in both {many}; Welch's t-test, which does not, gives {P} = {p}", { many: c.fMany, P, p: fmtP(w.p) }) : [tr("Student's t-test assumes equal spread in both {many}", { many: c.fMany })])
        : (w ? rich("One-way ANOVA assumes equal spread in every {f}; Welch's ANOVA, which does not, gives {P} = {p}", { f: c.fOne, P, p: fmtP(w.p) }) : [tr('One-way ANOVA assumes equal spread in every {f}', { f: c.fOne })]))];
    }))));
    /* the shape: the engine's Shapiro-Wilk on the residuals, or why it was not run */
    const name = tr(NAMES[c.test]);
    rows.push(row(tr('Normality'), bound(each(r => {
      const ck = (r.checks || []).find(x => x.id === 'residual_shape'), on = log ? tr('Shapiro-Wilk on the residuals of the log values') : tr('Shapiro-Wilk on the residuals');
      if (!ck) return [tr('{on}: not known. Until it is run, the report does not say the data are normal', { on })];
      if (!Number.isFinite(ck.value)) {
        const n = ck.basis === 'in_groups' ? ck.n : Number.isFinite(ck.smallestGroup) ? ck.smallestGroup : Math.min(...c.ns);
        return [ck.basis === 'in_groups' ? tr('{on}: not run. With {n} {units} in {k} groups, this check cannot reliably tell normal from non-normal data', { on, n, units: units(n), k: ck.k })
          : tr('{on}: not run. With {n} {units} in the smallest group, this check cannot reliably tell normal from non-normal data', { on, n, units: units(n) })];
      }
      return rich('{on}: W = {w}, {P} = {p}. {meaning}', { on, w: fixed(ck.value, 2), P, p: fmtP(ck.p), meaning: ck.outcome === 'no_departure'
        ? tr('The residuals did not depart significantly from a normal shape. With {per} {units} per {f} this check can miss a departure, so the extra checks below repeat the comparison without assuming it', { per: range(c.ns), units: c.many, f: c.fOne })
        : tr('The residuals departed significantly from a normal shape. {test} was kept, because Tally does not switch tests on a pre-test; the extra checks below show whether the conclusion depends on it', { test: name }) });
    }))));
    const nP = ms.length ? vPairs(c, Rc(c, ms[0]).primary.result).length : 0;
    rows.push(row(tr('Several pairs'), k2 ? tr('Only one pair is compared, so no adjustment was needed')
      : c.test === 'anova' ? rich('{n} pairs are compared, so a small {P} can arise by chance. The Tukey-Kramer method adjusts the {P} and 95% CI of each pair for all the pairs; an overall {P} is not adjusted', { n: cap(word(nP)), P })
      : merge([...rich("{n} pairs are compared, so a small {P} can arise by chance. Holm's adjustment was applied to the {P} of each pair; an overall {P} is not adjusted", { n: cap(word(nP)), P }), '. ' + tr('The 95% CIs of the ratios are for each pair alone and are not adjusted')])));
    rows.push(row(tr('Missing values'), missingLine(c)));
    return { id: 'checks', heading: tr('Assumption checks and what was found'), rows };
  }
  function vEffect(c, { tr, fixed, R: Rc, row, withUnit, dp, means }) {
    const ms = c.measures, log = isLog(c.test);
    const rows = ms.map(m => {
      const r = Rc(c, m).primary.result, d = dp(m), ps = vPairs(c, r), e = log ? 2 : d;
      const centre = means(c, m).map((x, i) => tr(i ? '{name} {mean} ({lo} to {hi})' : '{name} {mean} (95% CI {lo} to {hi})', { name: x.name, mean: fixed(x.mean, d), lo: fixed(x.ci[0], d), hi: fixed(x.ci[1], d) })).join(', ');
      const each = ps.map(q => tr(log ? 'Ratio of geometric means, {b} over {a}: {mean} (95% CI {lo} to {hi})' : 'Mean difference, {b} minus {a}: {mean} (95% CI {lo} to {hi})', { a: q.a, b: q.b, mean: fixed(q.est, e), lo: fixed(q.ci[0], e), hi: fixed(q.ci[1], e) })).join('; ');
      return row(withUnit(m), (log ? tr('Geometric mean: {list}.', { list: centre }) : tr('Mean: {list}.', { list: centre })) + ' '
        + each);
    });
    const per = f => ms.map(m => tr('{name}: {x}', { name: m.name, x: f(Rc(c, m).primary.result) })).join('; ');
    /* the test's own effect size, the engine's: Hedges' g of two groups (on the log values for a test on log values), eta squared of one-way ANOVA */
    if (c.k === 2) rows.push(row(log ? tr("Hedges' g on log values") : tr("Hedges' g"), per(r => { const g = r.standardised; return g && Array.isArray(g.ci) ? tr('{g} (95% CI {lo} to {hi})', { g: fixed(g.estimate, 2), lo: fixed(g.ci[0], 2), hi: fixed(g.ci[1], 2) }) : tr('not known'); })));
    /* omega squared first, the less biased of the two (job stats-g6-s1); its interval is the engine's interval of the population value */
    if (c.test === 'anova') rows.push(row(tr('Omega squared'), tr('{list}. The share of the variation that goes with the {f}, corrected for the upward bias of eta squared',
      { f: c.fOne, list: per(r => { const v = r.variance; if (!(v && Number.isFinite(v.omegaSquared) && Array.isArray(v.ci))) return tr('not known');
        const w = { g: fixed(v.omegaSquared, 2), lo: fixed(v.ci[0], 2), hi: fixed(v.ci[1], 2) };
        return v.clampedAtZero === true ? tr('{g} (95% CI {lo} to {hi}; below 0, shown as 0)', w) : tr('{g} (95% CI {lo} to {hi})', w); }) })));
    if (c.test === 'anova') rows.push(row(tr('Eta squared'), tr('{list}. The share of the variation that goes with the {f}, from 0 (none) to 1 (all); the interval is for the value in the population',
      { f: c.fOne, list: per(r => { const v = r.variance; return v && Array.isArray(v.ci) ? tr('{g} (95% CI {lo} to {hi})', { g: fixed(v.etaSquared, 2), lo: fixed(v.ci[0], 2), hi: fixed(v.ci[1], 2) }) : tr('not known'); }) })));
    return { id: 'effect', heading: tr('Effect sizes'), rows };
  }
  /* Figure 1's caption as the writer words it for the Welch family, without the brackets above (the figure draws none for these tests) */
  function vFigure(c, { tr, merge, list, inText, word, range }) {
    const ms = c.measures, letters = 'ABCDEFGH';
    const which = ms.length > 1 ? list(ms.map((m, i) => tr('{name} ({L})', { name: i ? inText(m) : m.name, L: letters[i] }))) : (ms[0] ? ms[0].name : '');
    const who = c.who;
    const defs = ms.filter(m => m.define).map(m => tr('{name} is {define}.', { name: m.name, define: m.define }));
    const dot = c.alone ? tr('Each dot is one {one}, {kept} alone', { one: c.one, kept: c.kept }) : tr('Each dot is one {one}', { one: c.one });
    const n = Math.min(...c.ns) === Math.max(...c.ns) ? tr('n = {n} {many} per {f}', { n: c.ns[0], many: c.many, f: c.fOne }) : tr('n = {r} {many} per {f}', { r: range(c.ns), many: c.many, f: c.fOne });
    const log = isLog(c.test);
    return { label: tr('Figure 1.'), caption: merge([tr('{which} of {who} on {k} {many}.', { which, who, k: word(c.k), many: c.fMany }) + ' ' + defs.join(' ') + (defs.length ? ' ' : '') + tr('{dot} ({n}).', { dot, n }) + ' ' + (log ? tr('Bold mark: geometric mean.') : tr('Bracket: mean and 95% CI.'))]) };
  }

  R.register({ id: 'independent', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, oldPlan, plannedAs, report });
})(typeof window !== 'undefined' ? window : globalThis);

// The strata family (job allow-for, 6 Dec 2026): the tests that compare the groups inside each stratum (each combination of what is only
// taken into account: a sex, a repeat of the experiment, a batch; the panel's C31, sheet.js compare: 'allow') and add the strata up.
//   cmh          yes or no, two groups: the Cochran-Mantel-Haenszel test (no continuity correction) and the Mantel-Haenszel common odds ratio
//                with the Robins-Breslow-Greenland interval (engine/results/tables.mjs cmh; checked against R mantelhaen.test and statsmodels)
//   gcmh         a category (or yes or no in three or more groups): the generalised CMH test for general association (tables.mjs gcmh; R
//                mantelhaen.test). The engine gives no single effect, so each group is set against the first by the engine's own cmh: one
//                Mantel-Haenszel odds ratio with its interval for each group (yes or no), or for each group and each category against the rest
//   vanelteren   a count or a score, two groups: van Elteren's stratified rank test, the weighted probability of superiority with its interval
//                (tables.mjs vanelteren3 with two groups; refs-vanelteren-py.json)
//   vanelteren3  three or more groups: the CMH mean-score statistic with modified ridit scores; each group against the first by the engine's
//                own two-group van Elteren test, each with its probability of superiority and interval
// The hand-over (handover.js tableFamily) gives [{ key, groups: [{ name, values }] }], one entry per stratum. Every number comes from the engine.
// Intervals of the comparisons with the first group are each for that comparison alone (not adjusted). The contract: families/registry.js.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { cmh: { input: { kind: 'table' }, extra: [], report: true }, gcmh: { input: { kind: 'table' }, extra: [], report: true },
    vanelteren: { input: { kind: 'table' }, extra: [], report: true }, vanelteren3: { input: { kind: 'table' }, extra: [], report: true } };
  const NAMES = { cmh: 'Cochran-Mantel-Haenszel test', gcmh: 'Generalised Cochran-Mantel-Haenszel test', vanelteren: "van Elteren's stratified rank test", vanelteren3: 'Stratified rank test (CMH mean scores)' };
  /* the chooser's own names (tools/session-tester/choice.js TEST_NAMES), each followed by ", stratified by {what}" */
  const FLOW = { cmh: 'Cochran-Mantel-Haenszel test (no continuity correction), with the Mantel-Haenszel common odds ratio', gcmh: 'Generalised Cochran-Mantel-Haenszel test for general association',
    vanelteren: "van Elteren's stratified rank test", vanelteren3: 'Stratified rank test for three or more sides (CMH mean scores, modified ridit scores)' };
  const esc0 = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const ratio = v => (v === Infinity || v === null ? '∞' : !fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const cap1 = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const yesNo = v => (String(v) === '1' ? 'yes' : String(v) === '0' ? 'no' : String(v));
  const rank = id => id === 'vanelteren' || id === 'vanelteren3';

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    /* the report page asks with the groups alone ([{ name, values }]): only the number of groups is checked then */
    if (Array.isArray(input) && input.length && input.every(g => isRec(g) && Array.isArray(g.values) && !Array.isArray(g.groups))) {
      const k = input.length; return k < 2 ? 'fewer_than_2_groups' : (id === 'cmh' || id === 'vanelteren') && k !== 2 ? 'test_does_not_fit_the_groups' : id === 'vanelteren3' && k < 3 ? 'test_does_not_fit_the_groups' : null;
    }
    if (!Array.isArray(input) || !input.length || !input.every(s => isRec(s) && Array.isArray(s.groups) && s.groups.every(g => isRec(g) && Array.isArray(g.values)))) return 'test_not_in_adapter';
    const k = input[0].groups.length;
    if (k < 2) return 'fewer_than_2_groups';
    if (input.some(s => s.groups.length !== k)) return 'test_not_in_adapter';
    if ((id === 'cmh' || id === 'vanelteren') && k !== 2) return 'test_does_not_fit_the_groups';
    if (id === 'vanelteren3' && k < 3) return 'test_does_not_fit_the_groups';
    return null;
  };
  const sub = (input, i, f) => input.map(s => ({ key: s.key, groups: [0, i].map(g => ({ name: s.groups[g].name, values: f ? s.groups[g].values.map(f) : s.groups[g].values.slice() })) }));
  /* the planned test; then, where the engine gives no single effect, each group against the first by the engine's own two-group test */
  async function runs(A, id, input, options, unit, call) {
    const primary = await call(A, id, input, options), pr = primary && primary.result;
    if (pr && pr.ok && (id === 'gcmh' || id === 'vanelteren3')) {
      /* two outcomes, as 1 and 0 or as two words: one odds ratio for each group (the second outcome, or yes, against the other), never two reciprocal ones */
      const k = input[0].groups.length, each = [], binary = id === 'gcmh' && pr.outcomes.length === 2 && pr.outcomes.every(o => o === '0' || o === '1');
      const two = id === 'gcmh' && !binary && pr.outcomes.length === 2 ? String(pr.outcomes[1]) : null;
      for (let i = 1; i < k; i++) {
        if (id === 'vanelteren3') { const r = (await call(A, 'vanelteren', sub(input, i), {})).result; each.push({ group: i, effect: r && r.ok ? r.effect : null }); continue; }
        if (binary) { const r = (await call(A, 'cmh', sub(input, i, v => (String(v) === '1' ? 'yes' : String(v) === '0' ? 'no' : v)), {})).result; each.push({ group: i, effect: r && r.ok ? r.effect : null }); continue; }
        if (two !== null) { const r = (await call(A, 'cmh', sub(input, i, v => (String(v) === two ? 'yes' : 'no')), {})).result; each.push({ group: i, outcome: two, effect: r && r.ok ? r.effect : null }); continue; }
        for (const o of pr.outcomes) { const r = (await call(A, 'cmh', sub(input, i, v => (String(v) === String(o) ? 'yes' : 'no')), {})).result; each.push({ group: i, outcome: o, effect: r && r.ok ? r.effect : null }); }
      }
      pr.each = each;
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  /* the groups over every stratum, for the counts of the Result and Report pages */
  function input(b) {
    const x = b.input, names = x[0].groups.map(g => g.name);
    const groups = names.map((n, i) => ({ name: n, values: x.flatMap(s => s.groups[i].values) }));
    return Object.assign({ groups, missing: names.map(n => ({ name: n, count: 0 })), strata: x.map(s => s.key) }, b.unit && b.unit.inTurn ? { turn: true } : {});
  }
  /* given in turn (handover.js gcmhInTurn): each one gives one value under each condition, so a unit is counted once over its k rows (result.js
     run, report-page.js); the hand-over's strata, one value in each group of each, or the result's input with turn; else 1 */
  const perUnit = (id, x) => {
    if (id !== 'gcmh') return 1;
    if (isRec(x) && x.turn === true && Array.isArray(x.groups)) return x.groups.length;
    return Array.isArray(x) && x.length && x.every(s => isRec(s) && Array.isArray(s.groups) && s.groups.length > 1 && s.groups.every(g => isRec(g) && Array.isArray(g.values) && g.values.length === 1)) ? x[0].groups.length : 1;
  };
  const plannedAs = (an, pr) => !!pr && !!pr.ok && !!pr.test && pr.test.alpha === an.alpha;

  /* ---------------- the plan ---------------- */
  const plans = (c, g) => {
    const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    /* gcmh given in turn: each one its own stratum, nothing else allowed for (job dead-paths-3a, 6 Dec 2026; handover.js gcmhInTurn) */
    if (c.id === 'gcmh' && c.inTurn) return c.factors !== 'two' && !blocks && !c.summary && k === g.length && k >= 2 && !c.start && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope && !c.sexWithin;
    if (!TESTS[c.id] || !(blocks || (c.id === 'gcmh' && c.factors === 'two' && !!c.f2)) || k !== g.length || c.start || c.log || c.reps || c.period || c.mixed || c.family || c.slope || c.inTurn || c.sexWithin) return false;
    if (c.id === 'cmh' || c.id === 'vanelteren' ? k !== 2 : c.id === 'vanelteren3' ? k < 3 : k < 2) return false;
    return rank(c.id) ? !c.summary || c.summary === 'mean' : !c.summary;
  };
  /* given in turn, each one a stratum: that name only for a choice given in turn (plan.js passes the choice) */
  const named = (id, c) => (FLOW[id] ? Object.assign([], { includes: n => new RegExp('^(?:One value per [^,()]+, then )?' + esc0(FLOW[id]) + ', stratified by .+$', 'i').test(String(n || '')) || (id === 'gcmh' && !!c && !!c.inTurn && String(n || '') === FLOW.gcmh + ', each one a stratum') }) : []);
  const planWords = (id, o, tr) => ({
    cmh: tr('Cochran-Mantel-Haenszel test without continuity correction, with the Mantel-Haenszel common odds ratio, the groups compared inside each stratum'),
    gcmh: tr('Generalised Cochran-Mantel-Haenszel test for general association, the groups compared inside each stratum'),
    vanelteren: tr("van Elteren's stratified rank test, the groups compared inside each stratum, two-sided"),
    vanelteren3: tr('Stratified rank test (Cochran-Mantel-Haenszel mean scores, modified ridit scores), the groups compared inside each stratum'),
  }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test across the strata', { a: alpha }), comparisons: tr('One test across the strata') });

  /* ---------------- the facts of a result ---------------- */
  /* pr: the engine's result; T: the test; m: the measure's name; many/one: the subjects' words; pt: the P as the caller writes it */
  /* turn: given in turn, each one its own stratum (job dead-paths-3a, 6 Dec 2026): the words say "within each of the 30 flies", never 30 strata listed */
  function mk(pr, T, m, many, one, pt, turn) {
    const names = pr.groups.map(g => g.name), binary = T === 'cmh' || (T === 'gcmh' && pr.outcomes.length === 2 && pr.outcomes.every(o => o === '0' || o === '1'));
    return { pr, T, m: (R.lowName ? R.lowName(colName(m)) : colName(m)) || 'outcome', many, one, names, a: names[0], b: names[1], k: names.length, binary, alpha: pr.test.alpha || 0.05, pt, ks: (pr.strata || []).length, turn: !!turn };
  }
  const chi = (x, tr) => tr('χ²({df}){nb}={nb}{v}, P{nb}={nb}{p}', { df: x.pr.test.df, v: num(x.pr.test.value, 2), p: x.pt, nb: NB });
  const ciOf = (e, tr) => (e && Array.isArray(e.ci) && e.ci.every(v => fin(v) || v === Infinity || v === null) ? tr('95%{nb}CI {lo} to {hi}', { lo: ratio(e.ci[0]), hi: ratio(e.ci[1]), nb: NB }) : tr('no interval'));
  const ps = v => num(v, 2);
  const psCi = (e, tr) => (e && Array.isArray(e.ci) && fin(e.ci[0]) && fin(e.ci[1]) ? tr('95%{nb}CI {lo} to {hi}', { lo: ps(e.ci[0]), hi: ps(e.ci[1]), nb: NB }) : tr('no interval'));
  /* the effect sizes: [label, value] pairs, each with its interval */
  function effects(x, tr) {
    const pr = x.pr, e = pr.effect;
    if (x.T === 'cmh') return [[tr('Mantel-Haenszel odds ratio, {b} against {a}', { a: x.a, b: x.b }), `${ratio(e.estimate)} (${ciOf(e, tr)})`]];
    if (x.T === 'vanelteren') return [[tr('Probability that a value in {b} is higher than one in {a}, inside a stratum', { a: x.a, b: x.b }), `${ps(e.estimate)} (${psCi(e, tr)})`]];
    return (pr.each || []).map(q => {
      const g = x.names[q.group], f = q.effect;
      if (x.T === 'vanelteren3') return [tr('Probability that a value in {b} is higher than one in {a}, inside a stratum', { a: x.a, b: g }), f ? `${ps(f.estimate)} (${psCi(f, tr)})` : tr('not estimated')];
      const label = q.outcome === undefined ? tr('Mantel-Haenszel odds ratio, {b} against {a}', { a: x.a, b: g }) : (pr.outcomes || []).length > 2 ? tr('Mantel-Haenszel odds ratio of {o} against the other categories, {b} against {a}', { o: yesNo(q.outcome), a: x.a, b: g }) : tr('Mantel-Haenszel odds ratio of {o}, {b} against {a}', { o: yesNo(q.outcome), a: x.a, b: g });
      return [label, f ? `${ratio(f.estimate)} (${ciOf(f, tr)})` : tr('not estimated')];
    });
  }
  const testName = (T, tr) => ({ cmh: tr('Cochran-Mantel-Haenszel test'), gcmh: tr('Generalised Cochran-Mantel-Haenszel test'), vanelteren: tr("van Elteren's test"), vanelteren3: tr('Cochran-Mantel-Haenszel mean-score test') }[T]);
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the finding, then the effect with its CI and P; the test and χ² are in
     All the details. The report keeps the full words. */
  function words(x, tr, plain) {
    const pP = tr('P{nb}={nb}{p}', { p: x.pt, nb: NB });
    const pr = x.pr, sig = pr.test.p < x.alpha, inside = x.turn ? tr('in an analysis stratified by {one} ({k} {many})', { k: x.ks, one: x.one, many: x.many }) : tr('in a stratified analysis with {k} strata', { k: x.ks });
    if (x.T === 'cmh') {
      const e = pr.effect, A = pr.groups[0], B = pr.groups[1], v = { m: x.m, a: x.a, b: x.b, ya: A.yes, na: A.n, yb: B.yes, nb: B.n, s: inside };
      const lead = !sig ? tr('{m} did not differ significantly between the {a} group ({ya}/{na}) and the {b} group ({yb}/{nb}), {s}', v)
        : e.estimate > 1 ? tr('{m} was more common in the {b} group ({yb}/{nb}) than in the {a} group ({ya}/{na}), {s}', v) : tr('{m} was less common in the {b} group ({yb}/{nb}) than in the {a} group ({ya}/{na}), {s}', v);
      if (plain) return [R.P.bound(R.sciLine(R.cap1(lead), tr('(odds ratio, {b} against {a}: {or}, {ci}; {pp})', { a: x.a, b: x.b, or: ratio(e.estimate), ci: ciOf(e, tr), pp: pP })))];
      return [R.P.bound(R.sciLine(R.cap1(lead), `(${tr('Mantel-Haenszel odds ratio, {b} against {a}: {or}, {ci}', { a: x.a, b: x.b, or: ratio(e.estimate), ci: ciOf(e, tr) })}; ${testName('cmh', tr)}: ${chi(x, tr)})`))];
    }
    if (x.T === 'vanelteren') {
      const e = pr.effect, v = { m: x.m, a: x.a, b: x.b, s: inside };
      const lead = !sig ? tr('{m} did not differ significantly between the {a} and {b} groups, {s}', v) : e.estimate > 0.5 ? tr('{m} was higher in the {b} group than in the {a} group, {s}', v) : tr('{m} was lower in the {b} group than in the {a} group, {s}', v);
      if (plain) return [R.P.bound(R.sciLine(R.cap1(lead), tr('(probability of a higher value in {b}: {p}, {ci}; {pp})', { b: x.b, p: ps(e.estimate), ci: psCi(e, tr), pp: pP })))];
      return [R.P.bound(R.sciLine(R.cap1(lead), `(${tr('probability of a higher value in {b}: {p}, {ci}', { b: x.b, p: ps(e.estimate), ci: psCi(e, tr) })}; ${testName('vanelteren', tr)}: ${chi(x, tr)})`))];
    }
    const lead = x.turn ? (sig ? tr('The conditions differed in {m}, {s}', { m: x.m, s: inside }) : tr('{m} did not differ significantly between the conditions, {s}', { m: x.m, s: inside })) : sig ? (rank(x.T) ? tr('{m} differed between the {k} groups, {s}', { m: x.m, k: x.k, s: inside }) : tr('The groups differed in {m}, {s}', { m: x.m, s: inside }))
      : (rank(x.T) ? tr('{m} did not differ significantly between the {k} groups, {s}', { m: x.m, k: x.k, s: inside }) : tr('{m} did not differ significantly between the groups, {s}', { m: x.m, s: inside }));
    /* each group against the first, said once: what the numbers are, then each group's (the full labels are in the table of estimates) */
    /* three or more categories: each category against the other categories (science review, 6 Dec 2026) */
    const each = pr.each || [], many = each.some(q => q.outcome !== undefined) && (pr.outcomes || []).length > 2;
    const what = x.T === 'vanelteren3' ? tr('the probability of a higher value') : many ? tr('the Mantel-Haenszel odds ratio of each category against the other categories') : tr('the Mantel-Haenszel odds ratio');
    const list = each.map(q => { const f = q.effect, g = x.names[q.group] + (q.outcome === undefined ? '' : ', ' + yesNo(q.outcome));
      return f ? tr('{v} ({ci}) for {g}', { v: x.T === 'vanelteren3' ? ps(f.estimate) : ratio(f.estimate), ci: x.T === 'vanelteren3' ? psCi(f, tr) : ciOf(f, tr), g }) : tr('not estimated for {g}', { g }); }).join('; ');
    const rel = list ? tr('Relative to {a}, {what} was {list}.', { a: x.a, what, list }) : '';
    if (plain) return [R.P.bound(`${R.cap1(lead)} (${pP}).`), rel].filter(Boolean);
    return [R.P.bound(R.sciLine(R.cap1(lead), `(${testName(x.T, tr)}, ${chi(x, tr)})`)), rel ? rel + ' ' + tr('The 95% CIs are not adjusted for multiple comparisons.') : ''].filter(Boolean);
  }
  /* the table: each group's counts (yes or no, or each category), or its n and median, over every stratum */
  function tableData(x, tr, groupCol) {
    const pr = x.pr, head0 = groupCol || tr('Group');
    if (x.T === 'cmh') return { head: [head0, tr('{m}: yes', { m: x.m }), tr('{m}: no', { m: x.m }), 'n'], rows: pr.groups.map(g => [g.name, String(g.yes), String(g.n - g.yes), String(g.n)]) };
    if (x.T === 'gcmh') return { head: [head0, ...pr.outcomes.map(yesNo), 'n'], rows: pr.groups.map(g => [g.name, ...g.byOutcome.map(String), String(g.n)]) };
    return { head: [head0, 'n', tr('Median')], rows: pr.groups.map(g => [g.name, String(g.n), fin(g.median) ? String(+g.median.toFixed(3)) : '']) };
  }
  const strataRow = (x, tr) => x.turn ? tr('each of the {k} {many} is its own stratum, with a value under every condition', { k: x.ks, many: x.many }) : tr('{k} strata ({used} with at least two {many}): {keys}', { k: x.ks, used: (x.pr.strata || []).filter(s => s.used).length, many: x.many, keys: (x.pr.strata || []).map(s => `${s.key} (n${NB}=${NB}${s.n})`).join(', ') });
  function checks(x, tr) {
    const out = [[tr('Strata'), strataRow(x, tr)]], mf = (x.pr.checks || []).find(c => c.id === 'mantel_fleiss');
    if (mf) out.push([tr('Counts'), mf.outcome === 'ok' ? tr('large enough for the chi-square approximation (Mantel-Fleiss criterion {v}, at least 5)', { v: num(mf.value, 1) }) : tr('small for the chi-square approximation (Mantel-Fleiss criterion {v}, under 5); the exact P is {p}', { v: num(mf.value, 1), p: x.pr.other && x.pr.other.exact ? num(x.pr.other.exact.p, 3) : '' })]);
    out.push([tr('Same effect in every stratum'), tr('assumed, as planned; not tested')]);
    return out;
  }

  /* ---------------- the figure: shares (yes or no, categories) or each value, by group ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', PAL = ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#F0E442', '#999999'];
  const TX = (x0, y0, t, o) => `<text x="${x0}" y="${y0}" font-size="17" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const L = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1.5"/>`;
  /* vals: for rank tests, each group's values over every stratum (the result's input) */
  function chart(x, tr, groupCol, vals) {
    const pr = x.pr, k = pr.groups.length, X0 = 78, X1 = x.T === 'gcmh' && !x.binary ? 340 : 460, Y0 = 236, Y1 = 22;
    let lo = 0, hi = 1;
    if (rank(x.T)) { const all = (vals || []).flat().filter(fin); lo = Math.min(...all); hi = Math.max(...all); if (!(hi > lo)) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.06; lo -= pad; hi += pad; }
    const y = v => (Y0 - (Y0 - Y1) * (v - lo) / (hi - lo)).toFixed(1);
    const yTitle = rank(x.T) ? x.m : x.binary ? tr('{m}: yes (%)', { m: x.m }) : tr('Share of {many} (%)', { many: x.many });
    const ticks = rank(x.T) ? [0, 1, 2, 3, 4].map(i => lo + (hi - lo) * (i + 0.5) / 5).map(v => +v.toPrecision(2)) : [0, 0.25, 0.5, 0.75, 1];
    let s = ticks.map(t => L(72, y(t), X0, y(t)) + TX(68, +y(t) + 6, rank(x.T) ? t : t * 100, ' text-anchor="end"')).join('')
      + L(X0, 16, X0, Y0) + L(X0, Y0, X1, Y0) + `<text transform="translate(18 129) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(cut(yTitle, 30))}</text>`;
    const gap = Math.min(160, (X1 - X0) / k), cx = i => (X0 + X1) / 2 + 1 + (i - (k - 1) / 2) * gap;
    pr.groups.forEach((g, i) => { s += L(cx(i), Y0, cx(i), 242) + TX(cx(i), 261, cut(g.name, k > 3 ? 8 : 14), ' text-anchor="middle"'); });
    s += TX((X0 + X1) / 2, 288, cut(groupCol || '', 30), ' text-anchor="middle"');
    if (rank(x.T)) {
      pr.groups.forEach((g, i) => {
        const v = (vals[i] || []).filter(fin), u = cx(i), seen = new Map();
        v.forEach(val => { const n = seen.get(val) || 0; seen.set(val, n + 1); const dx = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 7; s += `<circle cx="${(u + dx).toFixed(1)}" cy="${y(val)}" r="4.5" fill="${PAL[i % PAL.length]}" stroke="#fff" stroke-width="1"/>`; });
        if (fin(g.median)) s += `<path d="M${u - 22} ${y(g.median)}H${u + 22}" stroke="${INK}" stroke-width="3"/>`;
      });
    } else if (x.binary) {
      pr.groups.forEach((g, i) => {
        const share = x.T === 'cmh' ? g.share : g.shares[1], ci = x.T === 'cmh' ? g.ci : null, u = cx(i), c = PAL[i % PAL.length];
        if (ci) s += `<path d="M${u - 10} ${y(ci[0])}H${u + 10}M${u} ${y(ci[0])}V${y(ci[1])}M${u - 10} ${y(ci[1])}H${u + 10}" stroke="${INK}" stroke-width="2.2" fill="none"/>`;
        s += i % 2 ? `<rect x="${u - 8}" y="${(+y(share) - 8).toFixed(1)}" width="16" height="16" fill="${c}" stroke="#fff" stroke-width="1.4"/>` : `<circle cx="${u.toFixed(1)}" cy="${y(share)}" r="8" fill="${c}" stroke="#fff" stroke-width="1.4"/>`;
      });
    } else {
      const w = Math.min(60, gap * 0.6);
      pr.groups.forEach((g, i) => { let acc = 0; g.shares.forEach((v, j) => { s += `<rect x="${(cx(i) - w / 2).toFixed(1)}" y="${y(acc + v)}" width="${w.toFixed(1)}" height="${((Y0 - Y1) * v).toFixed(1)}" fill="${PAL[j % PAL.length]}" stroke="#fff" stroke-width="1"/>`; acc += v; }); });
      pr.outcomes.slice(0, 8).forEach((o, j) => { s += `<rect x="352" y="${22 + j * 24}" width="14" height="14" fill="${PAL[j % PAL.length]}"/>` + `<text x="372" y="${35 + j * 24}" font-size="14" fill="${INK}">${esc(cut(yesNo(o), 9))}</text>`; });
    }
    return `<svg viewBox="0 0 480 300" font-family="Lexend,sans-serif" role="img" aria-label="${esc(yTitle)}">${s}</svg>`;
  }
  function caption(x, tr) {
    const size = x.pr.groups.map(g => `${g.name} n${NB}=${NB}${g.n}`).join(', ');
    if (x.turn) return x.binary ? tr('Share of {many} with a yes for {m} (%) under each condition ({size}). The test compares the conditions within each {one}.', { many: x.many, m: x.m, size, one: x.one })
      : tr('Share of {many} in each category of {m} (%) under each condition ({size}). The test compares the conditions within each {one}.', { many: x.many, m: x.m, size, one: x.one });
    if (rank(x.T)) return tr('{m} of each {one} by group ({size}), over all {k} strata; the line is the median. The test compares the groups inside each stratum.', { m: x.m, one: x.one, size, k: x.ks });
    if (x.binary) return x.T === 'cmh' ? tr('Share of {many} with a yes for {m} (%) by group ({size}), over all {k} strata. Bars are the 95% CI (Wilson). The test compares the groups inside each stratum.', { many: x.many, m: x.m, size, k: x.ks })
      : tr('Share of {many} with a yes for {m} (%) by group ({size}), over all {k} strata. The test compares the groups inside each stratum.', { many: x.many, m: x.m, size, k: x.ks });
    return tr('Share of {many} in each category of {m} (%) by group ({size}), over all {k} strata. The test compares the groups inside each stratum.', { many: x.many, m: x.m, size, k: x.ks });
  }
  const valsOf = groups => (groups || []).map(g => (g.values || []).map(Number));

  /* ---------------- the Result page and All the details ---------------- */
  function ofPage(p, kit) {
    const { PL } = kit, R0 = p.result, s = PL().subj((p.plan && p.plan.answers) || {}), pr = R0.primary.result;
    const turn = !!(R0.handover && R0.handover.unit && R0.handover.unit.inTurn);
    return Object.assign(mk(pr, R0.primary.test, R0.data.measureCol, s.many, s.one, R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor), turn), { D: R0.data, vals: valsOf(R0.data.groups || (R0.input && R0.input.groups)) });
  }
  const elTable = ({ head, rows }, el) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(t => el('th', { text: t })))), el('tbody', {}, rows.map(r => el('tr', {}, r.map(t => el('td', { text: t }))))));
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p, kit), ck = checks(x, tr);
    const fig = el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, tr, x.D.groupCol, x.vals) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink ? kit.editLink() : null);
    return { words: words(x, tr, true), table: el('div', {}, elTable(tableData(x, tr, x.D.groupCol), el), el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c[0] + ': ' }), c[1] + '.')))), figure: fig };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, x = ofPage(p, kit), pr = x.pr;
    const test = [el('h3', { text: tr('Test') }), kv([[tr('Test'), planWords(x.T, {}, tr)], [tr('Statistic'), `χ²(${pr.test.df}) = ${num(pr.test.value, 2)}`], [tr('P value'), x.pt], [tr('Significance level'), String(pr.test.alpha)],
      pr.other && pr.other.exact ? [tr('Exact P (conditional)'), num(pr.other.exact.p, 4)] : null].filter(Boolean)),
    el('h3', { text: tr('Estimate') }), kv(effects(x, tr).concat(x.T === 'vanelteren' || x.T === 'vanelteren3' ? [[tr('Interval'), tr('van Elteren weights 1/(N + 1), Brunner-Munzel-type interval')]] : [[tr('Interval'), tr('Robins-Breslow-Greenland')]])
      .concat(x.T === 'gcmh' || x.T === 'vanelteren3' ? [[tr('Several groups'), tr('95% CIs each for that comparison alone, not adjusted')]] : [])),   /* off the Result page since plain words (science review, 6 Dec 2026) */
    el('h3', { text: tr('Checks') }), kv(checks(x, tr))];
    return { data: [el('h3', { text: tr('Counts') }), elTable(tableData(x, tr, x.D.groupCol), el)], test };
  }

  /* ---------------- the report (registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?= ?[=<])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return Object.assign(mk(pr, c.test, m.name, c.many, c.one, pr.test.shown ? R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor) : kit.fmtP(pr.test.p), !!(r.unit && r.unit.inTurn)), { vals: valsOf(r.input && r.input.groups), gcol: c.fOne ? cap1(c.fOne) : '' });
  }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableData(x, tr, x.gcol);
      return { tables: [{ columns: t.head, rows: t.rows }, { columns: [tr('Estimate'), tr('Value')], rows: effects(x, tr) }],
        paragraphs: [italicP(words(x, tr).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    figure: (c, kit) => ({ label: kit.tr('Figure 1.'), caption: caption(ofReport(c, kit), kit.tr) }),
    testRow(c, { tr }) {
      return { cmh: tr('The two groups were compared with the Cochran-Mantel-Haenszel test without continuity correction, stratified by each combination of the variables taken into account. The common odds ratio was estimated by the Mantel-Haenszel method, with a Robins-Breslow-Greenland 95% CI'),
        gcmh: tr('Groups were compared with the generalised Cochran-Mantel-Haenszel test for general association (Landis, Heyman and Koch 1978), stratified by each combination of the variables taken into account. Each group was compared with the first by the Mantel-Haenszel odds ratio with its 95% CI'),
        vanelteren: tr("Groups were compared with van Elteren's stratified rank test (two-sided; van Elteren 1960), in which values are ranked within each stratum and the stratum statistics combined with weights of 1/(N + 1). The weighted probability of a higher value is given with its 95% CI"),
        vanelteren3: tr("Groups were compared with a stratified rank test (Cochran-Mantel-Haenszel mean scores with modified ridit scores; Landis, Heyman and Koch 1978), the extension of van Elteren's test to three or more groups. Each group was set against the first by van Elteren's test, with the weighted probability of a higher value and its 95% CI") }[c.test];
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }))]
        .concat(checks(x, tr).map(q => row(q[0], cap1(q[1]))));
    },
    effectRows(c, kit) { const x = ofReport(c, kit); return effects(x, kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, reason: tr('no figure is drawn for this test') };
      const f = inp.plan.factor || {}, x = mk(pr, inp.test && inp.test.id, m.name, (inp.plan.unit || {}).many || tr('units'), (inp.plan.unit || {}).one || tr('unit'), '');
      const w = Math.min(pageW || 120, 120), h = Math.round(w * 300 / 480 * 10) / 10;
      return { ok: true, svg: chart(x, tr, f.one ? cap1(f.one) : '', valsOf(r.input && r.input.groups)).replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  /* the page before the run for gcmh given in turn (job dead-paths-3a, 6 Dec 2026): each one appears under every condition, so the page counts
     one answer per one under each condition (as the Cochran Q test's page, counts.js); a sheet with each one once keeps the groups' own page */
  function screen(d, an, { tr, PL }) {
    if (!an || an.id !== 'gcmh' || !d || !Array.isArray(d.rows)) return null;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), groupsOf = new Map();
    live.forEach(r => { if (!groupsOf.has(r.id)) groupsOf.set(r.id, new Set()); groupsOf.get(r.id).add(r.group); });
    if (![...groupsOf.values()].some(g => g.size > 1)) return null;
    const s = PL().subj({}), k = d.order.length, keys = live.map(r => r.id + '\u0001' + r.group);
    const counts = d.order.map(g => new Set(live.filter(r => r.group === g).map(r => r.id)).size);
    return { card: tr('Compare conditions'), title: tr('Compare conditions'),
      heads: [tr('Columns'), tr('Conditions'), tr('{u} per condition', { u: cap1(s.many) }), tr('Values')],
      cells: [`${d.groupCol}, ${d.measureCol}`, d.order.join(', '), counts.join(', '), tr('Answers')],
      checks: [[new Set(keys).size === keys.length, tr('One answer per {one} under each condition', { one: s.one })], [k >= 2, k === 2 ? tr('Two conditions') : tr('{n} conditions', { n: k })], [live.length > 0, tr('Answers to count')]] };
  }
  R.register({ id: 'strata', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, screen, reportDoc, describeRefusal: true });
})(typeof window !== 'undefined' ? window : globalThis);

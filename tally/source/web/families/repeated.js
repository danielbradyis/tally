// The repeated-measures family (job fam-repeated, 29 Nov 2026): repeated-measures ANOVA (Huynh-Feldt corrected, then
// a paired t-test for each comparison, Holm-adjusted), the same on log values, and the Friedman test (then the
// Hodges-Lehmann shift with Wilcoxon signed-rank tests, Holm-adjusted). Each unit is measured under every condition: the
// input is one list per condition, place i the same unit in every list (handover.js). The Friedman test is the one extra
// check of the two ANOVAs. Numbers come only from the engine (A.rmanova, A.logrmanova, A.friedman, A.onesample);
// nothing is computed here except the residuals the Q-Q plot draws (the same arithmetic as the engine's own check, and a
// test holds the two together). The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const lowName = t => R.lowName(t);   /* a sheet name in a sentence (registry.js; trial-gaps b) */
  if (!R) return;
  const IV = R.interval;   /* the Hodges-Lehmann interval's true level (registry.js interval) */
  /* the Friedman pairs' interval methods (N8): one method for every pair is named alone; two name their pairs, "Exact: B − A; Normal approximation: C − A" */
  function ivMethods(pairs, name, exact, normal) {
    const by = [[exact, []], [normal, []]];
    for (const q of pairs) if (Array.isArray(q.ci)) by[/exact$/.test(String(q.method || '')) ? 0 : 1][1].push(`${name(q.of[0])} − ${name(q.of[1])}`);
    const used = by.filter(m => m[1].length);
    return used.length > 1 ? used.map(m => `${m[0]}: ${m[1].join(', ')}`).join('; ') : used.map(m => m[0]).join('');
  }
  const TESTS = {
    rmanova: { input: { kind: 'repeated' }, extra: ['friedman'], report: true },
    logrmanova: { input: { kind: 'repeated' }, extra: ['friedman'], report: true },
    friedman: { input: { kind: 'repeated' }, extra: [], report: true },
  };
  const NAMES = { rmanova: 'Repeated-measures ANOVA', logrmanova: 'Repeated-measures ANOVA on log values', friedman: 'Friedman test' };
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  /* a P the engine shows as "7.5e-9" is written 7.5 × 10⁻⁹ (the same number, in the usual way) */
  const sci = t => { const m = /^(\d+(?:\.\d+)?)e(-?\d+)$/.exec(String(t)); return m ? `${m[1]} × 10${String(Number(m[2])).replace(/./g, c => SUP[c])}` : String(t); };
  /* the P of a check, as the checks write it: 3 decimals below 0.1, else 2; below 0.001 as 2.2 × 10⁻⁷ */
  /* below the engine's floor (1e-15, or 0) a bound, as the shared P words (registry.js), so a sentence reads "P < 1 × 10⁻¹⁵" once bounded (round 3) */
  /* below 0.001 "< 0.001 (2.2 × 10⁻⁷)", as every P in a sentence (job figure-words, 5 Dec 2026; registry.js P.text) */
  const pc = x => (!Number.isFinite(x) ? '' : x < 1e-15 ? R.P.text(x, null, true) : x < 0.001 ? R.P.text(x, x >= 1e-4 ? String(Number(x.toPrecision(2))) : x.toExponential(1)) : x < 0.1 ? x.toFixed(3) : x.toFixed(2));
  /* a check on the Result page: 2 significant figures from 0.001 up (R.P.two), below that as pc and then "< 0.001" alone via R.P.main */
  const pc2 = x => (Number.isFinite(x) && x >= 0.001 ? R.P.two(x) : pc(x));
  /* the Shapiro-Wilk check is not run below the engine's sizes (normrule.mjs): the words say so, as the report's checks do */
  const notRun = (ck, unit, tr) => tr('not run. With {n} {u} in {k} conditions, this check cannot reliably tell normal from non-normal data', { n: ck.n, u: unit, k: ck.k });
  /* a name in a sentence: its first letter lower case, unless its first word is an abbreviation (TG, BMI) (N12) */
  const lower = t => { const w = String(t).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(t) : String(t).charAt(0).toLowerCase() + String(t).slice(1); };
  /* a number with a real minus sign, never "−0.00" (N9); a heading with no unit has no empty parentheses (N11, registry.js) */
  const signed = (f, v, d) => { const x = f(v, d); return /^-0?\.?0*$/.test(x) ? x.slice(1) : x.replace(/^-/, '−'); };
  const noEmpty = R.noEmpty;
  const unitOf = col => { const m = /\(([^)]+)\)\s*$/.exec(col || ''); return m ? m[1] : ''; };
  const bare = col => String(col || '').replace(/\s*\([^)]*\)\s*$/, '');

  /* ---------------- running ---------------- */
  /* input: [{ name, values }], one per condition, the values aligned by unit (the hand-over's) */
  async function runs(A, id, input, options, unit, call) {
    /* D2 (families-r, 29 Nov 2026): the engine's sums of squares lose digits on values far from zero (1e6 with a spread of 1e-2); F, the effect sizes
       and every difference are the same after subtracting one number, so a far-off sheet is centred before the run and the group means and medians put back */
    const all = id === 'rmanova' ? input.flatMap(x => x.values) : [], mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0;
    const sd = all.length > 1 ? Math.sqrt(all.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (all.length - 1)) : 0;
    const shift = all.length && Math.abs(mean) > 1e3 * sd ? mean : 0;
    const primary = await call(A, id, shift ? input.map(x => ({ name: x.name, values: x.values.map(v => v - shift) })) : input, options);
    if (shift && primary.result && primary.result.ok && Array.isArray(primary.result.groups)) for (const g of primary.result.groups) for (const k of ['mean', 'median']) if (Number.isFinite(g[k])) g[k] += shift;
    const robustness = [];
    if (id !== 'friedman') robustness.push(await call(A, 'friedman', input, options && Number.isInteger(options.control) ? { control: options.control } : undefined));
    const means = [];
    for (const x of input) means.push(Object.assign({ name: x.name }, await call(A, id === 'logrmanova' ? 'logonesample' : 'onesample', { name: x.name, values: x.values }, id === 'logrmanova' ? { value: 1 } : { value: 0 })));
    return { primary, robustness, power: { test: 'power', result: null, reason: 'not_for_repeated_measures' }, means };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 3) return 'fewer_than_3_conditions';
    return input.some(x => !x || !Array.isArray(x.values) || x.values.length !== input[0].values.length) ? 'units_differ_in_length' : null;
  };
  /* the plan (plan.js): the flow's choice c runs as chosen: one factor, the conditions of the plan, nothing added */
  const plans = (c, g) => {
    const k = c.k || g.length;
    return c.factors === 'one' && k === g.length && k >= 3 && (!c.summary || c.summary === 'mean' || (c.summary === 'share' && c.id === 'friedman')) && !c.slope && !c.start && !c.blocks && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family;
  };
  function planWords(id, { control }, tr) {
    const many = control ? tr("for each condition against {c} with Holm's correction, two-sided", { c: control }) : tr("for each pair with Holm's correction, two-sided");
    return id === 'friedman' ? tr("Friedman test, then Wilcoxon signed-rank tests {many}", { many })
      : id === 'logrmanova' ? tr("Repeated-measures ANOVA on log values with the Huynh-Feldt correction, then paired t-tests on the log values {many}", { many })
      : tr("Repeated-measures ANOVA with the Huynh-Feldt correction, then paired t-tests {many}", { many });
  }
  /* each unit gives one value under each condition: the Result page counts a unit's k rows as one unit (N1, results-r-1, 29 Nov 2026) */
  const perUnit = (id, input) => (Array.isArray(input) && input.length ? input.length : 1);
  /* the engine's record is the plan's: its level, Holm over the planned comparisons, against the planned control or every pair; the ANOVA two-sided
     (its follow-up t-tests), the Friedman test's chi-square upper-tailed with two-sided signed-rank tests after it (result.js run) */
  const plannedAs = (an, pr) => {
    const t = pr && pr.test, fam = pr && pr.effect && pr.effect.family, names = ((pr && pr.groups) || []).map(g => g.name);
    return !!(pr && pr.ok && t && fam) && t.alpha === an.alpha && t.sided === (an.id === 'friedman' ? 'upper' : 'two') && /^holm/.test(String(fam.adjustment))
      && (an.id === 'friedman' || t.correction === 'huynh_feldt_lecoutre')   /* the ANOVAs: the planned Huynh-Feldt (Lecoutre) correction (round 3) */
      && (an.control ? fam.control === names.indexOf(an.control) : fam.control == null) && (pr.effect.pairs || []).length === an.pairs;
  };
  const planCompares = (c, g, k, canRun) => {
    const control = canRun && k > 2 && c.follow === 'control' ? g[0] : '';
    return { control, pairs: control ? k - 1 : k * (k - 1) / 2 };
  };

  /* ---------------- the Friedman P: which P, from where, and whether it can be relied on ---------------- */
  /* the engine gives test.method: 'chi_square_approximation_tie_corrected' (the P is the approximation), or, once it
     counts exactly below 10 units, 'exact_permutation' or 'monte_carlo_permutation' with the approximation in pChiSquare */
  function friedmanP(t, n, alpha) {
    const m = String(t.method || ''), exact = m === 'exact_permutation', mc = m === 'monte_carlo_permutation';
    const small = n < 10;
    /* the approximation is rough below 10 units: its P is trusted for the conclusion only when it is far from the level */
    const far = t.p < alpha / 10 || t.p > 4 * alpha;
    return { kind: exact ? 'exact' : mc ? 'monte_carlo' : 'chi_square', small, far, reliable: exact || mc || !small, settled: exact || mc || !small || far };
  }

  /* ---------------- the Result page ---------------- */
  /* what the Result page said before plain words (job plain-words, 6 Dec 2026), said in All the details: the test with its statistic
     and how P was found, the correction, the tests for each pair and Holm, which SD Hedges' gz uses and that the intervals are not adjusted */
  function moved(p, kit) {
    const { tr, PL, f } = kit, Rs = p.result, D = Rs.data, s = PL().subj(p.plan.answers), pr = Rs.primary.result, T = Rs.primary.test, t = pr.test;
    const log = T === 'logrmanova', rank = T === 'friedman', n = pr.groups[0].n, alpha = (Rs.planned && Rs.planned.alpha) || t.alpha || 0.05, pairs = pr.effect.pairs || [];
    const pv = (x, sh, below) => R.P.text(x, sh, below);
    let stat;
    if (rank) {
      const fp = friedmanP(t, n, alpha);
      const from = fp.kind === 'exact' ? tr('from the exact permutation test') : fp.kind === 'monte_carlo' ? tr('from {n} random shuffles of the values within each {u}', { n: Number.isInteger(t.shuffles) ? String(t.shuffles).replace(/\B(?=(\d{3})+$)/g, ',') : '100,000', u: s.one }) : tr('from the chi-square approximation');
      stat = tr('Friedman test: χ²({d}) = {x}, P = {p} {from}.', { d: t.df, x: f(t.value, 1), p: pv(t.p, t.shown, t.belowFloor), from });
    } else {
      stat = tr('{test} with Huynh-Feldt correction, ε = {e}: F({d1}, {d2}) = {F}, P = {p}. The 95% CI of partial η² is approximate, on Greenhouse-Geisser degrees of freedom.', { test: log ? tr('Repeated-measures ANOVA on log values') : tr('Repeated-measures ANOVA'), e: f(t.epsilon, 2), d1: f(t.df[0], 2), d2: f(t.df[1], 2), F: f(t.value, 1), p: pv(t.p, t.shown, t.belowFloor) });
    }
    const ctl = pr.effect.family && Number.isInteger(pr.effect.family.control) ? pr.effect.family.control : null;
    const meth = rank ? tr('Hodges-Lehmann shift and Wilcoxon signed-rank tests') : log ? tr('paired t-tests on the log values') : tr('paired t-tests');
    const cu = unitOf(D.groupCol), each = ctl === null ? tr('Every pair of conditions') : tr('Each other condition against {c}', { c: cu ? `${D.order[ctl]} ${cu}` : D.order[ctl] });
    const gzOn = !rank && pairs.some(q => q.standardised && Number.isFinite(q.standardised.estimate));
    const tail = rank ? (pairs.some(q => !IV.short(q) && q.ci) ? ' ' + tr('The intervals are not adjusted.') : '')
      : gzOn ? ' ' + (log ? tr('Hedges’ gz uses the SD of each pair’s differences between log values; the 95% CIs are for each pair alone and are not adjusted.') : tr('Hedges’ gz uses the SD of each pair’s differences; the 95% CIs are for each pair alone and are not adjusted.')) : '';
    return R.P.bound(stat + ' ' + tr('{each} were compared with {meth}, with Holm adjustment; the table gives the results.', { each, meth }) + tail);
  }
  function view(p, kit) {
    const { el, tr, PL, f, list, cap } = kit;
    const Rs = p.result, D = Rs.data, a = p.plan.answers, s = PL().subj(a), pr = Rs.primary.result, T = Rs.primary.test;
    const dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2)), u = D.unitShort, log = T === 'logrmanova', rank = T === 'friedman';
    const alpha = (Rs.planned && Rs.planned.alpha) || pr.test.alpha || 0.05;
    const many = PL().unitIsHolder(a) ? tr('cages') : s.many, k = D.order.length, name = i => D.order[i];
    const ctl = pr.effect.family && Number.isInteger(pr.effect.family.control) ? pr.effect.family.control : null;
    const cu = unitOf(D.groupCol), cname = ctl === null ? '' : (cu ? `${name(ctl)} ${cu}` : name(ctl));
    const pv = (x, sh, below) => R.P.text(x, sh, below), bound = R.P.bound;   /* below the engine's floor "< 1 × 10⁻¹⁵" (N2) */
    const n = pr.groups[0].n, t = pr.test, differed = t.p < alpha, M = D.measure, m = lower(M);
    const pairs = pr.effect.pairs;
    /* plain words (job plain-words, 6 Dec 2026): the finding with its P, the effect size, then what the table holds; the test, its
       statistic, the correction, Holm and which SD Hedges' gz uses are in All the details (moved()) */
    const pp = tr('P = {p}', { p: pv(t.p, t.shown, t.belowFloor) });
    const lead = differed ? tr('{m} differed between the {k} conditions ({pp}).', { m: M, k, pp }) : tr('{m} did not differ significantly between the {k} conditions ({pp}).', { m: M, k, pp });
    const v = pr.variance;
    const size = rank ? tr('Kendall’s W = {w}.', { w: f(pr.effect.estimate, 2) }) : tr('Partial η² = {e} (95% CI {lo} to {hi}).', { e: f(v.partialEtaSquared, 2), lo: f(v.ci && v.ci[0], 2), hi: f(v.ci && v.ci[1], 2) });
    const each = ctl === null ? tr('The table compares every pair of conditions.') : tr('The table compares each other condition with {c}.', { c: cname });
    const words = [bound([lead, size, each].join(' '))];
    const gzOn = !rank && pairs.some(q => q.standardised && Number.isFinite(q.standardised.estimate));

    /* the table: one row per condition; with a control, each row's change from it and its Holm P; else the pairs in a second table */
    /* a share of yes per holder (job share-figure-build): the tables in % and percentage points, like the figure */
    const shr = R.unitWords(p, tr, kit.PL().subj(p.plan.answers)).share && !log, U = shr ? '%' : u, dU = shr ? tr('percentage points') : PL().diffUnit(D.unit);
    const dec = v => (shr ? f(100 * v, 1) : f(v, dd));
    const fm = v => (shr ? signed(f, 100 * v, 1) : signed(f, v, dd)), ci = q => (IV.short(q) ? fm(q.estimate) : `${fm(q.estimate)} (${fm(q.ci[0])} ${tr('to')} ${fm(q.ci[1])})`);   /* a shorter-level interval is in the details, not in a 95% CI column */
    const at = i => pairs.find(q => q.of[0] === i && (ctl === null || q.of[1] === ctl));
    const first = D.groupCol || tr('Condition');
    const centre = (rank ? [R.medHead(U, tr)] : log ? [tr('Geometric mean ({u})', { u: U })] : [tr('Mean ({u})', { u: U }), tr('SD ({u})', { u: U })]).map(noEmpty);
    const cells = i => (rank ? [R.medCell(pr.groups[i].median, ((D.groups || [])[i] || {}).values, dec, tr)] : (log ? [pr.groups[i].geometricMean] : [pr.groups[i].mean, pr.groups[i].sd]).map(dec)).map(v => el('td', { text: v }));
    /* no interval shown (every one under 95%): the headings say no 95% CI */
    const anyCi = pairs.some(q => !IV.short(q) && q.ci);
    const change = noEmpty(log ? tr('Ratio to {c}, 95% CI', { c: cname }) : anyCi ? tr('Change from {c}, 95% CI ({u})', { c: cname, u: dU }) : tr('Change from {c} ({u})', { c: cname, u: dU }));
    const head = ts => el('thead', {}, el('tr', {}, ts.map(x => el('th', { text: x }))));
    const gz = q => { const z = q && q.standardised; return !z || !Number.isFinite(z.estimate) ? '' : Array.isArray(z.ci) ? `${signed(f, z.estimate, 2)} (${signed(f, z.ci[0], 2)} ${tr('to')} ${signed(f, z.ci[1], 2)})` : signed(f, z.estimate, 2); };
    const gzHead = gzOn ? [tr('Hedges’ gz, 95% CI')] : [], gzCell = q => (gzOn ? [el('td', { text: gz(q) })] : []);
    const table = ctl !== null
      ? el('table', { class: 'rtab' }, head([first, ...centre, change, ...gzHead, tr('P (Holm)')]),
        el('tbody', {}, D.order.map((g, i) => { const q = i === ctl ? null : at(i);
          return el('tr', {}, el('td', { text: g }), ...cells(i), el('td', { text: q ? ci(q) : '' }), ...gzCell(q), el('td', { text: q ? R.P.cell(q.pHolm, q.pHolmShown) : '' })); })))
      : [el('table', { class: 'rtab' }, head([first, ...centre]), el('tbody', {}, D.order.map((g, i) => el('tr', {}, el('td', { text: g }), ...cells(i))))),
        el('table', { class: 'rtab' }, head([tr('Pair'), noEmpty(log ? tr('Ratio, 95% CI') : anyCi ? tr('Difference, 95% CI ({u})', { u: dU }) : tr('Difference ({u})', { u: dU })), ...gzHead, tr('P (Holm)')]),
          el('tbody', {}, pairs.map(q => el('tr', {}, el('td', { text: `${name(q.of[0])} ${log ? tr('over') : '−'} ${name(q.of[1])}` }), el('td', { text: ci(q) }), ...gzCell(q), el('td', { text: R.P.cell(q.pHolm, q.pHolmShown) })))))];
    const tableNode = Array.isArray(table) ? el('div', {}, ...table) : table;

    /* the checks, each with its conclusion */
    const concl = x => (x < alpha ? tr('{m} differed between the conditions', { m: /^A\s/.test(m) ? 'a' + m.slice(1) : m }) : tr('the conditions did not differ significantly'));
    const checks = [];
    if (rank) {
      /* below 10 units the engine's P is a permutation P, said in the sentence with nothing to caution; the caveat is for the chi-square P only */
      const fp = friedmanP(t, n, alpha), pT = pv(t.p, t.shown, t.belowFloor);
      if (fp.kind === 'chi_square') {
        const text = !fp.small ? tr('P = {p} is a chi-square approximation, which is reliable with {n} {u} (10 or more).', { p: pT, n, u: many })
          : fp.far ? tr('P = {p} is a chi-square approximation, which is rough with {n} {u} (under 10); Tally cannot yet give the exact P. P is so far from {a} that this does not change the conclusion: {c}.', { p: pT, n, u: many, a: alpha, c: concl(t.p) })
          : tr('P = {p} is a chi-square approximation, which is rough with {n} {u} (under 10); Tally cannot yet give the exact P. P is close enough to {a} that the approximation could put it on the wrong side, so it cannot be relied on to say whether {m} differed.', { p: pT, n, u: many, a: alpha, m });
        checks.push([tr('Reliability of the overall P'), R.P.main(text)]);
      }
    } else {
      const mt = (pr.checks || []).find(x => x.id === 'sphericity'), sw = (pr.checks || []).find(x => x.method === 'shapiro_wilk'), gg = pr.sensitivity && pr.sensitivity.result;
      if (mt) checks.push([tr('Sphericity'), R.P.main(tr('Mauchly W = {w}, P = {p}; Huynh-Feldt correction applied', { w: f(mt.value, 2), p: pc2(mt.p) }))]);
      if (gg && Number.isFinite(gg.p)) checks.push([tr('Greenhouse-Geisser correction'), R.P.main(tr('ε = {e}, P = {p}; {c}', { e: f(gg.epsilon, 2), p: pc2(gg.p), c: concl(gg.p) })) + '.']);
      if (sw && sw.outcome === 'not_run') checks.push([tr('Normality of the residuals'), notRun(sw, sw.n === 1 ? s.one : many, tr) + tr('; the Friedman test, which does not assume it, is in All the details.')]);
      else if (sw && Number.isFinite(sw.p)) checks.push([tr('Normality of the residuals'), sw.outcome === 'no_departure'
        ? R.P.main(tr('consistent with a normal distribution (Shapiro-Wilk W = {w}, P = {p}).', { w: f(sw.value, 2), p: pc2(sw.p) }))
        : R.P.main(tr('not consistent with a normal distribution (Shapiro-Wilk W = {w}, P = {p}); the Friedman test, which does not assume it, is in All the details.', { w: f(sw.value, 2), p: pc2(sw.p) }))]);
    }
    const checkNode = !checks.length ? [] : [el('h3', { text: tr('Checks') }), ...checks.map(([h, x]) => el('p', {}, el('b', { text: h + ':' }), ' ' + R.P.bound(x)))];
    return { words: [words.join(' ')], table: el('div', {}, tableNode, ...checkNode), figure: drawn(kit, D, a, many, rank, p) };
  }

  /* Figure 1: each unit's line across the conditions, the bold line the figure code's mean (the code draws no interval here) */
  function drawn(kit, D, a, many, rank, p) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    /* a holder's mean or share when holders were counted (each dot one vial), the measure as a share of yes per holder (job dead-paths-e2, review round 1) */
    const uw = R.unitWords(p, tr, kit.PL().subj(a)), yTitle = uw.share ? uw.yTitle : `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`;
    /* a share of yes per holder (job share-figure-build, 6 Dec 2026; mockup "paired B"): in %, every holder its own faint line, tied dots side by
       side, bold bars of the medians (means) joined, no interval on a condition (figures spec row 2) */
    const G0 = p.result && p.result.primary && p.result.primary.result && p.result.primary.result.groups;
    if (uw.share && kit.root.TallyShareFigure && Array.isArray(G0)) {
      const yT = tr('{y} (%)', { y: uw.yTitle }), names = D.groups.map(g => g.name);
      const fig = kit.root.TallyShareFigure.paired({ names, shares: D.groups.map(g => g.values), centre: G0.map(g => (rank ? g.median : g.mean)), yTitle: yT, diff: null, label: yT });
      const v = { y: yT, one: uw.one, many: uw.many, n: D.groups[0].values.length, list: names.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + names[names.length - 1] };
      return el('figure', { class: 'rfig', 'data-share': 'repeated' }, el('div', { class: 'svgbox', svg: fig.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }),
        rank ? tr('{y} in each {one}, {list} (n = {n} {many}); tied dots sit side by side. Black bars: medians.', v) : tr('{y} in each {one}, {list} (n = {n} {many}); tied dots sit side by side. Black bars: means.', v)), kit.editLink());
    }
    /* the same simple figure as the independent groups (Daniel, 29 Nov 2026): dots per condition, the mean (the median for Friedman) and its bracket next to them, and thin light-grey lines joining each unit's readings, under the dots and the mean (Daniel, 2 Dec 2026) */
    const r = F.make({ ...R.joinedLook(rank, D.groups.map(g => g.name), p.result.primary.test === 'logrmanova'), titles: { x: bare(D.groupCol) || null } }, { groups: D.groups, yTitle });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const one = uw.held ? uw.one : a.share === 'yes' && a.whole === 'yes' ? tr('cage') : kit.PL().subj(a).one; if (uw.held) many = uw.many;
    const col = lowName(bare(D.groupCol)) || tr('condition');
    const legend = tr('{y} by {col} (n = {n} {u}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { y: yTitle, col, n: D.groups[0].values.length, u: many, one, mid: rank ? tr('median') : p.result.primary.test === 'logrmanova' ? tr('geometric mean') : tr('mean'), bar: rank ? tr('quartiles') : tr('95% CI') });
    const main = el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
    const dp = diffPanel(kit, D, rank, p);
    return dp ? el('div', { class: 'rfigs' }, main, dp) : main;
  }
  /* the one source of Figure 2, for the Result page and the report (Word too). o: { order, pairs, log, rank, du } -> { svg, caption } or null */
  function diffParts(tr, SF, o) {
    const { order, log, rank } = o, pairs = o.pairs || [];
    if (!SF || !SF.forest || !pairs.length) return null;
    const items = pairs.filter(q => Number.isFinite(q.estimate)).map(q => { const c = IV.ci95(q);
      return { label: [order[q.of[0]], `${log ? tr('over') : '−'} ${order[q.of[1]]}`], at: q.estimate, lo: c ? c[0] : null, hi: c ? c[1] : null }; });
    if (!items.length) return null;
    const yTitle = log ? tr('Ratio') : noEmpty(tr('Difference ({u})', { u: o.du }));
    const r = SF.forest({ items, ref: log ? 1 : 0, log, yTitle, label: yTitle });
    const what = log ? tr('ratio') : rank ? tr('Hodges-Lehmann estimate') : tr('mean difference'), ref = log ? tr('a ratio of 1') : tr('no difference');
    return { svg: r.svg, caption: items.some(q => q.lo !== null) ? tr('Each pair of conditions listed in the table. Bold mark: {what}. Bracket: 95% CI. Dashed line: {ref}.', { what, ref })
      : tr('Each pair of conditions listed in the table. Bold mark: {what}. Dashed line: {ref}.', { what, ref }) };
  }
  /* the second panel (Daniel, 7 Dec 2026; Weissgerber 2015, Ho 2019): every paired difference the table lists, as the engine's estimate (mean difference, Hodges-Lehmann shift
     for Friedman, ratio on logs) with its 95% CI, in the outcome's units, a dashed line at no difference. Nothing is computed here. */
  /* the Result page's second panel (Daniel, 7 Dec 2026; Weissgerber 2015, Ho 2019): the engine's estimate for every pair the table lists, with its 95% CI */
  function diffPanel(kit, D, rank, p) {
    const { el, tr } = kit, pr = p.result.primary.result;
    if (R.unitWords(p, tr, kit.PL().subj(p.plan.answers)).share) return null;
    const q = diffParts(tr, kit.root.TallyShareFigure, { order: D.order, pairs: pr.effect && pr.effect.pairs, log: p.result.primary.test === 'logrmanova', rank, du: kit.PL().diffUnit(D.unit) });
    return q ? el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: q.svg }), el('figcaption', {}, el('b', { text: tr('Figure 2.') + ' ' }), q.caption)) : null;
  }
  /* the report's Figure 2: the same drawing and caption, from the report's inputs, as a figure of the page's width. -> { ok, svg, page, caption } or null */
  function diffReport(inp, pageW, kit) {
    const { tr } = kit, T = inp.test || {}, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
    if (inp.plan.measures.length !== 1 || !pr || !pr.ok || !r.input || (inp.notes || []).includes('values_are_holder_shares')) return null;
    const PLn = kit.root.TallyPlan, q = diffParts(tr, kit.root.TallyShareFigure, { order: r.input.groups.map(g => g.name), pairs: pr.effect && pr.effect.pairs, log: T.id === 'logrmanova', rank: T.id === 'friedman',
      du: PLn && PLn.diffUnit ? PLn.diffUnit(m.unit) : m.unit });
    const vb = q && /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(q.svg);
    if (!vb) return null;
    const w = Math.round(Math.min(pageW || 170, +vb[1] * 0.3528) * 10) / 10, h = Math.round(+vb[2] * w / +vb[1] * 10) / 10;
    return { ok: true, svg: q.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `), page: { w, h }, caption: q.caption };
  }

  /* ---------------- All the details ---------------- */
  /* the residuals of the repeated-measures model (value less unit mean less condition mean plus grand mean; on logs for the
     log test): what the engine's Shapiro-Wilk check reads, drawn here as a Q-Q plot */
  function residuals(groups, log) {
    const Y = groups[0].values.map((_, i) => groups.map(g => (log ? Math.log(g.values[i]) : g.values[i])));
    const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length, rowM = Y.map(mean), colM = groups.map((_, j) => mean(Y.map(r => r[j]))), gm = mean(colM), out = [];
    Y.forEach((r, i) => r.forEach((v, j) => out.push(v - rowM[i] - colM[j] + gm)));
    return out;
  }
  function details(p, kit) {
    const { el, tr, PL, f, kv } = kit;
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test, log = T === 'logrmanova', rank = T === 'friedman', u = D.unitShort, dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2));
    const sf = (v, d) => signed(f, v, d), pv = (x, sh, below) => R.P.text(x, sh, below), t = pr.test, ctl = Rs.planned && Rs.planned.control, du = PL().diffUnit(D.unit), name = i => D.order[i];
    const head = ts => el('thead', {}, el('tr', {}, ts.map(x => el('th', { text: x }))));
    const rows = D.order.map((g, i) => { const e = Rs.means && Rs.means[i] && Rs.means[i].result && Rs.means[i].result.effect, c = pr.groups[i];
      const centre = rank ? [c.median] : log ? [c.geometricMean] : [c.mean, c.sd];
      return el('tr', {}, el('td', { text: g }), el('td', { text: String(c.n) }), ...centre.map(v => el('td', { text: f(v, dd) })), ...(rank ? [] : [el('td', { text: e && e.ci ? `${f(e.ci[0], dd)} ${tr('to')} ${f(e.ci[1], dd)}` : '' })])); });
    const data = [el('h3', { text: tr('Descriptives') }),
      el('table', { class: 'rtab' }, head([D.groupCol || tr('Condition'), 'n', ...((rank ? [tr('Median ({u})', { u })] : log ? [tr('Geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u })])).map(noEmpty), ...(rank ? [] : [tr('95% CI of mean ({u})', { u })])].map(noEmpty)), el('tbody', {}, rows))];
    if (!rank) {
      const mt = (pr.checks || []).find(x => x.id === 'sphericity'), sw = (pr.checks || []).find(x => x.method === 'shapiro_wilk');
      data.push(el('h3', { text: tr('Assumption checks') }), kv([
        mt && Number.isFinite(mt.p) ? [tr('Mauchly'), R.P.bound(tr('Sphericity: W = {w}, P = {p}', { w: f(mt.value, 2), p: pc(mt.p) }))] : null,
        sw && Number.isFinite(sw.p) ? [tr('Shapiro-Wilk'), R.P.bound(tr('Residuals: W = {w}, P = {p}', { w: f(sw.value, 2), p: pc(sw.p) }))] : sw && sw.outcome === 'not_run' ? [tr('Shapiro-Wilk'), notRun(sw, sw.n === 1 ? kit.PL().subj(p.plan.answers).one : kit.PL().subj(p.plan.answers).many, tr)] : null]));
      const C = kit.root.Charts;
      if (sw && C && C.qq && C.THEMES) {
        const q = C.qq(residuals(D.groups, log), C.THEMES.light, 300, 260, { yTitle: log ? tr('Residual (log)') : noEmpty(tr('Residual ({u})', { u })), xTitle: tr('Normal quantile') });
        data.push(el('figure', { class: 'rfig qq' }, el('div', { class: 'svgbox', svg: q.svg }), el('figcaption', { text: tr('Normal Q-Q plot of the residuals') })));
      }
    }
    const who = ctl ? tr('for each condition against {c}, Holm-adjusted, two-sided', { c: ctl }) : tr('for each pair, Holm-adjusted, two-sided');
    const test = [el('h3', { text: tr('Test') }), kv(rank ? [
      [tr('Test'), tr('Friedman test, then Wilcoxon signed-rank tests {many}', { many: who })],
      [tr('Statistic'), `χ²(${t.df}) = ${f(t.value, 2)}`],
      [tr('P value'), pv(t.p, t.shown, t.belowFloor)],
      Number.isFinite(t.pChiSquare) ? [tr('P value, chi-square approximation'), pv(t.pChiSquare, t.pChiSquareShown)] : null,
      [tr('Kendall’s W'), f(pr.effect.estimate, 2)],
      Rs.planned ? [tr('Significance level'), String(Rs.planned.alpha)] : null] : [
      [tr('Test'), tr('{t} with Huynh-Feldt (Lecoutre) correction, then paired t-tests {many}', { t: log ? tr('Repeated-measures ANOVA on log values') : tr('Repeated-measures ANOVA'), many: log ? tr('on the log values {w}', { w: who }) : who })],
      [tr('Statistic'), `F(${f(t.df[0], 2)}, ${f(t.df[1], 2)}) = ${f(t.value, 2)}`],
      [tr('P value'), pv(t.p, t.shown, t.belowFloor)],
      [tr('Huynh-Feldt ε (at most 1)'), f(t.epsilon, 3)],
      pr.sensitivity && pr.sensitivity.result ? [tr('Greenhouse-Geisser ε'), f(pr.sensitivity.result.epsilon, 3)] : null,
      [tr('Uncorrected'), R.P.bound(`F(${t.dfUncorrected[0]}, ${t.dfUncorrected[1]}), P = ${pc((pr.checks.find(x => x.id === 'uncorrected_f') || {}).p)}`)],
      Rs.planned ? [tr('Significance level'), String(Rs.planned.alpha)] : null]),
    el('h3', { text: tr('Estimate') }),
    kv(pr.effect.pairs.map(q => [noEmpty(`${name(q.of[0])} ${log ? tr('over') : '−'} ${name(q.of[1])}${log ? '' : ` (${du})`}`), IV.short(q) ? tr('{e}, {iv}; P (Holm) {p}', { e: sf(q.estimate, dd), iv: IV.words(q, v => sf(v, dd), tr('n = {n}', { n: D.groups[0].values.length }), tr), p: pv(q.pHolm, q.pHolmShown) }) : tr('{e}, 95% CI {lo} to {hi}; P (Holm) {p}', { e: sf(q.estimate, dd + (log ? 1 : 0)), lo: sf(q.ci[0], dd + (log ? 1 : 0)), hi: sf(q.ci[1], dd + (log ? 1 : 0)), p: pv(q.pHolm, q.pHolmShown) })
        + (q.standardised && Number.isFinite(q.standardised.estimate) ? '; ' + (Array.isArray(q.standardised.ci) ? tr('Hedges’ gz {g}, 95% CI {lo} to {hi}', { g: sf(q.standardised.estimate, 2), lo: sf(q.standardised.ci[0], 2), hi: sf(q.standardised.ci[1], 2) }) : tr('Hedges’ gz {g}', { g: sf(q.standardised.estimate, 2) })) : '')])
      .concat(rank ? [[tr('Interval method'), ivMethods(pr.effect.pairs, name, tr('Exact'), tr('Normal approximation'))]] : [[tr('Partial η²'), tr('{e} (approximate 95% CI {lo} to {hi})', { e: f(pr.variance.partialEtaSquared, 2), lo: f(pr.variance.ci && pr.variance.ci[0], 2), hi: f(pr.variance.ci && pr.variance.ci[1], 2) })],
        [tr('Interval method'), tr('Noncentral F on the Greenhouse-Geisser degrees of freedom, not the Huynh-Feldt ones of the test: in our simulation it kept closer to 95% coverage when sphericity fails')],
        [tr('Generalised η²'), f(pr.variance.generalisedEtaSquared && pr.variance.generalisedEtaSquared.estimate, 2)]]))];
    test.push(el('p', { class: 'note', text: moved(p, kit) }));
    if ((Rs.robustness || []).length) {
      const body = Rs.robustness.map(x => { const r = x.result; return el('tr', {}, el('td', { text: kit.name(x.test) || x.test }), el('td', { text: r && r.ok && r.test ? R.P.cell(r.test.p, r.test.shown, r.test.belowFloor) : tr('not available') })); });
      test.push(el('h3', { text: tr('Extra checks, not planned in advance') }), el('table', { class: 'rtab' }, head([tr('Check'), tr('P')]), el('tbody', {}, body)),
        el('p', { class: 'note', text: tr('They do not change the result above; they show whether it holds without the assumptions of the planned test.') }));
    }
    return { data, test };
  }

  /* ---------------- the report's words (report-writer.js) ---------------- */
  const CHECK_NAME = { friedman: (tr, c) => tr('Friedman test, which compares ranks within each {one} instead of values', { one: c.one }) };
  const report = {
    about(tid, prim, groups, { tr }) {
      const fam = prim && prim.ok && prim.effect ? prim.effect.family : null;
      const ctl = fam && Number.isInteger(fam.control) && fam.control >= 0 && fam.control < groups.length ? groups[fam.control] : '';
      return { rank: tid === 'friedman', control: ctl, ownShape: true, units: prim && prim.ok && prim.counts && Number.isInteger(prim.counts.total) ? prim.counts.total : undefined,
        testThe: tid === 'friedman' ? tr('the Wilcoxon signed-rank test') : tid === 'logrmanova' ? tr('the paired t-test on log values') : tr('the paired t-test'), meanName: tid === 'logrmanova' ? tr('geometric mean') : undefined, testName: tid === 'friedman' ? tr('Wilcoxon signed-rank test') : tr('Paired t-test'),
        /* each pair's standardised effect (effect-gaps, 5 Dec 2026): its name and its SD, for Table 2 and the Results words */
        gName: tid === 'friedman' ? undefined : tr('Hedges’ gz'), gSd: tid === 'friedman' ? undefined : tid === 'logrmanova' ? tr('Hedges’ gz uses the SD of each pair’s differences between log values.') : tr('Hedges’ gz uses the SD of each pair’s differences.') };
    },
    pairs(entry, names, { norm }) {
      const res = entry && entry.result;
      if (!res || !res.ok || !res.effect || !Array.isArray(res.effect.pairs)) return null;
      if (!['rmanova', 'logrmanova', 'friedman'].includes(entry.test)) return null;
      /* a ratio is read on the log scale for its direction; the ratio with its 95% CI and each pair's Hedges' g_z (effect-gaps, 5 Dec 2026, Q190)
         ride beside it, turned as the pair is (the later condition against the earlier) */
      const ratio = entry.test === 'logrmanova', ix = v => (typeof v === 'number' ? v : names.indexOf(v));
      const more = (o, q) => {
        const flip = ix(q.of[0]) < ix(q.of[1]), z = q.standardised;
        if (z && Number.isFinite(z.estimate)) o.g = { estimate: flip ? -z.estimate : z.estimate, ci: Array.isArray(z.ci) ? (flip ? [-z.ci[1], -z.ci[0]] : z.ci.slice()) : null };
        if (ratio && Number.isFinite(q.estimate)) o.ratio = { estimate: flip ? 1 / q.estimate : q.estimate, ci: Array.isArray(q.ci) ? (flip ? [1 / q.ci[1], 1 / q.ci[0]] : q.ci.slice()) : null };
        return o;
      };
      return res.effect.pairs.filter(q => Number.isFinite(q.pHolm)).map(q => more(ratio ? norm(q.of, Math.log(q.estimate), null, q.pHolm, names) : norm(q.of, q.estimate, IV.ci95(q) || (IV.short(q) ? null : q.ci), q.pHolm, names), q));
    },
    rankWay: () => undefined,
    overall(c, { tr, rich, merge, bound, P, fixed, fmtP, fmtT, R: Rf, inText }) {
      const out = [];
      c.measures.forEach((m, i) => {
        const res = Rf(c, m) && Rf(c, m).primary && Rf(c, m).primary.result;
        const t = res && res.test;
        if (!t) return;
        const name = c.measures.length > 1 ? inText(m) + ' ' : '';
        if (out.length) out.push('; ');
        const dfs = Array.isArray(t.df) ? t.df : Array.isArray(t.dfHF) ? t.dfHF : [t.df1, t.df2];
        out.push(...(c.test === 'friedman' ? rich('{name}χ²({d}) = {x}, {P} = {p}', { name, d: t.df, x: fixed(t.value, 1), P, p: fmtT(t) })
          : rich('{name}F({d1}, {d2}) = {F}, {P} = {p}', { name, d1: fixed(dfs[0], 2), d2: fixed(dfs[1], 2), F: fixed(t.value, 1), P, p: fmtT(t) })));
      });
      if (!out.length) return [];
      return bound(merge([(c.test === 'friedman' ? tr('Friedman test') : tr('Repeated-measures ANOVA with Huynh-Feldt correction')) + ', ', ...out, '.']));
    },
    testRow(c, nP, { tr, rich, P }) {
      const t = c.test === 'friedman' ? tr('Friedman test') : c.test === 'logrmanova' ? tr('Repeated-measures ANOVA on log values with the Huynh-Feldt correction') : tr('Repeated-measures ANOVA with the Huynh-Feldt correction');
      const pw = c.test === 'friedman' ? tr('Wilcoxon signed-rank tests') : c.test === 'logrmanova' ? tr('paired t-tests on the log values') : tr('paired t-tests');
      const tail = c.test === 'friedman' ? tr('Both compare ranks within each {one}', { one: c.one }) : tr('Each {one} is compared with itself under every condition', { one: c.one });
      return c.control ? rich("{t}, then {pw} for each condition against {c} ({n} comparisons), with Holm's adjustment of {P}. {tail}", { t, pw, c: c.control, n: nP, P, tail })
        : rich("{t}, then {pw} for each of the {n} pairs of conditions, with Holm's adjustment of {P}. {tail}", { t, pw, n: nP, P, tail });
    },
    /* the row "Shape of the data" (the writer's ownShape hook): the Friedman test needs none; the ANOVA's own two checks */
    shapeRow(c, { tr, fixed, fmtP, R: Rf }) {
      if (c.test === 'friedman') return tr('The Friedman test compares ranks within each {one}, so it does not assume a normal shape', { one: c.one });
      const ck = Rf(c, c.measures[0]).primary.result.checks || [], sw = ck.find(x => x.method === 'shapiro_wilk'), mt = ck.find(x => x.id === 'sphericity');
      const what = sw ? (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('not consistent with a normal distribution')) : '';
      const v = sw ? { w: fixed(sw.value, 2), p: fmtP(sw.p), what } : null;
      const a = sw && sw.outcome === 'not_run' ? tr('Normality check: {why}', { why: notRun(sw, sw.n === 1 ? c.one : c.many, tr) })
        : sw ? R.P.bound(c.test === 'logrmanova' ? tr('Residuals of the log values: Shapiro-Wilk W = {w}, P = {p}, {what}', v) : tr('Residuals: Shapiro-Wilk W = {w}, P = {p}, {what}', v))
        : tr('Normality of the residuals: not known');
      const b = mt && Number.isFinite(mt.p) ? R.P.bound(tr('Sphericity: Mauchly W = {w}, P = {p}; Huynh-Feldt correction applied', { w: fixed(mt.value, 2), p: fmtP(mt.p) })) : tr('Sphericity: not tested; the Huynh-Feldt correction was applied as planned');
      return a + '. ' + b;
    },
    effectRows(c, { tr, fixed, row, R: Rf }) {
      const r = Rf(c, c.measures[0]).primary.result;
      if (c.test === 'friedman') return [row(tr('Kendall’s W'), tr('{w}. The agreement of the rankings across the {many}, from 0 (none) to 1 (complete); no interval is given for it', { w: fixed(r.effect && r.effect.estimate, 2), many: c.many })),
        row(tr('Interval method'), tr('The Hodges-Lehmann intervals of the pairs: {m}', { m: ivMethods((r.effect && r.effect.pairs) || [], i => c.groups[i], tr('exact'), tr('normal approximation')) || tr('none given') }) + ' ' + tr('The intervals are not adjusted for the several pairs.')),
        ...(((r.effect && r.effect.pairs) || []).some(q => IV.short(q)) ? [row(tr('Interval level'), ((r.effect && r.effect.pairs) || []).filter(q => IV.short(q)).map(q => `${c.groups[q.of[0]]} − ${c.groups[q.of[1]]}: ` + IV.words(q, v => fixed(v, 2), tr('n = {n}', { n: c.ns[0] }), tr)).join('; '))] : [])];
      const v = r.variance, fx = x => fixed(x, 2);
      const ratios = c.test === 'logrmanova' && r.effect && Array.isArray(r.effect.pairs) ? [row(tr('Ratio (95% CI)'), tr('{list}. Each is the geometric-mean ratio of the first condition to the second, for that pair alone (the interval is not adjusted); a ratio of 1 means the two geometric means are equal', { list: r.effect.pairs.filter(q => q.ci).map(q => `${c.groups[q.of[0]]} ${tr('over')} ${c.groups[q.of[1]]} ${fx(q.estimate)} (${fx(q.ci[0])} ${tr('to')} ${fx(q.ci[1])})`).join('; ') }))] : [];
      return [...ratios, row(tr('Partial eta squared'), tr('{e} (approximate 95% CI {lo} to {hi}, on Greenhouse-Geisser degrees of freedom, not the Huynh-Feldt ones of the test). The share of the variation, once the {many} are allowed for, that goes with the condition', { e: fixed(v && v.partialEtaSquared, 2), lo: fixed(v && v.ci && v.ci[0], 2), hi: fixed(v && v.ci && v.ci[1], 2), many: c.many }))];
    },
    checkName: (id, c, { tr }) => (CHECK_NAME[id] ? CHECK_NAME[id](tr, c) : null),
    checkShort: (id, { tr }) => (id === 'friedman' ? tr('the Friedman test') : null),
    checkOverall: (e, { rich, P, fmtP }) => (e.test === 'friedman' && e.result && e.result.test ? rich('{P} = {p} overall', { P, p: fmtP(e.result.test.p) }) : []),
    diffFigure: diffReport,
    figure: T => ({ rank: T.id === 'friedman', median: T.id === 'friedman', welchPairs: false, unitLines: true }),
    figureCaption(c, { tr, list, withUnit }) {
      const which = c.measures.length > 1 ? list(c.measures.map(withUnit)) : c.measures[0] ? c.measures[0].name : '', who = c.who, rank = c.test === 'friedman';
      return tr('{which} of {who} under {k} conditions (n = {n} {many}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { which, who, k: c.groups.length, n: c.ns[0], many: c.many, one: c.one, mid: rank ? tr('median') : c.test === 'logrmanova' ? tr('geometric mean') : tr('mean'), bar: rank ? tr('quartiles') : tr('95% CI') });
    },
  };

  R.register({ id: 'repeated', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, perUnit, plannedAs, report });
})(typeof window !== 'undefined' ? window : globalThis);

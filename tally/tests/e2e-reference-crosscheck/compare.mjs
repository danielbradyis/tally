// End-to-end reference cross-check: Tally's numbers against the Python reference, one scenario at a time (job
// tally-beta-e2e-scipy-crosscheck, 16 Dec 2026). Every check names the Tally field and the reference value. Tolerances: a statistic, df,
// correlation or effect size within 1e-6 absolute plus 1e-4 relative; a P value within 1e-7 absolute plus 1e-4 relative; a location
// (mean difference, CI bound, slope) within 1e-7 of the data's scale plus 1e-4 relative; a fitted curve's EC50 within 1e-3 relative.
// Where a test has several accepted conventions, Tally's own declared method picks the reference; a value that matches another accepted
// convention instead is counted as a convention difference, never silently passed. -> { status, checks, note }
//   status: pass | convention | refused-agree (the reference is undefined too) | refused-design (a refusal Tally documents for such data) | bug
// MIT License, Copyright (c) 2026 Daniel Brady.

const num = v => (v === 'inf' ? Infinity : v === '-inf' ? -Infinity : typeof v === 'number' ? v : v === null || v === undefined ? null : Number(v));
function within(a, b, kind, scale, relMin = 0) {
  a = num(a); b = num(b);
  if (b === null || Number.isNaN(b)) return null;                                 // no reference: not compared
  if (!Number.isFinite(b)) return a === null || a === b || (Number.isFinite(a) && Math.abs(a) > 1e12) ? true : false;
  if (a === null || !Number.isFinite(a)) return false;
  const abs = kind === 'p' ? 1e-7 : kind === 'loc' ? 1e-7 * (scale || 1) : kind === 'loose' ? 0 : 1e-6, rel = Math.max(relMin, kind === 'loose' ? 1e-3 : 1e-4);
  return Math.abs(a - b) <= abs + rel * Math.abs(b);
}
/* the scale of a scenario's values, for location tolerances */
function scaleOf(t) {
  const v = [];
  const walk = x => { if (typeof x === 'number') v.push(Math.abs(x)); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(t.groups || t.pairs || t.x || t.rows || []);
  return v.length ? Math.max(1e-300, v.reduce((a, b) => a + b, 0) / v.length) : 1;
}
/* the floating-point conditioning of a scenario: a statistic built from means of values near K with a spread of sd can only be trusted to
   about eps * K / sd relative (a mean of values near 1e9 is rounded to 1e-7), so a gap below 50 times that is a precision limit, not a bug */
function condOf(t) {
  const v = [];
  const walk = x => { if (typeof x === 'number') v.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') ['y', 't'].forEach(k => typeof x[k] === 'number' && v.push(x[k])); };
  walk(t.groups || t.pairs || t.x || t.rows || []);
  if (v.length < 3) return 0;
  const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
  return sd > 0 ? 50 * 2.220446049250313e-16 * Math.abs(m) / sd : 0;
}
const sortNum = a => a.slice().sort((x, y) => x - y);
const DEFINED = (r, keys) => r && !r.error && keys.every(k => r[k] !== null && r[k] !== undefined && r[k] !== 'inf' && r[k] !== '-inf');
/* variants where Tally may refuse by design: n of 1 or 2 per arm, no spread, cells of one, replicates not declared, incomplete repeated measures */
const REFUSAL_OK = m => !!(m && (m.tiny || m.zerovar || m.allzero || m.single || m.repsUndeclared || m.atMu || m.perfect || m.empty || m.allCens));

export function compare(s, built, x, ref) {
  const checks = [], sc = scaleOf(s.truth), m = s.mess || {}, cond = condOf(s.truth);
  const add = (name, tally, r, kind = 'stat', o = {}) => { const ok = within(tally, r, kind, sc); if (ok === null) return;
    if (!ok && cond > 1e-4 && within(tally, r, kind, sc, cond)) { checks.push({ name, ok: false, sev: 'convention', tally: num(tally), ref: num(r), why: `within the double-precision limit (relative ${cond.toPrecision(2)}) of data near ${Math.round(sc)} with a tiny spread` }); return; }
    checks.push({ name, ok, sev: o.sev || 'bug', tally: num(tally), ref: num(r), why: o.why }); };
  const fact = (name, ok, tally, r, o = {}) => checks.push({ name, ok, sev: o.sev || 'bug', tally, ref: r, why: o.why });
  const pair = (name, t2, r2, kind = 'loc', o) => { if (!Array.isArray(t2) || !Array.isArray(r2)) return; add(name + ' low', t2[0], r2[0], kind, o); add(name + ' high', t2[1], r2[1], kind, o); };
  /* one of several conventions: Tally's declared one is the reference; a match with another is a convention difference */
  const conv = (name, tally, options, declared, kind = 'p') => {
    const d = options.find(o => o.key === declared) || options[0];
    const ok = within(tally, d.ref, kind, sc);
    if (ok === null) return;
    if (ok) { checks.push({ name, ok: true, sev: 'bug', tally, ref: d.ref }); return; }
    if (cond > 1e-4 && within(tally, d.ref, kind, sc, cond)) { checks.push({ name, ok: false, sev: 'convention', tally: num(tally), ref: num(d.ref), why: `within the double-precision limit (relative ${cond.toPrecision(2)})` }); return; }
    const other = options.find(o => o !== d && within(tally, o.ref, kind, sc));
    checks.push({ name, ok: false, sev: other ? 'convention' : 'bug', tally: num(tally), ref: num(d.ref), why: other ? `matches ${other.key}, not the declared ${d.key}` : `declared ${d.key}` });
  };

  const pr = x && x.primary && x.primary.result;
  if (!built || !built.ok || !pr || !pr.ok) {
    const reason = built && !built.ok ? built.reason : pr ? pr.reason || pr.error || 'engine_not_ok' : 'no_result';
    const undefinedRef = !ref || !!ref.error || refUndefined(s.id, ref);
    if (undefinedRef) return { status: 'refused-agree', checks, note: reason };
    if (s.family === 'parse') return s.expect === 'value' ? { status: 'refused-defect', checks: [{ name: 'refused numbers it should read', ok: false, sev: 'bug', tally: reason, ref: 'readable' }], note: reason } : { status: 'refused-design', checks, note: reason };
    /* a missing survival time is not censoring: Tally asks the user rather than drop the patient (handover.js, blank_time) */
    if (s.id === 'kaplanmeier' && reason === 'blank_time') return { status: 'refused-design', checks, note: reason };
    if (REFUSAL_OK(m) || tooFewForTable(s)) return { status: 'refused-design', checks, note: reason };
    return { status: 'refused-defect', checks: [{ name: 'refused data the reference can analyse', ok: false, sev: 'bug', tally: reason, ref: 'defined', why: JSON.stringify(built && built.detail || pr && pr.detail || '').slice(0, 200) }], note: reason };
  }
  if (!ref || ref.error) return { status: 'refused-agree', checks, note: 'reference error: ' + (ref && ref.error) };
  const T = pr.test || {}, E = pr.effect || {}, G = pr.standardised || {};
  /* the units the engine counted (after averaging technical replicates or holders), else the values handed over */
  const inputN = pr.counts && Array.isArray(pr.counts.byGroup) ? pr.counts.byGroup : x.input && Array.isArray(x.input.groups) ? x.input.groups.map(g => (g.values || []).length) : null;

  /* reading: the values Tally passed to the test equal the truth */
  if (s.family === 'parse' && s.expect === 'refuse-or-note') {
    const told = (built.left || []).length > 0 || !!(built.unit && built.unit.leftMissing) || (built.missing || []).some(q => q.count > 0);
    fact('a cell that is not a number is left out with a count the user sees', told, { left: built.left, leftMissing: built.unit && built.unit.leftMissing }, 'reported', { why: 'dropped unsaid' });
  }
  if (s.family === 'two-group' || s.family === 'k-group' || s.family === 'parse') {
    const tg = s.truth.groups;
    fact('units per group (reading)', JSON.stringify(inputN) === JSON.stringify(tg.map(g => g.length)), inputN, tg.map(g => g.length),
      { why: m.repsUndeclared ? 'technical replicates not declared as several readings: each well counted as a separate unit (pseudoreplication)' : 'values lost or added while reading the sheet' });
    if (!built.unit.averaged && JSON.stringify(inputN) === JSON.stringify(tg.map(g => g.length))) x.input.groups.forEach((g, i) => {
      const a = sortNum(g.values), b = sortNum(tg[i]); const bad = a.findIndex((v, j) => !within(v, b[j], 'loc', sc));
      fact(`values of ${s.truth.names[i]} (reading)`, bad < 0, bad < 0 ? null : a[bad], bad < 0 ? null : b[bad]);
    });
  }
  if (s.family === 'nested') {
    const cm = s.truth.reps ? ref.cageMeans : ref.cageMeans;
    fact('cages per group (reading)', JSON.stringify(inputN) === JSON.stringify(cm.map(g => g.length)), inputN, cm.map(g => g.length), { why: 'the analysis unit is the cage' });
  }

  const id = s.id;
  if (s.family === 'nested') {
    const r = id === 'student' ? ref.student : ref.welch, rr = id === 'student' ? ref.student_rows : ref.welch_rows;
    conv('t (cage means)', T.value, [{ key: 'mean of mouse means', ref: r.t }, { key: 'mean of all readings', ref: rr.t }], 'mean of mouse means', 'stat');
    add('df', T.df, r.df); add('P', T.p, r.p, 'p'); add('difference', E.estimate, r.diff, 'loc'); pair('difference CI', E.ci, r.ci);
  } else if ((id === 'welch' || id === 'student') && s.family === 'parse' && checks.some(q => !q.ok)) {
    /* misread values: the numbers below would only repeat the reading error */
  } else if (id === 'welch' || id === 'student') {
    add('t', T.value, ref.t); add('df', T.df, ref.df); add('P', T.p, ref.p, 'p'); add('difference', E.estimate, ref.diff, 'loc'); pair('difference CI', E.ci, ref.ci);
    add('Hedges g', G.estimate, ref.g); gci(G, ref);
  } else if (id === 'mannwhitney') {
    add('U', T.value, ref.U2);
    const meth = String(T.method || '');
    if (meth === 'montecarlo') montecarlo(T, ref.p_exact_ties !== undefined ? ref.p_exact_ties : ref.p_asymptotic);
    else { const declared = meth === 'exact' ? (T.ties ? 'exact, ties (conditional)' : 'exact') : T.continuity === false ? 'asymptotic' : 'asymptotic_cc';
      conv('P', T.p, [{ key: 'exact', ref: ref.p_exact }, { key: 'exact, ties (conditional)', ref: ref.p_exact_ties }, { key: 'exact, ties, 2 x tail', ref: ref.p_exact_ties_double }, { key: 'asymptotic_cc', ref: ref.p_asymptotic_cc }, { key: 'asymptotic', ref: ref.p_asymptotic }], declared); }
    fact('ties flagged', !!T.ties === !!ref.ties, !!T.ties, !!ref.ties);
    add('Hodges-Lehmann shift', E.estimate, ref.hl, 'loc');
  } else if (id === 'pairedt' || id === 'onesample') {
    if (id === 'pairedt') fact('pairs used (reading)', pr.differences && pr.differences.n === ref.n, pr.differences && pr.differences.n, ref.n, { why: 'incomplete pairs, missing cells or exclusions read wrongly' });
    add('t', T.value, ref.t); add('df', T.df, ref.df); add('P', T.p, ref.p, 'p'); add('mean difference', E.estimate, ref.diff, 'loc'); pair('difference CI', E.ci, ref.ci);
    add('Hedges g (dz / one-sample)', G.estimate, ref.g); gci(G, ref);
  } else if (id === 'wilcoxon' || id === 'wilcoxon1') {
    if (id === 'wilcoxon') fact('pairs used (reading)', pr.differences && pr.differences.n === ref.n, pr.differences && pr.differences.n, ref.n);
    add('V (sum of positive ranks)', T.value, ref.V); fact('zeros dropped', T.zeros === ref.zeros, T.zeros, ref.zeros);
    if (T.method === 'montecarlo') montecarlo(T, ref.p_exact_ties !== undefined ? ref.p_exact_ties : ref.p_approx);
    else { const declared = T.method === 'exact' ? (T.ties || T.zeros ? 'exact, ties (conditional)' : 'exact') : T.continuity === false ? 'approx' : 'approx_cc';
      conv('P', T.p, [{ key: 'exact', ref: ref.p_exact }, { key: 'exact, ties (conditional)', ref: ref.p_exact_ties }, { key: 'exact, ties, 2 x tail', ref: ref.p_exact_ties_double }, { key: 'approx_cc', ref: ref.p_approx_cc }, { key: 'approx', ref: ref.p_approx }], declared); }
    conv('Hodges-Lehmann shift', E.estimate, [{ key: 'zeros dropped', ref: ref.hl_nz }, { key: 'zeros kept', ref: ref.hl_all }], (E.zerosDropped || 0) > 0 ? 'zeros dropped' : 'zeros kept', 'loc');
  } else if (id === 'blandaltman') {
    fact('pairs used (reading)', (pr.points || []).length === ref.n, (pr.points || []).length, ref.n);
    add('bias', E.estimate, ref.bias, 'loc'); pair('bias CI', E.ci, ref.bias_ci); add('SD of differences', pr.limits && pr.limits.sd, ref.sd, 'loc');
    add('lower limit', pr.limits && pr.limits.lower.estimate, ref.lower, 'loc'); add('upper limit', pr.limits && pr.limits.upper.estimate, ref.upper, 'loc');
    const L = pr.limits || {};
    for (const side of ['lower', 'upper']) if (L[side] && Array.isArray(L[side].ci)) for (const [i, w] of [[0, 'low'], [1, 'high']])
      conv(`${side} limit CI ${w}`, L[side].ci[i], [{ key: 'exact (Carkeet)', ref: (ref[side + '_ci_exact'] || [])[i] }, { key: 'approximate (Bland-Altman 1999)', ref: (ref[side + '_ci_approx'] || [])[i] }], 'exact (Carkeet)', 'loc');
    add('P (bias = 0)', T.p, ref.p, 'p');
  } else if (id === 'welchanova') {
    add('F', T.value, ref.F); add('df2', Array.isArray(T.df) && T.df[1], ref.df2); add('P', T.p, ref.p, 'p');
    for (const q of (E.pairs || [])) { const r = ref.pairs[q.of.join('-')]; if (!r) continue; const nm = `pair ${q.of.join('-')}`;
      add(nm + ' Welch t', q.t, r.t); add(nm + ' P', q.p, r.p, 'p'); add(nm + ' Holm P', q.pHolm, r.p_holm, 'p'); add(nm + ' difference', q.estimate, r.diff, 'loc'); pair(nm + ' CI', q.ci, r.ci); }
  } else if (id === 'anova') {
    add('F', T.value, ref.F); add('df', Array.isArray(T.df) && T.df[1], ref.df2); add('P', T.p, ref.p, 'p');
    for (const q of (E.pairs || [])) { const r = ref.pairs[q.of.join('-')]; if (!r) continue; const nm = `pair ${q.of.join('-')}`;
      add(nm + ' difference', q.estimate, r.diff, 'loc'); add(nm + ' Tukey P', q.pAdjusted, r.p_tukey, 'p'); pair(nm + ' Tukey CI', q.ci, r.ci); }
  } else if (id === 'kruskal') {
    add('H', T.value, ref.H); add('P', T.p, ref.p, 'p'); add('epsilon squared', E.estimate, ref.eps2);
    const F = pr.follow || {};
    for (const q of (F.pairs || [])) { const r = ref.pairs[q.of.join('-')]; if (!r) continue; const nm = `Dunn ${q.of.join('-')}`;
      add(nm + ' z', q.z, r.z); add(nm + ' P', q.p, r.p, 'p'); add(nm + ' Holm P', q.pHolm, F.adjustment === 'bonferroni' ? r.p_bonferroni : r.p_holm, 'p'); add(nm + ' mean rank difference', q.meanRankDifference, r.meanRankDifference); }
  } else if (id === 'twoway') {
    const ty = T.type === 2 ? 'type2' : 'type3';
    for (const q of (T.rows || [])) { const r = ref[ty][q.term]; if (!r) continue; add(`${q.term} F (${ty})`, q.F, r.F); add(`${q.term} P (${ty})`, q.p, r.p, 'p'); }
  } else if (id === 'rmanova') {
    const k = s.truth.names.length, n = ref.df2 / (k - 1) + 1;
    fact('subjects used (reading)', Array.isArray(T.dfUncorrected) && T.dfUncorrected[1] === ref.df2, T.dfUncorrected, [ref.df1, ref.df2], { why: 'complete subjects: ' + n });
    add('F', T.value, ref.F);
    const map = { huynh_feldt_lecoutre: 'hf_lecoutre', greenhouse_geisser: 'gg', huynh_feldt: 'hf_original' }, c = map[T.correction];
    if (c) { conv('epsilon', T.epsilon, [{ key: c, ref: ref[c] }, ...Object.values(map).filter(v => v !== c).map(v => ({ key: v, ref: ref[v] }))], c, 'stat'); add('P (' + T.correction + ')', T.p, ref['p_' + c], 'p'); }
    else if (T.correction === 'none' || !T.correction) add('P (uncorrected)', T.p, ref.p, 'p');
    else fact('correction known', false, T.correction, Object.keys(map));
  } else if (id === 'friedman') {
    fact('subjects used (reading)', built.unit.n === s.truth.rows.length, built.unit.n, s.truth.rows.length);
    add('chi-square (tie-corrected)', T.value, ref.chi2); add('P (chi-square)', /chi_square/.test(String(T.method)) ? T.p : T.pChiSquare, ref.p_chisq, 'p'); add("Kendall's W", E.estimate, ref.W);
    if (Array.isArray(E.rankSums)) E.rankSums.forEach((v, i) => add('rank sum ' + i, v, ref.rankSums[i]));
  } else if (id === 'pearson') {
    add('r', E.estimate, ref.r); pair('r CI (Fisher z)', E.ci, ref.ci, 'stat'); add('t', T.value, ref.t); add('P', T.p, ref.p, 'p'); fact('pairs used (reading)', T.df + 2 === ref.n, T.df + 2, ref.n);
  } else if (id === 'spearman') {
    add('rho', E.estimate, ref.rho); add(T.statistic === 'rho' ? 'rho (test)' : 'S', T.value, T.statistic === 'rho' ? ref.rho : ref.S);
    if (T.method === 'exact') conv('P (exact)', T.p, [{ key: 'exact |rho|', ref: ref.p_exact }, { key: 'exact 2 x tail', ref: ref.p_exact_double }], 'exact |rho|');
    else if (T.method === 'edgeworth_as89' && T.pBound === 'below_0_001') fact('P bound below 0.001 (AS 89)', num(ref.p_as89 !== undefined ? ref.p_as89 : ref.p_t) < 0.001, T.p, ref.p_as89);
    else if (T.method === 'edgeworth_as89') conv('P (AS 89)', T.p, [{ key: 'AS 89', ref: ref.p_as89 }, { key: 't approximation', ref: ref.p_t }], 'AS 89');
    else conv('P', T.p, [{ key: 't approximation', ref: ref.p_t }], 't approximation');
    if (Array.isArray(E.ci) && Number.isFinite(E.ci[0])) pair('rho CI (Bonett-Wright)', E.ci, ref.ci_bw, 'stat');
    else if (pr.intervalReason) checks.push({ name: 'rho CI not given: ' + pr.intervalReason, ok: true, sev: 'convention' });
  } else if (id === 'regression') {
    add('slope', E.estimate, ref.slope, 'loc'); pair('slope CI', E.ci, ref.slope_ci); add('slope SE', E.se, ref.se_slope, 'loc');
    add('intercept', pr.intercept && pr.intercept.estimate, ref.intercept, 'loc'); pair('intercept CI', pr.intercept && pr.intercept.ci, ref.intercept_ci);
    add('R squared', G.estimate, ref.r2); add('t', T.value, ref.t); add('P', T.p, ref.p, 'p'); fact('pairs used (reading)', T.df + 2 === ref.n, T.df + 2, ref.n);
  } else if (id === 'fisher' || id === 'chisq') {
    fact('units (reading)', built.unit && built.unit.n === ref.n, built.unit && built.unit.n, ref.n);
    const ec = (pr.checks || []).find(q => q.id === 'expected_counts');
    if (id === 'chisq' && ref.expected_min !== undefined) {
      fact('expected-count check present', !!ec, ec ? ec.outcome : null, ref.expected_min);
      if (ec) { add('smallest expected count', ec.value, ref.expected_min); fact('small expected counts flagged (Cochran)', (ec.outcome === 'small_expected') === (ref.expected_min < 1 || ref.expected_share_below5 > 0.2), ec.outcome, ref.expected_share_below5);
        if (ec.exactP) add('exact P offered with the warning', ec.exactP.p, ref.fisher_p, 'p'); }
    }
    if (id === 'fisher') { add('P (Fisher)', T.p, ref.fisher_p, 'p'); add('odds ratio (conditional MLE)', E.estimate, ref.or_conditional); pair('odds ratio CI (exact)', E.ci, ref.or_conditional_ci, 'stat'); }
    else {
      const y = T.correction === 'yates';
      add('chi-square' + (y ? ' (Yates)' : ''), T.value, y ? ref.chi2_yates : ref.chi2); add('P' + (y ? ' (Yates)' : ''), T.p, y ? ref.chi2_p_yates : ref.chi2_p, 'p');
      if (E.correction === 'haldane_anscombe') { add('odds ratio (Haldane-Anscombe)', E.estimate, ref.or_haldane); pair('odds ratio CI (Woolf, Haldane-Anscombe)', E.ci, ref.or_haldane_ci, 'stat'); }
      else { add('odds ratio (sample)', E.estimate, ref.or_sample); pair('odds ratio CI (Woolf)', E.ci, ref.or_woolf_ci, 'stat'); }
    }
    const O = pr.other || {};
    if (O.riskDifference) { add('risk difference', O.riskDifference.estimate, ref.rd); pair('risk difference CI (Newcombe)', O.riskDifference.ci, ref.rd_ci, 'stat'); }
    if (O.riskRatio) { add('risk ratio', O.riskRatio.estimate, ref.rr); pair('risk ratio CI (Katz)', O.riskRatio.ci, ref.rr_ci, 'stat'); }
  } else if (id === 'mcnemar') {
    const P = pr.pairsTable || {};
    fact('paired table (reading)', ['bothYes', 'yesOnlyGroup1', 'yesOnlyGroup2', 'bothNo'].every(k => P[k] === ref[k]), P, { bothYes: ref.bothYes, yesOnlyGroup1: ref.yesOnlyGroup1, yesOnlyGroup2: ref.yesOnlyGroup2, bothNo: ref.bothNo });
    add('P (exact binomial)', T.p, ref.p_exact, 'p'); add('difference of shares', E.estimate, ref.diff); pair('difference CI (Newcombe 10)', E.ci, ref.diff_ci, 'stat');
    const mo = pr.other && pr.other.matchedOddsRatio; if (mo) { add('matched odds ratio', mo.estimate, ref.or); pair('matched odds ratio CI (exact)', mo.ci, ref.or_ci, 'stat'); }
  } else if (id === 'kaplanmeier') {
    add('log-rank chi-square', T.value, ref.logrank_chi2); add('log-rank P', T.p, ref.logrank_p, 'p');
    if (Array.isArray(T.observed)) fact('events per group (reading)', JSON.stringify(T.observed) === JSON.stringify(ref.observed), T.observed, ref.observed);
    if (Array.isArray(T.expected)) T.expected.forEach((v, i) => add('expected events ' + i, v, ref.expected[i]));
    if (E.measure === 'hazard_ratio') add('hazard ratio (Cox, Efron)', E.estimate, ref.hr_efron);
  } else if (id === 'fourpl') {
    const C = pr.curve || {}, e = C.estimates || {};
    if (C.ok && ref.rss !== undefined) {
      const tr = num(C.rss), rr = num(ref.rss);
      fact('residual sum of squares (global minimum)', tr <= rr * (1 + 1e-6) + 1e-12, tr, rr, { why: 'a larger RSS than the reference fit means a local minimum' });
      if (within(tr, rr, 'loose')) {
        add('EC50', e.e, ref.e, 'loose');
        const flip = Math.sign(num(e.b)) !== Math.sign(num(ref.b));
        add('hill slope b', flip ? -e.b : e.b, ref.b, 'loose'); add('lower asymptote', flip ? e.d : e.c, ref.c, 'loose'); add('upper asymptote', flip ? e.c : e.d, ref.d, 'loose');
      }
    }
  }
  /* a Monte Carlo P: within three Monte Carlo standard errors (10 000 or more resamples) of the exact or asymptotic P; at its floor it is a
     bound, not a value (a convention difference when the reference is far below the floor) */
  function montecarlo(Tt, r) {
    const p = num(Tt.p), q = num(r); if (q === null) return;
    const B = 49999, floor = 1 / (B + 1), se = Math.sqrt(Math.max(q, floor) * (1 - Math.min(q, 0.5)) / 1e4);
    if (p <= floor * 1.01 && q < floor / 10) {
      if (Tt.belowFloor) { checks.push({ name: 'P (Monte Carlo, bound at floor)', ok: true, sev: 'convention', tally: p, ref: q }); return; }
      checks.push({ name: 'P (Monte Carlo, at its floor)', ok: false, sev: 'convention', tally: p, ref: q, why: 'reported as a value, not as a bound below ' + p.toPrecision(2) }); return;
    }
    checks.push({ name: 'P (Monte Carlo)', ok: Math.abs(p - q) <= 3 * se + 1e-4, sev: 'bug', tally: p, ref: q });
  }
  function gci(Gs, r) {
    if (!Array.isArray(Gs.ci) || !Array.isArray(r.g_ci_J)) return;
    for (const [i, w] of [[0, 'low'], [1, 'high']]) conv('Hedges g CI ' + w, Gs.ci[i], [{ key: 'J times the d interval', ref: r.g_ci_J[i] }, { key: 'd interval, no J', ref: r.g_ci_raw[i] }], 'J times the d interval', 'stat');
  }
  const failed = checks.filter(q => !q.ok);
  const status = failed.some(q => q.sev === 'bug') ? 'bug' : failed.length ? 'convention' : 'pass';
  return { status, checks };
}

/* a two-by-two table with a group of fewer than 2 or a single outcome: Tally refuses such tables by design */
function tooFewForTable(s) {
  const t = s.truth && s.truth.table; if (!t) return false;
  return t[0][0] + t[0][1] < 2 || t[1][0] + t[1][1] < 2 || t[0][0] + t[1][0] === 0 || t[0][1] + t[1][1] === 0;
}
/* the reference itself undefined (no spread, too few values, a zero cell that makes the statistic infinite) */
function refUndefined(id, r) {
  if (!r) return true;
  const need = { welch: ['t', 'p'], student: ['t', 'p'], pairedt: ['t', 'p'], onesample: ['t', 'p'], mannwhitney: ['U2'], wilcoxon: ['V'], wilcoxon1: ['V'], blandaltman: ['sd', 'p'],
    welchanova: ['F', 'p'], anova: ['F', 'p'], kruskal: ['H', 'p'], rmanova: ['F', 'p'], friedman: ['chi2'], pearson: ['r', 'p'], spearman: ['rho'], regression: ['slope', 'p'],
    fisher: ['fisher_p'], chisq: ['chi2'], mcnemar: ['p_exact'], kaplanmeier: ['logrank_p'], fourpl: ['e'] }[id];
  if (r.welch) return !DEFINED(r.welch, ['t', 'p']);
  return need ? !DEFINED(r, need) : false;
}

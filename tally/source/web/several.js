// Several results (job dead-paths, 6 Dec 2026): each result of the plan run by its own test, then the rule decided on 11 Nov 2026 by two
// reviewers (tools/session-tester/choice.js chooseCore, "several results"): with two or more main results, one change is enough (Holm across
// them, Holm 1979) or all must change (each at 5%, every one needed: the intersection-union test, Berger 1982, whose P is the largest);
// results shown as well are tested, Holm among themselves, and labelled secondary (supporting only). A result with three or more sides counts
// by its follow-up comparisons: the smallest Holm-adjusted P of its pairs (statistics manager, 19 Nov 2026; as analyse.js runSeveral).
// Used by result.js (the Result page), report-page.js (the report and the Word file). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  /* Holm's step-down adjusted P values, in the order given */
  function holm(ps) {
    const m = ps.length, idx = ps.map((p, i) => i).sort((a, b) => ps[a] - ps[b]), out = new Array(m);
    let run = 0;
    idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * ps[i])); out[i] = run; });
    return out;
  }
  /* the P a result counts by: its follow-up comparisons' smallest Holm-adjusted P with three or more sides, else its test's P. A result with
     comparisons whose adjusted P the engine did not give is not counted, with the reason said, never the overall P in its place */
  function pOf(pr) {
    if (!pr || !pr.ok) return null;
    const pairs = pr.effect && Array.isArray(pr.effect.pairs) && pr.effect.pairs.length > 1 ? pr.effect.pairs : pr.follow && Array.isArray(pr.follow.pairs) && pr.follow.pairs.length > 1 ? pr.follow.pairs : null;
    if (pairs) {
      const adj = pairs.map(q => (fin(q.pHolm) ? q.pHolm : fin(q.pAdjusted) ? q.pAdjusted : fin(q.pAdj) ? q.pAdj : NaN));
      return adj.every(fin) ? { p: Math.min(...adj), follow: true } : { p: null, missing: 'adjusted_p_missing' };
    }
    const p = pr.test && fin(pr.test.p) ? pr.test.p : fin(pr.p) ? pr.p : null;
    return p === null ? null : { p, follow: false };
  }
  /* the effect as the engine gave it, with what it is, which way and between which groups; the estimate or a limit may be missing (a zero
     cell: the engine's reason is kept and said in words). Three or more sides: how many pairs (each pair is on that result's own page) */
  function effectOf(pr) {
    const e = pr && pr.ok && pr.effect;
    /* the generalised CMH test gives no single effect: each group against the first (and each category against the rest), the Mantel-Haenszel
       odds ratio with its 95% CI, as its own page gives them (families/strata.js runs; Q190, job dead-paths-3a, 6 Dec 2026) */
    if (!e && pr && pr.ok && Array.isArray(pr.each) && pr.each.length) {
      const nm = Array.isArray(pr.groups) ? pr.groups.map(g => String(g && g.name != null ? g.name : '')) : [];
      return { each: pr.each.map(q => { const f = q.effect; return { group: nm[q.group] || '', outcome: q.outcome === undefined ? null : String(q.outcome),
        estimate: f && fin(f.estimate) ? f.estimate : null, ci: f && Array.isArray(f.ci) ? f.ci.slice(0, 2).map(v => (fin(v) ? v : null)) : [null, null] }; }), against: nm[0] || '', cats: Array.isArray(pr.outcomes) ? pr.outcomes.length : 0 };
    }
    if (!e) return null;
    if (Array.isArray(e.pairs) && e.pairs.length > 1) return { pairs: e.pairs.length };
    const names = Array.isArray(pr.groups) ? pr.groups.map(g => String(g && g.name != null ? g.name : '')) : [];
    const of = Array.isArray(e.of) && e.of.length === 2 ? e.of.map(v => (typeof v === 'number' ? names[v] || '' : String(v))) : null;
    const ci = Array.isArray(e.ci) ? e.ci.slice(0, 2).map(v => (fin(v) ? v : null)) : [null, null];
    return { kind: String(e.kind || ''), measure: String(e.measure || ''), estimate: fin(e.estimate) ? e.estimate : null, ci, of: of && of.every(Boolean) ? of : null, reason: String(e.reason || e.ciReason || '') };
  }
  const unitOf = col => { const m = /\(([^)]*)\)\s*$/.exec(String(col || '')); return m ? m[1].trim() : ''; };
  const USED = new WeakMap();   /* the measure column each hand-over record was built on (buildFor) */
  /* rows: [{ role, name, label, id, test, pr, reason, measure }] in the plan's order -> the record kept with the result */
  function combine(rule, rows) {
    const items = rows.map(x => { const q = pOf(x.pr); return { role: x.role === 'main' ? 'main' : 'secondary', name: String(x.name || x.label || ''), id: x.id || null, test: String(x.test || ''),
      ok: !!q && q.p !== null, p: q ? q.p : null, follow: q ? !!q.follow : false, effect: effectOf(x.pr), unit: unitOf(x.measure),
      reason: q && q.p !== null ? '' : q && q.missing ? q.missing : String(x.reason || (x.pr && x.pr.reason) || 'no_p') }; });
    const mains = items.filter(x => x.role === 'main'), secs = items.filter(x => x.role !== 'main' && x.ok);
    const all = rule === 'all', ok = mains.length > 0 && mains.every(x => x.ok);
    if (ok && mains.length > 1 && !all) holm(mains.map(x => x.p)).forEach((a, i) => { mains[i].adj = a; });
    if (secs.length > 1) holm(secs.map(x => x.p)).forEach((a, i) => { secs[i].adj = a; });
    const decision = !ok ? null : mains.length === 1 ? mains[0].p : all ? Math.max(...mains.map(x => x.p)) : Math.min(...mains.map(x => x.adj));
    return { rule: all ? 'all' : 'holm', mains: mains.length, ok, decision, items };
  }
  /* each result but the first (the page's own run, given as first) through the hand-over and the engine: build(item) -> the hand-over's
     record; Adapter.run(A, b) the engine. A result that cannot be built or run keeps its reason and no P. */
  async function runAll(A, Adapter, rule, items, first, build, mainCol) {
    const rows = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i], row = { role: it.role, name: it.name, label: it.label, id: it.choice ? it.choice.id : null, test: it.test || '' };
      if (i === 0) { rows.push(Object.assign(row, { pr: first, measure: mainCol || '' })); continue; }
      if (!it.choice || !it.choice.id) { rows.push(Object.assign(row, { pr: null, reason: 'no_test' })); continue; }
      let b = null; try { b = build(it); } catch (e) { b = { ok: false, reason: 'bad_input' }; }
      if (!b || !b.ok) { rows.push(Object.assign(row, { pr: null, reason: (b && b.reason) || 'bad_input' })); continue; }
      const r = await Adapter.run(A, b);
      rows.push(Object.assign(row, { pr: r && r.ok && r.primary ? r.primary.result : null, reason: r && !r.ok ? r.reason : '', measure: USED.get(b) || it.name || '' }));
    }
    return combine(rule, rows);
  }
  /* the hand-over for result i on its own measure column: the column the flow named it by, else the measure columns other than the main one,
     in order (the flow's names are what the user typed in the questions, which a column title may not repeat) */
  function buildFor(H, sheet, items, i, mainCol, options) {
    const it = items[i], ms = ((sheet.labels && sheet.labels.cols) || []).map((c, j) => (c && c.role === 'measure' && sheet.cols[j] ? String(sheet.cols[j].name) : null)).filter(Boolean);
    const rest = ms.filter(n => n.trim() !== String(mainCol || '').trim());
    const go = m => H.build({ cols: sheet.cols, labels: sheet.labels, chosen: it.choice, options: Object.assign({}, options, { measure: m }) });
    let m = it.name, b = m ? go(m) : { ok: false, reason: 'measure_not_found' };
    if (!b.ok && b.reason === 'measure_not_found' && rest[i - 1]) { m = rest[i - 1]; b = go(m); }
    if (b && typeof b === 'object' && b.ok) USED.set(b, ms.find(n => n === m) || m);
    /* one rate per unit (handover.js rateRun): its estimate is in the measure's unit per time unit, never the measure's own */
    if (b && b.ok && b.rate) USED.set(b, `${b.rate.of} (${b.rate.log ? 'log units ' : b.rate.unit ? b.rate.unit + ' ' : ''}per ${b.rate.time})`);   /* no unit: "per day", never "( per day)"; words in the unit are not yet through tr() (after release) */
    return b;
  }
  /* the words, the same on the Result page, in the report and in the Word file: one row a result (its test, estimate with 95% CI where it has
     one, P, and the adjusted P where the rule adjusts), then one line for the main question by the rule. pCell(p) is the table form of a P */
  function words(rec, tr, pCell) {
    const num = v => { const a = Math.abs(v), d = a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 2 : 3, t = v.toFixed(d); return (/^-0\.?0*$/.test(t) ? t.slice(1) : t).replace('-', '\u2212'); };
    const adj = rec.items.some(x => typeof x.adj === 'number');
    const columns = [tr('Result'), tr('Test'), tr('Estimate (95% CI)'), 'P'].concat(adj ? [tr('Adjusted P')] : []);
    const rows = rec.items.map(x => [x.role === 'main' ? x.name : tr('{r} (secondary)', { r: x.name }), x.test || '', effectWords(x, tr, num),
      x.ok ? pCell(x.p) + (x.follow ? '*' : '') : notWords(x.reason, tr)].concat(adj ? [typeof x.adj === 'number' ? pCell(x.adj) : ''] : []));
    const lines = [], eq = p => { const c = pCell(p); return /^[<>]/.test(c) ? 'P ' + c : 'P = ' + c; };
    if (rec.mains > 1 && rec.ok) lines.push(rec.rule === 'all' ? tr('All {n} main results must change: each was tested at the 5% level and the largest P counts (intersection-union test): {P}.', { n: rec.mains, P: eq(rec.decision) })
      : tr('One change is enough: P values are Holm-adjusted across the {n} main results; the smallest adjusted P counts: {P}.', { n: rec.mains, P: eq(rec.decision) }));
    if (rec.mains === 1 && rec.ok && rec.items.some(x => x.role !== 'main')) lines.push(tr('One main result, tested at the 5% level: {P}.', { P: eq(rec.decision) }));
    if (rec.items.some(x => x.role !== 'main' && x.ok)) lines.push(tr('Secondary results are supporting only; their P values are Holm-adjusted among themselves.'));
    if (rec.items.some(x => x.follow)) lines.push(tr('* Three or more sides: the smallest Holm-adjusted P of the result\'s own comparisons.'));
    if (!rec.ok) lines.push(tr('A main result could not be tested, so the main question is not answered.'));
    return { columns, rows, lines };
  }
  /* why a result has no P, in plain words */
  function notWords(reason, tr) {
    return reason === 'adjusted_p_missing' ? tr('not counted: the engine gave no adjusted P for its comparisons')
      : reason === 'no_test' ? tr('no test for this result') : tr('not tested');
  }
  /* the effect named, with its unit and its direction ("Mean difference, Drug minus Control 2.8 mg (1.4 to 4.1)"; "Odds ratio, Drug vs
     Control 2.4 (1.1 to 5.3)"); a limit or the estimate that is not defined is said with its reason, never left blank (science review, 6 Dec 2026) */
  const NAMES = { hazard_ratio: 'Hazard ratio', ratio_of_hazard_ratios: 'Ratio of hazard ratios', odds_ratio: 'Odds ratio', cumulative_odds_ratio: 'Cumulative odds ratio',
    matched_odds_ratio: 'Matched odds ratio', risk_ratio: 'Risk ratio', risk_difference: 'Risk difference', share_difference: 'Difference in shares',
    relative_risk_ratio: 'Relative risk ratio', subdistribution_hazard_ratio: 'Subdistribution hazard ratio', absolute_risk_reduction: 'Absolute risk reduction',
    ratio_of_relative_risk_ratios_per_unit_time: 'Ratio of relative risk ratios per unit of time', van_elteren_weighted: 'Weighted shift' };
  const KINDS = { difference: 'Mean difference', ratio: 'Ratio of geometric means', shift: 'Hodges-Lehmann shift', slope: 'Slope', odds_ratio: 'Odds ratio', correlation: 'Correlation',
    concordance: 'Concordance', kappa: 'Kappa', icc: 'Intraclass correlation', auc: 'Area under the curve', probability_of_superiority: 'Probability of superiority',
    rank_biserial_matched_pairs: 'Rank-biserial correlation', epsilon_squared: 'Epsilon squared', cohens_w: "Cohen's w", nnt: 'Number needed to treat', alpha: "Cronbach's alpha", ed: 'Effective dose' };
  const WITH_UNIT = ['difference', 'shift', 'slope'], WHY = { zero_cell_infinite: 'every answer in one group was the same, so the odds ratio is infinite or zero', zero_cell: 'every answer in one group was the same, so the odds ratio is infinite or zero',
    empty_cell: 'a group has no values in one cell, so the ratio cannot be worked out', separation: 'one answer only ever occurs in one group, so the model cannot estimate the ratio',
    too_few_differences_for_an_interval: 'too few pairs differ for an interval to be worked out', interval_not_built: 'no interval is worked out for this estimate',
    interval_not_computed: 'the interval could not be worked out from these data', noncentral_t_not_computable: 'the interval could not be worked out from these data',
    noncentral_t_limits_not_consistent: 'the interval could not be worked out from these data', none_named_for_exact_interval: 'no exact interval exists for this estimate',
    no_published_interval: 'no published method gives an interval for this estimate' };
  /* a rate on the log scale (handover.js rateRun, ch.log): a difference of log slopes per time unit, read as a relative percentage change,
     100(e^x - 1), for the estimate and both limits (science review, 6 Dec 2026). e: { of: [b, a], estimate, ci }; time: "day" */
  const ratePercent = (x, ci) => ({ estimate: fin(x) ? 100 * Math.expm1(x) : null, ci: (Array.isArray(ci) ? ci : [null, null]).slice(0, 2).map(v => (fin(v) ? 100 * Math.expm1(v) : null)) });
  /* the differences an engine result gives, each { of: [b, a], estimate, ci }: one effect, its pairs, or its contrasts (two factors); the Result
     page's and the report's one reader (result.js, report-writer.js) */
  function ratePairs(pr) {
    const e = pr && pr.ok && pr.effect; if (!e) return [];
    const nm = Array.isArray(pr.groups) ? pr.groups.map(g => String(g && g.name != null ? g.name : '')) : [];
    const name = v => (typeof v === 'number' ? nm[v] || '' : String(v));
    const one = x => (x && typeof x.estimate === 'number' && Array.isArray(x.of) && x.of.length === 2 ? { of: [name(x.of[0]) + (x.at && x.at.by != null ? ' (' + x.at.by + ')' : ''), name(x.of[1])], estimate: x.estimate, ci: x.ci } : null);
    const list = Array.isArray(e.pairs) && e.pairs.length ? e.pairs : Array.isArray(e.contrasts) && e.contrasts.length ? e.contrasts : [e];
    return list.map(one).filter(Boolean);
  }
  /* a difference of log slopes x is the ratio e^x of the two groups' multiplying factors per time unit: true whether the values rise or fall
     (science review, 6 Dec 2026: "faster" from the sign was wrong for falling values). The percentage and the ratio with 3 significant figures
     of their departure from 1, never "-0.00%"; the CI as ratios, so its sign never needs a word */
  const sig3 = v => { const a = Math.abs(v); return a === 0 ? '0' : a >= 100 ? String(Math.round(a)) : String(Number(a.toPrecision(3))); };
  const ratioText = (r, k) => r.toFixed(k);
  function rateWords(e, time, tr) {
    if (!fin(e.estimate)) return tr('not estimated: the data cannot pin it down');
    const r = Math.exp(e.estimate), pct = 100 * Math.expm1(e.estimate), lim = Array.isArray(e.ci) && e.ci.length === 2 && e.ci.every(fin) ? e.ci.map(Math.exp) : null;
    const k = Math.abs(r - 1) < 1e-6 ? 4 : Math.min(6, Math.max(2, 2 - Math.floor(Math.log10(Math.abs(r - 1)))));   /* the ratio's places: 3 significant figures of r - 1 */
    const head = e.of ? tr('{b} against {a}: ', { b: e.of[0], a: e.of[1] }) : '';
    const ci = lim ? tr('; 95% CI {lo} to {hi}', { lo: ratioText(lim[0], k), hi: ratioText(lim[1], k) }) : '';
    if (sig3(pct) === '0') return tr('{h}each {t}\'s multiplying factor was the same (ratio {r}{ci})', { h: head, t: time, r: ratioText(r, k), ci });
    return tr(pct > 0 ? '{h}each {t}\'s multiplying factor was {p}% higher (ratio {r}{ci})' : '{h}each {t}\'s multiplying factor was {p}% lower (ratio {r}{ci})', { h: head, t: time, p: sig3(pct), r: ratioText(r, k), ci });
  }
  function effectWords(x, tr, num) {
    const e = x.effect;
    /* a log rate (its measure in log units per a time unit): the relative percentage change, never log units */
    const lr = /^log units per (.+)$/.exec(String(x.unit || ''));
    if (lr && x.ok && e && !e.pairs && !e.each && e.estimate !== null && ['difference', ''].includes(e.kind)) return rateWords(e, lr[1], tr);
    if (!x.ok && !e) return tr('not estimated: the result was not tested');
    if (!e) return tr('not estimated: this test gives no estimate');
    if (e.pairs) return tr('{n} pairs compared; each pair with its estimate and 95% CI is in that result\'s own analysis', { n: e.pairs });
    if (e.each) {
      const one = q => `${q.group}${q.outcome !== null ? ', ' + (q.outcome === '1' ? tr('yes') : q.outcome === '0' ? tr('no') : q.outcome) : ''} ` + (q.estimate === null ? tr('not estimated')
        : q.ci[0] !== null && q.ci[1] !== null ? tr('{e} ({a} to {b})', { e: num(q.estimate), a: num(q.ci[0]), b: num(q.ci[1]) }) : tr('{e} (no 95% CI)', { e: num(q.estimate) }));
      return e.each.some(q => q.outcome !== null) && e.cats > 2 ? tr('Mantel-Haenszel odds ratios against {a}, each category against the other categories, pairwise and unadjusted: {list}', { a: e.against, list: e.each.map(one).join('; ') })
        : tr('Mantel-Haenszel odds ratios against {a}, pairwise and unadjusted: {list}', { a: e.against, list: e.each.map(one).join('; ') });
    }
    const name = tr(NAMES[e.measure] || KINDS[e.kind] || 'Estimate')   /* a kind not listed is called an estimate, never its code spaced out */;
    const minus = WITH_UNIT.includes(e.kind) && !NAMES[e.measure];
    const head = e.of ? tr(minus ? '{name}, {b} minus {a}' : '{name}, {b} vs {a}', { name, b: e.of[0], a: e.of[1] }) : name;
    const u = minus && x.unit ? '\u00a0' + x.unit : '', why = tr(WHY[e.reason] || 'the data cannot pin it down');
    const [lo, hi] = e.ci;
    if (e.estimate === null) return lo !== null && hi === null ? tr('{h}: not estimated: {why} (95% CI from {a}{u} upwards)', { h: head, why, a: num(lo), u })
      : hi !== null && lo === null ? tr('{h}: not estimated: {why} (95% CI up to {b}{u})', { h: head, why, b: num(hi), u }) : tr('{h}: not estimated: {why}', { h: head, why });
    const est = num(e.estimate) + u;
    if (lo !== null && hi !== null) return tr('{h} {e} ({a} to {b})', { h: head, e: est, a: num(lo), b: num(hi) });
    if (lo !== null) return tr('{h} {e} (95% CI from {a}; no upper limit: {why})', { h: head, e: est, a: num(lo), why });
    if (hi !== null) return tr('{h} {e} (95% CI up to {b}; no lower limit: {why})', { h: head, e: est, b: num(hi), why });
    return tr('{h} {e} (no 95% CI: {why})', { h: head, e: est, why });
  }
  const api = { holm, pOf, effectOf, combine, runAll, buildFor, words, effectWords, ratePercent, rateWords, ratePairs };
  root.TallySeveral = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

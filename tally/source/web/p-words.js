/* Tally: the P value in plain words, for the (i) note beside a Result (job stats-jobs-3, 3 Dec 2026; rewritten 13 Dec 2026, prose job). One
   natural sentence from the real P and the real test, in the shape "If sex truly made no difference to age at death, a difference at least
   this large would be expected by chance about 50% of the time (P = 0.50)." It states the definition of a P value (the probability of data at
   least this extreme if the null hypothesis and the model's assumptions hold; Wasserstein and Lazar 2016, Am Stat 70:129, principle 1), never
   the probability that the null hypothesis is true or that the result is due to chance. Every test Tally runs is two-sided, so "at least
   this large" counts both directions. The sentence is not part of the Result body or the Report: result.js hands it to the (i) sheet.
   Pure: no page, no engine; the numbers come from the engine's result.
   pMeaning(id, test, about, tr) -> sentence or '' (no P, or a test this file has no wording for).
     test: the engine result's `test` ({ p, shown, belowFloor }, or { rows: [{ term, p, shown }] } for two-way and mixed
       ANOVA), about: { groups: [names], measure, value (one sample), what (the subjects' plural word), factors (cox3: the three columns' names) }.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const NB = ' ';
  /* how often, in words, after "would be expected by chance": "about 50% of the time", "in about 2 in 1,000 experiments" */
  function often(p, tr) {
    if (!(p >= 0)) return '';
    if (p >= 0.95) return tr('in almost every experiment');
    /* below 0.001 the page shows "P < 0.001" (SAMPL floor), so the words say the same bound (Daniel's live test, 8 Dec 2026) */
    if (p < 0.001) return tr('in fewer than 1 in 1,000 experiments');
    if (p < 0.01) return tr('in about {n} in 1,000 experiments', { n: Math.round(p * 1000).toLocaleString('en-GB') });
    return tr('about {n}% of the time', { n: Math.round(p * 100) });
  }
  /* the P as the page writes it after "of" or "below" (kept for callers): "of 0.0023", "below 0.001" */
  function pShown(t) {
    if (t.belowFloor || (typeof t.p === 'number' && t.p < 0.001)) return 'below' + NB + '0.001';
    const s = String(t.shown || (typeof t.p === 'number' ? Number(t.p.toPrecision(2)) : '')).replace(/^\./, '0.');
    return 'of ' + s;
  }
  /* the P in brackets as a paper writes it: "P = 0.50", "P < 0.001", "P > 0.99" (two significant figures, as the Result page's P.two) */
  function pEq(t) {
    if (typeof t.p === 'number' && (!Number.isFinite(t.p) || t.p < 0 || t.p > 1)) return '';   /* P = NaN is never printed */
    if (t.belowFloor || (typeof t.p === 'number' && t.p < 0.001)) return 'P' + NB + '<' + NB + '0.001';
    if (typeof t.p === 'number' && t.p >= 0.995) return 'P' + NB + '>' + NB + '0.99';
    return 'P' + NB + '=' + NB + (typeof t.p === 'number' ? t.p.toPrecision(2) : String(t.shown || '').replace(/^\./, '0.'));
  }
  const join = (xs, tr) => xs.length < 2 ? xs.join('') : xs.length > 3 ? tr('the {n} groups', { n: xs.length }) : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1];
  /* the null hypothesis and what "at least this large" counts, by test: [the "If ..." clause, the thing counted] */
  function whatIf(id, a, tr) {
    const G = join(a.groups || [], tr), m = a.measure || tr('the measure'), two = (a.groups || []).length === 2;
    switch (id) {
      case 'welch': case 'student': return [tr('If {g} truly had the same average {m}', { g: G, m }), tr('a difference in averages at least this large in either direction')];
      case 'welchanova': case 'anova': return [tr('If {g} truly had the same average {m}', { g: G, m }), tr('differences between the averages at least this large')];
      case 'logwelch': case 'logwelchanova': return [tr('If {g} truly had the same typical (geometric mean) {m}', { g: G, m }), tr('a ratio at least this far from 1')];
      case 'mannwhitney': case 'kruskal': return [tr('If {m} had the same distribution in {g}', { g: G, m }), tr('a difference in ranks at least this large')];
      case 'pairedt': return [tr('If {g} truly made no difference to {m}', { g: G, m }), tr('an average change at least this large in either direction')];
      case 'logpairedt': return [tr('If {g} truly made no difference to the typical (geometric mean) {m}', { g: G, m }), tr('a ratio at least this far from 1')];
      case 'rmanova': return [tr('If {g} truly made no difference to {m}', { g: G, m }), tr('differences between the averages at least this large')];
      case 'logrmanova': return [tr('If {g} truly made no difference to the typical (geometric mean) {m}', { g: G, m }), tr('differences at least this large')];
      case 'wilcoxon': case 'friedman': return [tr('If {g} truly made no difference to {m}', { g: G, m }), tr('a difference in ranks at least this large')];
      case 'onesample': return [tr('If the true average {m} were {v}', { m, v: a.value }), tr('an average at least this far from {v}', { v: a.value })];
      case 'logonesample': return [tr('If the true typical (geometric mean) {m} were {v}', { m, v: a.value }), tr('a geometric mean at least this far from {v} as a ratio', { v: a.value })];
      case 'wilcoxon1': return [tr('If {m} were spread symmetrically around {v}', { m, v: a.value }), tr('values lying at least this far to either side of {v}', { v: a.value })];
      case 'fisher': case 'chisq': return [tr('If the share of each outcome were the same in {g}', { g: G }), two ? tr('a difference in shares at least this large') : tr('differences in shares at least this large')];
      case 'mcnemar': return [tr('If changes one way were as likely as changes the other way'), tr('an imbalance at least this large')];
      case 'cochranq': return [tr('If the share with a yes were the same under {g}', { g: G }), tr('differences at least this large')];
      case 'binomial': case 'chisqgof': return [tr('If the true split were the expected one'), tr('a split at least this far from it')];
      case 'pearson': return [tr('If {g} were not linearly related', { g: G }), tr('a correlation at least this far from zero in either direction')];
      case 'spearman': return [tr('If {g} were not related', { g: G }), tr('a rank correlation at least this far from zero in either direction')];
      case 'ancova': case 'additive': return [tr('If {g} truly had the same average {m} once the rest of the model is allowed for', { g: G, m }), two ? tr('an adjusted difference at least this large in either direction') : tr('differences between the adjusted averages at least this large')];
      case 'kaplanmeier': return [tr('If {g} had the same survival over time', { g: G }), tr('survival curves at least this far apart')];
      case 'kappa': case 'wkappa': return [tr('If the two raters agreed only as often as chance gives'), tr('agreement at least this far from chance in either direction')];
      case 'blandaltman': return [tr('If the two methods gave the same results on average'), tr('an average difference at least this large in either direction')];
      default: return null;
    }
  }
  /* two-way and mixed ANOVA: one sentence for each line of the table (main effects and the interaction) */
  /* the engine's own term names, never shown (job figure-words, 6 Dec 2026: "if factor made no difference", "the same for every by") */
  /* x and block1, block2, ...: the start value and the things allowed for (two-way ANCOVA, two-way ANOVA with blocks; job dead-paths-3b), not tested for themselves */
  const INTERNAL = /^(factor|by|group|occasion|start|covariate|x|block\d*|holderBlock)$/;
  /* the test's rows with the user's own factor names: factor and group are the first factor, by and occasion the second */
  function named(test, factors) {
    const f = Array.isArray(factors) ? factors : [];
    if (!test || !Array.isArray(test.rows) || f.length < 2) return test;
    const map = { factor: f[0], group: f[0], by: f[1], occasion: f[1] };
    /* the engine's names are judged before the user's are put in (polish of job dead-paths-3b): a term with no sentence (the start value, a
       thing allowed for, or an engine name with no user's name for it) is marked, so a user's factor called "x", "block1", "start" or "by" keeps its sentence */
    return Object.assign({}, test, { rows: test.rows.map(r => { if (!r || typeof r.term !== 'string') return r;
      const parts = r.term.split(':'); return Object.assign({}, r, { term: parts.map(t => map[t] || t).join(':'), named: true, internal: parts.some(t => !map[t] && INTERNAL.test(t)) }); }) });
  }
  function rowIf(term, a, tr, r, rows) {
    const parts = String(term).split(':');
    if (r && r.named ? r.internal : parts.some(t => INTERNAL.test(t))) return null;
    if (parts.length > 2) return null;   /* a three-way term has no plain sentence here */
    if (parts.length === 2) return [tr('If the effect of {a} were the same at every level of {b}', { a: parts[0], b: parts[1] }), tr('an interaction at least this large')];
    /* a main effect beside other factors is the difference on average across them (the null that was tested), named from the table's own rows */
    const list = Array.isArray(rows) ? rows : [], others = list.filter(q => q && typeof q.term === 'string' && !q.term.includes(':') && q.term !== term && !(q.named ? q.internal : INTERNAL.test(q.term))).map(q => q.term).concat(list.filter(q => q && typeof q.term === 'string' && q.term.split(':').length === 2 && q.term.split(':').includes(term) && !(q.named ? q.internal : INTERNAL.test(q.term))).map(q => q.term.split(':').find(t => t !== term))).filter((t, i, all) => t !== undefined && all.indexOf(t) === i), hasInter = list.some(q => q && typeof q.term === 'string' && q.term.includes(':'));
    if (others.length === 1) return [tr('If {t} made no difference to {m} on average across {o}', { t: term, m: a.measure || tr('the measure'), o: others[0] }), tr('a difference at least this large')];
    if (others.length > 1 || hasInter) return [tr('If {t} made no difference to {m} on average across the other factors', { t: term, m: a.measure || tr('the measure') }), tr('a difference at least this large')];
    return [tr('If {t} truly made no difference to {m}', { t: term, m: a.measure || tr('the measure') }), tr('a difference at least this large')];
  }
  /* "{If ...}, {what} would be expected by chance {often} ({P = ..}).": cw is [clause, what] from whatIf or rowIf */
  function sentence(t, cw, tr) {
    if (!cw || !t || !(typeof t.p === 'number') || !pEq(t)) return '';
    return tr('{cond}, {what} would be expected by chance {often} ({p}).', { cond: cw[0], what: cw[1], often: often(t.p, tr), p: pEq(t) });
  }
  function pMeaning(id, test, about, tr) {
    tr = tr || ((s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && k in o ? o[k] : m)));
    const a = about || {};
    if (!test || typeof test !== 'object') return '';
    /* the Cox model with three factors: the highest interaction, read first (about.factors: the three columns' names) */
    if (id === 'cox3' && Array.isArray(test.rows)) { const r = test.rows[0], f = a.factors || [];
      return r && f.length === 3 && String(r.term).split(':').length === 3 ? sentence(r, [tr('If the effect of {a} on the hazard were the same in every combination of {b} and {c}', { a: f[0], b: f[1], c: f[2] }), tr('a three-way interaction at least this large')], tr) : ''; }
    /* the negative binomial, proportional-odds and logistic models with two or three factors (job dead-ends, 5 Dec 2026): the highest interaction, read first */
    const ON = { nbthreeway: 'the rate', ordinal3: 'the odds of a higher score', logit3: 'the odds of a yes', nbtwoway: 'the rate', ordinal2: 'the odds of a higher score', logit2: 'the odds of a yes' };
    if (ON[id]) { const r = Array.isArray(test.rows) ? test.rows[0] : test, f = a.factors || [], parts = r ? String(r.term).split(':').length : 0;
      if (r && f.length === 3 && parts === 3) return sentence(r, [tr('If the effect of {a} on {on} were the same in every combination of {b} and {c}', { a: f[0], on: tr(ON[id]), b: f[1], c: f[2] }), tr('a three-way interaction at least this large')], tr);
      if (r && f.length === 2 && parts === 2) return sentence(r, [tr('If the effect of {a} on {on} were the same at every level of {b}', { a: f[0], on: tr(ON[id]), b: f[1] }), tr('an interaction at least this large')], tr);
      return ''; }
    if (Array.isArray(test.rows)) return test.rows.filter(r => r && typeof r.p === 'number').map(r => sentence(r, rowIf(r.term, a, tr, r, test.rows), tr)).filter(Boolean).join(' ');
    return sentence(test, whatIf(id, a, tr), tr);
  }
  const api = { pMeaning, often, pShown, pEq, named };
  root.TallyPWords = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

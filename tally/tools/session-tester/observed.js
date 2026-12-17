/* Tally session tester: studies where nothing is given on purpose (job K, 12 November 2026).
   The routes after "No, all are treated the same": groups that already differ (strains, lines, the sexes, groups the
   trialist names), one measure held against a fixed value (tree rows 21, 23), an expected share (rows 28, 29), two
   measures that go together (rows 30, 31), two ways of measuring the same thing or two people measuring (rows 32, 33,
   39), several measures explaining one (row 37, refused) and describing one measure. Every technical choice was made
   by two independent subagents (pipeline/tally-v1/QUESTIONS.md, 12 November 2026, job K).
   Groups that already differ, with no holders or one group per holder, go through the usual test choice (choice.js),
   dataset (dummy.js) and analysis (analyse.js), with their own words. Everything else is made, analysed and given its
   power or precision here, with Tally's stats.js. Nothing in the read-back claims cause: nothing was given at random,
   so a difference or a link shows that things go together, not what makes them so (STROBE explanation, Vandenbroucke
   and others 2007, PLoS Med 4:e297, item 20; JAMA instructions for authors, causal language). CAUSAL below is the
   list the tests hold every file to.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const S = G.Stats;
  const D = () => G.TrialDummy, P = () => G.TrialPowerSim;
  // Words that claim cause (both reviewers' lists, K9). Whole words, any case. Tally's own text on these routes never uses them.
  const CAUSAL = /\b(effects?|affect(s|ed|ing)?|caus(e|es|ed|al|ing)|due to|leads? to|led to|results? in|increas(e|es|ed|ing)|reduc(e|es|ed|ing)|rais(e|es|ed|ing)|lower(s|ed|ing)|impacts?|influenc(e|es|ed|ing)|drives?|determines?|protects?|improv(e|es|ed|ing)|worsen(s|ed|ing)?|because of|explains?|response to|chang(e|es|ed|ing))\b/i;
  // The made-up defaults of these routes (no source fixes them; each is labelled in file 2 as a default of the tester).
  const DEF = { agreeCopy: 0.6, diffSd: 0.5, nIllustrative: 20, catShares: [0.5, 0.3, 0.2] };
  const MAX_SIMS = 1000, MIN_SIMS = 100, BUDGET_MS = 20000, ALPHA = 0.05, TARGET = 0.8;
  const R_GRID = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], SHIFT_GRID = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4];
  const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const round = (v, d) => { const f = Math.pow(10, d); return Math.round(v * f) / f; };

  /* A typed share: "3 to 1", "3:1", "9 : 3 : 3 : 1", "half and half", "25%", "25 per cent", "1 in 4", "1/4".
     Returns { ok, parts: [numbers], text } or { ok: false, why }. A share in per cent or "1 in 4" is the share of the
     first answer (for a yes or no, "yes" first; the nod screen lets the trialist swap them). */
  function parseShare(t) {
    const s = String(t == null ? '' : t).trim().toLowerCase().replace(/,/g, '.').replace(/\s+/g, ' ');
    if (!s) return { ok: false, why: 'No share was typed.' };
    if (s.length > 40) return { ok: false, why: 'The share is too long to read.' };
    if (/^half (and|to) half$|^50 ?(%|per ?cent) ?(and|to)? ?(50 ?(%|per ?cent))?$/.test(s)) return { ok: true, parts: [1, 1] };
    let m = s.match(/^(\d+(?:\.\d+)?) ?(%|per ?cent)$/);
    if (m) { const p = Number(m[1]); return p > 0 && p < 100 ? { ok: true, parts: [p, 100 - p], pct: true } : { ok: false, why: 'A share in per cent must be above 0 and below 100.' }; }
    m = s.match(/^(\d+) ?(in|\/|out of) ?(\d+)$/);
    if (m) { const a = Number(m[1]), b = Number(m[3]); return a > 0 && b > a ? { ok: true, parts: [a, b - a] } : { ok: false, why: 'In "1 in 4", the second number must be larger than the first.' }; }
    const bits = s.split(/ ?(?::| to ) ?/);
    if (bits.length >= 2 && bits.length <= 6 && bits.every(b => /^\d+(\.\d+)?$/.test(b))) {
      const parts = bits.map(Number);
      return parts.every(p => p > 0 && p < 1e6) ? { ok: true, parts } : { ok: false, why: 'Every part of the share must be above zero.' };
    }
    return { ok: false, why: 'The share could not be read. Type it like 3 to 1, 9:3:3:1, half and half or 25%.' };
  }

  /* ---------- the choice ----------
     f: the facts (engine.js outsideFacts) with f.obs: { route, kind, kind2, labelA, labelB, set ('a', 'b', 'both'),
     groups: { labels, by ('line', 'sex', 'other', 'measure'), mixed }, fixed (number or null), share: { ok, parts,
     swap } or null, explainers (number of other measures) }. Returns a choice object as choice.js does, with
     observed: true and route. */
  const ROW = { fixed: { number: 21, score: 23, count: 23 }, describe: {} };
  function choose(f, TC) {
    const o = f.obs || {}, W = f.words || {}, w = s => String(s).replace(/\{(\w+)\}/g, (m, k) => W[k] || k);
    const H = o.holders || {}, held = !!H.grouped, cautions = [], assumed = [];
    const base = extra => Object.assign({ observed: true, route: o.route, label: 'none', row: null, coverage: [], id: null, name: '', why: '', cautions, assumed, unsupported: '', k: 1, factors: 'one', summary: null, start: false, blocks: [], sexWithin: false }, extra);
    const refuse = (why, extra) => base(Object.assign({ route: 'describe', refused: o.route, label: 'no test (described)', unsupported: why }, extra));
    const NOCAUSE = 'Nothing was given on purpose, so whatever the result, it shows how things go together in these ' + (W.subjects || 'subjects') + ', not what makes them so: other differences that go with them could be the reason (STROBE, Vandenbroucke and others 2007, PLoS Med 4:e297, item 20).';
    const kind = o.kind;
    if (o.route === 'own' || !o.route) return refuse('The question is in the trialist\'s own words, so Tally would ask one more question here to know which comparison it is. The values are described.');
    if (o.route === 'explain') return refuse(`Several measures that together might predict one (tree row 37): that needs multiple regression, which Tally does not offer; R, jamovi or JASP do. The values of the main result are described instead. With nothing given on purpose, even multiple regression would show only what goes together, not what makes it so.`, { row: 37 });
    if (kind === 'time' && o.route !== 'describe' && o.route !== 'groups') return refuse('A time until something happens, held against a value or another measure, needs survival methods that Tally does not offer here. The values are described.');
    // groups formed by a yes or no or a category measure: a comparison of the other measure between them (K5 i)
    if (o.route === 'relate' && (['yesno', 'category'].includes(o.kind2) || ['yesno', 'category'].includes(kind))) {
      const byB = ['yesno', 'category'].includes(o.kind2);
      return choose(Object.assign({}, f, { obs: Object.assign({}, o, { route: 'groups', kind: byB ? kind : o.kind2, groupKindFrom: byB ? o.labelB : o.labelA, groups: { labels: (byB ? o.kind2 : kind) === 'yesno' ? ['no', 'yes'] : ['type 1', 'type 2', 'type 3'], by: 'measure', measure: byB ? o.labelB : o.labelA, mixed: held } }) }), TC);
    }
    if (o.route === 'groups') {
      const g = o.groups || { labels: [] }, labels = g.labels.slice(0, 3), k = labels.length;
      if (k < 2) return refuse('Fewer than two groups are named, so there is nothing to compare. The values are described.');
      if (g.labels.length > 3) assumed.push(`More than three groups are named (${g.labels.length}); the first three are used (side A, B and C in the dataset).`);
      const groupWhy = `The groups already differ (${g.by === 'sex' ? 'by sex' : g.by === 'line' ? 'by strain or line' : g.by === 'measure' ? 'by the answer to another measure' : 'as the trialist named them'}); nothing was given on purpose and nobody was put into a group at random. ${NOCAUSE}`;
      cautions.push(`Other differences between the groups can make them differ in ${w('{measure}')} (age, origin, housing, how and when each was measured): record them, and keep the order of measuring and who measures the same for every group. Whoever measures should not know the group where that can be arranged.`);
      // both groups inside the same holders (D1): one mean per group per holder, then the paired test
      if (held && g.mixed && (H.per || 0) < 2) assumed.push(w('One {subject} to a {holder}: each {subject} is its own unit, so the groups are compared {subject} by {subject}.'));
      if (held && g.mixed && (H.per || 0) >= 2) {
        if (kind === 'category' || kind === 'time') return refuse(w('Both groups share each {holder}, and for a category or a time until there is no method in Tally that compares them inside each {holder}. The values are described.'));
        if (k > 2) return refuse(w('Three groups inside the same {holders}: the comparison inside each {holder} for three groups (repeated-measures ANOVA on {holder} means) is not built in this tester. The values are described.'));
        if ((H.H || 0) < 2) return refuse(w('Fewer than 2 {holders}: nothing measures how much {holders} differ. The values are described.'));
        if (kind === 'yesno') cautions.push(w('Not yet checked against an outside reference: the paired t test on the share with a yes in each {holder} is very cautious, and cannot be run when the shares do not differ at all (for example every share 0 or 1).'));
        const rank = kind === 'score' || kind === 'count';
        const row = rank ? 7 : 5, id = rank ? 'wilcoxon' : 'pairedt';
        const what = kind === 'yesno' ? 'share with a yes' : rank ? 'median' : 'mean';
        if (H.assumed) assumed.push(w(`How many {holders}: not given; about ${H.per || 4} {subjects} to a {holder} used, half of each group in every {holder}.`)); else assumed.push(w('How the groups are spread over the {holders}: not asked; half of each in every {holder} used.'));
        return base({ label: `C38 (paired by ${W.holder || 'holder'}), then row ${row}`, row, coverage: ['C38'], id, k: 2, groupNames: labels, mixed: true, summary: what,
          name: w(`One ${what} for each group in each {holder}, then ${id === 'pairedt' ? 'the paired t test' : 'the Wilcoxon signed-rank test'} across the {holders}`),
          why: w(`${groupWhy} Both groups share each {holder}, so the {subjects} of one {holder} are not independent. Tally takes one ${what} for each group in each {holder} and compares the two inside every {holder}, across the {holders}: each {holder} is its own comparison, and a gap between the groups that differs from {holder} to {holder} is part of the error, as it should be (a model on the {subjects} with the {holder} as a block gave 8% to 17% false alarms when that gap varies; both reviewers' simulations, 12 November 2026). A {holder} that holds one group only drops out.`) });
      }
      // no holders, or each holder holds one group (K2 ii): the usual choice, with one value per holder
      const sexBoth = !!f.sexesBoth && g.by !== 'sex';
      const facts = Object.assign({}, f, { differs: 'yes', cross: 'one', amounts: k === 3 ? 'others' : 'one', sexQ: sexBoth ? 'ns' : undefined, second: undefined, blocks: [], tied: [], blocksCant: [],
        holders: held && !g.mixed ? { shared: true, H: H.H, perSide: Math.floor((H.H || 0) / k), assumed: H.assumed, per: H.per } : { shared: false } });
      const ch = TC.chooseInner(facts);
      const keep = s => !/^How many other things|^Whether to ask about females and males|^Compare each with one control|^Whether each one could have both/.test(s);
      ch.assumed = assumed.concat(ch.assumed.filter(keep));
      if (k > 2) ch.assumed.push('Compare every pair, or each with one: not asked; the test across all groups is given.');
      if (held && !g.mixed) ch.assumed.push(w(`Each {holder} holds one group only${g.by === 'line' ? ' (one strain or line to a {holder})' : ''}: the {holder} is then what counts as one.`));
      if (sexBoth && ch.id === 'additive') ch.assumed.push('Both sexes are in the study: sex is allowed for without being tested (the default of Karp and Reavey 2019, Br J Pharmacol 176:4107).');
      if (held && !g.mixed && ch.summary) cautions.push(w('Each {holder} holds one group, so group and {holder} go together: one value per {holder} is compared, and with few {holders} a group the comparison is weak.'));
      const out = Object.assign(ch, { observed: true, route: 'groups', groupNames: labels, cautions: ch.cautions.filter(c => !CAUSAL.test(c)).concat(cautions) });
      if (!ch.id) return refuse((ch.unsupported || 'Tally has no test for this comparison.') + ' The values are described.', { assumed: ch.assumed, cautions: out.cautions });
      out.why = `${groupWhy} ${testWhy(ch, W)}`;
      return out;
    }
    if (o.route === 'fixed') {
      if (!['number', 'score', 'count'].includes(kind)) return refuse('A fixed value to hold the result against is for a number, a count or a score. The values are described.');
      if (o.fixed == null || !Number.isFinite(o.fixed)) return refuse('No fixed value was typed, so the values are described.');
      /* job stats-jobs-2 (3 Dec 2026): a number always above zero and none of the listed kinds (the scale questions q_zero and
         q_zero_what, f.scale 'log') is held against the value on the log scale, row 22, as groups are (Statistics policy 9.2;
         Keene 1995, Stat Med 14:811); the value must be above zero too. Not for holders: one geometric mean per holder is not built. */
      /* the chooser's own name (choice.js TEST_NAMES), which plan.js accepts as run exactly as chosen */
      const TEST_NAMES_LOG = (TC && TC.TEST_NAMES && TC.TEST_NAMES.logonesample) || 'One-sample t test on log values';
      const logWanted = kind === 'number' && !held && f.scale === 'log', logOk = logWanted && o.fixed > 0;
      if (kind === 'number' && held && f.scale === 'log') cautions.push(w('One mean per {holder} is held against the value as it is: Tally has no log version of this comparison for {holders} yet.'));
      if (logWanted && !logOk) cautions.push('A log scale needs the fixed value to be above zero, and it is not, so Tally compares the values as they are.');
      const row = logOk ? 22 : ROW.fixed[kind], id = row === 22 ? 'logonesample' : row === 21 ? 'onesample' : 'wilcoxon1';
      let summary = null;
      if (held) {
        if ((H.H || 0) < 2) return refuse(w('Fewer than 2 {holders}: the {subjects} of one {holder} are not independent, and one {holder} cannot be held against a value. The values are described.'));
        summary = kind === 'number' ? 'mean' : 'median';
        if (H.assumed) assumed.push(w(`How many {holders}: not given; about ${H.per || 4} {subjects} to a {holder} used.`));
      }
      const unitWhy = summary ? w(`The {subjects} in a {holder} are not independent, so each {holder} counts as one: Tally takes one ${summary} per {holder} and holds those against the value (with 2 or 3 {holders} the test is very weak, as the power shows). `) : '';
      return base({ label: (summary ? 'C38, then ' : '') + 'row ' + row, row, coverage: summary ? ['C38'] : [], id, summary, fixed: o.fixed,
        name: (summary ? w(`One ${summary} per {holder}, then `) : '') + (id === 'logonesample' ? TEST_NAMES_LOG : id === 'onesample' ? 'the one-sample t test against the fixed value' : 'the Wilcoxon signed-rank test against the fixed value'),
        why: unitWhy + (id === 'logonesample' ? (s => s.charAt(0).toUpperCase() + s.slice(1))(w(`{measure} is always above zero and is not a share, a log reading, a temperature or a score, so it is held against the fixed value (${o.fixed}) on the log scale. The one-sample t test on the logarithms gives the typical (geometric mean) value as a ratio to the fixed value, with a 95% interval.`)) : id === 'onesample' ? `The question is whether the average ${w('{measure}')} differs from a fixed value (${o.fixed}) set before the data. The one-sample t test gives the difference from it with a 95% interval.` : `The values are ${kind === 'score' ? 'scores' : 'counts'}, so the steps between them may not be equal. The Wilcoxon signed-rank test against the fixed value (${o.fixed}) uses the ranked distances from it.`) });
    }
    if (o.route === 'share') {
      if (!['yesno', 'category'].includes(kind)) return refuse('An expected share is for a yes or no or a category. The values are described.');
      const sh = o.share;
      if (!sh || !sh.ok) return refuse(`The expected share could not be used (${(sh && sh.why) || 'none typed'}). The values are described.`);
      if (held) return refuse(w('The {subjects} share {holders}, and the {subjects} of one {holder} (one cross, one litter) are not independent. A test of the share across {holders} that holds its false-alarm rate (a quasi-binomial test) is not in Tally: the t test on one share per {holder} gave 7% to 10% false alarms at realistic sizes (both reviewers\' simulations, 12 November 2026). The share in each {holder} is described.'));
      let parts = sh.parts.slice();
      if (kind === 'yesno') { if (parts.length !== 2) return refuse('A yes or no needs a share of two parts, like 3 to 1. The values are described.'); if (sh.swap) parts = [parts[1], parts[0]]; }
      const k = kind === 'yesno' ? 2 : parts.length, row = kind === 'yesno' ? 28 : 29, id = kind === 'yesno' ? 'binomial' : 'chisqgof';
      if (sh.nodNs) assumed.push('Which part of the share is the yes: not sure; taken in the order typed.');
      if (kind === 'category') assumed.push(`The categories: not named; ${k} used, one for each part of the share typed (type 1 to type ${k}, in the order typed).`);
      const tot = parts.reduce((a, b) => a + b, 0), probs = parts.map(p => p / tot);
      return base({ label: 'row ' + row, row, id, k, probs, parts,
        name: id === 'binomial' ? 'The exact binomial test against the expected share' : 'The chi-square goodness-of-fit test against the expected shares',
        why: id === 'binomial' ? `The question is whether the share with a yes differs from the expected ${parts[0]} to ${parts[1]} (${round(100 * probs[0], 2)} out of 100). The exact binomial test gives the probability exactly, with no rule about expected counts.` : `The question is whether the counts in the ${k} categories follow the expected ${parts.join(' : ')}. The chi-square goodness-of-fit test compares the counts with those expected; it needs every expected count to be about 5 or more.` });
    }
    if (o.route === 'relate') {
      if (held) return refuse(w(`The {subjects} share {holders}. A correlation of the {subjects} would count each {subject} as independent and gives too many false alarms, up to about a third when {holders} differ a lot (simulations of three reviewers, 12 November 2026: 5% to 36%); a correlation of the {holder} means answers a different question, about {holders}. The correlation within {holders} (Bland and Altman 1995, BMJ 310:446) is the right one, and it is not in Tally yet. Both measures are described.`));
      const rank = ['score', 'count'].includes(kind) || ['score', 'count'].includes(o.kind2);
      const set = o.set === 'a' || o.set === 'b' ? o.set : null;
      const row = rank ? 31 : 30, id = rank ? 'spearman' : 'pearson';
      if (!o.set) assumed.push('Both taken as measured: nothing is given on purpose, so neither is set by the trialist (the register\'s question F75 is not asked on this route).');
      if (o.sameNs) assumed.push('Whether the two measure the same thing: not sure; taken as two different things.');
      const setWhy = set && !rank ? ` One of the two (measure ${set === 'a' ? 'A' : 'B'}) was set or chosen, so the main figure is the straight line of the other on it (the slope, with its 95% interval); the correlation depends on the range that was chosen, so it comes second.` : set ? ` One of the two was set or chosen; with ranks there is no straight line, so the rank correlation alone is given.` : ' Both are measured, so neither is put first: the correlation is given, with no line, and it does not say which goes first.';
      return base({ label: 'row ' + row, row, id, k: 1, set, rank,
        name: id === 'pearson' ? (set ? 'The straight line (least squares), with Pearson\'s correlation' : 'Pearson\'s correlation') : 'Spearman\'s rank correlation',
        why: (id === 'pearson' ? 'The question is whether two measures on the same ' + (W.subjects || 'subjects') + ' rise and fall together along a straight line. Pearson\'s correlation measures how closely.' : 'At least one of the two measures is a score or a count, where the steps may not be equal. Spearman\'s correlation uses the ranks, so it needs only a steady rise or fall.') + setWhy + ' ' + NOCAUSE });
    }
    if (o.route === 'agree') {
      const kinds = [kind, o.kind2 || kind];
      if (kinds[0] !== kinds[1]) return refuse('Two ways of measuring the same thing should give the same kind of value; these two do not, so their agreement cannot be measured. Both are described.');
      if (kind === 'time') return refuse('Agreement for a time until something happens is not in Tally. The values are described.');
      const two = o.rate ? 'two people measuring' : 'two ways of measuring';
      if (o.rate) assumed.push(w('How many people measure: not asked; two used. With more than two, Tally would need the intraclass correlation (Shrout and Fleiss 1979) or Fleiss\' kappa, which it does not offer; it would not use the first two alone.'));
      cautions.push(o.rate ? 'Each person must take their reading without seeing the other\'s, or the agreement looks better than it is.' : 'The two readings of each must be taken independently, without one being adjusted to the other.');
      if (held) {
        const ba = ['number', 'count'].includes(kind);
        return base({ route: 'agree', heldDescribe: true, label: 'no interval (described)', agreeId: ba ? 'blandaltman' : kind === 'score' ? 'wkappa' : 'kappa', describeAgree: true,
          unsupported: w(`The {subjects} share {holders}, so the {subjects} of one {holder} are not independent, and the intervals of the ${ba ? 'limits of agreement' : 'kappa'} would be too narrow (coverage 81% to 92% in place of 95% in both reviewers' simulations, 12 November 2026). Tally describes the agreement with no interval: ${ba ? 'the average difference, the spread of the differences and the average difference in each {holder}' : 'the table of the two readings and the share that agree'}. The method for {holders} (Bland and Altman 2007, J Biopharm Stat 17:571) is not in Tally yet.`) });
      }
      if (kind === 'number' || kind === 'count') return base({ label: 'row 32', row: 32, id: 'blandaltman', name: 'Bland-Altman limits of agreement',
        why: `The question is whether ${two} give the same reading. A correlation would show only that they rise together; the Bland-Altman analysis gives the average difference between them (the bias) and the limits within which 95% of differences fall, each with a 95% interval (Bland and Altman 1986; 1999). Agreement is never judged by a correlation (Statistics policy, 8 point 18).` });
      if (kind === 'score') return base({ label: 'row 39', row: 39, id: 'wkappa', name: 'Weighted kappa (linear weights)',
        why: `The question is whether ${two} give the same score on an ordered scale. Weighted kappa counts a near miss as partial agreement and a far miss as none, beyond what chance would give. Linear weights (the only weights in Tally; quadratic weights, which match an intraclass correlation, are not offered).` });
      return base({ label: 'row 33', row: 33, id: 'kappa', name: 'Cohen\'s kappa',
        why: `The question is whether ${two} sort the same ${W.subjects || 'subjects'} the same way. Cohen's kappa measures how often they agree beyond the agreement chance alone would give; it depends on how common each answer is, so the share of each is shown too.` });
    }
    if (o.route === 'describe') return base({ label: 'no test (described)', unsupported: 'The question is how much the values vary: no test is needed, and none is given. The values are described, with the precision a study of this size gives.', describeOnly: true });
    return refuse('Tally would ask one more question here. The values are described.');
  }
  // The reason for the usual test, in words that compare groups that already exist.
  function testWhy(ch, W) {
    const s = W.subjects || 'subjects', by = ch.summary ? ` One value per ${W.holder || 'holder'} (the ${ch.summary === 'share' ? 'share with a yes' : ch.summary}) is compared, as the ${W.holder || 'holder'} counts as one.` : '';
    const t = {
      welch: `Welch's t test compares the average of two groups of different ${s}, without needing them to be equally spread, and gives the difference with a 95% interval.`,
      mannwhitney: 'The values are scores or counts, so the Mann-Whitney test compares their order, not their averages.',
      welchanova: `Welch's ANOVA asks whether the averages of three or more groups differ, without needing equal spread.`,
      kruskal: 'The values are scores or counts, so the Kruskal-Wallis test compares their order across three or more groups.',
      fisher: 'Fisher\'s exact test compares the share with a yes in two groups, exactly at any size.',
      chisq: 'The chi-square test compares how the groups spread over the answers.',
      kaplanmeier: 'Kaplan-Meier curves follow each one for as long as it was followed, and the log-rank test compares the curves.',
      mixedanova: `Each of the ${s} was measured at every time, so its readings are kept together: the mixed between-within ANOVA asks whether the groups change differently over time, then compares the groups at each time.`,
      additive: `Both sexes are in the study, so the groups are compared with sex allowed for as a further term and no interaction (the additive model); the groups are not tested for differing by sex.`,
    }[ch.id];
    return (t || '') + by;
  }

  /* ---------- the made-up data ----------
     spec: { route, kind, kind2, n, holders: { H, per } or null, icc, typical, sd, lowest, highest, centre (fixed and
     describe: the centre of the values), shift (share: added to the first share, or to category j), shiftCat, probs,
     r (relate: the correlation on the hidden scale), set, copy (agree: the share the second copies), diffSd, mixed
     (groups inside holders: { labels, delta }), seed }. */
  function make(spec) {
    const g = S.rng(spec.seed), kind = spec.kind, rows = [], notes = [];
    const sd = spec.sd > 0 ? spec.sd : 1, digits = kind === 'number' ? D().digitsFor(sd) : 0, icc = spec.holders ? Math.min(0.9, Math.max(0, spec.icc || 0)) : 0;
    const lo = spec.lowest != null ? Math.round(spec.lowest) : 1, hi = spec.highest != null ? Math.round(spec.highest) : 5;
    const score = v => Math.min(hi, Math.max(lo, Math.round(v)));
    // one value of the main measure from a hidden standard value z (and a centre)
    const val = (z, centre) => kind === 'number' ? round(centre + sd * z, digits) : kind === 'score' ? score(centre + sd * z) : kind === 'count' ? Math.max(0, Math.round(centre + sd * z)) : null;
    const cats = spec.probs || DEF.catShares;
    const cat = u => { let c = 0; for (let i = 0; i < cats.length; i++) { c += cats[i]; if (u < c) return 'type ' + (i + 1); } return 'type ' + cats.length; };
    const id = i => 'S' + String(i + 1).padStart(3, '0');
    const n = Math.max(2, spec.n | 0), H = spec.holders ? Math.max(1, spec.holders.H | 0) : 0, per = spec.holders ? Math.max(1, spec.holders.per | 0) : 0;
    const total = spec.holders ? H * per : n;
    const holderOf = i => 'H' + String(Math.floor(i / per) + 1).padStart(2, '0');
    let cols, u = 0;
    const holderEffect = i => { if (spec.holders && i % per === 0) u = Math.sqrt(icc) * g.normal(); return spec.holders ? u : 0; };
    if (spec.route === 'relate') {
      cols = ['id', 'measure A', 'measure B'];
      const r = Math.max(-0.99, Math.min(0.99, spec.r || 0)), k2 = spec.kind2;
      for (let i = 0; i < n; i++) {
        const z1 = g.normal(), z2 = r * z1 + Math.sqrt(1 - r * r) * g.normal();
        const b = k2 === 'number' ? round(z2, 2) : k2 === 'score' ? Math.min(5, Math.max(1, Math.round(3 + z2))) : Math.max(0, Math.round(10 + 3 * z2));
        rows.push([id(i), val(z1, spec.typical), b]);
      }
      notes.push(`Measure B has no numbers from the trialist: it is an illustration on a standard scale (${k2 === 'number' ? 'mean 0, SD 1' : k2 === 'score' ? 'scores 1 to 5' : 'whole numbers around 10'}). The two measures are made from hidden bell-shaped values with correlation ${round(r, 3)}.`);
    } else if (spec.route === 'agree') {
      cols = ['id'].concat(spec.holders ? ['holder'] : []).concat(spec.rate ? ['person 1', 'person 2'] : ['method 1', 'method 2']);
      const copy = spec.copy != null ? spec.copy : DEF.agreeCopy, dsd = (spec.diffSd != null ? spec.diffSd : DEF.diffSd) * sd;
      const p = Math.min(0.95, Math.max(0.05, (spec.typical || 30) / 100));
      const draw = () => kind === 'yesno' ? (g.double() < p ? 'yes' : 'no') : kind === 'category' ? cat(g.double()) : score(spec.typical + sd * g.normal());
      for (let i = 0; i < total; i++) {
        const hv = holderEffect(i), r = [id(i)].concat(spec.holders ? [holderOf(i)] : []);
        if (kind === 'number' || kind === 'count') {
          const t = spec.typical + sd * (hv + Math.sqrt(1 - icc) * g.normal()), e = dsd * g.normal();
          const a = kind === 'number' ? round(t, digits) : Math.max(0, Math.round(t)), b = kind === 'number' ? round(t + e, digits) : Math.max(0, Math.round(t + e));
          r.push(a, b);
        } else { const a = draw(); r.push(a, g.double() < copy ? a : draw()); }
        rows.push(r);
      }
      notes.push(kind === 'number' || kind === 'count' ? `The second reading is the first plus a simulated difference with no bias and SD ${round(dsd, 6)} (half the spread between subjects; a default of this tester, with no source)${kind === 'count' ? '; counts are then held at zero or more, which adds a small bias when the typical count is near zero' : ''}.` : `The second reading copies the first ${Math.round(10 * copy)} times in 10 and is otherwise drawn afresh from the same shares (a default of this tester, with no source); for a yes or no or a category that makes the true kappa ${copy}.`);
    } else if (spec.mixed) {
      cols = ['id', 'holder', 'group', 'value'];
      const L = spec.mixed.labels, delta = spec.mixed.delta || 0;
      const p = Math.min(0.99, Math.max(0.01, (spec.typical || 30) / 100));
      for (let i = 0; i < total; i++) {
        const hv = holderEffect(i), grp = (i % per) % 2, z = hv + Math.sqrt(1 - icc) * g.normal();
        const v = kind === 'yesno' ? (z < S.normInv(Math.min(0.99, Math.max(0.01, p + (grp ? delta / 100 : 0)))) ? 'yes' : 'no') : val(z, spec.typical + (grp ? delta : 0));
        rows.push([id(i), holderOf(i), L[grp], v]);
      }
      notes.push(`Each holder holds both groups, alternating (${L[0]}, ${L[1]}, ...).`);
    } else {
      // fixed, share, describe: one measure
      cols = ['id'].concat(spec.holders ? ['holder'] : []).concat(kind === 'time' ? ['time', 'event'] : ['value']);
      const pr = spec.route === 'share' ? shifted(spec.probs, spec.shift || 0, spec.shiftCat || 0) : null;
      const pYes = spec.route === 'share' ? pr[0] : Math.min(0.99, Math.max(0.01, (spec.typical || 30) / 100));
      for (let i = 0; i < total; i++) {
        const hv = holderEffect(i), z = hv + Math.sqrt(1 - icc) * g.normal(), r = [id(i)].concat(spec.holders ? [holderOf(i)] : []);
        if (kind === 'yesno') r.push(z < S.normInv(pYes) ? 'yes' : 'no');
        else if (kind === 'category') { const ps = pr || DEF.catShares; let c = 0, x = S.normCdf(z), out = 'type ' + ps.length; for (let j = 0; j < ps.length; j++) { c += ps[j]; if (x < c) { out = 'type ' + (j + 1); break; } } r.push(out); }
        else if (kind === 'time') { const m = Math.max(1e-6, spec.typical || 10), t = -Math.log(1 - g.double()) * m / Math.LN2, F = 2 * m, dg = Math.max(1, D().digitsFor(m / 2)); r.push(Math.max(Math.pow(10, -dg), round(Math.min(t, F), dg)), t <= F ? 1 : 0); }
        else if (spec.symmetric && (kind === 'score' || kind === 'count')) {
          // science review, 12 November 2026: the distances from the fixed value are drawn symmetric (rounded away from
          // zero alike on both sides, cut at the same distance both ways), so the run with no difference is a true null
          // for the signed-rank test; the difference is then added and the scale's ends applied
          const x = sd * z, dd = Math.sign(x) * Math.min(spec.reach, Math.floor(Math.abs(x) + 0.5)), top = kind === 'score' ? hi : Infinity, bot = kind === 'score' ? lo : 0;
          // a shift between whole steps: whole steps, with one more step for the right share of values, so its average is the shift asked
          const sb = spec.shiftBy || 0, b = Math.floor(sb), up = sb > b && g.double() < sb - b ? 1 : 0;
          r.push(Math.min(top, Math.max(bot, spec.fixed + b + up + dd)));
        } else r.push(val(z, spec.centre != null ? spec.centre : spec.typical));
        rows.push(r);
      }
      if (spec.holders) notes.push(`Share of the variation that lies between holders: ${icc} (a default).`);
    }
    return { columns: cols, rows, seed: g.seed, generator: `Tally stats.js rng, ${g.version}`, digits, notes };
  }
  // The shares with category j moved by s (out of 1), the others rescaled in proportion so that they still add to 1.
  function shifted(probs, s, j) {
    const p = probs.slice(), t = Math.min(0.99, Math.max(0.01, p[j] + s)), rest = 1 - p[j];
    return p.map((v, i) => i === j ? t : rest > 0 ? v * (1 - t) / rest : (1 - t) / (p.length - 1));
  }

  /* ---------- the analysis ---------- */
  const colOf = (d, n) => d.columns.indexOf(n);
  const med = a => S.median(a);
  function byHolder(d, f) { const hi = colOf(d, 'holder'), vi = colOf(d, 'value'), m = new Map(); d.rows.forEach(r => { const k = r[hi]; if (!m.has(k)) m.set(k, []); m.get(k).push(r[vi]); }); return [...m.entries()].map(([k, v]) => [k, f(v)]); }
  function run(d, ch) {
    const lines = [], L = (a, b) => lines.push([a, b]), r = { ok: true, test: ch.name || 'No test', two: 'two-sided', assumptions: '', lines };
    const fail = m => ({ ok: false, message: m });
    try {
      if (ch.route === 'describe' || ch.refused) return describe(d, ch, r);
      if (ch.route === 'agree' && ch.heldDescribe) return describeAgree(d, ch, r);
      if (ch.mixed) {
        const gi = colOf(d, 'group'), hi = colOf(d, 'holder'), vi = colOf(d, 'value'), [g0, g1] = ch.groupNames, m = new Map();
        d.rows.forEach(q => { const k = q[hi]; if (!m.has(k)) m.set(k, [[], []]); m.get(k)[q[gi] === g1 ? 1 : 0].push(ch.summary === 'share with a yes' ? (q[vi] === 'yes' ? 1 : 0) : q[vi]); });
        const f = ch.summary === 'median' ? med : S.mean, pairs = [...m.values()].filter(v => v[0].length && v[1].length).map(v => [f(v[0]), f(v[1])]);
        const x = pairs.map(p => p[1]), y = pairs.map(p => p[0]);
        L('holders with both groups', pairs.length);
        L(`${ch.summary} in each holder, ${g0}`, y); L(`${ch.summary} in each holder, ${g1}`, x);
        if (ch.id === 'pairedt') { const t = S.pairedT(x, y); if (!t.ok) return fail(t.message); L(`mean difference across holders, ${g1} minus ${g0}`, t.diff); L('95% interval', t.ci); L('t', t.t); L('df', t.df); L('p', t.p); }
        else { const t = S.wilcoxon(x, y); if (!t.ok) return fail(t.message); L(`W+ (${g1} minus ${g0}, ranked)`, t.Wplus); L('method', t.method || t.how || ''); L('p', t.p); }
        r.assumptions = 'One value per group per holder; the holders independent; the differences roughly bell-shaped (paired t) or symmetric (Wilcoxon).';
        return r;
      }
      if (ch.route === 'fixed') {
        const vals = ch.summary ? byHolder(d, ch.summary === 'mean' ? S.mean : med).map(x => x[1]) : d.rows.map(q => q[colOf(d, 'value')]);
        if (ch.summary) L(`${ch.summary} in each holder`, vals);
        L('n' + (ch.summary ? ' (holders)' : ''), vals.length); L('fixed value', ch.fixed);
        if (ch.id === 'logonesample') {
          if (!(ch.fixed > 0) || vals.some(v => !(v > 0))) return fail('A log scale needs every value and the fixed value to be above zero.');
          const t = S.oneSampleT(vals.map(Math.log), { mu: Math.log(ch.fixed) }); if (!t.ok) return fail(t.message);
          L('geometric mean', Math.exp(t.mean)); L('ratio to the fixed value (geometric mean / value)', Math.exp(t.diff)); L('95% interval (ratio)', t.ci.map(Math.exp)); L('t', t.t); L('df', t.df); L('p', t.p);
          r.assumptions = 'Independent values, all above zero; their logarithms roughly bell-shaped.';
        } else if (ch.id === 'onesample') { const t = S.oneSampleT(vals, { mu: ch.fixed }); if (!t.ok) return fail(t.message); L('mean', t.mean); L('SD', t.sd); L('difference from the fixed value (mean minus value)', t.diff); L('95% interval', t.ci); L('t', t.t); L('df', t.df); L('p', t.p); r.assumptions = 'Independent values; roughly bell-shaped, or enough of them.'; }
        else { const t = S.wilcoxon(vals, null, { mu: ch.fixed }); if (!t.ok) return fail(t.message); L('median', med(vals)); L('values equal to the fixed value (left out)', t.zeros); L('W+ (above the value, ranked)', t.Wplus); L('method', (t.method || t.how || '') + (/asymptotic/.test(t.method || '') ? ' (normal approximation with continuity correction)' : '')); L('p', t.p); r.assumptions = 'Independent values; the distances from the value roughly symmetric; only their ranked sizes are used.'; }
        return r;
      }
      if (ch.route === 'share') {
        const vi = colOf(d, 'value');
        if (ch.id === 'binomial') { const k = d.rows.filter(q => q[vi] === 'yes').length, n = d.rows.length, t = S.binomialTest(k, n, ch.probs[0]); if (!t.ok) return fail(t.message); L('yes', k); L('n', n); L('share with a yes', t.estimate); L('95% interval (Wilson)', t.ci); L('expected share', ch.probs[0]); L('p (exact, two-sided)', t.p); r.assumptions = 'Independent individuals, each counted once.'; return r; }
        const obs = ch.probs.map((_, i) => d.rows.filter(q => q[vi] === 'type ' + (i + 1)).length), t = S.chiSquareGof(obs, ch.probs); if (!t.ok) return fail(t.message);
        L('counts, type 1 to type ' + obs.length, obs); L('expected counts', t.expected); L('chi-square', t.chi2); L('df', t.df); L('p', t.p); L('smallest expected count', t.minExpected);
        r.assumptions = 'Independent individuals, each counted once; expected counts about 5 or more.';
        return r;
      }
      if (ch.route === 'relate') {
        const a = d.rows.map(q => q[1]), b = d.rows.map(q => q[2]);
        L('n', a.length);
        if (ch.id === 'spearman') { const t = S.spearman(a, b); if (!t.ok) return fail(t.message); L('Spearman\'s rho', t.rho); L('p', t.p); r.assumptions = 'Independent pairs; only the order of each measure is used (p by the t approximation, as SciPy).'; return r; }
        const t = S.pearson(a, b); if (!t.ok) return fail(t.message);
        if (ch.set) { const x = ch.set === 'a' ? a : b, y = ch.set === 'a' ? b : a, l = S.linreg(x, y); if (!l.ok) return fail(l.message); L(`slope of measure ${ch.set === 'a' ? 'B on measure A' : 'A on measure B'}`, l.slope); L('95% interval of the slope', l.ciSlope); L('intercept', l.intercept); }
        L('Pearson\'s r', t.r); L('95% interval of r (Fisher z)', t.ci); L('t', t.t); L('df', t.df); L('p', t.p);
        r.assumptions = 'Independent pairs; a straight-line relation; for the interval and p, roughly bell-shaped values.';
        return r;
      }
      if (ch.route === 'agree') {
        const c = d.columns.length, a = d.rows.map(q => q[c - 2]), b = d.rows.map(q => q[c - 1]);
        if (ch.id === 'blandaltman') { const t = S.blandAltman(a, b); if (!t.ok) return fail(t.message); L('n', t.n); L('bias (second minus first)', t.bias); L('95% interval of the bias', t.biasCi); L('SD of the differences', t.sd); L('limits of agreement', t.loa); L('95% interval of the lower limit', t.loaCi[0]); L('95% interval of the upper limit', t.loaCi[1]); r.assumptions = 'Independent individuals; differences roughly bell-shaped, with no trend across the range; the intervals are the approximate ones of Bland and Altman 1999.'; return r; }
        const levels = kappaLevels(ch, a.concat(b)), idx = v => levels.indexOf(v), tab = levels.map(() => levels.map(() => 0));
        a.forEach((v, i) => tab[idx(v)][idx(b[i])]++);
        const t = S.cohenKappa(tab, ch.id === 'wkappa' ? { weights: 'linear', scores: levels.map(Number) } : {}); if (!t.ok) return fail(t.message);
        L('table (rows first, columns second; ' + levels.join(', ') + ')', tab.map(x => x.join(' ')).join(' / ')); L('share that agree' + (ch.id === 'wkappa' ? ' (weighted)' : ''), t.observed); L('agreement expected by chance', t.expected); L(ch.id === 'wkappa' ? 'weighted kappa (linear)' : 'kappa', t.kappa); L('95% interval', t.ci);
        r.assumptions = 'Independent individuals; the two readings taken independently; the interval from the large-sample standard error (Fleiss, Cohen and Everitt 1969).';
        return r;
      }
    } catch (e) { return fail('The analysis could not be run: ' + String(e && e.message || e)); }
    return describe(d, ch, r);
  }
  function kappaLevels(ch, vals) {
    if (ch.id === 'wkappa') { const s = vals.map(Number); const lo = Math.min(...s), hi = Math.max(...s); return Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i)).map(Number); }
    return [...new Set(vals)].sort();
  }
  function describe(d, ch, r) {
    const lines = r.lines, L = (a, b) => lines.push([a, b]);
    r.describeOnly = true; r.test = 'No test'; r.two = 'described only';
    const vi = colOf(d, 'value');
    if (vi < 0) {
      // two measures, or two readings: each column described
      d.columns.slice(1).filter(c => c !== 'holder' && c !== 'group').forEach(c => { const x = d.rows.map(q => q[colOf(d, c)]); if (x.every(v => typeof v === 'number')) { const s = S.describe(x); L(`${c}: n, mean, SD, median, lowest, highest`, [s.n, s.mean, s.sd, s.median, s.min, s.max]); } else counts(x).forEach(([k, v]) => L(`${c}: ${k}`, v)); });
      return r;
    }
    const x = d.rows.map(q => q[vi]);
    if (colOf(d, 'time') >= 0) { const t = d.rows.map(q => q[colOf(d, 'time')]), e = d.rows.map(q => q[colOf(d, 'event')]), km = S.kaplanMeier(t, e); L('n', t.length); L('events', e.reduce((a, b) => a + b, 0)); if (km.ok) L('Kaplan-Meier median time', km.median); return r; }
    if (x.every(v => typeof v === 'number')) {
      const s = S.describe(x); L('n', s.n); L('mean', s.mean); L('SD', s.sd); L('median', s.median); L('lower and upper quartile', [s.q1, s.q3]); L('lowest and highest', [s.min, s.max]);
      if (colOf(d, 'holder') >= 0) { const hm = byHolder(d, S.mean).map(q => q[1]); L('mean in each holder', hm); if (hm.length >= 2) { const t = S.oneSampleT(hm); if (t.ok) L('95% interval of the mean, from the holder means', t.ci.map(v => v)); } }
      else if (s.n >= 2) { const t = S.oneSampleT(x); if (t.ok) L('95% interval of the mean', t.ci); }
      return r;
    }
    if (x.every(v => v === 'yes' || v === 'no')) { const k = x.filter(v => v === 'yes').length, w = S.wilson(k, x.length); L('n', x.length); L('yes', k); L('share with a yes', w.estimate); if (colOf(d, 'holder') >= 0) L('share with a yes in each holder', byHolder(d, v => v.filter(q => q === 'yes').length / v.length).map(q => q[1])); else L('95% interval (Wilson)', w.ci); return r; }
    L('n', x.length); counts(x).forEach(([k, v]) => L(`count of ${k}`, v));
    if (colOf(d, 'holder') >= 0) byHolder(d, v => counts(v).map(([k, c]) => `${k} ${c}`).join(', ')).forEach(([h, s]) => L(`in ${h}`, s));
    return r;
  }
  function describeAgree(d, ch, r) {
    const lines = r.lines, L = (a, b) => lines.push([a, b]), c = d.columns.length, hi = colOf(d, 'holder');
    r.describeOnly = true; r.test = 'No test and no interval'; r.two = 'described only';
    const a = d.rows.map(q => q[c - 2]), b = d.rows.map(q => q[c - 1]);
    if (ch.agreeId === 'blandaltman') {
      const dif = a.map((v, i) => b[i] - v); L('n', dif.length); L('average difference (second minus first)', S.mean(dif)); L('SD of the differences', S.sd(dif));
      const m = new Map(); d.rows.forEach((q, i) => { if (!m.has(q[hi])) m.set(q[hi], []); m.get(q[hi]).push(dif[i]); });
      L('average difference in each holder', [...m.values()].map(v => S.mean(v)));
      return r;
    }
    L('n', a.length); L('share that agree', a.filter((v, i) => v === b[i]).length / a.length);
    counts(a.map((v, i) => `${v} and ${b[i]}`)).forEach(([k, v]) => L(`first and second: ${k}`, v));
    return r;
  }
  function counts(x) { const m = new Map(); x.forEach(v => m.set(String(v), (m.get(String(v)) || 0) + 1)); return [...m.entries()].sort((p, q) => p[0] < q[0] ? -1 : 1); }
  const pOf = a => { if (!a || !a.ok) return NaN; for (const [l, v] of a.lines) if (l === 'p' || l === 'p (exact, two-sided)') return v; return NaN; };

  /* ---------- power and precision ----------
     plan(o): o = { spec, choice, illustrative, nGiven (the study's number was given) }. Returns { ok: false, why } or a
     plan with points. A point: { key, spec, measure: 'p' (a test: share with p below 0.05) or 'half' (precision: the
     mean half-width of an interval) }. job(plan) has the same step, progress and result as power.js. */
  function plan(o) {
    const sp = o.spec, ch = o.choice || {}, pts = [], add = (key, s, extra) => pts.push(Object.assign({ key, spec: s, measure: 'p' }, extra));
    const base = P().baseSeed(sp.seed);
    const res = extra => Object.assign({ ok: true, points: pts, sims: o.sims || 0, budgetMs: o.budgetMs || BUDGET_MS, now: o.now || Date.now, base, choice: ch, spec: sp }, extra);
    if (ch.route === 'describe' || ch.refused || ch.heldDescribe) return { ok: false, why: 'No power statement: no test is planned.', precision: precision(sp, ch, o) };
    if (ch.route === 'fixed' && ch.id === 'logonesample') return { ok: false, why: 'No power statement: the comparison is on the log scale, which this simulation does not cover yet.' };
    if (ch.route === 'fixed' || ch.mixed) {
      if (o.illustrative) return { ok: false, why: 'No power statement: the numbers are illustrative, not the trialist\'s own.' };
      const d = sp.delta || 0; if (!d) return { ok: false, why: 'No power statement: no smallest difference that would matter is given.' };
      const rank = !ch.mixed && (sp.kind === 'score' || sp.kind === 'count');
      if (rank) {
        // the signed-rank test needs a whole-number value to centre a symmetric null on (science review)
        if (!Number.isInteger(sp.fixed)) return { ok: false, why: 'No power statement: for scores or counts the power is simulated around a whole-number value, and the value typed is not one.' };
        const reach = sp.kind === 'score' ? Math.min(sp.fixed - Math.round(sp.lowest != null ? sp.lowest : 1), Math.round(sp.highest != null ? sp.highest : 5) - sp.fixed) : sp.fixed;
        if (!(reach >= 1)) return { ok: false, why: 'No power statement: the value is at the end of the scale, so nothing can lie on both sides of it.' };
      }
      const reachOf = () => sp.kind === 'score' ? Math.min(sp.fixed - Math.round(sp.lowest != null ? sp.lowest : 1), Math.round(sp.highest != null ? sp.highest : 5) - sp.fixed) : sp.fixed;
      const at = m => ch.mixed ? Object.assign({}, sp, { mixed: Object.assign({}, sp.mixed, { delta: d * m }) }) : rank ? Object.assign({}, sp, { symmetric: true, reach: reachOf(), shiftBy: d * m }) : Object.assign({}, sp, { centre: sp.fixed + d * m });
      add('main', at(1), { mult: 1 }); add('null', at(0), { mult: 0 });
      if (sp.kind !== 'yesno') [0.75, 1.5].forEach((f, i) => add(i ? 'sdhi' : 'sdlo', Object.assign({}, at(1), { sd: sp.sd * f }), { at: sp.sd * f }));
      if (sp.holders && o.iccRange) o.iccRange.forEach((v, i) => add(i ? 'icchi' : 'icclo', Object.assign({}, at(1), { icc: v }), { at: v }));
      [0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4].forEach(m => add('curve', at(m), { mult: m }));
      return res({ kind: 'difference', smallest: d });
    }
    if (ch.route === 'share' && ch.id === 'binomial') {
      if (o.illustrative) return { ok: false, why: 'No power statement: the smallest difference that would matter is illustrative, not the trialist\'s own.' };
      const d = (sp.delta || 0) / 100; if (!d) return { ok: false, why: 'No power statement: no smallest difference that would matter is given.' };
      const at = m => Object.assign({}, sp, { shift: d * m, shiftCat: 0 });
      if (!(sp.probs[0] + d < 0.99 && sp.probs[0] - d > 0.01)) return { ok: false, why: 'No power statement: the expected share moved by the smallest difference would pass 0 or 100 out of 100.' };
      add('main', at(1), { mult: 1 }); add('down', at(-1), { mult: -1 }); add('null', at(0), { mult: 0 });
      [0.25, 0.5, 0.75, 1.25, 1.5, 2, 3].forEach(m => { if (sp.probs[0] + d * m < 0.99) add('curve', at(m), { mult: m }); });
      return res({ kind: 'share', smallest: d });
    }
    if (ch.route === 'share') {
      add('null', Object.assign({}, sp, { shift: 0 }));
      sp.probs.forEach((p, j) => SHIFT_GRID.forEach(s => { const sgn = p + s <= 0.95 ? 1 : -1; if (p + sgn * s > 0.01 && p + sgn * s < 0.99) add('cat', Object.assign({}, sp, { shift: sgn * s, shiftCat: j }), { cat: j, size: sgn * s }); }));
      return res({ kind: 'categories' });
    }
    if (ch.route === 'relate') {
      add('null', Object.assign({}, sp, { r: 0 }));
      R_GRID.forEach(r => add('curve', Object.assign({}, sp, { r }), { r }));
      return res({ kind: 'correlation', r80formula: r80(sp.n) });
    }
    if (ch.route === 'agree') {
      if (ch.id === 'blandaltman') { add('half', sp, { measure: 'half' }); return res({ kind: 'agreement', warn: sp.n < 20 }); }
      [0.4, 0.6, 0.8].forEach(k => add('kappa', Object.assign({}, sp, { copy: k }), { measure: 'half', copy: k }));
      return res({ kind: 'kappa' });
    }
    if (ch.route === 'groups' || ch.id) return { ok: false, why: 'No power statement.' };
    return { ok: false, why: 'No power statement.' };
  }
  // The correlation found in 80 of 100 studies at n pairs, by Fisher's z (the check of the simulated curve).
  const r80 = n => n > 3 ? Math.tanh((S.normInv(0.975) + S.normInv(0.8)) / Math.sqrt(n - 3)) : null;
  // Precision for a description: the half-width of the 95% interval of the mean (or of the share), by formula.
  function precision(sp, ch, o) {
    if (o.illustrative && sp.kind !== 'category') return { why: 'No precision statement: the numbers are illustrative.' };
    if (sp.kind === 'number' || sp.kind === 'score' || sp.kind === 'count') {
      const icc = sp.holders ? Math.min(0.9, Math.max(0, sp.icc || 0)) : 0, n = sp.holders ? sp.holders.H : sp.n, per = sp.holders ? sp.holders.per : 1;
      if (!(n >= 2)) return { why: 'No precision statement: fewer than 2 units.' };
      const se = f => sp.sd * f * Math.sqrt(icc + (1 - icc) / per) / Math.sqrt(n), t = S.tInv(0.975, n - 1);
      return { kind: 'mean', n, holders: !!sp.holders, half: [1, 0.75, 1.5].map(f => ({ sd: sp.sd * f, half: t * se(f) })), how: `t(0.975, ${n - 1}) x SD x sqrt(share + (1 - share) / ${per}) / sqrt(${n})`.replace(' x sqrt(share + (1 - share) / 1)', ''), icc: sp.holders ? icc : null };
    }
    if (sp.kind === 'yesno' && !sp.holders) { const p = Math.min(0.99, Math.max(0.01, (sp.typical || 30) / 100)), n = sp.n, k = Math.round(p * n), w = S.wilson(k, n); return { kind: 'share', n, p, half: w.ok ? (w.ci[1] - w.ci[0]) / 2 : null }; }
    return { why: 'No precision statement for this kind of result.' };
  }
  // One made-up study: its p value, or the half-width of the interval of interest.
  function once(pt, choice, seed) {
    try {
      const a = run(make(Object.assign({}, pt.spec, { seed })), choice);
      if (pt.measure === 'half') { if (!a.ok) return NaN; const get = l => (a.lines.find(x => x[0] === l) || [])[1]; if (choice.id === 'blandaltman') { const lo = get('95% interval of the lower limit'), hi = get('95% interval of the upper limit'), sdd = get('SD of the differences'); return lo && hi && sdd > 0 ? ((lo[1] - lo[0]) + (hi[1] - hi[0])) / 4 / sdd : NaN; } const ci = get('95% interval'); return ci ? (ci[1] - ci[0]) / 2 : NaN; }
      return pOf(a);
    } catch (e) { return NaN; }
  }
  function job(pl) {
    if (!pl.ok) return { step: () => true, progress: () => 1, result: () => ({ ok: false, why: pl.why, precision: pl.precision }) };
    const pts = pl.points.map(p => Object.assign({ hits: 0, sum: 0, failed: 0, done: 0 }, p));
    let at = 0, sims = pl.sims, spent = 0, finished = false;
    const one = (p, i) => { const v = once(p, pl.choice, P().seedOf(pl.base, i)); p.done++; if (!(v >= 0)) { p.failed++; return; } if (p.measure === 'half') p.sum += v; else if (v < ALPHA) p.hits++; };
    function step(ms) {
      const t0 = pl.now();
      while (!finished) {
        if (at >= pts.length) { finished = true; break; }
        const p = pts[at];
        while (p.done < (sims || 200)) {
          one(p, p.done);
          const el = pl.now() - t0;
          if (!sims && ((p.done >= 10 && spent + el >= 30) || p.done >= 200)) { const per = (spent + el) / p.done; sims = per * MAX_SIMS * pts.length <= pl.budgetMs ? MAX_SIMS : Math.max(MIN_SIMS, 50 * Math.floor(pl.budgetMs / (per * pts.length) / 50)); if (p.done > sims) { p.done = 0; p.hits = 0; p.sum = 0; p.failed = 0; } }
          if (ms != null && el >= ms) { spent += el; return false; }
        }
        at++;
      }
      spent += pl.now() - t0; return true;
    }
    const progress = () => finished ? 1 : Math.min(0.99, pts.reduce((a, p) => a + p.done, 0) / ((sims || MAX_SIMS) * pts.length));
    function result() {
      const fig = p => { const ok = p.done - p.failed; return p.measure === 'half' ? { half: ok ? p.sum / ok : null, failed: p.failed } : { power: p.hits / sims, se: Math.sqrt((p.hits / sims) * (1 - p.hits / sims) / sims), failed: p.failed }; };
      const get = k => pts.find(p => p.key === k);
      const out = { ok: true, kind: pl.kind, alpha: ALPHA, sims, capped: sims < MAX_SIMS && !pl.sims, seed: pl.base, datasetSeed: pl.spec.seed, generator: `Tally stats.js rng, ${S.rng(1).version}`,
        seedRule: 'simulated study i (from 0) of every figure uses seed fmix32((seed + (i + 1) x 2654435769) mod 2^32), where fmix32 is the 32-bit finaliser of MurmurHash3', maxSe: 0.5 / Math.sqrt(sims), failed: pts.reduce((a, p) => a + p.failed, 0) };
      const z = p => S.normInv(Math.min(1 - 0.5 / sims, Math.max(0.5 / sims, p)));
      const cross = curve => { const hi = curve.findIndex(c => c.power >= TARGET); if (hi === 0) return { value: null, below: curve[0].x }; if (hi < 0) return { value: null, above: curve[curve.length - 1].x }; const a = curve[hi - 1], b = curve[hi], za = z(a.power), zb = z(b.power); return { value: a.x + (b.x - a.x) * (zb > za ? (z(TARGET) - za) / (zb - za) : 1), between: [a.x, b.x] }; };
      if (pl.kind === 'difference' || pl.kind === 'share') {
        Object.assign(out, { smallest: pl.smallest, main: fig(get('main')), nullRun: fig(get('null')), down: get('down') ? fig(get('down')) : null, sd: pl.spec.sd, icc: pl.spec.holders ? pl.spec.icc : null });
        const lo = get('sdlo'), hi = get('sdhi'); if (lo && hi) out.sdRange = { low: Object.assign({ at: lo.at }, fig(lo)), high: Object.assign({ at: hi.at }, fig(hi)) };
        const il = get('icclo'), ih = get('icchi'); if (il && ih) out.iccRange = { low: Object.assign({ at: il.at }, fig(il)), high: Object.assign({ at: ih.at }, fig(ih)) };
        out.curve = pts.filter(p => p.key === 'curve' || p.key === 'main').sort((a, b) => a.mult - b.mult).map(p => ({ x: pl.smallest * p.mult, power: p.hits / sims }));
        out.delta80 = cross(out.curve);
        const mp = out.main.power; out.fault = out.main.failed === sims ? 'norun' : mp === 0 ? 'none' : mp === 1 ? 'all' : null;
        if (!out.fault && out.nullRun && out.nullRun.power > ALPHA + 3 * Math.max(out.nullRun.se, 0.007)) out.fault = 'null';
      } else if (pl.kind === 'categories') {
        out.nullRun = fig(get('null'));
        out.cats = pl.spec.probs.map((p, j) => { const c = pts.filter(q => q.key === 'cat' && q.cat === j).map(q => ({ x: Math.abs(q.size), power: q.hits / sims })).sort((a, b) => a.x - b.x); return { cat: j, share: p, curve: c, d80: cross(c) }; });
      } else if (pl.kind === 'correlation') {
        out.nullRun = fig(get('null')); out.curve = pts.filter(p => p.key === 'curve').map(p => ({ x: p.r, power: p.hits / sims })); out.r80 = cross(out.curve); out.r80formula = pl.r80formula; out.n = pl.spec.n;
      } else if (pl.kind === 'agreement') { out.half = fig(get('half')).half; out.warn = pl.warn; out.n = pl.spec.n; out.diffSd = (pl.spec.diffSd != null ? pl.spec.diffSd : DEF.diffSd) * pl.spec.sd; }
      else if (pl.kind === 'kappa') { out.kappa = pts.map(p => ({ copy: p.copy, half: fig(p).half })); out.n = pl.spec.n; }
      return out;
    }
    return { step, progress, result };
  }
  function runAll(pl) { const j = job(pl); j.step(null); return j.result(); }
  const api = { CAUSAL, DEF, parseShare, choose, make, run, plan, job, run2: runAll, r80, shifted, precision, R_GRID, SHIFT_GRID };
  G.TrialObserved = api;
})();

// The Methods and Results sentences of a sheet, built from the engine's own fields (correction, adjustment, method) so that they say
// what was done; the lessons.json sentence is only the frame. MIT License, Copyright (c) 2026 Daniel Brady.
const ADJ = { holm: "Holm's correction", holm_monotone: "Holm's correction", tukey_kramer: 'the Tukey-Kramer procedure', dunnett: "Dunnett's procedure", bonferroni: "Bonferroni's correction" };
const CORR = { huynh_feldt_lecoutre: 'the Huynh-Feldt correction (Lecoutre\'s version)', greenhouse_geisser: 'the Greenhouse-Geisser correction' };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const lc = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };   /* "Weight on arrival" in a sentence, never "SW1" or "DNA" */
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const how = t => (t && t.method === 'exact' ? 'exact P value' : t && /t_approximation/.test(t.method) ? 't approximation' : 'normal approximation');
const fix = (v, d) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
const pShow = t => (t.belowFloor || t.p < 0.0001 ? 'P < 0.0001' : 'P = ' + t.shown);
const strip = s => String(s).replace(/\s*\([^)]*\)\s*$/, '');
const unitOf = s => { const m = /\(([^)]*)\)\s*$/.exec(s); return m && !/^\d/.test(m[1]) ? m[1] : ''; };   /* "(1 to 9)" is a scale, not a unit */

/* what the sentences need from the example: the header of its data, the groups the engine names, the fixed value and the expected ratio */
export function contextOf(spec, e) {
  const csv = spec.spec.csv, lines = csv.trim().split('\n'), head = lines[0].split(','), body = lines.slice(1).map(l => l.split(','));
  const names = (e.groups || []).map(g => g.name).filter(Boolean);
  const choice = spec.spec.answers.flow && spec.spec.answers.flow.choice;
  const measureCol = head.length - 1, vals = body.map(r => r[measureCol]).filter(v => /^-?\d/.test(v));
  const decimals = Math.max(0, ...vals.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length));
  return { answersMeasure: spec.spec.answers && spec.spec.answers.measure, head, names, vars: head.slice(1).map(strip), measure: strip(head[measureCol]), unit: unitOf(head[measureCol]), decimals,
    unitWord: String(((spec.spec.meta || [])[0] || {}).what || 'unit').replace(/^one /, ''), fixed: choice && choice.fixed, ratio: choice && choice.expectedParts ? choice.expectedParts.join(' : ') : '', group: head[1] ? strip(head[1]) : '', concUnit: unitOf(head[1] || '') };
}

export function methodsText(id, e, x) {
  const t = e.test || {}, fam = (e.effect && e.effect.family) || (e.follow && e.follow) || {}, adj = ADJ[fam.adjustment] || '', corr = CORR[t.correction] || '';
  const g = cap(list(x.names.length ? x.names : [x.measure])), a = '(α = 0.05)', log = ' on natural-log-transformed values';
  const mu = x.fixed !== undefined && x.fixed !== null ? x.fixed + (x.unit ? ' ' + x.unit : '') : '';
  const T = {
    welch: () => `${g} were compared with Welch's unequal-variances t-test (two-sided, α = 0.05).`,
    student: () => `${g} were compared with Student's t-test assuming equal variances (two-sided, α = 0.05).`,
    logwelch: () => `${g} were compared with Welch's unequal-variances t-test${log} (two-sided, α = 0.05); results are given as the ratio of geometric means.`,
    mannwhitney: () => `${g} were compared with the Mann-Whitney U test (${how(t)}, two-sided, α = 0.05).`,
    pairedt: () => `Paired measurements (${list(x.names)}) were compared with a paired t-test on the within-individual differences (two-sided, α = 0.05).`,
    logpairedt: () => `Paired measurements (${list(x.names)}) were compared with a paired t-test${log} (two-sided, α = 0.05); results are given as the geometric mean ratio.`,
    wilcoxon: () => `Paired measurements (${list(x.names)}) were compared with the Wilcoxon signed-rank test (${how(t)}${t.zeros ? '; zero differences discarded' : ''}; two-sided, α = 0.05).`,
    welchanova: () => `${g} were compared with Welch's one-way ANOVA, followed by Welch's t-test of each pair with ${adj} ${a}.`,
    logwelchanova: () => `${g} were compared with Welch's one-way ANOVA${log}, followed by Welch's t-test of each pair with ${adj} ${a}; differences are given as ratios of geometric means.`,
    anova: () => `${g} were compared with one-way ANOVA, followed by ${adj} for all pairs ${a}.`,
    kruskal: () => `${g} were compared with the Kruskal-Wallis test (chi-square approximation, tie-corrected), followed by Dunn's test of each pair on the joint ranks with ${adj} ${a}.`,
    onesample: () => `${cap(x.measure)} was compared with the value ${mu} using a one-sample t-test (two-sided, α = 0.05).`,
    logonesample: () => `${cap(x.measure)} was compared with the value ${mu} using a one-sample t-test${log} (two-sided, α = 0.05); the result is given as the ratio of the geometric mean to ${mu}.`,
    wilcoxon1: () => `${cap(x.measure)} was compared with the value ${mu} using the Wilcoxon signed-rank test (${how(t)}${t.zeros ? `; values equal to ${x.fixed} discarded` : ''}; two-sided, α = 0.05).`,
    fisher: () => `The proportions of ${list(x.names)} were compared with Fisher's exact test (two-sided, α = 0.05); proportions are given with Wilson 95% intervals, their difference with Newcombe's interval, and the conditional maximum-likelihood odds ratio with its exact 95% interval.`,
    chisq: () => `The outcome (${lc(x.measure)}) was compared between ${list(x.names)} with Pearson's chi-square test without continuity correction (α = 0.05)${x.names.length > 2 ? "; pairs of groups were compared with Fisher's exact test with Holm's correction" : ''}.`,
    mcnemar: () => `Paired outcomes (${list(x.names)}) were compared with McNemar's exact test (exact binomial test of the discordant pairs, two-sided, α = 0.05).`,
    cochranq: () => `Paired outcomes (${list(x.names)}) were compared with Cochran's Q test (chi-square approximation), followed by McNemar's exact test of each pair with ${adj} ${a}.`,
    binomial: () => `The share of units with ${x.measure.toLowerCase()} was compared with the expected ratio ${x.ratio} using the exact binomial test (two-sided, α = 0.05); the observed proportion is given with a Wilson 95% interval.`,
    chisqgof: () => `The counts of ${x.measure.toLowerCase()} were compared with the expected ratio ${x.ratio} using the chi-square goodness-of-fit test (α = 0.05).`,
    rmanova: () => `${g} were compared with one-way repeated-measures ANOVA with ${corr}, followed by paired t-tests of every pair with ${adj} ${a}.`,
    logrmanova: () => `${g} were compared with one-way repeated-measures ANOVA with ${corr}${log}, followed by paired t-tests of every pair with ${adj} ${a}; results are given as geometric mean ratios.`,
    mixedanova: () => `${x.names.length ? '' : ''}The groups were compared over the occasions with a mixed between-within ANOVA (Type III sums of squares) with ${corr}, followed by comparisons of the groups at each occasion with ${adj} ${a}.`,
    friedman: () => `${g} were compared with the Friedman test (chi-square approximation, tie-corrected), followed by Wilcoxon signed-rank tests of every pair with ${adj} ${a}.`,
    twoway: () => `${cap(x.measure)} was analysed by two-way ANOVA with interaction (Type III sums of squares, sum-to-zero contrasts), with contrasts of the levels of each factor adjusted by ${adj} ${a}.`,
    logtwoway: () => `${cap(x.measure)} was analysed by two-way ANOVA with interaction${log} (Type III sums of squares, sum-to-zero contrasts), with contrasts of the levels of each factor adjusted by ${adj} ${a}.`,
    kaplanmeier: () => `Survival (${list(x.names)}) was estimated by the Kaplan-Meier method with Greenwood log-log 95% intervals, and the groups were compared with the log-rank test ${a}; the hazard ratio is from a Cox proportional-hazards model (Efron ties, profile-likelihood interval).`,
    blandaltman: () => `Agreement between ${x.vars[0]} and ${x.vars[1]} was assessed by the Bland-Altman method: bias and 95% limits of agreement (bias ± 1.96 SD of the differences), with approximate 95% confidence intervals (Bland and Altman, 1999).`,
    kappa: () => `Agreement between ${x.vars[0]} and ${x.vars[1]} was measured with Cohen's kappa, with a 95% confidence interval from the Fleiss, Cohen and Everitt (1969) variance ${a}.`,
    wkappa: () => `Agreement between ${x.vars[0]} and ${x.vars[1]} was measured with Cohen's weighted kappa (linear weights from the score values, over the range of scores used), with a 95% confidence interval from the Fleiss, Cohen and Everitt (1969) variance ${a}.`,
    fourpl: () => `The ${x.measure.toLowerCase()} of the wells was fitted with a four-parameter logistic model (least squares; log concentration); the ${e.effect && e.effect.kind === 'ec50' ? 'EC50 (the concentration giving half of the change between the plateaus)' : 'EC50'} is given with a 95% confidence interval from the profile likelihood.`,
    pearson: () => `The association between ${x.vars[0]} and ${x.vars[1]} was assessed with Pearson's correlation (two-sided, α = 0.05), with a 95% confidence interval from Fisher's z.`,
    spearman: () => `The association between ${x.vars[0]} and ${x.vars[1]} was assessed with Spearman's rank correlation (${how(t)}, two-sided, α = 0.05).`,
    ancova: () => `${g} were compared by analysis of covariance (ANCOVA) of ${x.measure.toLowerCase()} with ${lc(x.vars[1])} as a covariate (Type II sums of squares; adjusted means at the mean ${lc(x.vars[1])}), `
      + (x.names.length > 2 ? `followed by t-tests of each group against ${x.names[0]} with ${adj}; the 95% confidence intervals are not adjusted ${a}.` : `with the adjusted difference tested by its t statistic (two-sided, α = 0.05).`),
    additive: () => `${g} were compared with a general linear model of ${x.measure.toLowerCase()} with no interaction, allowing for ${list(x.vars.slice(1, -1).map(lc))} (Type II sums of squares; adjusted means with every level weighted equally), `
      + (x.names.length > 2 ? `followed by t-tests of each group against ${x.names[0]} with ${adj}; the 95% confidence intervals are not adjusted ${a}.` : `with the adjusted difference tested by its t statistic (two-sided, α = 0.05).`),
    cox3: () => `${cap(x.vars[3])} was analysed with a Cox proportional-hazards model with ${x.vars.slice(0, 3).map(lc).join(', ')} and every interaction (Efron's method for ties; Type III likelihood-ratio tests in the sum-to-zero coding, the highest interaction first); hazard ratios of ${lc(x.vars[0])} are given with profile-likelihood 95% confidence intervals, not adjusted, and P values adjusted by ${adj} ${a}.`,
    logit3: () => fm(x, e, 'a logistic model (binomial, logit link)', 'odds ratios', adj, a),
    logit2: () => fm(x, e, 'a logistic model (binomial, logit link)', 'odds ratios', adj, a),
    ordinal3: () => fm(x, e, 'a proportional-odds (cumulative logit) model', 'cumulative odds ratios', adj, a),
    ordinal2: () => fm(x, e, 'a proportional-odds (cumulative logit) model', 'cumulative odds ratios', adj, a),
    nbthreeway: () => nbm(x),
    coxinteraction: () => `Age at death was analysed with a Cox proportional-hazards model with ${lc(x.vars[1])}, ${lc(x.vars[2])} and their interaction (Efron's method for ties; ${e.counts && e.counts.clusters ? `robust variance with the ${e.counts.clusters} vials as clusters` : 'model-based variance'}); the interaction is given as the ratio of hazard ratios and tested ${e.test && e.test.statistic === 't' ? 'by its t statistic' : 'by a likelihood-ratio test'}, then the hazard ratio of ${lc(x.vars[1])} within each ${lc(x.vars[2])} with ${adj} (two-sided, α = 0.05).`,
    clusteredcat: () => `${cap(x.measure)} (${(e.levels || []).join(' or ')}) was compared between ${list(x.names)} with a baseline-category multinomial logistic model with a robust variance by ${lc(x.vars[0])} (CR2, t on the Bell-McCaffrey degrees of freedom), each ${lc(x.vars[0])} given one arm; the relative risk ratio against ${e.control} is given with its 95% confidence interval${(e.effect && e.effect.contrasts || []).length > 1 ? `, and P values adjusted with ${adj}` : ''} (two-sided, α = 0.05).`,
    catslope: () => `${cap(x.measure)} (${(e.levels || []).join(' or ')}) was analysed with a baseline-category multinomial logistic model with ${lc(x.vars[0])}, ${lc(x.vars[1])} (a straight line on the log odds) and their interaction, with a robust variance by person (CR2, t on the Bell-McCaffrey degrees of freedom); the ratio per ${lc(x.vars[1])} of the relative risk ratio of each ${lc(x.vars[0])} against ${e.control} is given with its 95% confidence interval, not adjusted, and P values adjusted with ${adj} (two-sided, α = 0.05).`,
    vialfrailty: () => `Age at death was compared between ${list(x.names)} with the vial as the unit: the holder-level score t test (the mean martingale residual of each vial from a Cox model without the line, compared between the lines), with the hazard ratio and its 95% confidence interval where the test stops rejecting (two-sided, α = 0.05).`,
    nbtwoway: () => nbm(x),
    /* the crossover tests and splitsex (job dead-ends, 5 Dec 2026): the column between the unit and the period names the conditions */
    xover: () => `Both ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, in an order drawn by lot, and ${lc(x.measure)} was compared with the 2 × 2 crossover analysis: the period differences of the two orders by a two-sample t test, half their difference the effect of the condition (Hills and Armitage 1979; two-sided, α = 0.05). Carry-over was assumed absent, not tested.`,
    logxover: () => `Both ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, and ${lc(x.measure)} was compared with the 2 × 2 crossover analysis${log}: the period differences of the two orders by a two-sample t test, the ratio back-transformed (Hills and Armitage 1979; two-sided, α = 0.05). Carry-over was assumed absent, not tested.`,
    xoverrank: () => `Both ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, and ${lc(x.measure)} was compared by the Mann-Whitney test on the period differences of the two orders (Koch 1972; ${how(t)}, two-sided, α = 0.05), with half the Hodges-Lehmann shift as the effect. Carry-over was assumed absent, not tested.`,
    mainlandgart: () => `Both ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, and ${lc(x.measure)} (yes or no) was compared with the Mainland-Gart test: Fisher's exact test on the ${x.unitWord === 'person' ? 'people' : x.unitWord + 's'} whose answer changed, by order, the odds ratio the square root of the table's conditional odds ratio (two-sided, α = 0.05). Carry-over was assumed absent, not tested.`,
    crossover3: () => `The ${x.names.length} ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, in a random order, and ${lc(x.measure)} was analysed with a linear model with the ${x.unitWord}, the period and the condition (F test${corr ? ' with ' + corr : ''}), followed by each pair of conditions with ${adj || "Holm's correction"}; the 95% confidence intervals are not adjusted (two-sided, α = 0.05). Carry-over was assumed absent, not tested.`,
    crossovertime: () => `Both ${lc(x.vars[0])} conditions (${list(x.names)}) were given to each ${x.unitWord} in turn, and the ${lc(x.vars[2])} was analysed with a Cox proportional-hazards model stratified by ${x.unitWord}, with the condition and the period as terms (Efron's method for ties); the condition was tested by a likelihood-ratio test and its hazard ratio given with a profile-likelihood 95% confidence interval (two-sided, α = 0.05). Carry-over was assumed absent, not tested.`,
    splitsex: () => `Each ${lc(x.vars[0])} held both sexes and received one ${lc(x.vars[1])}. Each ${lc(x.vars[0])}'s value, the mean of its two sex means, was compared between the ${lc(x.vars[1])}s by Welch's t-test (two-sided, α = 0.05), with Hedges' g; the difference between the sexes within each ${lc(x.vars[0])} was compared between the ${lc(x.vars[1])}s by Welch's t-test, fixed in advance and reported beside it. A ${lc(x.vars[0])} holding one sex only would have been left out of both.`,
    /* the strata tests (job allow-for, 6 Dec 2026): the column between the group and the outcome is what was taken into account */
    cmh: () => `The proportions with ${lc(x.measure)} in the ${lc(x.vars[0])} groups ${list(x.names)} were compared inside each ${lc(x.vars[1])} with the Cochran-Mantel-Haenszel test without continuity correction (α = 0.05), with the Mantel-Haenszel common odds ratio and its Robins-Breslow-Greenland 95% interval.`,
    gcmh: () => `${cap(x.measure)} was compared between the ${lc(x.vars[0])} groups ${list(x.names)} inside each ${lc(x.vars[1])} with the generalised Cochran-Mantel-Haenszel test for general association (α = 0.05); each group was set against ${x.names[0]} by the Mantel-Haenszel odds ratio of each answer against the rest, with 95% intervals that are not adjusted.`,
    vanelteren: () => `${cap(x.measure)} was compared between the ${lc(x.vars[0])} groups ${list(x.names)} inside each ${lc(x.vars[1])} with van Elteren's stratified rank test (two-sided, α = 0.05), with the weighted probability of a higher value and its 95% interval.`,
    vanelteren3: () => `${cap(x.measure)} was compared between the ${lc(x.vars[0])} groups ${list(x.names)} inside each ${lc(x.vars[1])} with the stratified rank test (Cochran-Mantel-Haenszel mean scores, modified ridit scores; α = 0.05); each group was set against ${x.names[0]} by van Elteren's test, with 95% intervals that are not adjusted.`,
    icluster: () => `Deaths were known only to lie between the last check alive and the check found dead (flies still alive or lost were censored at their last check). They were analysed with a proportional-hazards model on those intervals (baseline hazard constant within bins of check times; GEE, the ${lc(x.vars[0])} as the cluster) with ${lc(x.vars[1])}, ${lc(x.vars[2])} and their interaction; the ratio of hazard ratios has a CR2 95% interval and a t test on the Bell-McCaffrey degrees of freedom (α = 0.05), followed by the hazard ratio of ${lc(x.vars[1])} within each ${lc(x.vars[2])} with Holm's correction.`,
    stratlogrank: () => `Survival (${list(x.names)}) was compared inside each ${lc(x.vars[1])} with the stratified log-rank test (α = 0.05); the hazard ratio is from a Cox proportional-hazards model stratified the same way (Efron's method for ties), with its profile-likelihood 95% interval.`,
  };
  if (!T[id]) throw new Error('no methods sentence for ' + id);
  return T[id]().replace(/\s+/g, ' ').replace(/ \./g, '.');
}

/* the models of families/factormodels.js: the factors are the columns between the unit and the outcome */
const facs = x => x.vars.slice(0, -1).map(lc);
const fm = (x, e, model, ratios, adj, a) => `${cap(x.measure)} was analysed with ${model} with ${facs(x).join(', ')} and ${facs(x).length > 2 ? 'every interaction' : 'their interaction'} (Type III likelihood-ratio tests in the sum-to-zero coding, the highest interaction first); ${ratios} of ${facs(x)[0]} are given with profile-likelihood 95% confidence intervals, not adjusted, and P values adjusted by ${adj} ${a}.`;
const nbm = x => `${cap(x.measure)} was analysed with a negative binomial model (log link, dispersion by maximum likelihood) with ${facs(x).join(', ')} and ${facs(x).length > 2 ? 'every interaction' : 'their interaction'}; rate ratios of ${facs(x)[0]} ${facs(x).length > 2 ? 'in each combination of the other factors' : 'at each level of the other factor'} are given as estimates, without intervals or Holm-adjusted P values, because the model's likelihood-ratio test finds an effect too often when there is none.`;

/* Results sentences with their numbers, for the tests whose own short sentence gives none */
export function resultsText(id, e, x, own) {
  const t = e.test || {}, d = x.decimals + 1, u = x.unit ? ' ' + x.unit : '', Out = cap(x.measure);
  const n = (e.groups || []).map(g => g.name);
  if (id === 'welch') {
    const f = e.effect, [lo, hi] = f.ci, sig = t.p < 0.05, B = n[f.of[0]], A = n[f.of[1]], dir = f.estimate > 0 ? 'higher' : 'lower';
    const Name = cap(x.answersMeasure || x.measure);
    return `${Name} ${sig ? `was ${dir} in ${B} than in ${A}` : `did not differ significantly between ${A} and ${B}`} (mean difference ${B} minus ${A}: ${fix(f.estimate, d)}${u}, 95% CI ${fix(lo, d)} to ${fix(hi, d)}; Welch's t(${t.df.toFixed(2)}) = ${fix(t.value, 2)}, ${pShow(t)}).`;
  }
  if (id === 'welchanova' || id === 'logwelchanova') {
    const pairs = e.effect.pairs, k = n.length, idx = []; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) idx.push([i, j]);
    const ratio = e.effect.kind === 'ratio', sig = t.p < 0.05;
    const rows = pairs.map((p, q) => `${n[idx[q][1]]} ${ratio ? 'over' : 'minus'} ${n[idx[q][0]]}, ${ratio ? p.estimate.toFixed(2) : fix(p.estimate, d)}${ratio ? '' : u}, Holm-adjusted ${pShow({ p: p.pHolm, shown: p.pHolmShown, belowFloor: false })}`);
    const Name = cap(x.answersMeasure || x.measure), anySig = pairs.some(p => p.pHolm < 0.05), allSig = pairs.length > 0 && pairs.every(p => p.pHolm < 0.05), np = pairs.length;
    return `${Name} ${sig ? 'differed' : 'did not differ significantly'} among the ${k} ${x.group.toLowerCase()}s (Welch's F(${t.df[0]}, ${t.df[1].toFixed(2)}) = ${t.value.toFixed(2)}, ${pShow(t)}), and ${allSig ? (np === 2 ? 'both pairs' : `all ${np} pairs`) + ' differed significantly' : anySig ? 'some pairs differed significantly' : 'no pair differed significantly'} (${ratio ? 'ratios of geometric means' : 'mean differences'}: ${rows.join('; ')}).`;
  }
  if (id === 'kruskal') {
    const sig = t.p < 0.05, k = n.length, rows = e.follow.pairs.map(p => `${n[p.a]} and ${n[p.b]}, Holm-adjusted ${pShow({ p: p.pHolm, shown: p.pHolmShown, belowFloor: false })}`), anySig = e.follow.pairs.some(p => p.pHolm < 0.05), allSig = e.follow.pairs.length > 0 && e.follow.pairs.every(p => p.pHolm < 0.05), np = e.follow.pairs.length;
    const Name = cap(x.answersMeasure || x.measure);
    return `${Name} ${sig ? 'differed' : 'did not differ significantly'} among the ${k} ${x.group.toLowerCase()}s (Kruskal-Wallis H(${t.df}) = ${t.value.toFixed(2)}, ${pShow(t)}). ${allSig ? `In Dunn's tests, ${np === 2 ? 'both pairs' : `all ${np} pairs`} differed significantly` : anySig ? "In Dunn's tests, some pairs differed significantly" : "No pair differed significantly in Dunn's tests"} (${rows.join('; ')}).`;
  }
  /* the paired t-tests: every number to the places of the table (the data's own decimals; a ratio to 2), P as the engine shows it */
  if (id === 'pairedt' || id === 'logpairedt') {
    const f = e.effect, [lo, hi] = f.ci, sig = t.p < 0.05, B = n[f.of[0]], A = n[f.of[1]], log = id === 'logpairedt', dd = log ? 2 : x.decimals, g = e.standardised;
    const up = log ? f.estimate > 1 : f.estimate > 0;
    const est = log ? `ratio ${B} over ${A}: ${fix(f.estimate, 2)}, 95% CI ${fix(lo, 2)} to ${fix(hi, 2)}` : `mean difference ${B} minus ${A}: ${fix(f.estimate, dd)}${u}, 95% CI ${fix(lo, dd)} to ${fix(hi, dd)}`;
    const size = g && Number.isFinite(g.estimate) ? ` Hedges\u2019 g for paired data was ${fix(g.estimate, 2)}${g.ci ? ` (95% CI ${fix(g.ci[0], 2)} to ${fix(g.ci[1], 2)})` : ''}.` : '';
    const Name = cap(x.answersMeasure || x.measure);
    return `${Name} ${sig ? `was ${up ? 'higher' : 'lower'} with ${B} than with ${A}` : `did not differ significantly between ${A} and ${B}`} (${est}; paired t(${t.df}) = ${fix(t.value, 2)}${log ? ' on log values' : ''}, ${pShow(t)}).${size}`;
  }
  if (id === 'fourpl' && e.effect && e.effect.reported) {
    const cu = x.concUnit ? ' ' + x.concUnit : '', [lo, hi] = e.effect.ci;
    return `${Out} fell with concentration: half of the change between the two plateaus was reached at ${Math.round(e.effect.estimate)}${cu} (EC50; 95% CI ${Math.round(lo)} to ${Math.round(hi)}${cu}; four-parameter logistic curve).`;
  }
  /* the short sentences of the report page say "did not differ" for a pair: no evidence of a difference is not evidence of none */
  let w = own;
  if ((id === 'rmanova' || id === 'logrmanova') && Array.isArray(t.df)) w += ` Repeated-measures ANOVA with the Huynh-Feldt correction: F(${t.df[0].toFixed(2)}, ${t.df[1].toFixed(2)}) = ${t.value.toFixed(2)}, ε = ${t.epsilon.toFixed(2)}, ${pShow(t)}.`;
  return w;
}

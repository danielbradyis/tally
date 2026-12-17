/* Tally session tester: Tally's analysis of the made-up dataset (plan step 5, 11 November 2026). Runs the test
   choice.js picked with Tally's own functions (stats.js), on the rounded values in the dataset. New here: one value
   per holder (C38) and the analysis of covariance (C35), built on stats.js residualSS, with a second route by the
   textbook formulas for two sides. C32 (11 November 2026): the additive model, the sides with sex or other blocks
   as further terms and no interaction, with or without the start value; the F test by stats.js residualSS and each
   coefficient by a second route written here (Gram-Schmidt). With holders, a block is a term for the holders; both
   sexes inside one holder are averaged with equal weight inside the one value per holder.
   Checked against SciPy and statsmodels in test/analyse.test.mjs.
   Differences are always the side named second in the dataset ("given") minus the side named first.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' && window.Stats) || globalThis.Stats;
  // engine wiring 2 (19 November 2026): the Mann-Whitney test (alone, on counts, on the period differences of the rank
  // crossover, and as the follow-up of Kruskal-Wallis) comes from the statistics engine only: the exact conditional
  // distribution with ties kept, two-sided twice the smaller tail (TA-G1-16, TA-G1-17); stats.js's permutation and normal approximations are no longer called here, so
  // the tester never shows two answers. x is the side named second, y the first; U counts the pairs in which x is
  // larger (ties a half). Without the engine (it has not loaded) the result is a refusal in plain words.
  function mannWhitney(x, y) {
    const E = (typeof window !== 'undefined' ? window : globalThis).TallyEngineA;
    if (!E || typeof E.mannwhitney !== 'function') return { ok: false, message: 'The Mann-Whitney test comes from the statistics engine, which has not loaded, so no result is given.' };
    let e;
    try { e = E.mannwhitney([{ name: 'first', values: y.slice() }, { name: 'second', values: x.slice() }], {}); } catch (err) { return { ok: false, message: 'The statistics engine stopped: ' + String(err && err.message) }; }
    if (!e || e.ok === false || !e.test) return { ok: false, message: 'The statistics engine refused the Mann-Whitney test: ' + String((e && e.reason) || 'no reason given').replace(/_/g, ' ') + '.' };
    return { ok: true, p: e.test.p, U1: e.test.value, method: e.test.method, how: e.test.method, engine: e };
  }
  // ids only the statistics engine computes (choice.js ENGINE_ONLY): results.js shows the engine's result
  const ENGINE_ONLY = ['vialfrailty', 'coxinteraction', 'icluster', 'clusteredcat', 'ordinal2', 'nbtwoway', 'crossovertime', 'catslope', 'mixedanova', 'fourpl'];
  const col = (d, name) => d.columns.indexOf(name);
  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const ASSUME = {
    splitsex: 'Holders independent; the holder values and the female-minus-male differences roughly bell-shaped (Welch allows a different spread on each side); holders with one sex only left out for a reason unrelated to the result; each holder counts equally, whatever its size.',
    welch: 'Independent values; each side roughly bell-shaped, or large enough; the two sides need not be equally spread.',
    mannwhitney: 'Independent values; only their order is used.',
    pairedt: 'Pairs from the same one; the differences roughly bell-shaped, or enough of them.',
    wilcoxon: 'Pairs from the same one; the differences roughly symmetric; only their ranked sizes are used.',
    welchanova: 'Independent values; each side roughly bell-shaped, or large enough; the sides need not be equally spread.',
    kruskal: 'Independent values; only their order is used.',
    twoway: 'Independent values; roughly bell-shaped within each combination, with similar spread; Type III sums of squares.',
    fisher: 'Independent individuals, each counted once.', chisq: 'Independent individuals, each counted once; expected counts reported.',
    mcnemar: 'Pairs from the same one; only those that changed carry information.',
    kaplanmeier: 'Independent individuals; still event-free at the end of follow-up counts as censored; censoring unrelated to the side.',
    ancova: 'Independent values; the end value depends on the start in a straight line with the same slope on each side; roughly bell-shaped, equally spread residuals; the start taken before anything was given.',
    twowayBySex: 'Independent values; roughly bell-shaped within each combination; each sex has its own spread, the same on both sides; the effect of a side is the mean of its effect in each sex (each sex weighted equally).',
    additive: 'Independent values; the effect of what was given is the same at every level of what is allowed for (no interaction, and this is not tested); roughly bell-shaped, equally spread residuals.',
    twowayStartBySex: ' Within each sex, the end value depends on the start in a straight line with the same slope on both sides; each sex has a slope of its own; the start taken before anything was given.',
    twowayStart: ' The end value depends on the start in a straight line with the same slope in every combination; the start taken before anything was given; every effect is read at the average start value.',
    cmh: 'Independent individuals, each counted once; the odds ratio between the sides is the same in every stratum (not tested); large-sample chi-square over all strata together, not within each.',
    gcmh: 'Independent individuals, each counted once; the strata are fixed by the design; large-sample chi-square over all strata together.',
    vanelteren: 'Independent values; only their order inside each stratum is used; the shift between the sides is in the same direction in every stratum (not tested); large-sample chi-square.',
    stratlogrank: 'Independent individuals; still event-free at the end counts as censored; censoring unrelated to the side; each stratum has its own pattern of events over time; the difference between the sides is in the same direction in every stratum (not tested).',
    nbreg: 'Independent individuals; each count from a process whose rate is the same per unit of exposure within a side and stratum; variance mu + alpha mu squared (negative binomial); the rate ratio is the same at every level of what is allowed for (not tested).',
    crossover3: 'Every one had every condition once; no carry-over from one period to the next; the readings roughly bell-shaped around the model, equally spread.',
    friedman: 'Every one had every condition; only the order of each one\'s readings is used; the periods are not allowed for (the order was drawn by lot and balanced).',
    cochranq: 'Every one had every condition; a yes or no each time; the periods are not allowed for (the order was drawn by lot and balanced).',
    additiveStart: ' The end value depends on the start in a straight line with the same slope everywhere; the start taken before anything was given.',
    xover: 'Each one had both, in an order drawn at random; no carry-over (the effect of what came first is gone before the second reading: assumed, not tested); the period differences roughly bell-shaped with the same spread in both orders.',
    xoverrank: 'Each one had both, in an order drawn at random; no carry-over (assumed, not tested); only the order of the period differences is used.',
    mainlandgart: 'Each one had both, in an order drawn at random; no carry-over (assumed, not tested); only the ones whose answer changed carry information.',
  };
  // Job J (11 November 2026): a log test is the same test on the natural logs of the values.
  const BASE = { logwelch: 'welch', logwelchanova: 'welchanova', logtwoway: 'twoway', logxover: 'xover', logpairedt: 'pairedt' };
  /* Job J: the readings as the test needs them, before anything else (choices by two independent subagents,
     pipeline/tally-v1/QUESTIONS.md). (1) Repeats at one go ("<name> r1" ...): the mean of the valid ones within each
     subject, the geometric mean when ch.log; fewer valid than ch.reps.min and the reading is missing. (2) Readings over
     time (d.times): one rate per subject, the least-squares slope of the (log) readings on time; fewer than 2
     readings and the rate is missing. (3) ch.log: every reading becomes its natural log. A subject with a missing value
     the test needs is left out, and counted. Returns { ok, d, lines } or { ok: false, message }. */
  function prepare(d, sides, ch) {
    const lines = [], lg = !!ch.log;
    let cols = d.columns.slice(), rows = d.rows.map(r => r.slice());
    if (ch.reps) {
      const groups = new Map(); cols.forEach((c, i) => { const m = /^(.*) r(\d+)$/.exec(c); if (m) { if (!groups.has(m[1])) groups.set(m[1], []); groups.get(m[1]).push(i); } });
      if (!groups.size) return { ok: false, message: 'Repeat readings were expected (columns ending r1, r2, ...), but the dataset has none.' };
      const keep = cols.map((c, i) => ![...groups.values()].some(ix => ix.includes(i) && ix[0] !== i));
      let failed = 0, total = 0;
      rows = rows.map(r => {
        const out = r.slice();
        for (const [, ix] of groups) {
          const v = ix.map(i => r[i]).filter(x => x !== '' && x != null).map(Number);
          total++; if (v.length < ch.reps.min) failed++;
          out[ix[0]] = v.length < ch.reps.min ? null : lg ? Math.exp(S.mean(v.map(Math.log))) : S.mean(v);
        }
        return out.filter((x, i) => keep[i]);
      });
      cols = cols.map(c => { const m = /^(.*) r1$/.exec(c); return m && groups.has(m[1]) ? m[1] : c; }).filter((c, i) => keep[i]);
      lines.push([`repeat readings at one go: the ${lg ? 'geometric mean' : 'mean'} of the valid ones within each subject, at least ${ch.reps.min} of ${ch.reps.n} needed; readings without enough`, [failed, total]]);
    }
    let bad = false;
    if (ch.slope) {
      // a blank time label is a fault in the set-up, never time 0: refused (guard 3; QUESTIONS.md)
      const tnum = t => (t == null || String(t).trim() === '' ? NaN : Number(t));
      const ts = (d.times || []).map(x => ({ i: cols.indexOf(x.col), t: tnum(x.t), col: x.col })).filter(x => x.i >= 0);
      const badT = ts.find(x => !Number.isFinite(x.t));
      if (badT) return { ok: false, message: `The readings in ${badT.col} have no time (or one that is not a number), so no rate can be worked out. Give that column its time.` };
      if (ts.length < 2) return { ok: false, message: 'One rate per subject needs readings at two or more times, and the dataset has fewer.' };
      const first = ts[0].i;
      rows = rows.map(r => {
        const pts = ts.filter(x => r[x.i] != null && r[x.i] !== '').map(x => ({ t: x.t, y: lg ? Math.log(Number(r[x.i])) : Number(r[x.i]) }));
        if (lg && pts.some(p => !Number.isFinite(p.y))) bad = true;
        let b = null;
        if (pts.length >= 2) { const mt = S.mean(pts.map(p => p.t)), my = S.mean(pts.map(p => p.y)); let sxy = 0, sxx = 0; pts.forEach(p => { sxy += (p.t - mt) * (p.y - my); sxx += (p.t - mt) ** 2; }); b = sxx > 0 ? sxy / sxx : null; }
        const out = r.slice(); out[first] = b; return out.filter((x, i) => i === first || !ts.some(q => q.i === i));
      });
      if (bad) return { ok: false, message: 'A value of zero or below cannot go on the log scale; the plan said this measure is always above zero, so the value needs checking.' };
      cols = cols.map((c, i) => (i === first ? 'value' : c)).filter((c, i) => i === first || !ts.some(q => q.i === i));
      lines.push([`one rate per subject: the least-squares slope of its ${lg ? 'natural-log ' : ''}readings on time, at times`, ts.map(x => x.t)]);
    } else if (lg) {
      // a crossover (two conditions, three or more in turn, or with holders): every condition's column
      const crossCols = cols.includes('first') || cols.includes('order');
      const vc = (crossCols ? sides : ['value', 'start', 'end']).map(c => cols.indexOf(c)).filter(i => i >= 0);
      for (const r of rows) for (const i of vc) { if (r[i] == null || r[i] === '') continue; const v = Number(r[i]); if (!(v > 0)) return { ok: false, message: 'A value of zero or below cannot go on the log scale; the plan said this measure is always above zero, so the value needs checking.' }; r[i] = Math.log(v); }
      lines.push(['scale', 'natural log of each value; a difference of logs, turned back (exp), is a ratio']);
    }
    // a subject without a value the test needs is left out
    const need = ((cols.includes('first') || cols.includes('order')) ? sides : ch.slope ? ['value'] : ch.start ? ['start', 'end'] : ['value']).map(c => cols.indexOf(c)).filter(i => i >= 0);
    const before = rows.length; rows = rows.filter(r => need.every(i => r[i] != null && r[i] !== '' && Number.isFinite(Number(r[i]))));
    if (ch.reps || ch.slope || before > rows.length) lines.push(['subjects left out for want of a value', before - rows.length]);
    return { ok: true, d: Object.assign({}, d, { columns: cols, rows }), lines };
  }
  // ratio lines for a difference on the log scale
  const ratio = (L, label, diff, ci) => { L(label, Math.exp(diff)); if (ci) L('95% interval of the ratio', ci.map(Math.exp)); };
  /* A yes or no answer as a share counts it (guard 3, 19 November 2026; QUESTIONS.md). The same reading as results.js's
     yn (tester guard 2), which this file cannot reach when the engine is not loaded: yes is 1 and no is 0 (also 1/0,
     true/false); a blank is missing (NaN), never "no", left out and counted by the caller; any other value stops the
     analysis, since guessing what it meant would change the numbers silently. */
  const YES = ['yes', 1, true, '1'], NO = ['no', 0, false, '0'];
  const isBlank = v => v == null || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
  const yn = v => {
    if (isBlank(v)) return NaN;
    if (YES.includes(v)) return 1;
    if (NO.includes(v)) return 0;
    throw new Error(`An answer of "${String(v).slice(0, 40)}" is neither yes nor no, so the share of yes cannot be worked out. Correct it to yes or no, or leave it blank to leave it out.`);
  };
  /* Guard 7 (19 November 2026): a measured value, one per subject, under each condition, read with guard 3's rule: a
     blank is missing (NaN), never 0; any other value that is not a number stops the analysis, naming it. completeRows
     keeps the subjects with a value under every condition and counts the ones left out. */
  const num = v => {
    if (isBlank(v)) return NaN;
    const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim()) : NaN;
    if (!Number.isFinite(x)) throw new Error(`A value of "${String(v).slice(0, 40)}" is not a number, so it cannot be used. Correct it, or leave it blank to leave that one out.`);
    return x;
  };
  const completeRows = M => { const V = M.map(rw => rw.map(num)), keep = V.map(rw => !rw.some(Number.isNaN)); return { m: V.filter((_, i) => keep[i]), keep, left: keep.filter(k => !k).length }; };
  const leftLine = (L, n) => { if (n) L('individuals left out for want of a value (blank under a condition)', n); };
  // the counts of blank answers left out of the holders' shares, as result lines
  const blankLines = (L, b) => { if (!b || !b.answers) return; L('answers left out for want of an answer (blank)', b.answers); if (b.holders) L('holders left out (no answer to count)', b.holders); if (Number.isFinite(b.fewest)) L('fewest answers behind one holder\'s share', b.fewest); };
  // The values the test uses, side by side: one per subject, or one per holder (C38).
  function units(d, sides, ch, f2) {
    const si = col(d, 'side'), hi = col(d, ch.unitCol || 'holder'), vi = col(d, ch.valueCol || (ch.start ? 'end' : 'value')), st = col(d, 'start');
    // a time until an event with shared holders (ch.valueCol 'event'): the share with the event by the end (1 or 0, as yn reads it)
    const val = r => ch.summary === 'share' ? yn(r[vi]) : r[vi];
    const bc = (ch.blocks || []).filter(b => !b.covariate).map(b => [b.col, col(d, b.col)]), cc = (ch.blocks || []).filter(b => b.covariate).map(b => [b.col, col(d, b.col)]);
    if (!ch.summary) return sides.map(s => d.rows.filter(r => r[si] === s).map(r => ({ y: val(r), x: st >= 0 ? r[st] : null, row: r, b: Object.fromEntries(bc.map(([c, i]) => [c, i >= 0 ? r[i] : null])), c: Object.fromEntries(cc.map(([c, i]) => [c, i >= 0 && r[i] !== '' && r[i] != null ? Number(r[i]) : NaN])) })));
    const f = ch.summary === 'median' ? median : S.mean, sx = ch.sexWithin ? col(d, 'sex') : -1;
    // C32 inside C38: one value for each sex in the holder, then their plain mean (both sexes count equally).
    const bySex = (rs, get) => { const lv = [...new Set(rs.map(r => r[sx]))]; return { v: S.mean(lv.map(l => f(rs.filter(r => r[sx] === l).map(get)))), sexes: lv.length }; };
    const blank = { answers: 0, holders: 0, fewest: Infinity }, sh = ch.summary === 'share';
    const U = sides.map(s => {
      const hs = [...new Set(d.rows.filter(r => r[si] === s).map(r => r[hi]))];
      // the second thing of a two-way design is carried per holder; a holder holding both levels is refused in run()
      const fi = f2 ? col(d, f2) : -1;
      return hs.map(h => {
        const all = d.rows.filter(r => r[hi] === h), rs = sh ? all.filter(r => !Number.isNaN(val(r))) : all;
        if (sh) { blank.answers += all.length - rs.length; if (!rs.length) { blank.holders++; return null; } blank.fewest = Math.min(blank.fewest, rs.length); }
        const lv = fi >= 0 ? [...new Set(rs.map(r => r[fi]))] : [];
        const b = {}; let split = null;
        for (const [c, i] of bc) { const l = [...new Set(rs.map(r => (i >= 0 ? r[i] : null)))]; if (l.length > 1) split = c; b[c] = l[0]; }
        const ys = sx >= 0 ? bySex(rs, val) : { v: f(rs.map(val)), sexes: 0 }, xs = st < 0 ? null : sx >= 0 ? bySex(rs, r => r[st]).v : S.mean(rs.map(r => r[st]));
        // a covariate recorded for each one (job L): the holder's mean of it is the holder's value
        const cval = r => (r == null || r === '' ? NaN : Number(r)), c = Object.fromEntries(cc.map(([cn, i]) => [cn, i < 0 ? NaN : sx >= 0 ? bySex(rs, r => cval(r[i])).v : S.mean(rs.map(r => cval(r[i])))]));
        return { y: ys.v, x: xs, holder: h, n: rs.length, lv: lv.length === 1 ? lv[0] : null, mixed: lv.length > 1, row: rs[0], b, c, split, sexes: ys.sexes };
      }).filter(Boolean);
    });
    return Object.assign(U, { blank });
  }
  // Job N: the stratum of a unit, from the columns of what is allowed for (ch.blocks), in the units or the rows.
  const T = () => (typeof window !== 'undefined' && window.TrialStrata) || globalThis.TrialStrata;
  const ALLOWED = ch => (ch.blocks || []).map(b => b.col);
  function strataOf(keys) { const m = new Map(); keys.forEach((k, i) => { if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; }
  // The analysis for job N's ids; null when ch.id is none of them.
  function runN(d, sides, ch, L, fail, by, r) {
    const si = col(d, 'side'), cols = ALLOWED(ch), ix = cols.map(c => col(d, c));
    if (['cmh', 'gcmh', 'stratlogrank', 'nbreg'].includes(ch.id) && ix.some(i => i < 0)) return fail('A column of what is allowed for is missing from the data: ' + cols.filter((c, j) => ix[j] < 0).join(', ') + '.');
    const keyR = r => ix.map(i => r[i]).join(' | ');
    if (ch.id === 'vanelteren' || ch.id === 'vanelteren3') {
      const U = units(d, sides, ch); blankLines(L, U.blank);
      const all = U.flatMap((g, i) => g.map(o => ({ i, y: o.y, k: cols.map(c => o.b[c]).join(' | ') })));
      if (ch.summary && ch.sexWithin && U.some(g => g.some(o => o.sexes !== 2))) return fail('Sex was to be averaged inside each holder, but some holders hold one sex only, so their one value cannot be put on the same footing as the others. That needs a model with the holder as a random term, which the tester does not run.');
      if (ch.summary && U.some(g => g.some(o => o.split))) return fail(`More than one level of ${U.flat().find(o => o.split).split} is found within one holder, so it cannot be a stratum of holders: that needs a split-plot model (coverage row 34), which the tester does not run.`);
      const tables = [...strataOf(all.map(o => o.k)).values()].map(js => { const vs = [...new Set(js.map(j => all[j].y))].sort((a, b) => a - b); return sides.map((_, i) => vs.map(v => js.filter(j => all[j].i === i && all[j].y === v).length)); });
      const m = T().gcmh(tables, 'meanscore'); if (!m.ok) return fail(m.message);
      if (ch.summary) L(`one value per holder (${ch.sexWithin ? `the ${ch.summary} of each sex in the holder, then the plain mean of the two` : ch.summary}), number of holders by side`, by(U.map(g => g.length)));
      L('n by side', by(U.map(g => g.length))); L('median by side', by(U.map(g => median(g.map(o => o.y)))));
      L(`strata used (combinations of ${cols.join(', ')}) out of found`, [m.strata, tables.length]);
      L(`chi-square (CMH mean scores, modified ridit scores${sides.length === 2 ? ": van Elteren's test" : ''})`, m.Q); L('df', m.df); L('p', m.p); return r;
    }
    if (ch.id === 'gcmh' && ch.inTurn) {
      // tester wiring 4a: a category under three or more conditions in turn; each one is a stratum (conditions as rows,
      // categories as columns, one count in each row); one seen under fewer than 2 conditions adds nothing
      const cs = sides.map(s => col(d, s)), outs = [...new Set(d.rows.flatMap(q => cs.map(c => q[c])).filter(v => v != null && v !== ''))].sort();
      if (cs.some(c => c < 0)) return fail('A column of a condition given in turn is missing from the data.');
      const tables = d.rows.map(q => cs.map(c => outs.map(o => (q[c] === o ? 1 : 0))));
      L('table, all ones together (rows: ' + sides.join(', ') + '; columns: ' + outs.join(', ') + ')', cs.map(c => outs.map(o => d.rows.filter(q => q[c] === o).length)));
      const m = T().gcmh(tables, 'general'); if (!m.ok) return fail(m.message);
      L('strata used (each one a stratum)', m.strata); L('chi-square (generalised Cochran-Mantel-Haenszel, general association)', m.Q); L('df', m.df); L('p', m.p); return r;
    }
    if (ch.id === 'cmh' || ch.id === 'gcmh') {
      const vi = col(d, 'value'), outs = ch.id === 'cmh' ? ['yes', 'no'] : [...new Set(d.rows.map(q => q[vi]))].sort(), order = ch.id === 'cmh' ? [sides[1], sides[0]] : sides;
      const groups = strataOf(d.rows.map(keyR)), tables = [...groups.values()].map(js => order.map(s => outs.map(o => js.filter(j => d.rows[j][si] === s && d.rows[j][vi] === o).length)));
      L('table, all strata together (rows: ' + order.join(', ') + '; columns: ' + outs.join(', ') + ')', order.map(s => outs.map(o => d.rows.filter(q => q[si] === s && q[vi] === o).length)));
      L(`table by stratum (${cols.join(', ')}), same rows and columns`, Object.fromEntries([...groups.keys()].map((k, i) => [k, tables[i]])));
      if (ch.id === 'cmh') {
        const m = T().cmh2(tables); if (!m.ok) return fail(m.message);
        L(`share with a yes, ${sides[1]} and ${sides[0]}`, order.map(s => { const rs = d.rows.filter(q => q[si] === s); return rs.filter(q => q[vi] === 'yes').length / rs.length; }));
        L(`common odds ratio, ${sides[1]} to ${sides[0]} (Mantel-Haenszel)`, m.or); L('95% interval (Robins-Breslow-Greenland)', m.ci);
        L('strata used', m.strata); L('chi-square (Cochran-Mantel-Haenszel, no continuity correction)', m.chi2); L('df', m.df); L('p', m.p); return r;
      }
      const m = T().gcmh(tables, 'general'); if (!m.ok) return fail(m.message);
      L('strata used', m.strata); L('chi-square (generalised Cochran-Mantel-Haenszel, general association)', m.Q); L('df', m.df); L('p', m.p); return r;
    }
    if (ch.id === 'stratlogrank') {
      const ti = col(d, 'time'), ei = col(d, 'event'), groups = strataOf(d.rows.map(keyR));
      // a blank time is missing, never 0: refused, as the unstratified log-rank does (guard 3; QUESTIONS.md)
      if (d.rows.some(q => isBlank(q[ti]) || !(Number(q[ti]) >= 0))) return fail('Times must be numbers of zero or more, and some are blank or not numbers. Fill them in, or leave those individuals out and say so.');
      const strata = [...groups.values()].map(js => sides.map(s => { const rs = js.map(j => d.rows[j]).filter(q => q[si] === s); return { times: rs.map(q => q[ti]), events: rs.map(q => q[ei]) }; }));
      const m = T().stratLogRank(strata); if (!m.ok) return fail(m.message);
      L('events by side', by(sides.map(s => d.rows.filter(q => q[si] === s && q[ei]).length))); L('n by side', by(sides.map(s => d.rows.filter(q => q[si] === s).length)));
      L('expected events by side, summed over the strata', by(m.expected)); L(`strata (combinations of ${cols.join(', ')})`, groups.size);
      L('stratified log-rank chi-square', m.chi2); L('df', m.df); L('p', m.p); return r;
    }
    if (ch.id === 'nbreg') {
      const vi = col(d, 'value'), xi = col(d, 'exposure');
      if (xi < 0) return fail('The data have no exposure column.');
      const rows = d.rows.map(q => ({ y: q[vi], exposure: q[xi], side: sides.indexOf(q[si]), b: Object.fromEntries(cols.map((c, j) => [c, q[ix[j]]])) })).filter(o => o.side >= 0);
      const m = T().nbCompare(rows, sides.length, cols); if (!m.ok) return fail(m.message);
      const tot = i => rows.filter(o => o.side === i);
      L('n by side', by(sides.map((_, i) => tot(i).length))); L('total count by side', by(sides.map((_, i) => tot(i).reduce((a, o) => a + o.y, 0)))); L('total exposure by side', by(sides.map((_, i) => tot(i).reduce((a, o) => a + o.exposure, 0))));
      if (cols.length) L('terms allowed for (not tested)', m.terms);
      L(m.poisson ? 'alpha (extra spread): at zero, so the model is Poisson' : 'alpha (extra spread, variance mu + alpha mu squared)', m.alpha);
      sides.slice(1).forEach((s, i) => { L(`rate ratio, ${s} to ${sides[0]}${cols.length ? ', allowing for ' + cols.join(', ') : ''}`, m.ratios[i].rr); L('95% interval (Wald, log scale)', m.ratios[i].ci); });
      L('likelihood-ratio chi-square for side', m.lr); L('df', m.df); L('p', m.p); return r;
    }
    return null;
  }
  // Paired designs (crossovers): one row per individual, a column for each condition. With holders (job N, gap 6):
  // one value per holder under each condition (mean, median or share), then the paired test on the holders.
  function pairedValues(d, sides, ch) {
    const cs = sides.map(s => col(d, s));
    if (!ch.summary) return { m: d.rows.map(q => cs.map(c => q[c])), holders: 0 };
    const hi = col(d, 'holder'), hs = [...new Set(d.rows.map(q => q[hi]))], f = ch.summary === 'median' ? median : S.mean;
    const sh = ch.summary === 'share', val = v => sh ? yn(v) : v, blank = { answers: 0, holders: 0 };
    // a share (guard 3): a blank answer is left out of its condition's share; a holder with no answer under a condition is left out of the pairs
    const m = hs.map(h => {
      const rs = d.rows.filter(q => q[hi] === h);
      const row = cs.map(c => { const v = rs.map(q => val(q[c])), ok = sh ? v.filter(x => !Number.isNaN(x)) : v; blank.answers += v.length - ok.length; return ok.length ? f(ok) : NaN; });
      if (sh && row.some(Number.isNaN)) { blank.holders++; return null; }
      return row;
    }).filter(Boolean);
    return { m, holders: m.length, blank };
  }
  // Tester wiring 4a: three or more conditions in turn, one row per one (or, with ch.summary, per holder: the mean or the
  // share with a yes of its ones under each condition; the holder follows one order). Rows whose order is not a full
  // ordering of the sides are left out. Returns [{ id, order: [condition index by period], y: [value by condition] }].
  function turnRows(d, sides, ch) {
    const oi = col(d, 'order'), cs = sides.map(s => col(d, s)), hi = col(d, 'holder');
    const full = o => o.length === sides.length && o.every(k => k >= 0) && new Set(o).size === sides.length;
    const rows = d.rows.map((q, i) => ({ id: ch.summary ? q[hi] : i, order: String(q[oi]).split(', ').map(x => sides.indexOf(x)), q })).filter(o => full(o.order));
    if (!ch.summary) return rows.map(o => ({ id: o.id, order: o.order, y: cs.map(c => o.q[c]) }));
    const sh = ch.summary === 'share', val = v => (sh ? yn(v) : v), out = new Map(), blank = { answers: 0, holders: 0 };
    rows.forEach(o => { if (!out.has(o.id)) out.set(o.id, { id: o.id, order: o.order, qs: [] }); const h = out.get(o.id); if (h.order.join() === o.order.join()) h.qs.push(o.q); });
    // a share (guard 3): a blank answer is left out of its condition's share; a holder with no answer under a condition is left out
    const U = [...out.values()].map(h => {
      const y = cs.map(c => { const v = h.qs.map(q => val(q[c])), ok = sh ? v.filter(x => !Number.isNaN(x)) : v; blank.answers += v.length - ok.length; return ok.length ? S.mean(ok) : NaN; });
      if (sh && y.some(Number.isNaN)) { blank.holders++; return null; }
      return { id: h.id, order: h.order, y };
    }).filter(Boolean);
    return Object.assign(U, { blank });
  }
  // ANCOVA: y on side and x. F for side from residualSS; for two sides the adjusted difference by the formulas.
  function ancova(groups) {
    const k = groups.length, all = groups.flatMap((g, i) => g.map(o => ({ i, x: o.x, y: o.y }))), N = all.length;
    if (groups.some(g => g.length < 2) || N < k + 2) return { ok: false, message: 'Too few values for the analysis of covariance.' };
    const Xf = all.map(o => [1, ...Array.from({ length: k - 1 }, (_, j) => (o.i === j + 1 ? 1 : 0)), o.x]), Xr = all.map(o => [1, o.x]), y = all.map(o => o.y);
    const ssf = S.residualSS(Xf, y), ssr = S.residualSS(Xr, y);
    if (ssf === null || ssr === null || !(ssf > 0)) return { ok: false, message: 'The analysis of covariance cannot be fitted to these values.' };
    const df2 = N - k - 1, df1 = k - 1, F = ((ssr - ssf) / df1) / (ssf / df2);
    const out = { ok: true, F, df1, df2, p: S.fSf(F, df1, df2), mse: ssf / df2 };
    let sxy = 0, sxx = 0;
    const mx = groups.map(g => S.mean(g.map(o => o.x))), my = groups.map(g => S.mean(g.map(o => o.y)));
    groups.forEach((g, i) => g.forEach(o => { sxy += (o.x - mx[i]) * (o.y - my[i]); sxx += (o.x - mx[i]) ** 2; }));
    out.slope = sxx > 0 ? sxy / sxx : NaN;
    out.adjusted = my.map((m, i) => m - out.slope * (mx[i] - S.mean(all.map(o => o.x))));
    if (k === 2) {
      const diff = (my[1] - my[0]) - out.slope * (mx[1] - mx[0]);
      const se = Math.sqrt(out.mse * (1 / groups[0].length + 1 / groups[1].length + (mx[1] - mx[0]) ** 2 / sxx));
      const tc = S.tInv(0.975, df2);
      Object.assign(out, { diff, se, t: diff / se, df: df2, ci: [diff - tc * se, diff + tc * se] });
    }
    return out;
  }
  /* C32, the additive model: y on the sides, each block as a further term, the start value when there is one, and
     no interaction. groups: the units of each side, { y, x, b: { column: level } }; cols: the block columns.
     The F test for the sides compares the residual sums of squares with and without them (stats.js residualSS).
     The coefficients and their standard errors come by a second route written here: Q and R by Gram-Schmidt, then
     back-substitution (leastSquares). For two sides, t squared from this route equals the F from residualSS. */
  const dot = (a, b) => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * b[i]; return t; };
  // cols: the columns of X. Returns every coefficient and the diagonal of the inverse of X'X, or null when a column
  // adds nothing to the ones before it. Q and R by Gram-Schmidt (each column cleared twice), then back-substitution.
  /* tester crossover3-gg: the Greenhouse-Geisser epsilon for crossover3. The residuals of the model with the
     individual, the period and the condition, laid out one row an individual and one column a condition; S their
     cross-products over nu = df2 / (k - 1); with C = I - J / k (double centring, equivalent to any orthonormal set of
     k - 1 contrasts), epsilon = tr(CSC)^2 / ((k - 1) tr((CSC)^2)), kept within [1 / (k - 1), 1]. */
  function ggEpsilon(rows, k, df2) {
    const ids = [...new Set(rows.map(r => r.id))], per = [...new Set(rows.map(r => r.period))].sort((a, b) => a - b);
    const dz = (v, lv) => lv.slice(1).map(l => (v === l ? 1 : 0));
    const X = rows.map(r => [1, ...dz(r.id, ids), ...dz(r.period, per), ...Array.from({ length: k - 1 }, (_, j) => (r.cond === j + 1 ? 1 : 0))]), y = rows.map(r => r.y);
    const ls = leastSquares(X[0].map((_, q) => X.map(r => r[q])), y);
    if (!ls) return { ok: false, message: 'The model cannot be fitted: the condition cannot be told apart from the individual and the period in these data.' };
    const E = new Map(ids.map(id => [id, new Array(k).fill(0)])), nu = df2 / (k - 1);
    rows.forEach((r, i) => { E.get(r.id)[r.cond] = y[i] - dot(X[i], ls.beta); });
    const Sm = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => [...E.values()].reduce((t, e) => t + e[a] * e[b], 0) / nu));
    const rm = Sm.map(r => S.mean(r)), gm = S.mean(rm), Cs = Sm.map((r, a) => r.map((v, b) => v - rm[a] - rm[b] + gm));
    const tc = Cs.reduce((t, r, a) => t + r[a], 0), tc2 = Cs.reduce((t, r) => t + r.reduce((u, v) => u + v * v, 0), 0);
    if (!Number.isFinite(tc) || !Number.isFinite(tc2)) return { ok: false, message: 'The readings are outside what this model handles, so no result is given.' };
    return { ok: true, eps: tc2 > 0 ? Math.min(1, Math.max(1 / (k - 1), tc * tc / ((k - 1) * tc2))) : 1 };
  }
  function leastSquares(cols, y) {
    const p = cols.length, Q = [], R = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) {
      const q = cols[j].slice(), n0 = Math.sqrt(dot(q, q));
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < j; i++) { const t = dot(Q[i], q); R[i][j] += t; for (let r = 0; r < q.length; r++) q[r] -= t * Q[i][r]; }
      const nn = Math.sqrt(dot(q, q));
      if (!(nn > 1e-9 * Math.max(n0, 1e-300))) return null;
      R[j][j] = nn; Q.push(q.map(t => t / nn));
    }
    const back = b => { const x = new Array(p).fill(0); for (let i = p - 1; i >= 0; i--) { let v = b[i]; for (let c = i + 1; c < p; c++) v -= R[i][c] * x[c]; x[i] = v / R[i][i]; } return x; };
    const beta = back(Q.map(q => dot(q, y)));
    // column c of the inverse of R, by back-substitution on the unit vector; the diagonal of (X'X)^-1 is the sum of squares of each row of R^-1
    const inv = Array.from({ length: p }, (_, c) => back(Array.from({ length: p }, (_, i) => (i === c ? 1 : 0))));
    const diag = Array.from({ length: p }, (_, i) => inv.reduce((a, colc) => a + colc[i] * colc[i], 0));
    // the whole of (X'X)^-1, element (i, j): covOf for the contrasts of job L, cov for the follow-up comparisons
    const covOf = (i, j) => inv.reduce((a, colc) => a + colc[i] * colc[j], 0), cov = covOf;
    return { beta, diag, covOf, cov };
  }
  // covs: the covariates (job L), each a straight-line term, centred on its mean; kept only while at least
  // COV_MIN_DF degrees of freedom are left for the spread (two independent subagents, pipeline/tally-v1/QUESTIONS.md)
  const COV_MIN_DF = 5;
  function additive(groups, cols, withStart, covs) {
    const k = groups.length, all = groups.flatMap((g, i) => g.map(o => ({ i, x: o.x, y: o.y, b: o.b || {}, c: o.c || {} }))), N = all.length;
    const terms = (cols || []).map(c => ({ col: c, levels: [...new Set(all.map(o => o.b[c]))].sort() }));
    const used = terms.filter(t => t.levels.length > 1), unused = terms.filter(t => t.levels.length < 2).map(t => t.col);
    let cv = (covs || []).filter(c => all.every(o => Number.isFinite(o.c[c])));
    const pBase = 1 + used.reduce((a, t) => a + t.levels.length - 1, 0) + (withStart ? 1 : 0) + (k - 1);
    const covDropped = cv.length && N - pBase - cv.length < COV_MIN_DF ? cv : [];
    if (covDropped.length) cv = [];
    const cm = Object.fromEntries(cv.map(c => [c, S.mean(all.map(o => o.c[c]))]));
    const zrow = o => [1, ...used.flatMap(t => t.levels.slice(1).map(l => (o.b[t.col] === l ? 1 : 0))), ...(withStart ? [o.x] : []), ...cv.map(c => o.c[c] - cm[c])];
    const drow = o => Array.from({ length: k - 1 }, (_, j) => (o.i === j + 1 ? 1 : 0));
    const Z = all.map(zrow), X = all.map(o => [...zrow(o), ...drow(o)]), y = all.map(o => o.y), p = X[0].length, df2 = N - p, df1 = k - 1;
    if (groups.some(g => g.length < 2) || df2 < 1) return { ok: false, message: `Too few independent values for the additive model: ${N} values and ${p} terms leave nothing to measure the spread with.` };
    const ssf = S.residualSS(X, y), ssr = S.residualSS(Z, y);
    if (ssf === null || ssr === null) return { ok: false, message: 'The additive model cannot be fitted: what is allowed for cannot be told apart from the sides, or from each other, in these data.' };
    if (!(ssf > 0)) return { ok: false, message: 'The additive model fits these values exactly, so there is no spread to test against.' };
    const mse = ssf / df2, F = ((ssr - ssf) / df1) / mse, tc = S.tInv(0.975, df2);
    const ls = leastSquares(X[0].map((_, j) => X.map(r => r[j])), y);
    if (!ls) return { ok: false, message: 'The additive model cannot be fitted: what is allowed for cannot be told apart from the sides in these data.' };
    const est = j => { const b = ls.beta[j], se = Math.sqrt(mse * ls.diag[j]); return { diff: b, se, t: b / se, ci: [b - tc * se, b + tc * se] }; };
    const diffs = Array.from({ length: k - 1 }, (_, j) => est(p - (k - 1) + j));
    const out = { ok: true, F, df1, df2, p: S.fSf(F, df1, df2), mse, diffs, unused, terms: p, covDropped, covs: cv };
    // every difference between two sides inside the model: side j minus side i (i = 0 is the first side)
    const at0 = p - (k - 1), coef = i => (i ? ls.beta[at0 + i - 1] : 0);
    out.contrast = (i, j) => { const ci = i ? at0 + i - 1 : -1, cj = at0 + j - 1, v = ls.cov(cj, cj) + (ci >= 0 ? ls.cov(ci, ci) - 2 * ls.cov(ci, cj) : 0), se = Math.sqrt(mse * v), d = coef(j) - coef(i), t = d / se;
      return { diff: d, se, t, df: df2, p: S.tTwoSided(Math.abs(t), df2), ci: [d - tc * se, d + tc * se] }; };
    if (withStart) out.slope = est(p - (k - 1) - 1 - cv.length).diff;
    out.covSlopes = cv.map((c, i) => ({ col: c, slope: est(p - (k - 1) - cv.length + i).diff }));
    // the size of what is allowed for, for a term with two levels (given so that the model can be checked; never tested)
    let at = 1;
    out.allowed = used.map(t => { const e = t.levels.length === 2 ? est(at) : null; at += t.levels.length - 1; return { col: t.col, levels: t.levels, diff: e ? e.diff : null }; });
    return out;
  }
  /* Follow-up comparisons with three or more sides (audit item 5; choice-map.md, "Three or more sides").
     ch.follow: 'control' (each side against the first, which is the one without what is given) or 'pairs' (every
     pair). The family is corrected as Tally's own analyse() does (wizard.js 875 to 900; Statistics policy 4.4):
       numbers, each against the control   Welch t for each, Holm across them; the 95% intervals are not adjusted
       numbers, every pair                  Games-Howell (its intervals and p values are simultaneous)
       scores and counts (ranks)            Mann-Whitney for each, Holm
       yes or no, categories                Fisher's exact test (yes or no) or chi-square (categories) for each, Holm
       times                                log-rank for each, Holm
       the additive model and ANCOVA        the difference inside the model (t on the residual df), Holm
     The overall test stays in its line "p" and is never a gate (both reviewers, 11 November 2026). Returns
     { how, comps: [{ i, j, p, adj, diff }], minAdj }, and adds numbered lines. */
  function followUps(L, sides, ch, how, data) {
    const k = sides.length, pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (ch.follow === 'pairs' || i === 0) pairs.push([i, j]);
    const name = ([i, j]) => `${sides[j]} minus ${sides[i]}`, comps = [];
    if (how === 'gameshowell') {
      const gh = S.gamesHowell(data); if (!gh.ok) throw new Error(gh.message);
      gh.pairs.forEach(q => { comps.push({ i: q.i, j: q.j, p: q.p, adj: q.p, diff: q.diff }); L(`follow-up ${name([q.i, q.j])}: difference in means; simultaneous 95% interval (Games-Howell); Games-Howell p`, [q.diff, q.ci[0], q.ci[1], q.p]); });
    } else {
      const one = ([i, j]) => {
        if (how === 'welch') { const m = S.welch(data[j], data[i]); if (!m.ok) throw new Error(m.message); return { p: m.p, diff: m.diff, show: [m.diff, m.ci[0], m.ci[1], m.t, m.df], what: "difference in means; 95% interval, not adjusted; Welch's t; df" }; }
        if (how === 'mannwhitney') { const m = mannWhitney(data[j], data[i]); if (!m.ok) throw new Error(m.message); return { p: m.p, diff: median(data[j]) - median(data[i]), show: [m.U1], what: `U (pairs in which ${sides[j]} is larger; ties count a half)` }; }
        if (how === 'fisher' || how === 'chisq') {
          const outs = data.outs, t = [j, i].map(s => outs.map(o => data.rows.filter(q => q[0] === sides[s] && q[1] === o).length));
          // every one on both sides with the same outcome, or an empty column: nothing to tell the two apart, p = 1, as
          // SciPy gives (science review, 11 November 2026), and the comparison stays in the family
          const m = how === 'fisher' ? S.fisherExact(t) : S.chiSquare(t);
          if (!m.ok) return { p: 1, diff: NaN, show: [], what: `no difference to test (${String(m.message || '').replace(/\.$/, '')}), so p is 1` };
          return how === 'fisher' ? { p: m.p, diff: m.p1 - m.p2, show: [m.p1, m.p2], what: `share with a yes, ${sides[j]} and ${sides[i]}; Fisher's exact test` } : { p: m.p, diff: NaN, show: [m.chi2, m.df], what: 'chi-square (no continuity correction); df' };
        }
        if (how === 'logrank') { const m = S.logRank([data[i], data[j]]); if (!m.ok) throw new Error(m.message); return { p: m.p, diff: NaN, show: [m.chi2], what: 'log-rank chi-square' }; }
        if (how === 'model') { const m = data.contrast(i, j); return { p: m.p, diff: m.diff, show: [m.diff, m.ci[0], m.ci[1], m.t, m.df], what: 'difference inside the model; 95% interval, not adjusted; t; df' }; }
        throw new Error('no follow-up for this test');
      };
      // a comparison that cannot be computed (for example every one on both sides had the same outcome) is shown as
      // not computed and left out of the correction; the others stand (security review, 11 November 2026)
      const res = pairs.map(pr => { try { return one(pr); } catch (e) { return { p: NaN, diff: NaN, show: [], what: 'not computed: ' + String(e && e.message || e) }; } });
      const okIdx = res.map((x, n) => (x.p >= 0 ? n : -1)).filter(n => n >= 0), adjOk = S.holm(okIdx.map(n => res[n].p)), adj = res.map(() => NaN);
      okIdx.forEach((n, m) => { adj[n] = adjOk[m]; });
      res.forEach((x, n) => { comps.push({ i: pairs[n][0], j: pairs[n][1], p: x.p, adj: adj[n], diff: x.diff }); L(`follow-up ${name(pairs[n])}: ${x.p >= 0 ? `${x.what}; p, not adjusted; Holm-adjusted p (${okIdx.length} comparisons)` : x.what}`, x.p >= 0 ? [...x.show, x.p, adj[n]] : 'not defined'); });
      if (!okIdx.length) throw new Error('none of the follow-up comparisons could be computed');
    }
    return { how, family: ch.follow, size: pairs.length, comps, minAdj: Math.min(...comps.map(c => c.adj).filter(v => v >= 0)) };
  }
  /* Job 2c (12 November 2026), two sides by two sexes when one sex may be more variable (Drobniak and others 2024).
     Agreed by two independent subagents (pipeline/tally-v1/QUESTIONS.md): every effect is the Type III contrast of
     the four cell means (each sex, and each side, weighted equally), its variance from one variance per sex, pooled
     across the two sides (df: that sex's count minus 2), and its degrees of freedom by Satterthwaite. The pooled
     two-way ANOVA gives too many false alarms here when the more variable sex is the smaller group on both sides
     (about 8.6% at 2 of 5 each with SDs 1.73 apart, in both subagents' and the science reviewer's simulations; about 7.9% at
     4 and 3 a side in the tester's own alternating layout); a variance per cell (Welch-James) is too cautious with 2 or 3 in a cell.
     cells[i][j]: the values of side i (0, 1) and sex j (0, 1). Returns the three contrasts and the SD of each sex. */
  function twowayBySex(cells) {
    if (cells.length !== 2 || cells.some(r => r.length !== 2 || r.some(c => c.length < 1))) return { ok: false, message: 'Every combination of side and sex needs at least one value.' };
    const v = [0, 1].map(j => { const a = cells[0][j], b = cells[1][j], df = a.length + b.length - 2; if (df < 1) return null; let ss = 0; for (const x of [a, b]) { const m = S.mean(x); x.forEach(y => { ss += (y - m) ** 2; }); } return { var: ss / df, df }; });
    if (v.some(x => !x)) return { ok: false, message: 'Each sex needs at least 3 values across the two sides to measure its own spread.' };
    if (!v.every(x => x.var > 0)) return { ok: false, message: 'One sex has no spread at all, so its own spread cannot be measured.' };
    const m = cells.map(r => r.map(S.mean)), inv = cells.map(r => r.map(c => 1 / c.length));
    // c[i][j]: the weight of cell mean (side i, sex j) in the contrast
    const contrast = c => {
      const est = c[0][0] * m[0][0] + c[0][1] * m[0][1] + c[1][0] * m[1][0] + c[1][1] * m[1][1];
      const part = [0, 1].map(j => v[j].var * (c[0][j] ** 2 * inv[0][j] + c[1][j] ** 2 * inv[1][j]));
      const se2 = part[0] + part[1], df = se2 * se2 / (part[0] ** 2 / v[0].df + part[1] ** 2 / v[1].df);
      const se = Math.sqrt(se2), t = est / se, tc = S.tInv(0.975, df);
      return { est, se, t, df, p: 2 * S.tSf(Math.abs(t), df), ci: [est - tc * se, est + tc * se] };
    };
    return { ok: true, sd: v.map(x => Math.sqrt(x.var)), dfSex: v.map(x => x.df), within: [contrast([[-1, 0], [1, 0]]), contrast([[0, -1], [0, 1]])],
      side: contrast([[-0.5, -0.5], [0.5, 0.5]]), sex: contrast([[-0.5, 0.5], [-0.5, 0.5]]), inter: contrast([[-1, 1], [1, -1]]) };
  }
  /* Job L (12 November 2026; two independent subagents, pipeline/tally-v1/QUESTIONS.md): two things varied, with
     L levels of the second (a strain, the named second thing), and gap 7, the start value as one more term (the
     two-way analysis of covariance, one common slope). cellsU[i][j]: the units of side i and level j, each { y, x }.
     Every effect is a contrast of the cell means adjusted to the average start value, each cell weighted equally (Type
     III), from the cell-means model by leastSquares; the F tests compare residual sums of squares on sum-to-zero codes,
     as stats.js twoWayAnova does, with the start value added. Checked against statsmodels
     (C(side, Sum) * C(f2, Sum) + start, anova_lm typ 3) in test/l.test.mjs. */
  // blockCols (19 November 2026, coverage row 33: two things varied within blocks, Daniel's fly study): further
  // columns of each unit's b, each an additive term with no interaction (treatment coding; every effect below is a
  // contrast of cell means, so the coding of the blocks does not change it). Checked against statsmodels in checks/.
  function twowayGeneral(cellsU, withStart, blockCols) {
    const a = cellsU.length, b = cellsU[0].length;
    if (a < 2 || b < 2 || cellsU.some(r => r.length !== b || r.some(c => c.length < 1))) return { ok: false, message: 'Every combination of the two things needs at least one value.' };
    const obs = []; cellsU.forEach((r, i) => r.forEach((c, j) => c.forEach(o => obs.push({ i, j, y: o.y, x: o.x, b: o.b || {} }))));
    if (withStart && !obs.every(o => Number.isFinite(o.x))) return { ok: false, message: 'A start value is missing.' };
    const bl = (blockCols || []).map(c => ({ c, lv: [...new Set(obs.map(o => o.b[c]))].filter(v => v != null).sort() })).filter(t => t.lv.length > 1);
    if (bl.some(t => obs.some(o => o.b[t.c] == null))) return { ok: false, message: 'A value of what is allowed for is missing.' };
    const bx = o => bl.flatMap(t => t.lv.slice(1).map(l => (o.b[t.c] === l ? 1 : 0))), nb = bl.reduce((s, t) => s + t.lv.length - 1, 0);
    const N = obs.length, xm = withStart ? S.mean(obs.map(o => o.x)) : 0, p = a * b + nb + (withStart ? 1 : 0), dfRes = N - p, y = obs.map(o => o.y);
    if (dfRes < 1) return { ok: false, message: 'Too few values: at least one combination needs two or more, so the spread can be measured.' };
    const Xc = obs.map(o => [...Array.from({ length: a * b }, (_, q) => (q === o.i * b + o.j ? 1 : 0)), ...bx(o), ...(withStart ? [o.x - xm] : [])]);
    const sse = S.residualSS(Xc, y), ls = leastSquares(Xc[0].map((_, q) => Xc.map(r => r[q])), y);
    if (sse === null || !ls) return { ok: false, message: 'The two-way model cannot be fitted to these values.' };
    if (!(sse > 0)) return { ok: false, message: 'The model fits these values exactly, so there is no spread to test against.' };
    const mse = sse / dfRes, tc = S.tInv(0.975, dfRes);
    const code = (l, n) => Array.from({ length: n - 1 }, (_, q) => (l === q ? 1 : l === n - 1 ? -1 : 0));
    const parts = obs.map(o => { const ca = code(o.i, a), cb = code(o.j, b); return { A: ca, B: cb, AB: ca.flatMap(u => cb.map(v => u * v)), x: [...bx(o), ...(withStart ? [o.x - xm] : [])] }; });
    const design = keep => parts.map(pt => [1, ...keep.flatMap(k => pt[k]), ...pt.x]);
    const full = S.residualSS(design(['A', 'B', 'AB']), y);
    const row = (key, df) => { const r = S.residualSS(design(['A', 'B', 'AB'].filter(k => k !== key)), y); if (r === null || full === null) return { F: NaN, df: [df, dfRes], p: NaN }; const F = (Math.max(0, r - full) / df) / mse; return { F, df: [df, dfRes], p: S.fSf(F, df, dfRes) }; };
    // c[i][j]: the weight of the adjusted mean of cell (i, j)
    const con = c => {
      let est = 0, v = 0;
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const w = c[i][j]; if (!w) continue; est += w * ls.beta[i * b + j]; for (let i2 = 0; i2 < a; i2++) for (let j2 = 0; j2 < b; j2++) { const w2 = c[i2][j2]; if (w2) v += w * w2 * ls.covOf(i * b + j, i2 * b + j2); } }
      const se = Math.sqrt(mse * v); return { est, se, t: est / se, ci: [est - tc * se, est + tc * se], p: 2 * S.tSf(Math.abs(est / se), dfRes) };
    };
    const grid = f => Array.from({ length: a }, (_, i) => Array.from({ length: b }, (_, j) => f(i, j)));
    // the adjusted cell means are read at the average of the blocks (each block level weighted by its share of the values)
    const bbar = Array.from({ length: nb }, (_, q) => S.mean(obs.map(o => bx(o)[q]))), boff = bbar.reduce((s, v, q) => s + v * ls.beta[a * b + q], 0);
    return { ok: true, A: row('A', a - 1), B: row('B', b - 1), AB: row('AB', (a - 1) * (b - 1)), dfRes, mse, slope: withStart ? ls.beta[a * b + nb] : null, con, grid, a, b, adjusted: grid((i, j) => ls.beta[i * b + j] + boff), blocks: bl.map(t => ({ col: t.c, levels: t.lv })) };
  }
  // Holm's step-down adjustment of p values, in the order given
  function holm(ps) {
    const m = ps.length, order = ps.map((p, i) => [p, i]).sort((u, v) => u[0] - v[0]), out = new Array(m);
    let run = 0; order.forEach(([p, i], r) => { run = Math.max(run, Math.min(1, (m - r) * p)); out[i] = run; });
    return out;
  }
  // The interaction rule for L levels (job L; the two-level rule below generalised by both subagents): every line is
  // always printed; only the sentence "differs by" depends on the F test of the interaction, and only when planned.
  function interactionMany(L, m, lv, f2, sides, planned) {
    const what = `${sides[1]} minus ${sides[0]}`, b = lv.length;
    const avg = m.con(m.grid((i) => (i === 1 ? 1 / b : -1 / b))), within = lv.map((_, j) => m.con(m.grid((i, jj) => (jj === j ? (i === 1 ? 1 : -1) : 0))));
    L(`effect, ${what}, averaged over the ${b} levels of ${f2} with equal weight (the result): estimate, 95% interval`, [avg.est, avg.ci]);
    lv.forEach((l, j) => L(`effect, ${what}, within ${f2} ${l}: estimate, 95% interval`, [within[j].est, within[j].ci]));
    L(`whether the effect differs among the levels of ${f2} (the interaction): F, df, p`, [m.AB.F, m.AB.df, m.AB.p]);
    for (let j = 0; j < b; j++) for (let k = j + 1; k < b; k++) { const d = m.con(m.grid((i, jj) => (jj === j ? (i === 1 ? 1 : -1) : jj === k ? (i === 1 ? -1 : 1) : 0))); L(`difference between the effects within ${f2} ${lv[j]} and ${lv[k]} (exploratory, no p value): estimate, 95% interval`, [d.est, d.ci]); }
    const sig = m.AB.p < 0.05;
    L('reading of the differences (fixed before the data; no p value switches what is printed)', planned && sig ? `differs by ${f2}: EXPLORATORY. The F test of the interaction gives p below 0.05, and ${f2} was asked about before any data; the study was not sized for differences between the levels, so it is a lead to check, not a finding` : sig ? `no claim: the F test of the interaction gives p below 0.05, but ${f2} was not asked about before the data, so nothing is said about a difference by ${f2}` : `no claim of a difference by ${f2}: the F test of the interaction gives p of 0.05 or more, which does not show the effect is the same in every level (the study was not sized for that)`);
    if (within.some(u => within.some(v => u.est * v.est < 0))) L('warning', `the effect points opposite ways in different levels of ${f2}: the averaged effect can hide that; read the effects within the levels, not the average alone`);
    return avg;
  }
  // The second thing's own levels (varied on purpose: a planned family; Statistics policy, section 8 point 10):
  // the level means averaged over the sides, each pair with a 95% interval and a Holm-adjusted p.
  function secondLevels(L, m, lv, f2) {
    const a = m.a, b = lv.length;
    L(`mean of each level of ${f2}, averaged over the sides with equal weight${m.slope != null ? ', at the average start value' : ''}`, Object.fromEntries(lv.map((l, j) => [l, m.adjusted.reduce((t, r) => t + r[j], 0) / a])));
    const pairs = []; for (let j = 0; j < b; j++) for (let k = j + 1; k < b; k++) pairs.push([j, k, m.con(m.grid((i, jj) => (jj === j ? 1 / a : jj === k ? -1 / a : 0)))]);
    const ph = holm(pairs.map(x => x[2].p));
    pairs.forEach(([j, k, d], q) => L(`${f2} ${lv[j]} minus ${lv[k]}, averaged over the sides: estimate, 95% interval (not adjusted), p (Holm, family of ${pairs.length})`, [d.est, d.ci, ph[q]]));
  }
  // Gap 7 with sex as the second thing and one sex more variable (job L, both subagents): the analysis of covariance
  // within each sex (its own slope and its own spread), the two adjusted effects combined with equal weight, the
  // variance summed and the degrees of freedom by Satterthwaite, as twowayBySex does without a start value.
  function twowayBySexStart(cellsU) {
    if (cellsU.length !== 2 || cellsU.some(r => r.length !== 2 || r.some(c => c.length < 2))) return { ok: false, message: 'Every combination of side and sex needs at least two values.' };
    const fits = [0, 1].map(j => ancova([cellsU[0][j], cellsU[1][j]]));
    const bad = fits.find(f => !f.ok || !Number.isFinite(f.se)); if (bad) return { ok: false, message: bad.message || 'The analysis of covariance within one sex cannot be fitted.' };
    const comb = (w0, w1) => { const v0 = (w0 * fits[0].se) ** 2, v1 = (w1 * fits[1].se) ** 2, est = w0 * fits[0].diff + w1 * fits[1].diff, se = Math.sqrt(v0 + v1), df = (v0 + v1) ** 2 / (v0 * v0 / fits[0].df + v1 * v1 / fits[1].df), tc = S.tInv(0.975, df); return { est, se, t: est / se, df, p: 2 * S.tSf(Math.abs(est / se), df), ci: [est - tc * se, est + tc * se] }; };
    return { ok: true, side: comb(0.5, 0.5), inter: comb(1, -1), within: fits.map(f => ({ est: f.diff, se: f.se, df: f.df, ci: f.ci, p: 2 * S.tSf(Math.abs(f.t), f.df) })), slopes: fits.map(f => f.slope), sd: fits.map(f => Math.sqrt(f.mse)), dfSex: fits.map(f => f.df) };
  }
  /* The interaction rule (Appendix B point 5 of the sex and gender report; two independent subagents, agreed,
     pipeline/tally-v1/QUESTIONS.md, 11 November 2026). Fixed before the data are seen, never switched by an interaction
     p value: the effect averaged over the levels (each weighted equally; the result), the effect within each level and
     the difference between those two effects, each with a 95% interval. "Differs by" only when the factor was asked
     about before the data (planned) and the interval of the difference excludes zero, and then labelled exploratory;
     a warning, not a switch, when the two effects point opposite ways. Interval and p come from one calculation.
     o: { avg, within: [two], inter } each { est, ci, p }; lv: the level names; f2: the column; sides; planned. */
  function interactionLines(L, o, lv, f2, sides, planned, lg) {
    const what = `${sides[1]} minus ${sides[0]}`;
    L(`effect${lg ? ' on the natural-log scale' : ''}, ${what}, averaged over the levels of ${f2} with equal weight (the result): estimate, 95% interval`, [o.avg.est, o.avg.ci]);
    lv.forEach((l, i) => L(`effect${lg ? ' on the natural-log scale' : ''}, ${what}, within ${f2} ${l}: estimate, 95% interval`, [o.within[i].est, o.within[i].ci]));
    // job J: on the log scale each effect also as a ratio
    if (lg) { L(`ratio, ${sides[1]} to ${sides[0]}, averaged over the levels of ${f2} (the result, turned back): estimate, 95% interval`, [Math.exp(o.avg.est), o.avg.ci.map(Math.exp)]); lv.forEach((l, i) => L(`ratio, ${sides[1]} to ${sides[0]}, within ${f2} ${l}: estimate, 95% interval`, [Math.exp(o.within[i].est), o.within[i].ci.map(Math.exp)])); }
    L(`difference between those two effects${lg ? ' on the natural-log scale' : ''} (${lv[0]} minus ${lv[1]}; the interaction): estimate, 95% interval, p`, [o.inter.est, o.inter.ci, o.inter.p]);
    if (lg) L(`the same difference as a ratio of the two ratios (${lv[0]} over ${lv[1]}): estimate, 95% interval`, [Math.exp(o.inter.est), o.inter.ci.map(Math.exp)]);
    const excl = o.inter.ci[0] > 0 || o.inter.ci[1] < 0;
    L('reading of the difference (fixed before the data; no p value switches it)', planned && excl ? `differs by ${f2}: EXPLORATORY. The interval of the difference excludes zero, and ${f2} was asked about before any data; the study was not sized for this difference (a difference as large as the effect needs about four times the numbers), so it is a lead to check, not a finding` : excl ? `no claim: the interval of the difference excludes zero, but ${f2} was not asked about before the data, so nothing is said about a difference by ${f2}` : `no claim of a difference by ${f2}: the interval of the difference includes zero, which does not show the effect is the same in both (the study was not sized for that)`);
    if (o.within[0].est * o.within[1].est < 0) L('warning', `the effect points opposite ways in the two levels of ${f2} (${lv[0]} and ${lv[1]}): the averaged effect can hide that; read the two effects, not the average alone`);
  }
  /* Tied to one side (choice.js, describe): no test, no p value, no interval and no standard error of the
     difference: each of those would be a test in another form (Hurlbert 1984; Lazic and others 2018). The readings
     are described by side, in numbered lines an outside tool can recompute: how many, the mean, the SD (n - 1), the
     median, the lowest and highest, and the plain difference. With shared holders the same for one value per holder. */
  const sdOf = a => (a.length > 1 ? S.sd(a) : NaN);
  function describe(d, sides, ch) {
    const tied = (ch.tied || []).map(t => t.label).join(', ') || 'what it is tied to';
    const r = { ok: true, describeOnly: true, id: null, test: 'No test. The readings described by side', assumptions: '', lines: [], two: `NOT SEPARABLE FROM ${tied.toUpperCase()}: every figure below describes this dataset only, and any difference could come from ${tied} alone`, tied };
    const L = (label, v) => r.lines.push([label, v]);
    const by = a => Object.fromEntries(sides.map((s, i) => [s, a[i]]));
    const minus = sides.length > 1 ? `${sides[sides.length - 1]} minus ${sides[0]}` : '';
    const nums = (ys, what) => {
      L(`mean${what} by side`, by(ys.map(S.mean))); L(`SD${what} by side (n - 1)`, by(ys.map(sdOf)));
      L(`median${what} by side`, by(ys.map(median))); L(`lowest and highest${what} by side`, by(ys.map(g => (g.length ? [g.reduce((a, b) => Math.min(a, b)), g.reduce((a, b) => Math.max(a, b))] : [NaN, NaN]))));
      sides.slice(1).forEach((s, i) => L(`difference in means${what}, ${s} minus ${sides[0]} (described, not tested)`, S.mean(ys[i + 1]) - S.mean(ys[0])));
    };
    try {
      const si = col(d, 'side'), yes = v => (v === 'yes' ? 1 : 0);
      if (si < 0) {   // each one has both: one reading under each side
        const a = col(d, sides[1]), b = col(d, sides[0]), bin = d.rows.some(q => q[a] === 'yes' || q[a] === 'no');
        const x = d.rows.map(q => (bin ? yes(q[a]) : q[a])), y = d.rows.map(q => (bin ? yes(q[b]) : q[b])), df = x.map((v, i) => v - y[i]);
        L('pairs', x.length);
        if (bin) { L('share with a yes by side', by([S.mean(y), S.mean(x)])); L(`difference in shares, ${minus} (described, not tested)`, S.mean(x) - S.mean(y)); return r; }
        L('mean by side', by([S.mean(y), S.mean(x)])); L('SD by side (n - 1)', by([sdOf(y), sdOf(x)]));
        L(`mean of the differences within one, ${minus} (described, not tested)`, S.mean(df)); L('SD of the differences (n - 1)', sdOf(df)); return r;
      }
      const vi = col(d, 'value'), ti = col(d, 'time');
      if (ti >= 0) {
        const ei = col(d, 'event'), gs = sides.map(s => d.rows.filter(q => q[si] === s));
        L('n by side', by(gs.map(g => g.length))); L('events by side', by(gs.map(g => g.filter(q => q[ei]).length)));
        L('share in which it happened before the end of follow-up, by side', by(gs.map(g => g.filter(q => q[ei]).length / g.length)));
        L('median of the recorded times by side (those still without it at the end count at the end)', by(gs.map(g => median(g.map(q => q[ti]))))); return r;
      }
      if (vi >= 0 && !ch.summary && d.rows.some(q => typeof q[vi] === 'string')) {
        const outs = [...new Set(d.rows.map(q => q[vi]))].sort(), bin = outs.every(o => o === 'yes' || o === 'no');
        const t = sides.map(s => outs.map(o => d.rows.filter(q => q[si] === s && q[vi] === o).length));
        L('table (rows: ' + sides.join(', ') + '; columns: ' + outs.join(', ') + ')', t);
        const sh = o => by(t.map(row => row[outs.indexOf(o)] / row.reduce((p, q) => p + q, 0)));
        if (bin) { const p = sides.map(s => { const g = d.rows.filter(q => q[si] === s); return g.filter(q => q[vi] === 'yes').length / g.length; }); L('share with a yes by side', by(p)); sides.slice(1).forEach((s, i) => L(`difference in shares, ${s} minus ${sides[0]} (described, not tested)`, p[i + 1] - p[0])); }
        else outs.forEach(o => L(`share of ${o} by side`, sh(o)));
        return r;
      }
      const U = units(d, sides, ch, null), ys = U.map(g => g.map(o => o.y)); blankLines(L, U.blank);
      if (ch.summary) L(`one value per holder (${ch.sexWithin ? 'the two sexes averaged' : ch.summary}), number of holders by side`, by(U.map(g => g.length)));
      else L('n by side', by(ys.map(g => g.length)));
      nums(ys, ch.start ? ' end value' : '');
      if (ch.start) { const xs = U.map(g => g.map(o => o.x)), cs = U.map(g => g.map(o => o.y - o.x)); L('mean start value by side', by(xs.map(S.mean))); L('mean change (end minus start) by side', by(cs.map(S.mean))); sides.slice(1).forEach((s, i) => L(`difference in mean change, ${s} minus ${sides[0]} (described, not tested)`, S.mean(cs[i + 1]) - S.mean(cs[0])));
        // The labelled weaker comparison (sexgender.js, report 8.3): two figures, no test, no interval.
        const G = (typeof window !== 'undefined' ? window : globalThis).TrialSexGender, w = ch.weaker && sides.length === 2 && G ? G.weaker(U[0], U[1]) : null;
        if (w && w.flat) { L('end-value difference allowing for the start value: not given, the start values do not vary within the sides', 'not defined'); r.weaker = w; }
        else if (w) { L(`end-value difference allowing for the start value, ${sides[1]} minus ${sides[0]} (the slope pooled within the sides; allowing for the start value only, not for sex; described, not tested)`, w.adjusted); L(`difference at the start, ${sides[1]} minus ${sides[0]}, in pooled SDs of the start value (n - 2; no small-sample correction)`, w.startGap); r.weaker = w; } }
      return r;
    } catch (e) { return Object.assign(r, { ok: false, message: 'The description stopped: ' + String(e && e.message || e) }); }
  }
  // Runs the chosen test. d: the dataset; sides: the side names in order (the first is the comparison);
  // ch: choice.js's choice; f2: the column of the second thing for two-way ANOVA ('sex' or 'second').
  function run(d, sides, ch, f2) {
    if (ch && ch.describe) return describe(d, sides, ch);
    if (!ch || !ch.id) return { ok: false, message: 'No test was chosen, so nothing is computed.' };
    if (ENGINE_ONLY.includes(ch.id)) return { ok: false, test: ch.name, id: ch.id, lines: [], engineOnly: true, message: `${ch.name || ch.id} is computed by the statistics engine only, which has not given a result here.` };
    const id = BASE[ch.id] || ch.id, lg = !!ch.log;
    const r = { ok: true, test: ch.name, id: ch.id, assumptions: ASSUME[id] || '', lines: [], two: 'two-sided, 5% level, 95% intervals' };
    const L = (label, v) => r.lines.push([label, v]);
    const by = a => Object.fromEntries(sides.map((s, i) => [s, a[i]]));
    const fail = m => Object.assign(r, { ok: false, message: m });
    const d0 = d;
    const more = ch.follow && sides.length > 2, fu = (how, data) => {
      // job J: on the log scale the follow-ups run on the logs; their differences are log ratios, and the ratios follow
      const at = r.lines.length;
      r.follow = followUps(L, sides, ch, how, data);
      if (!lg) return;
      // each follow-up line on the logs is labelled so, and followed by its ratio (exp of the difference and interval)
      const unit = ch.slope ? 'natural-log rates' : 'natural-log scale', what = ch.slope ? 'growth factor per unit of time relative to the other (exp)' : 'ratio (exp)';
      const fl = r.lines.slice(at), out = [];
      for (const [label, v] of fl) {
        const lab = label.replace(/^(follow-up [^:]*):/, `$1 (${unit}):`);
        out.push([lab, v]);
        if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(Number.isFinite) && /difference/.test(label)) out.push([lab.replace(/:.*$/, `: as a ${what}: estimate, 95% interval${how === 'gameshowell' ? ' (simultaneous)' : ', not adjusted'}`), [Math.exp(v[0]), Math.exp(v[1]), Math.exp(v[2])]]);
      }
      r.lines.splice(at, fl.length, ...out);
    };
    try {
      if (ch.reps || ch.slope || lg) { const P = prepare(d, sides, ch); if (!P.ok) return fail(P.message); d = P.d; P.lines.forEach(l => L(l[0], l[1])); }
      // Statistics policy 9.2: on the log scale, the same analysis on the values as they are is shown beside, as a check
      const rawCheck = () => {
        if (!lg || ch.rawCheck) return;
        const q = run(d0, sides, Object.assign({}, ch, { log: false, id, rawCheck: true }), f2);
        if (!q.ok) { L('check on the values as they are (Statistics policy 9.2; not the result)', 'could not be run: ' + q.message); return; }
        const dl = q.lines.find(l => /^(difference in means|adjusted difference|mean difference|difference,|effect, .*averaged)/.test(l[0]) && (typeof l[1] === 'number' || Array.isArray(l[1]))), pl = q.lines.find(l => l[0] === 'p'), fl = q.lines.find(l => l[0] === 'side: F, df, p');
        if (dl) L('check on the values as they are, not the result (Statistics policy 9.2): ' + dl[0], Array.isArray(dl[1]) ? dl[1][0] : dl[1]);
        if (pl) L('check on the values as they are: p', pl[1]); else if (fl) L('check on the values as they are: side F, df, p', fl[1]);
      };
      const n = runN(d, sides, ch, L, fail, by, r); if (n) return n;
      if (ch.id === 'crossover3') {
        const oi = col(d, 'order'), cs = sides.map(s => col(d, s)), long = [];
        // guard 7: one value per individual, a blank is missing, never 0: an individual with a blank is left out and counted
        if (!ch.summary) { const C = completeRows(d.rows.map(q => cs.map(c => q[c]))); leftLine(L, C.left); let j = 0; d.rows.forEach((q, i) => { if (!C.keep[i]) return; const y = C.m[j++]; String(q[oi]).split(', ').forEach((s, per) => { const c = sides.indexOf(s); if (c >= 0) long.push({ id: i, period: per + 1, cond: c, y: y[c] }); }); }); }
        else { const TR = turnRows(d, sides, ch); blankLines(L, TR.blank); TR.forEach((o, i) => o.order.forEach((c, per) => long.push({ id: i, period: per + 1, cond: c, y: o.y[c] }))); }   // tester wiring 4a: holder means
        const m = T().crossoverModel(long, sides.length); if (!m.ok) return fail(m.message);
        L(ch.summary ? `one value per holder under each condition (${ch.summary}), holders` : 'individuals', m.subjects); L('periods', m.periods); L('mean by condition', by(sides.map((_, c) => S.mean(long.filter(o => o.cond === c).map(o => o.y)))));
        // tester crossover3-gg: as the engine since crossover3-hfl, sphericity is not assumed; the same F on the
        // Greenhouse-Geisser df (epsilon of the residual covariance by condition), the uncorrected figures beside it
        const gg = ggEpsilon(long, sides.length, m.df2); if (!gg.ok) return fail(gg.message);
        const df = [gg.eps * m.df1, gg.eps * m.df2], p = S.fSf(m.F, df[0], df[1]);
        L('F for condition (adjusted for individual and period)', m.F); L('df', df); L('Greenhouse-Geisser epsilon', gg.eps); L('p', p);
        L('df without the correction', [m.df1, m.df2]); L('p without the correction (sphericity assumed)', m.p);
        if (lg) { L('geometric mean by condition', by(sides.map((_, c) => Math.exp(S.mean(long.filter(o => o.cond === c).map(o => o.y)))))); rawCheck(); }   // job J
        return r;
      }
      if (ch.id === 'friedman' || ch.id === 'cochranq') {
        // tester guard 2: for Cochran's Q a blank is missing (the individual left out and counted), never "no", and a
        // value that is neither yes nor no stops the test (as the engine's tables.mjs)
        // guard 3: the same yn as the holder shares (1/0 and true/false read as yes and no, as the engine reads them);
        // shares per holder are not yes or no, so Cochran's Q does not take them (as results.js)
        if (ch.id === 'cochranq' && ch.summary) return fail('Cochran\'s Q takes one yes or no per individual, not a share per holder; no test is run.');
        const { m: M, blank: B0 } = pairedValues(d, sides, ch), cq = ch.id === 'cochranq'; blankLines(L, B0);
        const isYN = v => !isBlank(v) && (YES.includes(v) || NO.includes(v));
        if (cq && M.some(rw => rw.some(v => !isYN(v) && !isBlank(v)))) return fail('A value is neither yes nor no, so it is not read as either; no test is run.');
        // guard 7: Friedman on one value per individual: a blank is missing, never 0; that individual is left out and counted
        const Mv = cq ? M.filter(rw => rw.every(isYN)).map(rw => rw.map(yn)) : ch.summary ? M : completeRows(M).m;
        if (Mv.length < M.length) { if (cq) L('individuals left out for want of an answer', M.length - Mv.length); else leftLine(L, M.length - Mv.length); }
        const m = ch.id === 'friedman' ? S.friedman(Mv) : S.cochranQ(Mv); if (!m.ok) return fail(m.message);
        L('individuals', Mv.length);
        if (ch.id === 'friedman') { L('median by condition', by(sides.map((_, c) => median(Mv.map(rw => rw[c]))))); L('chi-square (Friedman, tie-corrected)', m.chi2); }
        else { L('share with a yes by condition', by(m.proportions)); L("Cochran's Q", m.Q); }
        L('df', m.df); L('p', m.p); return r;
      }
      if (ch.summary && (id === 'pairedt' || id === 'wilcoxon')) {
        const { m: M, holders, blank: B1 } = pairedValues(d, sides, ch), x = M.map(rw => rw[1]), y = M.map(rw => rw[0]); blankLines(L, B1);
        const m = id === 'pairedt' ? S.pairedT(x, y) : S.wilcoxon(x, y); if (!m.ok) return fail(m.message);
        L(`one value per holder under each condition (${ch.summary}), holders`, holders); L(`mean by condition`, by([S.mean(y), S.mean(x)]));
        if (id === 'pairedt') { L(`mean difference${lg ? ' of logs' : ''}, ${sides[1]} minus ${sides[0]}`, m.meanDiff); L('95% interval', m.ci); L('t', m.t); L('df', m.df); }
        else { L('W+ (sum of ranks of positive differences)', m.Wplus != null ? m.Wplus : m.W); L('method', m.how || m.method); }
        L('p', m.p);
        if (lg && id === 'pairedt') { ratio(L, `ratio, ${sides[1]} to ${sides[0]} (holder geometric means)`, m.meanDiff, m.ci); rawCheck(); }   // job J
        return r;
      }
      if (id === 'xover' || id === 'xoverrank' || id === 'mainlandgart') {
        const a = col(d, sides[1]), b = col(d, sides[0]), fi = col(d, 'first');
        const bFirst = d.rows.filter(q => q[fi] === sides[1]), aFirst = d.rows.filter(q => q[fi] === sides[0]);
        L(`subjects by order (${sides[1]} first, ${sides[0]} first)`, [bFirst.length, aFirst.length]);
        const noOrder = d.rows.length - bFirst.length - aFirst.length;
        if (noOrder) L('subjects left out: which came first is not one of the two', noOrder);
        if (id === 'mainlandgart') {
          // first-period yes only, second-period yes only, in each order
          // a blank is missing, never "no": that subject is left out and counted; any other answer stops the test (tester guard 2)
          const yn = q => [q[a], q[b]].every(v => v === 'yes' || v === 'no');
          if ([...bFirst, ...aFirst].some(q => [q[a], q[b]].some(v => v != null && v !== '' && v !== 'yes' && v !== 'no'))) return fail('A value is neither yes nor no, so it is not read as either; no test is run.');
          const lost = bFirst.length + aFirst.length - bFirst.filter(yn).length - aFirst.filter(yn).length;
          if (lost) L('subjects left out for want of an answer', lost);
          const cnt = (rs, x, y) => (rs => [rs.filter(q => q[x] === 'yes' && q[y] !== 'yes').length, rs.filter(q => q[x] !== 'yes' && q[y] === 'yes').length])(rs.filter(yn));
          const t = [cnt(bFirst, a, b), cnt(aFirst, b, a)];
          L(`changed answers (rows: ${sides[1]} first, ${sides[0]} first; columns: yes the first time only, yes the second time only)`, t);
          // an empty row or column: the table carries no evidence of a difference, and Fisher's exact p is exactly 1
          const nn = t[0][0] + t[0][1] + t[1][0] + t[1][1];
          if (!nn || !(t[0][0] + t[0][1]) || !(t[1][0] + t[1][1]) || !(t[0][0] + t[1][0]) || !(t[0][1] + t[1][1])) {
            L('note', !nn ? 'no one\'s answer changed, so the test has nothing to use' : 'every changed answer is in one order, or every one is in the same period, so the table carries no evidence of a difference between what was given and what was not');
            L('p (exact, two-sided)', 1); return r;
          }
          const m = S.fisherExact(t); if (!m.ok) return fail(m.message);
          L('p (exact, two-sided)', m.p); return r;
        }
        // each one's first reading minus its second
        // a blank or unreadable reading is missing, never 0: that one is left out and counted
        const okv = q => [q[a], q[b]].every(v => v !== '' && v != null && Number.isFinite(Number(v)));
        const gone = d.rows.length - d.rows.filter(okv).length;
        if (gone) L('subjects left out for want of a value', gone);   // after prepare() none are left to count
        const pB = bFirst.filter(okv).map(q => Number(q[a]) - Number(q[b])), pA = aFirst.filter(okv).map(q => Number(q[b]) - Number(q[a]));
        if (id === 'xoverrank') {
          const m = mannWhitney(pB, pA); if (!m.ok) return fail(m.message);
          L('median period difference (first minus second) by order', [median(pB), median(pA)]);
          L(`U (pairs in which the ${sides[1]}-first difference is larger; ties count a half)`, m.U1); L('method', m.how || m.method); L('p', m.p); return r;
        }
        // the pooled two-sample t on the period differences, written out so that one in an order is allowed (as the
        // linear model allows it): df = n1 + n2 - 2
        const n1 = pB.length, n2 = pA.length, df = n1 + n2 - 2;
        if (!n1 || !n2 || df < 1) return fail('The crossover analysis compares the two orders: it needs at least one in each order and three in all.');
        const m1 = S.mean(pB), m2 = S.mean(pA), ss = pB.reduce((s2, v) => s2 + (v - m1) ** 2, 0) + pA.reduce((s2, v) => s2 + (v - m2) ** 2, 0), se = Math.sqrt(ss / df * (1 / n1 + 1 / n2));
        if (!(se > 0)) return fail('Every period difference is the same within each order, so there is no spread to test against.');
        const tc = S.tInv(0.975, df), m = { mean1: m1, mean2: m2, diff: m1 - m2, ci: [m1 - m2 - tc * se, m1 - m2 + tc * se], t: (m1 - m2) / se, df, p: 2 * S.tSf(Math.abs((m1 - m2) / se), df) };
        L('mean period difference (first minus second) by order', [m.mean1, m.mean2]);
        L(`difference${lg ? ' of logs' : ''}, ${sides[1]} minus ${sides[0]}, allowing for the period`, m.diff / 2); L('95% interval', m.ci.map(v => v / 2)); L('t', m.t); L('df', m.df);
        L('p', m.p);
        L(`period: second minus first reading${lg ? ' (logs)' : ''} (an estimate, not tested)`, -(m.mean1 + m.mean2) / 2);
        if (lg) ratio(L, `ratio, ${sides[1]} to ${sides[0]}, allowing for the period`, m.diff / 2, m.ci.map(v => v / 2));
        rawCheck(); return r;
      }
      if (id === 'pairedt' || id === 'wilcoxon' || id === 'mcnemar') {
        const a = col(d, sides[1]), b = col(d, sides[0]);
        let x = d.rows.map(q => q[a]), y = d.rows.map(q => q[b]);
        if (id === 'mcnemar') {
          const t = [[0, 0], [0, 0]], ok2 = v => v === 'yes' || v === 'no', keep = x.map((v, i) => ok2(v) && ok2(y[i]));
          if (keep.includes(false)) L('pairs left out for want of an answer', keep.filter(k => !k).length);
          x.forEach((v, i) => { if (keep[i]) t[v === 'yes' ? 0 : 1][y[i] === 'yes' ? 0 : 1]++; });
          const m = S.mcnemar(t); if (!m.ok) return fail(m.message);
          L('pairs: both yes, yes only under ' + sides[1] + ', yes only under ' + sides[0] + ', both no', [t[0][0], t[0][1], t[1][0], t[1][1]]); L('p (exact, two-sided)', m.p); return r;
        }
        // guard 7: a blank is missing, never 0: that pair is left out and counted; other text stops the test
        { const C = completeRows(x.map((v, i) => [v, y[i]])); leftLine(L, C.left); x = C.m.map(rw => rw[0]); y = C.m.map(rw => rw[1]); }
        const m = id === 'pairedt' ? S.pairedT(x, y) : S.wilcoxon(x, y); if (!m.ok) return fail(m.message);
        L('pairs', x.length);
        if (id === 'pairedt') { L(`mean difference, ${sides[1]} minus ${sides[0]}`, m.meanDiff); L('95% interval', m.ci); L('t', m.t); L('df', m.df); }
        else { L('W+ (sum of ranks of positive differences)', m.Wplus != null ? m.Wplus : m.W); L('method', m.how || m.method); }
        L('p', m.p); return r;
      }
      const si = col(d, 'side');
      if (id === 'fisher' || id === 'chisq') {
        const vi = col(d, 'value'), outs = id === 'fisher' ? ['yes', 'no'] : [...new Set(d.rows.map(q => q[vi]))].sort();
        const order = id === 'fisher' ? [sides[1], sides[0]] : sides;
        const t = order.map(s => outs.map(o => d.rows.filter(q => q[si] === s && q[vi] === o).length));
        const m = id === 'fisher' ? S.fisherExact(t) : S.chiSquare(t); if (!m.ok) return fail(m.message);
        L('table (rows: ' + order.join(', ') + '; columns: ' + outs.join(', ') + ')', t);
        if (id === 'fisher') { L(`share with a yes, ${sides[1]} and ${sides[0]}`, [m.p1, m.p2]); L(`odds ratio, ${sides[1]} to ${sides[0]} (conditional maximum likelihood)`, m.oddsRatio); L('95% interval', m.ci); }
        else { L('chi-square (no continuity correction)', m.chi2); L('df', m.df); L('smallest expected count', m.minExpected); }
        L('p', m.p);
        if (more && ch.id === 'chisq') { const bin = outs.every(o => o === 'yes' || o === 'no'); fu(bin ? 'fisher' : 'chisq', { outs: bin ? ['yes', 'no'] : outs, rows: d.rows.map(q => [q[si], q[vi]]) }); }
        return r;
      }
      if (id === 'kaplanmeier') {
        const ti = col(d, 'time'), ei = col(d, 'event');
        const gs = sides.map(s => { const rs = d.rows.filter(q => q[si] === s); return { times: rs.map(q => q[ti]), events: rs.map(q => q[ei]) }; });
        const m = S.logRank(gs); if (!m.ok) return fail(m.message);
        L('events by side', by(gs.map(g => g.events.filter(Boolean).length))); L('n by side', by(gs.map(g => g.times.length)));
        L('log-rank chi-square', m.chi2); L('df', m.df); L('p', m.p); if (more) fu('logrank', gs); return r;
      }
      // a row with no value for sex or a block allowed for would become a level of its own: refuse (security review, C32)
      for (const c of (ch.blocks || []).map(b => b.col).concat(ch.sexWithin ? ['sex'] : [], ch.summary ? [ch.unitCol || 'holder'] : [])) { const i = col(d, c); if (i >= 0 && d.rows.some(q => q[i] == null || String(q[i]).trim() === '')) return fail(`Some rows have no value for ${c}, so it cannot be allowed for. Fill in the missing values, or leave those rows out and say so.`); }
      // job W, finding 2 (two statisticians agreed): both sexes inside every holder, asked about sex. One value per
      // holder for each sex; holders with one sex only are left out of both tests and counted. The main result: Welch on
      // the plain mean of the two sex means; the interaction: Welch on the female-minus-male difference per holder.
      if (ch.id === 'splitsex') {
        const si = col(d, 'side'), hi = col(d, ch.unitCol || 'holder'), vi = col(d, 'value'), xi = col(d, 'sex');
        if (si < 0 || hi < 0 || vi < 0 || xi < 0) return fail('The data need the columns side, holder, sex and value.');
        const lv = [...new Set(d.rows.map(q => q[xi]))].sort((a, b) => (/^f/i.test(b) - /^f/i.test(a)) || String(a).localeCompare(String(b))); // the female level first where it is named so
        if (lv.length !== 2) return fail(`Sex has ${lv.length} level${lv.length === 1 ? '' : 's'} in the data, so the difference between the sexes cannot be formed.`);
        let left = 0;
        const H = sides.map(sd => [...new Set(d.rows.filter(q => q[si] === sd).map(q => q[hi]))].map(h => {
          const rs = d.rows.filter(q => q[hi] === h && q[si] === sd), m = lv.map(l => rs.filter(q => q[xi] === l).map(q => q[vi]));
          if (m.some(g => !g.length)) { left++; return null; }
          const mm = m.map(S.mean); return { avg: (mm[0] + mm[1]) / 2, diff: mm[0] - mm[1] };
        }).filter(Boolean));
        if (H.some(g => g.length < 2)) return fail('Fewer than 2 holders with both sexes on a side, so neither the comparison nor the difference between the sexes can be tested.');
        L('one value per holder (the mean of each sex in the holder, then the plain mean of the two), number of holders by side', by(H.map(g => g.length)));
        L('holders left out (one sex only)', left);
        const avg = H.map(g => g.map(o => o.avg)), dif = H.map(g => g.map(o => o.diff));
        L('n by side', by(avg.map(g => g.length))); L('mean by side', by(avg.map(S.mean)));
        const m = S.welch(avg[1], avg[0]); if (!m.ok) return fail(m.message);
        L('SD by side', by([m.sd2, m.sd1])); L(`difference in means, ${sides[1]} minus ${sides[0]}`, m.diff); L('95% interval', m.ci); L('t', m.t); L('df (Welch)', m.df); L('p', m.p);
        const i = S.welch(dif[1], dif[0]); if (!i.ok) return fail(i.message);
        L(`${lv[0]} minus ${lv[1]} in each holder, mean by side`, by(dif.map(S.mean)));
        L(`interaction (that difference, ${sides[1]} minus ${sides[0]}): estimate, 95% interval, t, df (Welch), p`, [i.diff, i.ci, i.t, i.df, i.p]);
        return r;
      }
      const U = units(d, sides, ch, id === 'twoway' ? f2 : null), ys = U.map(g => g.map(o => o.y)); blankLines(L, U.blank);
      // after the result: on the log scale the ratio (geometric means; for rates, the percentage change per unit of time), and the check on the raw values
      const logTail = (diff, ci) => {
        if (!lg) return;
        if (ch.slope) { L('rate as a percentage change per unit of time, by side', by(ys.map(g => 100 * (Math.exp(S.mean(g)) - 1)))); if (diff != null) ratio(L, `growth per unit of time, ${sides[1]} relative to ${sides[0]} (exp of the difference in log rates: at 1.02, in each unit of time the second side is multiplied by a factor 2% larger than the first)`, diff, ci); }
        else { L('geometric mean by side', by(ys.map(g => Math.exp(S.mean(g))))); if (diff != null) ratio(L, `ratio${ch.start || (ch.blocks || []).length ? ' (adjusted)' : ' of geometric means'}, ${sides[1]} to ${sides[0]}`, diff, ci); }
        rawCheck();
      };
      if (ch.summary && ch.sexWithin && U.some(g => g.some(o => o.sexes !== 2))) return fail('Sex was to be averaged inside each holder, but some holders hold one sex only, so their one value cannot be put on the same footing as the others. That needs a model with the holder as a random term, which the tester does not run.');
      if (ch.summary && U.some(g => g.some(o => o.split))) return fail(`More than one level of ${U.flat().find(o => o.split).split} is found within one holder, so it cannot be a term for the holders: that needs a split-plot model (coverage row 34), which the tester does not run.`);
      if (ch.summary) L(`one value per holder (${ch.sexWithin ? `the ${ch.summary} of each sex in the holder, then the plain mean of the two` : ch.summary}), number of holders by side`, by(U.map(g => g.length)));
      L('n by side', by(ys.map(g => g.length)));
      L('mean by side', by(ys.map(S.mean)));
      if (id === 'additive') {
        const cols = (ch.blocks || []).filter(b => !b.covariate).map(b => b.col), covs = (ch.blocks || []).filter(b => b.covariate).map(b => b.col), m = additive(U, cols, !!ch.start, covs); if (!m.ok) return fail(m.message);
        r.assumptions = ASSUME.additive + (ch.start ? ASSUME.additiveStart : '');
        for (const c of cols) { const lv = [...new Set(U.flat().map(o => o.b[c]))].sort(); L(`n by ${c}`, Object.fromEntries(lv.map(l => [l, U.flat().filter(o => o.b[c] === l).length]))); }
        if (m.unused.length) L('allowed for but with one level only in the data, so no term', m.unused);
        if (ch.start) { L('mean start by side', by(U.map(g => S.mean(g.map(o => o.x))))); L('common slope of end on start', m.slope); }
        if (m.covDropped.length) L('allowed for in the plan but left out: fewer than 5 degrees of freedom would be left for the spread (the rule fixed before the data)', m.covDropped);
        m.covSlopes.forEach(c => L(`slope of the value on ${c.col}, each centred on its mean (an estimate, not tested)`, c.slope));
        m.allowed.forEach(a => { if (a.diff != null) L(`difference between the levels of ${a.col} that the model allows for, ${a.levels[1]} minus ${a.levels[0]} (an estimate, not tested)`, a.diff); });
        if (sides.length === 2) { L(`adjusted difference${ch.start ? ' in the end value' : ''}, ${sides[1]} minus ${sides[0]}`, m.diffs[0].diff); L('95% interval', m.diffs[0].ci); L('t', m.diffs[0].t); L('df', m.df2); }
        else { sides.slice(1).forEach((s, i) => { L(`adjusted difference${lg ? (ch.slope ? ' in natural-log rates' : ' on the natural-log scale') : ''}, ${s} minus ${sides[0]}`, m.diffs[i].diff); if (lg) L(`as a ${ch.slope ? 'growth factor per unit of time' : 'ratio'} (exp), ${s} to ${sides[0]}`, Math.exp(m.diffs[i].diff)); }); L('F for side', m.F); L('df', [m.df1, m.df2]); }
        L('p', m.p); if (more) fu('model', m); if (sides.length === 2) logTail(m.diffs[0].diff, m.diffs[0].ci); else logTail(); return r;
      }
      if (id === 'ancova') {
        const m = ancova(U); if (!m.ok) return fail(m.message);
        L('mean start by side', by(U.map(g => S.mean(g.map(o => o.x)))));
        L('common slope of end on start', m.slope);
        if (sides.length === 2) { L(`adjusted difference in the end value, ${sides[1]} minus ${sides[0]}`, m.diff); L('95% interval', m.ci); L('t', m.t); L('df', m.df); }
        else { L('adjusted mean end value by side', by(m.adjusted)); L('F for side', m.F); L('df', [m.df1, m.df2]); }
        L('p', m.p);
        if (more) { const mm = additive(U, [], true); if (!mm.ok) return fail(mm.message); fu('model', mm); }
        logTail(sides.length === 2 ? m.diff : null, sides.length === 2 ? m.ci : null); return r;
      }
      if (id === 'welch') { const m = S.welch(ys[1], ys[0]); if (!m.ok) return fail(m.message); L('SD by side', by([m.sd2, m.sd1])); L(`difference in means, ${sides[1]} minus ${sides[0]}`, m.diff); L('95% interval', m.ci); L('t', m.t); L('df (Welch)', m.df); L('p', m.p); logTail(m.diff, m.ci); return r; }
      if (id === 'mannwhitney') { const m = mannWhitney(ys[1], ys[0]); if (!m.ok) return fail(m.message); L('median by side', by(ys.map(median))); L(`U (pairs in which ${sides[1]} is larger; ties count a half)`, m.U1); L('method', m.how || m.method); L('p', m.p); return r; }
      if (id === 'welchanova') { const m = S.welchAnova(ys); if (!m.ok) return fail(m.message); L('F (Welch)', m.F); L('df', [m.df1, m.df2]); L('p', m.p); if (more) fu(ch.follow === 'pairs' ? 'gameshowell' : 'welch', ys); logTail(); return r; }
      if (id === 'kruskal') { const m = S.kruskal(ys); if (!m.ok) return fail(m.message); L('H (tie-corrected)', m.H); L('df', m.df); L('p', m.p); if (more) fu('mannwhitney', ys); return r; }
      if (id === 'twoway') {
        const fi = col(d, f2), levels = [...new Set(d.rows.map(q => q[fi]))].sort();
        if (U.some(g => g.some(o => o.mixed))) return fail(`Both levels of ${f2} are found within one holder, so one value per holder cannot carry it: that needs a split-plot model (coverage row 34), which the tester does not run.`);
        const cellsU = sides.map((s, i) => levels.map(lv => U[i].filter(o => (o.lv != null ? o.lv : o.row[fi]) === lv)));
        const cells = cellsU.map(r => r.map(c => c.map(o => o.y)));
        // job W, finding 1 (agreed): one value per holder, and a combination with fewer than 2 holders: whether the
        // second thing changes the effect has no error term, so the sides are compared with it as a term (additive model)
        const tb = (ch.twoBlocks || []).map(b => b.col);   // coverage row 33: every path below keeps the blocks, or says it cannot
        if (ch.summary && cells.some(rw => rw.some(c => c.length < 2))) {
          const U2 = U.map(g => g.map(o => Object.assign({}, o, { b: Object.assign({}, o.b, { [f2]: o.lv != null ? o.lv : o.row[fi] }) })));
          const m = additive(U2, [f2].concat(tb), false); if (!m.ok) return fail(m.message);
          r.test = ch.name.replace(/Two-way ANOVA.*$/, `the additive model: the sides compared, allowing for ${[f2].concat(tb).join(', ')} (no interaction)`); r.assumptions = ASSUME.additive;
          L(`fewer than 2 holders in a combination of side and ${f2}, so whether ${f2} changes the effect is not tested; ${f2} is allowed for as a term`, cells.map(rw => rw.map(c => c.length)));
          if (sides.length === 2) { L(`adjusted difference, ${sides[1]} minus ${sides[0]}`, m.diffs[0].diff); L('95% interval', m.diffs[0].ci); L('t', m.diffs[0].t); L('df', m.df2); }
          else { L('F for side', m.F); L('df', [m.df1, m.df2]); }
          L('p', m.p); return r;
        }
        if (ch.sexSpread && f2 === 'sex' && tb.length) L('one sex said to vary more', 'not allowed for here: with further terms the two-way model uses one spread for both sexes');
        if (ch.start && ch.sexSpread && f2 === 'sex' && sides.length === 2 && levels.length === 2 && !tb.length) {
          const m = twowayBySexStart(cellsU); if (!m.ok) return fail(m.message);
          r.test = ch.name + ', within each sex with its own slope and spread'; r.assumptions = ASSUME.twowayBySex + ASSUME.twowayStartBySex;
          L(`levels of ${f2}`, levels); L('mean start by side', by(U.map(g => S.mean(g.map(o => o.x))))); L(`slope of end on start within each sex (${levels.join(', ')})`, m.slopes); L(`residual SD within each sex (${levels.join(', ')})`, m.sd); L('df of each', m.dfSex);
          L(`adjusted difference in the end value, ${sides[1]} minus ${sides[0]}, averaged over the sexes with equal weight`, m.side.est); L('standard error (a variance for each sex)', m.side.se); L('95% interval', m.side.ci); L('t', m.side.t); L('df (Satterthwaite)', m.side.df); L('p', m.side.p);
          interactionLines(L, { avg: m.side, within: m.within, inter: m.inter }, levels, f2, sides, !!ch.planned2);
          return r;
        }
        if (ch.start || levels.length > 2 || tb.length) {
          const m = twowayGeneral(cellsU, !!ch.start, tb); if (!m.ok) return fail(m.message);
          if (tb.length) L('allowed for, as further terms with no interaction (not tested)', m.blocks.length ? m.blocks.map(t => `${t.col} (${t.levels.length} levels)`) : 'none: each has one level in these data');
          if (ch.start) { r.assumptions = ASSUME.twoway + ASSUME.twowayStart; L('mean start by side', by(U.map(g => S.mean(g.map(o => o.x))))); L('common slope of end on start', m.slope); }
          L(`levels of ${f2}`, levels); L('side: F, df, p', [m.A.F, m.A.df[0], m.A.p]); L(`${f2}: F, df, p`, [m.B.F, m.B.df[0], m.B.p]); L('interaction: F, df, p', [m.AB.F, m.AB.df[0], m.AB.p]); L('residual df', m.dfRes);
          if (sides.length === 2 && levels.length === 2) interactionLines(L, { avg: m.con(m.grid(i => (i === 1 ? 0.5 : -0.5))), within: [0, 1].map(j => m.con(m.grid((i, jj) => (jj === j ? (i === 1 ? 1 : -1) : 0)))), inter: m.con(m.grid((i, jj) => (i === 1 ? 1 : -1) * (jj === 0 ? 1 : -1))) }, levels, f2, sides, !!ch.planned2);
          else if (sides.length === 2) interactionMany(L, m, levels, f2, sides, !!ch.planned2);
          else L('with three sides', 'the F tests above only; the effects within each level are not broken down in the tester');
          if (f2 === 'second' && levels.length > 2) secondLevels(L, m, levels, f2);
          return r;
        }
        if (ch.sexSpread && f2 === 'sex' && sides.length === 2 && levels.length === 2) {
          const m = twowayBySex(cells); if (!m.ok) return fail(m.message);
          r.test = ch.name + ', with a spread of its own for each sex'; r.assumptions = ASSUME.twowayBySex;
          L(`levels of ${f2}`, levels); L(`SD of each sex, pooled across the sides (${levels.join(', ')})`, m.sd); L('df of each SD', m.dfSex);
          L(`difference, ${sides[1]} minus ${sides[0]}, averaged over the sexes with equal weight`, m.side.est); L('standard error (a variance for each sex)', m.side.se); L('95% interval', m.side.ci); L('t', m.side.t); L('df (Satterthwaite)', m.side.df); L('p', m.side.p);
          L(`${f2} (${levels[1]} minus ${levels[0]}, averaged over the sides): estimate, t, df, p`, [m.sex.est, m.sex.t, m.sex.df, m.sex.p]);
          L(`interaction (difference between the sides for ${levels[0]} minus that for ${levels[1]}): estimate, t, df, p`, [m.inter.est, m.inter.t, m.inter.df, m.inter.p]);
          interactionLines(L, { avg: m.side, within: m.within, inter: m.inter }, levels, f2, sides, !!ch.planned2, lg);
          if (lg) { L('geometric mean by side', by(ys.map(g => Math.exp(S.mean(g))))); rawCheck(); }
          return r;
        }
        const m = S.twoWayAnova(cells); if (!m.ok) return fail(m.message);
        if (!(m.residual.ms > 0)) return fail('Every value in each combination is the same, so there is no spread to test against; the data are described only.');
        if (lg) L('geometric mean by side', by(ys.map(g => Math.exp(S.mean(g)))));
        L(`levels of ${f2}`, levels); L('side: F, df, p', [m.A.F, m.A.df, m.A.p]); L(`${f2}: F, df, p`, [m.B.F, m.B.df, m.B.p]); L('interaction: F, df, p', [m.AB.F, m.AB.df, m.AB.p]); L('residual df', m.residual.df);
        // two sides by two levels: the estimates of the interaction rule, by the pooled spread on the residual df (the
        // same calculation as the F tests above: the averaged effect's t squared is the side F, the difference's the interaction F)
        if (sides.length === 2 && levels.length === 2) {
          const mse = m.residual.ms, df = m.residual.df, tc = S.tInv(0.975, df), mean = cells.map(rw => rw.map(S.mean)), inv = cells.map(rw => rw.map(c => 1 / c.length));
          const con = c => { let est = 0, v = 0; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { est += c[i][j] * mean[i][j]; v += c[i][j] ** 2 * inv[i][j]; } const se = Math.sqrt(mse * v); return { est, se, ci: [est - tc * se, est + tc * se], p: 2 * S.tSf(Math.abs(est / se), df) }; };
          interactionLines(L, { avg: con([[-0.5, -0.5], [0.5, 0.5]]), within: [con([[-1, 0], [1, 0]]), con([[0, -1], [0, 1]])], inter: con([[-1, 1], [1, -1]]) }, levels, f2, sides, !!ch.planned2, lg);
        }
        rawCheck(); return r;
      }
      return fail('This test is not run in the tester.');
    } catch (e) { return fail('The analysis stopped: ' + String(e && e.message || e)); }
  }

  /* Several results (audit item 4; choice-map.md, "Several main results"). fam: { rule, items: [{ j, role, label,
     choice }] }, j the result's place in d.results (dummy.js makeSeveral), role 'main' or 'secondary'.
     rule 'holm' (one change is enough, or not sure): Holm across the main results; the main question is answered when
     the smallest Holm-adjusted p is below 0.05. rule 'all' (only if they all change): each main result at 5%, not
     adjusted, and the main question is answered only when every one is below 0.05: the intersection-union test,
     whose p is the largest of the p values (Berger 1982). The results shown as well ("Also shown") are tested, Holm
     across them alone, and labelled secondary: never a finding on their own (Statistics policy, rule 16).
     Each result is run by run() on its own view of the dataset, with the test choice.js made for its kind. */
  const mainP = a => { if (!a || !a.ok) return NaN; for (const [l, v] of a.lines) { if (l === 'p' || l === 'p (exact, two-sided)') return v; if (l === 'side: F, df, p') return v[2]; } return NaN; };
  function runSeveral(d, sides, fam, f2) {
    const D = (typeof window !== 'undefined' && window.TrialDummy) || globalThis.TrialDummy;
    const r = { ok: true, test: 'Several results, each by its own test', id: 'several', assumptions: '', lines: [], two: 'two-sided, 5% level, 95% intervals not adjusted' };
    const L = (label, v) => r.lines.push([label, v]);
    // a result with follow-up comparisons (three or more sides) is decided by its follow-up family, never by the
    // overall test (security review, 11 November 2026)
    const one = it => { const a = run(D.view(d, it.j), sides, it.choice, f2); return Object.assign({}, it, { a, p: a && a.ok && a.follow ? a.follow.minAdj : mainP(a) }); };
    const done = fam.items.map(one), mains = done.filter(x => x.role === 'main'), secs = done.filter(x => x.role !== 'main');
    const bad = mains.find(x => !x.a.ok || !(x.p >= 0));
    if (bad) return Object.assign(r, { ok: false, message: `${bad.label}: ${bad.a.message || 'no p value'}` });
    for (const x of done) { if (!x.a.ok) { L(`${x.label} (secondary): not computed`, String(x.a.message || '')); continue; } L(`${x.label}${x.role === 'main' ? '' : ' (secondary)'}: test`, x.a.test); x.a.lines.forEach(([l, v]) => L(`${x.label}${x.role === 'main' ? '' : ' (secondary)'}: ${x.role === 'main' || !/^p\b|p, not adjusted|p \(/.test(l) ? l : l.replace(/^p\b/, 'p, not corrected')}`, v)); }
    const ps = mains.map(x => x.p), adj = S.holm(ps), names = mains.map(x => x.label);
    let decision;
    if (mains.length < 2) decision = ps[0];
    else {
      L(`main results (${names.join(', ')}): p of each, not adjusted`, ps);
      if (fam.rule === 'all') { decision = Math.max(...ps); L(`p for the main question: all must change, so each is tested at 5% and the largest p decides (intersection-union test; no adjustment needed)`, decision); }
      else { L(`main results: Holm-adjusted p (${mains.length} results; one change is enough)`, adj); decision = Math.min(...adj); L('p for the main question: the smallest Holm-adjusted p (at least one main result changed)', decision); }
    }
    const sp = secs.filter(x => x.a.ok && x.p >= 0);
    let sadj = [];
    if (sp.length) { sadj = S.holm(sp.map(x => x.p)); L(`secondary results (${sp.map(x => x.label).join(', ')}), Holm-adjusted p among themselves (${sp.length})${sp.some(x => x.a.follow) ? '; for a result with three or more sides its p is the smallest Holm-adjusted p of its follow-up comparisons, not the test across all sides' : ''}; supporting only, never a finding on their own`, sadj); }
    if (mains.length === 1 && mains[0].a.follow) r.follow = mains[0].a.follow;
    r.family = { rule: fam.rule, size: mains.length, ps, adj, decision, pFirst: fam.rule === 'all' ? ps[0] : adj[0], allBelow: ps.every(p => p < 0.05), anyBelow: adj.some(p => p < 0.05), secondary: sp.map((x, i) => ({ label: x.label, p: x.p, adj: sadj[i] })) };
    return r;
  }
  const api = { mannWhitney, ENGINE_ONLY, run, runSeveral, mainP, followUps, describe, pairedValues, turnRows, ancova, additive, twowayBySex, twowayGeneral, twowayBySexStart, holm, units, median, prepare };
  if (typeof window !== 'undefined') window.TrialAnalyse = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialAnalyse = api;
})();
